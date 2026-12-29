import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { abjSurveyInputSchema } from '@/lib/domain/abj-contracts';
import {
    deleteAbjSurvey,
    getAbjSurveyDetail,
    updateAbjSurvey,
} from '@/lib/domain/abj';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'abj:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat detail ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Survei ABJ tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const detail = await getAbjSurveyDetail(actor, id);
    if (!detail) {
        return apiError('Survei ABJ tidak ditemukan.', 404, 'NOT_FOUND');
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
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'abj:update')) {
        return apiError(
            'Anda tidak memiliki izin mengubah survei ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Survei ABJ tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = abjSurveyInputSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data survei ABJ tidak valid.',
            400,
            'VALIDATION_ERROR',
            { issues: parsed.error.issues },
        );
    }

    const res = await updateAbjSurvey(actor, id, body);
    if (!res.ok) {
        return apiError(res.error, 400, 'UPDATE_ABJ_FAILED');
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
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'abj:delete')) {
        return apiError(
            'Anda tidak memiliki izin menghapus survei ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Survei ABJ tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteAbjSurvey(actor, id);
    if (!res.ok) {
        return apiError(res.error, 400, 'DELETE_ABJ_FAILED');
    }

    return apiJson({ ok: true });
}
