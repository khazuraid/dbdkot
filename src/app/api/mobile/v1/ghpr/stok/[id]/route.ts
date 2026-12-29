import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    deleteGhprSerumStock,
    updateGhprSerumStock,
} from '@/lib/domain/ghpr-serum';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'stok:update')) {
        return apiError('Tidak memiliki izin mengubah stok.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Stok tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: Record<string, unknown>;
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const res = await updateGhprSerumStock(actor, { ...body, id });
    if (!res.ok) return apiError(res.error, 400, 'UPDATE_STOK_FAILED');
    return apiJson(res);
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'stok:delete')) {
        return apiError('Tidak memiliki izin menghapus stok.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Stok tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteGhprSerumStock(actor, id);
    if (!res.ok) return apiError(res.error, 400, 'DELETE_STOK_FAILED');
    return apiJson({ ok: true });
}
