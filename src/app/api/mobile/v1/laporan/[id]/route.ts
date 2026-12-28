import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { getReport } from '@/lib/domain/report-detail';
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
