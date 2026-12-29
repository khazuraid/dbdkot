import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { verifyLeptoWeeklyMonitoring } from '@/lib/domain/lepto-weekly';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

const schema = z.object({
    decision: z.enum(['VERIFY', 'REJECT']),
    notes: z.string().trim().max(500).optional(),
});

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'lepto:update')
    ) {
        return apiError(
            'Anda tidak memiliki izin memverifikasi laporan mingguan.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const parsed = schema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Keputusan tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await verifyLeptoWeeklyMonitoring(actor, {
            id,
            decision: parsed.data.decision,
            notes: parsed.data.notes,
        });
        if (!res.ok) return apiError(res.error, 400, 'VERIFY_FAILED');
        return apiJson(res);
    });
}
