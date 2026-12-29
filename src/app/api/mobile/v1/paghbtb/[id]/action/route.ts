import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    acceptPaghbtbReport,
    disposeCrossBorderPaghbtb,
    reassignPaghbtbReport,
    rejectPaghbtbReport,
    submitDraftPaghbtbReport,
    updatePaghbtbClinical,
    verifyPaghbtbReport,
} from '@/lib/domain/paghbtb';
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
        !hasPermission(actor.permissions, 'paghbtb:update')
    ) {
        return apiError(
            'Anda tidak memiliki izin aksi PAGHBTB.',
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
        try {
            switch (action) {
                case 'SUBMIT_DRAFT': {
                    const res = await submitDraftPaghbtbReport(actor, id);
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'ACCEPT': {
                    const res = await acceptPaghbtbReport(actor, id);
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'REJECT': {
                    const res = await rejectPaghbtbReport(actor, { ...body, id });
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'REASSIGN': {
                    const res = await reassignPaghbtbReport(actor, { ...body, id });
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'DISPOSE_CROSS_BORDER': {
                    const res = await disposeCrossBorderPaghbtb(actor, { ...body, id });
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'UPDATE_CLINICAL': {
                    const res = await updatePaghbtbClinical(actor, {
                        ...body,
                        reportId: id,
                    });
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                case 'VERIFY': {
                    const res = await verifyPaghbtbReport(actor, { ...body, id });
                    return apiJson({ ok: true, id: res.id, status: res.status });
                }
                default:
                    return apiError(`Aksi PAGHBTB tidak dikenal: ${action}`, 400, 'UNKNOWN_ACTION');
            }
        } catch (err) {
            return apiError(
                err instanceof Error ? err.message : 'Aksi PAGHBTB gagal.',
                400,
                'ACTION_FAILED',
            );
        }
    });
}
