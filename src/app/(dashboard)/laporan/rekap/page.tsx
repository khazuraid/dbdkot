import { and, asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import type { AgeViewMode } from '@/components/reports/rekap/age-table';
import {
    type RekapTab,
    SurveillanceReportView,
} from '@/components/reports/surveillance-report-view';
import { PageBody, PageHeader } from '@/components/shell/page';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions } from '@/db/schema';
import {
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    parsePeriodParams,
} from '@/lib/domain/report-period';
import {
    type AgeBracketKey,
    type AgeGroupBy,
    type DailyCaseReportsResult,
    type DiagnosisKey,
    type EndemicityResult,
    type EpiWeekReportResult,
    type FaskesDiscoveryResult,
    getAvailableReportYears,
    getDailyCaseReports,
    getEndemicityStratification,
    getEpiWeekReportData,
    getFaskesDiscoveryReport,
    getPeComplianceReport,
    getSurveillanceReportData,
    getWilayahHierarchy,
    type PeComplianceResult,
    parseDiagnosisFilter,
    type WilayahScope,
} from '@/lib/domain/surveillance-report';
import { createEmptyDiagnosisCounts } from '@/lib/domain/surveillance-types';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

const VALID_AGE_BRACKETS = new Set<AgeBracketKey>([
    'under1',
    'age1_4',
    'age5_14',
    'age15_44',
    'over44',
]);

function parseTab(
    raw: string | undefined,
    isDinkesOrAdmin: boolean,
    isRs: boolean,
): RekapTab {
    if (raw === 'epiweek' || raw === 'daily') return raw;
    if (!isRs && raw === 'faskes') return raw;
    if (isDinkesOrAdmin && (raw === 'endemicity' || raw === 'pe_compliance')) {
        return raw;
    }
    return 'age';
}

function emptyEpiWeekData(year: number): EpiWeekReportResult {
    const weekCount = getIsoWeeksInYear(year);
    return {
        title: `LAPORAN MINGGUAN EPIDEMIOLOGI SKDR (W1 - W${weekCount})`,
        subtitle: `TAHUN ${year}`,
        year,
        weekCount,
        level: 'kecamatan',
        faskesPenemu: [],
        rows: [],
        totalWeeks: new Array<number>(weekCount).fill(0),
        grandTotal: 0,
    };
}

function emptyDailyData(
    year: number,
    month: number,
    gender?: 'L' | 'P',
    ageBracket?: AgeBracketKey,
): DailyCaseReportsResult {
    return {
        year,
        month,
        monthLabel: MONTH_NAMES_ID[month] || `Bulan ${month}`,
        mmYyLabel: `${String(month).padStart(2, '0')}/${String(year).slice(-2)}`,
        daysInMonth: 31,
        weekendDays: [],
        locationName: '',
        signatureDateLabel: '',
        genderFilter: gender,
        ageBracketFilter: ageBracket,
        tables: [],
    };
}

function emptyEndemicityData(year: number): EndemicityResult {
    return {
        title: '',
        subtitle: '',
        currentYear: year,
        years: [year - 2, year - 1, year],
        rows: [],
        summary: {
            endemis: 0,
            sporadis: 0,
            potensial: 0,
            bebas: 0,
            totalKelurahan: 0,
        },
    };
}

function emptyPeComplianceData(
    year: number,
    month: number,
    fileSlug: string,
): PeComplianceResult {
    return {
        title: '',
        subtitle: '',
        periodLabel: '',
        periodFileSlug: fileSlug,
        year,
        month,
        rows: [],
        totals: {
            totalCases: 0,
            investigatedCount: 0,
            under24h: 0,
            hours24to72: 0,
            over72h: 0,
            notInvestigated: 0,
            avgComplianceRate: null,
        },
    };
}

function emptyFaskesDiscoveryData(fileSlug: string): FaskesDiscoveryResult {
    const emptyGroup = (
        category: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA',
        label: string,
    ) => ({
        category,
        label,
        facilityCount: 0,
        activeFacilityCount: 0,
        totalCases: 0,
        aliveCount: 0,
        deceasedCount: 0,
        maleCount: 0,
        femaleCount: 0,
        diagnosisCounts: createEmptyDiagnosisCounts(),
        diPe: 0,
        belumPe: 0,
        difogging: 0,
        sharePct: 0,
    });
    return {
        title: '',
        subtitle: '',
        locationName: '',
        periodLabel: '',
        periodShortLabel: '',
        periodFileSlug: fileSlug,
        rows: [],
        groups: {
            rumahSakit: emptyGroup('RUMAH_SAKIT', 'Rumah Sakit'),
            puskesmas: emptyGroup('PUSKESMAS', 'Puskesmas'),
            lainnya: emptyGroup('LAINNYA', 'Faskes Luar / Mandiri'),
        },
        totals: {
            totalCases: 0,
            aliveCount: 0,
            deceasedCount: 0,
            maleCount: 0,
            femaleCount: 0,
            diagnosisCounts: createEmptyDiagnosisCounts(),
            diPe: 0,
            belumPe: 0,
            difogging: 0,
        },
    };
}

export default async function RekapLaporanPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        gb?: string;
        fmt?: string;
        p?: string;
        y?: string;
        v?: string;
        d?: string;
        dm?: string;
        kec?: string;
        kel?: string;
        rw?: string;
        rt?: string;
        pk?: string;
        jk?: string;
        umur?: string;
        dx?: string;
        caseType?: string;
        // Legacy params retained for backward compatibility
        m?: string;
        month?: string;
        year?: string;
        puskesmasId?: string;
    }>;
}) {
    const actor = await requireProgram('DBD');
    if (!actorHasPermission(actor, 'rekap:view')) {
        redirect('/laporan?error=unauthorized');
    }
    const sp = await searchParams;
    await ensureDatabaseSchema();

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const activeTab = parseTab(sp.tab, isDinkesOrAdmin, isRs);
    const initialAgeMode: AgeViewMode =
        sp.fmt === 'dinas'
            ? 'dinas'
            : sp.fmt === 'lengkap'
              ? 'lengkap'
              : 'ringkas';
    const groupBy: AgeGroupBy =
        isDinkesOrAdmin && activeTab === 'age'
            ? initialAgeMode === 'dinas'
                ? 'kelurahan'
                : sp.gb === 'puskesmas'
                  ? 'puskesmas'
                  : sp.gb === 'kelurahan'
                    ? 'kelurahan'
                    : 'wilayah'
            : 'wilayah';

    const resolvedPeriod = parsePeriodParams({
        p: sp.p,
        y: sp.y,
        v: sp.v,
        d: sp.d,
        m: sp.m,
        month: sp.month,
        year: sp.year,
    });

    const parsedDm = sp.dm ? parseInt(sp.dm, 10) : NaN;
    const dailyMonthOverride =
        Number.isInteger(parsedDm) && parsedDm >= 1 && parsedDm <= 12
            ? parsedDm
            : undefined;
    const dailyMonth = dailyMonthOverride ?? resolvedPeriod.referenceMonth;

    const scope: WilayahScope = isRs
        ? {}
        : {
              kecamatan: sp.kec?.trim() || undefined,
              kelurahanId: sp.kel?.trim() || undefined,
              rw: sp.rw?.trim() || undefined,
              rt: sp.rt?.trim() || undefined,
              puskesmasId: isDinkesOrAdmin
                  ? sp.pk?.trim() || sp.puskesmasId?.trim() || undefined
                  : undefined,
          };

    const gender: 'L' | 'P' | undefined =
        sp.jk === 'L' || sp.jk === 'P' ? sp.jk : undefined;
    const ageBracket: AgeBracketKey | undefined =
        sp.umur && VALID_AGE_BRACKETS.has(sp.umur as AgeBracketKey)
            ? (sp.umur as AgeBracketKey)
            : undefined;
    const diagnosis: DiagnosisKey | undefined = parseDiagnosisFilter(
        sp.dx ?? sp.caseType,
    );

    const summaryPeriodSpec =
        activeTab === 'epiweek' || activeTab === 'endemicity'
            ? ({
                  type: 'tahunan',
                  year: resolvedPeriod.referenceYear,
              } as const)
            : activeTab === 'daily'
              ? ({
                    type: 'bulanan',
                    year: resolvedPeriod.referenceYear,
                    value: dailyMonth,
                } as const)
              : resolvedPeriod.spec;

    const db = getDb();

    let puskesmasList: Array<{ id: string; name: string }>;
    let availableYears: number[];
    let wilayahHierarchy: Awaited<ReturnType<typeof getWilayahHierarchy>>;
    let reportData: Awaited<ReturnType<typeof getSurveillanceReportData>>;
    let epiWeekData: EpiWeekReportResult;
    let dailyData: DailyCaseReportsResult;
    let endemicityData: EndemicityResult;
    let peComplianceData: PeComplianceResult;
    let faskesDiscoveryData: FaskesDiscoveryResult;

    try {
        [
            puskesmasList,
            availableYears,
            wilayahHierarchy,
            reportData,
            epiWeekData,
            dailyData,
            endemicityData,
            peComplianceData,
            faskesDiscoveryData,
        ] = await Promise.all([
            isDinkesOrAdmin
                ? db
                      .select({ id: institutions.id, name: institutions.name })
                      .from(institutions)
                      .where(
                          and(
                              eq(institutions.type, 'PUSKESMAS'),
                              eq(institutions.isActive, true),
                          ),
                      )
                      .orderBy(asc(institutions.name))
                : Promise.resolve([]),
            getAvailableReportYears(actor),
            getWilayahHierarchy(actor),
            getSurveillanceReportData(actor, {
                period: summaryPeriodSpec,
                scope,
                diagnosis,
                groupBy: activeTab === 'age' ? groupBy : 'wilayah',
            }),
            activeTab === 'epiweek'
                ? getEpiWeekReportData(actor, {
                      year: resolvedPeriod.referenceYear,
                      scope,
                      diagnosis,
                  })
                : Promise.resolve(
                      emptyEpiWeekData(resolvedPeriod.referenceYear),
                  ),
            activeTab === 'daily'
                ? getDailyCaseReports(actor, {
                      year: resolvedPeriod.referenceYear,
                      month: dailyMonth,
                      scope,
                      diagnosis,
                      gender,
                      ageBracket,
                  })
                : Promise.resolve(
                      emptyDailyData(
                          resolvedPeriod.referenceYear,
                          dailyMonth,
                          gender,
                          ageBracket,
                      ),
                  ),
            isDinkesOrAdmin && activeTab === 'endemicity'
                ? getEndemicityStratification(
                      actor,
                      resolvedPeriod.referenceYear,
                      scope,
                      diagnosis,
                  )
                : Promise.resolve(
                      emptyEndemicityData(resolvedPeriod.referenceYear),
                  ),
            isDinkesOrAdmin && activeTab === 'pe_compliance'
                ? getPeComplianceReport(actor, {
                      period: resolvedPeriod.spec,
                      scope,
                      diagnosis,
                  })
                : Promise.resolve(
                      emptyPeComplianceData(
                          resolvedPeriod.referenceYear,
                          resolvedPeriod.referenceMonth,
                          resolvedPeriod.fileSlug,
                      ),
                  ),
            !isRs && activeTab === 'faskes'
                ? getFaskesDiscoveryReport(actor, {
                      period: resolvedPeriod.spec,
                      scope,
                      diagnosis,
                  })
                : Promise.resolve(
                      emptyFaskesDiscoveryData(resolvedPeriod.fileSlug),
                  ),
        ]);
    } catch (err) {
        const pgErr = err as {
            code?: string;
            detail?: string;
            cause?: unknown;
        };
        console.error(
            JSON.stringify({
                level: 'error',
                event: 'rekap_page_error',
                role: actor.role,
                tab: activeTab,
                period: resolvedPeriod.spec,
                scope,
                code: pgErr?.code,
                detail: pgErr?.detail,
                message: err instanceof Error ? err.message : String(err),
                cause:
                    pgErr?.cause instanceof Error
                        ? pgErr.cause.message
                        : undefined,
            }),
        );
        throw err;
    }

    const headerTitle = isRs
        ? `Rekap Surveilans — ${wilayahHierarchy.actorInstitutionName ?? 'Rumah Sakit'}`
        : actor.role === 'PUSKESMAS'
          ? `Rekap Surveilans — ${wilayahHierarchy.actorInstitutionName ?? 'Puskesmas'}`
          : 'Rekapitulasi Laporan Surveilans';

    const headerContext = isRs
        ? `${reportData.periodShortLabel} · Rekap kasus harian & format Dinas Kesehatan`
        : `${reportData.locationName} · ${reportData.periodShortLabel}`;

    return (
        <PageBody>
            <PageHeader title={headerTitle} context={headerContext} />
            <div className="min-w-0 p-4 md:p-[var(--pad)]">
                <SurveillanceReportView
                    activeTab={activeTab}
                    groupBy={groupBy}
                    initialAgeMode={initialAgeMode}
                    initialData={reportData}
                    epiWeekData={epiWeekData}
                    dailyData={dailyData}
                    endemicityData={endemicityData}
                    peComplianceData={peComplianceData}
                    faskesDiscoveryData={faskesDiscoveryData}
                    userRole={actor.role}
                    availableYears={availableYears}
                    kelurahanOptions={wilayahHierarchy.kelurahanList}
                    puskesmasOptions={puskesmasList}
                    dailyMonthOverride={dailyMonthOverride}
                />
            </div>
        </PageBody>
    );
}
