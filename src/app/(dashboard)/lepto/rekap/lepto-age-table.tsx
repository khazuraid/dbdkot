'use client';

import {
    Building2,
    ChevronRight,
    Columns3,
    LayoutList,
    MapPin,
    MoveHorizontal,
    Table2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Empty } from '@/components/shell/page';
import type {
    LeptoAgeCell,
    LeptoAgeReportResult,
    LeptoAgeRow,
    LeptoGroupBy,
    LeptoRekapLevel,
} from '@/lib/domain/lepto-rekap';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export type LeptoAgeViewMode = 'ringkas' | 'lengkap' | 'dinas';

type AgeBucketKey = 'under1' | 'age1_4' | 'age5_14' | 'age15_44' | 'over44';

const AGE_BUCKETS: ReadonlyArray<{
    key: AgeBucketKey;
    label: string;
    dinasLabel: string;
}> = [
    { key: 'under1', label: '< 1 th', dinasLabel: '<1 th' },
    { key: 'age1_4', label: '1 - 4 th', dinasLabel: '1-4 th' },
    { key: 'age5_14', label: '5 - 14 th', dinasLabel: '5-14 th' },
    { key: 'age15_44', label: '15 - 44 th', dinasLabel: '15-44 th' },
    { key: 'over44', label: '> 44 th', dinasLabel: '>44 th' },
];

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

function CellValue({
    value,
    mode,
    danger = false,
}: {
    value: number;
    mode: LeptoAgeViewMode;
    danger?: boolean;
}) {
    if (value === 0) {
        if (mode === 'dinas') {
            return (
                <span className="font-mono text-muted-foreground tabular-nums">
                    —
                </span>
            );
        }
        return (
            <span className="font-mono text-muted-foreground/60 tabular-nums">
                ·
            </span>
        );
    }
    return (
        <span
            className={cn(
                'font-mono font-medium tabular-nums',
                danger
                    ? 'font-semibold text-[var(--negative)]'
                    : 'text-foreground',
            )}
        >
            {formatNumber(value)}
        </span>
    );
}

function formatCfr(cfrPct: number): string {
    return `${cfrPct.toFixed(1)}%`;
}

function cellLP(cell: LeptoAgeCell) {
    return { l: cell.lP, p: cell.pP };
}

function entityHeaderForLevel(level: LeptoRekapLevel): string {
    if (level === 'puskesmas') return 'Puskesmas';
    if (level === 'rs_daily') return 'Tanggal Onset';
    if (level === 'kelurahan') return 'Kelurahan';
    return 'Kecamatan';
}

export function LeptoAgeTable({
    report,
    level,
    groupBy,
    onGroupByChange,
    canGroupByPuskesmas = false,
    mode: controlledMode,
    onModeChange,
    searchQuery = '',
    onDrillDown,
    periodLabel,
}: {
    report: LeptoAgeReportResult;
    level: LeptoRekapLevel;
    groupBy: LeptoGroupBy;
    onGroupByChange?: (gb: LeptoGroupBy) => void;
    canGroupByPuskesmas?: boolean;
    mode?: LeptoAgeViewMode;
    onModeChange?: (m: LeptoAgeViewMode) => void;
    searchQuery?: string;
    onDrillDown?: (rowName: string) => void;
    periodLabel: string;
}) {
    const [internalMode, setInternalMode] =
        useState<LeptoAgeViewMode>('ringkas');
    const mode = controlledMode ?? internalMode;
    const setMode = (next: LeptoAgeViewMode) => {
        if (onModeChange) onModeChange(next);
        else setInternalMode(next);
    };

    const q = searchQuery.trim().toLowerCase();
    const visibleRows = useMemo(() => {
        if (!q) return report.rows;
        return report.rows.filter((r) => r.name.toLowerCase().includes(q));
    }, [report.rows, q]);

    const entityHeader = entityHeaderForLevel(level);
    const canDrill = Boolean(
        onDrillDown && level !== 'rs_daily' && level !== 'cases',
    );

    const renderEntityCell = (row: LeptoAgeRow) => {
        if (
            canDrill &&
            row.name !== 'Luar Wilayah / Tidak tercatat' &&
            row.name !== 'Tidak tercatat' &&
            row.name !== 'Belum ditetapkan'
        ) {
            return (
                <button
                    type="button"
                    onClick={() => onDrillDown?.(row.name)}
                    className="group/drill inline-flex w-full cursor-pointer items-center justify-between gap-2 text-left font-medium text-foreground hover:text-[var(--accent)]"
                >
                    <span className="truncate">{row.name}</span>
                    <ChevronRight
                        className="size-3.5 shrink-0 text-muted-foreground opacity-50 transition-transform group-hover/drill:translate-x-0.5 group-hover/drill:text-[var(--accent)] group-hover/drill:opacity-100"
                        aria-hidden
                    />
                </button>
            );
        }
        return <span>{row.name}</span>;
    };

    const renderRingkas = () => (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-[12px]">
                <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--raised)]/70 text-[10.5px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                        <th
                            rowSpan={2}
                            className="sticky left-0 z-20 w-10 border-r border-[var(--rule)] bg-[var(--raised)] px-2 py-2 text-center"
                        >
                            No
                        </th>
                        <th
                            rowSpan={2}
                            className={cn(
                                'sticky left-10 z-20 min-w-[210px] border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left',
                                STICKY_RIGHT_SHADOW,
                            )}
                        >
                            {entityHeader}
                        </th>
                        {AGE_BUCKETS.map((b) => (
                            <th
                                key={b.key}
                                colSpan={2}
                                className="border-r border-[var(--rule)] px-2 py-1.5 text-center"
                            >
                                {b.label}
                            </th>
                        ))}
                        <th
                            colSpan={2}
                            className="border-r border-[var(--rule)] bg-[var(--surface-2)]/60 px-2 py-1.5 text-center"
                        >
                            Total
                        </th>
                        <th
                            rowSpan={2}
                            className="border-r border-[var(--rule)] px-2.5 py-2 text-right"
                        >
                            P
                        </th>
                        <th
                            rowSpan={2}
                            className="border-r border-[var(--rule)] px-2.5 py-2 text-right"
                        >
                            M
                        </th>
                        <th
                            rowSpan={2}
                            className="border-r border-[var(--rule)] px-2.5 py-2 text-right"
                        >
                            Konf.
                        </th>
                        <th
                            rowSpan={2}
                            className="border-r border-[var(--rule)] px-2.5 py-2 text-right"
                        >
                            di PE
                        </th>
                        <th rowSpan={2} className="px-3 py-2 text-right">
                            CFR (%)
                        </th>
                    </tr>
                    <tr className="border-b border-[var(--border)] bg-[var(--raised)]/55 text-[10.5px] font-semibold text-muted-foreground">
                        {AGE_BUCKETS.map((b) => (
                            <React.Fragment key={b.key}>
                                <th className="w-10 border-r border-[var(--rule)]/70 px-1.5 py-1 text-center">
                                    L
                                </th>
                                <th className="w-10 border-r border-[var(--rule)] px-1.5 py-1 text-center">
                                    P
                                </th>
                            </React.Fragment>
                        ))}
                        <th className="w-11 border-r border-[var(--rule)]/70 bg-[var(--surface-2)]/60 px-1.5 py-1 text-center">
                            L
                        </th>
                        <th className="w-11 border-r border-[var(--rule)] bg-[var(--surface-2)]/60 px-1.5 py-1 text-center">
                            P
                        </th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)]">
                    {visibleRows.map((row: LeptoAgeRow, idx: number) => (
                        <tr
                            key={row.id}
                            className="group transition-colors hover:bg-[var(--raised)]/35"
                        >
                            <td className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--surface)] px-2 py-2.5 text-center font-mono text-[11.5px] text-muted-foreground tabular-nums group-hover:bg-[var(--raised)]">
                                {idx + 1}
                            </td>
                            <td
                                className={cn(
                                    'sticky left-10 z-10 border-r border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 font-medium text-foreground group-hover:bg-[var(--raised)]',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                {renderEntityCell(row)}
                            </td>
                            {AGE_BUCKETS.map((b) => {
                                const counts = cellLP(row[b.key]);
                                return (
                                    <React.Fragment key={b.key}>
                                        <td className="border-r border-[var(--rule)]/60 px-1.5 py-2.5 text-center">
                                            <CellValue
                                                value={counts.l}
                                                mode={mode}
                                            />
                                        </td>
                                        <td className="border-r border-[var(--rule)] px-1.5 py-2.5 text-center">
                                            <CellValue
                                                value={counts.p}
                                                mode={mode}
                                            />
                                        </td>
                                    </React.Fragment>
                                );
                            })}
                            <td className="border-r border-[var(--rule)]/60 bg-[var(--surface-2)]/40 px-1.5 py-2.5 text-center">
                                <CellValue value={row.total.lP} mode={mode} />
                            </td>
                            <td className="border-r border-[var(--rule)] bg-[var(--surface-2)]/40 px-1.5 py-2.5 text-center">
                                <CellValue value={row.total.pP} mode={mode} />
                            </td>
                            <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right font-mono font-semibold text-foreground tabular-nums">
                                {formatNumber(row.totalP)}
                            </td>
                            <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right">
                                <CellValue
                                    value={row.totalM}
                                    mode={mode}
                                    danger={row.totalM > 0}
                                />
                            </td>
                            <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right">
                                <CellValue value={row.confirmed} mode={mode} />
                            </td>
                            <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right">
                                <CellValue value={row.peDone} mode={mode} />
                            </td>
                            <td
                                className={cn(
                                    'px-3 py-2.5 text-right font-mono tabular-nums',
                                    row.cfrPct > 0
                                        ? 'font-semibold text-[var(--negative)]'
                                        : 'text-muted-foreground',
                                )}
                            >
                                {formatCfr(row.cfrPct)}
                            </td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="border-t-2 border-[var(--border)] bg-[var(--raised)]/65 text-[12px] font-semibold">
                    <tr>
                        <td className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--raised)] px-2 py-2.5" />
                        <td
                            className={cn(
                                'sticky left-10 z-10 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 tracking-wide uppercase',
                                STICKY_RIGHT_SHADOW,
                            )}
                        >
                            {report.totals.name}
                        </td>
                        {AGE_BUCKETS.map((b) => (
                            <React.Fragment key={b.key}>
                                <td className="border-r border-[var(--rule)]/60 px-1.5 py-2.5 text-center font-mono tabular-nums">
                                    {formatNumber(report.totals[b.key].lP)}
                                </td>
                                <td className="border-r border-[var(--rule)] px-1.5 py-2.5 text-center font-mono tabular-nums">
                                    {formatNumber(report.totals[b.key].pP)}
                                </td>
                            </React.Fragment>
                        ))}
                        <td className="border-r border-[var(--rule)]/60 bg-[var(--surface-2)] px-1.5 py-2.5 text-center font-mono tabular-nums">
                            {formatNumber(report.totals.total.lP)}
                        </td>
                        <td className="border-r border-[var(--rule)] bg-[var(--surface-2)] px-1.5 py-2.5 text-center font-mono tabular-nums">
                            {formatNumber(report.totals.total.pP)}
                        </td>
                        <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(report.totals.totalP)}
                        </td>
                        <td
                            className={cn(
                                'border-r border-[var(--rule)] px-2.5 py-2.5 text-right font-mono tabular-nums',
                                report.totals.totalM > 0 &&
                                    'text-[var(--negative)]',
                            )}
                        >
                            {formatNumber(report.totals.totalM)}
                        </td>
                        <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(report.totals.confirmed)}
                        </td>
                        <td className="border-r border-[var(--rule)] px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(report.totals.peDone)}
                        </td>
                        <td
                            className={cn(
                                'px-3 py-2.5 text-right font-mono tabular-nums',
                                report.totals.cfrPct > 0 &&
                                    'text-[var(--negative)]',
                            )}
                        >
                            {formatCfr(report.totals.cfrPct)}
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );

    const renderDetailedMatrix = (isDinas: boolean) => {
        const borderCell = isDinas
            ? 'border border-[var(--border)]'
            : 'border-r border-[var(--rule)]';
        const borderSub = isDinas
            ? 'border border-[var(--border)]'
            : 'border-r border-[var(--rule)]/60';
        const rowHover = isDinas
            ? 'hover:bg-[var(--raised)]/40'
            : 'transition-colors hover:bg-[var(--raised)]/35';

        return (
            <div className="overflow-x-auto">
                <table
                    className={cn(
                        'w-full min-w-[1380px] border-collapse text-[11.5px]',
                        isDinas && 'border border-[var(--border)]',
                    )}
                >
                    <thead>
                        <tr className="border-b border-[var(--border)] bg-[var(--raised)]/75 text-[10px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                            <th
                                rowSpan={3}
                                className={cn(
                                    'sticky left-0 z-20 w-10 bg-[var(--raised)] px-2 py-2 text-center',
                                    borderCell,
                                )}
                            >
                                No
                            </th>
                            <th
                                rowSpan={3}
                                className={cn(
                                    'sticky left-10 z-20 min-w-[200px] bg-[var(--raised)] px-3 py-2 text-left',
                                    isDinas
                                        ? 'border border-[var(--border)]'
                                        : 'border-r border-[var(--border)]',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                {entityHeader}
                            </th>
                            <th
                                colSpan={20}
                                className={cn(
                                    'px-2 py-1.5 text-center',
                                    borderCell,
                                )}
                            >
                                Golongan Umur (Tahun)
                            </th>
                            <th
                                colSpan={4}
                                className={cn(
                                    'bg-[var(--surface-2)]/70 px-2 py-1.5 text-center',
                                    borderCell,
                                )}
                            >
                                Total L/P
                            </th>
                            <th
                                colSpan={5}
                                rowSpan={2}
                                className={cn(
                                    'px-2 py-1.5 text-center',
                                    isDinas && 'border border-[var(--border)]',
                                )}
                            >
                                Jumlah
                            </th>
                        </tr>
                        <tr className="border-b border-[var(--border)] bg-[var(--raised)]/65 text-[10px] font-semibold text-muted-foreground">
                            {AGE_BUCKETS.map((b) => (
                                <th
                                    key={b.key}
                                    colSpan={4}
                                    className={cn(
                                        'px-1.5 py-1 text-center',
                                        borderCell,
                                    )}
                                >
                                    {isDinas ? b.dinasLabel : b.label}
                                </th>
                            ))}
                            <th
                                colSpan={2}
                                className={cn(
                                    'bg-[var(--surface-2)]/70 px-1.5 py-1 text-center',
                                    borderSub,
                                )}
                            >
                                L
                            </th>
                            <th
                                colSpan={2}
                                className={cn(
                                    'bg-[var(--surface-2)]/70 px-1.5 py-1 text-center',
                                    borderCell,
                                )}
                            >
                                P
                            </th>
                        </tr>
                        <tr className="border-b border-[var(--border)] bg-[var(--raised)]/50 text-[9.5px] font-semibold text-muted-foreground">
                            {AGE_BUCKETS.map((b) => (
                                <React.Fragment key={b.key}>
                                    <th
                                        className={cn(
                                            'w-8 px-1 py-1 text-center',
                                            borderSub,
                                        )}
                                        title={`${b.label} Laki-laki Penderita`}
                                    >
                                        LP
                                    </th>
                                    <th
                                        className={cn(
                                            'w-8 px-1 py-1 text-center',
                                            borderSub,
                                        )}
                                        title={`${b.label} Laki-laki Meninggal`}
                                    >
                                        LM
                                    </th>
                                    <th
                                        className={cn(
                                            'w-8 px-1 py-1 text-center',
                                            borderSub,
                                        )}
                                        title={`${b.label} Perempuan Penderita`}
                                    >
                                        PP
                                    </th>
                                    <th
                                        className={cn(
                                            'w-8 px-1 py-1 text-center',
                                            borderCell,
                                        )}
                                        title={`${b.label} Perempuan Meninggal`}
                                    >
                                        PM
                                    </th>
                                </React.Fragment>
                            ))}
                            <th
                                className={cn(
                                    'w-9 bg-[var(--surface-2)]/60 px-1 py-1 text-center',
                                    borderSub,
                                )}
                            >
                                P
                            </th>
                            <th
                                className={cn(
                                    'w-9 bg-[var(--surface-2)]/60 px-1 py-1 text-center',
                                    borderSub,
                                )}
                            >
                                M
                            </th>
                            <th
                                className={cn(
                                    'w-9 bg-[var(--surface-2)]/60 px-1 py-1 text-center',
                                    borderSub,
                                )}
                            >
                                P
                            </th>
                            <th
                                className={cn(
                                    'w-9 bg-[var(--surface-2)]/60 px-1 py-1 text-center',
                                    borderCell,
                                )}
                            >
                                M
                            </th>
                            <th
                                className={cn(
                                    'w-12 px-1.5 py-1 text-right',
                                    borderSub,
                                )}
                            >
                                P
                            </th>
                            <th
                                className={cn(
                                    'w-12 px-1.5 py-1 text-right',
                                    borderSub,
                                )}
                            >
                                M
                            </th>
                            <th
                                className={cn(
                                    'w-12 px-1.5 py-1 text-right',
                                    borderSub,
                                )}
                            >
                                Konf.
                            </th>
                            <th
                                className={cn(
                                    'w-12 px-1.5 py-1 text-right',
                                    borderSub,
                                )}
                            >
                                PE
                            </th>
                            <th
                                className={cn(
                                    'w-16 px-2 py-1 text-right',
                                    isDinas && 'border border-[var(--border)]',
                                )}
                            >
                                CFR %
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--rule)]">
                        {visibleRows.map((row: LeptoAgeRow, idx: number) => (
                            <tr key={row.id} className={cn('group', rowHover)}>
                                <td
                                    className={cn(
                                        'sticky left-0 z-10 bg-[var(--surface)] px-2 py-2 text-center font-mono text-[11px] text-muted-foreground tabular-nums group-hover:bg-[var(--raised)]',
                                        borderCell,
                                    )}
                                >
                                    {idx + 1}
                                </td>
                                <td
                                    className={cn(
                                        'sticky left-10 z-10 bg-[var(--surface)] px-3 py-2 font-medium text-foreground group-hover:bg-[var(--raised)]',
                                        isDinas
                                            ? 'border border-[var(--border)]'
                                            : 'border-r border-[var(--border)]',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    {renderEntityCell(row)}
                                </td>
                                {AGE_BUCKETS.map((b) => {
                                    const c = row[b.key];
                                    return (
                                        <React.Fragment key={b.key}>
                                            <td
                                                className={cn(
                                                    'px-1 py-2 text-center',
                                                    borderSub,
                                                )}
                                            >
                                                <CellValue
                                                    value={c.lP}
                                                    mode={mode}
                                                />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-1 py-2 text-center',
                                                    borderSub,
                                                )}
                                            >
                                                <CellValue
                                                    value={c.lM}
                                                    mode={mode}
                                                    danger={c.lM > 0}
                                                />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-1 py-2 text-center',
                                                    borderSub,
                                                )}
                                            >
                                                <CellValue
                                                    value={c.pP}
                                                    mode={mode}
                                                />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-1 py-2 text-center',
                                                    borderCell,
                                                )}
                                            >
                                                <CellValue
                                                    value={c.pM}
                                                    mode={mode}
                                                    danger={c.pM > 0}
                                                />
                                            </td>
                                        </React.Fragment>
                                    );
                                })}
                                <td
                                    className={cn(
                                        'bg-[var(--surface-2)]/40 px-1 py-2 text-center',
                                        borderSub,
                                    )}
                                >
                                    <CellValue
                                        value={row.total.lP}
                                        mode={mode}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'bg-[var(--surface-2)]/40 px-1 py-2 text-center',
                                        borderSub,
                                    )}
                                >
                                    <CellValue
                                        value={row.total.lM}
                                        mode={mode}
                                        danger={row.total.lM > 0}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'bg-[var(--surface-2)]/40 px-1 py-2 text-center',
                                        borderSub,
                                    )}
                                >
                                    <CellValue
                                        value={row.total.pP}
                                        mode={mode}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'bg-[var(--surface-2)]/40 px-1 py-2 text-center',
                                        borderCell,
                                    )}
                                >
                                    <CellValue
                                        value={row.total.pM}
                                        mode={mode}
                                        danger={row.total.pM > 0}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'px-1.5 py-2 text-right font-mono font-semibold text-foreground tabular-nums',
                                        borderSub,
                                    )}
                                >
                                    {formatNumber(row.totalP)}
                                </td>
                                <td
                                    className={cn(
                                        'px-1.5 py-2 text-right',
                                        borderSub,
                                    )}
                                >
                                    <CellValue
                                        value={row.totalM}
                                        mode={mode}
                                        danger={row.totalM > 0}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'px-1.5 py-2 text-right',
                                        borderSub,
                                    )}
                                >
                                    <CellValue
                                        value={row.confirmed}
                                        mode={mode}
                                    />
                                </td>
                                <td
                                    className={cn(
                                        'px-1.5 py-2 text-right',
                                        borderSub,
                                    )}
                                >
                                    <CellValue value={row.peDone} mode={mode} />
                                </td>
                                <td
                                    className={cn(
                                        'px-2 py-2 text-right font-mono tabular-nums',
                                        isDinas &&
                                            'border border-[var(--border)]',
                                        row.cfrPct > 0
                                            ? 'font-semibold text-[var(--negative)]'
                                            : 'text-muted-foreground',
                                    )}
                                >
                                    {formatCfr(row.cfrPct)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="border-t-2 border-[var(--border)] bg-[var(--raised)]/75 text-[11.5px] font-bold">
                        <tr>
                            <td
                                className={cn(
                                    'sticky left-0 z-10 bg-[var(--raised)] px-2 py-2.5',
                                    borderCell,
                                )}
                            />
                            <td
                                className={cn(
                                    'sticky left-10 z-10 bg-[var(--raised)] px-3 py-2.5 tracking-wide uppercase',
                                    isDinas
                                        ? 'border border-[var(--border)]'
                                        : 'border-r border-[var(--border)]',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                {isDinas ? 'TOTAL' : report.totals.name}
                            </td>
                            {AGE_BUCKETS.map((b) => {
                                const c = report.totals[b.key];
                                return (
                                    <React.Fragment key={b.key}>
                                        <td
                                            className={cn(
                                                'px-1 py-2.5 text-center font-mono tabular-nums',
                                                borderSub,
                                            )}
                                        >
                                            {formatNumber(c.lP)}
                                        </td>
                                        <td
                                            className={cn(
                                                'px-1 py-2.5 text-center font-mono tabular-nums',
                                                borderSub,
                                                c.lM > 0 &&
                                                    'text-[var(--negative)]',
                                            )}
                                        >
                                            {formatNumber(c.lM)}
                                        </td>
                                        <td
                                            className={cn(
                                                'px-1 py-2.5 text-center font-mono tabular-nums',
                                                borderSub,
                                            )}
                                        >
                                            {formatNumber(c.pP)}
                                        </td>
                                        <td
                                            className={cn(
                                                'px-1 py-2.5 text-center font-mono tabular-nums',
                                                borderCell,
                                                c.pM > 0 &&
                                                    'text-[var(--negative)]',
                                            )}
                                        >
                                            {formatNumber(c.pM)}
                                        </td>
                                    </React.Fragment>
                                );
                            })}
                            <td
                                className={cn(
                                    'bg-[var(--surface-2)] px-1 py-2.5 text-center font-mono tabular-nums',
                                    borderSub,
                                )}
                            >
                                {formatNumber(report.totals.total.lP)}
                            </td>
                            <td
                                className={cn(
                                    'bg-[var(--surface-2)] px-1 py-2.5 text-center font-mono tabular-nums',
                                    borderSub,
                                    report.totals.total.lM > 0 &&
                                        'text-[var(--negative)]',
                                )}
                            >
                                {formatNumber(report.totals.total.lM)}
                            </td>
                            <td
                                className={cn(
                                    'bg-[var(--surface-2)] px-1 py-2.5 text-center font-mono tabular-nums',
                                    borderSub,
                                )}
                            >
                                {formatNumber(report.totals.total.pP)}
                            </td>
                            <td
                                className={cn(
                                    'bg-[var(--surface-2)] px-1 py-2.5 text-center font-mono tabular-nums',
                                    borderCell,
                                    report.totals.total.pM > 0 &&
                                        'text-[var(--negative)]',
                                )}
                            >
                                {formatNumber(report.totals.total.pM)}
                            </td>
                            <td
                                className={cn(
                                    'px-1.5 py-2.5 text-right font-mono tabular-nums',
                                    borderSub,
                                )}
                            >
                                {formatNumber(report.totals.totalP)}
                            </td>
                            <td
                                className={cn(
                                    'px-1.5 py-2.5 text-right font-mono tabular-nums',
                                    borderSub,
                                    report.totals.totalM > 0 &&
                                        'text-[var(--negative)]',
                                )}
                            >
                                {formatNumber(report.totals.totalM)}
                            </td>
                            <td
                                className={cn(
                                    'px-1.5 py-2.5 text-right font-mono tabular-nums',
                                    borderSub,
                                )}
                            >
                                {formatNumber(report.totals.confirmed)}
                            </td>
                            <td
                                className={cn(
                                    'px-1.5 py-2.5 text-right font-mono tabular-nums',
                                    borderSub,
                                )}
                            >
                                {formatNumber(report.totals.peDone)}
                            </td>
                            <td
                                className={cn(
                                    'px-2 py-2.5 text-right font-mono tabular-nums',
                                    isDinas && 'border border-[var(--border)]',
                                    report.totals.cfrPct > 0 &&
                                        'text-[var(--negative)]',
                                )}
                            >
                                {formatCfr(report.totals.cfrPct)}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        );
    };

    return (
        <section
            aria-label="Laporan penderita Leptospirosis menurut golongan umur"
            className="surface overflow-hidden"
        >
            <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-0.5">
                    <h2 className="text-[13.5px] font-semibold tracking-[0.02em] text-foreground uppercase">
                        LAPORAN PENDERITA LEPTOSPIROSIS MENURUT GOLONGAN UMUR
                    </h2>
                    <p className="text-[12px] text-muted-foreground tabular-nums">
                        {periodLabel} · {formatNumber(report.totals.totalP)}{' '}
                        kasus · {formatNumber(report.totals.totalM)} meninggal
                        (CFR {formatCfr(report.totals.cfrPct)})
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                    {onGroupByChange && level !== 'rs_daily' && (
                        <div
                            role="group"
                            aria-label="Kelompokkan baris berdasarkan"
                            className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                        >
                            <button
                                type="button"
                                onClick={() => onGroupByChange('wilayah')}
                                aria-pressed={groupBy === 'wilayah'}
                                className={cn(
                                    'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                    groupBy === 'wilayah'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <MapPin className="size-3" aria-hidden />
                                Kecamatan
                            </button>
                            <button
                                type="button"
                                onClick={() => onGroupByChange('kelurahan')}
                                aria-pressed={groupBy === 'kelurahan'}
                                className={cn(
                                    'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                    groupBy === 'kelurahan'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <MapPin className="size-3" aria-hidden />
                                Kelurahan
                            </button>
                            {canGroupByPuskesmas && (
                                <button
                                    type="button"
                                    onClick={() => onGroupByChange('puskesmas')}
                                    aria-pressed={groupBy === 'puskesmas'}
                                    className={cn(
                                        'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                        groupBy === 'puskesmas'
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <Building2 className="size-3" aria-hidden />
                                    Puskesmas
                                </button>
                            )}
                        </div>
                    )}

                    <div
                        role="group"
                        aria-label="Pilih mode tampilan tabel"
                        className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                    >
                        <button
                            type="button"
                            onClick={() => setMode('ringkas')}
                            aria-pressed={mode === 'ringkas'}
                            className={cn(
                                'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                mode === 'ringkas'
                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <LayoutList className="size-3" aria-hidden />
                            Ringkas (L/P)
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('lengkap')}
                            aria-pressed={mode === 'lengkap'}
                            className={cn(
                                'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                mode === 'lengkap'
                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Columns3 className="size-3" aria-hidden />
                            Lengkap (P/M)
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('dinas')}
                            aria-pressed={mode === 'dinas'}
                            className={cn(
                                'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[11.5px] font-medium transition-colors',
                                mode === 'dinas'
                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Table2 className="size-3" aria-hidden />
                            Format Dinas
                        </button>
                    </div>
                </div>
            </div>

            {visibleRows.length === 0 ? (
                <div className="p-8">
                    <Empty>
                        Belum ada kasus Leptospirosis yang sesuai dengan filter
                        aktif.
                    </Empty>
                </div>
            ) : (
                <>
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--ground)]/35 px-4 py-1.5 text-[11px] text-muted-foreground">
                        <span>
                            {mode === 'ringkas'
                                ? 'L = Laki-laki · P = Perempuan · P/M = Total penderita / meninggal · Konf. = Konfirmasi'
                                : 'LP/LM = Laki-laki Penderita/Meninggal · PP/PM = Perempuan Penderita/Meninggal'}
                            {canDrill
                                ? ' · Klik nama wilayah untuk drill-down'
                                : ''}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 lg:hidden">
                            <MoveHorizontal className="size-3" aria-hidden />
                            Geser tabel
                        </span>
                    </div>
                    {mode === 'ringkas'
                        ? renderRingkas()
                        : renderDetailedMatrix(mode === 'dinas')}
                </>
            )}
        </section>
    );
}
