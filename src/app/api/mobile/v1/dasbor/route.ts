import { apiJson, requireApiActor } from '@/lib/api-auth';
import { getDashboardAbjSummary } from '@/lib/domain/abj';
import { listManagedAccounts } from '@/lib/domain/accounts';
import { getGhprStats, listGhprReports } from '@/lib/domain/ghpr';
import {
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
} from '@/lib/domain/ghpr-labels';
import { getLeptoStats, listLeptoReports } from '@/lib/domain/lepto';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
} from '@/lib/domain/lepto-labels';
import { getPaghbtbStats, listPaghbtbReports } from '@/lib/domain/paghbtb';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
} from '@/lib/domain/paghbtb-labels';
import {
    isReportSlaOverdue,
    listReports,
    reportCounts,
} from '@/lib/domain/reports';
import { STATUS_LABEL, STATUS_TONE } from '@/lib/domain/report-labels';
import type { MobileDashboardPayload } from '@/lib/mobile-contracts/schemas';
import { hasPermission } from '@/lib/permissions';

function mapTone(
    tone: string,
): 'critical' | 'warning' | 'good' | 'info' | 'neutral' {
    if (tone === 'bad') return 'critical';
    if (tone === 'warn') return 'warning';
    if (tone === 'good') return 'good';
    return 'neutral';
}

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];
    const canDbd = hasPermission(perms, 'dbd:view');
    const canAbj = hasPermission(perms, 'abj:view');
    const canGhpr =
        hasPermission(perms, 'ghpr:view') &&
        !(
            !hasPermission(perms, 'ghpr:create') &&
            !hasPermission(perms, 'ghpr:update') &&
            !hasPermission(perms, 'rekap:view') &&
            hasPermission(perms, 'ghpr_hewan:view')
        );
    const canLepto = hasPermission(perms, 'lepto:view');
    const canPaghbtb = hasPermission(perms, 'paghbtb:view');
    const canDkppp = hasPermission(perms, 'ghpr_hewan:view');
    const canAdmin = hasPermission(perms, 'admin:view');

    const [
        dbdCounts,
        dbdQueue,
        abjSummary,
        ghprStats,
        ghprQueue,
        leptoStats,
        leptoQueue,
        paghbtbStats,
        paghbtbQueue,
        pendingUsersCount,
    ] = await Promise.all([
        canDbd ? reportCounts(actor).catch(() => null) : Promise.resolve(null),
        canDbd
            ? listReports(actor, { page: 1, perPage: 15 })
                  .then((r) => r.rows)
                  .catch(() => [])
            : Promise.resolve([]),
        canAbj
            ? getDashboardAbjSummary(actor).catch(() => null)
            : Promise.resolve(null),
        canGhpr || canDkppp
            ? getGhprStats(actor).catch(() => null)
            : Promise.resolve(null),
        canGhpr || canDkppp
            ? listGhprReports(actor, {
                  tab: canGhpr ? 'tindakan' : 'pemantauan_belum',
                  page: 1,
                  perPage: 10,
              })
                  .then((r) => r.rows)
                  .catch(() => [])
            : Promise.resolve([]),
        canLepto ? getLeptoStats(actor).catch(() => null) : Promise.resolve(null),
        canLepto
            ? listLeptoReports(actor, { tab: 'tindakan', page: 1, perPage: 10 })
                  .then((r) => r.rows)
                  .catch(() => [])
            : Promise.resolve([]),
        canPaghbtb
            ? getPaghbtbStats(actor).catch(() => null)
            : Promise.resolve(null),
        canPaghbtb
            ? listPaghbtbReports(actor, {
                  tab: 'need_action',
                  page: 1,
                  limit: 10,
              })
                  .then((r) => r.items)
                  .catch(() => [])
            : Promise.resolve([]),
        canAdmin
            ? listManagedAccounts({ filter: 'PENDING', page: 1, perPage: 1 })
                  .then((r) => r.total)
                  .catch(() => 0)
            : Promise.resolve(0),
    ]);

    const overdueSlaCount = dbdCounts?.slaOverdue ?? 0;
    const pendingActionCount =
        (dbdCounts?.needAction ?? 0) +
        (canGhpr ? (ghprStats?.needAction ?? 0) : (ghprStats?.observing14d ?? 0)) +
        (leptoStats?.needAction ?? 0) +
        (paghbtbStats?.needAction ?? 0) +
        pendingUsersCount;
    const activeCasesCount =
        (dbdCounts?.total ?? 0) +
        (canGhpr ? (ghprStats?.total ?? 0) : (ghprStats?.animalPending ?? 0)) +
        (leptoStats?.total ?? 0) +
        (paghbtbStats?.total ?? 0);

    const bentoCards: MobileDashboardPayload['bentoCards'] = [];
    if (canDbd) {
        const abjText =
            abjSummary && abjSummary.abjPercent != null
                ? `ABJ ${abjSummary.abjPercent.toFixed(1)}%`
                : 'KDRS & PE lapangan';
        bentoCards.push({
            key: 'DBD',
            title: actor.role === 'RUMAH_SAKIT' ? 'Surveilans RS' : 'DBD & Vektor',
            metricValue: String(dbdCounts?.total ?? 0),
            metricLabel: 'Kasus aktif',
            secondaryText: `${dbdCounts?.needAction ?? 0} perlu aksi · ${abjText}`,
            accentHex: actor.role === 'RUMAH_SAKIT' ? '#0284C7' : '#0D9488',
            accentDarkHex: actor.role === 'RUMAH_SAKIT' ? '#38BDF8' : '#14B8A6',
            badgeText: overdueSlaCount > 0 ? `${overdueSlaCount} SLA!` : null,
            badgeTone: overdueSlaCount > 0 ? 'critical' : 'good',
            route: '/laporan',
        });
    }
    if (canGhpr || canLepto) {
        const zooTotal =
            (canGhpr ? (ghprStats?.total ?? 0) : 0) +
            (canLepto ? (leptoStats?.total ?? 0) : 0);
        const zooNeed =
            (canGhpr ? (ghprStats?.needAction ?? 0) : 0) +
            (canLepto ? (leptoStats?.needAction ?? 0) : 0);
        const parts: string[] = [];
        if (canGhpr) parts.push(`${ghprStats?.observing14d ?? 0} obs HPR`);
        if (canLepto) parts.push(`${leptoStats?.active ?? 0} Lepto aktif`);
        bentoCards.push({
            key: 'ZOONOSIS',
            title: 'Zoonosis',
            metricValue: String(zooTotal),
            metricLabel:
                canGhpr && canLepto
                    ? 'GHPR & Lepto'
                    : canGhpr
                      ? 'Kasus GHPR'
                      : 'Kasus Lepto',
            secondaryText: `${zooNeed} perlu aksi · ${parts.join(' · ')}`,
            accentHex: '#4F46E5',
            accentDarkHex: '#818CF8',
            badgeText: zooNeed > 0 ? `${zooNeed} aksi` : 'Aman',
            badgeTone: zooNeed > 0 ? 'warning' : 'good',
            route: canGhpr ? '/ghpr' : '/lepto',
        });
    }
    if (canPaghbtb && !canGhpr && !canLepto) {
        bentoCards.push({
            key: 'PAGHBTB',
            title: 'PAGHBTB',
            metricValue: String(paghbtbStats?.total ?? 0),
            metricLabel: 'Kasus',
            secondaryText: `${paghbtbStats?.needAction ?? 0} perlu aksi · ${paghbtbStats?.severeCases ?? 0} berat · ${paghbtbStats?.totalSabuVials ?? 0} vial SABU`,
            accentHex: '#E11D48',
            accentDarkHex: '#FB7185',
            badgeText:
                (paghbtbStats?.severeCases ?? 0) > 0
                    ? `${paghbtbStats?.severeCases} berat`
                    : null,
            badgeTone:
                (paghbtbStats?.severeCases ?? 0) > 0 ? 'critical' : 'good',
            route: '/paghbtb',
        });
    }
    if (canDkppp && !canGhpr) {
        bentoCards.push({
            key: 'DKPPP',
            title: 'Observasi HPR',
            metricValue: String(ghprStats?.observing14d ?? 0),
            metricLabel: 'Aktif 14 hr',
            secondaryText: `${ghprStats?.animalPending ?? 0} menunggu · ${ghprStats?.animalCompleted ?? 0} selesai`,
            accentHex: '#059669',
            accentDarkHex: '#34D399',
            badgeText:
                (ghprStats?.animalAlert ?? 0) > 0
                    ? `${ghprStats?.animalAlert} waspada`
                    : 'DKPPP',
            badgeTone: (ghprStats?.animalAlert ?? 0) > 0 ? 'critical' : 'good',
            route: '/ghpr/pemantauan',
        });
    }
    if (canAdmin) {
        bentoCards.push({
            key: 'ADMIN',
            title: 'Administrasi',
            metricValue: String(pendingUsersCount),
            metricLabel: 'Akun pending',
            secondaryText:
                pendingUsersCount > 0
                    ? 'Menunggu persetujuan administrator'
                    : 'Tidak ada akun baru menunggu',
            accentHex: '#475569',
            accentDarkHex: '#94A3B8',
            badgeText: pendingUsersCount > 0 ? `${pendingUsersCount} baru` : 'OK',
            badgeTone: pendingUsersCount > 0 ? 'warning' : 'good',
            route: '/admin/pengguna',
        });
    }

    const dbdTasks: MobileDashboardPayload['tasks'] = dbdQueue
        .filter(
            (row) =>
                row.status !== 'CLOSED' &&
                row.status !== 'ARCHIVED_CROSS_BORDER',
        )
        .slice(0, 12)
        .map((row) => {
            const overdue = isReportSlaOverdue(row);
            const slaDueAt =
                row.status === 'ASSIGNED'
                    ? new Date(
                          new Date(row.assignedAt ?? row.createdAt).getTime() +
                              24 * 3_600_000,
                      ).toISOString()
                    : row.status === 'ASSIGNED_ACCEPTED' ||
                        row.status === 'PE_IN_PROGRESS'
                      ? new Date(
                            new Date(
                                row.acceptedAt ?? row.createdAt,
                            ).getTime() +
                                72 * 3_600_000,
                        ).toISOString()
                      : null;
            return {
                id: `dbd_${row.id}`,
                programKey: 'DBD' as const,
                title: `${row.reportNumber} · ${row.kelurahan || 'Wilayah'}`,
                subtitle: `${row.caseType} · ${row.gender}/${row.age} th${row.kecamatan ? ` · ${row.kecamatan}` : ''}`,
                status: row.status,
                statusLabel: STATUS_LABEL[row.status] ?? row.status,
                tone: overdue
                    ? 'critical'
                    : mapTone(STATUS_TONE[row.status] ?? 'neutral'),
                slaDueAt,
                isOverdue: overdue,
                route: `/laporan/${row.id}`,
            };
        });

    const ghprTasks: MobileDashboardPayload['tasks'] = ghprQueue
        .slice(0, 8)
        .map((row) => ({
            id: `ghpr_${row.id}`,
            programKey: canGhpr ? ('ZOONOSIS' as const) : ('DKPPP' as const),
            title: `${row.reportNumber} · ${row.kelurahan || 'GHPR'}`,
            subtitle: `${GHPR_EXPOSURE_LABEL[row.exposureCategory] ?? row.exposureCategory} · ${GHPR_OBSERVATION_LABEL[row.observationResult] ?? row.observationResult}`,
            status: row.status,
            statusLabel: GHPR_STATUS_LABEL[row.status] ?? row.status,
            tone:
                row.observationResult === 'RABIES_SYMPTOMS' ||
                row.observationResult === 'DIED'
                    ? 'critical'
                    : mapTone(GHPR_STATUS_TONE[row.status] ?? 'neutral'),
            slaDueAt: null,
            isOverdue: false,
            route: canGhpr ? `/ghpr/${row.id}` : '/ghpr/pemantauan',
        }));

    const leptoTasks: MobileDashboardPayload['tasks'] = leptoQueue
        .slice(0, 8)
        .map((row) => ({
            id: `lepto_${row.id}`,
            programKey: 'ZOONOSIS' as const,
            title: `${row.reportNumber} · ${row.kelurahan || 'Lepto'}`,
            subtitle: `${LEPTO_CASE_CLASS_LABEL[row.caseClass] ?? row.caseClass}${row.isKlbAlert ? ' · KLB!' : ''}`,
            status: row.status,
            statusLabel: LEPTO_STATUS_LABEL[row.status] ?? row.status,
            tone: row.isKlbAlert
                ? 'critical'
                : mapTone(LEPTO_STATUS_TONE[row.status] ?? 'neutral'),
            slaDueAt: null,
            isOverdue: false,
            route: `/lepto/${row.id}`,
        }));

    const paghbtbTasks: MobileDashboardPayload['tasks'] = paghbtbQueue
        .slice(0, 8)
        .map((row) => ({
            id: `paghbtb_${row.id}`,
            programKey: 'PAGHBTB' as const,
            title: `${row.reportNumber} · ${row.kelurahan || 'PAGHBTB'}`,
            subtitle: `${getPaghbtbAgentLabel(row.agentType)}${row.isSevereAlert ? ' · Berat' : ''}`,
            status: row.status,
            statusLabel: PAGHBTB_STATUS_LABEL[row.status] ?? row.status,
            tone: row.isSevereAlert
                ? 'critical'
                : mapTone(PAGHBTB_STATUS_TONE[row.status] ?? 'neutral'),
            slaDueAt: null,
            isOverdue: false,
            route: `/paghbtb/${row.id}`,
        }));

    const tasks = [...dbdTasks, ...ghprTasks, ...leptoTasks, ...paghbtbTasks];

    const heroTone: MobileDashboardPayload['hero']['tone'] =
        overdueSlaCount > 0
            ? 'critical'
            : pendingActionCount > 0
              ? 'warning'
              : 'good';

    const heroTitle =
        overdueSlaCount > 0
            ? `${overdueSlaCount} kasus lewat batas SLA`
            : pendingActionCount > 0
              ? `${pendingActionCount} tugas menunggu tindakan`
              : 'Semua antrean terkendali';

    const heroSubtitle =
        overdueSlaCount > 0
            ? 'Prioritaskan respon dan penyelidikan lapangan segera'
            : pendingActionCount > 0
              ? 'Ketuk untuk membuka antrean lintas program Anda'
              : 'Tidak ada kasus lewat batas SLA saat ini';

    const payload: MobileDashboardPayload = {
        hero: {
            overdueSlaCount,
            pendingActionCount,
            activeCasesCount,
            tone: heroTone,
            title: heroTitle,
            subtitle: heroSubtitle,
        },
        bentoCards,
        tasks,
        generatedAt: new Date().toISOString(),
    };

    return apiJson(payload);
}
