import { NextResponse } from 'next/server';
import type ExcelJS from 'exceljs';
import { canAccessDbd } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';
import { audit } from '@/lib/audit';
import { consumeRateLimit } from '@/lib/rate-limit';
import { parsePeriodParams } from '@/lib/domain/report-period';
import {
    getSurveillanceReportData,
    generateSurveillanceWorkbook,
    getEpiWeekReportData,
    generateEpiWeekWorkbook,
    getDailyCaseReports,
    generateDailyWorkbook,
    getEndemicityStratification,
    generateEndemicityWorkbook,
    getPeComplianceReport,
    generatePeComplianceWorkbook,
    getFaskesDiscoveryReport,
    generateFaskesDiscoveryWorkbook,
    parseDiagnosisFilter,
    type AgeBracketKey,
    type AgeGroupBy,
    type DailyTableId,
    type WilayahScope,
} from '@/lib/domain/surveillance-report';

const VALID_DAILY_TABLES = new Set<DailyTableId>([
    'sovsdg',
    'pevsso',
    'tindaklanjut',
    'kepulangan',
    'diagnosa',
    'faskes',
]);

const VALID_AGE_BRACKETS = new Set<AgeBracketKey>([
    'under1',
    'age1_4',
    'age5_14',
    'age15_44',
    'over44',
]);

function safeSlug(input: string): string {
    return input
        .replace(/[^a-zA-Z0-9-_]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60);
}

export async function GET(req: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        !canAccessDbd(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'dbd:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses ekspor rekap DBD tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(`export:rekap:${actor.userId}`, 60, 15);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan ekspor. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'age';
    const isCityRole = actor.role === 'ADMIN' || actor.role === 'DINKES';
    if ((type === 'endemicity' || type === 'pe_compliance') && !isCityRole) {
        return NextResponse.json(
            {
                error: 'Laporan ini hanya tersedia untuk Dinas Kesehatan dan Admin.',
            },
            { status: 403 },
        );
    }

    const resolvedPeriod = parsePeriodParams({
        p: searchParams.get('p'),
        y: searchParams.get('y'),
        v: searchParams.get('v'),
        d: searchParams.get('d'),
        m: searchParams.get('m'),
        month: searchParams.get('month'),
        year: searchParams.get('year'),
    });

    const scope: WilayahScope = {
        kecamatan: searchParams.get('kec') || undefined,
        kelurahanId: searchParams.get('kel') || undefined,
        rw: searchParams.get('rw') || undefined,
        rt: searchParams.get('rt') || undefined,
        puskesmasId:
            searchParams.get('pk') ||
            searchParams.get('puskesmasId') ||
            undefined,
    };

    const rawDm = searchParams.get('dm');
    const parsedDm = rawDm ? parseInt(rawDm, 10) : NaN;
    const dailyMonth =
        Number.isInteger(parsedDm) && parsedDm >= 1 && parsedDm <= 12
            ? parsedDm
            : resolvedPeriod.referenceMonth;

    const rawGender = searchParams.get('jk');
    const gender: 'L' | 'P' | undefined =
        rawGender === 'L' || rawGender === 'P' ? rawGender : undefined;

    const rawAgeBracket = searchParams.get('umur');
    const ageBracket: AgeBracketKey | undefined =
        rawAgeBracket && VALID_AGE_BRACKETS.has(rawAgeBracket as AgeBracketKey)
            ? (rawAgeBracket as AgeBracketKey)
            : undefined;

    const rawTable = searchParams.get('t');
    const singleDailyTable: DailyTableId | undefined =
        rawTable && VALID_DAILY_TABLES.has(rawTable as DailyTableId)
            ? (rawTable as DailyTableId)
            : undefined;

    const diagnosis = parseDiagnosisFilter(
        searchParams.get('dx') ?? searchParams.get('caseType'),
    );
    const dxSlug = diagnosis ? `_${diagnosis}` : '';

    try {
        let workbook: ExcelJS.Workbook;
        let filename = '';

        if (type === 'epiweek') {
            const data = await getEpiWeekReportData(actor, {
                year: resolvedPeriod.referenceYear,
                scope,
                diagnosis,
            });
            workbook = await generateEpiWeekWorkbook(data);
            filename = `LAPORAN_SKDR_MINGGUAN_W1_W${data.weekCount}_${data.year}${dxSlug}.xlsx`;
        } else if (type === 'daily') {
            const data = await getDailyCaseReports(actor, {
                year: resolvedPeriod.referenceYear,
                month: dailyMonth,
                scope,
                diagnosis,
                gender,
                ageBracket,
            });
            workbook = await generateDailyWorkbook(data, singleDailyTable);
            const locSlug = safeSlug(data.locationName);
            const tableSlug = singleDailyTable
                ? `_${singleDailyTable.toUpperCase()}`
                : '_6TABEL';
            filename = `LAPORAN_HARIAN_DBD_${locSlug}${tableSlug}${dxSlug}_${data.year}_${String(data.month).padStart(2, '0')}.xlsx`;
        } else if (type === 'endemicity') {
            const data = await getEndemicityStratification(
                actor,
                resolvedPeriod.referenceYear,
                scope,
                diagnosis,
            );
            workbook = await generateEndemicityWorkbook(data);
            filename = `STRATIFIKASI_ENDEMISITAS_KELURAHAN_3TAHUN${dxSlug}_${data.currentYear}.xlsx`;
        } else if (type === 'pe_compliance') {
            const data = await getPeComplianceReport(actor, {
                period: resolvedPeriod.spec,
                scope,
                diagnosis,
            });
            workbook = await generatePeComplianceWorkbook(data);
            filename = `KEPATUHAN_WAKTU_RESPON_PE${dxSlug}_${data.periodFileSlug}.xlsx`;
        } else if (type === 'faskes') {
            if (actor.role === 'RUMAH_SAKIT') {
                return NextResponse.json(
                    {
                        error: 'Laporan penemuan RS & Puskesmas tidak tersedia untuk akun Rumah Sakit.',
                    },
                    { status: 403 },
                );
            }
            const data = await getFaskesDiscoveryReport(actor, {
                period: resolvedPeriod.spec,
                scope,
                diagnosis,
            });
            workbook = await generateFaskesDiscoveryWorkbook(data);
            filename = `REKAP_PENEMUAN_KASUS_RS_PUSKESMAS_${safeSlug(data.locationName)}${dxSlug}_${data.periodFileSlug}.xlsx`;
        } else {
            const format =
                searchParams.get('format') === 'dinas' ||
                searchParams.get('fmt') === 'dinas'
                    ? 'dinas'
                    : 'standard';
            const rawGb = searchParams.get('gb');
            const groupBy: AgeGroupBy = isCityRole
                ? format === 'dinas'
                    ? 'kelurahan'
                    : rawGb === 'puskesmas'
                      ? 'puskesmas'
                      : rawGb === 'kelurahan'
                        ? 'kelurahan'
                        : 'wilayah'
                : 'wilayah';
            const reportData = await getSurveillanceReportData(actor, {
                period: resolvedPeriod.spec,
                scope,
                diagnosis,
                groupBy,
            });
            workbook = await generateSurveillanceWorkbook(reportData, {
                format,
            });
            const locSlug = safeSlug(reportData.locationName);
            const fmtSlug = format === 'dinas' ? '_FORMAT_DINAS' : '';
            filename = `LAPORAN_DBD_GOLONGAN_UMUR_${locSlug}${fmtSlug}${dxSlug}_${reportData.periodFileSlug}.xlsx`;
        }

        await audit({
            actor,
            action: 'READ',
            entityType: 'REPORT_RS',
            entityId: `EXPORT_EXCEL_${type.toUpperCase()}`,
            changes: {
                filters: {
                    from: null,
                    to: {
                        type,
                        period: resolvedPeriod.spec,
                        dailyMonth,
                        scope,
                        diagnosis,
                        gender,
                        ageBracket,
                        singleDailyTable,
                    },
                },
            },
        });

        const buffer = await workbook.xlsx.writeBuffer();

        return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
            status: 200,
            headers: {
                'Content-Type':
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${filename}"`,
                'Cache-Control': 'no-store, max-age=0',
            },
        });
    } catch (err) {
        console.error('Surveillance Excel Export Error:', err);
        return NextResponse.json(
            { error: 'Gagal membuat file Excel laporan surveilans' },
            { status: 500 },
        );
    }
}
