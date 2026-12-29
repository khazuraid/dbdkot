import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { institutionSchema } from '@/lib/domain/form-contracts';
import { deleteInstitution, updateInstitution } from '@/lib/domain/master';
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
        (!hasPermission(actor.permissions, 'master:update') &&
            !hasPermission(actor.permissions, 'admin:update'))
    ) {
        return apiError('Tidak memiliki izin mengubah institusi.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) return apiError('Institusi tidak ditemukan.', 404, 'NOT_FOUND');

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }
    const parsed = institutionSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data tidak valid.',
            400,
            'VALIDATION_ERROR',
        );
    }
    const res = await updateInstitution(actor, id, parsed.data);
    return res.ok ? apiJson(res) : apiError(res.message, 400, res.error);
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
        (!hasPermission(actor.permissions, 'master:delete') &&
            !hasPermission(actor.permissions, 'admin:delete'))
    ) {
        return apiError('Tidak memiliki izin menghapus institusi.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) return apiError('Institusi tidak ditemukan.', 404, 'NOT_FOUND');

    const res = await deleteInstitution(actor, id);
    return res.ok ? apiJson({ ok: true }) : apiError(res.message, 400, res.error);
}
