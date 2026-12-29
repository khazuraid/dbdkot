import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { verifyAbjSurvey } from '@/lib/domain/abj';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'abj:update')) {
        return apiError(
            'Anda tidak memiliki izin memverifikasi survei ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Survei ABJ tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }
        const res = await verifyAbjSurvey(actor, id, body);
        if (!res.ok) {
            return apiError(res.error, 400, 'VERIFY_ABJ_FAILED');
        }
        return apiJson(res);
    });
}
