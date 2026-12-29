import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { assetSchema } from '@/lib/domain/form-contracts';
import { deleteAsset, updateAsset } from '@/lib/domain/master';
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
        !hasPermission(actor.permissions, 'fogging_aset:update')
    ) {
        return apiError(
            'Anda tidak memiliki izin mengubah aset.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Aset tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = assetSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data aset tidak valid.',
            400,
            'VALIDATION_ERROR',
        );
    }

    const res = await updateAsset(actor, id, parsed.data);
    if (!res.ok) {
        const status =
            res.error === 'FORBIDDEN'
                ? 403
                : res.error === 'NOT_FOUND'
                  ? 404
                  : 409;
        return apiError(res.message, status, res.error);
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
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'fogging_aset:delete')
    ) {
        return apiError(
            'Anda tidak memiliki izin menghapus aset.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Aset tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteAsset(actor, id);
    if (!res.ok) {
        const status = res.error === 'FORBIDDEN' ? 403 : 404;
        return apiError(res.message, status, res.error);
    }

    return apiJson({ ok: true });
}
