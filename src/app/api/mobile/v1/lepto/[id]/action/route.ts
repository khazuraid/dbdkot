import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    acceptLeptoReport,
    disposeCrossBorderLepto,
    reassignLeptoReport,
    rejectLeptoReport,
    submitDraftLeptoReport,
    verifyLeptoReport,
} from '@/lib/domain/lepto';
import {
    disposeCrossBorderLeptoSchema,
    reassignLeptoSchema,
    rejectLeptoSchema,
    verifyLeptoSchema,
} from '@/lib/domain/lepto-contracts';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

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
            'Anda tidak memiliki izin aksi Leptospirosis.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Kasus tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: Record<string, unknown>;
        try {
            body = (await request.json()) as Record<string, unknown>;
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const action = String(body.action ?? '');
        switch (action) {
            case 'SUBMIT_DRAFT': {
                const res = await submitDraftLeptoReport(actor, id);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'ACCEPT': {
                const res = await acceptLeptoReport(actor, id);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'REJECT': {
                const parsed = rejectLeptoSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await rejectLeptoReport(
                    actor,
                    id,
                    parsed.data.reason,
                    parsed.data.category,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'REASSIGN': {
                const parsed = reassignLeptoSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await reassignLeptoReport(
                    actor,
                    id,
                    parsed.data.puskesmasId,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'DISPOSE_CROSS_BORDER': {
                const parsed = disposeCrossBorderLeptoSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await disposeCrossBorderLepto(
                    actor,
                    id,
                    parsed.data.notes,
                    parsed.data.targetCity,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'VERIFY': {
                const parsed = verifyLeptoSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await verifyLeptoReport(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            default:
                return apiError(`Aksi Lepto tidak dikenal: ${action}`, 400, 'UNKNOWN_ACTION');
        }
    });
}
