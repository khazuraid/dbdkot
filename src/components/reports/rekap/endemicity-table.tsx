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
    EndemicityResult,
    EndemicityRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

const helper = createColumnHelper<
    typeof tanStackSortableTableFeatures,
    EndemicityRow
>();

function SortIcon({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc')
        return <ArrowUp className="size-3 shrink-0" aria-hidden />;
    if (sorted === 'desc')
        return <ArrowDown className="size-3 shrink-0" aria-hidden />;
    return <ArrowUpDown className="size-3 shrink-0 opacity-35" aria-hidden />;
}

export function EndemicityTable({
    data,
    searchQuery,
}: {
    data: EndemicityResult;
    searchQuery: string;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = useMemo(
        () =>
            data.rows.filter((r) => {
                if (!q) return true;
                return (
                    r.kelurahan.toLowerCase().includes(q) ||
                    r.kecamatan.toLowerCase().includes(q) ||
                    r.status.toLowerCase().includes(q) ||
                    r.statusLabel.toLowerCase().includes(q)
                );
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
                helper.accessor('kelurahan', {
                    id: 'kelurahan',
                    header: 'KELURAHAN',
                    cell: (info) => (
                        <span className="block truncate">
                            {info.getValue()}
                        </span>
                    ),
                }),
                helper.accessor('kecamatan', {
                    id: 'kecamatan',
                    header: 'KECAMATAN',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('casesN2', {
                    id: 'casesN2',
                    header: `KASUS ${data.years[0]}`,
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('casesN1', {
                    id: 'casesN1',
                    header: `KASUS ${data.years[1]}`,
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('casesN0', {
                    id: 'casesN0',
                    header: `KASUS ${data.years[2]}`,
                    cell: (info) => info.getValue(),
                }),
                helper.accessor('total3Years', {
                    id: 'total3Years',
                    header: 'TOTAL 3 TH',
                    cell: (info) => info.getValue(),
                }),
                helper.accessor((row) => row.avgAbj ?? -1, {
                    id: 'avgAbj',
                    header: 'ABJ RATA2',
                    cell: (info) =>
                        info.row.original.avgAbj !== null
                            ? `${info.row.original.avgAbj}%`
                            : '—',
                }),
                helper.accessor('statusLabel', {
                    id: 'statusLabel',
                    header: 'STRATIFIKASI',
                    cell: (info) => {
                        const row = info.row.original;
                        return (
                            <span
                                className={cn(
                                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap',
                                    row.status === 'ENDEMIS' &&
                                        'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                    row.status === 'SPORADIS' &&
                                        'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                    row.status === 'POTENSIAL' &&
                                        'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
                                    row.status === 'BEBAS' &&
                                        'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
                                )}
                            >
                                {row.statusLabel}
                            </span>
                        );
                    },
                }),
            ]),
        [data.years],
    );

    const table = useTable({
        features: tanStackSortableTableFeatures,
        columns,
        data: filteredRows,
        getRowId: (row, idx) => row.kelurahanId ?? `${row.kelurahan}-${idx}`,
    });

    const visibleRows = table.getRowModel().rows;

    const summary = {
        endemis: filteredRows.filter((r) => r.status === 'ENDEMIS').length,
        sporadis: filteredRows.filter((r) => r.status === 'SPORADIS').length,
        potensial: filteredRows.filter((r) => r.status === 'POTENSIAL').length,
        bebas: filteredRows.filter((r) => r.status === 'BEBAS').length,
    };

    const totN2 = filteredRows.reduce((s, r) => s + r.casesN2, 0);
    const totN1 = filteredRows.reduce((s, r) => s + r.casesN1, 0);
    const totN0 = filteredRows.reduce((s, r) => s + r.casesN0, 0);
    const tot3 = filteredRows.reduce((s, r) => s + r.total3Years, 0);

    const thClassById: Record<string, string> = {
        no: 'sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center whitespace-nowrap',
        kelurahan: cn(
            'sticky left-[44px] z-40 w-[190px] max-w-[190px] min-w-[190px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
            STICKY_RIGHT_SHADOW,
        ),
        kecamatan:
            'min-w-[140px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
        casesN2:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap',
        casesN1:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap',
        casesN0:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap',
        total3Years:
            'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap',
        avgAbj: 'min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap',
        statusLabel:
            'min-w-[130px] border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
    };

    return (
        <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle} · {filteredRows.length} kelurahan ·
                        Total {tot3} kasus (3 tahun)
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-negative-ink)] tabular-nums">
                        Endemis{' '}
                        <strong className="font-mono">{summary.endemis}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-warning-ink)] tabular-nums">
                        Sporadis{' '}
                        <strong className="font-mono">
                            {summary.sporadis}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-info-ink)] tabular-nums">
                        Potensial{' '}
                        <strong className="font-mono">
                            {summary.potensial}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-positive-ink)] tabular-nums">
                        Bebas{' '}
                        <strong className="font-mono">{summary.bebas}</strong>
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
                                    const isCenter = [
                                        'casesN2',
                                        'casesN1',
                                        'casesN0',
                                        'total3Years',
                                        'avgAbj',
                                    ].includes(header.id);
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
                                    Tidak ada kelurahan yang cocok dengan filter
                                    saat ini.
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
                                            row.original.total3Years === 0 &&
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
                                            } else if (cid === 'kelurahan') {
                                                tdClass = cn(
                                                    'sticky left-[44px] z-20 w-[190px] max-w-[190px] min-w-[190px] border-r border-b border-[var(--border)] px-3 py-2 font-medium text-foreground',
                                                    STICKY_RIGHT_SHADOW,
                                                    rowBg,
                                                );
                                            } else if (cid === 'kecamatan') {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-muted-foreground whitespace-nowrap';
                                            } else if (cid === 'total3Years') {
                                                tdClass =
                                                    'border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-semibold text-foreground tabular-nums whitespace-nowrap';
                                            } else if (cid === 'statusLabel') {
                                                tdClass =
                                                    'border-b border-[var(--border)] px-3 py-2 whitespace-nowrap';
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
                                    'sticky left-[44px] z-40 w-[190px] max-w-[190px] min-w-[190px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                TOTAL ({filteredRows.length} KELURAHAN)
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                                —
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {totN2}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {totN1}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {totN0}
                            </td>
                            <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                {tot3}
                            </td>
                            <td
                                colSpan={2}
                                className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap text-muted-foreground"
                            >
                                —
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
