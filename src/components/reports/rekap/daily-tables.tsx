'use client';

import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MONTH_NAMES_ID, type PeriodType } from '@/lib/domain/report-period';
import {
    AGE_BRACKET_LABELS,
    type AgeBracketKey,
    type DailyCaseReportsResult,
    type DailyTableId,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const selectCls =
    'h-8 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-xs text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25';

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

    return (
        <div className="space-y-5">
            {/* Control Strip for Daily Tab: Quick Jump + Month Picker (if non-monthly) + JK/Umur Filters + Print */}
            <div className="print:hidden flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                    {data.tables.map((t) => (
                        <a
                            key={t.id}
                            href={`#daily-${t.id}`}
                            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--ground)] px-2.5 text-[11.5px] font-medium text-foreground transition-colors active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--accent)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--accent)]"
                        >
                            <span>{t.shortTitle}</span>
                            <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                {t.grandTotal}
                            </span>
                        </a>
                    ))}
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
                        className="h-8 gap-1.5 text-xs active:scale-[0.97]"
                    >
                        <Printer className="size-3.5" aria-hidden />
                        Cetak
                    </Button>
                </div>
            </div>

            {/* 5 Official Daily Matrix Cards */}
            {data.tables.map((table) => (
                <section
                    key={table.id}
                    id={`daily-${table.id}`}
                    className="break-inside-avoid overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)] print:rounded-none print:border-black print:shadow-none"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 print:bg-white">
                        <div className="min-w-0 flex-1 text-center sm:text-left">
                            <h3 className="text-xs font-bold tracking-tight text-foreground uppercase sm:text-[13px]">
                                {table.title}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {data.locationName} · {table.dateBasisNote}
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onExportSingleTable(table.id)}
                            className="print:hidden shrink-0 gap-1 active:scale-[0.97]"
                        >
                            <Download className="size-3" aria-hidden />
                            Excel ({table.shortTitle})
                        </Button>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-center text-[11px]">
                            <thead className="bg-[var(--raised)] text-foreground">
                                <tr className="border-b border-[var(--border)] font-semibold">
                                    <th
                                        scope="col"
                                        rowSpan={2}
                                        className="sticky left-0 z-20 min-w-[190px] border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left"
                                    >
                                        KATEGORI
                                    </th>
                                    <th
                                        colSpan={data.daysInMonth}
                                        className="border-r-2 border-[var(--border)] bg-[var(--raised)] py-1 text-[10.5px]"
                                    >
                                        TANGGAL ({data.monthLabel.toUpperCase()}{' '}
                                        {data.year})
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={2}
                                        className="sticky right-0 z-20 min-w-[58px] bg-[var(--raised)] px-2 py-2 font-mono text-[var(--accent)]"
                                    >
                                        {data.mmYyLabel}
                                    </th>
                                </tr>
                                <tr className="border-b border-[var(--border)] font-mono text-[10px]">
                                    {Array.from(
                                        { length: data.daysInMonth },
                                        (_, i) => {
                                            const day = i + 1;
                                            const isWknd = weekendSet.has(day);
                                            return (
                                                <th
                                                    key={day}
                                                    scope="col"
                                                    className={cn(
                                                        'min-w-[28px] border-r border-[var(--border)] px-1 py-1',
                                                        day ===
                                                            data.daysInMonth &&
                                                            'border-r-2',
                                                        isWknd
                                                            ? 'bg-[var(--ground)] text-muted-foreground'
                                                            : 'bg-[var(--raised)]',
                                                    )}
                                                >
                                                    {day}
                                                </th>
                                            );
                                        },
                                    )}
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-[var(--border)]">
                                {table.rows.map((row, idx) => {
                                    const isGroup =
                                        row.kind === 'group_subtotal';
                                    const isChild = row.kind === 'child';
                                    const rowBg = isGroup
                                        ? 'bg-[var(--raised)]'
                                        : idx % 2 === 0
                                          ? 'bg-[var(--surface)]'
                                          : 'bg-[var(--ground)]';
                                    return (
                                        <tr
                                            key={row.key}
                                            className={cn(
                                                rowBg,
                                                isGroup && 'font-semibold',
                                            )}
                                        >
                                            <td
                                                className={cn(
                                                    'sticky left-0 z-10 border-r-2 border-[var(--border)] px-3 py-1.5 text-left',
                                                    rowBg,
                                                    isChild &&
                                                        'pl-6 text-muted-foreground',
                                                    isGroup &&
                                                        'font-semibold text-foreground',
                                                )}
                                            >
                                                {row.label}
                                            </td>
                                            {row.days.map((val, dIdx) => {
                                                const day = dIdx + 1;
                                                const isWknd =
                                                    weekendSet.has(day);
                                                return (
                                                    <td
                                                        key={day}
                                                        className={cn(
                                                            'border-r border-[var(--border)] px-1 py-1.5 font-mono tabular-nums',
                                                            day ===
                                                                data.daysInMonth &&
                                                                'border-r-2',
                                                            isWknd &&
                                                                !isGroup &&
                                                                'bg-[var(--ground)]',
                                                            val > 0
                                                                ? 'font-semibold text-foreground'
                                                                : 'text-muted-foreground/70',
                                                        )}
                                                    >
                                                        {val}
                                                    </td>
                                                );
                                            })}
                                            <td
                                                className={cn(
                                                    'sticky right-0 z-10 px-2 py-1.5 font-mono font-semibold text-foreground tabular-nums',
                                                    rowBg,
                                                )}
                                            >
                                                {row.total}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>

                            <tfoot className="border-t-2 border-[var(--border)] bg-[var(--raised)] font-bold text-foreground">
                                <tr>
                                    <td className="sticky left-0 z-20 border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left">
                                        TOTAL KASUS HARIAN
                                    </td>
                                    {table.dailyTotals.map((val, dIdx) => (
                                        <td
                                            key={dIdx}
                                            className={cn(
                                                'border-r border-[var(--border)] bg-[var(--raised)] px-1 py-2 font-mono tabular-nums',
                                                dIdx + 1 === data.daysInMonth &&
                                                    'border-r-2',
                                            )}
                                        >
                                            {val}
                                        </td>
                                    ))}
                                    <td className="sticky right-0 z-20 bg-[var(--raised)] px-2 py-2 font-mono text-[var(--accent)] tabular-nums">
                                        {table.grandTotal}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>

                    {/* Signature block (visible on screen subtly and full-size in print) */}
                    <div className="grid grid-cols-2 gap-6 border-t border-[var(--border)] bg-[var(--surface)] px-8 py-5 text-center text-xs text-foreground">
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
                                    NIP. ........................................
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
                                    NIP. ........................................
                                </p>
                            </div>
                        </div>
                    </div>
                </section>
            ))}
        </div>
    );
}
