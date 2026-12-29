import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    deleteReport,
    getReport,
    updateReport,
} from '@/lib/domain/report-detail';
import { updateReportSchema } from '@/lib/domain/form-contracts';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/domain/report-labels';
import { isReportSlaOverdue } from '@/lib/domain/reports';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'dbd:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat detail laporan.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const report = await getReport(actor, id);
    if (!report) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const slaDeadline =
        report.status === 'ASSIGNED'
            ? new Date(
                  new Date(report.assignedAt ?? report.createdAt).getTime() +
                      24 * 3_600_000,
              ).toISOString()
            : report.status === 'ASSIGNED_ACCEPTED' ||
                report.status === 'PE_IN_PROGRESS'
              ? new Date(
                    new Date(report.acceptedAt ?? report.createdAt).getTime() +
                        72 * 3_600_000,
                ).toISOString()
              : null;

    return apiJson({
        ...report,
        slaDeadline,
        statusLabel: STATUS_LABEL[report.status] ?? report.status,
        statusTone: STATUS_TONE[report.status] ?? 'neutral',
        isOverdue: isReportSlaOverdue({
            status: report.status,
            assignedAt: report.assignedAt,
            acceptedAt: report.acceptedAt,
            createdAt: report.createdAt,
        }),
    });
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'dbd:update')) {
        return apiError(
            'Anda tidak memiliki izin mengubah laporan DBD.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = updateReportSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data laporan tidak valid.',
            400,
            'VALIDATION_ERROR',
            { issues: parsed.error.issues },
        );
    }

    const result = await updateReport(actor, id, parsed.data);
    if (!result.ok) {
        return apiError(result.error, 400, 'UPDATE_FAILED');
    }

    return apiJson({ ok: true, id });
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'dbd:delete')) {
        return apiError(
            'Anda tidak memiliki izin menghapus laporan DBD.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const result = await deleteReport(actor, id);
    if (!result.ok) {
        return apiError(result.error, 400, 'DELETE_FAILED');
    }

    return apiJson({ ok: true });
}
