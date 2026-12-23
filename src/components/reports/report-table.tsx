'use client';

import {
    type CellData,
    createColumnHelper,
    createSortedRowModel,
    FlexRender,
    type RowData,
    rowSortingFeature,
    sortFn_alphanumeric,
    sortFn_basic,
    sortFn_datetime,
    sortFn_text,
    type TableFeatures,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import {
    AlertCircle,
    AlignJustify,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    ArrowUpRight,
    Building2,
    ClipboardCopy,
    ExternalLink,
    Eye,
    FilePlus2,
    MapPin,
    MoreHorizontal,
    Pencil,
    Radar,
    Rows3,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    type KeyboardEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { toast } from 'sonner';
import { RowAiWarningBadges } from '@/components/ai/module-ai-warnings';
import { SlaCountdown } from '@/components/reports/sla-countdown';
import type { ModuleRowWarning } from '@/lib/ai/module-warnings';
import { Dash } from '@/components/shell/data-table';
import { Empty } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { SpringSheet } from '@/components/ui/drawer';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    CASE_TYPE_BADGE_CLASS,
    CASE_TYPE_LABEL,
    isReportSlaOverdue,
    needActionStatusesFor,
    REPORT_STAGE_TABS,
    type ReportListRow,
    type ReportStageKey,
    type ReportStatus,
    STATUS_LABEL,
    STATUS_TONE,
} from '@/lib/domain/report-labels';
import { formatDate, formatNumber } from '@/lib/format';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

type Density = 'comfortable' | 'compact';

const STATUS_PILL_STYLE: Record<
    'neutral' | 'good' | 'warn' | 'bad' | 'info',
    { wrap: string; dot: string }
> = {
    good: {
        wrap: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 ring-inset dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-500/30',
        dot: 'bg-emerald-500',
    },
    info: {
        wrap: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20 ring-inset dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-500/30',
        dot: 'bg-sky-500',
    },
    warn: {
        wrap: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/25 ring-inset dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-500/30',
        dot: 'bg-amber-500',
    },
    bad: {
        wrap: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/25 ring-inset dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-500/30',
        dot: 'bg-rose-500',
    },
    neutral: {
        wrap: 'bg-slate-100 text-slate-700 ring-1 ring-slate-500/20 ring-inset dark:bg-slate-800/70 dark:text-slate-300 dark:ring-slate-500/30',
        dot: 'bg-slate-400',
    },
};

function resolveStatusPillVariant(
    status: ReportStatus,
): 'neutral' | 'good' | 'warn' | 'bad' | 'info' {
    if (
        status === 'ASSIGNED_ACCEPTED' ||
        status === 'PE_IN_PROGRESS' ||
        status === 'PE_COMPLETED'
    ) {
        return 'info';
    }
    return STATUS_TONE[status] ?? 'neutral';
}

function ReportStatusPill({ status }: { status: ReportStatus }) {
    const variant = resolveStatusPillVariant(status);
    const style = STATUS_PILL_STYLE[variant];
    return (
        <span
            className={cn(
                'inline-flex h-6 max-w-full items-center gap-1.5 rounded-full px-2.5 text-[11.5px] leading-none font-medium whitespace-nowrap',
                style.wrap,
            )}
        >
            <span
                aria-hidden
                className={cn('size-1.5 shrink-0 rounded-full', style.dot)}
            />
            <span className="truncate">{STATUS_LABEL[status] ?? status}</span>
        </span>
    );
}

/* eslint-disable @typescript-eslint/no-unused-vars */
declare module '@tanstack/table-core' {
    interface ColumnMeta<
        TFeatures extends TableFeatures,
        TData extends RowData,
        TValue extends CellData,
    > {
        align?: 'right' | 'center';
        widthClass?: string;
    }
}
/* eslint-enable @typescript-eslint/no-unused-vars */

const features = tableFeatures({
    rowSortingFeature,
    sortedRowModel: createSortedRowModel(),
    sortFns: {
        alphanumeric: sortFn_alphanumeric,
        basic: sortFn_basic,
        datetime: sortFn_datetime,
        text: sortFn_text,
    },
});
const helper = createColumnHelper<typeof features, ReportListRow>();

function canRoleEditReport(userRole: Role | undefined, row: ReportListRow) {
    if (userRole === 'ADMIN' || userRole === 'DINKES') return true;
    return (
        row.status === 'DRAFT' ||
        row.status === 'SUBMITTED' ||
        row.status === 'ASSIGNED' ||
        row.status === 'PUSKESMAS_REJECTED' ||
        row.status === 'REJECTED'
    );
}

/**
 * Modern clinical report data table:
 * - Desktop (`>= md`): 6 scannable dual-line columns with diagnosis pills,
 *   cluster badges, live SLA countdowns, priority row edge highlights, and
 *   Nyaman / Ringkas density toggle.
 * - Mobile (`< md`): Touch-friendly stacked card feed without horizontal scroll.
 */
export function ReportTable({
    rows,
    empty,
    onSelectRow,
    selectedId,
    showStatusTabs = false,
    userRole,
    compact = false,
    activeStage,
    stageCounts: externalStageCounts,
    stageHrefMap,
    aiWarningsById,
}: {
    rows: ReportListRow[];
    empty: string;
    onSelectRow?: (id: string) => void;
    selectedId?: string;
    /** Show workflow stage tab strip above the table. */
    showStatusTabs?: boolean;
    /** Optional actor role to tailor row action menus (e.g. hide Form PE for RS). */
    userRole?: Role;
    /** Compact column layout used inside split-pane views. */
    compact?: boolean;
    /** Server-controlled active stage (used on `/laporan`). */
    activeStage?: ReportStageKey;
    /** Server-computed stage counts across the whole filtered dataset. */
    stageCounts?: Record<ReportStageKey, number>;
    /** URL map per stage tab for server-backed navigation. */
    stageHrefMap?: Record<ReportStageKey, string>;
    /** Inline AI warnings keyed by report ID (strictly tenant-scoped). */
    aiWarningsById?: Record<string, ModuleRowWarning[]>;
}) {
    const router = useRouter();
    const reduce = Boolean(useReducedMotion());
    const isServerStaged = Boolean(stageHrefMap);
    const [clientStage, setClientStage] = useState<ReportStageKey>('all');
    const stage: ReportStageKey = isServerStaged
        ? (activeStage ?? 'all')
        : clientStage;

    const [density, setDensity] = useState<Density>(
        compact ? 'compact' : 'comfortable',
    );
    const [instantTab, setInstantTab] = useState(true);
    const [indicator, setIndicator] = useState<{
        left: number;
        width: number;
    } | null>(null);
    const [hasInteracted, setHasInteracted] = useState(false);
    const [previewRow, setPreviewRow] = useState<ReportListRow | null>(null);
    const tabRefs = useRef<(HTMLElement | null)[]>([]);

    const canCreatePe = userRole !== 'RUMAH_SAKIT';

    const syncIndicator = useCallback((key: ReportStageKey) => {
        const idx = REPORT_STAGE_TABS.findIndex((t) => t.key === key);
        const btn = tabRefs.current[idx];
        if (!btn) return;
        setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth });
    }, []);

    useLayoutEffect(() => {
        if (!showStatusTabs) return;
        syncIndicator(stage);
    }, [showStatusTabs, stage, rows.length, syncIndicator]);

    useEffect(() => {
        if (!showStatusTabs) return;
        const onResize = () => {
            setInstantTab(true);
            syncIndicator(stage);
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [showStatusTabs, stage, syncIndicator]);

    const computedStageCounts = useMemo(() => {
        if (externalStageCounts) return externalStageCounts;
        const counts: Record<ReportStageKey, number> = {
            all: rows.length,
            action: 0,
            kdrs: 0,
            pe: 0,
            fogging: 0,
            closed: 0,
        };
        const actionSet = userRole ? needActionStatusesFor(userRole) : [];
        for (const row of rows) {
            if (actionSet.includes(row.status)) {
                counts.action += 1;
            }
            for (const tab of REPORT_STAGE_TABS) {
                if (tab.statuses?.includes(row.status)) {
                    counts[tab.key] += 1;
                    break;
                }
            }
        }
        return counts;
    }, [externalStageCounts, rows, userRole]);

    const filteredRows = useMemo(() => {
        if (isServerStaged || !showStatusTabs || stage === 'all') return rows;
        if (stage === 'action') {
            const actionSet = needActionStatusesFor(userRole ?? 'PUSKESMAS');
            return rows.filter((row) => actionSet.includes(row.status));
        }
        const activeTab = REPORT_STAGE_TABS.find((t) => t.key === stage);
        if (!activeTab?.statuses) return rows;
        return rows.filter((row) => activeTab.statuses!.includes(row.status));
    }, [isServerStaged, rows, showStatusTabs, stage, userRole]);

    function selectClientStage(next: ReportStageKey, instant = false) {
        if (next === stage) return;
        setInstantTab(instant);
        setHasInteracted(true);
        setClientStage(next);
    }

    function handleTabKeyDown(e: KeyboardEvent<HTMLElement>, idx: number) {
        let nextIdx: number | null = null;
        if (e.key === 'ArrowRight') {
            nextIdx = (idx + 1) % REPORT_STAGE_TABS.length;
        } else if (e.key === 'ArrowLeft') {
            nextIdx =
                (idx - 1 + REPORT_STAGE_TABS.length) % REPORT_STAGE_TABS.length;
        } else if (e.key === 'Home') {
            nextIdx = 0;
        } else if (e.key === 'End') {
            nextIdx = REPORT_STAGE_TABS.length - 1;
        }

        if (nextIdx !== null) {
            e.preventDefault();
            const nextKey = REPORT_STAGE_TABS[nextIdx]!.key;
            if (isServerStaged && stageHrefMap) {
                router.push(stageHrefMap[nextKey], { scroll: false });
            } else {
                selectClientStage(nextKey, true);
            }
            tabRefs.current[nextIdx]?.focus();
        }
    }

    const columns = useMemo(() => {
        const base = [
            helper.accessor('reportNumber', {
                header: 'Kasus & No. Laporan',
                cell: (c) => {
                    const row = c.row.original;
                    const badgeClass =
                        CASE_TYPE_BADGE_CLASS[row.caseType] ??
                        CASE_TYPE_BADGE_CLASS.SUSPECTED_DENGUE;
                    return (
                        <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                    href={`/laporan/${row.id}`}
                                    className="font-mono text-[13px] font-semibold tracking-tight text-[var(--accent)] underline-offset-4 hover:underline"
                                >
                                    {row.reportNumber}
                                </Link>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10.5px] leading-none font-semibold',
                                        badgeClass,
                                    )}
                                >
                                    {CASE_TYPE_LABEL[row.caseType] ??
                                        row.caseType}
                                </span>
                            </div>
                            {row.clusterId ? (
                                <span className="inline-flex w-fit items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 ring-1 ring-rose-600/20 ring-inset dark:bg-rose-950/50 dark:text-rose-300">
                                    <Radar className="size-2.5" aria-hidden />
                                    Klaster 100m
                                </span>
                            ) : null}
                            <RowAiWarningBadges
                                warnings={aiWarningsById?.[row.id]}
                            />
                        </div>
                    );
                },
            }),
            helper.accessor((r) => r.reporterName ?? r.sourceType ?? '', {
                id: 'sumber',
                header: 'Sumber & Faskes',
                cell: (c) => {
                    const row = c.row.original;
                    const isPuskesmas =
                        row.sourceType === 'PUSKESMAS_POLI' ||
                        row.sourceType === 'PUSKESMAS';
                    return (
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <span
                                className={cn(
                                    'inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] leading-none font-semibold tracking-tight',
                                    isPuskesmas
                                        ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-600/20 ring-inset dark:bg-teal-950/40 dark:text-teal-300 dark:ring-teal-500/30'
                                        : 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20 ring-inset dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-500/30',
                                )}
                            >
                                <Building2 className="size-2.5" aria-hidden />
                                {isPuskesmas ? 'Puskesmas' : 'Rumah Sakit'}
                            </span>
                            {row.reporterName ? (
                                <span
                                    title={row.reporterName}
                                    className="max-w-[165px] truncate text-[12px] text-muted-foreground"
                                >
                                    {row.reporterName}
                                </span>
                            ) : null}
                        </div>
                    );
                },
            }),
            helper.accessor((r) => r.kelurahan ?? r.kecamatan ?? '', {
                id: 'wilayah',
                header: 'Wilayah & Puskesmas',
                cell: (c) => {
                    const row = c.row.original;
                    const place = [row.kelurahan, row.kecamatan]
                        .filter(Boolean)
                        .join(', ');
                    const hasGps =
                        row.latitude !== null &&
                        row.latitude !== undefined &&
                        row.longitude !== null &&
                        row.longitude !== undefined;
                    return (
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex items-center gap-1">
                                {place ? (
                                    <span
                                        title={place}
                                        className="max-w-[175px] truncate text-[13px] font-medium text-foreground"
                                    >
                                        {place}
                                    </span>
                                ) : (
                                    <Dash />
                                )}
                                {hasGps ? (
                                    <span
                                        title="Koordinat GPS terkonfirmasi"
                                        className="inline-flex shrink-0 text-emerald-600 dark:text-emerald-400"
                                    >
                                        <MapPin
                                            className="size-3"
                                            aria-hidden
                                        />
                                    </span>
                                ) : null}
                            </div>
                            <span
                                title={
                                    row.assignedPuskesmasName ??
                                    'Belum dipetakan ke Puskesmas'
                                }
                                className={cn(
                                    'max-w-[175px] truncate text-[11.5px]',
                                    row.assignedPuskesmasName
                                        ? 'text-muted-foreground'
                                        : 'text-muted-foreground/70 italic',
                                )}
                            >
                                {row.assignedPuskesmasName ?? 'Belum dipetakan'}
                            </span>
                        </div>
                    );
                },
            }),
            ...(compact
                ? []
                : [
                      helper.accessor('age', {
                          header: 'Pasien',
                          cell: (c) => {
                              const row = c.row.original;
                              return (
                                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                                      <span className="font-mono text-[12.5px] font-medium text-foreground tabular-nums">
                                          {row.age} th
                                      </span>
                                      <span
                                          className={cn(
                                              'inline-flex h-5 items-center rounded px-1.5 text-[10.5px] font-semibold',
                                              row.gender === 'L'
                                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                                                  : 'bg-pink-50 text-pink-700 dark:bg-pink-950/50 dark:text-pink-300',
                                          )}
                                      >
                                          {row.gender}
                                      </span>
                                  </div>
                              );
                          },
                      }),
                  ]),
            helper.accessor('status', {
                header: 'Status & SLA',
                cell: (c) => {
                    const row = c.row.original;
                    const showSla =
                        row.status === 'ASSIGNED' ||
                        row.status === 'ASSIGNED_ACCEPTED' ||
                        row.status === 'PE_IN_PROGRESS';
                    return (
                        <div className="flex flex-col items-start gap-1">
                            <ReportStatusPill status={row.status} />
                            {showSla ? (
                                <SlaCountdown
                                    status={row.status}
                                    assignedAt={row.assignedAt ?? null}
                                    acceptedAt={row.acceptedAt ?? null}
                                    createdAt={row.createdAt}
                                    compact
                                />
                            ) : row.status === 'PUSKESMAS_REJECTED' &&
                              row.rejectionReason ? (
                                <span
                                    title={row.rejectionReason}
                                    className="inline-flex max-w-[190px] items-center gap-1 truncate text-[11px] text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle
                                        className="size-3 shrink-0"
                                        aria-hidden
                                    />
                                    <span className="truncate">
                                        {row.rejectionReason}
                                    </span>
                                </span>
                            ) : null}
                        </div>
                    );
                },
            }),
            helper.accessor('createdAt', {
                header: 'Masuk',
                meta: { align: 'right' },
                cell: (c) => (
                    <span className="font-mono text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDate(c.getValue())}
                    </span>
                ),
            }),
            helper.display({
                id: 'actions',
                header: 'Aksi',
                meta: { align: 'right' },
                cell: (c) => {
                    const row = c.row.original;
                    return (
                        <div
                            className="inline-flex items-center justify-end gap-1"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                title="Pratinjau cepat"
                                aria-label={`Pratinjau cepat ${row.reportNumber}`}
                                onClick={() => {
                                    if (onSelectRow) onSelectRow(row.id);
                                    else setPreviewRow(row);
                                }}
                                className="text-muted-foreground hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            >
                                <Eye className="size-3.5" aria-hidden />
                            </Button>
                            <Button
                                asChild
                                variant="outline"
                                size="xs"
                                className="h-7 gap-1 px-2 text-[11.5px] font-medium"
                            >
                                <Link href={`/laporan/${row.id}`}>
                                    Detail
                                    <ArrowUpRight
                                        className="size-3"
                                        aria-hidden
                                    />
                                </Link>
                            </Button>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-xs"
                                        aria-label={`Menu aksi ${row.reportNumber}`}
                                        className="text-muted-foreground hover:text-foreground"
                                    >
                                        <MoreHorizontal
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                    align="end"
                                    sideOffset={6}
                                    className="w-52"
                                >
                                    <DropdownMenuItem
                                        onSelect={() => {
                                            if (onSelectRow)
                                                onSelectRow(row.id);
                                            else setPreviewRow(row);
                                        }}
                                    >
                                        <Eye className="size-3.5" aria-hidden />
                                        Pratinjau cepat
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                        onSelect={() =>
                                            router.push(`/laporan/${row.id}`)
                                        }
                                    >
                                        <ExternalLink
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Buka detail lengkap
                                    </DropdownMenuItem>
                                    {canRoleEditReport(userRole, row) && (
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                router.push(
                                                    `/laporan/${row.id}/edit`,
                                                )
                                            }
                                        >
                                            <Pencil
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            Edit laporan
                                        </DropdownMenuItem>
                                    )}
                                    {canCreatePe && (
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                router.push(
                                                    `/pe/baru?reportId=${row.id}`,
                                                )
                                            }
                                        >
                                            <FilePlus2
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            Form PE lapangan
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onSelect={() => {
                                            void navigator.clipboard
                                                ?.writeText(row.reportNumber)
                                                .then(() =>
                                                    toast.success(
                                                        `${row.reportNumber} disalin`,
                                                    ),
                                                );
                                        }}
                                    >
                                        <ClipboardCopy
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Salin no. laporan
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    );
                },
            }),
        ];

        return helper.columns(base);
    }, [compact, onSelectRow, router, canCreatePe, userRole, aiWarningsById]);

    const table = useTable({
        features,
        columns,
        data: filteredRows,
        getRowId: (row) => row.id,
    });

    const headerGroups = table.getHeaderGroups();
    const sortKey =
        headerGroups[0]?.headers
            .map((h) => `${h.id}:${String(h.column.getIsSorted())}`)
            .join('|') ?? '';
    const tbodyKey = `${stage}|${sortKey}`;
    const visibleRows = table.getRowModel().rows;
    const isRowCompact = density === 'compact';

    if (rows.length === 0 && !showStatusTabs) {
        return <Empty>{empty}</Empty>;
    }

    return (
        <div>
            {/* Stage Tabs & Density Toolbar */}
            {showStatusTabs || rows.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
                    {showStatusTabs ? (
                        <div
                            role="tablist"
                            aria-label="Filter tahap status kasus"
                            className="relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                        >
                            {indicator ? (
                                <span
                                    aria-hidden
                                    data-instant={
                                        instantTab || reduce ? 'true' : 'false'
                                    }
                                    style={{
                                        transform: `translateX(${indicator.left}px)`,
                                        width: indicator.width,
                                    }}
                                    className="tab-slide-indicator pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgb(9_9_11/0.06)]"
                                />
                            ) : null}
                            {REPORT_STAGE_TABS.map((tab, idx) => {
                                const isActive = stage === tab.key;
                                const count = computedStageCounts[tab.key] ?? 0;
                                const sharedClass = cn(
                                    'relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium whitespace-nowrap transition-[color,transform] duration-150 ease-[var(--ease-out)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none active:scale-[0.97]',
                                    isActive
                                        ? 'text-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                );

                                const inner = (
                                    <>
                                        <span className="relative z-10">
                                            {tab.label}
                                        </span>
                                        <span
                                            className={cn(
                                                'relative z-10 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums',
                                                isActive
                                                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                    : 'text-muted-foreground/80',
                                            )}
                                        >
                                            {formatNumber(count)}
                                        </span>
                                    </>
                                );

                                if (isServerStaged && stageHrefMap) {
                                    return (
                                        <Link
                                            key={tab.key}
                                            href={stageHrefMap[tab.key]}
                                            scroll={false}
                                            ref={(node) => {
                                                tabRefs.current[idx] = node;
                                            }}
                                            role="tab"
                                            aria-selected={isActive}
                                            tabIndex={isActive ? 0 : -1}
                                            onClick={() => {
                                                setInstantTab(false);
                                                setHasInteracted(true);
                                            }}
                                            onKeyDown={(e) =>
                                                handleTabKeyDown(e, idx)
                                            }
                                            className={sharedClass}
                                        >
                                            {inner}
                                        </Link>
                                    );
                                }

                                return (
                                    <button
                                        key={tab.key}
                                        ref={(node) => {
                                            tabRefs.current[idx] = node;
                                        }}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() =>
                                            selectClientStage(tab.key, false)
                                        }
                                        onKeyDown={(e) =>
                                            handleTabKeyDown(e, idx)
                                        }
                                        className={sharedClass}
                                    >
                                        {inner}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <span className="text-[12px] text-muted-foreground">
                            Menampilkan{' '}
                            <strong className="font-mono font-semibold text-foreground tabular-nums">
                                {formatNumber(visibleRows.length)}
                            </strong>{' '}
                            kasus
                        </span>
                    )}

                    {/* Right: Row count & Desktop density toggle */}
                    <div className="flex items-center gap-2.5">
                        {showStatusTabs && (
                            <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                {formatNumber(visibleRows.length)} baris
                            </span>
                        )}
                        <div
                            role="group"
                            aria-label="Kepadatan baris tabel"
                            className="hidden items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 md:inline-flex"
                        >
                            <button
                                type="button"
                                title="Tampilan nyaman"
                                aria-pressed={density === 'comfortable'}
                                onClick={() => setDensity('comfortable')}
                                className={cn(
                                    'inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors',
                                    density === 'comfortable'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Rows3 className="size-3" aria-hidden />
                                Nyaman
                            </button>
                            <button
                                type="button"
                                title="Tampilan ringkas"
                                aria-pressed={density === 'compact'}
                                onClick={() => setDensity('compact')}
                                className={cn(
                                    'inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors',
                                    density === 'compact'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <AlignJustify className="size-3" aria-hidden />
                                Ringkas
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            {visibleRows.length === 0 ? (
                <motion.div
                    key={`empty-${stage}`}
                    initial={
                        reduce ? { opacity: 0 } : { opacity: 0, scale: 0.985 }
                    }
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                        duration: reduce ? 0.1 : 0.16,
                        ease: EASE_OUT,
                    }}
                    className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
                >
                    <p className="text-[13px] text-muted-foreground">
                        {stage === 'all' ? (
                            empty
                        ) : (
                            <>
                                Tidak ada kasus pada tahap{' '}
                                <span className="font-medium text-foreground">
                                    {
                                        REPORT_STAGE_TABS.find(
                                            (t) => t.key === stage,
                                        )?.label
                                    }
                                </span>
                                .
                            </>
                        )}
                    </p>
                    {stage !== 'all' &&
                        (isServerStaged && stageHrefMap ? (
                            <Button asChild variant="outline" size="xs">
                                <Link href={stageHrefMap.all} scroll={false}>
                                    Tampilkan semua tahap
                                </Link>
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => selectClientStage('all')}
                            >
                                Tampilkan semua
                            </Button>
                        ))}
                </motion.div>
            ) : (
                <>
                    {/* Desktop Modern Clinical Data Table (>= md) */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                            <thead>
                                {headerGroups.map((group) => (
                                    <tr key={group.id}>
                                        {group.headers.map((header) => {
                                            const sort =
                                                header.column.getIsSorted();
                                            const right =
                                                header.column.columnDef.meta
                                                    ?.align === 'right';
                                            const canSort =
                                                header.column.getCanSort();
                                            const toggleSort =
                                                header.column.getToggleSortingHandler();

                                            return (
                                                <th
                                                    key={header.id}
                                                    scope="col"
                                                    aria-sort={
                                                        canSort
                                                            ? ariaSort(sort)
                                                            : undefined
                                                    }
                                                    className={cn(
                                                        'sticky top-0 z-10 h-10 border-b border-[var(--border)] bg-[var(--raised)]/80 px-2.5 text-[11px] font-semibold tracking-wider whitespace-nowrap text-muted-foreground uppercase backdrop-blur-xs first:pl-4 last:pr-4',
                                                        right && 'text-right',
                                                    )}
                                                >
                                                    {canSort ? (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                setHasInteracted(
                                                                    true,
                                                                );
                                                                toggleSort?.(e);
                                                            }}
                                                            className={cn(
                                                                'inline-flex cursor-pointer items-center gap-1 rounded py-1 uppercase transition-colors hover:text-foreground',
                                                                right &&
                                                                    'flex-row-reverse',
                                                            )}
                                                        >
                                                            <FlexRender
                                                                header={header}
                                                            />
                                                            <SortMark
                                                                state={sort}
                                                            />
                                                        </button>
                                                    ) : (
                                                        <FlexRender
                                                            header={header}
                                                        />
                                                    )}
                                                </th>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </thead>
                            <motion.tbody
                                key={tbodyKey}
                                initial={
                                    hasInteracted
                                        ? {
                                              opacity: reduce ? 0.7 : 0.45,
                                              y: reduce ? 0 : 3,
                                          }
                                        : false
                                }
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                    duration: reduce ? 0.1 : 0.16,
                                    ease: EASE_OUT,
                                }}
                                className="divide-y divide-[var(--rule)]"
                            >
                                {visibleRows.map((row) => {
                                    const orig = row.original;
                                    const isSelected = selectedId === orig.id;
                                    const isUrgent =
                                        orig.status === 'PUSKESMAS_REJECTED' ||
                                        isReportSlaOverdue(orig);

                                    return (
                                        <tr
                                            key={row.id}
                                            onClick={(e) => {
                                                if (
                                                    (
                                                        e.target as HTMLElement
                                                    ).closest('a, button')
                                                ) {
                                                    return;
                                                }
                                                if (onSelectRow) {
                                                    onSelectRow(orig.id);
                                                } else {
                                                    router.push(
                                                        `/laporan/${orig.id}`,
                                                    );
                                                }
                                            }}
                                            className={cn(
                                                'group cursor-pointer transition-colors duration-150 hover:bg-[var(--raised)]/65',
                                                isUrgent &&
                                                    'bg-rose-500/[0.03] shadow-[inset_3px_0_0_var(--negative)]',
                                                isSelected &&
                                                    'bg-[var(--accent-soft)]/70 shadow-[inset_3px_0_0_var(--accent)]',
                                            )}
                                        >
                                            {row.getAllCells().map((cell) => (
                                                <td
                                                    key={cell.id}
                                                    className={cn(
                                                        'border-b border-[var(--rule)] px-2.5 align-middle first:pl-4 last:pr-4',
                                                        isRowCompact
                                                            ? 'py-2'
                                                            : 'py-3',
                                                        cell.column.columnDef
                                                            .meta?.align ===
                                                            'right' &&
                                                            'text-right',
                                                    )}
                                                >
                                                    <FlexRender cell={cell} />
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </motion.tbody>
                        </table>
                    </div>

                    {/* Mobile Responsive Card Feed (< md, zero horizontal scroll) */}
                    <div className="divide-y divide-[var(--rule)] md:hidden">
                        {visibleRows.map((row) => {
                            const orig = row.original;
                            const isSelected = selectedId === orig.id;
                            const isUrgent =
                                orig.status === 'PUSKESMAS_REJECTED' ||
                                isReportSlaOverdue(orig);
                            const isPuskesmas =
                                orig.sourceType === 'PUSKESMAS_POLI' ||
                                orig.sourceType === 'PUSKESMAS';
                            const place = [orig.kelurahan, orig.kecamatan]
                                .filter(Boolean)
                                .join(', ');
                            const badgeClass =
                                CASE_TYPE_BADGE_CLASS[orig.caseType] ??
                                CASE_TYPE_BADGE_CLASS.SUSPECTED_DENGUE;
                            const showSla =
                                orig.status === 'ASSIGNED' ||
                                orig.status === 'ASSIGNED_ACCEPTED' ||
                                orig.status === 'PE_IN_PROGRESS';

                            return (
                                <article
                                    key={row.id}
                                    onClick={(e) => {
                                        if (
                                            (e.target as HTMLElement).closest(
                                                'a, button',
                                            )
                                        ) {
                                            return;
                                        }
                                        if (onSelectRow) onSelectRow(orig.id);
                                        else router.push(`/laporan/${orig.id}`);
                                    }}
                                    className={cn(
                                        'flex flex-col gap-2.5 p-3.5 transition-colors active:bg-[var(--raised)]',
                                        isUrgent &&
                                            'border-l-[3px] border-l-[var(--negative)] bg-rose-500/[0.025]',
                                        isSelected &&
                                            'border-l-[3px] border-l-[var(--accent)] bg-[var(--accent-soft)]/50',
                                    )}
                                >
                                    {/* Card Header: Number + Case Pill + Status Pill */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Link
                                                href={`/laporan/${orig.id}`}
                                                className="font-mono text-[13.5px] font-semibold text-[var(--accent)]"
                                            >
                                                {orig.reportNumber}
                                            </Link>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10.5px] leading-none font-semibold',
                                                    badgeClass,
                                                )}
                                            >
                                                {CASE_TYPE_LABEL[
                                                    orig.caseType
                                                ] ?? orig.caseType}
                                            </span>
                                        </div>
                                        <ReportStatusPill
                                            status={orig.status}
                                        />
                                    </div>

                                    {/* Card Metadata */}
                                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                                        <div className="col-span-2">
                                            <span className="font-medium text-foreground">
                                                {place || 'Wilayah belum diisi'}
                                            </span>
                                            {orig.assignedPuskesmasName && (
                                                <span className="text-muted-foreground">
                                                    {' '}
                                                    ·{' '}
                                                    {orig.assignedPuskesmasName}
                                                </span>
                                            )}
                                        </div>
                                        <div className="truncate text-muted-foreground">
                                            {isPuskesmas ? 'PKM' : 'RS'}{' '}
                                            {orig.reporterName
                                                ? `· ${orig.reporterName}`
                                                : ''}
                                        </div>
                                        <div className="text-right font-mono text-foreground tabular-nums">
                                            {orig.age} th · {orig.gender}
                                        </div>
                                    </div>

                                    {/* SLA / Cluster / Rejection badges */}
                                    {(showSla ||
                                        orig.clusterId ||
                                        (orig.status === 'PUSKESMAS_REJECTED' &&
                                            orig.rejectionReason)) && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {showSla && (
                                                <SlaCountdown
                                                    status={orig.status}
                                                    assignedAt={
                                                        orig.assignedAt ?? null
                                                    }
                                                    acceptedAt={
                                                        orig.acceptedAt ?? null
                                                    }
                                                    createdAt={orig.createdAt}
                                                    compact
                                                />
                                            )}
                                            {orig.clusterId && (
                                                <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-rose-700 ring-1 ring-rose-600/20 ring-inset dark:bg-rose-950/50 dark:text-rose-300">
                                                    <Radar
                                                        className="size-3"
                                                        aria-hidden
                                                    />
                                                    Klaster 100m
                                                </span>
                                            )}
                                            <RowAiWarningBadges
                                                warnings={
                                                    aiWarningsById?.[orig.id]
                                                }
                                            />
                                            {orig.status ===
                                                'PUSKESMAS_REJECTED' &&
                                                orig.rejectionReason && (
                                                    <span className="inline-flex items-center gap-1 text-[11.5px] text-rose-600 dark:text-rose-400">
                                                        <AlertCircle
                                                            className="size-3 shrink-0"
                                                            aria-hidden
                                                        />
                                                        {orig.rejectionReason}
                                                    </span>
                                                )}
                                        </div>
                                    )}

                                    {/* Card Footer */}
                                    <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-2">
                                        <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                            Masuk: {formatDate(orig.createdAt)}
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="xs"
                                                className="h-8 px-2.5 text-[12px]"
                                                onClick={() => {
                                                    if (onSelectRow)
                                                        onSelectRow(orig.id);
                                                    else setPreviewRow(orig);
                                                }}
                                            >
                                                <Eye
                                                    className="size-3.5"
                                                    aria-hidden
                                                />
                                                Pratinjau
                                            </Button>
                                            <Button
                                                asChild
                                                variant="outline"
                                                size="xs"
                                                className="h-8 gap-1 px-2.5 text-[12px]"
                                            >
                                                <Link
                                                    href={`/laporan/${orig.id}`}
                                                >
                                                    Detail
                                                    <ArrowUpRight
                                                        className="size-3.5"
                                                        aria-hidden
                                                    />
                                                </Link>
                                            </Button>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </>
            )}

            {/* Draggable spring-physics KDRS/PE quick-detail drawer */}
            <SpringSheet
                open={previewRow !== null}
                onOpenChange={(open) => {
                    if (!open) setPreviewRow(null);
                }}
                title={
                    previewRow
                        ? `Kasus ${previewRow.reportNumber}`
                        : 'Detail Kasus'
                }
                description={
                    previewRow
                        ? `${CASE_TYPE_LABEL[previewRow.caseType] ?? previewRow.caseType} · Geser ke bawah untuk menutup`
                        : undefined
                }
            >
                {previewRow ? (
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-3.5 py-2.5">
                            <span className="text-[12px] text-muted-foreground">
                                Status &amp; SLA
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                                <ReportStatusPill status={previewRow.status} />
                                <SlaCountdown
                                    status={previewRow.status}
                                    assignedAt={previewRow.assignedAt ?? null}
                                    acceptedAt={previewRow.acceptedAt ?? null}
                                    createdAt={previewRow.createdAt}
                                    compact
                                />
                            </div>
                        </div>

                        {previewRow.status === 'PUSKESMAS_REJECTED' &&
                            previewRow.rejectionReason && (
                                <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-rose-500/30 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                                    <AlertCircle
                                        className="mt-0.5 size-4 shrink-0"
                                        aria-hidden
                                    />
                                    <span>
                                        <strong>Alasan penolakan:</strong>{' '}
                                        {previewRow.rejectionReason}
                                    </span>
                                </div>
                            )}

                        <dl className="grid grid-cols-2 gap-3 text-[12.5px] sm:grid-cols-3">
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <dt className="text-[11px] text-muted-foreground">
                                    Sumber &amp; Faskes
                                </dt>
                                <dd className="mt-1 font-medium text-foreground">
                                    {previewRow.reporterName ??
                                        (previewRow.sourceType ===
                                            'PUSKESMAS_POLI' ||
                                        previewRow.sourceType === 'PUSKESMAS'
                                            ? 'Puskesmas'
                                            : 'Rumah Sakit')}
                                </dd>
                            </div>
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <dt className="text-[11px] text-muted-foreground">
                                    Pasien
                                </dt>
                                <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
                                    {previewRow.age} th ·{' '}
                                    {previewRow.gender === 'L'
                                        ? 'Laki-laki'
                                        : 'Perempuan'}
                                </dd>
                            </div>
                            <div className="col-span-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:col-span-1">
                                <dt className="text-[11px] text-muted-foreground">
                                    Tanggal Masuk
                                </dt>
                                <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
                                    {formatDate(previewRow.createdAt)}
                                </dd>
                            </div>
                            <div className="col-span-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:col-span-2">
                                <dt className="text-[11px] text-muted-foreground">
                                    Wilayah Domisili
                                </dt>
                                <dd className="mt-1 font-medium text-foreground">
                                    {[
                                        previewRow.kelurahan,
                                        previewRow.kecamatan,
                                    ]
                                        .filter(Boolean)
                                        .join(', ') || 'Belum terpetakan'}
                                </dd>
                            </div>
                            <div className="col-span-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:col-span-1">
                                <dt className="text-[11px] text-muted-foreground">
                                    Puskesmas Wilayah
                                </dt>
                                <dd className="mt-1 font-medium text-foreground">
                                    {previewRow.assignedPuskesmasName ??
                                        'Belum dipetakan'}
                                </dd>
                            </div>
                        </dl>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPreviewRow(null)}
                            >
                                Tutup
                            </Button>
                            {canCreatePe && (
                                <Button variant="outline" size="sm" asChild>
                                    <Link
                                        href={`/pe/baru?reportId=${previewRow.id}`}
                                    >
                                        <FilePlus2
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Form PE
                                    </Link>
                                </Button>
                            )}
                            <Button size="sm" asChild>
                                <Link href={`/laporan/${previewRow.id}`}>
                                    <ExternalLink
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Buka detail lengkap
                                </Link>
                            </Button>
                        </div>
                    </div>
                ) : null}
            </SpringSheet>
        </div>
    );
}

function ariaSort(state: false | 'asc' | 'desc') {
    if (state === 'asc') return 'ascending' as const;
    if (state === 'desc') return 'descending' as const;
    return 'none' as const;
}

function SortMark({ state }: { state: false | 'asc' | 'desc' }) {
    if (state === 'asc') {
        return <ArrowUp className="size-3 text-[var(--accent)]" aria-hidden />;
    }
    if (state === 'desc') {
        return (
            <ArrowDown className="size-3 text-[var(--accent)]" aria-hidden />
        );
    }
    return <ArrowUpDown className="size-3 opacity-40" aria-hidden />;
}
