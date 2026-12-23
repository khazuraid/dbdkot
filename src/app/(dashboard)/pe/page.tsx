import { and, asc, eq } from 'drizzle-orm';
import {
    AlertTriangle,
    BarChart2,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    ExternalLink,
    FileDown,
    FilePenLine,
    FileText,
    Plus,
    Users,
} from 'lucide-react';
import Link from 'next/link';
import { PeOfflineToolbar } from '@/components/pe/pe-offline-toolbar';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { listPuskesmasWaOfficers } from '@/lib/domain/notify';
import {
    listPendingVerifications,
    listPeTasks,
    listReportsPE,
    type PeListFilters,
    peOfficerStats,
} from '@/lib/domain/queries';
import { CASE_TYPE_LABEL, canManagePeRow } from '@/lib/domain/report-labels';
import { getWilayahHierarchy } from '@/lib/domain/surveillance-report';
import { formatDate, formatNumber } from '@/lib/format';
import { isPuskesmasArbovirosisProfile } from '@/lib/permissions';
import {
    actorHasPermission,
    canSendManualWa,
    requirePermission,
} from '@/lib/session';
import { cn } from '@/lib/utils';
import { PeActionToolbar } from './pe-actions';
import { PeFilterBar } from './pe-filter-bar';
import { VerifyControl } from './verifikasi/verify-control';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

type PeTab = 'riwayat' | 'tugas' | 'verifikasi' | 'analitik';

const PE_STATUS_LABEL: Record<string, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    VERIFIED: 'Terverifikasi',
    REJECTED: 'Ditolak',
};

const TASK_STATUS_LABEL: Record<string, string> = {
    PENDING: 'Menunggu',
    IN_PROGRESS: 'Dikerjakan',
    COMPLETED: 'Selesai',
    OVERDUE: 'Lewat tenggat',
};

const PRIORITY_LABEL: Record<string, string> = {
    LOW: 'Rendah',
    NORMAL: 'Normal',
    HIGH: 'Tinggi',
    CRITICAL: 'Kritis',
};

type PeRow = Awaited<ReturnType<typeof listReportsPE>>['rows'][number];
type TaskRow = Awaited<ReturnType<typeof listPeTasks>>['rows'][number];
type VerificationRow = Awaited<
    ReturnType<typeof listPendingVerifications>
>['rows'][number];
type OfficerRow = {
    id: string;
    officer: string;
    reports: number;
    meanHi: string | null;
    meanCi: string | null;
};

export default async function PePage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        page?: string;
        q?: string;
        kecamatan?: string;
        kelurahan?: string;
        puskesmasId?: string;
        status?: string;
        fogging?: string;
        error?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requirePermission(
        'pe:view',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const isPuskesmasArbo =
        isPuskesmasArbovirosisProfile(actor.roleProfiles, actor.roleProfile) &&
        Boolean(actor.institutionId);
    const canCreatePe =
        (actor.role === 'PUSKESMAS' ||
            actor.role === 'ADMIN' ||
            isPuskesmasArbo) &&
        actorHasPermission(actor, 'pe:create');
    const canUpdatePe = actorHasPermission(actor, 'pe:update');

    const allowedTabs: Array<{ key: PeTab; label: string }> =
        actor.role === 'PUSKESMAS'
            ? [
                  { key: 'riwayat', label: 'Riwayat PE' },
                  { key: 'tugas', label: 'Tugas PE Aktif' },
              ]
            : actor.role === 'DINKES'
              ? [
                    { key: 'riwayat', label: 'Monitoring PE' },
                    ...(isPuskesmasArbo
                        ? [{ key: 'tugas' as const, label: 'Tugas PE Aktif' }]
                        : []),
                    ...(canUpdatePe
                        ? [
                              {
                                  key: 'verifikasi' as const,
                                  label: 'Verifikasi PE',
                              },
                          ]
                        : []),
                    { key: 'analitik', label: 'Analitik Entomologi' },
                ]
              : [
                    { key: 'riwayat', label: 'Laporan PE' },
                    { key: 'tugas', label: 'Tugas PE Aktif' },
                    ...(canUpdatePe
                        ? [
                              {
                                  key: 'verifikasi' as const,
                                  label: 'Verifikasi PE',
                              },
                          ]
                        : []),
                    { key: 'analitik', label: 'Analitik Entomologi' },
                ];

    const requestedTab = sp.tab as PeTab | undefined;
    const activeTab: PeTab =
        requestedTab && allowedTabs.some((t) => t.key === requestedTab)
            ? requestedTab
            : 'riwayat';

    const pageNum = readPage(sp.page);
    const activePuskesmasId =
        actor.role === 'PUSKESMAS'
            ? actor.institutionId
            : isPuskesmasArbo
              ? sp.puskesmasId?.trim() || actor.institutionId
              : isDinkesOrAdmin
                ? sp.puskesmasId?.trim() || null
                : null;

    const tabStrip = (
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--rule)] pb-3">
            {allowedTabs.map((t) => {
                const isActive = activeTab === t.key;
                const href = t.key === 'riwayat' ? '/pe' : `/pe?tab=${t.key}`;
                return (
                    <Link
                        key={t.key}
                        href={href}
                        className={cn(
                            'inline-flex h-9 items-center rounded-[var(--radius-control)] px-3.5 text-[13px] font-medium transition-colors',
                            isActive
                                ? 'bg-[var(--active)] text-[var(--accent)]'
                                : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                        )}
                    >
                        {t.label}
                    </Link>
                );
            })}
        </div>
    );

    const headerAside = (
        <div className="flex flex-wrap items-center gap-2">
            <PeOfflineToolbar puskesmasId={activePuskesmasId} />
            {(canUpdatePe || canCreatePe) && (
                <Button asChild variant="outline" size="sm">
                    <Link href="/pe/surat">
                        <FilePenLine className="size-3.5" aria-hidden />
                        Custom Surat &amp; Kop
                    </Link>
                </Button>
            )}
            {canCreatePe && (
                <Button asChild size="sm">
                    <Link href="/pe/baru">
                        <Plus className="size-3.5" aria-hidden />
                        Formulir PE
                    </Link>
                </Button>
            )}
        </div>
    );

    if (activeTab === 'tugas') {
        const { rows, page, perPage, total } = await listPeTasks(
            actor,
            pageNum,
        );
        const late = rows.filter((t) => t.isLate).length;

        return (
            <PageBody>
                <PageHeader
                    title="Penyelidikan epidemiologi"
                    context={
                        <>
                            Tugas PE aktif (tenggat 72 jam sejak diterima).
                            {late > 0 && (
                                <span className="text-[var(--negative)]">
                                    {' '}
                                    {late} lewat tenggat di halaman ini.
                                </span>
                            )}
                        </>
                    }
                    aside={headerAside}
                >
                    {tabStrip}
                </PageHeader>
                <PageContent>
                    <AccessDeniedBanner code={sp.error} />
                    <Panel title={`${total} tugas aktif`}>
                        <DataTable<TaskRow>
                            rows={rows}
                            empty="Belum ada tugas PE yang ditugaskan."
                            caption="Tugas penyelidikan epidemiologi"
                            columns={[
                                {
                                    key: 'report',
                                    header: 'Laporan',
                                    cell: (t) => (
                                        <Link
                                            href={`/laporan/${t.reportRSId}`}
                                            className="font-mono text-[13px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                        >
                                            {t.reportNumber}
                                        </Link>
                                    ),
                                },
                                {
                                    key: 'officer',
                                    header: 'Petugas',
                                    cell: (t) => t.assignedToName ?? <Dash />,
                                },
                                {
                                    key: 'priority',
                                    header: 'Prioritas',
                                    cell: (t) => (
                                        <StatusText
                                            tone={
                                                t.priority === 'CRITICAL'
                                                    ? 'bad'
                                                    : t.priority === 'HIGH'
                                                      ? 'warn'
                                                      : 'neutral'
                                            }
                                        >
                                            {PRIORITY_LABEL[t.priority] ??
                                                t.priority}
                                        </StatusText>
                                    ),
                                },
                                {
                                    key: 'due',
                                    header: 'Tenggat',
                                    align: 'right',
                                    cell: (t) => (
                                        <StatusText
                                            tone={t.isLate ? 'bad' : 'neutral'}
                                        >
                                            {formatDate(t.dueDate)}
                                            {t.isLate && ' · lewat'}
                                        </StatusText>
                                    ),
                                },
                                {
                                    key: 'status',
                                    header: 'Status',
                                    cell: (t) => (
                                        <div className="flex flex-col gap-0.5">
                                            <StatusText
                                                tone={
                                                    t.status === 'COMPLETED'
                                                        ? 'good'
                                                        : t.status === 'OVERDUE'
                                                          ? 'bad'
                                                          : 'warn'
                                                }
                                            >
                                                {TASK_STATUS_LABEL[t.status] ??
                                                    t.status}
                                            </StatusText>
                                            {t.notes && (
                                                <span className="line-clamp-1 text-[11px] text-muted-foreground">
                                                    {t.notes}
                                                </span>
                                            )}
                                        </div>
                                    ),
                                },
                                {
                                    key: 'action',
                                    header: 'Aksi',
                                    align: 'right',
                                    cell: (t) => {
                                        if (
                                            t.rawStatus ===
                                                'ASSIGNED_ACCEPTED' ||
                                            t.rawStatus === 'PE_IN_PROGRESS'
                                        ) {
                                            return (
                                                <Link
                                                    href={`/pe/baru?reportId=${t.reportRSId}`}
                                                    className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11.5px] font-medium text-white shadow-2xs hover:opacity-90"
                                                >
                                                    Isi Form PE
                                                </Link>
                                            );
                                        }
                                        return (
                                            <Link
                                                href={`/laporan/${t.reportRSId}`}
                                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-[var(--raised)]"
                                            >
                                                {t.rawStatus === 'ASSIGNED'
                                                    ? 'Tinjau'
                                                    : 'Detail'}
                                            </Link>
                                        );
                                    },
                                },
                            ]}
                        />
                        <Pager
                            info={{ page, perPage, total }}
                            label="tugas"
                            buildHref={(n) =>
                                n > 1
                                    ? `/pe?tab=tugas&page=${n}`
                                    : '/pe?tab=tugas'
                            }
                        />
                    </Panel>
                </PageContent>
            </PageBody>
        );
    }

    if (activeTab === 'verifikasi') {
        const { rows, page, perPage, total } = await listPendingVerifications(
            pageNum,
            25,
        );
        const officersByPkm = await listPuskesmasWaOfficers(
            rows
                .map((r) => r.puskesmasId)
                .filter((id): id is string => Boolean(id)),
        );

        return (
            <PageBody>
                <PageHeader
                    title="Penyelidikan epidemiologi"
                    context={`${total} laporan selesai PE menunggu keputusan verifikasi Dinkes.`}
                    aside={headerAside}
                >
                    {tabStrip}
                </PageHeader>
                <PageContent>
                    <Panel title="Antrean Verifikasi PE">
                        <DataTable<VerificationRow>
                            rows={rows}
                            empty="Tidak ada laporan PE yang menunggu verifikasi saat ini."
                            caption="Antrian verifikasi laporan hasil PE"
                            minWidth={1050}
                            columns={[
                                {
                                    key: 'number',
                                    header: 'No. laporan',
                                    cell: (r) => (
                                        <div className="space-y-0.5">
                                            <Link
                                                href={`/laporan/${r.id}`}
                                                className="font-mono text-[13px] font-medium text-[var(--accent)] tabular-nums underline-offset-4 hover:underline"
                                            >
                                                {r.reportNumber}
                                            </Link>
                                            <p className="text-[11px] text-muted-foreground">
                                                {formatDate(r.createdAt)}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'case',
                                    header: 'Diagnosis / Wilayah',
                                    cell: (r) => (
                                        <div className="space-y-0.5">
                                            <p className="font-medium text-foreground">
                                                {CASE_TYPE_LABEL[r.caseType] ??
                                                    r.caseType}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {r.kelurahan ?? <Dash />}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'officer',
                                    header: 'Petugas & Tgl PE',
                                    cell: (r) => (
                                        <div className="space-y-0.5">
                                            <p className="font-medium text-foreground">
                                                {r.officerName || '-'}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                {r.peDate
                                                    ? formatDate(r.peDate)
                                                    : '-'}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'ento',
                                    header: 'Hasil ABJ & Jentik',
                                    cell: (r) => {
                                        const abjNum = r.abj
                                            ? Number(r.abj)
                                            : null;
                                        const isAbjSafe =
                                            abjNum !== null && abjNum >= 95;
                                        return (
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-1.5">
                                                    <span
                                                        className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                                            isAbjSafe
                                                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-300'
                                                                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20 dark:bg-rose-950/40 dark:text-rose-300'
                                                        }`}
                                                    >
                                                        ABJ:{' '}
                                                        {r.abj
                                                            ? `${r.abj}%`
                                                            : '-'}
                                                    </span>
                                                </div>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    HI:{' '}
                                                    {r.houseIndex
                                                        ? `${r.houseIndex}%`
                                                        : '-'}{' '}
                                                    | CI:{' '}
                                                    {r.containerIndex
                                                        ? `${r.containerIndex}%`
                                                        : '-'}
                                                </p>
                                            </div>
                                        );
                                    },
                                },
                                {
                                    key: 'fogging',
                                    header: 'Rekomendasi Fogging',
                                    cell: (r) => (
                                        <span
                                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                                r.foggingRecommended
                                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                                    : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                                            }`}
                                        >
                                            {r.foggingRecommended
                                                ? 'Perlu Fogging'
                                                : 'Tidak Perlu'}
                                        </span>
                                    ),
                                },
                                {
                                    key: 'full_pe',
                                    header: 'Hasil PE Full',
                                    cell: (r) =>
                                        r.peId ? (
                                            <Link
                                                href={`/pe/${r.peId}`}
                                                target="_blank"
                                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                                            >
                                                <FileText className="h-3.5 w-3.5" />
                                                Detail PE
                                                <ExternalLink className="h-3 w-3" />
                                            </Link>
                                        ) : (
                                            <Dash />
                                        ),
                                },
                                {
                                    key: 'act',
                                    header: 'Keputusan',
                                    cell: (r) => (
                                        <VerifyControl
                                            reportId={r.id}
                                            reportNumber={r.reportNumber}
                                            kelurahan={r.kelurahan}
                                            institutionId={r.institutionId}
                                            puskesmasId={r.puskesmasId}
                                            puskesmasName={r.puskesmasName}
                                            puskesmasOfficers={
                                                r.puskesmasId
                                                    ? (officersByPkm[
                                                          r.puskesmasId
                                                      ] ?? [])
                                                    : []
                                            }
                                            actorRole={actor.role}
                                            actorInstitutionId={
                                                actor.institutionId
                                            }
                                            canSendWa={
                                                canSendManualWa(
                                                    actor,
                                                    'pe:update',
                                                ) ||
                                                canSendManualWa(
                                                    actor,
                                                    'dbd:update',
                                                )
                                            }
                                            peSummary={{
                                                peId: r.peId,
                                                officerName: r.officerName,
                                                peDate: r.peDate,
                                                abj: r.abj,
                                                houseIndex: r.houseIndex,
                                                containerIndex:
                                                    r.containerIndex,
                                                transmissionRisk:
                                                    r.transmissionRisk,
                                                foggingRecommended:
                                                    r.foggingRecommended,
                                                conclusion: r.conclusion,
                                            }}
                                        />
                                    ),
                                },
                            ]}
                        />
                        <Pager
                            info={{ page, perPage, total }}
                            buildHref={(p) => `/pe?tab=verifikasi&page=${p}`}
                            label="laporan"
                        />
                    </Panel>
                </PageContent>
            </PageBody>
        );
    }

    if (activeTab === 'analitik') {
        const stats = await peOfficerStats(actor);
        const ranked: OfficerRow[] = stats.map((s) => ({
            id: s.officer,
            officer: s.officer,
            reports: s.reports,
            meanHi: s.meanHi,
            meanCi: s.meanCi,
        }));
        const totalReports = stats.reduce((a, s) => a + s.reports, 0);
        const avgPerOfficer =
            stats.length > 0 ? (totalReports / stats.length).toFixed(1) : '0';

        return (
            <PageBody>
                <PageHeader
                    title="Penyelidikan epidemiologi"
                    context={`Rekapitulasi kinerja ${stats.length} petugas surveilans lapangan dan indeks jentik (HI/CI).`}
                    aside={headerAside}
                >
                    {tabStrip}
                </PageHeader>
                <PageContent className="space-y-6">
                    <StatRow className="grid-cols-2 gap-3.5 md:grid-cols-3">
                        <Stat
                            label="Total Berkas PE Selesai"
                            value={formatNumber(totalReports)}
                            hint="Penyelidikan tuntas diverifikasi"
                            icon={ClipboardCheck}
                            signal="good"
                        />
                        <Stat
                            label="Petugas Lapangan Aktif"
                            value={formatNumber(stats.length)}
                            hint="Puskesmas & Dinkes"
                            icon={Users}
                        />
                        <Stat
                            label="Rata-rata Beban Tugas"
                            value={avgPerOfficer}
                            unit="berkas/petugas"
                            hint="Distribusi penugasan"
                            icon={BarChart2}
                        />
                    </StatRow>

                    <Panel
                        title="Beban & Kinerja per Petugas Lapangan"
                        subtitle="Daftar rekapitulasi jumlah laporan PE, rata-rata House Index (HI), dan Container Index (CI)"
                    >
                        <DataTable<OfficerRow>
                            rows={ranked}
                            empty="Belum ada laporan PE pada periode ini."
                            caption="Beban laporan per petugas"
                            columns={[
                                {
                                    key: 'officer',
                                    header: 'Nama Petugas',
                                    cell: (o) => (
                                        <span className="font-medium text-foreground">
                                            {o.officer}
                                        </span>
                                    ),
                                },
                                {
                                    key: 'n',
                                    header: 'Laporan Dituntaskan',
                                    align: 'right',
                                    cell: (o) => (
                                        <span className="font-semibold text-foreground">
                                            {formatNumber(o.reports)}
                                        </span>
                                    ),
                                },
                                {
                                    key: 'hi',
                                    header: 'Rata-rata HI (%)',
                                    align: 'right',
                                    cell: (o) =>
                                        o.meanHi ? (
                                            <span className="font-mono text-[13px]">
                                                {o.meanHi}%
                                            </span>
                                        ) : (
                                            <Dash />
                                        ),
                                },
                                {
                                    key: 'ci',
                                    header: 'Rata-rata CI (%)',
                                    align: 'right',
                                    cell: (o) =>
                                        o.meanCi ? (
                                            <span className="font-mono text-[13px]">
                                                {o.meanCi}%
                                            </span>
                                        ) : (
                                            <Dash />
                                        ),
                                },
                            ]}
                        />
                    </Panel>
                </PageContent>
            </PageBody>
        );
    }

    const filters: PeListFilters = {
        q: sp.q?.trim() || undefined,
        kecamatan: sp.kecamatan?.trim() || undefined,
        kelurahan: sp.kelurahan?.trim() || undefined,
        puskesmasId: isDinkesOrAdmin
            ? sp.puskesmasId?.trim() || undefined
            : undefined,
        status: sp.status?.trim() || undefined,
        fogging:
            sp.fogging === 'YA' || sp.fogging === 'TIDAK'
                ? sp.fogging
                : undefined,
    };

    const [
        { rows, page, perPage, total, summary },
        wilayahHierarchy,
        puskesmasOptions,
    ] = await Promise.all([
        listReportsPE(actor, pageNum, undefined, filters),
        getWilayahHierarchy(actor),
        isDinkesOrAdmin
            ? getDb()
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
    ]);

    const hasActiveFilter = Boolean(
        filters.q ||
        filters.kecamatan ||
        filters.kelurahan ||
        filters.puskesmasId ||
        filters.status ||
        filters.fogging,
    );

    const buildPageHref = (n: number) => {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.kecamatan) params.set('kecamatan', filters.kecamatan);
        if (filters.kelurahan) params.set('kelurahan', filters.kelurahan);
        if (filters.puskesmasId) params.set('puskesmasId', filters.puskesmasId);
        if (filters.status) params.set('status', filters.status);
        if (filters.fogging) params.set('fogging', filters.fogging);
        if (n > 1) params.set('page', String(n));
        const qs = params.toString();
        return qs ? `/pe?${qs}` : '/pe';
    };

    return (
        <PageBody>
            <PageHeader
                title="Penyelidikan epidemiologi"
                context="Laporan PE, tugas lapangan, verifikasi, dan kustomisasi surat di wilayah kerja Anda."
                aside={headerAside}
            >
                {tabStrip}
            </PageHeader>

            <PageContent>
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Laporan PE"
                        value={total}
                        signal="neutral"
                        hint={
                            hasActiveFilter
                                ? 'Sesuai filter aktif'
                                : 'Data tersimpan di sistem'
                        }
                        icon={ClipboardCheck}
                    />
                    <Stat
                        label="Terverifikasi Dinkes"
                        value={summary.verifiedCount}
                        signal="good"
                        hint="Investigasi tuntas"
                        icon={CheckCircle2}
                    />
                    <Stat
                        label="Menunggu Verifikasi"
                        value={summary.pendingCount}
                        signal={summary.pendingCount > 0 ? 'warn' : 'good'}
                        hint={
                            summary.pendingCount > 0
                                ? 'Perlu tindakan verifikator'
                                : 'Nol antrian verifikasi'
                        }
                        icon={Clock}
                    />
                    <Stat
                        label="Perlu Revisi / Ditolak"
                        value={summary.rejectedCount}
                        signal={summary.rejectedCount > 0 ? 'bad' : 'neutral'}
                        hint={
                            summary.rejectedCount > 0
                                ? 'Perbaiki temuan lapangan'
                                : 'Nol laporan ditolak'
                        }
                        icon={AlertTriangle}
                    />
                </StatRow>

                <PeFilterBar
                    filters={filters}
                    kelurahanOptions={wilayahHierarchy.kelurahanList}
                    puskesmasOptions={puskesmasOptions}
                    showPuskesmasFilter={isDinkesOrAdmin}
                />

                <Panel title={`${total} laporan PE`}>
                    <DataTable<PeRow>
                        rows={rows}
                        compact
                        minWidth={680}
                        empty={
                            hasActiveFilter
                                ? 'Tidak ada laporan PE yang cocok dengan filter wilayah/status saat ini.'
                                : 'Belum ada laporan PE di wilayah Anda.'
                        }
                        caption="Daftar laporan penyelidikan epidemiologi"
                        columns={[
                            {
                                key: 'report',
                                header: 'Laporan RS',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <Link
                                        href={`/laporan/${r.reportRSId}`}
                                        className="font-mono text-[13px] font-medium whitespace-nowrap text-[var(--accent)] underline-offset-4 hover:underline"
                                    >
                                        {r.reportNumber}
                                    </Link>
                                ),
                            },
                            {
                                key: 'date',
                                header: 'Tgl PE',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <span className="whitespace-nowrap text-muted-foreground">
                                        {formatDate(r.peDate)}
                                    </span>
                                ),
                            },
                            {
                                key: 'officer',
                                header: 'Petugas & Wilayah',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="max-w-[120px]">
                                        <div className="truncate font-medium text-foreground">
                                            {r.officerName}
                                        </div>
                                        {(r.kelurahan || r.kecamatan) && (
                                            <div className="truncate text-[11px] text-muted-foreground">
                                                {[
                                                    r.kelurahan
                                                        ? `Kel. ${r.kelurahan}`
                                                        : null,
                                                    r.kecamatan
                                                        ? `Kec. ${r.kecamatan}`
                                                        : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ')}
                                            </div>
                                        )}
                                        {r.institutionName && (
                                            <div className="truncate text-[10.5px] text-muted-foreground/80">
                                                {r.institutionName}
                                            </div>
                                        )}
                                    </div>
                                ),
                            },
                            {
                                key: 'abj',
                                header: 'ABJ',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => {
                                    if (!r.abj) return <Dash />;
                                    const val = Number(r.abj);
                                    return (
                                        <span
                                            className={`font-mono text-[12.5px] font-semibold whitespace-nowrap tabular-nums ${
                                                val >= 95
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : 'text-rose-600 dark:text-rose-400'
                                            }`}
                                        >
                                            {val.toFixed(1)}%
                                        </span>
                                    );
                                },
                            },
                            {
                                key: 'hici',
                                header: 'HI / CI',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                sortBy: (r) =>
                                    r.houseIndex ? Number(r.houseIndex) : null,
                                cell: (r) => {
                                    if (
                                        r.houseIndex === null &&
                                        r.containerIndex === null
                                    ) {
                                        return <Dash />;
                                    }
                                    const hiStr =
                                        r.houseIndex !== null
                                            ? Number(r.houseIndex).toFixed(2)
                                            : '-';
                                    const ciStr =
                                        r.containerIndex !== null
                                            ? Number(r.containerIndex).toFixed(
                                                  2,
                                              )
                                            : '-';
                                    return (
                                        <span className="font-mono text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                                            {hiStr} / {ciStr}
                                        </span>
                                    );
                                },
                            },
                            {
                                key: 'risk',
                                header: 'Fogging',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <span
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                            r.foggingRecommended
                                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                                        }`}
                                    >
                                        {r.foggingRecommended
                                            ? 'Positif Fogging'
                                            : 'Bebas Jentik'}
                                    </span>
                                ),
                            },
                            {
                                key: 'status',
                                header: 'Status',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <StatusText
                                        tone={
                                            r.status === 'VERIFIED'
                                                ? 'good'
                                                : r.status === 'REJECTED'
                                                  ? 'bad'
                                                  : r.status === 'SUBMITTED'
                                                    ? 'warn'
                                                    : 'neutral'
                                        }
                                    >
                                        {PE_STATUS_LABEL[r.status] ?? r.status}
                                    </StatusText>
                                ),
                            },
                            {
                                key: 'export',
                                header: 'Export',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                                        <a
                                            href={`/api/pdf/pe-lengkap/${r.reportRSId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Unduh Form PE Lengkap (PDF)"
                                            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] font-medium whitespace-nowrap text-foreground transition-colors hover:bg-[var(--raised)]"
                                        >
                                            <FileDown
                                                className="size-3 shrink-0 text-[var(--accent)]"
                                                aria-hidden
                                            />
                                            PDF
                                        </a>
                                        <a
                                            href={`/api/export/pe/${r.reportRSId}/excel`}
                                            download
                                            title="Unduh Data PE (Excel)"
                                            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] font-medium whitespace-nowrap text-foreground transition-colors hover:bg-[var(--raised)]"
                                        >
                                            <FileDown
                                                className="size-3 shrink-0"
                                                aria-hidden
                                            />
                                            Excel
                                        </a>
                                    </div>
                                ),
                            },
                            {
                                key: 'actions',
                                header: 'Aksi',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="flex items-center justify-end">
                                        <PeActionToolbar
                                            peId={r.id}
                                            reportNumber={r.reportNumber}
                                            showDetail={true}
                                            compactLabels={true}
                                            canManage={
                                                canUpdatePe &&
                                                canManagePeRow({
                                                    actorRole: actor.role,
                                                    actorInstitutionId:
                                                        actor.institutionId,
                                                    peInstitutionId:
                                                        r.institutionId,
                                                    peStatus: r.status,
                                                    reportStatus:
                                                        r.reportStatus,
                                                })
                                            }
                                        />
                                    </div>
                                ),
                            },
                        ]}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        label="laporan"
                        buildHref={buildPageHref}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
