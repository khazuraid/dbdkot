import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    deleteAnnouncement,
    toggleAnnouncementActive,
    updateAnnouncement,
} from '@/lib/domain/announcements';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'pengumuman:update')
    ) {
        return apiError('Tidak memiliki izin mengubah pengumuman.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Pengumuman tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: Record<string, unknown>;
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    if (body.toggleOnly === true) {
        const res = await toggleAnnouncementActive(
            actor,
            id,
            Boolean(body.isActive),
        );
        return res.ok ? apiJson(res) : apiError(res.error, 400, 'UPDATE_FAILED');
    }

    const res = await updateAnnouncement(actor, id, body);
    return res.ok ? apiJson(res) : apiError(res.error, 400, 'UPDATE_FAILED');
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'pengumuman:delete')
    ) {
        return apiError('Tidak memiliki izin menghapus pengumuman.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Pengumuman tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteAnnouncement(actor, id);
    return res.ok ? apiJson({ ok: true }) : apiError(res.error, 400, 'DELETE_FAILED');
}
