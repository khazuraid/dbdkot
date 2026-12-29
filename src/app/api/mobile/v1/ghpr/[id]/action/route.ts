import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    acceptGhprReport,
    completeGhprAnimalMonitoring,
    disposeCrossBorderGhpr,
    initiateGhprVarSchedule,
    reassignGhprReport,
    recordGhprVarDose,
    rejectGhprReport,
    stopRemainingVarHealthyHpr,
    submitDraftGhprReport,
    updateGhprObservation,
    updateGhprRabiesCenter,
    verifyGhprReport,
} from '@/lib/domain/ghpr';
import {
    completeGhprAnimalMonitoringSchema,
    disposeCrossBorderGhprSchema,
    initiateGhprVarScheduleSchema,
    reassignGhprSchema,
    recordGhprDoseSchema,
    rejectGhprSchema,
    stopVarHealthyHprSchema,
    updateGhprObservationSchema,
    updateGhprRabiesCenterSchema,
    verifyGhprSchema,
} from '@/lib/domain/ghpr-contracts';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan GHPR tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: Record<string, unknown>;
        try {
            body = (await request.json()) as Record<string, unknown>;
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const action = String(body.action ?? '');

        if (action === 'COMPLETE_ANIMAL_MONITORING') {
            if (
                actor.isReadOnly ||
                (!hasPermission(perms, 'ghpr_hewan:update') &&
                    !hasPermission(perms, 'ghpr:update'))
            ) {
                return apiError('Tidak memiliki izin update observasi HPR.', 403, 'FORBIDDEN');
            }
            const parsed = completeGhprAnimalMonitoringSchema.safeParse({
                ...body,
                reportId: id,
            });
            if (!parsed.success) {
                return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
            }
            const res = await completeGhprAnimalMonitoring(actor, parsed.data);
            if (!res.ok) return apiError(res.error, 400, 'ACTION_FAILED');
            return apiJson(res);
        }

        if (actor.isReadOnly || !hasPermission(perms, 'ghpr:update')) {
            return apiError('Anda tidak memiliki izin aksi GHPR.', 403, 'FORBIDDEN');
        }

        switch (action) {
            case 'SUBMIT_DRAFT': {
                const res = await submitDraftGhprReport(actor, id);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'ACCEPT': {
                const res = await acceptGhprReport(actor, id);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'REJECT': {
                const parsed = rejectGhprSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await rejectGhprReport(
                    actor,
                    id,
                    parsed.data.reason,
                    parsed.data.category,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'REASSIGN': {
                const parsed = reassignGhprSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await reassignGhprReport(
                    actor,
                    id,
                    parsed.data.puskesmasId,
                    parsed.data.rabiesCenterInstitutionId,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'DISPOSE_CROSS_BORDER': {
                const parsed = disposeCrossBorderGhprSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await disposeCrossBorderGhpr(
                    actor,
                    id,
                    parsed.data.notes,
                    parsed.data.targetCity,
                    parsed.data.revisedDomicile,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'UPDATE_RABIES_CENTER': {
                const parsed = updateGhprRabiesCenterSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await updateGhprRabiesCenter(
                    actor,
                    id,
                    parsed.data.rabiesCenterInstitutionId,
                    parsed.data.notes,
                );
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'INITIATE_VAR': {
                const parsed = initiateGhprVarScheduleSchema.safeParse({ ...body, reportId: id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await initiateGhprVarSchedule(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'RECORD_DOSE': {
                const parsed = recordGhprDoseSchema.safeParse({ ...body, reportId: id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await recordGhprVarDose(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'STOP_VAR_HEALTHY': {
                const parsed = stopVarHealthyHprSchema.safeParse({ ...body, reportId: id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await stopRemainingVarHealthyHpr(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'UPDATE_OBSERVATION': {
                const parsed = updateGhprObservationSchema.safeParse({ ...body, reportId: id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await updateGhprObservation(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            case 'VERIFY': {
                const parsed = verifyGhprSchema.safeParse({ ...body, id });
                if (!parsed.success) return apiError(parsed.error.issues[0]?.message ?? 'Data tidak valid.', 400, 'VALIDATION_ERROR');
                const res = await verifyGhprReport(actor, parsed.data);
                return res.ok ? apiJson(res) : apiError(res.error, 400, 'ACTION_FAILED');
            }
            default:
                return apiError(`Aksi GHPR tidak dikenal: ${action}`, 400, 'UNKNOWN_ACTION');
        }
    });
}
