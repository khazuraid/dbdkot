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
    ChevronRight,
    MoveHorizontal,
} from 'lucide-react';
import { useMemo } from 'react';
import { tanStackSortableTableFeatures } from '@/components/shell/tanstack-table-client';
import type {
    DrillKey,
    EpiWeekReportResult,
    EpiWeekRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

function locHeader(level: EpiWeekReportResult['level']): string {
    switch (level) {
        case 'puskesmas':
            return 'PUSKESMAS';
        case 'kecamatan':
            return 'KECAMATAN';
        case 'kelurahan':
            return 'KELURAHAN';
        case 'rw':
            return 'RW';
        case 'rt':
        case 'rt_cases':
            return 'RT';
        case 'rs_daily':
            return 'RUMAH SAKIT';
    }
}

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';
const STICKY_LEFT_SHADOW =
    'shadow-[-4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[-4px_0_12px_-4px_rgb(0_0_0/0.45)]';

const helper = createColumnHelper<
    typeof tanStackSortableTableFeatures,
    EpiWeekRow
>();

function SortIcon({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc')
        return <ArrowUp className="size-3 shrink-0" aria-hidden />;
    if (sorted === 'desc')
        return <ArrowDown className="size-3 shrink-0" aria-hidden />;
    return <ArrowUpDown className="size-2.5 shrink-0 opacity-35" aria-hidden />;
}

export function EpiweekTable({
    data,
    searchQuery,
    activeWeek,
    onDrillDown,
}: {
    data: EpiWeekReportResult;
    searchQuery: string;
    activeWeek?: number;
    onDrillDown: (key: DrillKey) => void;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = useMemo(() => {
        if (!q) return data.rows;
        return data.rows.filter(
            (r) =>
                r.name.toLowerCase().includes(q) ||
                (r.kecamatan?.toLowerCase().includes(q) ?? false) ||
                (r.kelurahan?.toLowerCase().includes(q) ?? false) ||
                (r.rw?.toLowerCase().includes(q) ?? false) ||
                (r.rt?.toLowerCase().includes(q) ?? false) ||
                (r.rsPenemu?.toLowerCase().includes(q) ?? false),
        );
    }, [data.rows, q]);

    const columns = useMemo(
        () =>
            helper.columns([
                helper.display({
                    id: 'no',
                    header: 'NO',
                    cell: (info) => info.row.index + 1,
                }),
                helper.accessor('name', {
                    id: 'name',
                    header: locHeader(data.level),
                    cell: (info) => {
                        const row = info.row.original;
                        const drillKey = row.drillKey;
                        if (drillKey) {
                            return (
                                <button
                                    type="button"
                                    onClick={() => onDrillDown(drillKey)}
                                    className={cn(
                                        'group flex w-full items-center justify-between gap-2 text-left font-medium transition-colors active:scale-[0.99]',
                                        row.total === 0
                                            ? 'text-muted-foreground'
                                            : 'text-foreground',
                                        '[@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--accent)]',
                                    )}
                                >
                                    <span className="min-w-0 truncate">
                                        {row.name}
                                    </span>
                                    <ChevronRight
                                        className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[var(--accent)]"
                                        aria-hidden
                                    />
                                </button>
                            );
                        }
                        return (
                            <span className="block truncate font-medium text-foreground">
                                {row.name}
                            </span>
                        );
                    },
                }),
                ...Array.from({ length: data.weekCount }, (_, i) => {
                    const wNum = i + 1;
                    return helper.accessor((row) => row.weeks[i] ?? 0, {
                        id: `w${wNum}`,
                        header: `W${wNum}`,
                        cell: (info) => info.getValue(),
                    });
                }),
                helper.accessor('total', {
                    id: 'total',
                    header: 'TOTAL',
                    cell: (info) => info.getValue(),
                }),
            ]),
        [data.level, data.weekCount, onDrillDown],
    );

    const table = useTable({
        features: tanStackSortableTableFeatures,
        columns,
        data: filteredRows,
        getRowId: (row) => row.id,
    });

    const visibleRows = table.getRowModel().rows;

    const { totalWeeks, grandTotal } = useMemo(() => {
        const weeks = new Array<number>(data.weekCount).fill(0);
        let gt = 0;
        for (const r of filteredRows) {
            for (let i = 0; i < data.weekCount; i++) {
                weeks[i] += r.weeks[i] ?? 0;
            }
            gt += r.total;
        }
        return { totalWeeks: weeks, grandTotal: gt };
    }, [filteredRows, data.weekCount]);

    const totalCols = 2 + data.weekCount + 1;

    return (
        <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {data.subtitle} · Minggu ISO Senin–Minggu (
                        {data.weekCount} minggu)
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-muted-foreground">
                        <MoveHorizontal className="size-3" aria-hidden />
                        Geser kanan untuk W1–W{data.weekCount}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                        Total: {grandTotal} Kasus
                    </span>
                </div>
            </div>

            <div className="relative isolate max-h-[68vh] w-full overflow-auto">
                <table className="w-max min-w-full border-separate border-spacing-0 text-center text-[11px]">
                    <thead className="sticky top-0 z-30 text-foreground">
                        {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id} className="font-semibold">
                                {hg.headers.map((header) => {
                                    const cid = header.id;
                                    const canSort = header.column.getCanSort();
                                    const sorted = header.column.getIsSorted();
                                    let thClass: string;
                                    if (cid === 'no') {
                                        thClass =
                                            'sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap';
                                    } else if (cid === 'name') {
                                        thClass = cn(
                                            'sticky left-[44px] z-40 w-[200px] max-w-[200px] min-w-[200px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
                                            STICKY_RIGHT_SHADOW,
                                        );
                                    } else if (cid === 'total') {
                                        thClass = cn(
                                            'sticky right-0 z-40 w-[68px] max-w-[68px] min-w-[68px] border-b border-l border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 whitespace-nowrap text-[var(--accent)]',
                                            STICKY_LEFT_SHADOW,
                                        );
                                    } else {
                                        const wNum = Number(cid.slice(1));
                                        const isActive = activeWeek === wNum;
                                        thClass = cn(
                                            'w-[42px] min-w-[42px] border-r border-b border-[var(--border)] px-1.5 py-2.5 font-mono text-[10.5px] whitespace-nowrap',
                                            isActive
                                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                                : 'bg-[var(--raised)] text-muted-foreground',
                                        );
                                    }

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
                                            className={thClass}
                                        >
                                            {canSort ? (
                                                <button
                                                    type="button"
                                                    onClick={header.column.getToggleSortingHandler()}
                                                    className={cn(
                                                        'inline-flex cursor-pointer items-center gap-0.5 hover:text-[var(--accent)]',
                                                        cid !== 'name' &&
                                                            'mx-auto',
                                                    )}
                                                >
                                                    <FlexRender
                                                        header={header}
                                                    />
                                                    {(cid === 'name' ||
                                                        cid === 'total' ||
                                                        sorted) && (
                                                        <SortIcon
                                                            sorted={sorted}
                                                        />
                                                    )}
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
                                    colSpan={totalCols}
                                    className="border-b border-[var(--border)] py-10 text-center text-xs text-muted-foreground"
                                >
                                    Tidak ada data SKDR mingguan yang cocok
                                    dengan filter saat ini.
                                </td>
                            </tr>
                        ) : (
                            visibleRows.map((row, idx) => {
                                const rowBg =
                                    idx % 2 === 0
                                        ? 'bg-[var(--surface)]'
                                        : 'bg-[var(--raised)]';
                                return (
                                    <tr key={row.id} className={rowBg}>
                                        {row.getAllCells().map((cell) => {
                                            const cid = cell.column.id;
                                            if (cid === 'no') {
                                                return (
                                                    <td
                                                        key={cell.id}
                                                        className={cn(
                                                            'sticky left-0 z-20 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] px-2 py-2 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground tabular-nums',
                                                            rowBg,
                                                        )}
                                                    >
                                                        {idx + 1}
                                                    </td>
                                                );
                                            }
                                            if (cid === 'name') {
                                                return (
                                                    <td
                                                        key={cell.id}
                                                        className={cn(
                                                            'sticky left-[44px] z-20 w-[200px] max-w-[200px] min-w-[200px] border-r border-b border-[var(--border)] px-3 py-2 text-left',
                                                            STICKY_RIGHT_SHADOW,
                                                            rowBg,
                                                        )}
                                                    >
                                                        <FlexRender
                                                            cell={cell}
                                                        />
                                                    </td>
                                                );
                                            }
                                            if (cid === 'total') {
                                                return (
                                                    <td
                                                        key={cell.id}
                                                        className={cn(
                                                            'sticky right-0 z-20 w-[68px] max-w-[68px] min-w-[68px] border-b border-l border-[var(--border)] px-2.5 py-2 font-mono font-semibold whitespace-nowrap tabular-nums',
                                                            STICKY_LEFT_SHADOW,
                                                            rowBg,
                                                            row.original.total >
                                                                0
                                                                ? 'text-foreground'
                                                                : 'text-muted-foreground/60',
                                                        )}
                                                    >
                                                        <FlexRender
                                                            cell={cell}
                                                        />
                                                    </td>
                                                );
                                            }
                                            const wNum = Number(cid.slice(1));
                                            const count = Number(
                                                cell.getValue() ?? 0,
                                            );
                                            const isActive =
                                                activeWeek === wNum;
                                            return (
                                                <td
                                                    key={cell.id}
                                                    className={cn(
                                                        'w-[42px] min-w-[42px] border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums',
                                                        count >= 5
                                                            ? 'bg-[var(--pill-negative-bg)] font-semibold text-[var(--pill-negative-ink)]'
                                                            : count > 0
                                                              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                              : isActive
                                                                ? 'bg-[var(--accent-soft)]/40 text-muted-foreground/60'
                                                                : 'text-muted-foreground/45',
                                                    )}
                                                >
                                                    <FlexRender cell={cell} />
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
                            <td className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground">
                                Σ
                            </td>
                            <td
                                className={cn(
                                    'sticky left-[44px] z-40 w-[200px] max-w-[200px] min-w-[200px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                TOTAL MINGGUAN ({filteredRows.length})
                            </td>
                            {totalWeeks.map((tot, i) => (
                                <td
                                    key={i}
                                    className={cn(
                                        'w-[42px] min-w-[42px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap tabular-nums',
                                        tot > 0
                                            ? 'text-foreground'
                                            : 'text-muted-foreground/55',
                                    )}
                                >
                                    {tot}
                                </td>
                            ))}
                            <td
                                className={cn(
                                    'sticky right-0 z-40 w-[68px] max-w-[68px] min-w-[68px] border-t-2 border-l border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 font-mono whitespace-nowrap text-[var(--accent)] tabular-nums',
                                    STICKY_LEFT_SHADOW,
                                )}
                            >
                                {grandTotal}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
