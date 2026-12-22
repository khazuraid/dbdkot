'use client';

import {
    createColumnHelper,
    FlexRender,
    useTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo } from 'react';
import { tanStackSortableTableFeatures } from '@/components/shell/tanstack-table-client';
import type {
    PeComplianceResult,
    PeComplianceRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

const helper = createColumnHelper<
    typeof tanStackSortableTableFeatures,
    PeComplianceRow
>();

function SortIcon({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc')
        return <ArrowUp className="size-3 shrink-0" aria-hidden />;
    if (sorted === 'desc')
        return <ArrowDown className="size-3 shrink-0" aria-hidden />;
    return <ArrowUpDown className="size-3 shrink-0 opacity-35" aria-hidden />;
}

export function PeComplianceTable({
    data,
    searchQuery,
}: {
    data: PeComplianceResult;
    searchQuery: string;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = useMemo(
        () =>
            data.rows.filter((r) => {
                if (!q) return true;
                return r.puskesmasName.toLowerCase().includes(q);
            }),
        [data.rows, q],
    );

    const columns = useMemo(
        () =>
            helper.columns([
                helper.display({
                    id: 'no',
                    header: 'NO',
                    cell: (info) => info.row.index + 1,
                }),
                helper.accessor('puskesmasName', {
                    id: 'puskesmasName',
                    header: 'PUSKESMAS',
                    cell: (info) => (
                        <span className="block truncate">
                            {info.getValue()}
                        </span>
                    ),
                }),
                helper.accessor('totalCases', {
                    id: 'totalCases',
                    header: 'TOTAL KASUS',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('investigatedCount', {
                    id: 'investigatedCount',
                    header: 'SUDAH PE',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('under24h', {
                    id: 'under24h',
                    header: '≤ 24 JAM',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('hours24to72', {
                    id: 'hours24to72',
                    header: '24–72 JAM',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('over72h', {
                    id: 'over72h',
                    header: '> 72 JAM',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('notInvestigated', {
                    id: 'notInvestigated',
                    header: 'BELUM PE',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor((row) => row.complianceRate ?? -1, {
                    id: 'complianceRate',
                    header: 'KEPATUHAN SLA',
                    cell: (info) => {
                        const rate = info.row.original.complianceRate;
                        if (rate === null) {
                            return (
                                <span className="font-mono text-xs text-muted-foreground">
                                    —
                                </span>
                            );
                        }
                        return (
                            <span
                                className={cn(
                                    'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums',
                                    rate >= 80
                                        ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                        : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                )}
                            >
                                {rate}%
                            </span>
                        );
                    },
                }),
            ]),
        [],
    );

    const table = useTable({
        features: tanStackSortableTableFeatures,
        columns,
        data: filteredRows,
        getRowId: (row) => row.puskesmasId,
    });

    const visibleRows = table.getRowModel().rows;

    const totals = filteredRows.reduce(
        (acc, r) => {
            acc.totalCases += r.totalCases;
            acc.investigatedCount += r.investigatedCount;
            acc.under24h += r.under24h;
            acc.hours24to72 += r.hours24to72;
            acc.over72h += r.over72h;
            acc.notInvestigated += r.notInvestigated;
            return acc;
        },
        {
            totalCases: 0,
            investigatedCount: 0,
            under24h: 0,
            hours24to72: 0,
            over72h: 0,
            notInvestigated: 0,
        },
    );

    const avgComplianceRate =
        totals.totalCases > 0
            ? Math.round(
                  ((totals.under24h + totals.hours24to72) / totals.totalCases) *
                      1000,
              ) / 10
            : null;

    const thClassById: Record<string, string> = {
        no: 'sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center whitespace-nowrap',
        puskesmasName: cn(
            'sticky left-[44px] z-40 w-[210px] max-w-[210px] min-w-[210px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
            STICKY_RIGHT_SHADOW,
        ),
        totalCases:
            'min-w-[100px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
        investigatedCount:
            'min-w-[92px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
        under24h:
            'min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-emerald-700 whitespace-nowrap dark:text-emerald-400',
        hours24to72:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-sky-700 whitespace-nowrap dark:text-sky-400',
        over72h:
            'min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-rose-700 whitespace-nowrap dark:text-rose-400',
        notInvestigated:
            'min-w-[92px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-amber-700 whitespace-nowrap dark:text-amber-400',
        complianceRate:
            'min-w-[120px] border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap',
    };

    return (
        <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle} · {filteredRows.length} Puskesmas
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-positive-ink)] tabular-nums">
                        &le; 24 Jam{' '}
                        <strong className="font-mono">{totals.under24h}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-info-ink)] tabular-nums">
                        24–72 Jam{' '}
                        <strong className="font-mono">
                            {totals.hours24to72}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-warning-ink)] tabular-nums">
                        &gt; 72 Jam / Belum{' '}
                        <strong className="font-mono">
                            {totals.over72h + totals.notInvestigated}
                        </strong>
                    </span>
                    <span
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono font-semibold tabular-nums',
                            avgComplianceRate === null
                                ? 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground'
                                : avgComplianceRate >= 80
                                  ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                  : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                        )}
                    >
                        SLA{' '}
                        {avgComplianceRate !== null
                            ? `${avgComplianceRate}%`
                            : '—'}
                    </span>
                </div>
            </div>
            <div className="relative isolate max-h-[68vh] w-full overflow-auto">
                <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs">
                    <thead className="sticky top-0 z-30 text-[11px] font-semibold text-foreground">
                        {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id}>
                                {hg.headers.map((header) => {
                                    const canSort = header.column.getCanSort();
                                    const sorted = header.column.getIsSorted();
                                    const isCenter =
                                        header.id !== 'puskesmasName';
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
                                            className={thClassById[header.id]}
                                        >
                                            {canSort ? (
                                                <button
                                                    type="button"
                                                    onClick={header.column.getToggleSortingHandler()}
                                                    className={cn(
                                                        'inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]',
                                                        isCenter && 'mx-auto',
                                                    )}
                                                >
                                                    <FlexRender
                                                        header={header}
                                                    />
                                                    <SortIcon sorted={sorted} />
                                                </button>
                                            ) : (
                                                <FlexRender header={header} />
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
                                    colSpan={9}
                                    className="border-b border-[var(--border)] py-10 text-center text-muted-foreground"
                                >
                                    Tidak ada Puskesmas yang cocok dengan filter
                                    pencarian.
                                </td>
                            </tr>
                        ) : (
                            visibleRows.map((row, idx) => {
                                const rowBg =
                                    idx % 2 === 0
                                        ? 'bg-[var(--surface)]'
                                        : 'bg-[var(--raised)]';
                                return (
                                    <tr
                                        key={row.id}
                                        className={cn(
                                            rowBg,
                                            row.original.totalCases === 0 &&
                                                'text-muted-foreground',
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
                                            } else if (
                                                cid === 'puskesmasName'
                                            ) {
                                                tdClass = cn(
                                                    'sticky left-[44px] z-20 w-[210px] max-w-[210px] min-w-[210px] border-r border-b border-[var(--border)] px-3 py-2 font-medium text-foreground',
                                                    STICKY_RIGHT_SHADOW,
                                                    rowBg,
                                                );
                                            } else if (cid === 'under24h') {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap dark:text-emerald-400';
                                            } else if (cid === 'hours24to72') {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-sky-700 tabular-nums whitespace-nowrap dark:text-sky-400';
                                            } else if (cid === 'over72h') {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-rose-700 tabular-nums whitespace-nowrap dark:text-rose-400';
                                            } else if (
                                                cid === 'notInvestigated'
                                            ) {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-amber-700 tabular-nums whitespace-nowrap dark:text-amber-400';
                                            } else if (
                                                cid === 'complianceRate'
                                            ) {
                                                tdClass =
                                                    'border-b border-[var(--border)] px-3 py-2 text-center whitespace-nowrap';
                                            }
                                            return (
                                                <td
                                                    key={cell.id}
                                                    className={tdClass}
                                                >
                                                    {cid === 'no' ? (
                                                        idx + 1
                                                    ) : (
                                                        <FlexRender
                                                            cell={cell}
                                                        />
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                    <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
                        <tr>
                            <td className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                                Σ
                            </td>
                            <td
                                className={cn(
                                    'sticky left-[44px] z-40 w-[210px] max-w-[210px] min-w-[210px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                TOTAL ({filteredRows.length} PUSKESMAS)
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {totals.totalCases}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {totals.investigatedCount}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap text-emerald-700 tabular-nums dark:text-emerald-400">
                                {totals.under24h}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-400">
                                {totals.hours24to72}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap text-rose-700 tabular-nums dark:text-rose-400">
                                {totals.over72h}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400">
                                {totals.notInvestigated}
                            </td>
                            <td className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {avgComplianceRate !== null
                                    ? `${avgComplianceRate}%`
                                    : '—'}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
