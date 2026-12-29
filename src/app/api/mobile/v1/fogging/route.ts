import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { executeFoggingCycle, listFoggingQueue } from '@/lib/domain/fogging';
import { foggingCycleSchema } from '@/lib/domain/form-contracts';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'fogging_aset:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat antrean fogging.',
            403,
            'FORBIDDEN',
        );
    }

    const rows = await listFoggingQueue(actor);
    return apiJson({ rows });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        (!hasPermission(actor.permissions, 'fogging_aset:create') &&
            !hasPermission(actor.permissions, 'fogging_aset:update'))
    ) {
        return apiError(
            'Anda tidak memiliki izin mencatat pelaksanaan fogging.',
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

        const parsed = foggingCycleSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data fogging tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await executeFoggingCycle(actor, parsed.data);
        if (!res.ok) {
            return apiError(res.error, 400, 'FOGGING_FAILED');
        }

        return apiJson(res, 201);
    });
}
