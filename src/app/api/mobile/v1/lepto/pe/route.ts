import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { leptoPeSchema } from '@/lib/domain/lepto-contracts';
import {
    getLeptoPeSummary,
    listLeptoPendingVerifications,
    listLeptoPeRecords,
    listLeptoPeTasks,
    saveLeptoPe,
} from '@/lib/domain/lepto-pe';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'lepto:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat PE Leptospirosis.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const mode = sp.get('mode') ?? 'tasks';
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '25') || 25));

    const summary = await getLeptoPeSummary(actor).catch(() => null);
    if (mode === 'verifications') {
        const res = await listLeptoPendingVerifications(actor, page, perPage);
        return apiJson({ ...res, summary });
    }
    if (mode === 'list') {
        const q = sp.get('q')?.trim() || undefined;
        const res = await listLeptoPeRecords(actor, { q, page, perPage });
        return apiJson({ ...res, summary });
    }
    const res = await listLeptoPeTasks(actor, page, perPage);
    return apiJson({ ...res, summary });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        (!hasPermission(actor.permissions, 'lepto:create') &&
            !hasPermission(actor.permissions, 'lepto:update'))
    ) {
        return apiError(
            'Anda tidak memiliki izin menyimpan PE Leptospirosis.',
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

        const parsed = leptoPeSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data PE Lepto tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const res = await saveLeptoPe(actor, parsed.data);
        if (!res.ok) return apiError(res.error, 400, 'SAVE_LEPTO_PE_FAILED');
        return apiJson(res, 201);
    });
}
