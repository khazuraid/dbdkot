import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { assetSchema } from '@/lib/domain/form-contracts';
import { createAsset, listAssetsPaged } from '@/lib/domain/master';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'fogging_aset:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat aset vektor.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(
        50,
        Math.max(1, Number(sp.get('perPage') ?? '25') || 25),
    );

    const result = await listAssetsPaged(actor, { q, page, perPage });
    return apiJson(result);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'fogging_aset:create')
    ) {
        return apiError(
            'Anda tidak memiliki izin menambahkan aset.',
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

        const parsed = assetSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data aset tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await createAsset(actor, parsed.data);
        if (!res.ok) {
            const status =
                res.error === 'FORBIDDEN'
                    ? 403
                    : res.error === 'CONFLICT'
                      ? 409
                      : 400;
            return apiError(res.message, status, res.error);
        }

        return apiJson(res, 201);
    });
}
