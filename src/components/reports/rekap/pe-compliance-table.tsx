'use client';

import type { PeComplianceResult } from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

export function PeComplianceTable({
    data,
    searchQuery,
}: {
    data: PeComplianceResult;
    searchQuery: string;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = data.rows.filter((r) => {
        if (!q) return true;
        return r.puskesmasName.toLowerCase().includes(q);
    });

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
            <div className="isolate relative max-h-[68vh] w-full overflow-auto">
                    <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs">
                        <thead className="sticky top-0 z-30 text-[11px] font-semibold text-foreground">
                            <tr>
                                <th
                                    scope="col"
                                    className="sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center whitespace-nowrap"
                                >
                                    NO
                                </th>
                                <th
                                    scope="col"
                                    className={cn(
                                        'sticky left-[44px] z-40 w-[210px] min-w-[210px] max-w-[210px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    PUSKESMAS
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[100px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap"
                                >
                                    TOTAL KASUS
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[92px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap"
                                >
                                    SUDAH PE
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-emerald-700 whitespace-nowrap dark:text-emerald-400"
                                >
                                    &le; 24 JAM
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-sky-700 whitespace-nowrap dark:text-sky-400"
                                >
                                    24–72 JAM
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-rose-700 whitespace-nowrap dark:text-rose-400"
                                >
                                    &gt; 72 JAM
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[92px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-amber-700 whitespace-nowrap dark:text-amber-400"
                                >
                                    BELUM PE
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[120px] border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center whitespace-nowrap"
                                >
                                    KEPATUHAN SLA
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={9}
                                        className="border-b border-[var(--border)] py-10 text-center text-muted-foreground"
                                    >
                                        Tidak ada Puskesmas yang cocok dengan
                                        filter pencarian.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((row, idx) => {
                                    const rowBg =
                                        idx % 2 === 0
                                            ? 'bg-[var(--surface)]'
                                            : 'bg-[var(--raised)]';
                                    return (
                                        <tr
                                            key={row.puskesmasId}
                                            className={cn(
                                                rowBg,
                                                row.totalCases === 0 &&
                                                    'text-muted-foreground',
                                            )}
                                        >
                                            <td
                                                className={cn(
                                                    'sticky left-0 z-20 w-[44px] min-w-[44px] max-w-[44px] border-r border-b border-[var(--border)] px-2 py-2 text-center font-mono text-[11px] text-muted-foreground tabular-nums whitespace-nowrap',
                                                    rowBg,
                                                )}
                                            >
                                                {idx + 1}
                                            </td>
                                            <td
                                                className={cn(
                                                    'sticky left-[44px] z-20 w-[210px] min-w-[210px] max-w-[210px] border-r border-b border-[var(--border)] px-3 py-2 font-medium text-foreground',
                                                    STICKY_RIGHT_SHADOW,
                                                    rowBg,
                                                )}
                                            >
                                                <span className="block truncate">
                                                    {row.puskesmasName}
                                                </span>
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.totalCases}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.investigatedCount}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap dark:text-emerald-400">
                                                {row.under24h}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-sky-700 tabular-nums whitespace-nowrap dark:text-sky-400">
                                                {row.hours24to72}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-rose-700 tabular-nums whitespace-nowrap dark:text-rose-400">
                                                {row.over72h}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-medium text-amber-700 tabular-nums whitespace-nowrap dark:text-amber-400">
                                                {row.notInvestigated}
                                            </td>
                                            <td className="border-b border-[var(--border)] px-3 py-2 text-center whitespace-nowrap">
                                                {row.complianceRate === null ? (
                                                    <span className="font-mono text-xs text-muted-foreground">
                                                        —
                                                    </span>
                                                ) : (
                                                    <span
                                                        className={cn(
                                                            'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap',
                                                            row.complianceRate >=
                                                                80
                                                                ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                                : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                                        )}
                                                    >
                                                        {row.complianceRate}%
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
                            <tr>
                                <td className="sticky left-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                                    Σ
                                </td>
                                <td
                                    className={cn(
                                        'sticky left-[44px] z-40 w-[210px] min-w-[210px] max-w-[210px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    TOTAL ({filteredRows.length} PUSKESMAS)
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {totals.totalCases}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {totals.investigatedCount}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono text-emerald-700 tabular-nums whitespace-nowrap dark:text-emerald-400">
                                    {totals.under24h}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono text-sky-700 tabular-nums whitespace-nowrap dark:text-sky-400">
                                    {totals.hours24to72}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono text-rose-700 tabular-nums whitespace-nowrap dark:text-rose-400">
                                    {totals.over72h}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono text-amber-700 tabular-nums whitespace-nowrap dark:text-amber-400">
                                    {totals.notInvestigated}
                                </td>
                                <td className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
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
