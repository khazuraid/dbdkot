import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    getAvailableGhprYears,
    getGhprSurveillanceRekap,
} from '@/lib/domain/ghpr-rekap';
import { listAvailableLeptoYears, listLeptoRegisterRows } from '@/lib/domain/lepto';
import { buildLeptoSurveillanceRekap } from '@/lib/domain/lepto-rekap';
import {
    getAvailablePaghbtbYears,
    getPaghbtbSurveillanceRekap,
} from '@/lib/domain/paghbtb-rekap';
import { resolvePeriod } from '@/lib/domain/report-period';
import {
    getAvailableReportYears,
    getSurveillanceReportData,
} from '@/lib/domain/surveillance-report';
import { hasPermission } from '@/lib/permissions';

export async function GET(
    request: Request,
    context: { params: Promise<{ program: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];
    const { program } = await context.params;
    const sp = new URL(request.url).searchParams;
    const year = Number(sp.get('year') ?? '') || new Date().getFullYear();
    const monthParam = Number(sp.get('month') ?? '');
    const month =
        Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12
            ? monthParam
            : undefined;
    const periodSpec = {
        type: month ? ('bulanan' as const) : ('tahunan' as const),
        year,
        value: month,
    };
    const period = resolvePeriod(periodSpec);

    if (!hasPermission(perms, 'rekap:view')) {
        return apiError('Tidak memiliki izin melihat rekap.', 403, 'FORBIDDEN');
    }

    if (program === 'dbd') {
        if (!hasPermission(perms, 'dbd:view')) {
            return apiError('Akses rekap DBD ditolak.', 403, 'FORBIDDEN');
        }
        const [availableYears, data] = await Promise.all([
            getAvailableReportYears(actor).catch(() => [year]),
            getSurveillanceReportData(actor, { period: periodSpec, year, month }),
        ]);
        const d = data as unknown as Record<string, unknown>;
        return apiJson({
            program: 'dbd',
            title: 'Rekap Surveilans DBD',
            availableYears,
            year,
            month: month ?? null,
            data: d,
            exportExcelPath: `/api/export/laporan/rekap/excel?year=${year}${month ? `&month=${month}` : ''}`,
        });
    }

    if (program === 'ghpr') {
        if (!hasPermission(perms, 'ghpr:view')) {
            return apiError('Akses rekap GHPR ditolak.', 403, 'FORBIDDEN');
        }
        const [availableYears, data] = await Promise.all([
            getAvailableGhprYears(actor).catch(() => [year]),
            getGhprSurveillanceRekap(actor, { period }),
        ]);
        return apiJson({
            program: 'ghpr',
            title: 'Rekap Surveilans GHPR (Rabies)',
            availableYears,
            year,
            month: month ?? null,
            data,
            exportExcelPath: `/api/export/ghpr/excel?year=${year}${month ? `&month=${month}` : ''}`,
        });
    }

    if (program === 'lepto') {
        if (!hasPermission(perms, 'lepto:view')) {
            return apiError('Akses rekap Leptospirosis ditolak.', 403, 'FORBIDDEN');
        }
        const [availableYears, rows] = await Promise.all([
            listAvailableLeptoYears(actor).catch(() => [year]),
            listLeptoRegisterRows(actor, { year }),
        ]);
        const data = buildLeptoSurveillanceRekap(rows, { period });
        return apiJson({
            program: 'lepto',
            title: 'Rekap Surveilans Leptospirosis',
            availableYears,
            year,
            month: month ?? null,
            data,
            exportExcelPath: `/api/export/lepto/excel?year=${year}${month ? `&month=${month}` : ''}`,
        });
    }

    if (program === 'paghbtb') {
        if (!hasPermission(perms, 'paghbtb:view')) {
            return apiError('Akses rekap PAGHBTB ditolak.', 403, 'FORBIDDEN');
        }
        const [availableYears, data] = await Promise.all([
            getAvailablePaghbtbYears(actor).catch(() => [year]),
            getPaghbtbSurveillanceRekap(actor, { period }),
        ]);
        return apiJson({
            program: 'paghbtb',
            title: 'Rekap Surveilans PAGHBTB',
            availableYears,
            year,
            month: month ?? null,
            data,
            exportExcelPath: `/api/export/paghbtb/excel?year=${year}${month ? `&month=${month}` : ''}`,
        });
    }

    return apiError('Program rekap tidak dikenal.', 404, 'NOT_FOUND');
}
