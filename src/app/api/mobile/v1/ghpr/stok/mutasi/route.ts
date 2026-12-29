import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    adjustGhprSerumStock,
    transferGhprSerumStock,
} from '@/lib/domain/ghpr-serum';
import { hasPermission } from '@/lib/permissions';

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'stok:update')) {
        return apiError('Tidak memiliki izin mutasi stok.', 403, 'FORBIDDEN');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: Record<string, unknown>;
        try {
            body = (await request.json()) as Record<string, unknown>;
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const mode = String(body.mode ?? 'ADJUST');
        const res =
            mode === 'TRANSFER'
                ? await transferGhprSerumStock(actor, body)
                : await adjustGhprSerumStock(actor, body);

        if (!res.ok) return apiError(res.error, 400, 'MUTASI_FAILED');
        return apiJson(res);
    });
}
