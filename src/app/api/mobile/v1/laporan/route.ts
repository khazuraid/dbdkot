import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    createReport,
    createReportSchema,
} from '@/lib/domain/report-create';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/domain/report-labels';
import {
    isReportSlaOverdue,
    isReportStageKey,
    listReports,
    type ReportStatus,
} from '@/lib/domain/reports';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'dbd:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat laporan DBD.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const stageRaw = sp.get('stage')?.trim();
    const statusRaw = sp.get('status')?.trim();
    const search = sp.get('q')?.trim() || undefined;
    const slaOverdueOnly = sp.get('overdue') === 'true';
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '25') || 25));

    const result = await listReports(actor, {
        stage: stageRaw && isReportStageKey(stageRaw) ? stageRaw : undefined,
        status: statusRaw ? (statusRaw as ReportStatus) : undefined,
        search,
        slaOverdueOnly,
        page,
        perPage,
    });

    return apiJson({
        rows: result.rows.map((r) => {
            const slaDeadline =
                r.status === 'ASSIGNED'
                    ? new Date(
                          new Date(r.assignedAt ?? r.createdAt).getTime() +
                              24 * 3_600_000,
                      ).toISOString()
                    : r.status === 'ASSIGNED_ACCEPTED' ||
                        r.status === 'PE_IN_PROGRESS'
                      ? new Date(
                            new Date(r.acceptedAt ?? r.createdAt).getTime() +
                                72 * 3_600_000,
                        ).toISOString()
                      : null;
            return {
                id: r.id,
                reportNumber: r.reportNumber,
                patientAge: r.age,
                patientGender: r.gender,
                caseType: r.caseType,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                kota: r.kota ?? null,
                status: r.status,
                statusLabel: STATUS_LABEL[r.status] ?? r.status,
                statusTone: STATUS_TONE[r.status] ?? 'neutral',
                slaDeadline,
                isOverdue: isReportSlaOverdue(r),
                clusterId: r.clusterId ?? null,
                latitude: r.latitude ?? null,
                longitude: r.longitude ?? null,
                assignedAt: r.assignedAt ? r.assignedAt.toISOString() : null,
                acceptedAt: r.acceptedAt ? r.acceptedAt.toISOString() : null,
                createdAt: r.createdAt ? r.createdAt.toISOString() : null,
                assignedPuskesmasName: r.assignedPuskesmasName ?? null,
            };
        }),
        total: result.total,
        page: result.page,
        perPage: result.perPage,
    });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'dbd:create')) {
        return apiError(
            'Anda tidak memiliki izin membuat laporan DBD.',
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

        const parsed = createReportSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data laporan tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const created = await createReport(actor, parsed.data);
        if (!created.ok) {
            return apiError(
                created.error,
                created.duplicateNik ? 409 : 400,
                created.duplicateNik ? 'DUPLICATE_NIK' : 'CREATE_FAILED',
            );
        }

        return apiJson(created, 201);
    });
}
