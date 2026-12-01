import { eq, and, asc } from 'drizzle-orm';
import { requireActor } from '@/lib/session';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { parsePeriodParams } from '@/lib/domain/report-period';
import {
    getAvailableReportYears,
    getDailyCaseReports,
    getEndemicityStratification,
    getEpiWeekReportData,
    getPeComplianceReport,
    getSurveillanceReportData,
    getWilayahHierarchy,
    type AgeBracketKey,
    type WilayahScope,
} from '@/lib/domain/surveillance-report';
import { PageBody, PageHeader } from '@/components/shell/page';
import {
    SurveillanceReportView,
    type RekapTab,
} from '@/components/reports/surveillance-report-view';

export const instant = false;

const VALID_AGE_BRACKETS = new Set<AgeBracketKey>([
    'under1',
    'age1_4',
    'age5_14',
    'age15_44',
    'over44',
]);

function parseTab(raw: string | undefined, isDinkesOrAdmin: boolean): RekapTab {
    if (raw === 'epiweek' || raw === 'daily') return raw;
    if (isDinkesOrAdmin && (raw === 'endemicity' || raw === 'pe_compliance')) {
        return raw;
    }
    return 'age';
}

export default async function RekapLaporanPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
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
        // Legacy params retained for backward compatibility
        m?: string;
        month?: string;
        year?: string;
        puskesmasId?: string;
    }>;
}) {
    const actor = await requireActor();
    const sp = await searchParams;

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const activeTab = parseTab(sp.tab, isDinkesOrAdmin);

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

    const db = getDb();

    const [
        puskesmasList,
        availableYears,
        wilayahHierarchy,
        reportData,
        epiWeekData,
        dailyData,
        endemicityData,
        peComplianceData,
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
            period: resolvedPeriod.spec,
            scope,
        }),
        getEpiWeekReportData(actor, {
            year: resolvedPeriod.referenceYear,
            scope,
        }),
        getDailyCaseReports(actor, {
            year: resolvedPeriod.referenceYear,
            month: dailyMonth,
            scope,
            gender,
            ageBracket,
        }),
        isDinkesOrAdmin
            ? getEndemicityStratification(
                  actor,
                  resolvedPeriod.referenceYear,
                  scope,
              )
            : Promise.resolve({
                  title: '',
                  subtitle: '',
                  currentYear: resolvedPeriod.referenceYear,
                  years: [
                      resolvedPeriod.referenceYear - 2,
                      resolvedPeriod.referenceYear - 1,
                      resolvedPeriod.referenceYear,
                  ] as [number, number, number],
                  rows: [],
                  summary: {
                      endemis: 0,
                      sporadis: 0,
                      potensial: 0,
                      bebas: 0,
                      totalKelurahan: 0,
                  },
              }),
        isDinkesOrAdmin
            ? getPeComplianceReport(actor, {
                  period: resolvedPeriod.spec,
                  scope,
              })
            : Promise.resolve({
                  title: '',
                  subtitle: '',
                  periodLabel: '',
                  periodFileSlug: resolvedPeriod.fileSlug,
                  year: resolvedPeriod.referenceYear,
                  month: resolvedPeriod.referenceMonth,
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
              }),
    ]);

    const headerTitle = isRs
        ? `Rekapitulasi Laporan Surveilans — ${wilayahHierarchy.actorInstitutionName ?? 'Rumah Sakit'}`
        : actor.role === 'PUSKESMAS'
          ? `Rekapitulasi Laporan Surveilans — ${wilayahHierarchy.actorInstitutionName ?? 'Puskesmas'}`
          : 'Rekapitulasi Laporan Surveilans';

    const headerContext = isRs
        ? `${reportData.periodShortLabel} · Rekap kasus harian RS & 5 tabel format Dinas Kesehatan`
        : `${reportData.locationName} · ${reportData.periodShortLabel} · Golongan Umur, SKDR Mingguan, Laporan Harian, Endemisitas & Kepatuhan PE`;

    return (
        <PageBody>
            <PageHeader title={headerTitle} context={headerContext} />
            <div className="p-4 md:p-[var(--pad)]">
                <SurveillanceReportView
                    activeTab={activeTab}
                    initialData={reportData}
                    epiWeekData={epiWeekData}
                    dailyData={dailyData}
                    endemicityData={endemicityData}
                    peComplianceData={peComplianceData}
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
