import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { listLeptoAttachments } from '@/lib/domain/attachments';
import {
    deleteLeptoReport,
    getLeptoReportDetail,
    updateLeptoReport,
} from '@/lib/domain/lepto';
import { updateLeptoReportSchema } from '@/lib/domain/lepto-contracts';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'lepto:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat detail Leptospirosis.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const detail = await getLeptoReportDetail(actor, id, {
        includeHistory: true,
    });
    if (!detail) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const attachments = await listLeptoAttachments(actor, id).catch(() => []);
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
        !hasPermission(actor.permissions, 'lepto:update')
    ) {
        return apiError(
            'Anda tidak memiliki izin mengubah kasus Leptospirosis.',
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

    const parsed = updateLeptoReportSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data tidak valid.',
            400,
            'VALIDATION_ERROR',
        );
    }

    const res = await updateLeptoReport(actor, id, parsed.data);
    if (!res.ok) return apiError(res.error, 400, 'UPDATE_LEPTO_FAILED');
    return apiJson(res);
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
        !hasPermission(actor.permissions, 'lepto:delete')
    ) {
        return apiError(
            'Anda tidak memiliki izin menghapus kasus Leptospirosis.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteLeptoReport(actor, id);
    if (!res.ok) return apiError(res.error, 400, 'DELETE_LEPTO_FAILED');
    return apiJson({ ok: true });
}
