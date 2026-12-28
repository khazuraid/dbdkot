import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { createAbjSurvey, listAbjSurveys } from '@/lib/domain/abj';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'abj:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat survei ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '25') || 25));

    const result = await listAbjSurveys(actor, { q, page, perPage });
    return apiJson(result);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'abj:create')) {
        return apiError(
            'Anda tidak memiliki izin membuat survei ABJ.',
            403,
            'FORBIDDEN',
        );
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const result = await createAbjSurvey(actor, body);
        if (!result.ok) {
            return apiError(result.error, 400, 'CREATE_ABJ_FAILED');
        }

        return apiJson(result, 201);
    });
}
