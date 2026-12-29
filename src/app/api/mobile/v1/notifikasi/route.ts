import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { deleteNotification } from '@/lib/domain/actions';
import { listNotifications } from '@/lib/domain/queries';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

const NOTIF_PERMISSION_KEYS = [
    'notif:view',
    'notif_dbd:view',
    'notif_ghpr:view',
    'notif_paghbtb:view',
    'notif_lepto:view',
] as const;

function canAccessNotifications(actor: {
    role: string;
    permissions?: readonly string[];
}): boolean {
    if (actor.role === 'ADMIN') return true;
    const perms = actor.permissions as readonly string[] | undefined;
    if (!perms) return false;
    return NOTIF_PERMISSION_KEYS.some((key) =>
        hasPermission(perms as never, key),
    );
}

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!canAccessNotifications(actor)) {
        return apiError(
            'Anda tidak memiliki izin melihat notifikasi.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(
        50,
        Math.max(1, Number(sp.get('perPage') ?? '25') || 25),
    );
    const unreadOnly = sp.get('unreadOnly') === 'true';

    try {
        const data = await listNotifications(actor.userId, page, perPage, {
            unreadOnly,
        });

        const rows = data.rows.map((r) => ({
            id: r.id,
            title: r.title,
            message: r.message,
            type: r.type,
            entityType: r.entityType ?? null,
            entityId: r.entityId ?? null,
            isRead: Boolean(r.isRead),
            readAt:
                r.readAt instanceof Date
                    ? r.readAt.toISOString()
                    : (r.readAt ?? null),
            createdAt:
                r.createdAt instanceof Date
                    ? r.createdAt.toISOString()
                    : String(r.createdAt ?? ''),
        }));

        return apiJson({
            rows,
            page: data.page,
            perPage: data.perPage,
            total: data.total,
            unread: data.unread,
        });
    } catch (err) {
        console.error('[mobile/notifikasi] load failed:', err);
        return apiError('Gagal memuat notifikasi.', 500, 'NOTIF_LOAD_FAILED');
    }
}

export async function DELETE(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!canAccessNotifications(actor)) {
        return apiError(
            'Anda tidak memiliki izin menghapus notifikasi.',
            403,
            'FORBIDDEN',
        );
    }

    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!isValidUuid(id)) {
        return apiError('Notifikasi tidak ditemukan.', 404, 'NOT_FOUND');
    }

    try {
        const res = await deleteNotification(actor, id);
        if (!res.ok) {
            return apiError(
                res.message ?? 'Notifikasi tidak ditemukan.',
                404,
                res.error,
            );
        }
        return apiJson({ ok: true });
    } catch (err) {
        console.error('[mobile/notifikasi] delete failed:', err);
        return apiError(
            'Gagal menghapus notifikasi.',
            500,
            'NOTIF_DELETE_FAILED',
        );
    }
}
