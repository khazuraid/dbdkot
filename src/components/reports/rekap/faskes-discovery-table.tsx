'use client';

import {
    createColumnHelper,
    FlexRender,
    useTable,
} from '@tanstack/react-table';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Building2,
    Hospital,
    Stethoscope,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { tanStackSortableTableFeatures } from '@/components/shell/tanstack-table-client';
import {
    addDiagnosisCounts,
    createEmptyDiagnosisCounts,
    type FaskesCategory,
    type FaskesDiscoveryResult,
    type FaskesDiscoveryRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

const helper = createColumnHelper<
    typeof tanStackSortableTableFeatures,
    FaskesDiscoveryRow
>();

function SortIcon({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc') {
        return <ArrowUp className="size-3 shrink-0" aria-hidden />;
    }
    if (sorted === 'desc') {
        return <ArrowDown className="size-3 shrink-0" aria-hidden />;
    }
    return <ArrowUpDown className="size-3 shrink-0 opacity-35" aria-hidden />;
}

function summarizeRows(rows: FaskesDiscoveryRow[], grandTotal: number) {
    const diagnosisCounts = createEmptyDiagnosisCounts();
    let totalCases = 0;
    let aliveCount = 0;
    let deceasedCount = 0;
    let maleCount = 0;
    let femaleCount = 0;
    let diPe = 0;
    let belumPe = 0;
    let difogging = 0;

    for (const r of rows) {
        totalCases += r.totalCases;
        aliveCount += r.aliveCount;
        deceasedCount += r.deceasedCount;
        maleCount += r.maleCount;
        femaleCount += r.femaleCount;
        addDiagnosisCounts(diagnosisCounts, r.diagnosisCounts);
        diPe += r.diPe;
        belumPe += r.belumPe;
        difogging += r.difogging;
    }

    return {
        totalCases,
        aliveCount,
        deceasedCount,
        maleCount,
        femaleCount,
        diagnosisCounts,
        diPe,
        belumPe,
        difogging,
        sharePct:
            grandTotal > 0
                ? Number(((totalCases / grandTotal) * 100).toFixed(1))
                : 0,
    };
}

function CategoryBadge({
    category,
    label,
}: {
    category: FaskesCategory;
    label: string;
}) {
    const cls =
        category === 'RUMAH_SAKIT'
            ? 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300'
            : category === 'PUSKESMAS'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground';
    return (
        <span
            className={cn(
                'inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap',
                cls,
            )}
        >
            {label}
        </span>
    );
}

export function FaskesDiscoveryTable({
    data,
    searchQuery,
}: {
    data: FaskesDiscoveryResult;
    searchQuery: string;
}) {
    const [categoryFilter, setCategoryFilter] = useState<
        'ALL' | FaskesCategory
    >('ALL');
    const [onlyWithCases, setOnlyWithCases] = useState(false);

    const q = searchQuery.trim().toLowerCase();
    const filteredRows = useMemo(
        () =>
            data.rows.filter((r) => {
                if (categoryFilter !== 'ALL' && r.category !== categoryFilter) {
                    return false;
                }
                if (onlyWithCases && r.totalCases === 0) {
                    return false;
                }
                if (
                    q &&
                    !r.faskesName.toLowerCase().includes(q) &&
                    !r.categoryLabel.toLowerCase().includes(q)
                ) {
                    return false;
                }
                return true;
            }),
        [data.rows, categoryFilter, onlyWithCases, q],
    );

    const columns = useMemo(
        () =>
            helper.columns([
                helper.display({
                    id: 'no',
                    header: 'NO',
                    cell: (info) => info.row.index + 1,
                }),
                helper.accessor('faskesName', {
                    id: 'faskesName',
                    header: 'NAMA FASKES PENEMU',
                    cell: (info) => (
                        <span className="block truncate font-medium text-foreground">
                            {info.getValue()}
                        </span>
                    ),
                }),
                helper.accessor('categoryLabel', {
                    id: 'categoryLabel',
                    header: 'KATEGORI',
                    cell: (info) => (
                        <CategoryBadge
                            category={info.row.original.category}
                            label={info.getValue()}
                        />
                    ),
                }),
                helper.accessor('totalCases', {
                    id: 'totalCases',
                    header: 'TOTAL KASUS',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('sharePct', {
                    id: 'sharePct',
                    header: 'KONTRIBUSI (%)',
                    cell: (info) => `${info.getValue()}%`,
                }),
                helper.accessor((r) => r.diagnosisCounts.dd, {
                    id: 'dd',
                    header: 'DD',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor((r) => r.diagnosisCounts.dbd, {
                    id: 'dbd',
                    header: 'DBD',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor((r) => r.diagnosisCounts.dss, {
                    id: 'dss',
                    header: 'DSS',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('maleCount', {
                    id: 'maleCount',
                    header: 'L',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('femaleCount', {
                    id: 'femaleCount',
                    header: 'P',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('aliveCount', {
                    id: 'aliveCount',
                    header: 'HIDUP',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('deceasedCount', {
                    id: 'deceasedCount',
                    header: 'MENINGGAL',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('diPe', {
                    id: 'diPe',
                    header: 'SUDAH PE',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('belumPe', {
                    id: 'belumPe',
                    header: 'BELUM PE',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('difogging', {
                    id: 'difogging',
                    header: 'FOGGING',
                    cell: (info) => info.getValue(),
                }),
            ]),
        [],
    );

    const table = useTable({
        features: tanStackSortableTableFeatures,
        columns,
        data: filteredRows,
        getRowId: (row) => row.id,
    });

    const visibleRows = table.getRowModel().rows;
    const isSorted = table
        .getAllColumns()
        .some((c) => Boolean(c.getIsSorted()));
    const useGroupedSections = categoryFilter === 'ALL' && !isSorted;

    const visibleTotalCases = filteredRows.reduce(
        (sum, r) => sum + r.totalCases,
        0,
    );
    const visibleTotals = useMemo(
        () => summarizeRows(filteredRows, visibleTotalCases),
        [filteredRows, visibleTotalCases],
    );

    const rsSummary = data.groups.rumahSakit;
    const pkmSummary = data.groups.puskesmas;
    const lainSummary = data.groups.lainnya;

    const thClassById: Record<string, string> = {
        no: 'sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center whitespace-nowrap',
        faskesName: cn(
            'sticky left-[44px] z-40 w-[230px] max-w-[230px] min-w-[230px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
            STICKY_RIGHT_SHADOW,
        ),
        categoryLabel:
            'min-w-[130px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
        totalCases:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
        sharePct:
            'min-w-[110px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
        dd: 'min-w-[58px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-sky-700 whitespace-nowrap dark:text-sky-300',
        dbd: 'min-w-[58px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-amber-700 whitespace-nowrap dark:text-amber-300',
        dss: 'min-w-[58px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-rose-700 whitespace-nowrap dark:text-rose-300',
        maleCount:
            'min-w-[54px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center whitespace-nowrap',
        femaleCount:
            'min-w-[54px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center whitespace-nowrap',
        aliveCount:
            'min-w-[70px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center whitespace-nowrap',
        deceasedCount:
            'min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-rose-600 whitespace-nowrap dark:text-rose-400',
        diPe: 'min-w-[82px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-[var(--accent)] whitespace-nowrap',
        belumPe:
            'min-w-[82px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center text-amber-700 whitespace-nowrap dark:text-amber-400',
        difogging:
            'min-w-[78px] border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center whitespace-nowrap',
    };

    const renderDataRow = (
        row: (typeof visibleRows)[number],
        displayIdx: number,
    ) => {
        const orig = row.original;
        const rowBg =
            displayIdx % 2 === 0 ? 'bg-[var(--surface)]' : 'bg-[var(--raised)]';
        return (
            <tr
                key={row.id}
                className={cn(
                    rowBg,
                    orig.totalCases === 0 && 'text-muted-foreground',
                )}
            >
                {row.getAllCells().map((cell) => {
                    const cid = cell.column.id;
                    let tdClass =
                        'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap';
                    if (cid === 'no') {
                        tdClass = cn(
                            'sticky left-0 z-20 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] px-2 py-2 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums',
                            rowBg,
                        );
                    } else if (cid === 'faskesName') {
                        tdClass = cn(
                            'sticky left-[44px] z-20 w-[230px] max-w-[230px] min-w-[230px] border-r border-b border-[var(--border)] px-3 py-2 text-left',
                            STICKY_RIGHT_SHADOW,
                            rowBg,
                        );
                    } else if (cid === 'categoryLabel') {
                        tdClass =
                            'border-r border-b border-[var(--border)] px-3 py-2 text-center whitespace-nowrap';
                    } else if (cid === 'totalCases') {
                        tdClass =
                            'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-semibold text-foreground tabular-nums whitespace-nowrap';
                    } else if (cid === 'deceasedCount') {
                        tdClass = cn(
                            'border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap tabular-nums',
                            orig.deceasedCount > 0
                                ? 'font-semibold text-rose-600 dark:text-rose-400'
                                : 'text-muted-foreground/60',
                        );
                    } else if (cid === 'diPe') {
                        tdClass =
                            'border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono text-[var(--accent)] tabular-nums whitespace-nowrap';
                    } else if (cid === 'difogging') {
                        tdClass =
                            'border-b border-[var(--border)] px-2.5 py-2 text-center font-mono tabular-nums whitespace-nowrap';
                    }

                    return (
                        <td key={cell.id} className={tdClass}>
                            {cid === 'no' ? (
                                displayIdx + 1
                            ) : (
                                <FlexRender cell={cell} />
                            )}
                        </td>
                    );
                })}
            </tr>
        );
    };

    const renderSubtotalRow = (
        key: string,
        label: string,
        rowsForGroup: FaskesDiscoveryRow[],
    ) => {
        const sub = summarizeRows(rowsForGroup, data.totals.totalCases);
        return (
            <tr
                key={key}
                className="bg-[var(--raised)] font-semibold text-foreground"
            >
                <td className="sticky left-0 z-20 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                    —
                </td>
                <td
                    className={cn(
                        'sticky left-[44px] z-20 w-[230px] max-w-[230px] min-w-[230px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left text-[11px] whitespace-nowrap uppercase',
                        STICKY_RIGHT_SHADOW,
                    )}
                >
                    {label} ({rowsForGroup.length})
                </td>
                <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center text-[11px] whitespace-nowrap text-muted-foreground">
                    Subtotal
                </td>
                <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.totalCases}
                </td>
                <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.sharePct}%
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-300">
                    {sub.diagnosisCounts.dd}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">
                    {sub.diagnosisCounts.dbd}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-rose-700 tabular-nums dark:text-rose-300">
                    {sub.diagnosisCounts.dss}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.maleCount}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.femaleCount}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.aliveCount}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                    {sub.deceasedCount}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-[var(--accent)] tabular-nums">
                    {sub.diPe}
                </td>
                <td className="border-r border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400">
                    {sub.belumPe}
                </td>
                <td className="border-b border-[var(--border)] px-2.5 py-2 text-center font-mono whitespace-nowrap tabular-nums">
                    {sub.difogging}
                </td>
            </tr>
        );
    };

    const groupedBodyContent = useMemo(() => {
        if (!useGroupedSections) return null;
        const sections: Array<{
            category: FaskesCategory;
            subtotalLabel: string;
        }> = [
            { category: 'RUMAH_SAKIT', subtotalLabel: 'SUBTOTAL RUMAH SAKIT' },
            { category: 'PUSKESMAS', subtotalLabel: 'SUBTOTAL PUSKESMAS' },
            {
                category: 'LAINNYA',
                subtotalLabel: 'SUBTOTAL FASKES LUAR / MANDIRI',
            },
        ];

        const elements: React.ReactNode[] = [];
        for (const sec of sections) {
            const secTableRows = visibleRows.filter(
                (r) => r.original.category === sec.category,
            );
            if (secTableRows.length === 0) continue;
            secTableRows.forEach((row, localIdx) => {
                elements.push(renderDataRow(row, localIdx));
            });
            elements.push(
                renderSubtotalRow(
                    `subtotal:${sec.category}`,
                    sec.subtotalLabel,
                    secTableRows.map((r) => r.original),
                ),
            );
        }
        return elements;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [useGroupedSections, visibleRows, data.totals.totalCases]);

    return (
        <div className="min-w-0 space-y-4">
            {/* Top 3-Card Comparison Strip */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Total Penemuan Rumah Sakit
                        </span>
                        <Hospital
                            className="size-4 text-sky-600 dark:text-sky-400"
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                            {rsSummary.totalCases}
                        </span>
                        <span className="font-mono text-xs font-medium text-sky-700 tabular-nums dark:text-sky-300">
                            {rsSummary.sharePct}%
                        </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                        <div
                            className="h-full bg-sky-500 transition-all"
                            style={{ width: `${rsSummary.sharePct}%` }}
                        />
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                        {rsSummary.activeFacilityCount} /{' '}
                        {rsSummary.facilityCount} RS melapor
                    </p>
                </div>

                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Total Penemuan Puskesmas
                        </span>
                        <Stethoscope
                            className="size-4 text-emerald-600 dark:text-emerald-400"
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                            {pkmSummary.totalCases}
                        </span>
                        <span className="font-mono text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-300">
                            {pkmSummary.sharePct}%
                        </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                        <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${pkmSummary.sharePct}%` }}
                        />
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                        {pkmSummary.activeFacilityCount} /{' '}
                        {pkmSummary.facilityCount} Puskesmas melapor
                    </p>
                </div>

                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Faskes Luar / Mandiri
                        </span>
                        <Building2
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                            {lainSummary.totalCases}
                        </span>
                        <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                            {lainSummary.sharePct}%
                        </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                        <div
                            className="h-full bg-slate-400 transition-all"
                            style={{ width: `${lainSummary.sharePct}%` }}
                        />
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                        {lainSummary.activeFacilityCount} faskes tercatat
                    </p>
                </div>
            </div>

            {/* Table Card */}
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold tracking-tight text-foreground">
                            {data.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {data.subtitle} · {filteredRows.length} faskes
                            ditampilkan
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <div
                            role="group"
                            aria-label="Filter kategori faskes"
                            className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-xs"
                        >
                            {(
                                [
                                    { key: 'ALL', label: 'Semua' },
                                    {
                                        key: 'RUMAH_SAKIT',
                                        label: 'Rumah Sakit',
                                    },
                                    { key: 'PUSKESMAS', label: 'Puskesmas' },
                                    { key: 'LAINNYA', label: 'Lainnya' },
                                ] as const
                            ).map((opt) => {
                                const active = categoryFilter === opt.key;
                                return (
                                    <button
                                        key={opt.key}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                            setCategoryFilter(opt.key)
                                        }
                                        className={cn(
                                            'cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                            active
                                                ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none hover:text-foreground">
                            <input
                                type="checkbox"
                                checked={onlyWithCases}
                                onChange={(e) =>
                                    setOnlyWithCases(e.target.checked)
                                }
                                className="size-3.5 rounded border-[var(--border)] accent-[var(--accent)]"
                            />
                            Hanya faskes ada kasus
                        </label>
                    </div>
                </div>

                <div className="relative isolate max-h-[68vh] w-full overflow-auto">
                    <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs">
                        <thead className="sticky top-0 z-30 text-[11px] font-semibold text-foreground">
                            {table.getHeaderGroups().map((hg) => (
                                <tr key={hg.id}>
                                    {hg.headers.map((header) => {
                                        const canSort =
                                            header.column.getCanSort();
                                        const sorted =
                                            header.column.getIsSorted();
                                        const isCenter =
                                            header.id !== 'faskesName';
                                        return (
                                            <th
                                                key={header.id}
                                                scope="col"
                                                aria-sort={
                                                    sorted === 'asc'
                                                        ? 'ascending'
                                                        : sorted === 'desc'
                                                          ? 'descending'
                                                          : undefined
                                                }
                                                className={
                                                    thClassById[header.id]
                                                }
                                            >
                                                {canSort ? (
                                                    <button
                                                        type="button"
                                                        onClick={header.column.getToggleSortingHandler()}
                                                        className={cn(
                                                            'inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]',
                                                            isCenter &&
                                                                'mx-auto',
                                                        )}
                                                    >
                                                        <FlexRender
                                                            header={header}
                                                        />
                                                        <SortIcon
                                                            sorted={sorted}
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

                        <tbody>
                            {visibleRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={15}
                                        className="border-b border-[var(--border)] py-10 text-center text-muted-foreground"
                                    >
                                        Tidak ada faskes yang cocok dengan
                                        filter saat ini.
                                    </td>
                                </tr>
                            ) : useGroupedSections ? (
                                groupedBodyContent
                            ) : (
                                visibleRows.map((row, idx) =>
                                    renderDataRow(row, idx),
                                )
                            )}
                        </tbody>

                        <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
                            <tr>
                                <td className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                                    Σ
                                </td>
                                <td
                                    className={cn(
                                        'sticky left-[44px] z-40 w-[230px] max-w-[230px] min-w-[230px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    TOTAL KESELURUHAN ({filteredRows.length})
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-[11px] whitespace-nowrap text-muted-foreground">
                                    Semua
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.totalCases}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.totalCases > 0
                                        ? '100%'
                                        : '0%'}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-300">
                                    {visibleTotals.diagnosisCounts.dd}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">
                                    {visibleTotals.diagnosisCounts.dbd}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-rose-700 tabular-nums dark:text-rose-300">
                                    {visibleTotals.diagnosisCounts.dss}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.maleCount}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.femaleCount}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.aliveCount}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                                    {visibleTotals.deceasedCount}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-[var(--accent)] tabular-nums">
                                    {visibleTotals.diPe}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400">
                                    {visibleTotals.belumPe}
                                </td>
                                <td className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                    {visibleTotals.difogging}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </div>
    );
}
