import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    createAccount,
    listManagedAccounts,
    type AccountListFilter,
} from '@/lib/domain/accounts';
import { createAccountSchema } from '@/lib/domain/form-contracts';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'admin:view')) {
        return apiError('Akses manajemen pengguna ditolak.', 403, 'FORBIDDEN');
    }

    const sp = new URL(request.url).searchParams;
    const filterRaw = (sp.get('filter') ?? 'ALL').toUpperCase();
    const filter: AccountListFilter = [
        'ALL',
        'ACTIVE',
        'INACTIVE',
        'PENDING',
        'REJECTED',
    ].includes(filterRaw)
        ? (filterRaw as AccountListFilter)
        : 'ALL';
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '30') || 30));

    const res = await listManagedAccounts({ filter, q, page, perPage });
    return apiJson(res);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:create')) {
        return apiError('Tidak memiliki izin membuat akun.', 403, 'FORBIDDEN');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const parsed = createAccountSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data akun tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await createAccount(actor, parsed.data);
        if (!res.ok) return apiError(`Gagal: ${res.error}`, 400, res.error);
        return apiJson(res, 201);
    });
}
