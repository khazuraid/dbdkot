import { apiJson, requireApiActor } from '@/lib/api-auth';
import { getDashboardAbjSummary } from '@/lib/domain/abj';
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

    const [dbdCounts, dbdQueue, abjSummary] = await Promise.all([
        canDbd ? reportCounts(actor).catch(() => null) : Promise.resolve(null),
        canDbd
            ? listReports(actor, { page: 1, perPage: 20 })
                  .then((r) => r.rows)
                  .catch(() => [])
            : Promise.resolve([]),
        canAbj
            ? getDashboardAbjSummary(actor).catch(() => null)
            : Promise.resolve(null),
    ]);

    const overdueSlaCount = dbdCounts?.slaOverdue ?? 0;
    const pendingActionCount = dbdCounts?.needAction ?? 0;
    const activeCasesCount = dbdCounts?.total ?? 0;

    const bentoCards: MobileDashboardPayload['bentoCards'] = [];
    if (canDbd) {
        const abjText =
            abjSummary && abjSummary.abjPercent != null
                ? `ABJ ${abjSummary.abjPercent.toFixed(1)}%`
                : 'KDRS & PE lapangan';
        bentoCards.push({
            key: 'DBD',
            title: actor.role === 'RUMAH_SAKIT' ? 'Surveilans RS' : 'DBD & Vektor',
            metricValue: String(activeCasesCount),
            metricLabel: 'Kasus aktif',
            secondaryText: `${pendingActionCount} perlu aksi · ${abjText}`,
            accentHex: actor.role === 'RUMAH_SAKIT' ? '#0284C7' : '#0D9488',
            accentDarkHex: actor.role === 'RUMAH_SAKIT' ? '#38BDF8' : '#14B8A6',
            badgeText: overdueSlaCount > 0 ? `${overdueSlaCount} SLA!` : null,
            badgeTone: overdueSlaCount > 0 ? 'critical' : 'good',
            route: '/laporan',
        });
    }
    if (canGhpr || canLepto) {
        bentoCards.push({
            key: 'ZOONOSIS',
            title: 'Zoonosis',
            metricValue: 'Fase 2',
            metricLabel: canGhpr && canLepto ? 'GHPR & Lepto' : canGhpr ? 'GHPR' : 'Lepto',
            secondaryText: 'Ketuk menu untuk info modul',
            accentHex: '#4F46E5',
            accentDarkHex: '#818CF8',
            badgeText: 'Aktif Web',
            badgeTone: 'info',
            route: canGhpr ? '/ghpr' : '/lepto',
        });
    }
    if (canPaghbtb && !canGhpr && !canLepto) {
        bentoCards.push({
            key: 'PAGHBTB',
            title: 'PAGHBTB',
            metricValue: 'Fase 2',
            metricLabel: 'Hewan berbisa & SABU',
            secondaryText: 'Lengkapi laporan di web portal',
            accentHex: '#E11D48',
            accentDarkHex: '#FB7185',
            badgeText: 'Aktif Web',
            badgeTone: 'info',
            route: '/paghbtb',
        });
    }
    if (canDkppp && !canGhpr) {
        bentoCards.push({
            key: 'DKPPP',
            title: 'Observasi HPR',
            metricValue: 'Fase 2',
            metricLabel: 'Pemantauan 14 hari',
            secondaryText: 'Tindak lanjut HPR aktif di web',
            accentHex: '#059669',
            accentDarkHex: '#34D399',
            badgeText: 'DKPPP',
            badgeTone: 'good',
            route: '/ghpr/pemantauan',
        });
    }
    if (canAdmin) {
        bentoCards.push({
            key: 'ADMIN',
            title: 'Administrasi',
            metricValue: 'Web',
            metricLabel: 'Pengguna & hak akses',
            secondaryText: 'Kelola role di portal web',
            accentHex: '#475569',
            accentDarkHex: '#94A3B8',
            badgeText: 'Admin',
            badgeTone: 'neutral',
            route: '/admin/pengguna',
        });
    }

    const tasks: MobileDashboardPayload['tasks'] = dbdQueue
        .filter((row) => row.status !== 'CLOSED' && row.status !== 'ARCHIVED_CROSS_BORDER')
        .slice(0, 20)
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
                id: row.id,
                programKey: 'DBD' as const,
                title: `${row.reportNumber} · ${row.kelurahan || 'Wilayah'}`,
                subtitle: `${row.caseType} · ${row.gender}/${row.age} th${row.kecamatan ? ` · ${row.kecamatan}` : ''}`,
                status: row.status,
                statusLabel: STATUS_LABEL[row.status] ?? row.status,
                tone: overdue ? 'critical' : mapTone(STATUS_TONE[row.status] ?? 'neutral'),
                slaDueAt,
                isOverdue: overdue,
                route: `/laporan/${row.id}`,
            };
        });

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
            ? 'Prioritaskan respon dan pelaksanaan PE segera'
            : pendingActionCount > 0
              ? 'Ketuk untuk membuka daftar tugas aktif'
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
