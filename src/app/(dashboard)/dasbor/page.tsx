import { redirect } from 'next/navigation';
import { readPage } from '@/components/shell/pager-view';
import { getDashboardAbjSummary } from '@/lib/domain/abj';
import { listActiveAnnouncementsForActor } from '@/lib/domain/announcements';
import { getGhprStats, listGhprReports } from '@/lib/domain/ghpr';
import { listGhprSerumStocks } from '@/lib/domain/ghpr-serum';
import { getLeptoStats } from '@/lib/domain/lepto';
import {
    caseGeoPoints,
    facilityPoints,
    kelurahanZones,
    uncoveredKelurahan,
} from '@/lib/domain/map-data';
import { getPaghbtbStats, listPaghbtbReports } from '@/lib/domain/paghbtb';
import { queueCounts } from '@/lib/domain/queries';
import { getReport } from '@/lib/domain/report-detail';
import {
    dailySeries,
    listReports,
    needActionStatusesFor,
    type ReportListFilters,
    reportCounts,
} from '@/lib/domain/reports';
import { defaultHomeForPermissions } from '@/lib/permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
    canAccessPaghbtb,
} from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor } from '@/lib/session';
import {
    type DasborQueue,
    type DasborView,
    DasborWorkspace,
} from './dasbor-workspace';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

const VALID_QUEUES = new Set<DasborQueue>([
    'all',
    'overdue',
    'kdrs',
    'pe',
    'fogging',
    'cluster',
]);

function parseQueue(raw: string | undefined): DasborQueue {
    return raw && VALID_QUEUES.has(raw as DasborQueue)
        ? (raw as DasborQueue)
        : 'all';
}

function filtersForQueue(
    queue: DasborQueue,
    role: Parameters<typeof needActionStatusesFor>[0],
): Partial<ReportListFilters> {
    if (queue === 'overdue') return { slaOverdueOnly: true };
    if (queue === 'kdrs') return { statuses: [...needActionStatusesFor(role)] };
    if (queue === 'pe') {
        return {
            statuses: ['ASSIGNED_ACCEPTED', 'PE_IN_PROGRESS', 'PE_COMPLETED'],
        };
    }
    if (queue === 'fogging') {
        return {
            statuses: [
                'FOGGING_REQUIRED',
                'SIKLUS_1_DONE',
                'SIKLUS_2_SCHEDULED',
            ],
        };
    }
    if (queue === 'cluster') return { clusterOnly: true };
    return {};
}

export default async function DasborPage({
    searchParams,
}: {
    searchParams: Promise<{
        view?: string;
        queue?: string;
        q?: string;
        selected?: string;
        page?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requireActor();
    if (!canAccessDbd(actor.role, actor.programScope, actor.permissions)) {
        redirect(
            defaultHomeForPermissions(
                actor.role,
                actor.programScope,
                actor.permissions,
            ),
        );
    }
    const page = readPage(sp.page);
    const queue = parseQueue(sp.queue);
    const searchQuery = (sp.q ?? '').trim();

    const showGhpr = canAccessGhpr(
        actor.role,
        actor.programScope,
        actor.permissions,
    );
    const showPaghbtb = canAccessPaghbtb(
        actor.role,
        actor.programScope,
        actor.permissions,
    );
    const showLepto = canAccessLepto(
        actor.role,
        actor.programScope,
        actor.permissions,
    );
    const canManageStock = actorHasPermission(actor, 'stok:view');

    // RUMAH_SAKIT tidak menggunakan Peta Komando; tab GHPR & PAGHBTB tersedia bila akses aktif.
    const view: DasborView =
        showPaghbtb && sp.view === 'paghbtb'
            ? 'paghbtb'
            : showGhpr && sp.view === 'ghpr'
              ? 'ghpr'
              : actor.role !== 'RUMAH_SAKIT' && sp.view === 'map'
                ? 'map'
                : 'workspace';

    // Audit READ_PII opt-in: hanya panggil getReport jika ?selected adalah UUID valid.
    const selectedId =
        sp.selected && isValidUuid(sp.selected) ? sp.selected : null;

    const listFilters: ReportListFilters = {
        ...filtersForQueue(queue, actor.role),
        search: searchQuery || undefined,
        page,
        perPage: 20,
    };

    const [
        counts,
        series,
        queues,
        reports,
        selectedDetail,
        gapData,
        mapData,
        abjSummary,
        ghprStats,
        ghprList,
        serumSummary,
        paghbtbStats,
        paghbtbList,
        leptoStats,
        activeAnnouncements,
    ] = await Promise.all([
        reportCounts(actor),
        dailySeries(actor),
        queueCounts(actor),
        listReports(actor, listFilters),
        selectedId ? getReport(actor, selectedId) : Promise.resolve(null),
        actor.role === 'DINKES' || actor.role === 'ADMIN'
            ? uncoveredKelurahan(actor)
            : Promise.resolve({ rows: [], total: 0 }),
        view === 'map'
            ? Promise.all([
                  facilityPoints(actor),
                  kelurahanZones(actor),
                  caseGeoPoints(actor),
              ]).then(([points, zones, cases]) => ({
                  points,
                  zones,
                  cases,
              }))
            : Promise.resolve(null),
        getDashboardAbjSummary(actor),
        showGhpr ? getGhprStats(actor) : Promise.resolve(null),
        showGhpr && view === 'ghpr'
            ? listGhprReports(actor, { page: 1, perPage: 30 })
            : Promise.resolve(null),
        (showGhpr || showPaghbtb) && canManageStock
            ? listGhprSerumStocks(actor)
                  .then((r) => r.summary)
                  .catch(() => null)
            : Promise.resolve(null),
        showPaghbtb ? getPaghbtbStats(actor) : Promise.resolve(null),
        showPaghbtb && view === 'paghbtb'
            ? listPaghbtbReports(actor, { page: 1, limit: 30 })
            : Promise.resolve(null),
        showLepto
            ? getLeptoStats(actor).catch(() => null)
            : Promise.resolve(null),
        listActiveAnnouncementsForActor(actor),
    ]);

    const periodLabel = new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    }).format(new Date());

    const ghprDashboard =
        showGhpr && ghprStats
            ? {
                  stats: ghprStats,
                  recentRows: ghprList?.rows ?? [],
                  serumSummary,
              }
            : null;

    const paghbtbDashboard =
        showPaghbtb && paghbtbStats
            ? {
                  stats: paghbtbStats,
                  recentRows: paghbtbList?.items ?? [],
                  sabuStockSummary: serumSummary
                      ? {
                            totalSabuStock: serumSummary.totalSabuStock,
                            lowStockCount: serumSummary.lowStockCount,
                            expiringOrExpiredCount:
                                serumSummary.expiringOrExpiredCount,
                        }
                      : null,
              }
            : null;

    const leptoDashboard =
        showLepto && leptoStats ? { stats: leptoStats } : null;

    return (
        <DasborWorkspace
            role={actor.role}
            periodLabel={periodLabel}
            view={view}
            queue={queue}
            searchQuery={searchQuery}
            counts={counts}
            queues={queues}
            reports={reports}
            selectedDetail={selectedDetail}
            series={series}
            uncoveredCount={gapData.total}
            mapData={mapData}
            abjSummary={abjSummary}
            ghprDashboard={ghprDashboard}
            paghbtbDashboard={paghbtbDashboard}
            leptoDashboard={leptoDashboard}
            announcements={activeAnnouncements}
            isReadOnly={actor.isReadOnly ?? false}
            canExport={actorHasPermission(actor, 'rekap:export')}
            canCreateDbd={actorHasPermission(actor, 'dbd:create')}
            canCreateGhpr={actorHasPermission(actor, 'ghpr:create')}
            canCreatePaghbtb={actorHasPermission(actor, 'paghbtb:create')}
            canVerifyPe={actorHasPermission(actor, 'pe:update')}
            canManageAnnouncements={actorHasPermission(
                actor,
                'pengumuman:create',
            )}
        />
    );
}
