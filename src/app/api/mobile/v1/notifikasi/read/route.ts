import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    markAllNotificationsRead,
    setNotificationRead,
} from '@/lib/domain/actions';
import { hasPermission } from '@/lib/permissions';

const readSchema = z.object({
    all: z.boolean().optional(),
    id: z.string().uuid().optional(),
    isRead: z.boolean().optional(),
});

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'notif:view')) {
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
}
