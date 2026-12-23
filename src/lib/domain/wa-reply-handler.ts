import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import {
    ghprReports,
    leptospirosisReports,
    reportsRS,
    users,
    waDispatches,
} from '../../db/schema';
import { normalizeWaJidOrPhone } from '../openwa-webhook';
import {
    isPuskesmasArbovirosisProfile,
    isPuskesmasZoonosisProfile,
    normalizeRoleProfile,
    resolveEffectivePermissions,
    sanitizePermissions,
    sanitizeRoleProfiles,
} from '../permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from '../roles';
import type { Actor } from '../session';
import { buildShortAppUrl } from '../short-links';
import { GHPR_STATUS_LABEL, type GhprReportStatus } from './ghpr-labels';
import { LEPTO_STATUS_LABEL, type LeptoReportStatus } from './lepto-labels';
import { STATUS_LABEL } from './report-labels';
import { getRolePermissionsMap } from './role-permissions';

export type ParsedWaReplyCommand =
    | { action: 'ACCEPT'; reportNumber: string | null }
    | { action: 'REJECT'; reportNumber: string | null; reason: string }
    | { action: 'AI_RADAR' }
    | { action: 'AI_ASK'; question: string }
    | { action: 'AI_ACTIONS' }
    | { action: 'AI_ACK'; alertCode: string | null }
    | { action: 'AI_RESOLVE'; alertCode: string | null };

export type ExtractedInboundWaMessage = {
    text: string;
    quotedMessageId: string | null;
};

export type WaReplyCommandResult = {
    handled: boolean;
    summary?: string;
    action?:
        | 'ACCEPT'
        | 'REJECT'
        | 'AI_RADAR'
        | 'AI_ASK'
        | 'AI_ACTIONS'
        | 'AI_ACK'
        | 'AI_RESOLVE';
    reportNumber?: string;
};

const REPORT_NUMBER_TOKEN =
    /^#?((?:GHPR-|LEPTO-)?[A-Z]{2,8}-(?:\d{4}|\d{8})-\d{3,6})$/i;

function getRecord(val: unknown): Record<string, unknown> | null {
    return val && typeof val === 'object'
        ? (val as Record<string, unknown>)
        : null;
}

/**
 * Extracts text body and optional quoted message ID across OpenWA / Baileys
 * `message.received` payload shapes (including ephemeral & viewOnce wrappers).
 */
export function extractInboundWaMessage(
    data: Record<string, unknown>,
): ExtractedInboundWaMessage {
    const msgObj = getRecord(data.message);
    const dataMsgNested = getRecord(data.msg);
    const extText = getRecord(msgObj?.extendedTextMessage);
    const ephemeralInner = getRecord(
        getRecord(msgObj?.ephemeralMessage)?.message,
    );
    const ephemeralExt = getRecord(ephemeralInner?.extendedTextMessage);
    const viewOnceInner = getRecord(
        getRecord(msgObj?.viewOnceMessage)?.message,
    );
    const viewOnceExt = getRecord(viewOnceInner?.extendedTextMessage);
    const buttonsResp = getRecord(msgObj?.buttonsResponseMessage);

    const textCandidates = [
        data.body,
        data.text,
        data.caption,
        data.content,
        typeof data.message === 'string' ? data.message : null,
        dataMsgNested?.body,
        dataMsgNested?.text,
        msgObj?.conversation,
        extText?.text,
        ephemeralInner?.conversation,
        ephemeralExt?.text,
        viewOnceInner?.conversation,
        viewOnceExt?.text,
        buttonsResp?.selectedDisplayText,
        buttonsResp?.selectedButtonId,
    ];
    let text = '';
    for (const candidate of textCandidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            text = candidate.trim();
            break;
        }
    }

    const quotedMsg = getRecord(data.quotedMsg);
    const quotedMessage = getRecord(data.quotedMessage);
    const ctxInfo =
        getRecord(data.contextInfo) ?? getRecord(extText?.contextInfo);
    const ephemeralCtx = getRecord(ephemeralExt?.contextInfo);

    const quotedCandidates = [
        data.quotedMessageId,
        data.quotedStanzaId,
        data.quotedMsgId,
        quotedMsg?.id,
        quotedMessage?.id,
        ctxInfo?.stanzaId,
        ephemeralCtx?.stanzaId,
    ];
    let quotedMessageId: string | null = null;
    for (const candidate of quotedCandidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            quotedMessageId = candidate.trim();
            break;
        }
    }

    return { text, quotedMessageId };
}

function stripWaFormatting(raw: string): string {
    return raw.replace(/[*_`~]/g, '').trim();
}

/**
 * Strictly parses officer confirmation commands sent via WhatsApp reply.
 *
 * Supported formats (case-insensitive, with or without WhatsApp bold/italic markers):
 * - `TERIMA` / `SIAP` / `DITERIMA`
 * - `TERIMA RS-20261214-0001` / `TERIMA GHPR-RS-20261214-0001`
 * - `TOLAK RS-20261214-0001 Alamat di luar wilayah kerja`
 * - `TOLAK Alamat di luar wilayah kerja` (when replying directly / latest case)
 * - `KEMBALIKAN ...` (alias of `TOLAK`)
 *
 * Anti-false-positive rule: casual messages like `"Terima kasih banyak"` MUST
 * return `null` so the system never accidentally accepts a case or auto-replies.
 */
export function parseWaReplyCommand(
    rawText: string | null | undefined,
): ParsedWaReplyCommand | null {
    if (!rawText) return null;
    const normalized = rawText.replace(/\r\n/g, '\n').trim();
    if (!normalized) return null;

    const firstLine = stripWaFormatting(normalized.split('\n')[0] ?? '');
    const fullCollapsed = stripWaFormatting(normalized.replace(/\s+/g, ' '));

    // AI Radar commands (explicit keyword anchored at start; zero casual-chat false positives)
    if (/^(RADAR|RINGKASAN)\s*[.!]?\s*$/i.test(firstLine) && !normalized.includes('\n')) {
        return { action: 'AI_RADAR' };
    }
    if (/^(AKSI|PRIORITAS)\s*[.!]?\s*$/i.test(firstLine) && !normalized.includes('\n')) {
        return { action: 'AI_ACTIONS' };
    }
    const askMatch = fullCollapsed.match(/^TANYA[\s:]+(.+)$/i);
    if (askMatch && askMatch[1].trim().length >= 3) {
        return { action: 'AI_ASK', question: askMatch[1].trim() };
    }
    const aiAckMatch = firstLine.match(/^ACK(?:[\s:]+#?([A-Z0-9]{4,12}))?\s*[.!]?\s*$/i);
    if (aiAckMatch && !normalized.includes('\n')) {
        return {
            action: 'AI_ACK',
            alertCode: aiAckMatch[1] ? aiAckMatch[1].toUpperCase() : null,
        };
    }
    const aiResolveMatch = firstLine.match(/^SELESAI(?:[\s:]+#?([A-Z0-9]{4,12}))?\s*[.!]?\s*$/i);
    if (aiResolveMatch && !normalized.includes('\n')) {
        return {
            action: 'AI_RESOLVE',
            alertCode: aiResolveMatch[1] ? aiResolveMatch[1].toUpperCase() : null,
        };
    }

    // ACCEPT: strictly keyword + optional report number ONLY (prevents "Terima kasih")
    const acceptMatch = firstLine.match(
        /^(TERIMA|SIAP|DITERIMA)(?:[\s:]+#?((?:GHPR-|LEPTO-)?[A-Z]{2,8}-(?:\d{4}|\d{8})-\d{3,6}))?\s*[.!]?\s*$/i,
    );
    if (acceptMatch && !normalized.includes('\n')) {
        return {
            action: 'ACCEPT',
            reportNumber: acceptMatch[2] ? acceptMatch[2].toUpperCase() : null,
        };
    }

    // REJECT: TOLAK / KEMBALIKAN [REPORT_NUMBER] [reason...]
    const rejectMatch = fullCollapsed.match(
        /^(TOLAK|KEMBALIKAN)(?:[\s:]+(.+))?$/i,
    );
    if (rejectMatch) {
        const rest = (rejectMatch[2] ?? '').trim();
        if (!rest) {
            return { action: 'REJECT', reportNumber: null, reason: '' };
        }
        const parts = rest.split(/\s+/);
        const cleanedFirstToken = stripWaFormatting(parts[0] ?? '');
        const firstTokenMatch = cleanedFirstToken.match(REPORT_NUMBER_TOKEN);
        if (firstTokenMatch) {
            const reportNumber = firstTokenMatch[1].toUpperCase();
            const rawReason = parts
                .slice(1)
                .join(' ')
                .replace(/^[-–—:]\s*/, '')
                .trim();
            const reason = rawReason.replace(/^<+|>+$/g, '').trim();
            return { action: 'REJECT', reportNumber, reason };
        }
        const reason = rest
            .replace(/^[-–—:]\s*/, '')
            .replace(/^<+|>+$/g, '')
            .trim();
        return {
            action: 'REJECT',
            reportNumber: null,
            reason,
        };
    }

    return null;
}

function buildConfirmationMessage(params: {
    title: string;
    recipientName: string;
    bodyLines: string[];
    teamLabel?: string;
}): string {
    return [
        `*${params.title}*`,
        '',
        `Yth. ${params.recipientName},`,
        ...params.bodyLines,
        '',
        `_${params.teamLabel ?? 'Tim Surveilans Arbovirosis'} — Dinas Kesehatan (VEKTORIS)_`,
    ].join('\n');
}

/**
 * Handles authenticated 2-way WhatsApp officer confirmations (`TERIMA` / `TOLAK`).
 * Security & anti-ban invariants:
 * - Never auto-replies to unregistered numbers or non-command chat.
 * - Verifies active `APPROVED` user by normalized `users.whatsappPhone`.
 * - Delegates state transition, RBAC, institution scoping, audit logging, and
 *   downstream notifications to the official `transitionReport()` domain service.
 */
export async function handleInboundWaReplyCommand(params: {
    senderPhone: string;
    text: string;
    quotedMessageId?: string | null;
}): Promise<WaReplyCommandResult> {
    const cmd = parseWaReplyCommand(params.text);
    if (!cmd) {
        return { handled: false };
    }

    const cleanSender = normalizeWaJidOrPhone(params.senderPhone);
    if (!cleanSender) {
        return { handled: false };
    }

    const db = getDb();

    // Find active, approved users who have a WhatsApp phone registered
    const activeUsers = await db
        .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            programScope: users.programScope,
            customPermissions: users.customPermissions,
            institutionId: users.institutionId,
            whatsappPhone: users.whatsappPhone,
        })
        .from(users)
        .where(
            and(
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
                isNotNull(users.whatsappPhone),
            ),
        );

    const matchedUsers = activeUsers.filter(
        (u) => normalizeWaJidOrPhone(u.whatsappPhone) === cleanSender,
    );

    if (matchedUsers.length === 0) {
        // Strict anti-ban & security: never auto-reply to unregistered numbers
        return {
            handled: false,
            summary: `Perintah ${cmd.action} diabaikan (nomor pengirim tidak terdaftar sebagai petugas aktif)`,
        };
    }

    const templateByProfile = await getRolePermissionsMap();

    // -----------------------------------------------------------------------
    // VEKTORIS Radar AI 2-Way Commands (RADAR, TANYA, AKSI, ACK, SELESAI)
    // -----------------------------------------------------------------------
    if (
        cmd.action === 'AI_RADAR' ||
        cmd.action === 'AI_ASK' ||
        cmd.action === 'AI_ACTIONS' ||
        cmd.action === 'AI_ACK' ||
        cmd.action === 'AI_RESOLVE'
    ) {
        const officer =
            matchedUsers.find((u) => u.role === 'ADMIN') ??
            matchedUsers.find((u) => u.role === 'DINKES') ??
            matchedUsers[0];
        const role = officer.role as Role;
        const roleProfiles = sanitizeRoleProfiles(officer.roleProfiles);
        const primaryProfile = normalizeRoleProfile(officer.roleProfile) ?? roleProfiles[0];
        const programScope = effectiveProgramScope(role, officer.programScope);
        const customPermissions = Array.isArray(officer.customPermissions)
            ? sanitizePermissions(officer.customPermissions)
            : null;
        const perms = resolveEffectivePermissions({
            role,
            roleProfile: primaryProfile,
            roleProfiles,
            programScope,
            customPermissions,
            templateByProfile,
        });
        const actorObj: Actor = {
            userId: officer.id,
            role,
            roleProfile: primaryProfile,
            roleProfiles,
            permissions: perms,
            programScope,
            institutionId: officer.institutionId ?? null,
            email: officer.email,
        };

        const { dispatchWhatsApp } = await import('../whatsapp');
        const sendAiReply = async (message: string) => {
            try {
                await dispatchWhatsApp({
                    recipientPhone: cleanSender,
                    recipientRole: officer.role,
                    institutionId: officer.institutionId ?? null,
                    eventKind: 'MANUAL_ALERT',
                    message,
                    bypassCooldown: true,
                });
            } catch (err) {
                console.error('[wa-reply] gagal mengirim balasan AI:', err);
            }
        };

        if (cmd.action === 'AI_ACK' || cmd.action === 'AI_RESOLVE') {
            let alertCode = cmd.alertCode;
            if (!alertCode && params.quotedMessageId) {
                const [quoted] = await db
                    .select({ responseMeta: waDispatches.responseMeta })
                    .from(waDispatches)
                    .where(
                        eq(waDispatches.externalMessageId, params.quotedMessageId),
                    )
                    .orderBy(desc(waDispatches.createdAt))
                    .limit(1);
                const meta =
                    quoted?.responseMeta &&
                    typeof quoted.responseMeta === 'object'
                        ? (quoted.responseMeta as Record<string, unknown>)
                        : null;
                if (typeof meta?.alertCode === 'string' && meta.alertCode) {
                    alertCode = meta.alertCode.toUpperCase();
                }
            }
            if (!alertCode) {
                await sendAiReply(
                    buildConfirmationMessage({
                        title: '[VEKTORIS RADAR AI] Kode Alert Diperlukan',
                        recipientName: officer.name,
                        bodyLines: [
                            'Sertakan kode alert 6 karakter atau balas langsung (*reply/quote*) pesan peringatan AI.',
                            'Contoh: *ACK A1B2C3* atau *SELESAI A1B2C3*',
                        ],
                        teamLabel: 'VEKTORIS Radar AI',
                    }),
                );
                return { handled: true, action: cmd.action, summary: 'Perintah AI tanpa kode alert' };
            }

            const { acknowledgeOrResolveAiAlert } = await import('./ai-radar');
            const nextStatus = cmd.action === 'AI_ACK' ? 'ACKNOWLEDGED' : 'RESOLVED';
            const res = await acknowledgeOrResolveAiAlert(actorObj, alertCode, nextStatus);
            await sendAiReply(
                buildConfirmationMessage({
                    title: res.ok
                        ? `[VEKTORIS RADAR AI] Alert ${nextStatus}`
                        : '[VEKTORIS RADAR AI] Gagal Memperbarui Alert',
                    recipientName: officer.name,
                    bodyLines: [
                        res.ok
                            ? `Peringatan AI kode *${alertCode}* berhasil ditandai *${nextStatus}*.`
                            : res.error,
                    ],
                    teamLabel: 'VEKTORIS Radar AI',
                }),
            );
            return {
                handled: true,
                action: cmd.action,
                summary: res.ok
                    ? `Alert ${alertCode} -> ${nextStatus} oleh ${officer.name}`
                    : `Alert ${alertCode} gagal: ${res.error}`,
            };
        }

        const { getAiRadarSnapshotForActor } = await import('./ai-radar');
        const snapshot = await getAiRadarSnapshotForActor(actorObj);
        const { isSuperAdminAccount } = await import('../permissions');
        const isSuperAdmin = isSuperAdminAccount(actorObj);

        if (cmd.action === 'AI_RADAR') {
            await sendAiReply(snapshot.executiveSummary.waBriefingText);
            return {
                handled: true,
                action: 'AI_RADAR',
                summary: `Ringkasan RADAR dikirim ke ${officer.name}`,
            };
        }

        if (cmd.action === 'AI_ACTIONS') {
            const { resolveRolePriorityBucket } = await import('../ai/priority-actions');
            const bucket = resolveRolePriorityBucket({
                role: actorObj.role,
                roleProfile: actorObj.roleProfile,
                roleProfiles: actorObj.roleProfiles,
                isSuperAdmin,
            });
            const actions = snapshot.rolePriorities[bucket] ?? [];
            const lines =
                actions.length > 0
                    ? actions.map((a) => `${a.rank}. [${a.severity}] *${a.title}*\n   ${a.subtitle}`)
                    : ['Belum ada prioritas aksi mendesak saat ini.'];
            await sendAiReply(
                buildConfirmationMessage({
                    title: '[VEKTORIS RADAR AI] Top 5 Prioritas Aksi',
                    recipientName: officer.name,
                    bodyLines: lines,
                    teamLabel: 'VEKTORIS Radar AI',
                }),
            );
            return {
                handled: true,
                action: 'AI_ACTIONS',
                summary: `Prioritas AKSI dikirim ke ${officer.name}`,
            };
        }

        // AI_ASK
        const { answerLocalQa } = await import('../ai/local-qa');
        const qa = answerLocalQa(cmd.question, snapshot, { isSuperAdmin });
        await sendAiReply(
            buildConfirmationMessage({
                title: '[VEKTORIS RADAR AI] Jawaban Tanya Data',
                recipientName: officer.name,
                bodyLines: [
                    qa.answer,
                    ...qa.bullets.slice(0, 5).map((b) => `• ${b}`),
                ],
                teamLabel: 'VEKTORIS Radar AI (0 PII)',
            }),
        );
        return {
            handled: true,
            action: 'AI_ASK',
            summary: `Jawaban TANYA (${qa.intent}) dikirim ke ${officer.name}`,
        };
    }

    const canUserAccessModule = (
        u: (typeof matchedUsers)[number],
        mod: 'DBD' | 'GHPR' | 'LEPTO',
    ) => {
        const role = u.role as Role;
        const programScope = (u.programScope ?? 'ALL') as ProgramScope;
        const customPermissions = Array.isArray(u.customPermissions)
            ? sanitizePermissions(u.customPermissions)
            : null;
        const perms = resolveEffectivePermissions({
            role,
            roleProfile: u.roleProfile,
            roleProfiles: u.roleProfiles,
            programScope,
            customPermissions,
            templateByProfile,
        });
        if (mod === 'DBD') {
            return canAccessDbd(role, programScope, perms);
        }
        if (mod === 'GHPR') {
            return canAccessGhpr(role, programScope, perms);
        }
        return canAccessLepto(role, programScope, perms);
    };

    const isDbdPuskesmasResponder = (u: (typeof matchedUsers)[number]) =>
        canUserAccessModule(u, 'DBD') &&
        (u.role === 'PUSKESMAS' ||
            (isPuskesmasArbovirosisProfile(u.roleProfiles, u.roleProfile) &&
                Boolean(u.institutionId)));

    const isGhprPuskesmasResponder = (u: (typeof matchedUsers)[number]) =>
        canUserAccessModule(u, 'GHPR') &&
        (u.role === 'PUSKESMAS' ||
            (isPuskesmasZoonosisProfile(u.roleProfiles, u.roleProfile) &&
                Boolean(u.institutionId)));

    const isLeptoPuskesmasResponder = (u: (typeof matchedUsers)[number]) =>
        canUserAccessModule(u, 'LEPTO') &&
        (u.role === 'PUSKESMAS' ||
            (isPuskesmasZoonosisProfile(u.roleProfiles, u.roleProfile) &&
                Boolean(u.institutionId)));

    // Resolve target case (DBD, GHPR, or LEPTO) BEFORE choosing the best matching officer account
    type TargetCase = {
        module: 'DBD' | 'GHPR' | 'LEPTO';
        id: string;
        reportNumber: string;
        status: string;
        assignedPuskesmasId: string | null;
        sortAtMs: number;
    };

    let target: TargetCase | undefined;

    if (cmd.reportNumber) {
        if (cmd.reportNumber.startsWith('GHPR-')) {
            const [found] = await db
                .select({
                    id: ghprReports.id,
                    reportNumber: ghprReports.reportNumber,
                    status: ghprReports.status,
                    assignedPuskesmasId: ghprReports.assignedPuskesmasId,
                    assignedAt: ghprReports.assignedAt,
                    createdAt: ghprReports.createdAt,
                })
                .from(ghprReports)
                .where(
                    sql`upper(${ghprReports.reportNumber}) = ${cmd.reportNumber}`,
                )
                .limit(1);
            if (found) {
                target = {
                    module: 'GHPR',
                    id: found.id,
                    reportNumber: found.reportNumber,
                    status: found.status,
                    assignedPuskesmasId: found.assignedPuskesmasId,
                    sortAtMs: (found.assignedAt ?? found.createdAt).getTime(),
                };
            }
        } else if (cmd.reportNumber.startsWith('LEPTO-')) {
            const [found] = await db
                .select({
                    id: leptospirosisReports.id,
                    reportNumber: leptospirosisReports.reportNumber,
                    status: leptospirosisReports.status,
                    assignedPuskesmasId:
                        leptospirosisReports.assignedPuskesmasId,
                    assignedAt: leptospirosisReports.assignedAt,
                    createdAt: leptospirosisReports.createdAt,
                })
                .from(leptospirosisReports)
                .where(
                    sql`upper(${leptospirosisReports.reportNumber}) = ${cmd.reportNumber}`,
                )
                .limit(1);
            if (found) {
                target = {
                    module: 'LEPTO',
                    id: found.id,
                    reportNumber: found.reportNumber,
                    status: found.status,
                    assignedPuskesmasId: found.assignedPuskesmasId,
                    sortAtMs: (found.assignedAt ?? found.createdAt).getTime(),
                };
            }
        } else {
            const [found] = await db
                .select({
                    id: reportsRS.id,
                    reportNumber: reportsRS.reportNumber,
                    status: reportsRS.status,
                    assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                    assignedAt: reportsRS.assignedAt,
                    createdAt: reportsRS.createdAt,
                })
                .from(reportsRS)
                .where(
                    sql`upper(${reportsRS.reportNumber}) = ${cmd.reportNumber}`,
                )
                .limit(1);
            if (found) {
                target = {
                    module: 'DBD',
                    id: found.id,
                    reportNumber: found.reportNumber,
                    status: found.status,
                    assignedPuskesmasId: found.assignedPuskesmasId,
                    sortAtMs: (found.assignedAt ?? found.createdAt).getTime(),
                };
            }
        }
    } else {
        if (params.quotedMessageId) {
            const [quotedDispatch] = await db
                .select({
                    reportRSId: waDispatches.reportRSId,
                    ghprReportId: waDispatches.ghprReportId,
                    leptoReportId: waDispatches.leptoReportId,
                })
                .from(waDispatches)
                .where(
                    eq(waDispatches.externalMessageId, params.quotedMessageId),
                )
                .orderBy(desc(waDispatches.createdAt))
                .limit(1);

            if (quotedDispatch?.ghprReportId) {
                const [found] = await db
                    .select({
                        id: ghprReports.id,
                        reportNumber: ghprReports.reportNumber,
                        status: ghprReports.status,
                        assignedPuskesmasId: ghprReports.assignedPuskesmasId,
                        assignedAt: ghprReports.assignedAt,
                        createdAt: ghprReports.createdAt,
                    })
                    .from(ghprReports)
                    .where(eq(ghprReports.id, quotedDispatch.ghprReportId))
                    .limit(1);
                if (found) {
                    target = {
                        module: 'GHPR',
                        id: found.id,
                        reportNumber: found.reportNumber,
                        status: found.status,
                        assignedPuskesmasId: found.assignedPuskesmasId,
                        sortAtMs: (
                            found.assignedAt ?? found.createdAt
                        ).getTime(),
                    };
                }
            } else if (quotedDispatch?.leptoReportId) {
                const [found] = await db
                    .select({
                        id: leptospirosisReports.id,
                        reportNumber: leptospirosisReports.reportNumber,
                        status: leptospirosisReports.status,
                        assignedPuskesmasId:
                            leptospirosisReports.assignedPuskesmasId,
                        assignedAt: leptospirosisReports.assignedAt,
                        createdAt: leptospirosisReports.createdAt,
                    })
                    .from(leptospirosisReports)
                    .where(
                        eq(
                            leptospirosisReports.id,
                            quotedDispatch.leptoReportId,
                        ),
                    )
                    .limit(1);
                if (found) {
                    target = {
                        module: 'LEPTO',
                        id: found.id,
                        reportNumber: found.reportNumber,
                        status: found.status,
                        assignedPuskesmasId: found.assignedPuskesmasId,
                        sortAtMs: (
                            found.assignedAt ?? found.createdAt
                        ).getTime(),
                    };
                }
            } else if (quotedDispatch?.reportRSId) {
                const [found] = await db
                    .select({
                        id: reportsRS.id,
                        reportNumber: reportsRS.reportNumber,
                        status: reportsRS.status,
                        assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                        assignedAt: reportsRS.assignedAt,
                        createdAt: reportsRS.createdAt,
                    })
                    .from(reportsRS)
                    .where(eq(reportsRS.id, quotedDispatch.reportRSId))
                    .limit(1);
                if (found) {
                    target = {
                        module: 'DBD',
                        id: found.id,
                        reportNumber: found.reportNumber,
                        status: found.status,
                        assignedPuskesmasId: found.assignedPuskesmasId,
                        sortAtMs: (
                            found.assignedAt ?? found.createdAt
                        ).getTime(),
                    };
                }
            }
        }

        if (!target) {
            const hasAdmin = matchedUsers.some((u) => u.role === 'ADMIN');
            const instIds = Array.from(
                new Set(
                    matchedUsers
                        .map((u) => u.institutionId)
                        .filter((x): x is string => Boolean(x)),
                ),
            );
            const canAnyDbd = matchedUsers.some(
                (u) =>
                    (u.role === 'ADMIN' && canUserAccessModule(u, 'DBD')) ||
                    isDbdPuskesmasResponder(u),
            );
            const canAnyGhpr = matchedUsers.some(
                (u) =>
                    (u.role === 'ADMIN' && canUserAccessModule(u, 'GHPR')) ||
                    isGhprPuskesmasResponder(u),
            );
            const canAnyLepto = matchedUsers.some(
                (u) =>
                    (u.role === 'ADMIN' && canUserAccessModule(u, 'LEPTO')) ||
                    isLeptoPuskesmasResponder(u),
            );

            const [latestDbd, latestGhpr, latestLepto] = await Promise.all([
                canAnyDbd && (hasAdmin || instIds.length > 0)
                    ? db
                          .select({
                              id: reportsRS.id,
                              reportNumber: reportsRS.reportNumber,
                              status: reportsRS.status,
                              assignedPuskesmasId:
                                  reportsRS.assignedPuskesmasId,
                              assignedAt: reportsRS.assignedAt,
                              createdAt: reportsRS.createdAt,
                          })
                          .from(reportsRS)
                          .where(
                              hasAdmin
                                  ? eq(reportsRS.status, 'ASSIGNED')
                                  : and(
                                        eq(reportsRS.status, 'ASSIGNED'),
                                        inArray(
                                            reportsRS.assignedPuskesmasId,
                                            instIds,
                                        ),
                                    ),
                          )
                          .orderBy(
                              desc(reportsRS.assignedAt),
                              desc(reportsRS.createdAt),
                          )
                          .limit(1)
                          .then((r) => r[0])
                    : Promise.resolve(undefined),
                canAnyGhpr && (hasAdmin || instIds.length > 0)
                    ? db
                          .select({
                              id: ghprReports.id,
                              reportNumber: ghprReports.reportNumber,
                              status: ghprReports.status,
                              assignedPuskesmasId:
                                  ghprReports.assignedPuskesmasId,
                              assignedAt: ghprReports.assignedAt,
                              createdAt: ghprReports.createdAt,
                          })
                          .from(ghprReports)
                          .where(
                              hasAdmin
                                  ? eq(ghprReports.status, 'ASSIGNED')
                                  : and(
                                        eq(ghprReports.status, 'ASSIGNED'),
                                        inArray(
                                            ghprReports.assignedPuskesmasId,
                                            instIds,
                                        ),
                                    ),
                          )
                          .orderBy(
                              desc(ghprReports.assignedAt),
                              desc(ghprReports.createdAt),
                          )
                          .limit(1)
                          .then((r) => r[0])
                    : Promise.resolve(undefined),
                canAnyLepto && (hasAdmin || instIds.length > 0)
                    ? db
                          .select({
                              id: leptospirosisReports.id,
                              reportNumber: leptospirosisReports.reportNumber,
                              status: leptospirosisReports.status,
                              assignedPuskesmasId:
                                  leptospirosisReports.assignedPuskesmasId,
                              assignedAt: leptospirosisReports.assignedAt,
                              createdAt: leptospirosisReports.createdAt,
                          })
                          .from(leptospirosisReports)
                          .where(
                              hasAdmin
                                  ? eq(leptospirosisReports.status, 'ASSIGNED')
                                  : and(
                                        eq(
                                            leptospirosisReports.status,
                                            'ASSIGNED',
                                        ),
                                        inArray(
                                            leptospirosisReports.assignedPuskesmasId,
                                            instIds,
                                        ),
                                    ),
                          )
                          .orderBy(
                              desc(leptospirosisReports.assignedAt),
                              desc(leptospirosisReports.createdAt),
                          )
                          .limit(1)
                          .then((r) => r[0])
                    : Promise.resolve(undefined),
            ]);

            const candidates: TargetCase[] = [];
            if (latestDbd) {
                candidates.push({
                    module: 'DBD',
                    id: latestDbd.id,
                    reportNumber: latestDbd.reportNumber,
                    status: latestDbd.status,
                    assignedPuskesmasId: latestDbd.assignedPuskesmasId,
                    sortAtMs: (
                        latestDbd.assignedAt ?? latestDbd.createdAt
                    ).getTime(),
                });
            }
            if (latestGhpr) {
                candidates.push({
                    module: 'GHPR',
                    id: latestGhpr.id,
                    reportNumber: latestGhpr.reportNumber,
                    status: latestGhpr.status,
                    assignedPuskesmasId: latestGhpr.assignedPuskesmasId,
                    sortAtMs: (
                        latestGhpr.assignedAt ?? latestGhpr.createdAt
                    ).getTime(),
                });
            }
            if (latestLepto) {
                candidates.push({
                    module: 'LEPTO',
                    id: latestLepto.id,
                    reportNumber: latestLepto.reportNumber,
                    status: latestLepto.status,
                    assignedPuskesmasId: latestLepto.assignedPuskesmasId,
                    sortAtMs: (
                        latestLepto.assignedAt ?? latestLepto.createdAt
                    ).getTime(),
                });
            }
            candidates.sort((a, b) => b.sortAtMs - a.sortAtMs);
            target = candidates[0];
        }
    }

    const canOfficerHandle = (
        u: (typeof matchedUsers)[number],
        mod: 'DBD' | 'GHPR' | 'LEPTO',
    ) =>
        mod === 'GHPR'
            ? (u.role === 'ADMIN' && canUserAccessModule(u, 'GHPR')) ||
              isGhprPuskesmasResponder(u)
            : mod === 'LEPTO'
              ? (u.role === 'ADMIN' && canUserAccessModule(u, 'LEPTO')) ||
                isLeptoPuskesmasResponder(u)
              : (u.role === 'ADMIN' && canUserAccessModule(u, 'DBD')) ||
                isDbdPuskesmasResponder(u);

    const officer = target
        ? (matchedUsers.find(
              (u) =>
                  (u.role === 'PUSKESMAS' ||
                      isPuskesmasArbovirosisProfile(
                          u.roleProfiles,
                          u.roleProfile,
                      ) ||
                      isPuskesmasZoonosisProfile(
                          u.roleProfiles,
                          u.roleProfile,
                      )) &&
                  canOfficerHandle(u, target.module) &&
                  u.institutionId === target.assignedPuskesmasId,
          ) ??
          matchedUsers.find(
              (u) => u.role === 'ADMIN' && canOfficerHandle(u, target.module),
          ) ??
          matchedUsers.find((u) => canOfficerHandle(u, target.module)) ??
          matchedUsers.find((u) => u.role === 'PUSKESMAS') ??
          matchedUsers.find((u) => u.role === 'ADMIN') ??
          matchedUsers[0])
        : (matchedUsers.find(
              (u) => isDbdPuskesmasResponder(u) || isGhprPuskesmasResponder(u),
          ) ??
          matchedUsers.find((u) => u.role === 'ADMIN') ??
          matchedUsers[0]);

    const { dispatchWhatsApp } = await import('../whatsapp');

    const sendReply = async (
        message: string,
        reportRSId?: string | null,
        ghprReportId?: string | null,
        leptoReportId?: string | null,
    ): Promise<void> => {
        try {
            await dispatchWhatsApp({
                recipientPhone: cleanSender,
                recipientRole: officer.role,
                institutionId: officer.institutionId ?? null,
                reportRSId: reportRSId ?? undefined,
                ghprReportId: ghprReportId ?? undefined,
                leptoReportId: leptoReportId ?? undefined,
                eventKind: 'MANUAL_ALERT',
                message,
                bypassCooldown: true,
            });
        } catch (err) {
            console.error('[wa-reply] gagal mengirim balasan konfirmasi:', err);
        }
    };

    const allowedForTarget = target
        ? canOfficerHandle(officer, target.module)
        : isDbdPuskesmasResponder(officer) ||
          isGhprPuskesmasResponder(officer) ||
          isLeptoPuskesmasResponder(officer) ||
          officer.role === 'ADMIN';

    if (!allowedForTarget) {
        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Akses Konfirmasi Tidak Tersedia',
                recipientName: officer.name,
                bodyLines: [
                    'Konfirmasi penerimaan/penolakan penugasan kasus via WhatsApp hanya dapat dilakukan oleh petugas Puskesmas (sesuai program Arbovirosis/Zoonosis) atau Administrator.',
                ],
            }),
        );
        return {
            handled: true,
            action: cmd.action,
            summary: `Perintah ${cmd.action} ditolak — peran ${officer.role} (${officer.programScope}) tidak berwenang`,
        };
    }

    if (!target) {
        const refHint = cmd.reportNumber
            ? `Laporan dengan nomor *${cmd.reportNumber}* tidak ditemukan.`
            : 'Tidak ditemukan laporan berstatus *Menunggu Verifikasi* yang ditugaskan ke Puskesmas Anda.';
        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Laporan Tidak Ditemukan',
                recipientName: officer.name,
                bodyLines: [
                    refHint,
                    'Silakan sertakan nomor laporan secara lengkap, contoh: *TERIMA RS-20261214-0001* atau cek langsung di aplikasi VEKTORIS.',
                ],
            }),
        );
        return {
            handled: true,
            action: cmd.action,
            reportNumber: cmd.reportNumber ?? undefined,
            summary: `Balasan ${cmd.action} oleh ${officer.name}: laporan tidak ditemukan`,
        };
    }

    if (cmd.action === 'REJECT' && cmd.reason.trim().length < 5) {
        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Alasan Penolakan Diperlukan',
                recipientName: officer.name,
                bodyLines: [
                    `Untuk mengembalikan kasus *${target.reportNumber}*, mohon sertakan alasan minimal 5 karakter.`,
                    `Contoh format balasan: *TOLAK ${target.reportNumber} Alamat bukan wilayah kerja Puskesmas kami*`,
                ],
            }),
            target.module === 'DBD' ? target.id : undefined,
            target.module === 'GHPR' ? target.id : undefined,
            target.module === 'LEPTO' ? target.id : undefined,
        );
        return {
            handled: true,
            action: 'REJECT',
            reportNumber: target.reportNumber,
            summary: `Balasan TOLAK ${target.reportNumber} oleh ${officer.name}: alasan terlalu singkat`,
        };
    }

    const sanitizedOfficerProfiles = sanitizeRoleProfiles(officer.roleProfiles);
    const normalizedOfficerProfile =
        normalizeRoleProfile(officer.roleProfile) ?? undefined;
    const actor: Actor = {
        userId: officer.id,
        email: officer.email,
        role: officer.role,
        roleProfile: normalizedOfficerProfile,
        roleProfiles:
            sanitizedOfficerProfiles.length > 0
                ? sanitizedOfficerProfiles
                : normalizedOfficerProfile
                  ? [normalizedOfficerProfile]
                  : undefined,
        programScope: effectiveProgramScope(officer.role, officer.programScope),
        institutionId: officer.institutionId ?? null,
    };

    if (target.module === 'GHPR') {
        const { acceptGhprReport, rejectGhprReport } = await import('./ghpr');
        const ghprUrl = await buildShortAppUrl(`/ghpr/${target.id}`);
        const ghprRes =
            cmd.action === 'ACCEPT'
                ? await acceptGhprReport(actor, target.id)
                : await rejectGhprReport(
                      actor,
                      target.id,
                      cmd.reason.trim(),
                      'OUT_OF_AREA',
                  );

        if (!ghprRes.ok) {
            const statusText =
                GHPR_STATUS_LABEL[target.status as GhprReportStatus] ??
                target.status;
            await sendReply(
                buildConfirmationMessage({
                    title: '[VEKTORIS · GHPR] Informasi Status Laporan',
                    recipientName: officer.name,
                    teamLabel: 'Tim Surveilans Zoonosis',
                    bodyLines: [
                        ghprRes.error ||
                            `Kasus *${target.reportNumber}* berstatus *${statusText}* dan belum dapat diproses lewat balasan ini.`,
                        `• Tautan: ${ghprUrl}`,
                    ],
                }),
                undefined,
                target.id,
            );
            return {
                handled: true,
                action: cmd.action,
                reportNumber: target.reportNumber,
                summary: `Balasan ${cmd.action} GHPR ${target.reportNumber} oleh ${officer.name}: ${ghprRes.error}`,
            };
        }

        if (cmd.action === 'ACCEPT') {
            await sendReply(
                buildConfirmationMessage({
                    title: '[VEKTORIS · GHPR] Konfirmasi Penerimaan Kasus Berhasil',
                    recipientName: officer.name,
                    teamLabel: 'Tim Surveilans Zoonosis',
                    bodyLines: [
                        `Dengan hormat, penerimaan kasus GHPR *${target.reportNumber}* telah berhasil dicatat di sistem.`,
                        '',
                        '• Status Terbaru: Diterima Puskesmas',
                        `• Tautan Detail & Tatalaksana VAR/Observasi: ${ghprUrl}`,
                    ],
                }),
                undefined,
                target.id,
            );
            return {
                handled: true,
                action: 'ACCEPT',
                reportNumber: target.reportNumber,
                summary: `Konfirmasi WA TERIMA GHPR ${target.reportNumber} berhasil (${officer.name})`,
            };
        }

        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS · GHPR] Konfirmasi Pengembalian Kasus Tercatat',
                recipientName: officer.name,
                teamLabel: 'Tim Surveilans Zoonosis',
                bodyLines: [
                    `Dengan hormat, kasus GHPR *${target.reportNumber}* telah dikembalikan ke Dinas Kesehatan untuk disposisi ulang wilayah.`,
                    '',
                    `• Alasan: ${cmd.reason.trim()}`,
                    `• Tautan Detail: ${ghprUrl}`,
                ],
            }),
            undefined,
            target.id,
        );
        return {
            handled: true,
            action: 'REJECT',
            reportNumber: target.reportNumber,
            summary: `Konfirmasi WA TOLAK GHPR ${target.reportNumber} berhasil (${officer.name})`,
        };
    }

    if (target.module === 'LEPTO') {
        const { acceptLeptoReport, rejectLeptoReport } = await import(
            './lepto'
        );
        const leptoUrl = await buildShortAppUrl(`/lepto/${target.id}`);
        const leptoRes =
            cmd.action === 'ACCEPT'
                ? await acceptLeptoReport(actor, target.id)
                : await rejectLeptoReport(
                      actor,
                      target.id,
                      cmd.reason.trim(),
                      'OUT_OF_AREA',
                  );

        if (!leptoRes.ok) {
            const statusText =
                LEPTO_STATUS_LABEL[target.status as LeptoReportStatus] ??
                target.status;
            await sendReply(
                buildConfirmationMessage({
                    title: '[VEKTORIS · LEPTO] Informasi Status Laporan',
                    recipientName: officer.name,
                    teamLabel: 'Tim Surveilans Zoonosis',
                    bodyLines: [
                        leptoRes.error ||
                            `Kasus *${target.reportNumber}* berstatus *${statusText}* dan belum dapat diproses lewat balasan ini.`,
                        `• Tautan: ${leptoUrl}`,
                    ],
                }),
                undefined,
                undefined,
                target.id,
            );
            return {
                handled: true,
                action: cmd.action,
                reportNumber: target.reportNumber,
                summary: `Balasan ${cmd.action} LEPTO ${target.reportNumber} oleh ${officer.name}: ${leptoRes.error}`,
            };
        }

        if (cmd.action === 'ACCEPT') {
            await sendReply(
                buildConfirmationMessage({
                    title: '[VEKTORIS · LEPTO] Konfirmasi Penerimaan Kasus Berhasil',
                    recipientName: officer.name,
                    teamLabel: 'Tim Surveilans Zoonosis',
                    bodyLines: [
                        `Dengan hormat, penerimaan kasus Leptospirosis *${target.reportNumber}* telah berhasil dicatat di sistem.`,
                        '',
                        '• Status Terbaru: Diterima Puskesmas',
                        `• Tautan Detail & Form PE: ${leptoUrl}`,
                    ],
                }),
                undefined,
                undefined,
                target.id,
            );
            return {
                handled: true,
                action: 'ACCEPT',
                reportNumber: target.reportNumber,
                summary: `Konfirmasi WA TERIMA LEPTO ${target.reportNumber} berhasil (${officer.name})`,
            };
        }

        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS · LEPTO] Konfirmasi Pengembalian Kasus Tercatat',
                recipientName: officer.name,
                teamLabel: 'Tim Surveilans Zoonosis',
                bodyLines: [
                    `Dengan hormat, kasus Leptospirosis *${target.reportNumber}* telah dikembalikan ke Dinas Kesehatan untuk disposisi ulang wilayah.`,
                    '',
                    `• Alasan: ${cmd.reason.trim()}`,
                    `• Tautan Detail: ${leptoUrl}`,
                ],
            }),
            undefined,
            undefined,
            target.id,
        );
        return {
            handled: true,
            action: 'REJECT',
            reportNumber: target.reportNumber,
            summary: `Konfirmasi WA TOLAK LEPTO ${target.reportNumber} berhasil (${officer.name})`,
        };
    }

    const { transitionReport } = await import('./report-detail');
    const result = await transitionReport(
        actor,
        target.id,
        cmd.action,
        cmd.action === 'REJECT' ? cmd.reason.trim() : undefined,
    );

    const detailUrl = await buildShortAppUrl(`/laporan/${target.id}`);

    if (!result.ok) {
        const statusText =
            (STATUS_LABEL as Record<string, string>)[target.status] ??
            target.status;
        const explanation =
            result.reason === 'ILLEGAL_STATE'
                ? `Kasus *${target.reportNumber}* saat ini berstatus *${statusText}* sehingga tidak dapat diproses ulang melalui balasan ini.`
                : result.reason === 'NOT_FOUND' || result.reason === 'FORBIDDEN'
                  ? `Kasus *${target.reportNumber}* tidak berada pada penugasan wilayah kerja Puskesmas Anda.`
                  : `Permintaan untuk kasus *${target.reportNumber}* belum dapat diproses (${result.reason}).`;

        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Informasi Status Laporan',
                recipientName: officer.name,
                bodyLines: [explanation, `• Tautan: ${detailUrl}`],
            }),
            target.id,
        );
        return {
            handled: true,
            action: cmd.action,
            reportNumber: target.reportNumber,
            summary: `Balasan ${cmd.action} ${target.reportNumber} oleh ${officer.name}: ${result.reason}`,
        };
    }

    if (cmd.action === 'ACCEPT') {
        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Konfirmasi Penerimaan Kasus Berhasil',
                recipientName: officer.name,
                bodyLines: [
                    `Dengan hormat, konfirmasi penerimaan kasus *${target.reportNumber}* telah berhasil dicatat di sistem.`,
                    '',
                    '• Status Terbaru: Diterima Puskesmas (Siap Investigasi PE)',
                    '• Batas SLA PE: 72 jam sejak penerimaan',
                    `• Tautan Detail & Form PE: ${detailUrl}`,
                ],
            }),
            target.id,
        );
        return {
            handled: true,
            action: 'ACCEPT',
            reportNumber: target.reportNumber,
            summary: `Konfirmasi WA TERIMA ${target.reportNumber} berhasil (${officer.name})`,
        };
    }

    await sendReply(
        buildConfirmationMessage({
            title: '[VEKTORIS] Konfirmasi Pengembalian Kasus Tercatat',
            recipientName: officer.name,
            bodyLines: [
                `Dengan hormat, kasus *${target.reportNumber}* telah dicatat dikembalikan ke Dinas Kesehatan untuk pemeriksaan dan disposisi ulang wilayah.`,
                '',
                `• Alasan: ${cmd.reason.trim()}`,
                `• Tautan Detail: ${detailUrl}`,
            ],
        }),
        target.id,
    );
    return {
        handled: true,
        action: 'REJECT',
        reportNumber: target.reportNumber,
        summary: `Konfirmasi WA TOLAK ${target.reportNumber} berhasil (${officer.name})`,
    };
}
