import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { decideVerification } from '@/lib/domain/actions';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

const verifySchema = z.object({
    decision: z.enum(['VERIFY', 'REJECT_BY_DINKES']),
    note: z.string().trim().max(1000).optional(),
});

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'pe:update')) {
        return apiError(
            'Anda tidak memiliki izin memverifikasi PE.',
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

        const parsed = verifySchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data verifikasi tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const res = await decideVerification(
            actor,
            id,
            parsed.data.decision,
            parsed.data.note,
        );
        if (!res.ok) {
            const status =
                res.error === 'FORBIDDEN'
                    ? 403
                    : res.error === 'NOT_FOUND'
                      ? 404
                      : 409;
            return apiError(res.message, status, res.error);
        }
        return apiJson({ ok: true });
    });
}
