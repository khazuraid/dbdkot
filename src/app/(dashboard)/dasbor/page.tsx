import { redirect } from 'next/navigation';
import { readPage } from '@/components/shell/pager-view';
import { getDashboardAbjSummary } from '@/lib/domain/abj';
import { getAiRadarSnapshotForActor } from '@/lib/domain/ai-radar';
import { listActiveAnnouncementsForActor } from '@/lib/domain/announcements';
import { getGhprStats, listGhprReports } from '@/lib/domain/ghpr';
import { listGhprSerumStocks } from '@/lib/domain/ghpr-serum';
import { getLeptoStats, listLeptoReports } from '@/lib/domain/lepto';
import {
    dashboardMultiProgramMapData,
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
import { ROLE_PROFILE_LABEL, type RoleProfile } from '@/lib/permissions';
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

function buildRoleSummaryLabel(actor: {
    role: string;
    roleProfiles?: readonly string[] | null;
    roleProfile?: string | null;
}): string {
    const profiles =
        actor.roleProfiles && actor.roleProfiles.length > 0
            ? actor.roleProfiles
            : actor.roleProfile
              ? [actor.roleProfile]
              : [];
    if (profiles.length > 0) {
        return profiles
            .map((p) => ROLE_PROFILE_LABEL[p as RoleProfile] ?? p)
            .join(' · ');
    }
    if (actor.role === 'ADMIN') return 'Super Admin';
    if (actor.role === 'DINKES') return 'Dinas Kesehatan';
    if (actor.role === 'RUMAH_SAKIT') return 'Surveilans RS';
    return 'Surveilans Puskesmas';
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

    const showDbd = canAccessDbd(
        actor.role,
        actor.programScope,
        actor.permissions,
    );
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
    const canViewAnimal = actorHasPermission(actor, 'ghpr_hewan:view');
    const isDkpppOnly =
        !showDbd &&
        !showPaghbtb &&
        !showLepto &&
        canViewAnimal &&
        !actorHasPermission(actor, 'ghpr:create');

    const hasAnyAccess =
        actorHasPermission(actor, 'dasbor:view') ||
        showDbd ||
        showGhpr ||
        showPaghbtb ||
        showLepto ||
        canViewAnimal;
    if (!hasAnyAccess) {
        redirect('/pengumuman');
    }

    const activeProgramCount =
        (showDbd ? 1 : 0) +
        (showGhpr && !isDkpppOnly ? 1 : 0) +
        (showPaghbtb ? 1 : 0) +
        (showLepto ? 1 : 0);
    const hasOverview = activeProgramCount >= 2;

    const defaultView: DasborView = hasOverview
        ? 'overview'
        : isDkpppOnly
          ? 'dkppp'
          : showDbd
            ? 'dbd'
            : showGhpr
              ? 'ghpr'
              : showPaghbtb
                ? 'paghbtb'
                : showLepto
                  ? 'lepto'
                  : 'map';

    const requestedView = sp.view === 'workspace' ? (showDbd ? 'dbd' : defaultView) : sp.view;
    const view: DasborView =
        requestedView === 'overview' && hasOverview
            ? 'overview'
            : requestedView === 'dbd' && showDbd
              ? 'dbd'
              : requestedView === 'ghpr' && showGhpr && !isDkpppOnly
                ? 'ghpr'
                : requestedView === 'paghbtb' && showPaghbtb
                  ? 'paghbtb'
                  : requestedView === 'lepto' && showLepto
                    ? 'lepto'
                    : requestedView === 'dkppp' && isDkpppOnly
                      ? 'dkppp'
                      : requestedView === 'map'
                        ? 'map'
                        : defaultView;

    const page = readPage(sp.page);
    const queue = parseQueue(sp.queue);
    const searchQuery = (sp.q ?? '').trim();
    const canManageStock = actorHasPermission(actor, 'stok:view');

    // Audit READ_PII opt-in: hanya panggil getReport jika ?selected adalah UUID valid.
    const selectedId =
        showDbd && sp.selected && isValidUuid(sp.selected) ? sp.selected : null;

    const listFilters: ReportListFilters = {
        ...filtersForQueue(queue, actor.role),
        search: searchQuery || undefined,
        page,
        perPage: 20,
    };

    const shouldLoadMap = view === 'map' || view === 'overview';
    const shouldLoadDbdWorkspace = showDbd && view === 'dbd';

    const [
        counts,
        series,
        queues,
        reports,
        selectedDetail,
        gapData,
        multiMapData,
        abjSummary,
        ghprStats,
        ghprList,
        serumSummary,
        paghbtbStats,
        paghbtbList,
        leptoStats,
        leptoList,
        activeAnnouncements,
        aiSnapshot,
    ] = await Promise.all([
        showDbd
            ? reportCounts(actor)
            : Promise.resolve({
                  total: 0,
                  needAction: 0,
                  verifiedThisMonth: 0,
                  slaOverdue: 0,
              }),
        shouldLoadDbdWorkspace ? dailySeries(actor) : Promise.resolve([]),
        showDbd
            ? queueCounts(actor)
            : Promise.resolve({
                  submitted: 0,
                  assigned: 0,
                  peActive: 0,
                  peCompleted: 0,
                  crossBorderPending: 0,
                  foggingRequired: 0,
                  clusteredActive: 0,
              }),
        shouldLoadDbdWorkspace
            ? listReports(actor, listFilters)
            : Promise.resolve({ rows: [], total: 0, page: 1, perPage: 20 }),
        selectedId ? getReport(actor, selectedId) : Promise.resolve(null),
        showDbd && (actor.role === 'DINKES' || actor.role === 'ADMIN')
            ? uncoveredKelurahan(actor)
            : Promise.resolve({ rows: [], total: 0 }),
        shouldLoadMap
            ? dashboardMultiProgramMapData(actor, {
                  dbd: showDbd,
                  ghpr: showGhpr,
                  paghbtb: showPaghbtb,
                  lepto: showLepto,
                  dkpppOnly: isDkpppOnly,
              })
            : Promise.resolve(null),
        showDbd && actor.role !== 'RUMAH_SAKIT'
            ? getDashboardAbjSummary(actor)
            : Promise.resolve(null),
        showGhpr || isDkpppOnly ? getGhprStats(actor) : Promise.resolve(null),
        (showGhpr || isDkpppOnly) && (view === 'ghpr' || view === 'dkppp')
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
        showLepto ? getLeptoStats(actor).catch(() => null) : Promise.resolve(null),
        showLepto && view === 'lepto'
            ? listLeptoReports(actor, { page: 1, perPage: 30 }).catch(() => null)
            : Promise.resolve(null),
        listActiveAnnouncementsForActor(actor),
        getAiRadarSnapshotForActor(actor).catch(() => null),
    ]);

    const periodLabel = new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    }).format(new Date());

    const ghprDashboard =
        (showGhpr || isDkpppOnly) && ghprStats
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
        showLepto && leptoStats
            ? {
                  stats: leptoStats,
                  recentRows: leptoList?.rows ?? [],
              }
            : null;

    return (
        <DasborWorkspace
            role={actor.role}
            roleSummaryLabel={buildRoleSummaryLabel(actor)}
            periodLabel={periodLabel}
            view={view}
            defaultView={defaultView}
            hasOverview={hasOverview}
            showDbd={showDbd}
            showGhpr={showGhpr && !isDkpppOnly}
            showPaghbtb={showPaghbtb}
            showLepto={showLepto}
            isDkpppOnly={isDkpppOnly}
            queue={queue}
            searchQuery={searchQuery}
            counts={counts}
            queues={queues}
            reports={reports}
            selectedDetail={selectedDetail}
            series={series}
            uncoveredCount={gapData.total}
            mapData={multiMapData}
            abjSummary={abjSummary}
            ghprDashboard={ghprDashboard}
            paghbtbDashboard={paghbtbDashboard}
            leptoDashboard={leptoDashboard}
            announcements={activeAnnouncements}
            aiRadarCard={
                aiSnapshot
                    ? {
                          cityStatus: aiSnapshot.cityStatus,
                          activeAlertCount: aiSnapshot.activeAlertCount,
                          criticalAlertCount: aiSnapshot.criticalAlertCount,
                          topKelurahan: aiSnapshot.kelurahanRisks[0]?.kelurahan ?? null,
                          topScore: aiSnapshot.kelurahanRisks[0]?.score ?? null,
                          inputErrorCount: aiSnapshot.inputErrorFindings.length,
                      }
                    : null
            }
            isReadOnly={actor.isReadOnly ?? false}
            canExport={actorHasPermission(actor, 'rekap:export')}
            canCreateDbd={actorHasPermission(actor, 'dbd:create')}
            canCreateGhpr={actorHasPermission(actor, 'ghpr:create')}
            canCreatePaghbtb={actorHasPermission(actor, 'paghbtb:create')}
            canCreateLepto={actorHasPermission(actor, 'lepto:create')}
            canVerifyPe={actorHasPermission(actor, 'pe:update')}
            canManageAnnouncements={actorHasPermission(
                actor,
                'pengumuman:create',
            )}
        />
    );
}
