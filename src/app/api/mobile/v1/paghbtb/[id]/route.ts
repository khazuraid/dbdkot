import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { listPaghbtbAttachments } from '@/lib/domain/attachments';
import { updatePaghbtbReportSchema } from '@/lib/domain/paghbtb-contracts';
import {
    deletePaghbtbReport,
    getPaghbtbReportDetail,
    updatePaghbtbReport,
} from '@/lib/domain/paghbtb';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'paghbtb:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat detail PAGHBTB.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const detail = await getPaghbtbReportDetail(actor, id);
    if (!detail) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const attachments = await listPaghbtbAttachments(actor, id).catch(() => []);
    return apiJson({ ...detail, attachments: attachments ?? [] });
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'paghbtb:update')
    ) {
        return apiError(
            'Anda tidak memiliki izin mengubah kasus PAGHBTB.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = updatePaghbtbReportSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data PAGHBTB tidak valid.',
            400,
            'VALIDATION_ERROR',
            { issues: parsed.error.issues },
        );
    }

    try {
        const res = await updatePaghbtbReport(actor, id, body);
        return apiJson({ ok: true, id: res.id });
    } catch (err) {
        return apiError(
            err instanceof Error ? err.message : 'Gagal mengubah kasus PAGHBTB.',
            400,
            'UPDATE_PAGHBTB_FAILED',
        );
    }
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
        !hasPermission(actor.permissions, 'paghbtb:delete')
    ) {
        return apiError(
            'Anda tidak memiliki izin menghapus kasus PAGHBTB.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    try {
        await deletePaghbtbReport(actor, id);
        return apiJson({ ok: true });
    } catch (err) {
        return apiError(
            err instanceof Error ? err.message : 'Gagal menghapus kasus PAGHBTB.',
            400,
            'DELETE_PAGHBTB_FAILED',
        );
    }
}
