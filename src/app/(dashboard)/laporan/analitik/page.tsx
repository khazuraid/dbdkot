import { actorHasPermission, requireProgram } from '@/lib/session';
import { caseCounts, dailySeries, reportCounts } from '@/lib/domain/reports';
import { CASE_TYPE_LABEL } from '@/lib/domain/report-labels';
import { formatNumber } from '@/lib/format';
import { DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { DailySeriesChart } from '@/components/reports/daily-series-chart';
import { DistributionChart } from '@/components/reports/distribution-chart';
import { ChoroplethFilterBar } from '@/components/reports/choropleth-filter-bar';
import { FacilityMapPanel } from '@/components/reports/facility-map-panel';
import {
    caseGeoPoints,
    facilityPoints,
    getMapFilterOptions,
    kelurahanZones,
    uncoveredKelurahan,
    type MapFilterParams,
    type MapIndicator,
    type MapPeriodType,
} from '@/lib/domain/map-data';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

const VALID_INDICATORS = new Set<MapIndicator>([
    'all',
    'active',
    'clustered',
    'fogging',
]);

const VALID_PERIODS = new Set<MapPeriodType>([
    'all',
    'bulanan',
    'triwulan',
    'semester',
    'tahunan',
]);

function parseMapFilters(sp: {
    caseType?: string;
    ind?: string;
    kec?: string;
    kel?: string;
    p?: string;
    y?: string;
    v?: string;
}): MapFilterParams {
    const parsedYear = sp.y ? parseInt(sp.y, 10) : NaN;
    const parsedVal = sp.v ? parseInt(sp.v, 10) : NaN;

    const indicator =
        sp.ind && VALID_INDICATORS.has(sp.ind as MapIndicator)
            ? (sp.ind as MapIndicator)
            : 'all';
    const periodType =
        sp.p && VALID_PERIODS.has(sp.p as MapPeriodType)
            ? (sp.p as MapPeriodType)
            : 'all';

    return {
        caseType: sp.caseType?.trim() || undefined,
        indicator,
        kecamatan: sp.kec?.trim() || undefined,
        kelurahan: sp.kel?.trim() || undefined,
        periodType,
        year:
            Number.isInteger(parsedYear) &&
            parsedYear >= 2000 &&
            parsedYear <= 2100
                ? parsedYear
                : undefined,
        periodValue:
            Number.isInteger(parsedVal) && parsedVal >= 1 && parsedVal <= 12
                ? parsedVal
                : undefined,
    };
}

/** Aggregates only: no PII reaches this page, by construction. */
export default async function AnalitikPage({
    searchParams,
}: {
    searchParams: Promise<{
        caseType?: string;
        ind?: string;
        kec?: string;
        kel?: string;
        p?: string;
        y?: string;
        v?: string;
    }>;
}) {
    const actor = await requireProgram('DBD');
    const sp = await searchParams;
    const mapFilters = parseMapFilters(sp);

    const [
        counts,
        series,
        byCase,
        points,
        zones,
        gapData,
        geoCases,
        filterOptions,
    ] = await Promise.all([
        reportCounts(actor),
        dailySeries(actor),
        caseCounts(actor),
        facilityPoints(actor),
        kelurahanZones(actor, mapFilters),
        uncoveredKelurahan(actor),
        caseGeoPoints(actor, mapFilters),
        getMapFilterOptions(actor),
    ]);

    const gaps = gapData.rows;
    const totalCased = byCase.reduce((sum, item) => sum + item.n, 0);
    const distributionItems = byCase.map(({ caseType, n }) => ({
        key: caseType,
        label:
            CASE_TYPE_LABEL[caseType as keyof typeof CASE_TYPE_LABEL] ??
            caseType,
        count: n,
    }));

    const unmappedBoundaryCount = Math.max(
        0,
        filterOptions.totalKelurahanCount - filterOptions.mappedKelurahanCount,
    );
    const canManageBoundaries =
        (actor.role === 'ADMIN' || actor.role === 'DINKES') &&
        actorHasPermission(actor, 'master:update');

    return (
        <PageBody>
            <PageHeader
                title="Peta Sebaran & Analitik"
                context={`${formatNumber(totalCased)} laporan dalam ${series.length} hari terakhir · Peta choropleth kepadatan kasus per wilayah kelurahan.`}
            />

            <PageContent>
                <StatRow>
                    <Stat label="Total" value={counts.total} />
                    <Stat
                        label="Menunggu tindakan"
                        value={counts.needAction}
                        signal={counts.needAction > 0 ? 'warn' : undefined}
                    />
                    <Stat
                        label="Terverifikasi bulan ini"
                        value={counts.verifiedThisMonth}
                        signal={
                            counts.verifiedThisMonth > 0 ? 'good' : undefined
                        }
                    />
                    <Stat
                        label="Lewat SLA"
                        value={counts.slaOverdue}
                        signal={counts.slaOverdue > 0 ? 'bad' : undefined}
                    />
                </StatRow>

                {/* Primary Choropleth Map Section (NAR Kesling Layout) */}
                <section aria-label="Peta Choropleth Sebaran Kasus" className="space-y-3">
                    <ChoroplethFilterBar
                        filters={mapFilters}
                        options={filterOptions}
                    />

                    {points.length === 0 &&
                    zones.length === 0 &&
                    geoCases.length === 0 ? (
                        <Panel padded title="Peta Sebaran Wilayah">
                            <p className="py-8 text-center text-[13px] text-muted-foreground">
                                Belum ada poligon kelurahan atau koordinat kasus
                                yang cocok dengan filter aktif. Atur poligon
                                batas kelurahan di Admin / Kelurahan.
                            </p>
                        </Panel>
                    ) : (
                        <FacilityMapPanel
                            layout="nar"
                            points={points}
                            zones={zones}
                            cases={geoCases}
                            height={480}
                            unmappedBoundaryCount={unmappedBoundaryCount}
                            canManageBoundaries={canManageBoundaries}
                        />
                    )}
                </section>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
                    <Panel
                        padded
                        title="Kasus per hari"
                        subtitle="Volume laporan masuk 14 hari terakhir"
                    >
                        <DailySeriesChart data={series} />
                    </Panel>

                    <Panel
                        padded
                        title="Jenis kasus"
                        subtitle="Distribusi berdasarkan klasifikasi diagnosis"
                    >
                        <DistributionChart
                            items={distributionItems}
                            emptyText="Belum ada laporan pada periode ini."
                        />
                    </Panel>
                </div>

                {gaps.length > 0 && (
                    <Panel
                        title="Kelurahan belum terpetakan"
                        subtitle="Laporan tertahan karena kelurahan belum masuk cakupan puskesmas mana pun"
                        aside={
                            <span
                                data-numeric
                                className="text-[12px] font-medium text-[var(--pill-warning-ink)] tabular-nums"
                            >
                                {formatNumber(gapData.total)} kelurahan
                            </span>
                        }
                    >
                        <DataTable
                            rows={gaps.map((g) => ({
                                ...g,
                                id: `${g.kecamatan ?? ''}-${g.kelurahan}`,
                            }))}
                            borderless
                            minWidth={480}
                            empty="Semua kelurahan sudah terpetakan."
                            columns={[
                                {
                                    key: 'kelurahan',
                                    header: 'Kelurahan',
                                    className: 'font-medium',
                                    sortBy: (g) => g.kelurahan,
                                    cell: (g) => g.kelurahan,
                                },
                                {
                                    key: 'kecamatan',
                                    header: 'Kecamatan',
                                    className: 'text-muted-foreground',
                                    sortBy: (g) => g.kecamatan ?? '',
                                    cell: (g) => g.kecamatan ?? '-',
                                },
                                {
                                    key: 'n',
                                    header: 'Laporan tertahan',
                                    align: 'right',
                                    className: 'font-medium',
                                    sortBy: (g) => g.n,
                                    cell: (g) => formatNumber(g.n),
                                },
                            ]}
                        />
                        {gapData.total > gaps.length && (
                            <p className="border-t border-[var(--rule)] px-4 py-2.5 text-[12px] text-muted-foreground">
                                Menampilkan {formatNumber(gaps.length)} dari{' '}
                                {formatNumber(gapData.total)} kelurahan dengan
                                laporan terbanyak.
                            </p>
                        )}
                    </Panel>
                )}
            </PageContent>
        </PageBody>
    );
}
