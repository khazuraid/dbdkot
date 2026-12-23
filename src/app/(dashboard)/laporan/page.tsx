import Link from 'next/link';
import { ModuleAiWarningBanner } from '@/components/ai/module-ai-warnings';
import { ReportFilterBar } from '@/components/reports/report-filter-bar';
import { ReportTable } from '@/components/reports/report-table';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import { LiveData } from '@/components/shell/live-data';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { getAiRadarSnapshotForActor } from '@/lib/domain/ai-radar';
import { buildModuleAiWarnings } from '@/lib/ai/module-warnings';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    type ActiveReportFilters,
    buildLaporanQuery,
    isReportStageKey,
    listReportStageCounts,
    listReports,
    type ReportAgeGroup,
    type ReportPeriod,
    type ReportStageKey,
    type ReportStatus,
    STATUS_LABEL,
    STATUSES,
} from '@/lib/domain/reports';
import { formatNumber, formatTime } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

type SearchParams = {
    status?: string;
    stage?: string;
    search?: string;
    period?: string;
    caseType?: string;
    gender?: string;
    ageGroup?: string;
    sourceType?: string;
    clusterOnly?: string;
    slaOverdueOnly?: string;
    page?: string;
    error?: string;
};

export default async function LaporanPage({
    searchParams,
}: {
    searchParams: Promise<SearchParams>;
}) {
    const sp = await searchParams;
    const actor = await requireProgram('DBD');
    await ensureDatabaseSchema();

    const status = STATUSES.includes(sp.status as ReportStatus)
        ? (sp.status as ReportStatus)
        : undefined;
    const stage: ReportStageKey = isReportStageKey(sp.stage) ? sp.stage : 'all';
    const search = sp.search?.trim() || undefined;

    const rawPeriod = sp.period;
    const period = ['weekly', 'monthly', 'quarterly', 'yearly'].includes(
        rawPeriod ?? '',
    )
        ? (rawPeriod as ReportPeriod)
        : undefined;

    const caseType = sp.caseType?.trim() || undefined;

    const rawGender = sp.gender;
    const gender =
        rawGender === 'L' || rawGender === 'P' ? rawGender : undefined;

    const rawAgeGroup = sp.ageGroup;
    const ageGroup = ['under_5', '5_14', '15_44', '45_plus'].includes(
        rawAgeGroup ?? '',
    )
        ? (rawAgeGroup as ReportAgeGroup)
        : undefined;

    const rawSource = sp.sourceType;
    const sourceType =
        rawSource === 'RS' || rawSource === 'PUSKESMAS' ? rawSource : undefined;

    const clusterOnly = sp.clusterOnly === '1' || sp.clusterOnly === 'true';
    const slaOverdueOnly =
        sp.slaOverdueOnly === '1' || sp.slaOverdueOnly === 'true';

    const page = readPage(sp.page);

    const activeFilters: ActiveReportFilters = {
        status,
        stage,
        search,
        period,
        caseType,
        gender,
        ageGroup,
        sourceType,
        clusterOnly: clusterOnly || undefined,
        slaOverdueOnly: slaOverdueOnly || undefined,
    };

    const [{ rows, total, perPage }, stageCounts, aiSnapshot] =
        await Promise.all([
            listReports(actor, {
                status,
                stage,
                search,
                period,
                caseType,
                gender,
                ageGroup,
                sourceType,
                clusterOnly,
                slaOverdueOnly,
                page,
            }),
            listReportStageCounts(actor, {
                status,
                search,
                period,
                caseType,
                gender,
                ageGroup,
                sourceType,
                clusterOnly,
                slaOverdueOnly,
            }),
            getAiRadarSnapshotForActor(actor),
        ]);
    const renderedAt = formatTime(new Date());

    function buildHref(targetPage: number) {
        const qs = buildLaporanQuery(activeFilters);
        const params = new URLSearchParams(qs);
        if (targetPage > 1) params.set('page', String(targetPage));
        const finalQs = params.toString();
        return finalQs ? `/laporan?${finalQs}` : '/laporan';
    }

    const stageHrefMap: Record<ReportStageKey, string> = {
        all: buildStageHref('all'),
        action: buildStageHref('action'),
        kdrs: buildStageHref('kdrs'),
        pe: buildStageHref('pe'),
        fogging: buildStageHref('fogging'),
        closed: buildStageHref('closed'),
    };

    function buildStageHref(nextStage: ReportStageKey) {
        const qs = buildLaporanQuery({ ...activeFilters, stage: nextStage });
        return qs ? `/laporan?${qs}` : '/laporan';
    }

    const exportParams = new URLSearchParams();
    if (period) exportParams.set('period', period);
    if (caseType) exportParams.set('caseType', caseType);
    if (gender) exportParams.set('gender', gender);
    if (ageGroup) exportParams.set('ageGroup', ageGroup);
    if (sourceType) exportParams.set('sourceType', sourceType);
    if (status) exportParams.set('status', status);
    if (search) exportParams.set('search', search);
    const excelExportUrl = `/api/export/laporan/excel${exportParams.toString() ? `?${exportParams.toString()}` : ''}`;

    const actionLabel =
        actor.role === 'PUSKESMAS'
            ? 'Lapor Poli / IGD'
            : actor.role === 'RUMAH_SAKIT'
              ? 'Lapor KDRS Baru'
              : 'Lapor Kasus Baru';

    const canCreateDbd = actorHasPermission(actor, 'dbd:create');
    const canUpdateDbd = actorHasPermission(actor, 'dbd:update');
    const canViewPe = actorHasPermission(actor, 'pe:view');
    const moduleAi = buildModuleAiWarnings({
        snapshot: aiSnapshot,
        program: 'DBD',
        visibleRowIds: rows.map((r) => r.id),
        canEdit: canUpdateDbd,
    });

    return (
        <PageBody>
            <PageHeader
                aside={<LiveData since={renderedAt} />}
                title="Daftar Kasus & Laporan"
                context={`${formatNumber(total)} laporan terdaftar${status ? `, status: ${STATUS_LABEL[status]}` : ''}${search ? `, pencarian: “${search}”` : ''}`}
                action={
                    canCreateDbd
                        ? {
                              href: '/laporan/baru',
                              label: actionLabel,
                          }
                        : undefined
                }
            />

            <PageContent>
                <AccessDeniedBanner code={sp.error} />
                {/* Modern Unified Command Filter Bar */}
                <ReportFilterBar
                    filters={activeFilters}
                    excelExportUrl={excelExportUrl}
                />

                <ModuleAiWarningBanner
                    summary={moduleAi.summary}
                    moduleLabel="DBD"
                />

                {/* Table Data Panel */}
                <Panel
                    title={`${formatNumber(total)} Kasus Terdata`}
                    aside={
                        <div className="flex items-center gap-4">
                            {(actor.role === 'DINKES' ||
                                actor.role === 'ADMIN') &&
                                canUpdateDbd && (
                                    <Link
                                        href="/admin/koreksi-wilayah"
                                        className="text-[12.5px] font-medium text-[var(--warning)] underline-offset-4 hover:underline"
                                    >
                                        Koreksi &amp; lintas wilayah
                                    </Link>
                                )}
                            <Link
                                href={
                                    actor.role === 'DINKES' && canViewPe
                                        ? '/pe?tab=verifikasi'
                                        : buildStageHref('action')
                                }
                                className="text-[12.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                            >
                                {actor.role === 'DINKES' && canViewPe
                                    ? 'Verifikasi PE'
                                    : 'Perlu tindakan'}
                            </Link>
                        </div>
                    }
                >
                    <ReportTable
                        rows={rows}
                        empty="Tidak ada laporan yang cocok dengan kombinasi filter ini."
                        showStatusTabs
                        userRole={actor.role}
                        activeStage={stage}
                        stageCounts={stageCounts}
                        stageHrefMap={stageHrefMap}
                        aiWarningsById={moduleAi.warningsById}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        label="laporan"
                        buildHref={buildHref}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
