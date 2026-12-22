'use client';

import {
    createColumnHelper,
    FlexRender,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import { Download, Layers, MoveHorizontal, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MONTH_NAMES_ID, type PeriodType } from '@/lib/domain/report-period';
import {
    AGE_BRACKET_LABELS,
    type AgeBracketKey,
    type DailyCaseReportsResult,
    type DailyReportTable,
    type DailyTableId,
    type DailyTableRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const dailyTableFeatures = tableFeatures({});
const dailyHelper = createColumnHelper<
    typeof dailyTableFeatures,
    DailyTableRow
>();

function DailyMatrixTable({
    tableData,
    daysInMonth,
    monthLabel,
    year,
    mmYyLabel,
    weekendSet,
}: {
    tableData: DailyReportTable;
    daysInMonth: number;
    monthLabel: string;
    year: number;
    mmYyLabel: string;
    weekendSet: Set<number>;
}) {
    const columns = useMemo(
        () =>
            dailyHelper.columns([
                dailyHelper.accessor('label', {
                    id: 'label',
                    header: 'KATEGORI',
                    cell: (info) => (
                        <span className="block truncate">
                            {info.getValue()}
                        </span>
                    ),
                }),
                dailyHelper.group({
                    id: 'days',
                    header: `TANGGAL (${monthLabel.toUpperCase()} ${year})`,
                    columns: dailyHelper.columns(
                        Array.from({ length: daysInMonth }, (_, i) => {
                            const day = i + 1;
                            return dailyHelper.accessor(
                                (row) => row.days[i] ?? 0,
                                {
                                    id: `d${day}`,
                                    header: String(day),
                                    cell: (info) => info.getValue(),
                                },
                            );
                        }),
                    ),
                }),
                dailyHelper.accessor('total', {
                    id: 'total',
                    header: mmYyLabel,
                    cell: (info) => info.getValue(),
                }),
            ]),
        [daysInMonth, monthLabel, year, mmYyLabel],
    );

    const table = useTable({
        features: dailyTableFeatures,
        columns,
        data: tableData.rows,
        getRowId: (row) => row.key,
    });

    const headerGroups = table.getHeaderGroups();

    return (
        <table className="w-max min-w-full border-separate border-spacing-0 text-center text-[11px]">
            <thead className="sticky top-0 z-30 text-foreground">
                {headerGroups.map((hg, groupIdx) => (
                    <tr
                        key={hg.id}
                        className={
                            groupIdx === 0
                                ? 'font-semibold'
                                : 'font-mono text-[10px]'
                        }
                    >
                        {hg.headers.map((header) => {
                            if (groupIdx === 0) {
                                if (header.id === 'label') {
                                    return (
                                        <th
                                            key={header.id}
                                            scope="col"
                                            rowSpan={2}
                                            className={cn(
                                                'sticky left-0 z-40 w-[210px] max-w-[210px] min-w-[210px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left whitespace-nowrap',
                                                STICKY_RIGHT_SHADOW,
                                            )}
                                        >
                                            <FlexRender header={header} />
                                        </th>
                                    );
                                }
                                if (header.id === 'total') {
                                    return (
                                        <th
                                            key={header.id}
                                            scope="col"
                                            rowSpan={2}
                                            className={cn(
                                                'sticky right-0 z-40 w-[64px] max-w-[64px] min-w-[64px] border-b border-l border-[var(--border)] bg-[var(--raised)] px-2 py-2 font-mono whitespace-nowrap text-[var(--accent)]',
                                                STICKY_LEFT_SHADOW,
                                            )}
                                        >
                                            <FlexRender header={header} />
                                        </th>
                                    );
                                }
                                return (
                                    <th
                                        key={header.id}
                                        colSpan={header.colSpan}
                                        className="border-r border-b border-[var(--border)] bg-[var(--raised)] py-1.5 text-[10.5px] whitespace-nowrap"
                                    >
                                        <FlexRender header={header} />
                                    </th>
                                );
                            }

                            if (header.isPlaceholder) return null;
                            const day = Number(header.id.slice(1));
                            const isWknd = weekendSet.has(day);
                            return (
                                <th
                                    key={header.id}
                                    scope="col"
                                    className={cn(
                                        'w-[34px] min-w-[34px] border-r border-b border-[var(--border)] px-1 py-1.5 whitespace-nowrap',
                                        isWknd
                                            ? 'bg-[var(--ground)] text-muted-foreground'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    <FlexRender header={header} />
                                </th>
                            );
                        })}
                    </tr>
                ))}
            </thead>

            <tbody>
                {table.getRowModel().rows.map((row, idx) => {
                    const orig = row.original;
                    const isGroup = orig.kind === 'group_subtotal';
                    const isChild = orig.kind === 'child';
                    const rowBg = isGroup
                        ? 'bg-[var(--raised)]'
                        : idx % 2 === 0
                          ? 'bg-[var(--surface)]'
                          : 'bg-[var(--ground)]';
                    return (
                        <tr
                            key={row.id}
                            className={cn(rowBg, isGroup && 'font-semibold')}
                        >
                            {row.getAllCells().map((cell) => {
                                const cid = cell.column.id;
                                if (cid === 'label') {
                                    return (
                                        <td
                                            key={cell.id}
                                            className={cn(
                                                'sticky left-0 z-20 w-[210px] max-w-[210px] min-w-[210px] border-r border-b border-[var(--border)] px-3 py-2 text-left',
                                                STICKY_RIGHT_SHADOW,
                                                rowBg,
                                                isChild &&
                                                    'pl-6 text-muted-foreground',
                                                isGroup &&
                                                    'font-semibold text-foreground',
                                            )}
                                        >
                                            <FlexRender cell={cell} />
                                        </td>
                                    );
                                }
                                if (cid === 'total') {
                                    return (
                                        <td
                                            key={cell.id}
                                            className={cn(
                                                'sticky right-0 z-20 w-[64px] max-w-[64px] min-w-[64px] border-b border-l border-[var(--border)] px-2 py-2 font-mono font-semibold whitespace-nowrap tabular-nums',
                                                STICKY_LEFT_SHADOW,
                                                rowBg,
                                                orig.total > 0
                                                    ? 'text-foreground'
                                                    : 'text-muted-foreground/60',
                                            )}
                                        >
                                            <FlexRender cell={cell} />
                                        </td>
                                    );
                                }
                                const day = Number(cid.slice(1));
                                const val = Number(cell.getValue() ?? 0);
                                const isWknd = weekendSet.has(day);
                                return (
                                    <td
                                        key={cell.id}
                                        className={cn(
                                            'w-[34px] min-w-[34px] border-r border-b border-[var(--border)] px-1 py-2 font-mono whitespace-nowrap tabular-nums',
                                            isWknd &&
                                                !isGroup &&
                                                'bg-[var(--ground)]',
                                            val > 0
                                                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                : 'text-muted-foreground/45',
                                        )}
                                    >
                                        <FlexRender cell={cell} />
                                    </td>
                                );
                            })}
                        </tr>
                    );
                })}
            </tbody>

            <tfoot className="sticky bottom-0 z-30 font-bold text-foreground">
                <tr>
                    <td
                        className={cn(
                            'sticky left-0 z-40 w-[210px] max-w-[210px] min-w-[210px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
                            STICKY_RIGHT_SHADOW,
                        )}
                    >
                        TOTAL KASUS HARIAN
                    </td>
                    {tableData.dailyTotals.map((val, dIdx) => (
                        <td
                            key={dIdx}
                            className={cn(
                                'w-[34px] min-w-[34px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1 py-2.5 font-mono whitespace-nowrap tabular-nums',
                                val > 0
                                    ? 'text-foreground'
                                    : 'text-muted-foreground/55',
                            )}
                        >
                            {val}
                        </td>
                    ))}
                    <td
                        className={cn(
                            'sticky right-0 z-40 w-[64px] max-w-[64px] min-w-[64px] border-t-2 border-l border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap text-[var(--accent)] tabular-nums',
                            STICKY_LEFT_SHADOW,
                        )}
                    >
                        {tableData.grandTotal}
                    </td>
                </tr>
            </tfoot>
        </table>
    );
}

const selectCls =
    'h-9 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-xs text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';
const STICKY_LEFT_SHADOW =
    'shadow-[-4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[-4px_0_12px_-4px_rgb(0_0_0/0.45)]';

export function DailyTables({
    data,
    periodType,
    onDailyMonthChange,
    onGenderChange,
    onAgeBracketChange,
    onExportSingleTable,
}: {
    data: DailyCaseReportsResult;
    periodType: PeriodType;
    onDailyMonthChange: (month: number) => void;
    onGenderChange: (gender: '' | 'L' | 'P') => void;
    onAgeBracketChange: (bracket: '' | AgeBracketKey) => void;
    onExportSingleTable: (tableId: DailyTableId) => void;
}) {
    const weekendSet = new Set(data.weekendDays);
    const [selectedTableId, setSelectedTableId] = useState<
        DailyTableId | 'all'
    >(data.tables[0]?.id ?? 'all');

    const visibleTables =
        selectedTableId === 'all'
            ? data.tables
            : data.tables.filter((t) => t.id === selectedTableId);
    const tablesToRender =
        visibleTables.length > 0 ? visibleTables : data.tables;

    return (
        <div className="min-w-0 space-y-4">
            {/* Control Strip for Daily Tab: Focused Matrix Switcher + Month/JK/Umur Filters + Print */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 print:hidden">
                <div
                    role="group"
                    aria-label="Pilih tabel harian"
                    className="flex flex-wrap items-center gap-1.5"
                >
                    {data.tables.map((t) => {
                        const active = selectedTableId === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedTableId(t.id)}
                                className={cn(
                                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors active:scale-[0.97]',
                                    active
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--ground)] text-foreground hover:border-[var(--accent)]/60',
                                )}
                            >
                                <span>{t.shortTitle}</span>
                                <span
                                    className={cn(
                                        'font-mono text-[10.5px] tabular-nums',
                                        active
                                            ? 'text-[var(--accent)]'
                                            : 'text-muted-foreground',
                                    )}
                                >
                                    {t.grandTotal}
                                </span>
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        aria-pressed={selectedTableId === 'all'}
                        onClick={() => setSelectedTableId('all')}
                        className={cn(
                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors active:scale-[0.97]',
                            selectedTableId === 'all'
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Layers className="size-3" aria-hidden />
                        Semua ({data.tables.length})
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {periodType !== 'bulanan' && (
                        <select
                            aria-label="Bulan matriks harian"
                            value={data.month}
                            onChange={(e) =>
                                onDailyMonthChange(Number(e.target.value))
                            }
                            className={selectCls}
                        >
                            {MONTH_NAMES_ID.slice(1).map((label, idx) => (
                                <option key={idx + 1} value={idx + 1}>
                                    Matriks: {label} {data.year}
                                </option>
                            ))}
                        </select>
                    )}

                    <select
                        aria-label="Filter jenis kelamin tabel harian"
                        value={data.genderFilter ?? ''}
                        onChange={(e) =>
                            onGenderChange(e.target.value as '' | 'L' | 'P')
                        }
                        className={selectCls}
                    >
                        <option value="">JK: Semua</option>
                        <option value="L">Laki-laki (L)</option>
                        <option value="P">Perempuan (P)</option>
                    </select>

                    <select
                        aria-label="Filter golongan umur tabel harian"
                        value={data.ageBracketFilter ?? ''}
                        onChange={(e) =>
                            onAgeBracketChange(
                                e.target.value as '' | AgeBracketKey,
                            )
                        }
                        className={selectCls}
                    >
                        <option value="">Umur: Semua</option>
                        {(
                            Object.entries(AGE_BRACKET_LABELS) as Array<
                                [AgeBracketKey, string]
                            >
                        ).map(([k, label]) => (
                            <option key={k} value={k}>
                                {label}
                            </option>
                        ))}
                    </select>

                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-9 gap-1.5 text-xs active:scale-[0.97]"
                    >
                        <Printer className="size-3.5" aria-hidden />
                        Cetak
                    </Button>
                </div>
            </div>

            {/* Official Daily Matrix Cards (focused on selected matrix, or all 5 when 'Semua' / printing) */}
            {data.tables.map((table) => {
                const isVisibleOnScreen = tablesToRender.some(
                    (t) => t.id === table.id,
                );
                return (
                    <section
                        key={table.id}
                        id={`daily-${table.id}`}
                        className={cn(
                            'min-w-0 break-inside-avoid overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)] print:block print:rounded-none print:border-black print:shadow-none',
                            !isVisibleOnScreen && 'hidden',
                        )}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 print:bg-white">
                            <div className="min-w-0 flex-1 text-left">
                                <h3 className="text-xs font-semibold tracking-tight text-foreground sm:text-[13px]">
                                    {table.title}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {data.locationName} · {table.dateBasisNote}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 print:hidden">
                                <span className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-muted-foreground md:inline-flex">
                                    <MoveHorizontal
                                        className="size-3"
                                        aria-hidden
                                    />
                                    Tgl 1–{data.daysInMonth}
                                </span>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() =>
                                        onExportSingleTable(table.id)
                                    }
                                    className="shrink-0 gap-1 active:scale-[0.97]"
                                >
                                    <Download className="size-3" aria-hidden />
                                    Excel ({table.shortTitle})
                                </Button>
                            </div>
                        </div>

                        <div className="relative isolate max-h-[68vh] w-full overflow-auto print:max-h-none print:overflow-visible">
                            <DailyMatrixTable
                                tableData={table}
                                daysInMonth={data.daysInMonth}
                                monthLabel={data.monthLabel}
                                year={data.year}
                                mmYyLabel={data.mmYyLabel}
                                weekendSet={weekendSet}
                            />
                        </div>

                        {/* Signature block (hidden on screen to reduce clutter, shown in print) */}
                        <div className="hidden grid-cols-2 gap-6 border-t border-[var(--border)] bg-[var(--surface)] px-8 py-5 text-center text-xs text-foreground print:grid">
                            <div className="space-y-12">
                                <div>
                                    <p>Mengetahui,</p>
                                    <p className="font-semibold">
                                        Kepala Bidang P2P
                                    </p>
                                </div>
                                <div className="space-y-1">
                                    <p className="font-mono text-muted-foreground">
                                        (................................................)
                                    </p>
                                    <p className="font-mono text-[11px] text-muted-foreground">
                                        NIP.
                                        ........................................
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-12">
                                <div>
                                    <p>{data.signatureDateLabel}</p>
                                    <p className="font-semibold">
                                        Pengelola Program
                                    </p>
                                </div>
                                <div className="space-y-1">
                                    <p className="font-mono text-muted-foreground">
                                        (................................................)
                                    </p>
                                    <p className="font-mono text-[11px] text-muted-foreground">
                                        NIP.
                                        ........................................
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
