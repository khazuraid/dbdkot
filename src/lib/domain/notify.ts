import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { orAny } from '@/db/sql-helpers';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    ghprReports,
    institutions,
    leptospirosisReports,
    notifications,
    paghbtbReports,
    reportsRS,
    users,
    waDispatches,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii } from '@/lib/crypto';
import { buildRecipientMessageVariant } from '@/lib/openwa-webhook';
import {
    enqueueClusterDetector,
    enqueuePeSla,
    enqueueSla,
    enqueueWhatsAppDispatch,
    isWaWorkerAlive,
    type WhatsAppDispatchJob,
} from '@/lib/queue';
import {
    getModuleMatrixTargets,
    normalizeRoleProfile,
    sanitizeRoleProfiles,
} from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, canSendManualWa, type Actor } from '@/lib/session';
import { shortenAppUrlsInMessage } from '@/lib/short-links';
import {
    type DispatchWhatsAppResult,
    dispatchWhatsApp,
    normalizeIndonesianPhone,
    type WaEventKind,
} from '@/lib/whatsapp';
import {
    assignReportByKelurahan,
    findPuskesmasByKelurahan,
} from './assignment';
import {
    buildGhprManualNotifyTargets,
    canManageGhprReport,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_STATUS_LABEL,
    type GhprManualNotifyTarget,
    type GhprManualNotifyTargetOption,
} from './ghpr-labels';
import {
    buildLeptoManualNotifyTargets,
    canManageLeptoPe,
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_OUTCOME_LABEL,
    LEPTO_STATUS_LABEL,
    type LeptoManualNotifyTarget,
    type LeptoManualNotifyTargetOption,
} from './lepto-labels';
import {
    buildPaghbtbManualNotifyTargets,
    canManagePaghbtbReport,
    getPaghbtbAgentLabel,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_STATUS_LABEL,
    type PaghbtbAntivenomType,
    type PaghbtbEnvenomationGrade,
    type PaghbtbManualNotifyTarget,
    type PaghbtbManualNotifyTargetOption,
} from './paghbtb-labels';
import {
    isBlockedByWaChannelGate,
    isUserEligibleForProgramNotification,
    type NotificationProgram,
    prioritizePuskesmasWaRecipients,
} from './program-officers';
import { getRolePermissionsMap } from './role-permissions';
import {
    buildDefaultManualNotifyMessage,
    buildManualNotifyTargets,
    type ManualNotifyContext,
    type ManualNotifyTarget,
    type ManualNotifyTargetOption,
    matchesDinkesRecipient,
    type PuskesmasOfficerOption,
} from './report-labels';
import { reportTenantScopeSql } from './reports';
import { resolveNewCaseWaTargets } from './wa-routing';
import {
    buildManualWaTemplate,
    buildWaGhprMessage,
    buildWaLeptoMessage,
    buildWaPaghbtbMessage,
    buildWaReportMessage,
    resolveManualWaCopy,
} from './wa-templates';

export type {
    ManualNotifyContext,
    ManualNotifyTarget,
    ManualNotifyTargetOption,
    PuskesmasOfficerOption,
};
export {
    buildDefaultManualNotifyMessage,
    buildManualNotifyTargets,
    matchesDinkesRecipient,
};

function decryptPiiSafe(encrypted: string | null | undefined): string | null {
    if (!encrypted) return null;
    try {
        const plain = decryptPii(encrypted).trim();
        return plain || null;
    } catch {
        return null;
    }
}

export type NotifyTarget =
    | { kind: 'USER'; userId: string; program?: NotificationProgram }
    | {
          kind: 'INSTITUTION';
          institutionId: string;
          /**
           * Program that owns the notification. When set, accounts that are
           * provably bound to the other program (a DBD-only officer inside a
           * Puskesmas, for instance) are skipped instead of being notified
           * about zoonosis cases they do not handle.
           */
          program?: NotificationProgram;
      }
    | {
          kind: 'ROLE';
          role: 'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT';
          roleProfileOnly?: string | null;
          excludeRoleProfiles?: string[];
          program?: NotificationProgram;
      };

function matchesExcludedProfilesOnly(
    user: {
        roleProfile?: string | null;
        roleProfiles?: readonly string[] | null;
    },
    excludeRoleProfiles?: readonly string[] | null,
): boolean {
    if (!excludeRoleProfiles || excludeRoleProfiles.length === 0) {
        return false;
    }
    const excluded = new Set(excludeRoleProfiles);
    const explicit = sanitizeRoleProfiles(user.roleProfiles);
    const normalizedPrimary = normalizeRoleProfile(user.roleProfile);
    const profiles =
        explicit.length > 0
            ? explicit
            : normalizedPrimary
              ? [normalizedPrimary]
              : [];
    if (profiles.length === 0) {
        return false;
    }
    return profiles.every((p) => excluded.has(p));
}

function roleProfileFilterSql(roleProfile: string) {
    return orAny(
        eq(users.roleProfile, roleProfile),
        sql`${roleProfile} = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[]))`,
    );
}

function roleRecipientCondition(
    role: 'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT',
) {
    if (role === 'DINKES') {
        // Semua akun tingkat kota (DINKES, ADMIN/SUPER_ADMIN, DINKES_LINSEK, DKPPP).
        // Penerimaan aktual per modul dikontrol penuh oleh ceklis Hak Akses.
        return orAny(
            eq(users.role, 'DINKES'),
            eq(users.role, 'ADMIN'),
            inArray(users.roleProfile, [
                'SUPER_ADMIN',
                'DINKES',
                'DINKES_LINSEK',
                'DKPPP',
            ]),
            sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['SUPER_ADMIN', 'DINKES', 'DINKES_LINSEK', 'DKPPP']::text[]`,
        );
    }
    return eq(users.role, role);
}

export type ManualNotifyResult =
    | {
          ok: true;
          inAppCount: number;
          waOptInCount: number;
          waQueuedCount: number;
          waDirectCount: number;
          waSentCount: number;
          waFailedCount: number;
          waFallbackCount: number;
          waSkippedCount: number;
          waErrorSummary: string | null;
          targetLabel: string;
      }
    | { ok: false; error: string };

export type DirectWaJobResult = {
    results: DispatchWhatsAppResult[];
    sentCount: number;
    failedCount: number;
    fallbackCount: number;
    skippedCount: number;
    retryableError: string | null;
    errorSummary: string | null;
    succeededPhones: string[];
};

const DBD_EVENT_KINDS = new Set<string>([
    'ASSIGNMENT',
    'NEW_REPORT',
    'REPORT_REJECTED',
    'CLUSTER_ALERT',
    'SLA_WARNING_6H',
    'SLA_ESCALATION_24H',
    'PE_SLA_WARNING',
    'PE_SLA_WARNING_12H',
    'PE_STARTED',
    'PE_COMPLETED',
    'PE_VERIFIED',
    'PE_REJECTED',
    'FOGGING_REQUIRED',
    'FOGGING_SCHEDULED',
    'FOGGING_H_MINUS_1',
    'FOGGING_DAY_0',
    'FOGGING_COMPLETED',
    'CROSS_BORDER',
]);

/**
 * Infers the owning surveillance program of a WA dispatch job so recipient
 * filtering never mixes DBD, GHPR, PAGHBTB, and Leptospirosis audiences.
 */
export function inferWaJobProgram(
    job: Pick<
        WhatsAppDispatchJob,
        | 'reportRSId'
        | 'ghprReportId'
        | 'paghbtbReportId'
        | 'leptoReportId'
        | 'eventKind'
    >,
): NotificationProgram | undefined {
    if (job.paghbtbReportId || job.eventKind.startsWith('PAGHBTB_')) {
        return 'PAGHBTB';
    }
    if (job.ghprReportId || job.eventKind.startsWith('GHPR_')) {
        return 'GHPR';
    }
    if (job.leptoReportId || job.eventKind.startsWith('LEPTO_')) {
        return 'LEPTO';
    }
    if (job.reportRSId || DBD_EVENT_KINDS.has(job.eventKind)) {
        return 'DBD';
    }
    return undefined;
}

/**
 * In-app notification fan-out. C8 in the audit: the prototype's realtime
 * channel was unauthenticated and clients could join any user's room. Rows are
 * written here, per recipient, and read through an authenticated route — so a
 * client can only ever receive its own notifications.
 */
export async function insertNotifications(
    target: NotifyTarget,
    payload: {
        title: string;
        message: string;
        type: string;
        entityType?: string;
        entityId?: string;
    },
): Promise<number> {
    const db = getDb();

    const recipients = await (async () => {
        const templateByProfile = await getRolePermissionsMap();

        if (target.kind === 'USER') {
            const rows = await db
                .select({
                    id: users.id,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(eq(users.id, target.userId))
                .limit(1);
            return rows.filter((u) =>
                isUserEligibleForProgramNotification(
                    u,
                    target.program,
                    undefined,
                    {
                        channel: 'IN_APP',
                        eventKind: payload.type,
                        templateByProfile,
                    },
                ),
            );
        }

        if (target.kind === 'INSTITUTION') {
            const rows = await db
                .select({
                    id: users.id,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(
                    and(
                        eq(users.institutionId, target.institutionId),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                    ),
                );
            return rows.filter((u) =>
                isUserEligibleForProgramNotification(
                    u,
                    target.program,
                    undefined,
                    {
                        channel: 'IN_APP',
                        eventKind: payload.type,
                        templateByProfile,
                    },
                ),
            );
        }

        if (target.role === 'DINKES') {
            await ensureDatabaseSchema();
        }
        const rows = await db
            .select({
                id: users.id,
                role: users.role,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                programScope: users.programScope,
                customPermissions: users.customPermissions,
            })
            .from(users)
            .where(
                and(
                    roleRecipientCondition(target.role),
                    ...(target.roleProfileOnly
                        ? [roleProfileFilterSql(target.roleProfileOnly)]
                        : []),
                    eq(users.isActive, true),
                    eq(users.status, 'APPROVED'),
                ),
            );
        return rows.filter(
            (u) =>
                !matchesExcludedProfilesOnly(u, target.excludeRoleProfiles) &&
                isUserEligibleForProgramNotification(
                    u,
                    target.program,
                    target.role,
                    {
                        channel: 'IN_APP',
                        eventKind: payload.type,
                        templateByProfile,
                    },
                ),
        );
    })();

    if (recipients.length === 0) {
        return 0;
    }

    // `onConflictDoNothing` covers the partial unique index on SLA_BREACH rows:
    // a second reminder for the same report and user on the same day is dropped
    // by the database, which is the only place the race can be settled.
    await db
        .insert(notifications)
        .values(
            recipients.map((r) => ({
                userId: r.id,
                title: payload.title,
                message: payload.message,
                type: payload.type,
                entityType: payload.entityType ?? null,
                entityId: payload.entityId ?? null,
            })),
        )
        .onConflictDoNothing();

    return recipients.length;
}

/**
 * Resolves deduplicated Indonesian WhatsApp recipient numbers for a dispatch job.
 * - Explicit `recipientPhone` is normalized and returned directly.
 * - Role-based resolution queries active approved opt-in users.
 * - For `DINKES` the opt-in officers are resolved first and
 *   `DINKES_ALERT_PHONE` is used only when nobody opted in.
 */
export async function resolveWaRecipients(params: {
    recipientPhone?: string | null;
    recipientRole?: string | null;
    recipientRoleProfile?: string | null;
    excludeRoleProfiles?: string[] | null;
    institutionId?: string | null;
    program?: NotificationProgram;
    eventKind?: string | null;
}): Promise<string[]> {
    const explicit = normalizeIndonesianPhone(params.recipientPhone ?? '');
    if (explicit) {
        return [explicit];
    }

    // Fail-closed: never broadcast across every Puskesmas/RS in the city
    // when an institution-scoped recipient is missing its institutionId.
    if (
        (params.recipientRole === 'PUSKESMAS' ||
            params.recipientRole === 'RUMAH_SAKIT') &&
        !params.institutionId
    ) {
        console.error('[wa] blocked unscoped institution recipient resolution', {
            recipientRole: params.recipientRole,
            program: params.program,
        });
        return [];
    }

    const phones: string[] = [];
    let dinkesBlockedByWaGate = false;
    if (params.recipientRole) {
        const targetRole = params.recipientRole as
            'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT';
        if (targetRole === 'DINKES') {
            await ensureDatabaseSchema();
        }
        const templateByProfile = await getRolePermissionsMap();

        const roleCondition =
            targetRole === 'DINKES' || targetRole === 'ADMIN'
                ? and(
                      roleRecipientCondition(targetRole),
                      ...(params.recipientRoleProfile
                          ? [roleProfileFilterSql(params.recipientRoleProfile)]
                          : []),
                      ...(params.institutionId
                          ? [eq(users.institutionId, params.institutionId)]
                          : []),
                  )
                : and(
                      eq(users.institutionId, params.institutionId!),
                      eq(users.role, targetRole),
                  );

        const recipients = await getDb()
            .select({
                phone: users.whatsappPhone,
                role: users.role,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                programScope: users.programScope,
                customPermissions: users.customPermissions,
            })
            .from(users)
            .where(
                and(
                    roleCondition,
                    eq(users.whatsappOptIn, true),
                    eq(users.isActive, true),
                    eq(users.status, 'APPROVED'),
                    isNotNull(users.whatsappPhone),
                ),
            )
            .limit(100);

        const eligible = recipients.filter(
            (r) =>
                Boolean(r.phone) &&
                !((targetRole === 'DINKES' || targetRole === 'ADMIN') &&
                    matchesExcludedProfilesOnly(
                        r,
                        params.excludeRoleProfiles,
                    )) &&
                isUserEligibleForProgramNotification(
                    r,
                    params.program,
                    targetRole,
                    {
                        channel: 'WA',
                        eventKind: params.eventKind,
                        templateByProfile,
                    },
                ),
        );

        if (
            targetRole === 'DINKES' &&
            eligible.length === 0 &&
            params.eventKind !== 'TEST' &&
            recipients.some(
                (r) =>
                    Boolean(r.phone) &&
                    isBlockedByWaChannelGate(
                        r,
                        params.program,
                        templateByProfile,
                    ),
            )
        ) {
            dinkesBlockedByWaGate = true;
        }

        const prioritized =
            targetRole === 'PUSKESMAS' && params.program
                ? prioritizePuskesmasWaRecipients(eligible, params.program)
                : eligible;

        for (const r of prioritized) {
            if (r.phone) {
                phones.push(r.phone);
            }
        }
    }

    // Env fallback exists so alerts still have a destination when no officer has
    // opted in. It used to be appended unconditionally, which made a single
    // number receive every event of every program forever — so it only applies
    // when role resolution produced nothing AND WA wasn't intentionally disabled
    // via the Role Matrix.
    if (
        params.recipientRole === 'DINKES' &&
        !params.recipientRoleProfile &&
        phones.length === 0 &&
        !dinkesBlockedByWaGate
    ) {
        const fallbackDinkes = process.env.DINKES_ALERT_PHONE?.trim();
        if (fallbackDinkes) {
            phones.push(fallbackDinkes);
        }
    }

    return Array.from(
        new Set(phones.map((p) => normalizeIndonesianPhone(p)).filter(Boolean)),
    ).slice(0, 20);
}

/**
 * Executes a WhatsApp dispatch job immediately (used by both the BullMQ worker
 * and smart hybrid direct fallback / manual notifications).
 */
export async function dispatchWaJobDirect(
    job: WhatsAppDispatchJob,
): Promise<DirectWaJobResult> {
    const program = inferWaJobProgram(job);

    const alreadySentSet = new Set(
        (job.alreadySentPhones ?? [])
            .map((p) => normalizeIndonesianPhone(p))
            .filter(Boolean),
    );

    const allTargetPhones = await resolveWaRecipients({
        recipientPhone: job.recipientPhone,
        recipientRole: job.recipientRole,
        recipientRoleProfile: job.recipientRoleProfile,
        excludeRoleProfiles: job.excludeRoleProfiles,
        institutionId: job.institutionId,
        program,
        eventKind: job.eventKind,
    });

    const uniquePhones =
        alreadySentSet.size > 0
            ? allTargetPhones.filter((p) => !alreadySentSet.has(p))
            : allTargetPhones;
    const skippedAlreadySent = allTargetPhones.length - uniquePhones.length;

    if (allTargetPhones.length === 0) {
        const reasonText =
            'Belum ada petugas tujuan yang mengaktifkan nomor WhatsApp.';
        const [row] = await getDb()
            .insert(waDispatches)
            .values({
                recipientPhone: '-',
                recipientRole: job.recipientRole ?? null,
                institutionId: job.institutionId ?? null,
                reportRSId: job.reportRSId ?? null,
                ghprReportId: job.ghprReportId ?? null,
                paghbtbReportId: job.paghbtbReportId ?? null,
                leptoReportId: job.leptoReportId ?? null,
                eventKind: job.eventKind,
                message: job.message,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    reason: 'NO_RECIPIENT_PHONE',
                    note: reasonText,
                },
            })
            .returning({ id: waDispatches.id });

        return {
            results: [
                {
                    id: row.id,
                    providerMode: 'LOCAL_FALLBACK',
                    deliveryStatus: 'FALLBACK_LOGGED',
                    detail: reasonText,
                    retryable: false,
                },
            ],
            sentCount: 0,
            failedCount: 0,
            fallbackCount: 1,
            skippedCount: 0,
            retryableError: null,
            errorSummary: reasonText,
            succeededPhones: [],
        };
    }

    if (uniquePhones.length === 0) {
        return {
            results: [],
            sentCount: 0,
            failedCount: 0,
            fallbackCount: 0,
            skippedCount: skippedAlreadySent,
            retryableError: null,
            errorSummary: null,
            succeededPhones: Array.from(alreadySentSet),
        };
    }

    const results: DispatchWhatsAppResult[] = [];
    const succeededPhones: string[] = Array.from(alreadySentSet);
    let sentCount = 0;
    let failedCount = 0;
    let fallbackCount = 0;
    let skippedCount = skippedAlreadySent;
    let retryableError: string | null = null;
    let errorSummary: string | null = null;

    const messageWithShortLinks = await shortenAppUrlsInMessage(job.message);

    for (let i = 0; i < uniquePhones.length; i++) {
        if (i > 0 && results[i - 1]?.providerMode === 'WEBHOOK') {
            // Human-like 4-9s inter-recipient pacing jitter to reduce bulk ban risk
            const jitterMs = 4_000 + Math.floor(Math.random() * 5_000);
            await new Promise((resolve) => setTimeout(resolve, jitterMs));
        }

        const personalizedMessage = buildRecipientMessageVariant(
            messageWithShortLinks,
            i,
            uniquePhones.length,
        );

        const res = await dispatchWhatsApp({
            recipientPhone: uniquePhones[i],
            recipientRole: job.recipientRole,
            institutionId: job.institutionId ?? null,
            reportRSId: job.reportRSId,
            ghprReportId: job.ghprReportId,
            paghbtbReportId: job.paghbtbReportId,
            leptoReportId: job.leptoReportId,
            eventKind: job.eventKind,
            alertSeverity: job.alertSeverity,
            alertCode: job.alertCode,
            message: personalizedMessage,
            bypassCooldown: job.bypassCooldown,
        });
        results.push(res);

        if (
            res.deliveryStatus === 'SENT' ||
            res.deliveryStatus === 'DELIVERED' ||
            res.deliveryStatus === 'READ'
        ) {
            sentCount += 1;
            succeededPhones.push(uniquePhones[i]);
        } else if (res.deliveryStatus === 'FAILED') {
            failedCount += 1;
            const detail =
                res.errorDetail ?? res.detail ?? 'Pengiriman WA gagal';
            errorSummary ??= detail;
            if (res.retryable && !retryableError) {
                retryableError = detail;
            }
        } else if (res.detail?.toLowerCase().includes('cooldown')) {
            skippedCount += 1;
        } else {
            fallbackCount += 1;
            if (res.detail) errorSummary ??= res.detail;
        }
    }

    return {
        results,
        sentCount,
        failedCount,
        fallbackCount,
        skippedCount,
        retryableError,
        errorSummary,
        succeededPhones,
    };
}

/**
 * Smart Hybrid WhatsApp dispatcher:
 * - Never broadcasts PUSKESMAS/RUMAH_SAKIT without an institutionId or phone.
 * - If the dedicated BullMQ worker heartbeat is alive, enqueues onto Redis/BullMQ.
 * - If Redis is unavailable or the worker is offline, falls back immediately to
 *   `dispatchWaJobDirect()` so notifications are never silently dropped or stuck.
 */
export async function enqueueWaSafe(
    job: WhatsAppDispatchJob,
): Promise<boolean> {
    if (
        (job.recipientRole === 'PUSKESMAS' ||
            job.recipientRole === 'RUMAH_SAKIT') &&
        !job.recipientPhone &&
        !job.institutionId
    ) {
        console.error('[wa] blocked unscoped institution broadcast', {
            recipientRole: job.recipientRole,
            eventKind: job.eventKind,
            reportRSId: job.reportRSId,
        });
        return false;
    }

    try {
        const workerAlive = await isWaWorkerAlive();
        if (workerAlive) {
            await enqueueWhatsAppDispatch(job);
            return true;
        }
    } catch (err) {
        console.error(
            '[wa] gagal enqueue ke BullMQ, fallback kirim langsung:',
            err,
        );
    }

    try {
        await dispatchWaJobDirect(job);
        return true;
    } catch (err) {
        console.error('[wa] gagal kirim langsung WhatsApp dispatch:', err);
        return false;
    }
}

/**
 * Shared post-submission fan-out for newly submitted reports and drafts
 * promoted to submitted: assigns Puskesmas by kelurahan, sends in-app + WA
 * notifications, and schedules SLA + spatial cluster jobs.
 */
export async function notifySubmittedReport(params: {
    reportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhone?: string | null;
    caseType: string;
    admissionDate?: Date | string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    rt?: string | null;
    rw?: string | null;
    kota: string | null;
    isCrossBorder: boolean;
    isPuskesmasPoli: boolean;
    isDirectlyAccepted?: boolean;
    reporterRole?: Role;
    sourceFacilityName?: string | null;
    hasCoordinates: boolean;
}): Promise<void> {
    const kelLabel = params.kelurahan ?? '-';
    const kecLabel = params.kecamatan ?? '-';
    const directAccepted = params.isDirectlyAccepted ?? params.isPuskesmasPoli;
    const effectiveReporterRole: Role =
        params.reporterRole ??
        (directAccepted || params.isPuskesmasPoli
            ? 'PUSKESMAS'
            : 'RUMAH_SAKIT');
    const waIdentity = {
        reportId: params.reportId,
        reportNumber: params.reportNumber,
        patientNik: params.patientNik,
        patientName: params.patientName,
        patientAddress: params.patientAddress,
        patientPhone: params.patientPhone,
        caseType: params.caseType,
        admissionDate: params.admissionDate,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        rt: params.rt,
        rw: params.rw,
        kota: params.kota,
        sourceFacilityName: params.sourceFacilityName,
    };

    if (params.isCrossBorder) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: 'Kasus luar wilayah terdeteksi',
                message: `Laporan ${params.reportNumber} berdomisili di ${params.kota ?? '-'} dan menunggu disposisi Dinkes.`,
                type: 'CROSS_BORDER',
                entityType: 'REPORT_RS',
                entityId: params.reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            reportRSId: params.reportId,
            eventKind: 'CROSS_BORDER',
            message: buildWaReportMessage({
                ...waIdentity,
                eventKind: 'CROSS_BORDER',
                statusOrSla: `Domisili luar wilayah (${params.kota ?? '-'}) — menunggu disposisi Dinkes`,
            }),
        });
    } else if (!directAccepted) {
        let assignedPuskesmasId: string | null = null;
        let dinkesWaSent = false;

        try {
            const assignRes = await assignReportByKelurahan(params.reportId);
            if (assignRes.assigned) {
                assignedPuskesmasId = assignRes.puskesmasId;
            } else if (assignRes.reason === 'ALREADY_ASSIGNED') {
                const [existingRow] = await getDb()
                    .select({
                        assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                    })
                    .from(reportsRS)
                    .where(eq(reportsRS.id, params.reportId))
                    .limit(1);
                assignedPuskesmasId = existingRow?.assignedPuskesmasId ?? null;
            }

            const waTargets = resolveNewCaseWaTargets(effectiveReporterRole, {
                hasAssignedPuskesmas: Boolean(assignedPuskesmasId),
                isCrossBorder: false,
            });

            if (assignedPuskesmasId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: assignedPuskesmasId,
                        program: 'DBD',
                    },
                    {
                        title: 'Laporan kasus baru masuk',
                        message: `Laporan ${params.reportNumber} (${params.caseType}) di Kel. ${kelLabel} menunggu verifikasi Puskesmas (SLA 24 jam).`,
                        type: 'ASSIGNMENT',
                        entityType: 'REPORT_RS',
                        entityId: params.reportId,
                    },
                );
                if (waTargets.notifyPuskesmasWa) {
                    await enqueueWaSafe({
                        recipientPhone: '',
                        recipientRole: 'PUSKESMAS',
                        institutionId: assignedPuskesmasId,
                        reportRSId: params.reportId,
                        eventKind: 'ASSIGNMENT',
                        message: buildWaReportMessage({
                            ...waIdentity,
                            eventKind: 'ASSIGNMENT',
                            statusOrSla:
                                'Ditugaskan ke Puskesmas — mohon verifikasi sebelum batas SLA 24 jam',
                        }),
                    });
                }
            } else {
                const reasonLabel = assignRes.assigned
                    ? 'UNMAPPED'
                    : assignRes.reason;
                await insertNotifications(
                    { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                    {
                        title: 'Laporan perlu disposisi manual',
                        message: `Laporan ${params.reportNumber} di Kel. ${kelLabel} belum terpetakan ke Puskesmas aktif (${reasonLabel}).`,
                        type: 'ASSIGNMENT',
                        entityType: 'REPORT_RS',
                        entityId: params.reportId,
                    },
                );
                await enqueueWaSafe({
                    recipientPhone: '',
                    recipientRole: 'DINKES',
                    reportRSId: params.reportId,
                    eventKind: 'ASSIGNMENT',
                    message: buildWaReportMessage({
                        ...waIdentity,
                        eventKind: 'ASSIGNMENT',
                        includeReplyInstructions: false,
                        statusOrSla:
                            'Belum terpetakan ke Puskesmas aktif — perlu disposisi manual Dinkes',
                        pathOverride: '/admin/koreksi-wilayah',
                    }),
                });
                dinkesWaSent = true;
            }
        } catch (err) {
            console.error('[laporan] auto-assign inline error:', err);
        }

        const postAssignWaTargets = resolveNewCaseWaTargets(
            effectiveReporterRole,
            {
                hasAssignedPuskesmas: Boolean(assignedPuskesmasId),
                isCrossBorder: false,
            },
        );

        try {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                {
                    title: 'Laporan kasus DBD baru',
                    message: `Laporan ${params.reportNumber} (${params.caseType}) diterima dari faskes di Kel. ${kelLabel}, Kec. ${kecLabel}.`,
                    type: 'NEW_REPORT',
                    entityType: 'REPORT_RS',
                    entityId: params.reportId,
                },
            );
            if (postAssignWaTargets.notifyDinkesWa && !dinkesWaSent) {
                await enqueueWaSafe({
                    recipientPhone: '',
                    recipientRole: 'DINKES',
                    reportRSId: params.reportId,
                    eventKind: 'NEW_REPORT',
                    message: buildWaReportMessage({
                        ...waIdentity,
                        eventKind: 'NEW_REPORT',
                        includeReplyInstructions: false,
                        statusOrSla: `Kasus DBD baru dari ${params.sourceFacilityName ?? 'Faskes'} (Kel. ${kelLabel})`,
                    }),
                });
            }
        } catch (err) {
            console.error('[laporan] dinkes notification error:', err);
        }

        try {
            await enqueueSla(params.reportId);
        } catch (err) {
            console.error('[laporan] gagal enqueue SLA:', err);
        }
    } else {
        const originNote =
            !params.isPuskesmasPoli && params.sourceFacilityName
                ? `sumber ${params.sourceFacilityName} oleh Puskesmas`
                : 'Poli Puskesmas';
        try {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                {
                    title: params.isPuskesmasPoli
                        ? 'Laporan kasus DBD dari Poli Puskesmas'
                        : 'Laporan kasus DBD dicatat Puskesmas (Sumber RS)',
                    message: `Laporan ${params.reportNumber} (${params.caseType}) dicatat (${originNote}) di Kel. ${kelLabel}.`,
                    type: 'NEW_REPORT',
                    entityType: 'REPORT_RS',
                    entityId: params.reportId,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                reportRSId: params.reportId,
                eventKind: 'NEW_REPORT',
                message: buildWaReportMessage({
                    ...waIdentity,
                    eventKind: 'NEW_REPORT',
                    sourceFacilityName: params.sourceFacilityName ?? originNote,
                    statusOrSla: `Dicatat (${originNote}) — siap investigasi PE (SLA 72 jam)`,
                }),
            });
        } catch (err) {
            console.error('[laporan] poli dinkes notification error:', err);
        }

        try {
            await enqueuePeSla(params.reportId);
        } catch (err) {
            console.error('[laporan] gagal enqueue PE SLA 72h:', err);
        }
    }

    if (params.hasCoordinates) {
        try {
            await enqueueClusterDetector(params.reportId);
        } catch (err) {
            console.error('[laporan] gagal enqueue cluster detector:', err);
        }
    }
}

function roleForInstitutionType(
    type: string | null | undefined,
): 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT' {
    if (type === 'PUSKESMAS') return 'PUSKESMAS';
    if (type === 'DINAS_KESEHATAN') return 'DINKES';
    return 'RUMAH_SAKIT';
}

type ManualTargetScope = {
    notifyTarget?: NotifyTarget;
    waRole: 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT' | 'PATIENT';
    waRoleProfile?: string | null;
    waExcludeRoleProfiles?: string[];
    waInstitutionId: string | null;
    waPhoneOverride?: string;
    messageOverride?: string;
};

async function executeManualWaTargets(params: {
    program: NotificationProgram;
    targets: ManualTargetScope[];
    isRoleMatrix: boolean;
    sendInApp: boolean;
    sendWhatsApp: boolean;
    title: string;
    message: string;
    notifType: string;
    entityType:
        | 'REPORT_RS'
        | 'GHPR_REPORT'
        | 'PAGHBTB_REPORT'
        | 'LEPTO_REPORT';
    entityId: string;
    reportIds: {
        reportRSId?: string;
        ghprReportId?: string;
        paghbtbReportId?: string;
        leptoReportId?: string;
    };
}): Promise<{
    inAppCount: number;
    waOptInCount: number;
    waQueuedCount: number;
    waDirectCount: number;
    waSentCount: number;
    waFailedCount: number;
    waFallbackCount: number;
    waSkippedCount: number;
    waErrorSummary: string | null;
}> {
    let inAppCount = 0;
    const optInPhonesSet = new Set<string>();
    const sentPhonesAcrossTargets = new Set<string>();
    let waDirectCount = 0;
    let waSentCount = 0;
    let waFailedCount = 0;
    let waFallbackCount = 0;
    let waSkippedCount = 0;
    let waErrorSummary: string | null = null;
    let dispatchedAnyScope = false;

    for (const t of params.targets) {
        const effectiveMessage = t.messageOverride ?? params.message;
        if (params.sendInApp && t.notifyTarget) {
            inAppCount += await insertNotifications(t.notifyTarget, {
                title: params.title,
                message: effectiveMessage,
                type: params.notifType,
                entityType: params.entityType,
                entityId: params.entityId,
            });
        }

        if (params.sendWhatsApp) {
            const resolvedPhones = await resolveWaRecipients({
                recipientPhone: t.waPhoneOverride ?? '',
                recipientRole: t.waPhoneOverride ? undefined : t.waRole,
                recipientRoleProfile: t.waPhoneOverride
                    ? undefined
                    : t.waRoleProfile,
                excludeRoleProfiles: t.waPhoneOverride
                    ? undefined
                    : t.waExcludeRoleProfiles,
                institutionId: t.waInstitutionId,
                program: params.program,
                eventKind: 'MANUAL_ALERT',
            });
            for (const p of resolvedPhones) optInPhonesSet.add(p);

            if (params.isRoleMatrix && resolvedPhones.length === 0) {
                continue;
            }

            dispatchedAnyScope = true;
            const directRes = await dispatchWaJobDirect({
                recipientPhone: t.waPhoneOverride ?? '',
                recipientRole: t.waPhoneOverride ? undefined : t.waRole,
                recipientRoleProfile: t.waPhoneOverride
                    ? undefined
                    : t.waRoleProfile,
                excludeRoleProfiles: t.waPhoneOverride
                    ? undefined
                    : t.waExcludeRoleProfiles,
                institutionId: t.waInstitutionId,
                ...params.reportIds,
                eventKind: 'MANUAL_ALERT',
                message: effectiveMessage,
                bypassCooldown: true,
                alreadySentPhones: Array.from(sentPhonesAcrossTargets),
            });

            for (const p of directRes.succeededPhones) {
                sentPhonesAcrossTargets.add(p);
            }
            waDirectCount += directRes.results.length;
            waSentCount += directRes.sentCount;
            waFailedCount += directRes.failedCount;
            waFallbackCount += directRes.fallbackCount;
            waSkippedCount += directRes.skippedCount;
            if (directRes.errorSummary) {
                waErrorSummary ??= directRes.errorSummary;
            }
        }
    }

    if (
        params.sendWhatsApp &&
        params.isRoleMatrix &&
        !dispatchedAnyScope &&
        optInPhonesSet.size === 0
    ) {
        const reasonText = `Belum ada sasaran aktif modul ${params.program} dengan ceklis WhatsApp di Matriks Role & Hak Akses dan nomor WA opt-in.`;
        await getDb()
            .insert(waDispatches)
            .values({
                recipientPhone: '-',
                recipientRole: 'DINKES',
                institutionId: null,
                reportRSId: params.reportIds.reportRSId ?? null,
                ghprReportId: params.reportIds.ghprReportId ?? null,
                paghbtbReportId: params.reportIds.paghbtbReportId ?? null,
                leptoReportId: params.reportIds.leptoReportId ?? null,
                eventKind: 'MANUAL_ALERT',
                message: params.message,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    reason: 'NO_MATRIX_WA_RECIPIENT',
                    note: reasonText,
                },
            });
        waDirectCount += 1;
        waFallbackCount += 1;
        waErrorSummary = reasonText;
    }

    return {
        inAppCount,
        waOptInCount: optInPhonesSet.size,
        waQueuedCount: 0,
        waDirectCount,
        waSentCount,
        waFailedCount,
        waFallbackCount,
        waSkippedCount,
        waErrorSummary,
    };
}

export async function listPuskesmasWaOfficers(
    puskesmasIds: string[],
    program?: NotificationProgram,
): Promise<Record<string, PuskesmasOfficerOption[]>> {
    const uniqueIds = Array.from(new Set(puskesmasIds.filter(isValidUuid)));
    if (uniqueIds.length === 0) return {};

    const templateByProfile = await getRolePermissionsMap();

    const rows = await getDb()
        .select({
            id: users.id,
            name: users.name,
            institutionId: users.institutionId,
            phone: users.whatsappPhone,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            programScope: users.programScope,
            customPermissions: users.customPermissions,
        })
        .from(users)
        .where(
            and(
                eq(users.role, 'PUSKESMAS'),
                inArray(users.institutionId, uniqueIds),
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
                eq(users.whatsappOptIn, true),
                isNotNull(users.whatsappPhone),
            ),
        )
        .orderBy(asc(users.name));

    const grouped: Record<string, PuskesmasOfficerOption[]> = {};
    for (const r of rows) {
        if (!r.institutionId || !r.phone) continue;
        if (
            !isUserEligibleForProgramNotification(r, program, 'PUSKESMAS', {
                channel: 'WA',
                templateByProfile,
            })
        ) {
            continue;
        }
        const phone = normalizeIndonesianPhone(r.phone);
        if (!phone) continue;
        (grouped[r.institutionId] ??= []).push({
            id: r.id,
            name: r.name,
            phone,
        });
    }
    return grouped;
}

export async function sendManualNotification(
    actor: Actor,
    input: {
        reportId: string;
        context: ManualNotifyContext;
        target: ManualNotifyTarget;
        puskesmasOfficerId?: string;
        message?: string;
        sendInApp?: boolean;
        sendWhatsApp?: boolean;
    },
): Promise<ManualNotifyResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const canSendDbd =
        input.context === 'PE'
            ? canSendManualWa(actor, 'pe:update') ||
              canSendManualWa(actor, 'dbd:update')
            : input.context === 'FOGGING'
              ? canSendManualWa(actor, 'fogging_aset:update') ||
                canSendManualWa(actor, 'dbd:update')
              : canSendManualWa(actor, 'dbd:update');
    if (!canSendDbd) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengirim notifikasi manual untuk kasus DBD.',
        };
    }

    const sendInApp = input.sendInApp ?? true;
    const sendWhatsApp = input.sendWhatsApp ?? true;
    if (!sendInApp && !sendWhatsApp) {
        return {
            ok: false,
            error: 'Pilih minimal satu kanal (In-App atau WhatsApp).',
        };
    }

    const db = getDb();
    const tenantScope = reportTenantScopeSql(actor);

    const [row] = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            status: reportsRS.status,
            patientNikEncrypted: reportsRS.patientNikEncrypted,
            patientNameEncrypted: reportsRS.patientNameEncrypted,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
            caseType: reportsRS.caseType,
            admissionDate: reportsRS.admissionDate,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            sourceFacilityName: reportsRS.sourceFacilityName,
            latitude: reportsRS.latitude,
            longitude: reportsRS.longitude,
            institutionId: reportsRS.institutionId,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(
            tenantScope
                ? and(eq(reportsRS.id, input.reportId), tenantScope)
                : eq(reportsRS.id, input.reportId),
        )
        .limit(1);

    if (!row) {
        return {
            ok: false,
            error: 'Laporan tidak ditemukan atau tidak berwenang.',
        };
    }

    let puskesmas: { id: string; name: string } | null = null;
    if (row.assignedPuskesmasId) {
        const [pkm] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, row.assignedPuskesmasId))
            .limit(1);
        puskesmas = pkm ?? { id: row.assignedPuskesmasId, name: 'Puskesmas' };
    } else {
        puskesmas = await findPuskesmasByKelurahan(row.kelurahan);
    }

    const templateByProfile = await getRolePermissionsMap();
    const dbdMatrixActiveRoles = getModuleMatrixTargets(
        'DBD',
        templateByProfile,
    ).activeRoles;

    const allowed = buildManualNotifyTargets({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: row.institutionId,
        reportInstitutionName: row.institutionName,
        puskesmasId: puskesmas?.id ?? null,
        puskesmasName: puskesmas?.name ?? null,
        matrixActiveRoles: dbdMatrixActiveRoles,
    });

    const selectedOption = allowed.find((o) => o.value === input.target);
    if (!selectedOption) {
        return {
            ok: false,
            error: 'Target notifikasi tidak tersedia untuk laporan atau peran Anda.',
        };
    }

    const locationUnconfirmed = row.latitude === null || row.longitude === null;
    const patientNik = decryptPiiSafe(row.patientNikEncrypted);
    const patientName = decryptPiiSafe(row.patientNameEncrypted);
    const patientAddress = decryptPiiSafe(row.patientAddressEncrypted);
    const patientPhone = decryptPiiSafe(row.phoneNumberEncrypted);
    const buildDbdMessageForTarget = (targetKind: ManualNotifyTarget) =>
        buildManualWaTemplate({
            context: input.context,
            target: targetKind,
            puskesmasName: puskesmas?.name ?? null,
            reportId: row.id,
            reportNumber: row.reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhone,
            caseType: row.caseType,
            admissionDate: row.admissionDate,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            rt: row.rt,
            rw: row.rw,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            locationUnconfirmed,
            includeReplyInstructions:
                input.context === 'REPORT' && row.status === 'ASSIGNED',
        });

    const defaultMessage = buildDbdMessageForTarget(input.target);
    const usePerRoleCopy = !input.message?.trim();
    const finalMessage = input.message?.trim() || defaultMessage;
    const title =
        input.context === 'PE'
            ? `Pengingat PE · ${row.reportNumber}`
            : input.context === 'FOGGING'
              ? `Pengingat Fogging · ${row.reportNumber}`
              : locationUnconfirmed
                ? `Konfirmasi Lokasi · ${row.reportNumber}`
                : `Pengingat Laporan · ${row.reportNumber}`;
    const notifType =
        input.context === 'PE'
            ? 'PE_MANUAL'
            : input.context === 'FOGGING'
              ? 'FOGGING_MANUAL'
              : 'MANUAL_ALERT';

    const targets: ManualTargetScope[] = [];

    let selectedOfficer: { id: string; name: string; phone: string } | null =
        null;

    const isRoleMatrix = input.target === 'ROLE_MATRIX';

    if (isRoleMatrix) {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'DBD',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildDbdMessageForTarget('DINKES')
                : undefined,
        });
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'DBD',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildDbdMessageForTarget('DINKES_LINSEK')
                : undefined,
        });
        if (puskesmas) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: puskesmas.id,
                    program: 'DBD',
                },
                waRole: 'PUSKESMAS',
                waInstitutionId: puskesmas.id,
                messageOverride: usePerRoleCopy
                    ? buildDbdMessageForTarget('PUSKESMAS')
                    : undefined,
            });
        }
        if (
            row.institutionId &&
            row.institutionId !== puskesmas?.id &&
            row.institutionType !== 'DINAS_KESEHATAN'
        ) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: row.institutionId,
                    program: 'DBD',
                },
                waRole: roleForInstitutionType(row.institutionType),
                waInstitutionId: row.institutionId,
                messageOverride: usePerRoleCopy
                    ? buildDbdMessageForTarget('FASKES')
                    : undefined,
            });
        }
    }

    if (
        input.target === 'PUSKESMAS' ||
        input.target === 'PUSKESMAS_AND_DINKES'
    ) {
        if (!puskesmas) {
            return {
                ok: false,
                error: 'Puskesmas wilayah belum terpetakan untuk kelurahan laporan ini.',
            };
        }

        if (input.puskesmasOfficerId) {
            if (!isValidUuid(input.puskesmasOfficerId)) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak valid.',
                };
            }
            const [officer] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    phone: users.whatsappPhone,
                    optIn: users.whatsappOptIn,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(
                    and(
                        eq(users.id, input.puskesmasOfficerId),
                        eq(users.role, 'PUSKESMAS'),
                        eq(users.institutionId, puskesmas.id),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                    ),
                )
                .limit(1);

            if (
                !officer ||
                !isUserEligibleForProgramNotification(
                    officer,
                    'DBD',
                    'PUSKESMAS',
                    {
                        channel: sendWhatsApp ? 'WA' : 'IN_APP',
                        templateByProfile,
                    },
                )
            ) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak memenuhi sasaran modul DBD di Matriks Role & Hak Akses.',
                };
            }

            const officerPhone =
                officer.optIn && officer.phone
                    ? normalizeIndonesianPhone(officer.phone)
                    : '';
            if (sendWhatsApp && !officerPhone) {
                return {
                    ok: false,
                    error: 'Petugas terpilih belum mengaktifkan nomor WhatsApp opt-in.',
                };
            }
            selectedOfficer = {
                id: officer.id,
                name: officer.name,
                phone: officerPhone,
            };
        }

        targets.push({
            notifyTarget: selectedOfficer
                ? { kind: 'USER', userId: selectedOfficer.id, program: 'DBD' }
                : {
                      kind: 'INSTITUTION',
                      institutionId: puskesmas.id,
                      program: 'DBD',
                  },
            waRole: 'PUSKESMAS',
            waInstitutionId: puskesmas.id,
            waPhoneOverride: selectedOfficer?.phone || undefined,
        });
    }
    if (input.target === 'DINKES' || input.target === 'PUSKESMAS_AND_DINKES') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'DBD',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
        });
    }
    if (input.target === 'DINKES_LINSEK') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'DBD',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
        });
    }
    if (input.target === 'FASKES') {
        targets.push({
            notifyTarget: {
                kind: 'INSTITUTION',
                institutionId: row.institutionId,
                program: 'DBD',
            },
            waRole: roleForInstitutionType(row.institutionType),
            waInstitutionId: row.institutionId,
        });
    }

    const dispatchSummary = await executeManualWaTargets({
        program: 'DBD',
        targets,
        isRoleMatrix,
        sendInApp,
        sendWhatsApp,
        title,
        message: finalMessage,
        notifType,
        entityType: 'REPORT_RS',
        entityId: row.id,
        reportIds: { reportRSId: row.id },
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_RS',
        entityId: row.id,
        changes: {
            manualNotification: {
                from: null,
                to: {
                    context: input.context,
                    target: input.target,
                    puskesmasOfficerId: selectedOfficer?.id ?? null,
                    ...dispatchSummary,
                },
            },
        },
    });

    return {
        ok: true,
        ...dispatchSummary,
        targetLabel: selectedOfficer
            ? `${selectedOption.label} · ${selectedOfficer.name}`
            : selectedOption.label,
    };
}

export async function sendGhprManualNotification(
    actor: Actor,
    input: {
        ghprReportId: string;
        target: GhprManualNotifyTarget;
        puskesmasOfficerId?: string;
        customPhone?: string;
        patientPhoneChoice?: 'PRIMARY' | 'SECONDARY';
        message?: string;
        sendInApp?: boolean;
        sendWhatsApp?: boolean;
    },
): Promise<ManualNotifyResult> {
    if (!isValidUuid(input.ghprReportId)) {
        return { ok: false, error: 'ID laporan GHPR tidak valid.' };
    }
    if (!canSendManualWa(actor, 'ghpr:update')) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengirim notifikasi manual untuk kasus GHPR.',
        };
    }

    const sendInApp = input.sendInApp ?? true;
    const sendWhatsApp = input.sendWhatsApp ?? true;
    if (!sendInApp && !sendWhatsApp) {
        return {
            ok: false,
            error: 'Pilih minimal satu kanal (In-App atau WhatsApp).',
        };
    }

    const db = getDb();
    const [row] = await db
        .select({
            id: ghprReports.id,
            reportNumber: ghprReports.reportNumber,
            status: ghprReports.status,
            kelurahan: ghprReports.kelurahan,
            kecamatan: ghprReports.kecamatan,
            kota: ghprReports.kota,
            institutionId: ghprReports.institutionId,
            assignedPuskesmasId: ghprReports.assignedPuskesmasId,
            rabiesCenterInstitutionId: ghprReports.rabiesCenterInstitutionId,
            sourceFacilityName: ghprReports.sourceFacilityName,
            animalType: ghprReports.animalType,
            animalOwnership: ghprReports.animalOwnership,
            exposureCategory: ghprReports.exposureCategory,
            isHighRiskWound: ghprReports.isHighRiskWound,
            treatmentDate: ghprReports.treatmentDate,
            incidentAt: ghprReports.incidentAt,
            varGiven: ghprReports.varGiven,
            varActionType: ghprReports.varActionType,
            varRegimen: ghprReports.varRegimen,
            sarGiven: ghprReports.sarGiven,
            patientNameEncrypted: ghprReports.patientNameEncrypted,
            patientNikEncrypted: ghprReports.patientNikEncrypted,
            patientAddressEncrypted: ghprReports.patientAddressEncrypted,
            phonePrimaryEncrypted: ghprReports.phonePrimaryEncrypted,
            phoneSecondaryEncrypted: ghprReports.phoneSecondaryEncrypted,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(ghprReports)
        .leftJoin(institutions, eq(institutions.id, ghprReports.institutionId))
        .where(eq(ghprReports.id, input.ghprReportId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };
    }

    if (
        !canManageGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            assignedPuskesmasId: row.assignedPuskesmasId,
            rabiesCenterInstitutionId: row.rabiesCenterInstitutionId,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengirim notifikasi untuk laporan GHPR ini.',
        };
    }

    const [pkmRow, rcRow] = await Promise.all([
        row.assignedPuskesmasId
            ? db
                  .select({ id: institutions.id, name: institutions.name })
                  .from(institutions)
                  .where(eq(institutions.id, row.assignedPuskesmasId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : findPuskesmasByKelurahan(row.kelurahan),
        row.rabiesCenterInstitutionId
            ? db
                  .select({
                      id: institutions.id,
                      name: institutions.name,
                      type: institutions.type,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, row.rabiesCenterInstitutionId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : Promise.resolve(null),
    ]);

    const phone1 = decryptPiiSafe(row.phonePrimaryEncrypted);
    const phone2 = decryptPiiSafe(row.phoneSecondaryEncrypted);
    const hasPatientPhone = Boolean(
        normalizeIndonesianPhone(phone1 ?? '') ||
        normalizeIndonesianPhone(phone2 ?? ''),
    );

    const templateByProfile = await getRolePermissionsMap();
    const ghprMatrixActiveRoles = getModuleMatrixTargets(
        'GHPR',
        templateByProfile,
    ).activeRoles;

    const allowed: GhprManualNotifyTargetOption[] =
        buildGhprManualNotifyTargets({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasId: pkmRow?.id ?? null,
            puskesmasName: pkmRow?.name ?? null,
            rabiesCenterId: rcRow?.id ?? null,
            rabiesCenterName: rcRow?.name ?? null,
            hasPatientPhone,
            matrixActiveRoles: ghprMatrixActiveRoles,
        });

    const selectedOption = allowed.find((o) => o.value === input.target);
    if (!selectedOption) {
        return {
            ok: false,
            error: 'Target notifikasi GHPR tidak tersedia untuk laporan ini.',
        };
    }

    const patientName = decryptPiiSafe(row.patientNameEncrypted);
    const patientNik = decryptPiiSafe(row.patientNikEncrypted);
    const patientAddress = decryptPiiSafe(row.patientAddressEncrypted);
    const buildGhprMessageForTarget = (targetKind: GhprManualNotifyTarget) => {
        const ghprCopy = resolveManualWaCopy({
            target: targetKind,
            programLabel: 'GHPR (Rabies)',
            puskesmasName: pkmRow?.name ?? null,
            rabiesCenterName: rcRow?.name ?? null,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            patientName,
        });
        return buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: row.id,
            reportNumber: row.reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhonePrimary: phone1,
            patientPhoneSecondary: phone2,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            animalInfo: `${GHPR_ANIMAL_LABEL[row.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[row.animalOwnership]})`,
            exposureCategoryLabel: `${GHPR_EXPOSURE_LABEL[row.exposureCategory]}${row.isHighRiskWound ? ' · Risiko Tinggi' : ''}`,
            treatmentDate: row.treatmentDate,
            incidentAt: row.incidentAt,
            varSummary: row.varGiven
                ? `Ya (${row.varActionType ?? 'VAR'} · ${row.varRegimen})${row.sarGiven ? ' + SAR' : ''}`
                : 'Belum/Tidak diberikan di faskes awal',
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasName: pkmRow?.name ?? null,
            titleOverride: ghprCopy.title,
            salutationOverride: ghprCopy.salutation,
            introOverride: ghprCopy.intro,
            statusOrSla: GHPR_STATUS_LABEL[row.status] || ghprCopy.defaultStatus,
            includeReplyInstructions:
                targetKind === 'PUSKESMAS' ||
                targetKind === 'PUSKESMAS_AND_DINKES',
        });
    };

    const defaultMessage = buildGhprMessageForTarget(input.target);
    const usePerRoleCopy = !input.message?.trim();
    const finalMessage = input.message?.trim() || defaultMessage;
    const title = `Notifikasi GHPR · ${row.reportNumber}`;

    const targets: ManualTargetScope[] = [];

    let selectedOfficer: { id: string; name: string; phone: string } | null =
        null;

    const isRoleMatrix = input.target === 'ROLE_MATRIX';

    if (isRoleMatrix) {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildGhprMessageForTarget('DINKES')
                : undefined,
        });
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildGhprMessageForTarget('DINKES_LINSEK')
                : undefined,
        });
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DKPPP',
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DKPPP',
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildGhprMessageForTarget('DKPPP')
                : undefined,
        });
        if (pkmRow) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: pkmRow.id,
                    program: 'GHPR',
                },
                waRole: 'PUSKESMAS',
                waInstitutionId: pkmRow.id,
                messageOverride: usePerRoleCopy
                    ? buildGhprMessageForTarget('PUSKESMAS')
                    : undefined,
            });
        }
        if (rcRow && rcRow.id !== pkmRow?.id) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: rcRow.id,
                    program: 'GHPR',
                },
                waRole: roleForInstitutionType(rcRow.type),
                waInstitutionId: rcRow.id,
                messageOverride: usePerRoleCopy
                    ? buildGhprMessageForTarget('RABIES_CENTER')
                    : undefined,
            });
        }
        if (
            row.institutionId &&
            row.institutionId !== pkmRow?.id &&
            row.institutionId !== rcRow?.id &&
            row.institutionType !== 'DINAS_KESEHATAN'
        ) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: row.institutionId,
                    program: 'GHPR',
                },
                waRole: roleForInstitutionType(row.institutionType),
                waInstitutionId: row.institutionId,
                messageOverride: usePerRoleCopy
                    ? buildGhprMessageForTarget('FASKES')
                    : undefined,
            });
        }
    }

    if (
        input.target === 'PUSKESMAS' ||
        input.target === 'PUSKESMAS_AND_DINKES'
    ) {
        if (!pkmRow) {
            return {
                ok: false,
                error: 'Puskesmas domisili belum terpetakan untuk kasus GHPR ini.',
            };
        }
        if (input.puskesmasOfficerId) {
            if (!isValidUuid(input.puskesmasOfficerId)) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak valid.',
                };
            }
            const [officer] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    phone: users.whatsappPhone,
                    optIn: users.whatsappOptIn,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(
                    and(
                        eq(users.id, input.puskesmasOfficerId),
                        eq(users.institutionId, pkmRow.id),
                        eq(users.role, 'PUSKESMAS'),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                    ),
                )
                .limit(1);

            if (
                !officer ||
                !isUserEligibleForProgramNotification(
                    officer,
                    'GHPR',
                    'PUSKESMAS',
                    {
                        channel: sendWhatsApp ? 'WA' : 'IN_APP',
                        templateByProfile,
                    },
                )
            ) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak memenuhi sasaran modul GHPR di Matriks Role & Hak Akses.',
                };
            }
            const officerPhone =
                officer.optIn && officer.phone
                    ? normalizeIndonesianPhone(officer.phone)
                    : '';
            if (sendWhatsApp && !officerPhone) {
                return {
                    ok: false,
                    error: 'Petugas terpilih belum mengaktifkan nomor WhatsApp opt-in.',
                };
            }
            selectedOfficer = {
                id: officer.id,
                name: officer.name,
                phone: officerPhone,
            };
        }
        targets.push({
            notifyTarget: selectedOfficer
                ? { kind: 'USER', userId: selectedOfficer.id, program: 'GHPR' }
                : {
                      kind: 'INSTITUTION',
                      institutionId: pkmRow.id,
                      program: 'GHPR',
                  },
            waRole: 'PUSKESMAS',
            waInstitutionId: pkmRow.id,
            waPhoneOverride: selectedOfficer?.phone || undefined,
        });
    }

    if (input.target === 'RABIES_CENTER') {
        if (!rcRow) {
            return {
                ok: false,
                error: 'Rujukan Rabies Center belum ditetapkan untuk kasus ini.',
            };
        }
        targets.push({
            notifyTarget: {
                kind: 'INSTITUTION',
                institutionId: rcRow.id,
                program: 'GHPR',
            },
            waRole: roleForInstitutionType(rcRow.type),
            waInstitutionId: rcRow.id,
        });
    }

    if (input.target === 'DINKES' || input.target === 'PUSKESMAS_AND_DINKES') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
        });
    }

    if (input.target === 'DINKES_LINSEK') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
        });
    }

    if (input.target === 'DKPPP') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DKPPP',
                program: 'GHPR',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DKPPP',
            waInstitutionId: null,
        });
    }

    if (input.target === 'FASKES') {
        targets.push({
            notifyTarget: {
                kind: 'INSTITUTION',
                institutionId: row.institutionId,
                program: 'GHPR',
            },
            waRole: roleForInstitutionType(row.institutionType),
            waInstitutionId: row.institutionId,
        });
    }

    let resolvedCustomOrPatientLabel: string | null = null;
    if (input.target === 'PATIENT') {
        const chosenRaw =
            input.patientPhoneChoice === 'SECONDARY'
                ? (phone2 ?? phone1)
                : (phone1 ?? phone2);
        const normPatient = normalizeIndonesianPhone(chosenRaw ?? '');
        if (!normPatient || normPatient.length < 10) {
            return {
                ok: false,
                error: 'Nomor HP pasien pada laporan tidak valid atau kosong.',
            };
        }
        resolvedCustomOrPatientLabel = `${selectedOption.label} (${normPatient})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normPatient,
        });
    }

    if (input.target === 'CUSTOM_PHONE') {
        const normCustom = normalizeIndonesianPhone(input.customPhone ?? '');
        if (!normCustom || normCustom.length < 10 || normCustom.length > 15) {
            return {
                ok: false,
                error: 'Masukkan nomor WhatsApp tujuan yang valid (contoh: 0812xxxx atau 62812xxxx).',
            };
        }
        resolvedCustomOrPatientLabel = `WA Manual (${normCustom})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normCustom,
        });
    }

    const dispatchSummary = await executeManualWaTargets({
        program: 'GHPR',
        targets,
        isRoleMatrix,
        sendInApp,
        sendWhatsApp,
        title,
        message: finalMessage,
        notifType: 'GHPR_MANUAL',
        entityType: 'GHPR_REPORT',
        entityId: row.id,
        reportIds: { ghprReportId: row.id },
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: row.id,
        changes: {
            manualNotification: {
                from: null,
                to: {
                    target: input.target,
                    puskesmasOfficerId: selectedOfficer?.id ?? null,
                    ...dispatchSummary,
                },
            },
        },
    });

    return {
        ok: true,
        ...dispatchSummary,
        targetLabel: resolvedCustomOrPatientLabel
            ? resolvedCustomOrPatientLabel
            : selectedOfficer
              ? `${selectedOption.label} · ${selectedOfficer.name}`
              : selectedOption.label,
    };
}

export async function sendPaghbtbManualNotification(
    actor: Actor,
    input: {
        paghbtbReportId: string;
        target: PaghbtbManualNotifyTarget;
        puskesmasOfficerId?: string;
        customPhone?: string;
        patientPhoneChoice?: 'PRIMARY' | 'SECONDARY';
        message?: string;
        sendInApp?: boolean;
        sendWhatsApp?: boolean;
    },
): Promise<ManualNotifyResult> {
    if (!isValidUuid(input.paghbtbReportId)) {
        return { ok: false, error: 'ID laporan PAGHBTB tidak valid.' };
    }
    if (!canSendManualWa(actor, 'paghbtb:update')) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengirim notifikasi manual untuk kasus PAGHBTB.',
        };
    }

    const sendInApp = input.sendInApp ?? true;
    const sendWhatsApp = input.sendWhatsApp ?? true;
    if (!sendInApp && !sendWhatsApp) {
        return {
            ok: false,
            error: 'Pilih minimal satu kanal (In-App atau WhatsApp).',
        };
    }

    const db = getDb();
    const [row] = await db
        .select({
            id: paghbtbReports.id,
            reportNumber: paghbtbReports.reportNumber,
            status: paghbtbReports.status,
            kelurahan: paghbtbReports.kelurahan,
            kecamatan: paghbtbReports.kecamatan,
            kota: paghbtbReports.kota,
            institutionId: paghbtbReports.institutionId,
            assignedPuskesmasId: paghbtbReports.assignedPuskesmasId,
            sourceFacilityName: paghbtbReports.sourceFacilityName,
            agentType: paghbtbReports.agentType,
            agentDetail: paghbtbReports.agentDetail,
            envenomationGrade: paghbtbReports.envenomationGrade,
            treatmentDate: paghbtbReports.treatmentDate,
            incidentAt: paghbtbReports.incidentAt,
            antivenomGiven: paghbtbReports.antivenomGiven,
            antivenomType: paghbtbReports.antivenomType,
            antivenomTotalVials: paghbtbReports.antivenomTotalVials,
            antivenomVialCount: paghbtbReports.antivenomVialCount,
            patientNameEncrypted: paghbtbReports.patientNameEncrypted,
            patientNikEncrypted: paghbtbReports.patientNikEncrypted,
            patientAddressEncrypted: paghbtbReports.patientAddressEncrypted,
            phonePrimaryEncrypted: paghbtbReports.phonePrimaryEncrypted,
            phoneSecondaryEncrypted: paghbtbReports.phoneSecondaryEncrypted,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(paghbtbReports)
        .leftJoin(
            institutions,
            eq(institutions.id, paghbtbReports.institutionId),
        )
        .where(eq(paghbtbReports.id, input.paghbtbReportId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan PAGHBTB tidak ditemukan.' };
    }

    if (
        !canManagePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            assignedPuskesmasId: row.assignedPuskesmasId,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengirim notifikasi untuk laporan PAGHBTB ini.',
        };
    }

    const pkmRow = row.assignedPuskesmasId
        ? await db
              .select({ id: institutions.id, name: institutions.name })
              .from(institutions)
              .where(eq(institutions.id, row.assignedPuskesmasId))
              .limit(1)
              .then((r) => r[0] ?? null)
        : await findPuskesmasByKelurahan(row.kelurahan);

    const phone1 = decryptPiiSafe(row.phonePrimaryEncrypted);
    const phone2 = decryptPiiSafe(row.phoneSecondaryEncrypted);
    const hasPatientPhone = Boolean(
        normalizeIndonesianPhone(phone1 ?? '') ||
        normalizeIndonesianPhone(phone2 ?? ''),
    );

    const templateByProfile = await getRolePermissionsMap();
    const paghbtbMatrixActiveRoles = getModuleMatrixTargets(
        'PAGHBTB',
        templateByProfile,
    ).activeRoles;

    const allowed: PaghbtbManualNotifyTargetOption[] =
        buildPaghbtbManualNotifyTargets({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasId: pkmRow?.id ?? null,
            puskesmasName: pkmRow?.name ?? null,
            hasPatientPhone,
            matrixActiveRoles: paghbtbMatrixActiveRoles,
        });

    const selectedOption = allowed.find((o) => o.value === input.target);
    if (!selectedOption) {
        return {
            ok: false,
            error: 'Target notifikasi PAGHBTB tidak tersedia untuk laporan ini.',
        };
    }

    const patientName = decryptPiiSafe(row.patientNameEncrypted);
    const patientNik = decryptPiiSafe(row.patientNikEncrypted);
    const patientAddress = decryptPiiSafe(row.patientAddressEncrypted);
    const agentLabel = getPaghbtbAgentLabel(row.agentType);
    const antivenomVials =
        row.antivenomTotalVials ?? row.antivenomVialCount ?? null;
    const antivenomLabel = row.antivenomGiven
        ? `Ya (${row.antivenomType ? (PAGHBTB_ANTIVENOM_LABEL[row.antivenomType as PaghbtbAntivenomType] ?? row.antivenomType) : 'SABU'}${antivenomVials ? ` · ${antivenomVials} vial` : ''})`
        : 'Tidak diberikan';

    const buildPaghbtbMessageForTarget = (
        targetKind: PaghbtbManualNotifyTarget,
    ) => {
        const paghbtbCopy = resolveManualWaCopy({
            target: targetKind,
            programLabel: 'PAGHBTB',
            puskesmasName: pkmRow?.name ?? null,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            patientName,
        });
        return buildWaPaghbtbMessage({
            eventKind: 'PAGHBTB_ASSIGNED',
            paghbtbReportId: row.id,
            reportNumber: row.reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhonePrimary: phone1,
            patientPhoneSecondary: phone2,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            agentInfo: row.agentDetail
                ? `${agentLabel} (${row.agentDetail})`
                : agentLabel,
            envenomationLabel:
                PAGHBTB_ENVENOMATION_LABEL[
                    row.envenomationGrade as PaghbtbEnvenomationGrade
                ] ?? row.envenomationGrade,
            antivenomSummary: antivenomLabel,
            treatmentDate: row.treatmentDate,
            incidentAt: row.incidentAt,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasName: pkmRow?.name ?? null,
            titleOverride: paghbtbCopy.title,
            salutationOverride: paghbtbCopy.salutation,
            introOverride: paghbtbCopy.intro,
            statusOrSla:
                PAGHBTB_STATUS_LABEL[row.status] || paghbtbCopy.defaultStatus,
            includeReplyInstructions:
                targetKind === 'PUSKESMAS' ||
                targetKind === 'PUSKESMAS_AND_DINKES',
        });
    };

    const defaultMessage = buildPaghbtbMessageForTarget(input.target);
    const usePerRoleCopy = !input.message?.trim();
    const finalMessage = input.message?.trim() || defaultMessage;
    const title = `Notifikasi PAGHBTB · ${row.reportNumber}`;

    const targets: ManualTargetScope[] = [];

    let selectedOfficer: { id: string; name: string; phone: string } | null =
        null;

    const isRoleMatrix = input.target === 'ROLE_MATRIX';

    if (isRoleMatrix) {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'PAGHBTB',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildPaghbtbMessageForTarget('DINKES')
                : undefined,
        });
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'PAGHBTB',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildPaghbtbMessageForTarget('DINKES_LINSEK')
                : undefined,
        });
        if (pkmRow) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: pkmRow.id,
                    program: 'PAGHBTB',
                },
                waRole: 'PUSKESMAS',
                waInstitutionId: pkmRow.id,
                messageOverride: usePerRoleCopy
                    ? buildPaghbtbMessageForTarget('PUSKESMAS')
                    : undefined,
            });
        }
        if (
            row.institutionId &&
            row.institutionId !== pkmRow?.id &&
            row.institutionType !== 'DINAS_KESEHATAN'
        ) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: row.institutionId,
                    program: 'PAGHBTB',
                },
                waRole: roleForInstitutionType(row.institutionType),
                waInstitutionId: row.institutionId,
                messageOverride: usePerRoleCopy
                    ? buildPaghbtbMessageForTarget('FASKES')
                    : undefined,
            });
        }
    }

    if (
        input.target === 'PUSKESMAS' ||
        input.target === 'PUSKESMAS_AND_DINKES'
    ) {
        if (!pkmRow) {
            return {
                ok: false,
                error: 'Puskesmas domisili belum terpetakan untuk kasus PAGHBTB ini.',
            };
        }
        if (input.puskesmasOfficerId) {
            if (!isValidUuid(input.puskesmasOfficerId)) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak valid.',
                };
            }
            const [officer] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    phone: users.whatsappPhone,
                    optIn: users.whatsappOptIn,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(
                    and(
                        eq(users.id, input.puskesmasOfficerId),
                        eq(users.institutionId, pkmRow.id),
                        eq(users.role, 'PUSKESMAS'),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                    ),
                )
                .limit(1);

            if (
                !officer ||
                !isUserEligibleForProgramNotification(
                    officer,
                    'PAGHBTB',
                    'PUSKESMAS',
                    {
                        channel: sendWhatsApp ? 'WA' : 'IN_APP',
                        templateByProfile,
                    },
                )
            ) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak memenuhi sasaran modul PAGHBTB di Matriks Role & Hak Akses.',
                };
            }
            const officerPhone =
                officer.optIn && officer.phone
                    ? normalizeIndonesianPhone(officer.phone)
                    : '';
            if (sendWhatsApp && !officerPhone) {
                return {
                    ok: false,
                    error: 'Petugas terpilih belum mengaktifkan nomor WhatsApp opt-in.',
                };
            }
            selectedOfficer = {
                id: officer.id,
                name: officer.name,
                phone: officerPhone,
            };
        }
        targets.push({
            notifyTarget: selectedOfficer
                ? {
                      kind: 'USER',
                      userId: selectedOfficer.id,
                      program: 'PAGHBTB',
                  }
                : {
                      kind: 'INSTITUTION',
                      institutionId: pkmRow.id,
                      program: 'PAGHBTB',
                  },
            waRole: 'PUSKESMAS',
            waInstitutionId: pkmRow.id,
            waPhoneOverride: selectedOfficer?.phone || undefined,
        });
    }

    if (input.target === 'DINKES' || input.target === 'PUSKESMAS_AND_DINKES') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'PAGHBTB',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
        });
    }

    if (input.target === 'DINKES_LINSEK') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'PAGHBTB',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
        });
    }

    if (input.target === 'FASKES') {
        targets.push({
            notifyTarget: {
                kind: 'INSTITUTION',
                institutionId: row.institutionId,
                program: 'PAGHBTB',
            },
            waRole: roleForInstitutionType(row.institutionType),
            waInstitutionId: row.institutionId,
        });
    }

    let resolvedCustomOrPatientLabel: string | null = null;
    if (input.target === 'PATIENT') {
        const chosenRaw =
            input.patientPhoneChoice === 'SECONDARY'
                ? (phone2 ?? phone1)
                : (phone1 ?? phone2);
        const normPatient = normalizeIndonesianPhone(chosenRaw ?? '');
        if (!normPatient || normPatient.length < 10) {
            return {
                ok: false,
                error: 'Nomor HP pasien pada laporan tidak valid atau kosong.',
            };
        }
        resolvedCustomOrPatientLabel = `${selectedOption.label} (${normPatient})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normPatient,
        });
    }

    if (input.target === 'CUSTOM_PHONE') {
        const normCustom = normalizeIndonesianPhone(input.customPhone ?? '');
        if (!normCustom || normCustom.length < 10 || normCustom.length > 15) {
            return {
                ok: false,
                error: 'Masukkan nomor WhatsApp tujuan yang valid (contoh: 0812xxxx atau 62812xxxx).',
            };
        }
        resolvedCustomOrPatientLabel = `WA Manual (${normCustom})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normCustom,
        });
    }

    const dispatchSummary = await executeManualWaTargets({
        program: 'PAGHBTB',
        targets,
        isRoleMatrix,
        sendInApp,
        sendWhatsApp,
        title,
        message: finalMessage,
        notifType: 'PAGHBTB_MANUAL',
        entityType: 'PAGHBTB_REPORT',
        entityId: row.id,
        reportIds: { paghbtbReportId: row.id },
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: row.id,
        changes: {
            manualNotification: {
                from: null,
                to: {
                    target: input.target,
                    puskesmasOfficerId: selectedOfficer?.id ?? null,
                    ...dispatchSummary,
                },
            },
        },
    });

    return {
        ok: true,
        ...dispatchSummary,
        targetLabel: resolvedCustomOrPatientLabel
            ? resolvedCustomOrPatientLabel
            : selectedOfficer
              ? `${selectedOption.label} · ${selectedOfficer.name}`
              : selectedOption.label,
    };
}

export async function sendLeptoManualNotification(
    actor: Actor,
    input: {
        leptoReportId: string;
        target: LeptoManualNotifyTarget;
        puskesmasOfficerId?: string;
        customPhone?: string;
        patientPhoneChoice?: 'PRIMARY' | 'SECONDARY';
        message?: string;
        sendInApp?: boolean;
        sendWhatsApp?: boolean;
    },
): Promise<ManualNotifyResult> {
    if (!isValidUuid(input.leptoReportId)) {
        return { ok: false, error: 'ID laporan Leptospirosis tidak valid.' };
    }
    if (!canSendManualWa(actor, 'lepto:update')) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengirim notifikasi manual untuk kasus Leptospirosis.',
        };
    }

    const sendInApp = input.sendInApp ?? true;
    const sendWhatsApp = input.sendWhatsApp ?? true;
    if (!sendInApp && !sendWhatsApp) {
        return {
            ok: false,
            error: 'Pilih minimal satu kanal (In-App atau WhatsApp).',
        };
    }

    const db = getDb();
    const [row] = await db
        .select({
            id: leptospirosisReports.id,
            reportNumber: leptospirosisReports.reportNumber,
            status: leptospirosisReports.status,
            kelurahan: leptospirosisReports.kelurahan,
            kecamatan: leptospirosisReports.kecamatan,
            kota: leptospirosisReports.kota,
            rt: leptospirosisReports.rt,
            rw: leptospirosisReports.rw,
            institutionId: leptospirosisReports.institutionId,
            sourceInstitutionId: leptospirosisReports.sourceInstitutionId,
            assignedPuskesmasId: leptospirosisReports.assignedPuskesmasId,
            sourceFacilityName: leptospirosisReports.sourceFacilityName,
            onsetDate: leptospirosisReports.onsetDate,
            caseClass: leptospirosisReports.caseClass,
            outcome: leptospirosisReports.outcome,
            isKlbAlert: leptospirosisReports.isKlbAlert,
            patientNameEncrypted: leptospirosisReports.patientNameEncrypted,
            patientNikEncrypted: leptospirosisReports.patientNikEncrypted,
            patientAddressEncrypted:
                leptospirosisReports.patientAddressEncrypted,
            phoneEncrypted: leptospirosisReports.phoneEncrypted,
            relativePhoneEncrypted:
                leptospirosisReports.relativePhoneEncrypted,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(leptospirosisReports)
        .leftJoin(
            institutions,
            eq(institutions.id, leptospirosisReports.institutionId),
        )
        .where(eq(leptospirosisReports.id, input.leptoReportId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan Leptospirosis tidak ditemukan.' };
    }

    const allowedActor =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        Boolean(
            actor.institutionId &&
                (actor.institutionId === row.institutionId ||
                    actor.institutionId === row.sourceInstitutionId ||
                    actor.institutionId === row.assignedPuskesmasId),
        );
    if (!allowedActor) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengirim notifikasi untuk laporan Leptospirosis ini.',
        };
    }

    const pkmRow = row.assignedPuskesmasId
        ? await db
              .select({ id: institutions.id, name: institutions.name })
              .from(institutions)
              .where(eq(institutions.id, row.assignedPuskesmasId))
              .limit(1)
              .then((r) => r[0] ?? null)
        : await findPuskesmasByKelurahan(row.kelurahan);

    const phone1 = decryptPiiSafe(row.phoneEncrypted);
    const phone2 = decryptPiiSafe(row.relativePhoneEncrypted);
    const hasPatientPhone = Boolean(
        normalizeIndonesianPhone(phone1 ?? '') ||
        normalizeIndonesianPhone(phone2 ?? ''),
    );

    const templateByProfile = await getRolePermissionsMap();
    const leptoMatrixActiveRoles = getModuleMatrixTargets(
        'LEPTO',
        templateByProfile,
    ).activeRoles;

    const allowed: LeptoManualNotifyTargetOption[] =
        buildLeptoManualNotifyTargets({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasId: pkmRow?.id ?? null,
            puskesmasName: pkmRow?.name ?? null,
            hasPatientPhone,
            matrixActiveRoles: leptoMatrixActiveRoles,
        });

    const selectedOption = allowed.find((o) => o.value === input.target);
    if (!selectedOption) {
        return {
            ok: false,
            error: 'Target notifikasi Leptospirosis tidak tersedia untuk laporan ini.',
        };
    }

    const patientName = decryptPiiSafe(row.patientNameEncrypted);
    const patientNik = decryptPiiSafe(row.patientNikEncrypted);
    const patientAddress = decryptPiiSafe(row.patientAddressEncrypted);

    const buildLeptoMessageForTarget = (
        targetKind: LeptoManualNotifyTarget,
    ) => {
        const leptoCopy = resolveManualWaCopy({
            target: targetKind,
            programLabel: 'Leptospirosis',
            puskesmasName: pkmRow?.name ?? null,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            patientName,
        });
        return buildWaLeptoMessage({
            eventKind: 'LEPTO_ASSIGNMENT',
            leptoReportId: row.id,
            reportNumber: row.reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhone: phone1 ?? phone2,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            rt: row.rt,
            rw: row.rw,
            onsetDate: row.onsetDate,
            caseClassLabel: LEPTO_CASE_CLASS_LABEL[row.caseClass],
            outcomeLabel: LEPTO_OUTCOME_LABEL[row.outcome],
            isKlbAlert: row.isKlbAlert,
            sourceFacilityName: row.sourceFacilityName ?? row.institutionName,
            puskesmasName: pkmRow?.name ?? null,
            titleOverride: leptoCopy.title,
            salutationOverride: leptoCopy.salutation,
            introOverride: leptoCopy.intro,
            statusOrSla:
                LEPTO_STATUS_LABEL[row.status] || leptoCopy.defaultStatus,
            includeReplyInstructions:
                (targetKind === 'PUSKESMAS' ||
                    targetKind === 'PUSKESMAS_AND_DINKES') &&
                row.status === 'ASSIGNED',
        });
    };

    const defaultMessage = buildLeptoMessageForTarget(input.target);
    const usePerRoleCopy = !input.message?.trim();
    const finalMessage = input.message?.trim() || defaultMessage;
    const title = `Notifikasi Leptospirosis · ${row.reportNumber}`;

    const targets: ManualTargetScope[] = [];
    let selectedOfficer: { id: string; name: string; phone: string } | null =
        null;

    const isRoleMatrix = input.target === 'ROLE_MATRIX';

    if (isRoleMatrix) {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'LEPTO',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildLeptoMessageForTarget('DINKES')
                : undefined,
        });
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'LEPTO',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
            messageOverride: usePerRoleCopy
                ? buildLeptoMessageForTarget('DINKES_LINSEK')
                : undefined,
        });
        if (pkmRow) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: pkmRow.id,
                    program: 'LEPTO',
                },
                waRole: 'PUSKESMAS',
                waInstitutionId: pkmRow.id,
                messageOverride: usePerRoleCopy
                    ? buildLeptoMessageForTarget('PUSKESMAS')
                    : undefined,
            });
        }
        if (
            row.institutionId &&
            row.institutionId !== pkmRow?.id &&
            row.institutionType !== 'DINAS_KESEHATAN'
        ) {
            targets.push({
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: row.institutionId,
                    program: 'LEPTO',
                },
                waRole: roleForInstitutionType(row.institutionType),
                waInstitutionId: row.institutionId,
                messageOverride: usePerRoleCopy
                    ? buildLeptoMessageForTarget('FASKES')
                    : undefined,
            });
        }
    }

    if (
        input.target === 'PUSKESMAS' ||
        input.target === 'PUSKESMAS_AND_DINKES'
    ) {
        if (!pkmRow) {
            return {
                ok: false,
                error: 'Puskesmas domisili belum terpetakan untuk kasus Leptospirosis ini.',
            };
        }
        if (input.puskesmasOfficerId) {
            if (!isValidUuid(input.puskesmasOfficerId)) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak valid.',
                };
            }
            const [officer] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    phone: users.whatsappPhone,
                    optIn: users.whatsappOptIn,
                    role: users.role,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    programScope: users.programScope,
                    customPermissions: users.customPermissions,
                })
                .from(users)
                .where(
                    and(
                        eq(users.id, input.puskesmasOfficerId),
                        eq(users.institutionId, pkmRow.id),
                        eq(users.role, 'PUSKESMAS'),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                    ),
                )
                .limit(1);

            if (
                !officer ||
                !isUserEligibleForProgramNotification(
                    officer,
                    'LEPTO',
                    'PUSKESMAS',
                    {
                        channel: sendWhatsApp ? 'WA' : 'IN_APP',
                        templateByProfile,
                    },
                )
            ) {
                return {
                    ok: false,
                    error: 'Petugas Puskesmas tidak memenuhi sasaran modul Leptospirosis di Matriks Role & Hak Akses.',
                };
            }
            const officerPhone =
                officer.optIn && officer.phone
                    ? normalizeIndonesianPhone(officer.phone)
                    : '';
            if (sendWhatsApp && !officerPhone) {
                return {
                    ok: false,
                    error: 'Petugas terpilih belum mengaktifkan nomor WhatsApp opt-in.',
                };
            }
            selectedOfficer = {
                id: officer.id,
                name: officer.name,
                phone: officerPhone,
            };
        }
        targets.push({
            notifyTarget: selectedOfficer
                ? {
                      kind: 'USER',
                      userId: selectedOfficer.id,
                      program: 'LEPTO',
                  }
                : {
                      kind: 'INSTITUTION',
                      institutionId: pkmRow.id,
                      program: 'LEPTO',
                  },
            waRole: 'PUSKESMAS',
            waInstitutionId: pkmRow.id,
            waPhoneOverride: selectedOfficer?.phone || undefined,
        });
    }

    if (input.target === 'DINKES' || input.target === 'PUSKESMAS_AND_DINKES') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                excludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
                program: 'LEPTO',
            },
            waRole: 'DINKES',
            waExcludeRoleProfiles: ['DINKES_LINSEK', 'DKPPP'],
            waInstitutionId: null,
        });
    }

    if (input.target === 'DINKES_LINSEK') {
        targets.push({
            notifyTarget: {
                kind: 'ROLE',
                role: 'DINKES',
                roleProfileOnly: 'DINKES_LINSEK',
                program: 'LEPTO',
            },
            waRole: 'DINKES',
            waRoleProfile: 'DINKES_LINSEK',
            waInstitutionId: null,
        });
    }

    if (input.target === 'FASKES') {
        targets.push({
            notifyTarget: {
                kind: 'INSTITUTION',
                institutionId: row.institutionId,
                program: 'LEPTO',
            },
            waRole: roleForInstitutionType(row.institutionType),
            waInstitutionId: row.institutionId,
        });
    }

    let resolvedCustomOrPatientLabel: string | null = null;
    if (input.target === 'PATIENT') {
        const chosenRaw =
            input.patientPhoneChoice === 'SECONDARY'
                ? (phone2 ?? phone1)
                : (phone1 ?? phone2);
        const normPatient = normalizeIndonesianPhone(chosenRaw ?? '');
        if (!normPatient || normPatient.length < 10) {
            return {
                ok: false,
                error: 'Nomor HP pasien / keluarga pada laporan tidak valid atau kosong.',
            };
        }
        resolvedCustomOrPatientLabel = `${selectedOption.label} (${normPatient})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normPatient,
        });
    }

    if (input.target === 'CUSTOM_PHONE') {
        const normCustom = normalizeIndonesianPhone(input.customPhone ?? '');
        if (!normCustom || normCustom.length < 10 || normCustom.length > 15) {
            return {
                ok: false,
                error: 'Masukkan nomor WhatsApp tujuan yang valid (contoh: 0812xxxx atau 62812xxxx).',
            };
        }
        resolvedCustomOrPatientLabel = `WA Manual (${normCustom})`;
        targets.push({
            waRole: 'PATIENT',
            waInstitutionId: null,
            waPhoneOverride: normCustom,
        });
    }

    const dispatchSummary = await executeManualWaTargets({
        program: 'LEPTO',
        targets,
        isRoleMatrix,
        sendInApp,
        sendWhatsApp,
        title,
        message: finalMessage,
        notifType: 'LEPTO_MANUAL',
        entityType: 'LEPTO_REPORT',
        entityId: row.id,
        reportIds: { leptoReportId: row.id },
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: row.id,
        changes: {
            manualNotification: {
                from: null,
                to: {
                    target: input.target,
                    puskesmasOfficerId: selectedOfficer?.id ?? null,
                    ...dispatchSummary,
                },
            },
        },
    });

    return {
        ok: true,
        ...dispatchSummary,
        targetLabel: resolvedCustomOrPatientLabel
            ? resolvedCustomOrPatientLabel
            : selectedOfficer
              ? `${selectedOption.label} · ${selectedOfficer.name}`
              : selectedOption.label,
    };
}

export type RetryWaDispatchResult =
    { ok: true; result: DispatchWhatsAppResult } | { ok: false; error: string };

/**
 * Retries a FAILED or FALLBACK_LOGGED WhatsApp dispatch row with tenant
 * authorization and cooldown bypass.
 */
export async function retryWaDispatch(
    actor: Actor,
    dispatchId: string,
): Promise<RetryWaDispatchResult> {
    if (!isValidUuid(dispatchId)) {
        return { ok: false, error: 'ID riwayat WhatsApp tidak valid.' };
    }
    if (actor.isReadOnly) {
        return {
            ok: false,
            error: 'Akun baca-saja tidak berwenang mengirim ulang notifikasi WhatsApp.',
        };
    }

    const db = getDb();
    const [entry] = await db
        .select()
        .from(waDispatches)
        .where(eq(waDispatches.id, dispatchId))
        .limit(1);

    if (!entry) {
        return {
            ok: false,
            error: 'Riwayat pengiriman WhatsApp tidak ditemukan.',
        };
    }

    if (
        entry.deliveryStatus !== 'FAILED' &&
        entry.deliveryStatus !== 'FALLBACK_LOGGED'
    ) {
        return {
            ok: false,
            error: 'Hanya pesan berstatus Gagal atau Log Lokal yang dapat dikirim ulang.',
        };
    }

    if (entry.reportRSId) {
        if (!actorHasPermission(actor, 'dbd:update')) {
            return {
                ok: false,
                error: 'Anda tidak memiliki izin mengirim ulang notifikasi DBD.',
            };
        }
        const tenantScope = reportTenantScopeSql(actor);
        const [accessible] = await db
            .select({ id: reportsRS.id })
            .from(reportsRS)
            .where(
                tenantScope
                    ? and(eq(reportsRS.id, entry.reportRSId), tenantScope)
                    : eq(reportsRS.id, entry.reportRSId),
            )
            .limit(1);

        if (!accessible) {
            return {
                ok: false,
                error: 'Anda tidak berwenang mengirim ulang notifikasi untuk laporan ini.',
            };
        }
    } else if (entry.ghprReportId) {
        if (!actorHasPermission(actor, 'ghpr:update')) {
            return {
                ok: false,
                error: 'Anda tidak memiliki izin mengirim ulang notifikasi GHPR.',
            };
        }
        const [ghprRow] = await db
            .select({
                institutionId: ghprReports.institutionId,
                assignedPuskesmasId: ghprReports.assignedPuskesmasId,
                rabiesCenterInstitutionId:
                    ghprReports.rabiesCenterInstitutionId,
            })
            .from(ghprReports)
            .where(eq(ghprReports.id, entry.ghprReportId))
            .limit(1);

        if (
            !ghprRow ||
            !canManageGhprReport({
                actorRole: actor.role,
                actorInstitutionId: actor.institutionId,
                reportInstitutionId: ghprRow.institutionId,
                assignedPuskesmasId: ghprRow.assignedPuskesmasId,
                rabiesCenterInstitutionId: ghprRow.rabiesCenterInstitutionId,
            })
        ) {
            return {
                ok: false,
                error: 'Anda tidak berwenang mengirim ulang notifikasi untuk laporan GHPR ini.',
            };
        }
    } else if (entry.paghbtbReportId) {
        if (!actorHasPermission(actor, 'paghbtb:update')) {
            return {
                ok: false,
                error: 'Anda tidak memiliki izin mengirim ulang notifikasi PAGHBTB.',
            };
        }
        const [paghbtbRow] = await db
            .select({
                institutionId: paghbtbReports.institutionId,
                assignedPuskesmasId: paghbtbReports.assignedPuskesmasId,
            })
            .from(paghbtbReports)
            .where(eq(paghbtbReports.id, entry.paghbtbReportId))
            .limit(1);

        if (
            !paghbtbRow ||
            !canManagePaghbtbReport({
                actorRole: actor.role,
                actorInstitutionId: actor.institutionId,
                reportInstitutionId: paghbtbRow.institutionId,
                assignedPuskesmasId: paghbtbRow.assignedPuskesmasId,
            })
        ) {
            return {
                ok: false,
                error: 'Anda tidak berwenang mengirim ulang notifikasi untuk laporan PAGHBTB ini.',
            };
        }
    } else if (entry.leptoReportId) {
        if (!actorHasPermission(actor, 'lepto:update')) {
            return {
                ok: false,
                error: 'Anda tidak memiliki izin mengirim ulang notifikasi Leptospirosis.',
            };
        }
        const [leptoRow] = await db
            .select({
                institutionId: leptospirosisReports.institutionId,
                assignedPuskesmasId: leptospirosisReports.assignedPuskesmasId,
                sourceInstitutionId: leptospirosisReports.sourceInstitutionId,
            })
            .from(leptospirosisReports)
            .where(eq(leptospirosisReports.id, entry.leptoReportId))
            .limit(1);

        if (
            !leptoRow ||
            (!canManageLeptoPe({
                actorRole: actor.role,
                actorInstitutionId: actor.institutionId,
                assignedPuskesmasId: leptoRow.assignedPuskesmasId,
                reportInstitutionId: leptoRow.institutionId,
            }) &&
                actor.institutionId !== leptoRow.sourceInstitutionId)
        ) {
            return {
                ok: false,
                error: 'Anda tidak berwenang mengirim ulang notifikasi untuk laporan Leptospirosis ini.',
            };
        }
    } else if (
        actor.role !== 'ADMIN' ||
        !actorHasPermission(actor, 'admin:update')
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengirim ulang notifikasi ini.',
        };
    }

    const rawPhone = entry.recipientPhone?.trim() ?? '';
    const isUnresolvedPhone =
        !rawPhone || rawPhone === '-' || rawPhone === 'UNCONFIGURED';

    let result: DispatchWhatsAppResult;
    if (isUnresolvedPhone) {
        const direct = await dispatchWaJobDirect({
            recipientPhone: '',
            recipientRole: entry.recipientRole,
            institutionId: entry.institutionId,
            reportRSId: entry.reportRSId,
            ghprReportId: entry.ghprReportId,
            paghbtbReportId: entry.paghbtbReportId,
            leptoReportId: entry.leptoReportId,
            eventKind: entry.eventKind as WaEventKind,
            message: entry.message,
            bypassCooldown: true,
        });
        if (!direct.results[0]) {
            return {
                ok: false,
                error: direct.errorSummary ?? 'Gagal mengirim ulang pesan.',
            };
        }
        result = direct.results[0];
    } else {
        result = await dispatchWhatsApp({
            recipientPhone: rawPhone,
            recipientRole: entry.recipientRole,
            institutionId: entry.institutionId,
            reportRSId: entry.reportRSId,
            ghprReportId: entry.ghprReportId,
            paghbtbReportId: entry.paghbtbReportId,
            leptoReportId: entry.leptoReportId,
            eventKind: entry.eventKind as WaEventKind,
            message: entry.message,
            bypassCooldown: true,
        });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: entry.reportRSId
            ? 'REPORT_RS'
            : entry.ghprReportId
              ? 'GHPR_REPORT'
              : entry.paghbtbReportId
                ? 'PAGHBTB_REPORT'
                : entry.leptoReportId
                  ? 'LEPTO_REPORT'
                  : 'WA_DISPATCH',
        entityId:
            entry.reportRSId ??
            entry.ghprReportId ??
            entry.paghbtbReportId ??
            entry.leptoReportId ??
            entry.id,
        changes: {
            waRetry: {
                from: entry.id,
                to: {
                    newDispatchId: result.id,
                    status: result.deliveryStatus,
                    providerMode: result.providerMode,
                },
            },
        },
    });

    return { ok: true, result };
}
