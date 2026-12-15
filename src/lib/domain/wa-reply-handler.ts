import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { reportsRS, users, waDispatches } from '../../db/schema';
import type { Actor } from '../session';
import { normalizeWaJidOrPhone } from '../openwa-webhook';
import { STATUS_LABEL } from './report-labels';
import { buildAppUrl } from './wa-templates';
import { canAccessDbd, effectiveProgramScope } from '../roles';

export type ParsedWaReplyCommand =
    | { action: 'ACCEPT'; reportNumber: string | null }
    | { action: 'REJECT'; reportNumber: string | null; reason: string };

export type ExtractedInboundWaMessage = {
    text: string;
    quotedMessageId: string | null;
};

export type WaReplyCommandResult = {
    handled: boolean;
    summary?: string;
    action?: 'ACCEPT' | 'REJECT';
    reportNumber?: string;
};

const REPORT_NUMBER_TOKEN = /^#?([A-Z]{2,8}-(?:\d{4}|\d{8})-\d{3,6})$/i;

/**
 * Extracts text body and optional quoted message ID across OpenWA / Baileys
 * `message.received` payload shapes.
 */
export function extractInboundWaMessage(
    data: Record<string, unknown>,
): ExtractedInboundWaMessage {
    const msgObj =
        data.message && typeof data.message === 'object'
            ? (data.message as Record<string, unknown>)
            : null;
    const extText =
        msgObj?.extendedTextMessage &&
        typeof msgObj.extendedTextMessage === 'object'
            ? (msgObj.extendedTextMessage as Record<string, unknown>)
            : null;

    const textCandidates = [
        data.body,
        data.text,
        data.caption,
        msgObj?.conversation,
        extText?.text,
    ];
    let text = '';
    for (const candidate of textCandidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            text = candidate.trim();
            break;
        }
    }

    const quotedMsg =
        data.quotedMsg && typeof data.quotedMsg === 'object'
            ? (data.quotedMsg as Record<string, unknown>)
            : null;
    const ctxInfo =
        data.contextInfo && typeof data.contextInfo === 'object'
            ? (data.contextInfo as Record<string, unknown>)
            : extText?.contextInfo && typeof extText.contextInfo === 'object'
              ? (extText.contextInfo as Record<string, unknown>)
              : null;

    const quotedCandidates = [
        data.quotedMessageId,
        data.quotedStanzaId,
        quotedMsg?.id,
        ctxInfo?.stanzaId,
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

/**
 * Strictly parses officer confirmation commands sent via WhatsApp reply.
 *
 * Supported formats (case-insensitive):
 * - `TERIMA` / `SIAP` / `DITERIMA`
 * - `TERIMA RS-2026-0042` / `SIAP RS-2026-0042` / `DITERIMA RS-2026-0042`
 * - `TOLAK RS-2026-0042 Alamat di luar wilayah kerja`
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

    // Normalize punctuation directly attached to the leading command word
    const firstLine = normalized.split('\n')[0]?.trim() ?? '';
    const fullCollapsed = normalized.replace(/\s+/g, ' ').trim();

    // ACCEPT: strictly keyword + optional report number ONLY (prevents "Terima kasih")
    const acceptMatch = firstLine.match(
        /^(TERIMA|SIAP|DITERIMA)(?:[\s:]+#?([A-Z]{2,8}-(?:\d{4}|\d{8})-\d{3,6}))?\s*[.!]?\s*$/i,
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
        const firstTokenMatch = parts[0]?.match(REPORT_NUMBER_TOKEN);
        if (firstTokenMatch) {
            const reportNumber = firstTokenMatch[1].toUpperCase();
            const reason = parts
                .slice(1)
                .join(' ')
                .replace(/^[-–—:]\s*/, '')
                .trim();
            return { action: 'REJECT', reportNumber, reason };
        }
        return {
            action: 'REJECT',
            reportNumber: null,
            reason: rest.replace(/^[-–—:]\s*/, '').trim(),
        };
    }

    return null;
}

function buildConfirmationMessage(params: {
    title: string;
    recipientName: string;
    bodyLines: string[];
}): string {
    return [
        `*${params.title}*`,
        '',
        `Yth. ${params.recipientName},`,
        ...params.bodyLines,
        '',
        '_Tim Surveilans DBD — Dinas Kesehatan (VEKTORIS)_',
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
            programScope: users.programScope,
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

    // Prefer a PUSKESMAS or ADMIN user if multiple accounts share a number
    const officer =
        matchedUsers.find((u) => u.role === 'PUSKESMAS') ??
        matchedUsers.find((u) => u.role === 'ADMIN') ??
        matchedUsers[0];

    const [{ dispatchWhatsApp }, { transitionReport }] = await Promise.all([
        import('../whatsapp'),
        import('./report-detail'),
    ]);

    const sendReply = async (
        message: string,
        reportRSId?: string | null,
    ): Promise<void> => {
        try {
            await dispatchWhatsApp({
                recipientPhone: cleanSender,
                recipientRole: officer.role,
                institutionId: officer.institutionId ?? null,
                reportRSId: reportRSId ?? undefined,
                eventKind: 'MANUAL_ALERT',
                message,
                bypassCooldown: true,
            });
        } catch (err) {
            console.error('[wa-reply] gagal mengirim balasan konfirmasi:', err);
        }
    };

    if (
        (officer.role !== 'PUSKESMAS' && officer.role !== 'ADMIN') ||
        !canAccessDbd(officer.role, officer.programScope)
    ) {
        await sendReply(
            buildConfirmationMessage({
                title: '[VEKTORIS] Akses Konfirmasi Tidak Tersedia',
                recipientName: officer.name,
                bodyLines: [
                    'Konfirmasi penerimaan/penolakan penugasan kasus via WhatsApp hanya dapat dilakukan oleh petugas DBD Puskesmas atau Administrator.',
                ],
            }),
        );
        return {
            handled: true,
            action: cmd.action,
            summary: `Perintah ${cmd.action} ditolak — peran ${officer.role} (${officer.programScope}) tidak berwenang`,
        };
    }

    // Resolve target report: 1) explicit reportNumber, 2) quoted WA message, 3) latest ASSIGNED report
    type TargetReport = {
        id: string;
        reportNumber: string;
        status: string;
        assignedPuskesmasId: string | null;
    };

    let target: TargetReport | undefined;

    if (cmd.reportNumber) {
        const [found] = await db
            .select({
                id: reportsRS.id,
                reportNumber: reportsRS.reportNumber,
                status: reportsRS.status,
                assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            })
            .from(reportsRS)
            .where(sql`upper(${reportsRS.reportNumber}) = ${cmd.reportNumber}`)
            .limit(1);
        target = found;
    } else {
        if (params.quotedMessageId) {
            const [quotedDispatch] = await db
                .select({ reportRSId: waDispatches.reportRSId })
                .from(waDispatches)
                .where(
                    eq(
                        waDispatches.externalMessageId,
                        params.quotedMessageId,
                    ),
                )
                .orderBy(desc(waDispatches.createdAt))
                .limit(1);

            if (quotedDispatch?.reportRSId) {
                const [found] = await db
                    .select({
                        id: reportsRS.id,
                        reportNumber: reportsRS.reportNumber,
                        status: reportsRS.status,
                        assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                    })
                    .from(reportsRS)
                    .where(eq(reportsRS.id, quotedDispatch.reportRSId))
                    .limit(1);
                target = found;
            }
        }

        if (!target) {
            const [latest] = await db
                .select({
                    id: reportsRS.id,
                    reportNumber: reportsRS.reportNumber,
                    status: reportsRS.status,
                    assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                })
                .from(reportsRS)
                .where(
                    officer.role === 'PUSKESMAS' && officer.institutionId
                        ? and(
                              eq(reportsRS.status, 'ASSIGNED'),
                              eq(
                                  reportsRS.assignedPuskesmasId,
                                  officer.institutionId,
                              ),
                          )
                        : eq(reportsRS.status, 'ASSIGNED'),
                )
                .orderBy(desc(reportsRS.assignedAt), desc(reportsRS.createdAt))
                .limit(1);
            target = latest;
        }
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
                    'Silakan sertakan nomor laporan secara lengkap, contoh: *TERIMA RS-2026-0042* atau cek langsung di aplikasi VEKTORIS.',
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
            target.id,
        );
        return {
            handled: true,
            action: 'REJECT',
            reportNumber: target.reportNumber,
            summary: `Balasan TOLAK ${target.reportNumber} oleh ${officer.name}: alasan terlalu singkat`,
        };
    }

    const actor: Actor = {
        userId: officer.id,
        email: officer.email,
        role: officer.role,
        programScope: effectiveProgramScope(officer.role, officer.programScope),
        institutionId: officer.institutionId ?? null,
    };

    const result = await transitionReport(
        actor,
        target.id,
        cmd.action,
        cmd.action === 'REJECT' ? cmd.reason.trim() : undefined,
    );

    const detailUrl = buildAppUrl(`/laporan/${target.id}`);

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
