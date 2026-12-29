import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { createPeSchema, deletePe, peDetail, updatePe } from '@/lib/domain/pe';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'pe:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat detail PE.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Data PE tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const detail = await peDetail(actor, id);
    if (!detail) {
        return apiError('Data PE tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return apiJson(detail);
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'pe:update')) {
        return apiError(
            'Anda tidak memiliki izin memperbarui data PE.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Data PE tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = createPeSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data PE tidak valid.',
            400,
            'VALIDATION_ERROR',
            { issues: parsed.error.issues },
        );
    }

    const updated = await updatePe(actor, id, parsed.data);
    if (!updated.ok) {
        return apiError(updated.error, 400, 'UPDATE_PE_FAILED');
    }

    return apiJson(updated);
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'pe:delete')) {
        return apiError(
            'Anda tidak memiliki izin menghapus data PE.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Data PE tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deletePe(actor, id);
    if (!res.ok) {
        return apiError(res.error, 400, 'DELETE_PE_FAILED');
    }

    return apiJson({ ok: true });
}
