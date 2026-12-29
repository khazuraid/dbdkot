import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { institutionSchema } from '@/lib/domain/form-contracts';
import {
    createInstitution,
    listInstitutionsPaged,
} from '@/lib/domain/master';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        !hasPermission(actor.permissions, 'master:view') &&
        !hasPermission(actor.permissions, 'admin:view')
    ) {
        return apiError('Akses master institusi ditolak.', 403, 'FORBIDDEN');
    }

    const sp = new URL(request.url).searchParams;
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '40') || 40));

    const res = await listInstitutionsPaged({ q, page, perPage });
    return apiJson(res);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        (!hasPermission(actor.permissions, 'master:create') &&
            !hasPermission(actor.permissions, 'admin:create'))
    ) {
        return apiError('Tidak memiliki izin menambah institusi.', 403, 'FORBIDDEN');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }
        const parsed = institutionSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data institusi tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }
        const res = await createInstitution(actor, parsed.data);
        if (!res.ok) return apiError(res.message, 400, res.error);
        return apiJson(res, 201);
    });
}
