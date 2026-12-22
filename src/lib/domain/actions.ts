import { and, count, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
    conversations,
    conversationUsers,
    entityHistory,
    institutions,
    messages,
    notifications,
    reportsRS,
    systemSettings,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii } from '@/lib/crypto';
import { enqueueSla } from '@/lib/queue';
import {
    publishChatEvent,
    type RealtimeChatMessage,
} from '@/lib/realtime-chat';
import { isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    assignReportByKelurahan,
    findPuskesmasByKelurahan,
} from './assignment';
import { enqueueWaSafe, insertNotifications } from './notify';
import { activeApprovedOfficerSql } from './program-officers';
import { transitionReport } from './report-detail';
import { resolveRevisedDomicileMutation } from './revised-domicile';
import type { RevisedDomicileInput } from './revised-domicile-contracts';
import { buildWaReportMessage } from './wa-templates';

/**
 * Writes for the screens that had a list but no way to act on it: a
 * notification can be read or dismissed, a report stuck without a puskesmas can
 * be reassigned, a setting can be changed, a verified case can be decided from
 * its queue, and two colleagues can message each other.
 *
 * Same rule as every other domain module: the caller's role is re-checked here,
 * because a server action is a public POST endpoint and the check on the page
 * that drew the form is decoration.
 */

export type ActionResult<E extends string = 'FORBIDDEN' | 'NOT_FOUND'> =
    { ok: true } | { ok: false; error: E; message: string };

/* ── notifikasi ────────────────────────────────────────────────────────── */

/**
 * Touches only the caller's own rows. Scoping by `userId` in the WHERE clause —
 * rather than fetching by id and comparing after — means a guessed id from
 * another account updates nothing instead of revealing that it exists.
 */
export async function setNotificationRead(
    actor: Actor,
    id: string,
    isRead: boolean,
): Promise<ActionResult> {
    const rows = await getDb()
        .update(notifications)
        .set({ isRead, readAt: isRead ? new Date() : null })
        .where(
            and(
                eq(notifications.id, id),
                eq(notifications.userId, actor.userId),
            ),
        )
        .returning({ id: notifications.id });

    return rows.length
        ? { ok: true }
        : {
              ok: false,
              error: 'NOT_FOUND',
              message: 'Notifikasi tidak ditemukan.',
          };
}

export async function markAllNotificationsRead(
    actor: Actor,
): Promise<ActionResult> {
    await getDb()
        .update(notifications)
        .set({ isRead: true, readAt: new Date() })
        .where(
            and(
                eq(notifications.userId, actor.userId),
                eq(notifications.isRead, false),
            ),
        );

    return { ok: true };
}

export async function deleteNotification(
    actor: Actor,
    id: string,
): Promise<ActionResult> {
    const rows = await getDb()
        .delete(notifications)
        .where(
            and(
                eq(notifications.id, id),
                eq(notifications.userId, actor.userId),
            ),
        )
        .returning({ id: notifications.id });

    return rows.length
        ? { ok: true }
        : {
              ok: false,
              error: 'NOT_FOUND',
              message: 'Notifikasi tidak ditemukan.',
          };
}

/* ── koreksi wilayah ───────────────────────────────────────────────────── */

export type ReassignResult =
    | { ok: true; puskesmasId: string }
    | {
          ok: false;
          error:
              | 'FORBIDDEN'
              | 'NOT_FOUND'
              | 'CONFLICT'
              | 'NO_MATCH'
              | 'INVALID_REVISED_DOMICILE';
          message: string;
      };

/**
 * When an operator names the puskesmas a stuck report belongs to, that
 * puskesmas gains coverage of the kelurahan — stored coverage, then the same
 * auto-assign the report should have had at submission. The assignment stays a
 * consequence of stored coverage, so re-running the sweep later agrees, instead
 * of being a one-off override nothing else knows about.
 */
export async function reassignReport(
    actor: Actor,
    reportId: string,
    puskesmasId: string,
    revisedDomicile?: RevisedDomicileInput,
): Promise<ReassignResult> {
    if (!['ADMIN', 'DINKES'].includes(actor.role)) {
        return { ok: false, error: 'FORBIDDEN', message: 'Tidak berwenang.' };
    }

    const db = getDb();

    if (puskesmasId) {
        const [target] = await db
            .select({
                id: institutions.id,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, puskesmasId),
                    eq(institutions.type, 'PUSKESMAS'),
                ),
            )
            .limit(1);

        if (!target) {
            return {
                ok: false,
                error: 'NOT_FOUND',
                message: 'Puskesmas tidak ditemukan.',
            };
        }

        const [report] = await db.execute<{ kelurahan: string | null }>(sql`
            select kelurahan from reports_rs where id = ${reportId}::uuid limit 1
        `);

        if (!report) {
            return {
                ok: false,
                error: 'NOT_FOUND',
                message: 'Laporan tidak ditemukan.',
            };
        }

        const [state] = await db
            .select({
                status: reportsRS.status,
                reportNumber: reportsRS.reportNumber,
                patientNameEncrypted: reportsRS.patientNameEncrypted,
                caseType: reportsRS.caseType,
                admissionDate: reportsRS.admissionDate,
                patientNikEncrypted: reportsRS.patientNikEncrypted,
                patientAddressEncrypted: reportsRS.patientAddressEncrypted,
                phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                provinsi: reportsRS.provinsi,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                sourceFacilityName: reportsRS.sourceFacilityName,
                assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            })
            .from(reportsRS)
            .where(eq(reportsRS.id, reportId))
            .limit(1);

        const reassignableStatuses = [
            'SUBMITTED',
            'PUSKESMAS_REJECTED',
            'CROSS_BORDER_PENDING',
        ] as const;
        const isOrphanAssigned =
            state?.status === 'ASSIGNED' && !state.assignedPuskesmasId;

        if (
            !state ||
            (!(reassignableStatuses as readonly string[]).includes(
                state.status,
            ) &&
                !isOrphanAssigned)
        ) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: 'Laporan sudah ditugaskan atau dalam proses PE.',
            };
        }

        const decryptSafe = (enc: string | null | undefined): string | null => {
            if (!enc) return null;
            try {
                return decryptPii(enc).trim() || null;
            } catch {
                return null;
            }
        };

        let revisedResolution: Extract<
            Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
            { ok: true }
        > | null = null;
        if (revisedDomicile) {
            const res = await resolveRevisedDomicileMutation(revisedDomicile, {
                patientAddress: decryptSafe(state.patientAddressEncrypted),
                kelurahan: state.kelurahan,
                kecamatan: state.kecamatan,
                kota: state.kota,
                provinsi: state.provinsi,
                rt: state.rt,
                rw: state.rw,
            });
            if (!res.ok) {
                return {
                    ok: false,
                    error: 'INVALID_REVISED_DOMICILE',
                    message: res.error,
                };
            }
            if (res.scope !== 'DALAM_KOTA') {
                return {
                    ok: false,
                    error: 'INVALID_REVISED_DOMICILE',
                    message:
                        'Alamat revisian untuk penugasan Puskesmas harus bertipe Dalam Kota.',
                };
            }
            revisedResolution = res;
        }

        const effectiveKelurahan =
            revisedResolution?.nextDomicile.kelurahan ?? report.kelurahan;

        if (
            effectiveKelurahan &&
            (state.status === 'SUBMITTED' || isOrphanAssigned)
        ) {
            const currentOwner =
                await findPuskesmasByKelurahan(effectiveKelurahan);
            const already = (target.kelurahanList ?? []).some(
                (k) =>
                    k.trim().toLowerCase() ===
                    effectiveKelurahan.trim().toLowerCase(),
            );
            if (!currentOwner && !already) {
                await db
                    .update(institutions)
                    .set({
                        kelurahanList: [
                            ...(target.kelurahanList ?? []),
                            effectiveKelurahan.trim(),
                        ],
                    })
                    .where(eq(institutions.id, puskesmasId));
            }
        }

        const [officer] = await db
            .select({ id: users.id })
            .from(users)
            .where(
                and(
                    eq(users.institutionId, puskesmasId),
                    activeApprovedOfficerSql('DBD'),
                ),
            )
            .limit(1);

        const now = new Date();
        const [updated] = await db
            .update(reportsRS)
            .set({
                ...(revisedResolution ? revisedResolution.domicileColumns : {}),
                assignedPuskesmasId: puskesmasId,
                assignedToId: officer?.id ?? null,
                assignedAt: now,
                status: 'ASSIGNED',
                rejectionReason: null,
                rejectedBy: null,
                puskesmasReviewedAt: null,
                updatedById: actor.userId,
                updatedAt: now,
            })
            .where(
                and(
                    eq(reportsRS.id, reportId),
                    eq(reportsRS.status, state.status),
                ),
            )
            .returning({ id: reportsRS.id });

        if (!updated) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: 'Status laporan sudah berubah.',
            };
        }

        if (revisedResolution) {
            await db.insert(entityHistory).values({
                entityType: 'REPORT_RS',
                entityId: reportId,
                eventType: 'CORRECTION',
                description: `${revisedResolution.summaryNote} · Ditugaskan ke Puskesmas baru.`,
                performedById: actor.userId,
                previousValue: state.status,
                newValue: 'ASSIGNED',
                category: 'ADMINISTRATION',
            });
        }

        const patientName = decryptSafe(state.patientNameEncrypted);
        const patientNik = decryptSafe(state.patientNikEncrypted);
        const patientAddress = revisedResolution
            ? revisedResolution.nextDomicile.patientAddress
            : decryptSafe(state.patientAddressEncrypted);
        const patientPhone = decryptSafe(state.phoneNumberEncrypted);

        await Promise.all([
            audit({
                actor,
                action: 'UPDATE',
                entityType: 'REPORT_RS',
                entityId: reportId,
                changes: {
                    status: { from: state.status, to: 'ASSIGNED' },
                    assignedPuskesmasId: {
                        from: state.assignedPuskesmasId,
                        to: puskesmasId,
                    },
                    ...(revisedResolution
                        ? revisedResolution.auditChanges
                        : {}),
                },
            }),
            insertNotifications(
                { kind: 'INSTITUTION', institutionId: puskesmasId, program: 'DBD' },
                {
                    title: 'Disposisi kasus dari Dinkes',
                    message: `Laporan ${state.reportNumber} ditugaskan ke Puskesmas Anda untuk Penyelidikan Epidemiologi (SLA 24 jam).`,
                    type: 'ASSIGNMENT',
                    entityType: 'REPORT_RS',
                    entityId: reportId,
                },
            ),
            enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: puskesmasId,
                reportRSId: reportId,
                eventKind: 'ASSIGNMENT',
                message: buildWaReportMessage({
                    eventKind: 'ASSIGNMENT',
                    reportId,
                    reportNumber: state.reportNumber,
                    patientNik,
                    patientName,
                    patientAddress,
                    patientPhone,
                    caseType: state.caseType,
                    admissionDate: state.admissionDate,
                    kelurahan: revisedResolution
                        ? revisedResolution.nextDomicile.kelurahan
                        : state.kelurahan,
                    kecamatan: revisedResolution
                        ? revisedResolution.nextDomicile.kecamatan
                        : state.kecamatan,
                    kota: revisedResolution
                        ? revisedResolution.nextDomicile.kota
                        : state.kota,
                    rt: revisedResolution
                        ? revisedResolution.nextDomicile.rt
                        : state.rt,
                    rw: revisedResolution
                        ? revisedResolution.nextDomicile.rw
                        : state.rw,
                    sourceFacilityName: state.sourceFacilityName,
                    statusOrSla:
                        'Disposisi Dinkes — mohon terima tugas & lakukan PE (SLA 24 jam)',
                }),
            }),
            enqueueSla(reportId).catch((err) => {
                console.error('[reassign] gagal enqueue SLA:', err);
            }),
        ]);

        return { ok: true, puskesmasId };
    }

    const result = await assignReportByKelurahan(reportId);

    if (result.assigned) {
        const [assignedReport] = await db
            .select({
                reportNumber: reportsRS.reportNumber,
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
            })
            .from(reportsRS)
            .where(eq(reportsRS.id, reportId))
            .limit(1);
        const reportLabel = assignedReport?.reportNumber ?? reportId;
        const decryptAuto = (enc: string | null | undefined): string | null => {
            if (!enc) return null;
            try {
                return decryptPii(enc).trim() || null;
            } catch {
                return null;
            }
        };

        await Promise.all([
            insertNotifications(
                { kind: 'INSTITUTION', institutionId: result.puskesmasId, program: 'DBD' },
                {
                    title: 'Laporan kasus baru masuk',
                    message: `Laporan ${reportLabel} ditugaskan ke Puskesmas Anda untuk verifikasi dan PE.`,
                    type: 'ASSIGNMENT',
                    entityType: 'REPORT_RS',
                    entityId: reportId,
                },
            ),
            enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: result.puskesmasId,
                reportRSId: reportId,
                eventKind: 'ASSIGNMENT',
                message: buildWaReportMessage({
                    eventKind: 'ASSIGNMENT',
                    reportId,
                    reportNumber: reportLabel,
                    patientNik: decryptAuto(
                        assignedReport?.patientNikEncrypted,
                    ),
                    patientName: decryptAuto(
                        assignedReport?.patientNameEncrypted,
                    ),
                    patientAddress: decryptAuto(
                        assignedReport?.patientAddressEncrypted,
                    ),
                    patientPhone: decryptAuto(
                        assignedReport?.phoneNumberEncrypted,
                    ),
                    caseType: assignedReport?.caseType,
                    admissionDate: assignedReport?.admissionDate,
                    kelurahan: assignedReport?.kelurahan,
                    kecamatan: assignedReport?.kecamatan,
                    kota: assignedReport?.kota,
                    rt: assignedReport?.rt,
                    rw: assignedReport?.rw,
                    sourceFacilityName: assignedReport?.sourceFacilityName,
                    statusOrSla:
                        'Ditugaskan ke Puskesmas — mohon verifikasi & lakukan PE (SLA 24 jam)',
                }),
            }),
        ]);
        return { ok: true, puskesmasId: result.puskesmasId };
    }

    return {
        ok: false,
        error: result.reason === 'NO_MATCH' ? 'NO_MATCH' : 'CONFLICT',
        message:
            result.reason === 'NOT_FOUND'
                ? 'Laporan tidak ditemukan.'
                : result.reason === 'NO_OFFICER'
                  ? 'Puskesmas ditemukan tetapi belum punya petugas aktif.'
                  : result.reason === 'ALREADY_ASSIGNED'
                    ? 'Laporan sudah ditugaskan.'
                    : 'Tidak ada puskesmas aktif yang mencakup kelurahan ini.',
    };
}

/* ── verifikasi PE ─────────────────────────────────────────────────────── */

/**
 * The verification queue's two decisions are the report state machine's own
 * transitions, re-checked by it — so the queue cannot grant a transition the
 * actor's role or the report's current state does not allow.
 */
export async function decideVerification(
    actor: Actor,
    reportId: string,
    decision: 'VERIFY' | 'REJECT_BY_DINKES',
    note?: string,
): Promise<ActionResult<'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'>> {
    const result = await transitionReport(actor, reportId, decision, note);

    if (result.ok) return { ok: true };

    return {
        ok: false,
        error:
            result.reason === 'NOT_FOUND'
                ? 'NOT_FOUND'
                : result.reason === 'FORBIDDEN'
                  ? 'FORBIDDEN'
                  : 'CONFLICT',
        message:
            result.reason === 'NOT_FOUND'
                ? 'Laporan tidak ditemukan.'
                : result.reason === 'FORBIDDEN'
                  ? 'Tidak berwenang.'
                  : result.reason === 'NOTE_REQUIRED'
                    ? 'Alasan penolakan wajib diisi minimal 5 karakter.'
                    : 'Status laporan sudah berubah. Muat ulang halaman.',
    };
}

/* ── audit log ─────────────────────────────────────────────────────────── */

/**
 * The trail must outlive the data it describes, so nothing here deletes a row.
 * Retention erases the *content* (changes, IP, agent) of entries older than the
 * cutoff and leaves the who/what/when, which is what an audit answers.
 */
export async function purgeAuditLogs(
    actor: Actor,
    olderThanDays: number,
): Promise<ActionResult> {
    if (actor.role !== 'ADMIN') {
        return { ok: false, error: 'FORBIDDEN', message: 'Hanya admin.' };
    }

    const days = Math.min(3650, Math.max(1, Math.floor(olderThanDays)));
    const db = getDb();
    const result = await db.execute(sql`
        update audit_logs
        set changes = null, ip_address = null, user_agent = null
        where created_at < now() - make_interval(days => ${days})
    `);
    // The purge destroys the detail of other audit rows, so it must leave a
    // row of its own — otherwise the one operation that erases evidence is
    // the one nobody can see.
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            auditPurgeOlderThanDays: { from: null, to: days },
            auditRowsErased: { from: null, to: Number(result.count ?? 0) },
        },
    });

    return { ok: true };
}

/* ── pengaturan ────────────────────────────────────────────────────────── */

export type SettingInput = {
    id?: string;
    key: string;
    value: string;
    type: string;
    category?: string;
    description?: string;
    isPublic: boolean;
};

export async function saveSetting(
    actor: Actor,
    input: SettingInput,
): Promise<
    ActionResult<'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION'>
> {
    if (actor.role !== 'ADMIN') {
        return { ok: false, error: 'FORBIDDEN', message: 'Hanya admin.' };
    }

    const { isSecretSettingKey, isValidUuid, MASKED_SECRET } =
        await import('@/lib/security');
    const { encryptSettingValue } = await import('@/lib/security-server');

    if (input.id && !isValidUuid(input.id)) {
        return {
            ok: false,
            error: 'VALIDATION',
            message: 'ID pengaturan tidak valid.',
        };
    }

    const secret = isSecretSettingKey(input.key);
    if (secret && input.value.trim() === MASKED_SECRET) {
        return {
            ok: false,
            error: 'VALIDATION',
            message:
                'Nilai rahasia disamarkan. Masukkan nilai baru jika ingin mengganti.',
        };
    }

    const db = getDb();
    const values = {
        key: input.key,
        value: secret ? encryptSettingValue(input.value) : input.value,
        type: input.type,
        category: input.category || null,
        description: input.description || null,
        isPublic: secret ? false : input.isPublic,
    };

    try {
        if (input.id) {
            const rows = await db
                .update(systemSettings)
                .set(values)
                .where(eq(systemSettings.id, input.id))
                .returning({ id: systemSettings.id });

            if (!rows.length) {
                return {
                    ok: false,
                    error: 'NOT_FOUND',
                    message: 'Pengaturan tidak ditemukan.',
                };
            }

            await audit({
                actor,
                action: 'UPDATE',
                entityType: 'USER',
                entityId: rows[0].id,
                changes: {
                    settingKey: { from: null, to: input.key },
                    isPublic: { from: null, to: values.isPublic },
                },
            });
            return { ok: true };
        }

        const [created] = await db
            .insert(systemSettings)
            .values(values)
            .returning({ id: systemSettings.id });
        await audit({
            actor,
            action: 'CREATE',
            entityType: 'USER',
            entityId: created?.id ?? actor.userId,
            changes: {
                settingKey: { from: null, to: input.key },
                isPublic: { from: null, to: values.isPublic },
            },
        });
        return { ok: true };
    } catch (error) {
        if (
            typeof error === 'object' &&
            error !== null &&
            (error as { code?: string }).code === '23505'
        ) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: 'Kunci pengaturan sudah dipakai.',
            };
        }
        throw error;
    }
}

export async function deleteSetting(
    actor: Actor,
    id: string,
): Promise<ActionResult> {
    if (actor.role !== 'ADMIN') {
        return { ok: false, error: 'FORBIDDEN', message: 'Hanya admin.' };
    }

    const { isValidUuid } = await import('@/lib/security');
    if (!isValidUuid(id)) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Pengaturan tidak ditemukan.',
        };
    }

    const rows = await getDb()
        .delete(systemSettings)
        .where(eq(systemSettings.id, id))
        .returning({ id: systemSettings.id, key: systemSettings.key });

    if (!rows.length) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Pengaturan tidak ditemukan.',
        };
    }

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'USER',
        entityId: rows[0].id,
        changes: { settingKey: { from: rows[0].key, to: null } },
    });

    return { ok: true };
}

/* ── pesan ─────────────────────────────────────────────────────────────── */

export type ConversationRow = {
    id: string;
    title: string;
    subtitle: string;
    lastMessage: string | null;
    lastAt: Date | null;
    lastAtIso: string | null;
    unread: number;
};

/**
 * The inbox a person actually has: conversations they belong to, newest
 * activity first, with the count of messages addressed to them that they have
 * not opened. Paged in SQL — a user with years of threads should not download
 * all of them to see ten.
 */
export async function listConversations(
    actor: Actor,
    page = 1,
    perPage = 25,
): Promise<{
    rows: ConversationRow[];
    page: number;
    perPage: number;
    total: number;
}> {
    const db = getDb();
    const size = Math.min(50, Math.max(1, perPage));
    const current = Math.max(1, Math.floor(page));
    const offset = (current - 1) * size;

    const rows = await db.execute<{
        id: string;
        title: string | null;
        subtitle: string | null;
        last_message: string | null;
        last_at: Date | string | null;
        unread: string | number;
    }>(sql`
        with mine as (
            select c.id, c.name, c.updated_at
            from conversations c
            join conversation_users cu on cu.conversation_id = c.id
            where cu.user_id = ${actor.userId}::uuid
        ), last as (
            select m.conversation_id, m.content, m.created_at,
                   row_number() over (
                       partition by m.conversation_id order by m.created_at desc
                   ) as rn
            from messages m
            join mine on mine.id = m.conversation_id
        )
        select mine.id,
               coalesce(
                   mine.name,
                   (
                       select string_agg(u.name, ', ' order by u.name)
                       from conversation_users cu2
                       join users u on u.id = cu2.user_id
                       where cu2.conversation_id = mine.id
                         and u.id <> ${actor.userId}::uuid
                   )
               ) as title,
               (
                   select string_agg(coalesce(i.name, u.role::text), ' · ' order by u.name)
                   from conversation_users cu3
                   join users u on u.id = cu3.user_id
                   left join institutions i on i.id = u.institution_id
                   where cu3.conversation_id = mine.id
                     and u.id <> ${actor.userId}::uuid
               ) as subtitle,
               last.content as last_message,
               coalesce(last.created_at, mine.updated_at) as last_at,
               (
                   select count(*) from messages m2
                   where m2.conversation_id = mine.id
                     and m2.sender_id <> ${actor.userId}::uuid
                     and m2.is_read = false
               ) as unread
        from mine
        left join last on last.conversation_id = mine.id and last.rn = 1
        order by coalesce(last.created_at, mine.updated_at) desc
        limit ${size} offset ${offset}
    `);

    const [totals] = await db
        .select({ n: count() })
        .from(conversationUsers)
        .where(eq(conversationUsers.userId, actor.userId));

    return {
        rows: rows.map((r) => {
            const lastAt = r.last_at ? new Date(r.last_at) : null;
            return {
                id: r.id,
                title: r.title ?? 'Percakapan',
                subtitle: Array.from(
                    new Set(
                        (r.subtitle ?? '')
                            .split(' · ')
                            .map((s) => s.trim())
                            .filter(Boolean),
                    ),
                ).join(' · '),
                lastMessage: r.last_message,
                lastAt,
                lastAtIso: lastAt ? lastAt.toISOString() : null,
                unread: Number(r.unread),
            };
        }),
        page: current,
        perPage: size,
        total: Number(totals?.n ?? 0),
    };
}

/**
 * Everyone the current user may open a thread with: active, approved officers
 * across all health facilities (RS, Puskesmas, Dinkes, Admin) for surveillance coordination.
 */
export async function messagePeers(actor: Actor) {
    return getDb()
        .select({
            id: users.id,
            name: users.name,
            role: users.role,
            institutionName: institutions.name,
        })
        .from(users)
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .where(
            and(
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
                sql`${users.id} <> ${actor.userId}::uuid`,
            ),
        )
        .orderBy(users.name)
        .limit(300);
}

export async function createConversation(
    actor: Actor,
    peerId: string,
    body: string,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
    if (!peerId || !isValidUuid(peerId) || peerId === actor.userId) {
        return { ok: false, message: 'Pilih lawan bicara yang valid.' };
    }
    const text = body.trim();
    if (!text) return { ok: false, message: 'Pesan tidak boleh kosong.' };
    if (text.length > 4000)
        return { ok: false, message: 'Pesan terlalu panjang.' };

    const db = getDb();

    // Verify peer is a real, active, approved account in the surveillance portal.
    const [peer] = await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(
            and(
                eq(users.id, peerId),
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
            ),
        )
        .limit(1);
    if (!peer) {
        return { ok: false, message: 'Lawan bicara tidak tersedia.' };
    }

    const [senderRow] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actor.userId))
        .limit(1);
    const senderLabel = senderRow?.name?.trim() || 'Petugas Surveilans';

    const id = await db.transaction(async (tx) => {
        // Reuse an existing 1-on-1 DIRECT conversation between these two users if one exists.
        const existing = await tx.execute<{ id: string }>(sql`
            select c.id
            from conversations c
            join conversation_users cu1
              on cu1.conversation_id = c.id and cu1.user_id = ${actor.userId}::uuid
            join conversation_users cu2
              on cu2.conversation_id = c.id and cu2.user_id = ${peerId}::uuid
            where c.type = 'DIRECT'
              and (
                  select count(*)
                  from conversation_users cu_all
                  where cu_all.conversation_id = c.id
              ) = 2
            order by c.updated_at desc
            limit 1
        `);

        let conversationId = existing[0]?.id;
        const now = new Date();

        if (!conversationId) {
            const [conversation] = await tx
                .insert(conversations)
                .values({ type: 'DIRECT', createdAt: now, updatedAt: now })
                .returning({ id: conversations.id });
            conversationId = conversation.id;

            await tx
                .insert(conversationUsers)
                .values([
                    { conversationId, userId: actor.userId },
                    { conversationId, userId: peerId },
                ])
                .onConflictDoNothing();
        } else {
            await tx
                .update(conversations)
                .set({ updatedAt: now })
                .where(eq(conversations.id, conversationId));
        }

        const [insertedMsg] = await tx
            .insert(messages)
            .values({
                conversationId,
                senderId: actor.userId,
                content: text,
                createdAt: now,
            })
            .returning({ id: messages.id, createdAt: messages.createdAt });

        return {
            conversationId,
            message: {
                id: insertedMsg.id,
                conversationId,
                senderId: actor.userId,
                senderName: senderLabel,
                content: text,
                createdAtIso: insertedMsg.createdAt.toISOString(),
                isRead: false,
            } satisfies RealtimeChatMessage,
        };
    });

    await publishChatEvent([actor.userId, peerId], {
        type: 'message.new',
        conversationId: id.conversationId,
        message: id.message,
    });

    try {
        await insertNotifications(
            { kind: 'USER', userId: peerId },
            {
                title: `Pesan baru dari ${senderLabel}`,
                message: text.length > 140 ? `${text.slice(0, 137)}...` : text,
                type: 'MESSAGE',
                entityType: 'CONVERSATION',
                entityId: id.conversationId,
            },
        );
    } catch {
        // Non-fatal: message already saved
    }

    return { ok: true, id: id.conversationId };
}

/** Members may remove their own view of a thread; it is not a global delete. */
export async function deleteConversation(
    actor: Actor,
    id: string,
): Promise<ActionResult> {
    if (!isValidUuid(id)) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Percakapan tidak ditemukan.',
        };
    }
    const rows = await getDb()
        .delete(conversationUsers)
        .where(
            and(
                eq(conversationUsers.conversationId, id),
                eq(conversationUsers.userId, actor.userId),
            ),
        )
        .returning({ id: conversationUsers.id });

    return rows.length
        ? { ok: true }
        : {
              ok: false,
              error: 'NOT_FOUND',
              message: 'Percakapan tidak ditemukan.',
          };
}

/** Only a member may read a thread; the join enforces that, not the caller. */
export async function canReadConversation(actor: Actor, id: string) {
    if (!isValidUuid(id)) return false;
    const [row] = await getDb()
        .select({ id: conversationUsers.id })
        .from(conversationUsers)
        .where(
            and(
                eq(conversationUsers.conversationId, id),
                eq(conversationUsers.userId, actor.userId),
            ),
        )
        .limit(1);
    return Boolean(row);
}

export async function getConversationHeader(
    actor: Actor,
    conversationId: string,
): Promise<{ title: string; subtitle: string }> {
    if (!isValidUuid(conversationId)) {
        return { title: 'Percakapan', subtitle: '' };
    }
    const db = getDb();
    const [conv] = await db
        .select({ name: conversations.name })
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1);

    const members = await db
        .select({
            id: users.id,
            name: users.name,
            role: users.role,
            institutionName: institutions.name,
        })
        .from(conversationUsers)
        .innerJoin(users, eq(users.id, conversationUsers.userId))
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .where(eq(conversationUsers.conversationId, conversationId));

    const others = members.filter((m) => m.id !== actor.userId);
    const title =
        conv?.name?.trim() ||
        others.map((o) => o.name).join(', ') ||
        'Percakapan';
    const subtitle = Array.from(
        new Set(others.map((o) => o.institutionName || o.role).filter(Boolean)),
    ).join(' · ');

    return { title, subtitle };
}

export async function listThreadMessages(
    actor: Actor,
    conversationId: string,
    page = 1,
    perPage = 50,
) {
    if (!isValidUuid(conversationId)) {
        return { rows: [], page: 1, perPage: 50, total: 0 };
    }
    const db = getDb();
    const size = Math.min(100, Math.max(1, perPage));
    const current = Math.max(1, Math.floor(page));
    const offset = (current - 1) * size;

    // Fetch newest-first for page 1 so freshly sent messages always appear immediately,
    // then reverse for chronological display (oldest at top, newest at bottom).
    const rawRows = await db.execute<{
        id: string;
        sender_id: string;
        sender_name: string;
        content: string;
        created_at: Date | string;
        is_read: boolean;
        mine: boolean;
    }>(sql`
        select m.id, m.sender_id, u.name as sender_name, m.content, m.created_at,
               m.is_read,
               (m.sender_id = ${actor.userId}::uuid) as mine
        from messages m
        join users u on u.id = m.sender_id
        join conversation_users cu on cu.conversation_id = m.conversation_id
        where m.conversation_id = ${conversationId}::uuid
          and cu.user_id = ${actor.userId}::uuid
        order by m.created_at desc
        limit ${size} offset ${offset}
    `);

    const [totals] = await db.execute<{ n: string }>(sql`
        select count(*) as n
        from messages m
        join conversation_users cu on cu.conversation_id = m.conversation_id
        where m.conversation_id = ${conversationId}::uuid
          and cu.user_id = ${actor.userId}::uuid
    `);

    const rows = [...rawRows].reverse();

    const unreadIncomingIds = rows
        .filter((r) => !r.mine && !r.is_read)
        .map((r) => r.id);

    if (unreadIncomingIds.length > 0) {
        await db.execute(sql`
            update messages set is_read = true, read_at = now()
            where conversation_id = ${conversationId}::uuid
              and sender_id <> ${actor.userId}::uuid
              and is_read = false
              and id in (${sql.join(
                  unreadIncomingIds.map((mid) => sql`${mid}::uuid`),
                  sql`, `,
              )})
        `);

        const otherSenders = Array.from(
            new Set(rows.filter((r) => !r.mine).map((r) => r.sender_id)),
        );
        if (otherSenders.length > 0) {
            await publishChatEvent(otherSenders, {
                type: 'thread.read',
                conversationId,
                readerId: actor.userId,
                readAtIso: new Date().toISOString(),
            });
        }
    }

    return {
        rows: rows.map((r) => ({
            id: r.id,
            senderId: r.sender_id,
            senderName: r.sender_name,
            content: r.content,
            createdAtIso: new Date(r.created_at).toISOString(),
            isRead: Boolean(r.is_read) || unreadIncomingIds.includes(r.id),
            mine: Boolean(r.mine),
        })),
        page: current,
        perPage: size,
        total: Number(totals?.n ?? 0),
    };
}

export async function sendMessage(
    actor: Actor,
    conversationId: string,
    content: string,
): Promise<
    | { ok: true; message: RealtimeChatMessage }
    | { ok: false; error: 'FORBIDDEN' | 'NOT_FOUND'; message: string }
> {
    if (!isValidUuid(conversationId)) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Percakapan tidak ditemukan.',
        };
    }
    const text = content.trim();
    if (!text)
        return { ok: false, error: 'NOT_FOUND', message: 'Pesan kosong.' };
    if (text.length > 4000) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Pesan terlalu panjang.',
        };
    }

    // A membership check, not a guess: a non-member's insert is refused here.
    if (!(await canReadConversation(actor, conversationId))) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Percakapan tidak ditemukan.',
        };
    }

    const db = getDb();
    const now = new Date();
    const [inserted] = await db.transaction(async (tx) => {
        const res = await tx
            .insert(messages)
            .values({
                conversationId,
                senderId: actor.userId,
                content: text,
                createdAt: now,
            })
            .returning({ id: messages.id, createdAt: messages.createdAt });
        await tx
            .update(conversations)
            .set({ updatedAt: now })
            .where(eq(conversations.id, conversationId));
        return res;
    });

    const [senderRow, participants] = await Promise.all([
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
        db
            .select({ userId: conversationUsers.userId })
            .from(conversationUsers)
            .where(eq(conversationUsers.conversationId, conversationId)),
    ]);
    const senderLabel = senderRow[0]?.name?.trim() || 'Petugas Surveilans';

    const realtimeMessage: RealtimeChatMessage = {
        id: inserted.id,
        conversationId,
        senderId: actor.userId,
        senderName: senderLabel,
        content: text,
        createdAtIso: inserted.createdAt.toISOString(),
        isRead: false,
    };

    const participantIds = participants.map((p) => p.userId);
    await publishChatEvent(participantIds, {
        type: 'message.new',
        conversationId,
        message: realtimeMessage,
    });

    try {
        const snippet = text.length > 140 ? `${text.slice(0, 137)}...` : text;
        for (const p of participants) {
            if (p.userId === actor.userId) continue;
            await insertNotifications(
                { kind: 'USER', userId: p.userId },
                {
                    title: `Pesan baru dari ${senderLabel}`,
                    message: snippet,
                    type: 'MESSAGE',
                    entityType: 'CONVERSATION',
                    entityId: conversationId,
                },
            );
        }
    } catch {
        // Non-fatal: message already saved
    }

    return { ok: true, message: realtimeMessage };
}

/**
 * Broadcasts an ephemeral typing indicator to other conversation members via
 * Redis Pub/Sub without writing anything to PostgreSQL.
 */
export async function publishTypingIndicator(
    actor: Actor,
    conversationId: string,
): Promise<boolean> {
    if (!isValidUuid(conversationId)) return false;
    if (!(await canReadConversation(actor, conversationId))) return false;

    const db = getDb();
    const [senderRow, participants] = await Promise.all([
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
        db
            .select({ userId: conversationUsers.userId })
            .from(conversationUsers)
            .where(eq(conversationUsers.conversationId, conversationId)),
    ]);

    const recipientIds = participants
        .map((p) => p.userId)
        .filter((uid) => uid !== actor.userId);
    if (recipientIds.length === 0) return true;

    await publishChatEvent(recipientIds, {
        type: 'typing',
        conversationId,
        userId: actor.userId,
        userName: senderRow[0]?.name?.trim() || 'Petugas',
    });
    return true;
}
