import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { announcements, institutions, users } from '@/db/schema';
import { audit } from '@/lib/audit';
import { isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    ANNOUNCEMENT_PRIORITIES,
    ANNOUNCEMENT_PRIORITY_LABEL,
    announcementInputSchema,
    canManageAnnouncements,
    type AnnouncementItem,
    type AnnouncementPriority,
    type AnnouncementTargetRole,
} from './announcement-contracts';
import { parseWibDateOnly } from './form-contracts';
import { insertNotifications } from './notify';

export {
    ANNOUNCEMENT_PRIORITIES,
    ANNOUNCEMENT_PRIORITY_LABEL,
    announcementInputSchema,
    canManageAnnouncements,
    type AnnouncementItem,
    type AnnouncementPriority,
    type AnnouncementTargetRole,
};

function toAnnouncementPriority(raw: string): AnnouncementPriority {
    if (raw === 'PENTING' || raw === 'DARURAT') return raw;
    return 'INFO';
}

function parseAnnouncementExpiry(raw?: string): Date | null {
    if (!raw || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const d = new Date(`${trimmed}T23:59:59+07:00`);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    return parseWibDateOnly(trimmed);
}

function mapAnnouncementRow(row: {
    id: string;
    title: string;
    content: string;
    priority: string;
    targetRoles: string[];
    isPinned: boolean;
    isActive: boolean;
    expiresAt: Date | null;
    createdById: string;
    createdByName: string | null;
    institutionName: string | null;
    createdAt: Date;
    updatedAt: Date;
}): AnnouncementItem {
    return {
        id: row.id,
        title: row.title,
        content: row.content,
        priority: toAnnouncementPriority(row.priority),
        targetRoles: (row.targetRoles ?? []) as AnnouncementTargetRole[],
        isPinned: row.isPinned,
        isActive: row.isActive,
        expiresAt: row.expiresAt,
        createdById: row.createdById,
        createdByName: row.createdByName ?? 'Petugas Dinkes',
        institutionName: row.institutionName ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export async function listActiveAnnouncementsForActor(
    actor: Actor,
): Promise<AnnouncementItem[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const now = new Date();

    const rows = await db
        .select({
            id: announcements.id,
            title: announcements.title,
            content: announcements.content,
            priority: announcements.priority,
            targetRoles: announcements.targetRoles,
            isPinned: announcements.isPinned,
            isActive: announcements.isActive,
            expiresAt: announcements.expiresAt,
            createdById: announcements.createdById,
            createdByName: users.name,
            institutionName: institutions.name,
            createdAt: announcements.createdAt,
            updatedAt: announcements.updatedAt,
        })
        .from(announcements)
        .leftJoin(users, eq(users.id, announcements.createdById))
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .where(
            and(
                eq(announcements.isActive, true),
                or(
                    isNull(announcements.expiresAt),
                    gt(announcements.expiresAt, now),
                ),
                sql`(coalesce(cardinality(${announcements.targetRoles}), 0) = 0 or ${actor.role} = ANY(${announcements.targetRoles}))`,
            ),
        )
        .orderBy(desc(announcements.isPinned), desc(announcements.createdAt))
        .limit(10);

    return rows.map(mapAnnouncementRow);
}

export async function listAllAnnouncements(
    actor: Actor,
): Promise<AnnouncementItem[]> {
    if (!canManageAnnouncements(actor.role)) {
        return listActiveAnnouncementsForActor(actor);
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const rows = await db
        .select({
            id: announcements.id,
            title: announcements.title,
            content: announcements.content,
            priority: announcements.priority,
            targetRoles: announcements.targetRoles,
            isPinned: announcements.isPinned,
            isActive: announcements.isActive,
            expiresAt: announcements.expiresAt,
            createdById: announcements.createdById,
            createdByName: users.name,
            institutionName: institutions.name,
            createdAt: announcements.createdAt,
            updatedAt: announcements.updatedAt,
        })
        .from(announcements)
        .leftJoin(users, eq(users.id, announcements.createdById))
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .orderBy(
            desc(announcements.isActive),
            desc(announcements.isPinned),
            desc(announcements.createdAt),
        )
        .limit(100);

    return rows.map(mapAnnouncementRow);
}

export type AnnouncementMutationResult =
    | { ok: true; id: string }
    | { ok: false; error: string };

export async function createAnnouncement(
    actor: Actor,
    rawInput: unknown,
): Promise<AnnouncementMutationResult> {
    if (!canManageAnnouncements(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Administrator yang dapat membuat pengumuman.',
        };
    }

    const parsed = announcementInputSchema.safeParse(rawInput);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Data pengumuman tidak valid.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const data = parsed.data;
    const expiresAt = parseAnnouncementExpiry(data.expiresAt);
    if (data.expiresAt && !expiresAt) {
        return { ok: false, error: 'Tanggal berakhir pengumuman tidak valid.' };
    }

    const [created] = await db
        .insert(announcements)
        .values({
            title: data.title,
            content: data.content,
            priority: data.priority,
            targetRoles: data.targetRoles,
            isPinned: data.isPinned,
            isActive: data.isActive,
            expiresAt,
            createdById: actor.userId,
        })
        .returning({ id: announcements.id });

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'ANNOUNCEMENT',
        entityId: created.id,
        changes: {
            title: { from: null, to: data.title },
            priority: { from: null, to: data.priority },
        },
    });

    if (data.notifyInApp && data.isActive) {
        const rolesToNotify: AnnouncementTargetRole[] =
            data.targetRoles.length > 0
                ? data.targetRoles
                : ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'];
        const prefix =
            data.priority === 'DARURAT'
                ? '[DARURAT] '
                : data.priority === 'PENTING'
                  ? '[PENTING] '
                  : '';
        await Promise.all(
            rolesToNotify.map((role) =>
                insertNotifications(
                    { kind: 'ROLE', role },
                    {
                        title: `${prefix}Pengumuman: ${data.title}`,
                        message: data.content.slice(0, 220),
                        type: 'ANNOUNCEMENT',
                        entityType: 'ANNOUNCEMENT',
                        entityId: created.id,
                    },
                ).catch((err) => {
                    console.error('[announcements] notify error:', err);
                    return 0;
                }),
            ),
        );
    }

    return { ok: true, id: created.id };
}

export async function updateAnnouncement(
    actor: Actor,
    id: string,
    rawInput: unknown,
): Promise<AnnouncementMutationResult> {
    if (!canManageAnnouncements(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Administrator yang dapat mengubah pengumuman.',
        };
    }
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID pengumuman tidak valid.' };
    }

    const parsed = announcementInputSchema.safeParse(rawInput);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Data pengumuman tidak valid.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [existing] = await db
        .select()
        .from(announcements)
        .where(eq(announcements.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Pengumuman tidak ditemukan.' };
    }

    const data = parsed.data;
    const expiresAt = parseAnnouncementExpiry(data.expiresAt);
    if (data.expiresAt && !expiresAt) {
        return { ok: false, error: 'Tanggal berakhir pengumuman tidak valid.' };
    }

    await db
        .update(announcements)
        .set({
            title: data.title,
            content: data.content,
            priority: data.priority,
            targetRoles: data.targetRoles,
            isPinned: data.isPinned,
            isActive: data.isActive,
            expiresAt,
            updatedAt: new Date(),
        })
        .where(eq(announcements.id, id));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ANNOUNCEMENT',
        entityId: id,
        changes: {
            title: { from: existing.title, to: data.title },
            priority: { from: existing.priority, to: data.priority },
            isActive: { from: existing.isActive, to: data.isActive },
        },
    });

    return { ok: true, id };
}

export async function toggleAnnouncementActive(
    actor: Actor,
    id: string,
    isActive: boolean,
): Promise<AnnouncementMutationResult> {
    if (!canManageAnnouncements(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Administrator yang dapat mengubah status pengumuman.',
        };
    }
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID pengumuman tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [existing] = await db
        .select({ id: announcements.id, isActive: announcements.isActive })
        .from(announcements)
        .where(eq(announcements.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Pengumuman tidak ditemukan.' };
    }

    await db
        .update(announcements)
        .set({ isActive, updatedAt: new Date() })
        .where(eq(announcements.id, id));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ANNOUNCEMENT',
        entityId: id,
        changes: {
            isActive: { from: existing.isActive, to: isActive },
        },
    });

    return { ok: true, id };
}

export async function deleteAnnouncement(
    actor: Actor,
    id: string,
): Promise<AnnouncementMutationResult> {
    if (!canManageAnnouncements(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Administrator yang dapat menghapus pengumuman.',
        };
    }
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID pengumuman tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [deleted] = await db
        .delete(announcements)
        .where(eq(announcements.id, id))
        .returning({ id: announcements.id, title: announcements.title });

    if (!deleted) {
        return { ok: false, error: 'Pengumuman tidak ditemukan.' };
    }

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'ANNOUNCEMENT',
        entityId: id,
        changes: {
            title: { from: deleted.title, to: null },
        },
    });

    return { ok: true, id };
}
