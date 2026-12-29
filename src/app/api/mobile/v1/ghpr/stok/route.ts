import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    createGhprSerumStock,
    listGhprSerumStocks,
    listVarStockSummaryByInstitution,
} from '@/lib/domain/ghpr-serum';
import type { GhprSerumProductType } from '@/lib/domain/ghpr-serum-contracts';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'stok:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat stok SAR/VAR/SABU.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const q = sp.get('q')?.trim() || undefined;
    const pt = sp.get('productType')?.trim() || undefined;
    const productType =
        pt && ['SAR', 'VAR', 'SABU'].includes(pt)
            ? (pt as GhprSerumProductType)
            : undefined;

    try {
        const [data, summaryByInst] = await Promise.all([
            listGhprSerumStocks(actor, { q, productType }),
            listVarStockSummaryByInstitution().catch(() => []),
        ]);
        return apiJson({ ...data, summaryByInst });
    } catch (err) {
        return apiError(
            err instanceof Error ? err.message : 'Akses stok ditolak.',
            403,
            'FORBIDDEN',
        );
    }
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'stok:create')) {
        return apiError(
            'Anda tidak memiliki izin menambah stok serum.',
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

        const res = await createGhprSerumStock(actor, body);
        if (!res.ok) return apiError(res.error, 400, 'CREATE_STOK_FAILED');
        return apiJson(res, 201);
    });
}
