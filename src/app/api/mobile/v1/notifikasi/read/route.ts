import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    markAllNotificationsRead,
    setNotificationRead,
} from '@/lib/domain/actions';
import { hasPermission } from '@/lib/permissions';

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

const readSchema = z.object({
    all: z.boolean().optional(),
    id: z.string().uuid().optional(),
    isRead: z.boolean().optional(),
});

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!canAccessNotifications(actor)) {
        return apiError('Akses ditolak.', 403, 'FORBIDDEN');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = readSchema.safeParse(body);
    if (!parsed.success) {
        return apiError('Payload tidak valid.', 400, 'VALIDATION_ERROR');
    }

    try {
        if (parsed.data.all) {
            const res = await markAllNotificationsRead(actor);
            return apiJson(res);
        }

        if (!parsed.data.id) {
            return apiError(
                'Sertakan id notifikasi atau all: true.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await setNotificationRead(
            actor,
            parsed.data.id,
            parsed.data.isRead ?? true,
        );
        if (!res.ok) {
            return apiError(res.message ?? 'Gagal memperbarui.', 404, res.error);
        }
        return apiJson(res);
    } catch (err) {
        console.error('[mobile/notifikasi/read] update failed:', err);
        return apiError(
            'Gagal memperbarui status notifikasi.',
            500,
            'NOTIF_UPDATE_FAILED',
        );
    }
}
