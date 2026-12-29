import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { listGhprAttachments } from '@/lib/domain/attachments';
import { updateGhprReportSchema } from '@/lib/domain/ghpr-contracts';
import {
    deleteGhprReport,
    getGhprReportDetail,
    updateGhprReport,
} from '@/lib/domain/ghpr';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];
    if (
        !hasPermission(perms, 'ghpr:view') &&
        !hasPermission(perms, 'ghpr_hewan:view')
    ) {
        return apiError(
            'Anda tidak memiliki izin melihat detail GHPR.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan GHPR tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const detail = await getGhprReportDetail(actor, id);
    if (!detail) {
        return apiError('Laporan GHPR tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const attachments = await listGhprAttachments(actor, id).catch(() => []);
    return apiJson({ ...detail, attachments: attachments ?? [] });
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'ghpr:update')) {
        return apiError(
            'Anda tidak memiliki izin mengubah laporan GHPR.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan GHPR tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = updateGhprReportSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data GHPR tidak valid.',
            400,
            'VALIDATION_ERROR',
            { issues: parsed.error.issues },
        );
    }

    const res = await updateGhprReport(actor, id, parsed.data);
    if (!res.ok) {
        return apiError(res.error, 400, 'UPDATE_GHPR_FAILED');
    }

    return apiJson(res);
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'ghpr:delete')) {
        return apiError(
            'Anda tidak memiliki izin menghapus laporan GHPR.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan GHPR tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteGhprReport(actor, id);
    if (!res.ok) {
        return apiError(res.error, 400, 'DELETE_GHPR_FAILED');
    }

    return apiJson({ ok: true });
}
