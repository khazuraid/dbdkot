import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { createPe, createPeSchema } from '@/lib/domain/pe';
import { listPeTasks, listReportsPE } from '@/lib/domain/queries';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'pe:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat data PE.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const mode = sp.get('mode') === 'tasks' ? 'tasks' : 'list';
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '25') || 25));

    if (mode === 'tasks') {
        const tasks = await listPeTasks(actor, page, perPage);
        return apiJson(tasks);
    }

    const q = sp.get('q')?.trim() || undefined;
    const list = await listReportsPE(actor, page, perPage, q ? { q } : {});
    return apiJson(list);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'pe:create')) {
        return apiError(
            'Anda tidak memiliki izin mengirim formulir PE.',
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

        const parsed = createPeSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data PE tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const result = await createPe(actor, parsed.data);
        if (!result.ok) {
            return apiError(result.error, 400, 'CREATE_PE_FAILED');
        }

        return apiJson(result, 201);
    });
}
