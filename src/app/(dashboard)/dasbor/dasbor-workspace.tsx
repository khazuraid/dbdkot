'use client';

import {
    AlertCircle,
    ArrowRight,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Droplets,
    FileSpreadsheet,
    Flame,
    LayoutPanelLeft,
    Map as MapIcon,
    Package,
    Plus,
    Radar,
    Search,
    ShieldAlert,
    ShieldCheck,
    Stethoscope,
    Syringe,
    X,
} from 'lucide-react';
import Link from 'next/link';
import { parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { useState, useTransition } from 'react';
import { AnnouncementBoard } from '@/components/dasbor/announcement-board';
import { DailySeriesChart } from '@/components/reports/daily-series-chart';
import { FacilityMapPanel } from '@/components/reports/facility-map-panel';
import { ReportDossierContent } from '@/components/reports/report-split-view';
import { ReportTable } from '@/components/reports/report-table';
import { SlaCountdown } from '@/components/reports/sla-countdown';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { SpringSheet } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import {
    ResizableHandle,
    ResizablePanel,
    ResizablePanelGroup,
} from '@/components/ui/resizable';
import type { DashboardAbjSummary } from '@/lib/domain/abj';
import {
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
    canCreateAbjSurvey,
} from '@/lib/domain/abj-labels';
import type { AnnouncementItem } from '@/lib/domain/announcement-contracts';
import type { GhprListRow } from '@/lib/domain/ghpr';
import {
    GHPR_ANIMAL_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_NEED_ACTION_STATUSES,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
} from '@/lib/domain/ghpr-labels';
import type {
    CaseGeoPoint,
    FacilityPoint,
    KelurahanZone,
} from '@/lib/domain/map-data';
import type { PaghbtbListItem } from '@/lib/domain/paghbtb';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_NEED_ACTION_STATUSES,
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
} from '@/lib/domain/paghbtb-labels';
import type { ReportDetail } from '@/lib/domain/report-detail';
import {
    CASE_TYPE_LABEL,
    type ReportListRow,
    type ReportStatus,
    STATUS_LABEL,
    STATUS_TONE,
} from '@/lib/domain/report-labels';
import { formatDate, formatNumber } from '@/lib/format';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

export type DasborView = 'workspace' | 'ghpr' | 'paghbtb' | 'map';
export type DasborQueue =
    'all' | 'overdue' | 'kdrs' | 'pe' | 'fogging' | 'cluster';
export type GhprDashFilter = 'all' | 'action' | 'obs' | 'kat3';
export type PaghbtbDashFilter = 'all' | 'action' | 'severe' | 'antivenom';

export type PaghbtbDashboardData = {
    stats: {
        total: number;
        needAction: number;
        severeCases: number;
        antivenomGiven: number;
        totalSabuVials: number;
        crossBorderPending: number;
        deaths: number;
        verifiedOrClosed: number;
    };
    recentRows: PaghbtbListItem[];
    sabuStockSummary: {
        totalSabuStock: number;
        lowStockCount: number;
        expiringOrExpiredCount: number;
    } | null;
};

export type LeptoDashboardData = {
    stats: {
        total: number;
        active: number;
        needAction: number;
        klb: number;
        died: number;
        confirmed: number;
    };
};

export type GhprDashboardData = {
    stats: {
        total: number;
        needAction: number;
        observing14d: number;
        highRiskOrKat3: number;
        klbAlertCount: number;
        crossBorderOrRejected: number;
    };
    recentRows: GhprListRow[];
    serumSummary: {
        totalSarStock: number;
        totalVarStock: number;
        lowStockCount: number;
        expiringOrExpiredCount: number;
    } | null;
};

export type DasborWorkspaceProps = {
    role: Role;
    periodLabel: string;
    view: DasborView;
    queue: DasborQueue;
    searchQuery: string;
    counts: {
        total: number;
        needAction: number;
        verifiedThisMonth: number;
        slaOverdue: number;
    };
    queues: {
        submitted: number;
        assigned: number;
        peActive: number;
        peCompleted: number;
        crossBorderPending: number;
        foggingRequired: number;
        clusteredActive: number;
    };
    reports: {
        rows: ReportListRow[];
        total: number;
        page: number;
        perPage: number;
    };
    selectedDetail: ReportDetail | null;
    series: { day: string; n: number }[];
    uncoveredCount: number;
    mapData: {
        points: FacilityPoint[];
        zones: KelurahanZone[];
        cases: CaseGeoPoint[];
    } | null;
    abjSummary?: DashboardAbjSummary | null;
    ghprDashboard?: GhprDashboardData | null;
    paghbtbDashboard?: PaghbtbDashboardData | null;
    leptoDashboard?: LeptoDashboardData | null;
    announcements?: AnnouncementItem[];
    isReadOnly?: boolean;
    canExport?: boolean;
    canCreateDbd?: boolean;
    canCreateGhpr?: boolean;
    canCreatePaghbtb?: boolean;
    canVerifyPe?: boolean;
    canManageAnnouncements?: boolean;
};

type SlaUrgency = 'overdue' | 'warn' | 'ok' | 'none';

function getRowSlaUrgency(row: ReportListRow, nowMs: number): SlaUrgency {
    let deadlineMs: number | null = null;
    if (row.status === 'ASSIGNED') {
        deadlineMs =
            new Date(row.assignedAt ?? row.createdAt).getTime() +
            24 * 3_600_000;
    } else if (
        row.status === 'ASSIGNED_ACCEPTED' ||
        row.status === 'PE_IN_PROGRESS'
    ) {
        deadlineMs =
            new Date(row.acceptedAt ?? row.createdAt).getTime() +
            72 * 3_600_000;
    }
    if (!deadlineMs) return 'none';
    const diff = deadlineMs - nowMs;
    if (diff < 0) return 'overdue';
    if (diff < 6 * 3_600_000) return 'warn';
    return 'ok';
}

const SLA_RIBBON: Record<SlaUrgency, string> = {
    overdue: 'border-l-2 border-l-[var(--negative)]',
    warn: 'border-l-2 border-l-[var(--warning)]',
    ok: 'border-l-2 border-l-[var(--accent)]',
    none: 'border-l-2 border-l-transparent',
};

const QUEUE_LABEL: Record<DasborQueue, string> = {
    all: 'Semua kasus',
    overdue: 'Lewat batas SLA',
    kdrs: 'Perlu tindakan / KDRS <24j',
    pe: 'PE 72 jam',
    fogging: 'Fogging 2 siklus',
    cluster: 'Klaster 100 m',
};

function primaryCtaForRole(role: Role): { href: string; label: string } {
    if (role === 'RUMAH_SAKIT')
        return { href: '/laporan/baru', label: 'Input KDRS' };
    if (role === 'PUSKESMAS')
        return { href: '/pe?tab=tugas', label: 'Antrean PE' };
    if (role === 'DINKES')
        return { href: '/pe?tab=verifikasi', label: 'Verifikasi PE' };
    return { href: '/admin/pengguna', label: 'Kelola Pengguna' };
}

function isSlaActiveStatus(status: ReportStatus): boolean {
    return (
        status === 'ASSIGNED' ||
        status === 'ASSIGNED_ACCEPTED' ||
        status === 'PE_IN_PROGRESS'
    );
}

export function DasborWorkspace({
    role,
    periodLabel,
    view,
    queue,
    searchQuery,
    counts,
    queues,
    reports,
    selectedDetail,
    series,
    uncoveredCount,
    mapData,
    abjSummary = null,
    ghprDashboard = null,
    paghbtbDashboard = null,
    leptoDashboard = null,
    announcements = [],
    isReadOnly = false,
    canExport = true,
    canCreateDbd = true,
    canCreateGhpr = true,
    canCreatePaghbtb = true,
    canVerifyPe = true,
    canManageAnnouncements,
}: DasborWorkspaceProps) {
    const [isPending, startTransition] = useTransition();
    const [draftSearch, setDraftSearch] = useState(searchQuery);
    const [ghprFilter, setGhprFilter] = useState<GhprDashFilter>('all');
    const [ghprSearch, setGhprSearch] = useState('');
    const [paghbtbFilter, setPaghbtbFilter] =
        useState<PaghbtbDashFilter>('all');
    const [paghbtbSearch, setPaghbtbSearch] = useState('');
    const [nowMs] = useState(() => Date.now());
    const [filters, setFilters] = useQueryStates(
        {
            view: parseAsString.withDefault('workspace'),
            queue: parseAsString.withDefault('all'),
            q: parseAsString.withDefault(''),
            selected: parseAsString.withDefault(''),
            page: parseAsInteger.withDefault(1),
        },
        {
            shallow: false,
            history: 'replace',
        },
    );

    const isRs = role === 'RUMAH_SAKIT';
    const hasGhpr = Boolean(ghprDashboard);
    const hasPaghbtb = Boolean(paghbtbDashboard);
    const resolvedViewParam = filters.view || view;
    const activeView: DasborView =
        hasPaghbtb && resolvedViewParam === 'paghbtb'
            ? 'paghbtb'
            : hasGhpr && resolvedViewParam === 'ghpr'
              ? 'ghpr'
              : !isRs && resolvedViewParam === 'map'
                ? 'map'
                : 'workspace';
    const activeQueue = (filters.queue || queue || 'all') as DasborQueue;
    const selectedId = filters.selected || selectedDetail?.id || '';
    const cta = isReadOnly
        ? { href: '/laporan/rekap', label: 'Rekap & Ekspor' }
        : role === 'RUMAH_SAKIT' && !canCreateDbd
          ? { href: '/laporan', label: 'Daftar KDRS' }
          : role === 'DINKES' && !canVerifyPe
            ? { href: '/pe', label: 'Daftar PE' }
            : primaryCtaForRole(role);
    const ghprCta =
        role === 'DINKES' || !canCreateGhpr || isReadOnly
            ? { href: '/ghpr/rekap', label: 'Rekap GHPR' }
            : { href: '/ghpr/baru', label: 'Lapor GHPR' };
    const paghbtbCta =
        role === 'DINKES' || !canCreatePaghbtb || isReadOnly
            ? { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' }
            : { href: '/paghbtb/baru', label: 'Lapor PAGHBTB' };
    const totalPages = Math.max(1, Math.ceil(reports.total / reports.perPage));

    const paghbtbFilteredRows = (paghbtbDashboard?.recentRows ?? []).filter(
        (r) => {
            if (paghbtbFilter === 'action') {
                const actionList = PAGHBTB_NEED_ACTION_STATUSES[role] ?? [
                    'ASSIGNED',
                    'SUBMITTED',
                ];
                if (!actionList.includes(r.status)) return false;
            } else if (paghbtbFilter === 'severe') {
                if (!r.isSevereAlert) return false;
            } else if (paghbtbFilter === 'antivenom') {
                if (!r.antivenomGiven) return false;
            }
            const qNorm = paghbtbSearch.trim().toLowerCase();
            if (!qNorm) return true;
            return (
                r.reportNumber.toLowerCase().includes(qNorm) ||
                r.patientName.toLowerCase().includes(qNorm) ||
                (r.kelurahan ?? '').toLowerCase().includes(qNorm) ||
                (r.kecamatan ?? '').toLowerCase().includes(qNorm) ||
                getPaghbtbAgentLabel(r.agentType).toLowerCase().includes(qNorm)
            );
        },
    );

    const ghprFilteredRows = (ghprDashboard?.recentRows ?? []).filter((r) => {
        if (ghprFilter === 'action') {
            const actionList = GHPR_NEED_ACTION_STATUSES[role] ?? [
                'ASSIGNED',
                'SUBMITTED',
            ];
            if (!actionList.includes(r.status)) return false;
        } else if (ghprFilter === 'obs') {
            if (r.observationResult !== 'OBSERVING') return false;
        } else if (ghprFilter === 'kat3') {
            if (r.exposureCategory !== 'KATEGORI_3' && !r.isHighRiskWound) {
                return false;
            }
        }
        const qNorm = ghprSearch.trim().toLowerCase();
        if (!qNorm) return true;
        return (
            r.reportNumber.toLowerCase().includes(qNorm) ||
            r.patientName.toLowerCase().includes(qNorm) ||
            (r.kelurahan ?? '').toLowerCase().includes(qNorm) ||
            (r.kecamatan ?? '').toLowerCase().includes(qNorm)
        );
    });

    function updateQuery(
        patch: Partial<{
            view: string;
            queue: string;
            q: string;
            selected: string;
            page: number;
        }>,
    ) {
        startTransition(() => {
            void setFilters(patch);
        });
    }

    function toggleQueue(target: DasborQueue) {
        const next = activeQueue === target ? 'all' : target;
        updateQuery({ queue: next, page: 1 });
    }

    function selectReport(id: string) {
        updateQuery({ selected: id === selectedId ? '' : id });
    }

    function clearSelection() {
        updateQuery({ selected: '' });
    }

    function handleSearchSubmit(e: React.FormEvent) {
        e.preventDefault();
        updateQuery({ q: draftSearch.trim(), page: 1 });
    }

    const kpiItems: Array<{
        key: DasborQueue;
        label: string;
        value: number;
        meta: string;
        icon: typeof ShieldAlert;
        accentTone?: 'negative' | 'warning' | 'accent';
    }> = [
        {
            key: 'kdrs',
            label: 'Perlu Tindakan / KDRS <24j',
            value: counts.needAction,
            meta:
                counts.slaOverdue > 0
                    ? `${formatNumber(counts.slaOverdue)} lewat SLA`
                    : `${formatNumber(queues.assigned)} tunggu Puskesmas`,
            icon: ShieldAlert,
            accentTone: counts.slaOverdue > 0 ? 'negative' : 'accent',
        },
        {
            key: 'pe',
            label: 'PE 72 Jam',
            value: queues.peActive + queues.peCompleted,
            meta: `${formatNumber(queues.peActive)} aktif · ${formatNumber(queues.peCompleted)} tunggu verifikasi`,
            icon: Stethoscope,
            accentTone: 'accent',
        },
        {
            key: 'fogging',
            label: 'Fogging 2 Siklus',
            value: queues.foggingRequired,
            meta: 'Wajib & siklus 1–2 berjalan',
            icon: Flame,
            accentTone: queues.foggingRequired > 0 ? 'warning' : 'accent',
        },
        {
            key: 'cluster',
            label: 'Klaster 100 m',
            value: queues.clusteredActive,
            meta: 'Kasus aktif dalam radius fokus',
            icon: Radar,
            accentTone: queues.clusteredActive > 0 ? 'negative' : 'accent',
        },
    ];

    const queueListContent = (
        <div className="flex h-full flex-col bg-[var(--surface)]">
            <div className="space-y-2 border-b border-[var(--border)] p-3">
                <form
                    onSubmit={handleSearchSubmit}
                    className="flex items-center gap-2"
                >
                    <div className="relative min-w-0 flex-1">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            strokeWidth={1.5}
                            aria-hidden
                        />
                        <Input
                            value={draftSearch}
                            onChange={(e) => setDraftSearch(e.target.value)}
                            placeholder="Cari no. laporan atau kelurahan..."
                            aria-label="Cari nomor laporan atau kelurahan"
                            className="h-9 pl-8 text-[13px]"
                        />
                    </div>
                    {filters.q ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setDraftSearch('');
                                updateQuery({ q: '', page: 1 });
                            }}
                            className="h-9 px-2 text-[12px]"
                        >
                            Reset
                        </Button>
                    ) : null}
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-1.5">
                        <span className="font-medium text-foreground">
                            {QUEUE_LABEL[activeQueue]}
                        </span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                            ({formatNumber(reports.total)})
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        {counts.slaOverdue > 0 ? (
                            <button
                                type="button"
                                aria-pressed={activeQueue === 'overdue'}
                                onClick={() => toggleQueue('overdue')}
                                className={cn(
                                    'inline-flex h-6 cursor-pointer items-center gap-1 rounded-[6px] border px-2 font-mono text-[11px] font-medium tabular-nums transition-[background-color,color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                    activeQueue === 'overdue'
                                        ? 'border-[var(--negative)] bg-[var(--negative)] text-white'
                                        : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                )}
                            >
                                Lewat SLA: {formatNumber(counts.slaOverdue)}
                            </button>
                        ) : null}
                        {activeQueue !== 'all' ? (
                            <button
                                type="button"
                                onClick={() =>
                                    updateQuery({ queue: 'all', page: 1 })
                                }
                                className="cursor-pointer text-[12px] text-[var(--accent)] hover:underline"
                            >
                                Tampilkan semua
                            </button>
                        ) : null}
                    </div>
                </div>
            </div>

            <div
                className={cn(
                    'min-h-0 flex-1 divide-y divide-[var(--rule)] overflow-y-auto transition-[opacity,filter] duration-150 ease-out lg:overscroll-contain',
                    isPending ? 'opacity-70 blur-[1px]' : 'blur-0 opacity-100',
                )}
            >
                {reports.rows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                        <p className="text-[13px] font-medium text-foreground">
                            Tidak ada kasus pada antrean ini
                        </p>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                            Ubah filter antrean atau kata kunci pencarian.
                        </p>
                    </div>
                ) : (
                    reports.rows.map((row) => {
                        const isSelected = selectedId === row.id;
                        const urgency = getRowSlaUrgency(row, nowMs);
                        return (
                            <button
                                key={row.id}
                                type="button"
                                onClick={() => selectReport(row.id)}
                                aria-pressed={isSelected}
                                className={cn(
                                    'group relative flex w-full cursor-pointer flex-col gap-1.5 px-3 py-3 text-left transition-[background-color,transform] duration-120 ease-[var(--ease-out)] active:scale-[0.992]',
                                    SLA_RIBBON[urgency],
                                    isSelected
                                        ? 'bg-[var(--active)]'
                                        : 'hover:bg-[var(--raised)]',
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className="truncate font-mono text-[13px] font-medium text-foreground tabular-nums">
                                            {row.reportNumber}
                                        </span>
                                        <span className="shrink-0 rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                                            {CASE_TYPE_LABEL[row.caseType] ??
                                                row.caseType}
                                        </span>
                                        {row.clusterId ? (
                                            <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[var(--pill-negative-bg)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--pill-negative-ink)]">
                                                100m
                                            </span>
                                        ) : null}
                                    </div>
                                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                        {formatDate(row.createdAt)}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-[12px] text-muted-foreground">
                                        {row.kelurahan
                                            ? `Kel. ${row.kelurahan}`
                                            : 'Kelurahan belum terpetakan'}
                                        {row.kecamatan
                                            ? ` · ${row.kecamatan}`
                                            : ''}
                                    </span>
                                    <StatusText
                                        tone={
                                            STATUS_TONE[row.status] ?? 'neutral'
                                        }
                                    >
                                        {STATUS_LABEL[row.status] ?? row.status}
                                    </StatusText>
                                </div>

                                {isSlaActiveStatus(row.status) ? (
                                    <div className="pt-0.5">
                                        <SlaCountdown
                                            status={row.status}
                                            assignedAt={row.assignedAt ?? null}
                                            acceptedAt={row.acceptedAt ?? null}
                                            createdAt={row.createdAt}
                                            compact
                                        />
                                    </div>
                                ) : null}
                            </button>
                        );
                    })
                )}
            </div>

            {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--ground)] px-3 py-2 text-[12px]">
                    <span className="font-mono text-muted-foreground tabular-nums">
                        Hal. {reports.page} / {totalPages}
                    </span>
                    <div className="flex items-center gap-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            disabled={reports.page <= 1}
                            aria-label="Halaman sebelumnya"
                            onClick={() =>
                                updateQuery({
                                    page: Math.max(1, reports.page - 1),
                                })
                            }
                        >
                            <ChevronLeft className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            disabled={reports.page >= totalPages}
                            aria-label="Halaman berikutnya"
                            onClick={() =>
                                updateQuery({
                                    page: Math.min(
                                        totalPages,
                                        reports.page + 1,
                                    ),
                                })
                            }
                        >
                            <ChevronRight className="size-3.5" aria-hidden />
                        </Button>
                    </div>
                </div>
            ) : null}
        </div>
    );

    const dossierEmptyState = (
        <div className="flex h-full min-h-[360px] flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex size-10 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] text-muted-foreground">
                <LayoutPanelLeft
                    className="size-4"
                    strokeWidth={1.5}
                    aria-hidden
                />
            </div>
            <p className="mt-3 text-[14px] font-medium text-foreground">
                Pilih kasus dari antrean untuk membuka dossier
            </p>
            <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted-foreground">
                Detail identitas pasien, hasil PE 72 jam, fogging 2 siklus, dan
                klaster 100 m hanya dimuat saat Anda memilih kasus (audit
                READ_PII tercatat per akses).
            </p>
        </div>
    );

    return (
        <div className="flex min-w-0 flex-1 flex-col">
            <header className="border-b border-[var(--border)] bg-[var(--surface)]/92 px-4 py-3 backdrop-blur-md md:sticky md:top-0 md:z-10 md:px-[var(--pad)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <div className="min-w-0">
                            <h1 className="text-[18px] leading-tight font-medium tracking-[-0.02em] text-foreground">
                                Dasbor surveilans
                            </h1>
                            <p className="text-[12px] text-muted-foreground">
                                {periodLabel} ·{' '}
                                <span className="font-mono tabular-nums">
                                    {formatNumber(counts.total)}
                                </span>{' '}
                                {ghprDashboard ? (
                                    <>
                                        DBD ·{' '}
                                        <span className="font-mono tabular-nums">
                                            {formatNumber(
                                                ghprDashboard.stats.total,
                                            )}
                                        </span>{' '}
                                        GHPR
                                        {paghbtbDashboard ? (
                                            <>
                                                {' '}
                                                ·{' '}
                                                <span className="font-mono tabular-nums">
                                                    {formatNumber(
                                                        paghbtbDashboard.stats
                                                            .total,
                                                    )}
                                                </span>{' '}
                                                PAGHBTB
                                            </>
                                        ) : null}
                                    </>
                                ) : paghbtbDashboard ? (
                                    <>
                                        DBD ·{' '}
                                        <span className="font-mono tabular-nums">
                                            {formatNumber(
                                                paghbtbDashboard.stats.total,
                                            )}
                                        </span>{' '}
                                        PAGHBTB
                                    </>
                                ) : (
                                    'kasus tercatat'
                                )}
                            </p>
                        </div>

                        {!isRs || hasGhpr || hasPaghbtb ? (
                            <div
                                role="tablist"
                                aria-label="Mode tampilan dasbor"
                                className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeView === 'workspace'}
                                    onClick={() =>
                                        updateQuery({ view: 'workspace' })
                                    }
                                    className={cn(
                                        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                        activeView === 'workspace'
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <LayoutPanelLeft
                                        className="size-3.5"
                                        strokeWidth={1.5}
                                        aria-hidden
                                    />
                                    {hasGhpr ? 'DBD' : 'Ruang Kerja'}
                                </button>
                                {ghprDashboard ? (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeView === 'ghpr'}
                                        onClick={() =>
                                            updateQuery({ view: 'ghpr' })
                                        }
                                        className={cn(
                                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            activeView === 'ghpr'
                                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <Syringe
                                            className="size-3.5 text-[var(--warning)]"
                                            strokeWidth={1.5}
                                            aria-hidden
                                        />
                                        GHPR (Rabies)
                                        {ghprDashboard.stats.needAction > 0 ? (
                                            <span className="py-0.2 rounded-full bg-[var(--pill-warning-bg)] px-1.5 font-mono text-[10.5px] text-[var(--pill-warning-ink)] tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.stats
                                                        .needAction,
                                                )}
                                            </span>
                                        ) : null}
                                    </button>
                                ) : null}
                                {paghbtbDashboard ? (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeView === 'paghbtb'}
                                        onClick={() =>
                                            updateQuery({ view: 'paghbtb' })
                                        }
                                        className={cn(
                                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            activeView === 'paghbtb'
                                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <ShieldAlert
                                            className="size-3.5 text-[var(--negative)]"
                                            strokeWidth={1.5}
                                            aria-hidden
                                        />
                                        PAGHBTB
                                        {paghbtbDashboard.stats.needAction >
                                        0 ? (
                                            <span className="py-0.2 rounded-full bg-[var(--pill-warning-bg)] px-1.5 font-mono text-[10.5px] text-[var(--pill-warning-ink)] tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard.stats
                                                        .needAction,
                                                )}
                                            </span>
                                        ) : null}
                                    </button>
                                ) : null}
                                {!isRs ? (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeView === 'map'}
                                        onClick={() =>
                                            updateQuery({ view: 'map' })
                                        }
                                        className={cn(
                                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            activeView === 'map'
                                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <MapIcon
                                            className="size-3.5"
                                            strokeWidth={1.5}
                                            aria-hidden
                                        />
                                        Peta Komando
                                    </button>
                                ) : null}
                            </div>
                        ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                        {activeView === 'ghpr' && ghprDashboard ? (
                            <>
                                {canExport ? (
                                    <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                    >
                                        <a href="/api/export/ghpr/excel">
                                            <FileSpreadsheet
                                                className="size-3.5 text-[var(--positive)]"
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                            <span className="hidden sm:inline">
                                                Rekap GHPR (.xlsx)
                                            </span>
                                            <span className="sm:hidden">
                                                GHPR .xlsx
                                            </span>
                                        </a>
                                    </Button>
                                ) : null}
                                <Button
                                    asChild
                                    size="sm"
                                    className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                >
                                    <Link href={ghprCta.href}>
                                        {ghprCta.href === '/ghpr/baru' ? (
                                            <Plus
                                                className="size-3.5"
                                                strokeWidth={1.75}
                                                aria-hidden
                                            />
                                        ) : null}
                                        {ghprCta.label}
                                    </Link>
                                </Button>
                            </>
                        ) : activeView === 'paghbtb' && paghbtbDashboard ? (
                            <>
                                {canExport ? (
                                    <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                    >
                                        <a href="/api/export/paghbtb/excel">
                                            <FileSpreadsheet
                                                className="size-3.5 text-[var(--positive)]"
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                            <span className="hidden sm:inline">
                                                Rekap PAGHBTB (.xlsx)
                                            </span>
                                            <span className="sm:hidden">
                                                PAGHBTB .xlsx
                                            </span>
                                        </a>
                                    </Button>
                                ) : null}
                                <Button
                                    asChild
                                    size="sm"
                                    className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                >
                                    <Link href={paghbtbCta.href}>
                                        {paghbtbCta.href === '/paghbtb/baru' ? (
                                            <Plus
                                                className="size-3.5"
                                                strokeWidth={1.75}
                                                aria-hidden
                                            />
                                        ) : null}
                                        {paghbtbCta.label}
                                    </Link>
                                </Button>
                            </>
                        ) : (
                            <>
                                {canExport ? (
                                    <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                    >
                                        <a href="/api/export/laporan/rekap/excel">
                                            <FileSpreadsheet
                                                className="size-3.5 text-[var(--positive)]"
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                            <span className="hidden sm:inline">
                                                Rekap Kemenkes (.xlsx)
                                            </span>
                                            <span className="sm:hidden">
                                                Rekap .xlsx
                                            </span>
                                        </a>
                                    </Button>
                                ) : null}
                                <Button
                                    asChild
                                    size="sm"
                                    className="h-9 gap-1.5 text-[12px] active:scale-[0.97]"
                                >
                                    <Link href={cta.href}>
                                        {cta.href === '/laporan/baru' ? (
                                            <Plus
                                                className="size-3.5"
                                                strokeWidth={1.75}
                                                aria-hidden
                                            />
                                        ) : null}
                                        {cta.label}
                                    </Link>
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </header>

            <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-4 py-4 md:px-[var(--pad)]">
                <AnnouncementBoard
                    announcements={announcements}
                    role={role}
                    canManage={canManageAnnouncements}
                />
                {activeView === 'ghpr' && ghprDashboard ? (
                    <div
                        className={cn(
                            'flex flex-col gap-4 transition-opacity duration-150',
                            isPending ? 'opacity-70' : 'opacity-100',
                        )}
                    >
                        {/* 4 GHPR KPI Filter Cards */}
                        <section
                            aria-label="Filter KPI surveilans GHPR"
                            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
                        >
                            {(
                                [
                                    {
                                        key: 'action' as const,
                                        label: 'Perlu Tindakan GHPR',
                                        value: ghprDashboard.stats.needAction,
                                        meta:
                                            ghprDashboard.stats
                                                .crossBorderOrRejected > 0
                                                ? `${formatNumber(ghprDashboard.stats.crossBorderOrRejected)} lintas wilayah / ditolak`
                                                : 'Menunggu respon / tindak lanjut',
                                        tone:
                                            ghprDashboard.stats.needAction > 0
                                                ? 'warning'
                                                : 'accent',
                                    },
                                    {
                                        key: 'obs' as const,
                                        label: 'Observasi HPR 14 Hari',
                                        value: ghprDashboard.stats.observing14d,
                                        meta: 'Pemantauan hewan penular aktif',
                                        tone: 'accent',
                                    },
                                    {
                                        key: 'kat3' as const,
                                        label: 'Risiko Tinggi / Kat. III',
                                        value: ghprDashboard.stats
                                            .highRiskOrKat3,
                                        meta: 'Prioritas VAR + SAR segera',
                                        tone:
                                            ghprDashboard.stats.highRiskOrKat3 >
                                            0
                                                ? 'warning'
                                                : 'accent',
                                    },
                                    {
                                        key: 'all' as const,
                                        label: 'Alert KLB / Lyssa',
                                        value: ghprDashboard.stats
                                            .klbAlertCount,
                                        meta: `Dari ${formatNumber(ghprDashboard.stats.total)} total kasus GHPR`,
                                        tone:
                                            ghprDashboard.stats.klbAlertCount >
                                            0
                                                ? 'negative'
                                                : 'accent',
                                    },
                                ] as const
                            ).map((card) => {
                                const active =
                                    card.key !== 'all' &&
                                    ghprFilter === card.key;
                                return (
                                    <button
                                        key={card.label}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                            setGhprFilter((prev) =>
                                                prev === card.key
                                                    ? 'all'
                                                    : card.key,
                                            )
                                        }
                                        className={cn(
                                            'flex cursor-pointer flex-col justify-between rounded-[var(--radius-card)] border p-3.5 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            active
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--control)]',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-[12px] font-medium text-muted-foreground">
                                                {card.label}
                                            </span>
                                            <Syringe
                                                className={cn(
                                                    'size-4 shrink-0',
                                                    card.tone === 'negative'
                                                        ? 'text-[var(--negative)]'
                                                        : card.tone ===
                                                            'warning'
                                                          ? 'text-[var(--warning)]'
                                                          : 'text-[var(--accent)]',
                                                )}
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                        </div>
                                        <div className="mt-2 font-mono text-[24px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">
                                            {formatNumber(card.value)}
                                        </div>
                                        <p className="mt-1.5 truncate text-[12px] text-muted-foreground">
                                            {card.meta}
                                        </p>
                                    </button>
                                );
                            })}
                        </section>

                        {/* Serum SAR & VAR Stock Strip (ADMIN / DINKES) */}
                        {ghprDashboard.serumSummary ? (
                            <section
                                aria-label="Ringkasan stok SAR dan VAR"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-warning-bg)] text-[var(--warning)]">
                                        <Package
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Stok Vaksin &amp; Serum Rabies
                                            </span>
                                            {ghprDashboard.serumSummary
                                                .lowStockCount > 0 ? (
                                                <StatusText tone="bad">
                                                    {formatNumber(
                                                        ghprDashboard
                                                            .serumSummary
                                                            .lowStockCount,
                                                    )}{' '}
                                                    batch menipis
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="good">
                                                    Stok aman
                                                </StatusText>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            VAR Tersedia:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.serumSummary
                                                        .totalVarStock,
                                                )}
                                            </strong>{' '}
                                            · SAR Tersedia:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.serumSummary
                                                        .totalSarStock,
                                                )}
                                            </strong>{' '}
                                            · Mendekati kadaluarsa:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.serumSummary
                                                        .expiringOrExpiredCount,
                                                )}
                                            </strong>
                                        </p>
                                    </div>
                                </div>

                                <Button asChild variant="secondary" size="xs">
                                    <Link href="/ghpr/stok">
                                        Kelola Stok SAR &amp; VAR →
                                    </Link>
                                </Button>
                            </section>
                        ) : null}

                        {/* Recent GHPR Cases Queue Panel */}
                        <section
                            aria-label="Daftar kasus GHPR terbaru"
                            className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-[14px] font-semibold text-foreground">
                                        Antrean &amp; Kasus GHPR Terbaru
                                    </h2>
                                    <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                                        ({formatNumber(ghprFilteredRows.length)}
                                        )
                                    </span>
                                    {ghprFilter !== 'all' ? (
                                        <button
                                            type="button"
                                            onClick={() => setGhprFilter('all')}
                                            className="cursor-pointer text-[12px] text-[var(--accent)] hover:underline"
                                        >
                                            Reset filter KPI
                                        </button>
                                    ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative w-full sm:w-[220px]">
                                        <Search
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                            aria-hidden
                                        />
                                        <Input
                                            value={ghprSearch}
                                            onChange={(e) =>
                                                setGhprSearch(e.target.value)
                                            }
                                            placeholder="Cari no. GHPR, pasien, kelurahan…"
                                            aria-label="Cari kasus GHPR"
                                            className="h-8 pl-8 text-[12.5px]"
                                        />
                                    </div>
                                    <Button asChild variant="outline" size="xs">
                                        <Link href="/ghpr/rekap">
                                            Rekap Kemenkes
                                        </Link>
                                    </Button>
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/ghpr">
                                            Semua Kasus GHPR →
                                        </Link>
                                    </Button>
                                </div>
                            </div>

                            {ghprFilteredRows.length === 0 ? (
                                <div className="px-4 py-12 text-center">
                                    <p className="text-[13.5px] font-medium text-foreground">
                                        Belum ada kasus GHPR yang sesuai filter
                                    </p>
                                    <p className="mt-1 text-[12px] text-muted-foreground">
                                        Gunakan tombol Lapor GHPR atau reset
                                        filter untuk melihat semua kasus.
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[var(--rule)]">
                                    {ghprFilteredRows.map((row) => (
                                        <Link
                                            key={row.id}
                                            href={`/ghpr/${row.id}`}
                                            className="flex flex-col justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--raised)]/60 sm:flex-row sm:items-center"
                                        >
                                            <div className="min-w-0 space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-mono text-[13px] font-semibold text-foreground tabular-nums">
                                                        {row.reportNumber}
                                                    </span>
                                                    <span className="rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                                        {GHPR_ANIMAL_LABEL[
                                                            row.animalType
                                                        ] ?? row.animalType}
                                                    </span>
                                                    <span className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                        {GHPR_EXPOSURE_LABEL[
                                                            row.exposureCategory
                                                        ] ??
                                                            row.exposureCategory}
                                                    </span>
                                                    {row.isKlbAlert ? (
                                                        <StatusText tone="bad">
                                                            Alert KLB
                                                        </StatusText>
                                                    ) : null}
                                                </div>
                                                <p className="truncate text-[12.5px] text-muted-foreground">
                                                    <strong className="font-medium text-foreground">
                                                        {row.patientName}
                                                    </strong>{' '}
                                                    ({row.patientAge} th ·{' '}
                                                    {row.patientGender}) ·{' '}
                                                    {row.kelurahan
                                                        ? `Kel. ${row.kelurahan}`
                                                        : 'Luar wilayah'}
                                                    {row.kecamatan
                                                        ? `, Kec. ${row.kecamatan}`
                                                        : ''}
                                                </p>
                                            </div>

                                            <div className="flex shrink-0 flex-wrap items-center gap-3">
                                                <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                                    VAR {row.dosesCompleted}/
                                                    {row.dosesTotalActive}
                                                </span>
                                                <StatusText
                                                    tone={
                                                        GHPR_STATUS_TONE[
                                                            row.status
                                                        ] ?? 'neutral'
                                                    }
                                                >
                                                    {GHPR_STATUS_LABEL[
                                                        row.status
                                                    ] ?? row.status}
                                                </StatusText>
                                                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)]">
                                                    Buka
                                                    <ArrowRight
                                                        className="size-3.5"
                                                        aria-hidden
                                                    />
                                                </span>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                ) : activeView === 'paghbtb' && paghbtbDashboard ? (
                    <div
                        className={cn(
                            'flex flex-col gap-4 transition-opacity duration-150',
                            isPending ? 'opacity-70' : 'opacity-100',
                        )}
                    >
                        {/* 4 PAGHBTB KPI Filter Cards */}
                        <section
                            aria-label="Filter KPI surveilans PAGHBTB"
                            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
                        >
                            {(
                                [
                                    {
                                        key: 'action' as const,
                                        label: 'Perlu Tindakan PAGHBTB',
                                        value: paghbtbDashboard.stats
                                            .needAction,
                                        meta:
                                            paghbtbDashboard.stats
                                                .crossBorderPending > 0
                                                ? `${formatNumber(paghbtbDashboard.stats.crossBorderPending)} luar wilayah`
                                                : 'Menunggu respon / verifikasi',
                                        tone:
                                            paghbtbDashboard.stats.needAction >
                                            0
                                                ? 'warning'
                                                : 'accent',
                                    },
                                    {
                                        key: 'severe' as const,
                                        label: 'Envenomasi Berat / Fatal',
                                        value: paghbtbDashboard.stats
                                            .severeCases,
                                        meta:
                                            paghbtbDashboard.stats.deaths > 0
                                                ? `${formatNumber(paghbtbDashboard.stats.deaths)} meninggal dunia`
                                                : 'Sistemik / observasi intensif',
                                        tone:
                                            paghbtbDashboard.stats.severeCases >
                                            0
                                                ? 'negative'
                                                : 'accent',
                                    },
                                    {
                                        key: 'antivenom' as const,
                                        label: 'Pemberian SABU',
                                        value: paghbtbDashboard.stats
                                            .antivenomGiven,
                                        meta: `${formatNumber(paghbtbDashboard.stats.totalSabuVials)} total vial diberikan`,
                                        tone: 'accent',
                                    },
                                    {
                                        key: 'all' as const,
                                        label: 'Total Kasus PAGHBTB',
                                        value: paghbtbDashboard.stats.total,
                                        meta: `${formatNumber(paghbtbDashboard.stats.verifiedOrClosed)} terverifikasi / tuntas`,
                                        tone: 'accent',
                                    },
                                ] as const
                            ).map((card) => {
                                const active =
                                    card.key !== 'all' &&
                                    paghbtbFilter === card.key;
                                return (
                                    <button
                                        key={card.label}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                            setPaghbtbFilter((prev) =>
                                                prev === card.key
                                                    ? 'all'
                                                    : card.key,
                                            )
                                        }
                                        className={cn(
                                            'flex cursor-pointer flex-col justify-between rounded-[var(--radius-card)] border p-3.5 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            active
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--control)]',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-[12px] font-medium text-muted-foreground">
                                                {card.label}
                                            </span>
                                            <ShieldAlert
                                                className={cn(
                                                    'size-4 shrink-0',
                                                    card.tone === 'negative'
                                                        ? 'text-[var(--negative)]'
                                                        : card.tone ===
                                                            'warning'
                                                          ? 'text-[var(--warning)]'
                                                          : 'text-[var(--accent)]',
                                                )}
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                        </div>
                                        <div className="mt-2 font-mono text-[24px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">
                                            {formatNumber(card.value)}
                                        </div>
                                        <p className="mt-1.5 truncate text-[12px] text-muted-foreground">
                                            {card.meta}
                                        </p>
                                    </button>
                                );
                            })}
                        </section>

                        {/* SABU Antivenom Stock Strip (ADMIN / DINKES) */}
                        {paghbtbDashboard.sabuStockSummary ? (
                            <section
                                aria-label="Ringkasan stok SABU"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-warning-bg)] text-[var(--warning)]">
                                        <Package
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Stok Serum Anti Bisa Ular (SABU)
                                            </span>
                                            {paghbtbDashboard.sabuStockSummary
                                                .lowStockCount > 0 ? (
                                                <StatusText tone="bad">
                                                    {formatNumber(
                                                        paghbtbDashboard
                                                            .sabuStockSummary
                                                            .lowStockCount,
                                                    )}{' '}
                                                    batch menipis
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="good">
                                                    Stok aman
                                                </StatusText>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            SABU Tersedia:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard
                                                        .sabuStockSummary
                                                        .totalSabuStock,
                                                )}
                                            </strong>{' '}
                                            vial · Mendekati kadaluarsa:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard
                                                        .sabuStockSummary
                                                        .expiringOrExpiredCount,
                                                )}
                                            </strong>
                                        </p>
                                    </div>
                                </div>

                                <Button asChild variant="secondary" size="xs">
                                    <Link href="/ghpr/stok">
                                        Kelola Stok SABU →
                                    </Link>
                                </Button>
                            </section>
                        ) : null}

                        {/* Recent PAGHBTB Cases Queue Panel */}
                        <section
                            aria-label="Daftar kasus PAGHBTB terbaru"
                            className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-[14px] font-semibold text-foreground">
                                        Antrean &amp; Kasus PAGHBTB Terbaru
                                    </h2>
                                    <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                                        (
                                        {formatNumber(
                                            paghbtbFilteredRows.length,
                                        )}
                                        )
                                    </span>
                                    {paghbtbFilter !== 'all' ? (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPaghbtbFilter('all')
                                            }
                                            className="cursor-pointer text-[12px] text-[var(--accent)] hover:underline"
                                        >
                                            Reset filter KPI
                                        </button>
                                    ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative w-full sm:w-[220px]">
                                        <Search
                                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                            aria-hidden
                                        />
                                        <Input
                                            value={paghbtbSearch}
                                            onChange={(e) =>
                                                setPaghbtbSearch(e.target.value)
                                            }
                                            placeholder="Cari no. PAGHBTB, pasien, agen…"
                                            aria-label="Cari kasus PAGHBTB"
                                            className="h-8 pl-8 text-[12.5px]"
                                        />
                                    </div>
                                    <Button asChild variant="outline" size="xs">
                                        <Link href="/paghbtb/rekap">
                                            Rekap Kemenkes
                                        </Link>
                                    </Button>
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/paghbtb">
                                            Semua Kasus PAGHBTB →
                                        </Link>
                                    </Button>
                                </div>
                            </div>

                            {paghbtbFilteredRows.length === 0 ? (
                                <div className="px-4 py-12 text-center">
                                    <p className="text-[13.5px] font-medium text-foreground">
                                        Belum ada kasus PAGHBTB yang sesuai
                                        filter
                                    </p>
                                    <p className="mt-1 text-[12px] text-muted-foreground">
                                        Gunakan tombol Lapor PAGHBTB atau reset
                                        filter untuk melihat semua kasus.
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[var(--rule)]">
                                    {paghbtbFilteredRows.map((row) => (
                                        <Link
                                            key={row.id}
                                            href={`/paghbtb/${row.id}`}
                                            className="flex flex-col justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--raised)]/60 sm:flex-row sm:items-center"
                                        >
                                            <div className="min-w-0 space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-mono text-[13px] font-semibold text-foreground tabular-nums">
                                                        {row.reportNumber}
                                                    </span>
                                                    <span className="rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                                                        {getPaghbtbAgentLabel(
                                                            row.agentType,
                                                        )}
                                                    </span>
                                                    <span className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                        {PAGHBTB_ENVENOMATION_LABEL[
                                                            row
                                                                .envenomationGrade
                                                        ] ??
                                                            row.envenomationGrade}
                                                    </span>
                                                    {row.isSevereAlert ? (
                                                        <StatusText tone="bad">
                                                            Alert Berat
                                                        </StatusText>
                                                    ) : null}
                                                </div>
                                                <p className="truncate text-[12.5px] text-muted-foreground">
                                                    <strong className="font-medium text-foreground">
                                                        {row.patientName}
                                                    </strong>{' '}
                                                    ({row.patientAge} th ·{' '}
                                                    {row.patientGender}) ·{' '}
                                                    {row.kelurahan
                                                        ? `Kel. ${row.kelurahan}`
                                                        : 'Luar wilayah'}
                                                    {row.kecamatan
                                                        ? `, Kec. ${row.kecamatan}`
                                                        : ''}
                                                </p>
                                            </div>

                                            <div className="flex shrink-0 flex-wrap items-center gap-3">
                                                <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                                    {row.antivenomGiven
                                                        ? `SABU ${row.antivenomTotalVials ?? 1}v`
                                                        : 'Tanpa SABU'}
                                                </span>
                                                <StatusText
                                                    tone={
                                                        PAGHBTB_STATUS_TONE[
                                                            row.status
                                                        ] ?? 'neutral'
                                                    }
                                                >
                                                    {PAGHBTB_STATUS_LABEL[
                                                        row.status
                                                    ] ?? row.status}
                                                </StatusText>
                                                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)]">
                                                    Buka
                                                    <ArrowRight
                                                        className="size-3.5"
                                                        aria-hidden
                                                    />
                                                </span>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                ) : (
                    <>
                        <section
                            aria-label="Filter KPI surveilans prioritas"
                            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
                        >
                            {kpiItems.map((item) => {
                                const Icon = item.icon;
                                const active = activeQueue === item.key;
                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => toggleQueue(item.key)}
                                        className={cn(
                                            'flex cursor-pointer flex-col justify-between rounded-[var(--radius-card)] border p-3.5 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                            active
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--control)]',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-[12px] font-medium text-muted-foreground">
                                                {item.label}
                                            </span>
                                            <Icon
                                                className={cn(
                                                    'size-4 shrink-0',
                                                    item.accentTone ===
                                                        'negative'
                                                        ? 'text-[var(--negative)]'
                                                        : item.accentTone ===
                                                            'warning'
                                                          ? 'text-[var(--warning)]'
                                                          : 'text-[var(--accent)]',
                                                )}
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                        </div>
                                        <div className="mt-2 flex items-baseline justify-between gap-2">
                                            <span className="font-mono text-[24px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums">
                                                {formatNumber(item.value)}
                                            </span>
                                        </div>
                                        <p className="mt-1.5 truncate text-[12px] text-muted-foreground">
                                            {item.meta}
                                        </p>
                                    </button>
                                );
                            })}
                        </section>

                        {abjSummary && !isRs ? (
                            <section
                                aria-label="Ringkasan surveilans ABJ bulan berjalan"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--active)] text-[var(--accent)]">
                                        <ShieldCheck
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Surveilans ABJ (
                                                {abjSummary.periodLabel})
                                            </span>
                                            <StatusText
                                                tone={
                                                    ABJ_ZONE_TONE[
                                                        abjSummary.zone
                                                    ]
                                                }
                                            >
                                                {
                                                    ABJ_ZONE_LABEL[
                                                        abjSummary.zone
                                                    ]
                                                }
                                            </StatusText>
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            ABJ Agregat:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {abjSummary.abjPercent !== null
                                                    ? `${abjSummary.abjPercent.toFixed(1)}%`
                                                    : 'Belum ada data'}
                                            </strong>{' '}
                                            (target ≥ 95%) · Cakupan:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {abjSummary.kelurahanReported}/
                                                {abjSummary.kelurahanTotal}{' '}
                                                kelurahan
                                            </strong>{' '}
                                            ·{' '}
                                            <span className="font-mono tabular-nums">
                                                {formatNumber(
                                                    abjSummary.housesInspected,
                                                )}
                                            </span>{' '}
                                            rumah diperiksa
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {(role === 'DINKES' || role === 'ADMIN') &&
                                    abjSummary.pendingVerification > 0 ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/abj?tab=verifikasi">
                                                Verifikasi ABJ (
                                                {abjSummary.pendingVerification}
                                                )
                                            </Link>
                                        </Button>
                                    ) : null}
                                    {canCreateAbjSurvey(role) ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/abj/baru">
                                                Input ABJ
                                            </Link>
                                        </Button>
                                    ) : null}
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/abj">
                                            Buka Modul ABJ →
                                        </Link>
                                    </Button>
                                </div>
                            </section>
                        ) : null}

                        {ghprDashboard ? (
                            <section
                                aria-label="Ringkasan surveilans GHPR bulan berjalan"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-warning-bg)] text-[var(--warning)]">
                                        <Syringe
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Surveilans GHPR (Rabies)
                                            </span>
                                            {ghprDashboard.stats.klbAlertCount >
                                            0 ? (
                                                <StatusText tone="bad">
                                                    Alert KLB:{' '}
                                                    {formatNumber(
                                                        ghprDashboard.stats
                                                            .klbAlertCount,
                                                    )}
                                                </StatusText>
                                            ) : ghprDashboard.stats.needAction >
                                              0 ? (
                                                <StatusText tone="warn">
                                                    Perlu Tindakan:{' '}
                                                    {formatNumber(
                                                        ghprDashboard.stats
                                                            .needAction,
                                                    )}
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="good">
                                                    Terkendali
                                                </StatusText>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Total:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.stats.total,
                                                )}
                                            </strong>{' '}
                                            kasus · Observasi 14H:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.stats
                                                        .observing14d,
                                                )}
                                            </strong>{' '}
                                            · Risiko Tinggi (Kat. III):{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    ghprDashboard.stats
                                                        .highRiskOrKat3,
                                                )}
                                            </strong>
                                            {ghprDashboard.serumSummary ? (
                                                <>
                                                    {' '}
                                                    · Stok VAR{' '}
                                                    <strong className="font-mono text-foreground tabular-nums">
                                                        {formatNumber(
                                                            ghprDashboard
                                                                .serumSummary
                                                                .totalVarStock,
                                                        )}
                                                    </strong>{' '}
                                                    / SAR{' '}
                                                    <strong className="font-mono text-foreground tabular-nums">
                                                        {formatNumber(
                                                            ghprDashboard
                                                                .serumSummary
                                                                .totalSarStock,
                                                        )}
                                                    </strong>
                                                </>
                                            ) : null}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() =>
                                            updateQuery({ view: 'ghpr' })
                                        }
                                    >
                                        Lihat di Dasbor
                                    </Button>
                                    {role !== 'DINKES' ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/ghpr/baru">
                                                Lapor GHPR
                                            </Link>
                                        </Button>
                                    ) : null}
                                    {ghprDashboard.serumSummary ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/ghpr/stok">
                                                Stok SAR/VAR
                                            </Link>
                                        </Button>
                                    ) : null}
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/ghpr">
                                            Buka Modul GHPR →
                                        </Link>
                                    </Button>
                                </div>
                            </section>
                        ) : null}

                        {paghbtbDashboard ? (
                            <section
                                aria-label="Ringkasan surveilans PAGHBTB bulan berjalan"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-rose-500/12 text-[var(--negative)]">
                                        <ShieldAlert
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Surveilans PAGHBTB (Hewan
                                                Berbisa &amp; Tumbuhan/Jamur
                                                Beracun)
                                            </span>
                                            {paghbtbDashboard.stats
                                                .severeCases > 0 ? (
                                                <StatusText tone="bad">
                                                    Kasus Berat:{' '}
                                                    {formatNumber(
                                                        paghbtbDashboard.stats
                                                            .severeCases,
                                                    )}
                                                </StatusText>
                                            ) : paghbtbDashboard.stats
                                                  .needAction > 0 ? (
                                                <StatusText tone="warn">
                                                    Perlu Tindakan:{' '}
                                                    {formatNumber(
                                                        paghbtbDashboard.stats
                                                            .needAction,
                                                    )}
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="good">
                                                    Terkendali
                                                </StatusText>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Total:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard.stats
                                                        .total,
                                                )}
                                            </strong>{' '}
                                            kasus · Pemberian SABU:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard.stats
                                                        .antivenomGiven,
                                                )}
                                            </strong>{' '}
                                            kasus (
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    paghbtbDashboard.stats
                                                        .totalSabuVials,
                                                )}
                                            </strong>{' '}
                                            vial)
                                            {paghbtbDashboard.sabuStockSummary ? (
                                                <>
                                                    {' '}
                                                    · Stok SABU{' '}
                                                    <strong className="font-mono text-foreground tabular-nums">
                                                        {formatNumber(
                                                            paghbtbDashboard
                                                                .sabuStockSummary
                                                                .totalSabuStock,
                                                        )}
                                                    </strong>{' '}
                                                    vial
                                                </>
                                            ) : null}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() =>
                                            updateQuery({ view: 'paghbtb' })
                                        }
                                    >
                                        Lihat di Dasbor
                                    </Button>
                                    {role !== 'DINKES' ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/paghbtb/baru">
                                                Lapor PAGHBTB
                                            </Link>
                                        </Button>
                                    ) : null}
                                    {paghbtbDashboard.sabuStockSummary ? (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                        >
                                            <Link href="/ghpr/stok">
                                                Stok SABU
                                            </Link>
                                        </Button>
                                    ) : null}
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/paghbtb">
                                            Buka Modul PAGHBTB →
                                        </Link>
                                    </Button>
                                </div>
                            </section>
                        ) : null}

                        {leptoDashboard ? (
                            <section
                                aria-label="Ringkasan surveilans Leptospirosis"
                                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] text-[var(--accent)]">
                                        <Droplets
                                            className="size-4"
                                            strokeWidth={1.75}
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[12.5px] font-semibold text-foreground">
                                                Surveilans Leptospirosis
                                            </span>
                                            {leptoDashboard.stats.klb > 0 ? (
                                                <StatusText tone="bad">
                                                    KLB:{' '}
                                                    {formatNumber(
                                                        leptoDashboard.stats
                                                            .klb,
                                                    )}
                                                </StatusText>
                                            ) : leptoDashboard.stats
                                                  .needAction > 0 ? (
                                                <StatusText tone="warn">
                                                    Perlu Tindakan:{' '}
                                                    {formatNumber(
                                                        leptoDashboard.stats
                                                            .needAction,
                                                    )}
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="good">
                                                    Terkendali
                                                </StatusText>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Total:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    leptoDashboard.stats.total,
                                                )}
                                            </strong>{' '}
                                            kasus · Aktif:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    leptoDashboard.stats.active,
                                                )}
                                            </strong>{' '}
                                            · Konfirmasi:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    leptoDashboard.stats
                                                        .confirmed,
                                                )}
                                            </strong>{' '}
                                            · Meninggal:{' '}
                                            <strong className="font-mono text-foreground tabular-nums">
                                                {formatNumber(
                                                    leptoDashboard.stats.died,
                                                )}
                                            </strong>
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <Button asChild variant="outline" size="xs">
                                        <Link href="/lepto/pemantauan">
                                            Pemantauan Mingguan
                                        </Link>
                                    </Button>
                                    <Button asChild variant="outline" size="xs">
                                        <Link href="/lepto/rekap">
                                            Rekap Lepto
                                        </Link>
                                    </Button>
                                    <Button
                                        asChild
                                        variant="secondary"
                                        size="xs"
                                    >
                                        <Link href="/lepto">
                                            Buka Modul Lepto →
                                        </Link>
                                    </Button>
                                </div>
                            </section>
                        ) : null}

                        {activeView === 'map' && !isRs && mapData ? (
                            <section
                                aria-label="Peta komando surveilans"
                                className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]"
                            >
                                <div className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                    {uncoveredCount > 0 &&
                                    (role === 'DINKES' || role === 'ADMIN') ? (
                                        <div className="mb-3 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-l-2 border-[var(--border)] border-l-[var(--warning)] bg-[var(--ground)] px-3 py-2 text-[12px]">
                                            <AlertCircle
                                                className="mt-0.5 size-4 shrink-0 text-[var(--warning)]"
                                                strokeWidth={1.5}
                                                aria-hidden
                                            />
                                            <p className="text-muted-foreground">
                                                <strong className="font-medium text-foreground">
                                                    {formatNumber(
                                                        uncoveredCount,
                                                    )}{' '}
                                                    kelurahan
                                                </strong>{' '}
                                                belum terpetakan ke wilayah
                                                kerja Puskesmas.{' '}
                                                <Link
                                                    href="/admin/koreksi-wilayah"
                                                    className="font-medium text-[var(--accent)] underline underline-offset-4"
                                                >
                                                    Koreksi wilayah
                                                </Link>
                                            </p>
                                        </div>
                                    ) : null}

                                    <FacilityMapPanel
                                        points={mapData.points}
                                        zones={mapData.zones}
                                        cases={mapData.cases}
                                        height="calc(100dvh - 17rem)"
                                        selectedCaseId={selectedId || null}
                                        onSelectCase={(id) =>
                                            updateQuery({ selected: id })
                                        }
                                    />
                                </div>

                                <div className="flex h-[560px] flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] lg:h-[calc(100dvh-15rem)]">
                                    {selectedDetail ? (
                                        <div className="flex h-full flex-col bg-[var(--surface)]">
                                            <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] px-3.5 py-2.5">
                                                <div className="min-w-0">
                                                    <p className="truncate font-mono text-[13px] font-semibold text-foreground">
                                                        {
                                                            selectedDetail.reportNumber
                                                        }
                                                    </p>
                                                    <p className="truncate text-[12px] text-muted-foreground">
                                                        {
                                                            selectedDetail
                                                                .patient.name
                                                        }{' '}
                                                        ·{' '}
                                                        {selectedDetail.kelurahan ??
                                                            '-'}
                                                    </p>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    aria-label="Kembali ke daftar antrean peta"
                                                    onClick={clearSelection}
                                                >
                                                    <X className="size-3.5" />
                                                </Button>
                                            </div>
                                            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 lg:overscroll-contain">
                                                <ReportDossierContent
                                                    detail={selectedDetail}
                                                    role={role}
                                                    onSelectReport={
                                                        selectReport
                                                    }
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        queueListContent
                                    )}
                                </div>
                            </section>
                        ) : isRs ? (
                            <section
                                aria-label="Daftar laporan KDRS Rumah Sakit"
                                className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
                            >
                                <ReportTable
                                    rows={reports.rows}
                                    empty="Belum ada laporan KDRS pada filter ini."
                                    onSelectRow={selectReport}
                                    selectedId={selectedId}
                                    showStatusTabs
                                />

                                <SpringSheet
                                    open={Boolean(selectedDetail)}
                                    onOpenChange={(open) => {
                                        if (!open) clearSelection();
                                    }}
                                    title={
                                        selectedDetail?.reportNumber ??
                                        'Detail KDRS'
                                    }
                                    description={
                                        selectedDetail
                                            ? `${selectedDetail.patient.name} (${selectedDetail.patient.age} th) · ${selectedDetail.kelurahan ?? '-'}`
                                            : undefined
                                    }
                                >
                                    {selectedDetail ? (
                                        <ReportDossierContent
                                            detail={selectedDetail}
                                            role={role}
                                            onSelectReport={selectReport}
                                        />
                                    ) : null}
                                </SpringSheet>
                            </section>
                        ) : (
                            <>
                                <section
                                    aria-label="Antrean triase mobile"
                                    className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] lg:hidden"
                                >
                                    {queueListContent}
                                    <SpringSheet
                                        open={Boolean(selectedDetail)}
                                        onOpenChange={(open) => {
                                            if (!open) clearSelection();
                                        }}
                                        title={
                                            selectedDetail?.reportNumber ??
                                            'Dossier Kasus'
                                        }
                                        description={
                                            selectedDetail
                                                ? `${selectedDetail.patient.name} (${selectedDetail.patient.age} th) · ${selectedDetail.kelurahan ?? '-'}`
                                                : undefined
                                        }
                                        className="lg:hidden"
                                    >
                                        {selectedDetail ? (
                                            <ReportDossierContent
                                                detail={selectedDetail}
                                                role={role}
                                                onSelectReport={selectReport}
                                            />
                                        ) : null}
                                    </SpringSheet>
                                </section>

                                <section
                                    aria-label="Ruang kerja triase dan dossier kasus"
                                    className="hidden lg:block"
                                >
                                    <ResizablePanelGroup
                                        orientation="horizontal"
                                        className="h-[calc(100dvh-16.5rem)] min-h-[400px] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] md:min-h-[520px]"
                                    >
                                        <ResizablePanel
                                            defaultSize={36}
                                            minSize={28}
                                        >
                                            {queueListContent}
                                        </ResizablePanel>
                                        <ResizableHandle withHandle />
                                        <ResizablePanel
                                            defaultSize={64}
                                            minSize={42}
                                        >
                                            {selectedDetail ? (
                                                <div
                                                    key={selectedDetail.id}
                                                    className="flex h-full flex-col bg-[var(--surface)]"
                                                >
                                                    <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <p className="font-mono text-[15px] font-semibold text-foreground tabular-nums">
                                                                    {
                                                                        selectedDetail.reportNumber
                                                                    }
                                                                </p>
                                                                <span className="rounded-[4px] border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                                                                    {CASE_TYPE_LABEL[
                                                                        selectedDetail
                                                                            .caseType
                                                                    ] ??
                                                                        selectedDetail.caseType}
                                                                </span>
                                                                {role ===
                                                                'ADMIN' ? (
                                                                    <span className="rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                                                                        Read-only
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                                                                {
                                                                    selectedDetail
                                                                        .patient
                                                                        .name
                                                                }{' '}
                                                                (
                                                                {
                                                                    selectedDetail
                                                                        .patient
                                                                        .age
                                                                }{' '}
                                                                th) ·{' '}
                                                                {selectedDetail.kelurahan ??
                                                                    '-'}
                                                                ,{' '}
                                                                {selectedDetail.kecamatan ??
                                                                    '-'}
                                                            </p>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon-sm"
                                                            aria-label="Tutup dossier kasus"
                                                            onClick={
                                                                clearSelection
                                                            }
                                                        >
                                                            <X className="size-4" />
                                                        </Button>
                                                    </div>
                                                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
                                                        <ReportDossierContent
                                                            detail={
                                                                selectedDetail
                                                            }
                                                            role={role}
                                                            onSelectReport={
                                                                selectReport
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            ) : (
                                                dossierEmptyState
                                            )}
                                        </ResizablePanel>
                                    </ResizablePanelGroup>
                                </section>
                            </>
                        )}

                        {activeView === 'workspace' ? (
                            <details className="group rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-medium text-foreground select-none">
                                    <span className="flex items-center gap-2">
                                        Tren laporan 14 hari &amp; cakupan
                                        wilayah
                                        {uncoveredCount > 0 &&
                                        (role === 'DINKES' ||
                                            role === 'ADMIN') ? (
                                            <span className="rounded-[6px] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--pill-warning-ink)] tabular-nums">
                                                {formatNumber(uncoveredCount)}{' '}
                                                kelurahan tanpa pembinaan
                                            </span>
                                        ) : null}
                                    </span>
                                    <ChevronDown
                                        className="size-4 text-muted-foreground transition-transform duration-150 ease-[var(--ease-out)] group-open:rotate-180"
                                        strokeWidth={1.5}
                                        aria-hidden
                                    />
                                </summary>
                                <div className="space-y-4 border-t border-[var(--border)] p-4">
                                    {uncoveredCount > 0 &&
                                    (role === 'DINKES' || role === 'ADMIN') ? (
                                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-l-2 border-[var(--border)] border-l-[var(--warning)] bg-[var(--ground)] px-3 py-2.5 text-[12px]">
                                            <div className="flex items-center gap-2">
                                                <AlertCircle
                                                    className="size-4 shrink-0 text-[var(--warning)]"
                                                    strokeWidth={1.5}
                                                    aria-hidden
                                                />
                                                <span className="text-foreground">
                                                    Terdapat{' '}
                                                    <strong className="font-mono tabular-nums">
                                                        {formatNumber(
                                                            uncoveredCount,
                                                        )}
                                                    </strong>{' '}
                                                    kelurahan dengan kasus
                                                    terlapor yang belum
                                                    terpetakan ke Puskesmas.
                                                </span>
                                            </div>
                                            <Link
                                                href="/admin/koreksi-wilayah"
                                                className="font-medium text-[var(--accent)] underline underline-offset-4"
                                            >
                                                Buka koreksi wilayah
                                            </Link>
                                        </div>
                                    ) : null}

                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-[12px] text-muted-foreground">
                                            Volume kasus harian dalam 14 hari
                                            terakhir · Terverifikasi bulan ini:{' '}
                                            <span className="font-mono font-medium text-foreground tabular-nums">
                                                {formatNumber(
                                                    counts.verifiedThisMonth,
                                                )}
                                            </span>
                                        </p>
                                        <Link
                                            href="/laporan/analitik"
                                            className="text-[12px] font-medium text-[var(--accent)] hover:underline"
                                        >
                                            Analitik lengkap
                                        </Link>
                                    </div>
                                    <DailySeriesChart data={series} />
                                </div>
                            </details>
                        ) : null}
                    </>
                )}
            </div>
        </div>
    );
}
