'use client';

import type { PeComplianceResult } from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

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
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                        Total Kasus Masuk
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                        {totals.totalCases}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
                        {totals.investigatedCount} sudah di-PE
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-positive-ink)]">
                        Respon Dini (&le; 24 Jam)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-positive-ink)] tabular-nums">
                        {totals.under24h}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        24–72 jam: {totals.hours24to72}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-warning-ink)]">
                        Melewati SLA (&gt; 72 Jam)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-warning-ink)] tabular-nums">
                        {totals.over72h}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
                        {totals.notInvestigated} belum PE
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                        Kepatuhan SLA (&le; 72 Jam)
                    </p>
                    <p
                        className={cn(
                            'mt-1 font-mono text-2xl font-semibold tabular-nums',
                            avgComplianceRate === null
                                ? 'text-muted-foreground'
                                : avgComplianceRate >= 80
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400',
                        )}
                    >
                        {avgComplianceRate !== null
                            ? `${avgComplianceRate}%`
                            : '—'}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        {avgComplianceRate === null
                            ? 'Belum ada kasus pada periode ini'
                            : 'Target Kemenkes ≥ 80%'}
                    </p>
                </div>
            </div>

            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 text-center">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground uppercase">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle}
                    </p>
                </div>
                <div className="relative max-h-[68vh] overflow-auto">
                    <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--raised)] text-[11px] font-semibold text-foreground">
                            <tr>
                                <th scope="col" className="w-12 px-3 py-2.5 text-center">
                                    NO
                                </th>
                                <th scope="col" className="px-3 py-2.5">
                                    PUSKESMAS
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center">
                                    TOTAL KASUS
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center">
                                    SUDAH PE
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center text-emerald-700 dark:text-emerald-400">
                                    &le; 24 JAM
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center text-sky-700 dark:text-sky-400">
                                    24–72 JAM
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center text-rose-700 dark:text-rose-400">
                                    &gt; 72 JAM
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center text-amber-700 dark:text-amber-400">
                                    BELUM PE
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center">
                                    KEPATUHAN SLA
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={9}
                                        className="py-10 text-center text-muted-foreground"
                                    >
                                        Tidak ada Puskesmas yang cocok dengan filter pencarian.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((row, idx) => (
                                    <tr
                                        key={row.puskesmasId}
                                        className={cn(
                                            idx % 2 === 0
                                                ? 'bg-[var(--surface)]'
                                                : 'bg-[var(--raised)]',
                                            row.totalCases === 0 &&
                                                'text-muted-foreground',
                                        )}
                                    >
                                        <td className="px-3 py-2 text-center font-mono text-[11px] tabular-nums">
                                            {idx + 1}
                                        </td>
                                        <td className="px-3 py-2 font-medium text-foreground">
                                            {row.puskesmasName}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.totalCases}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.investigatedCount}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                                            {row.under24h}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-medium text-sky-700 tabular-nums dark:text-sky-400">
                                            {row.hours24to72}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-medium text-rose-700 tabular-nums dark:text-rose-400">
                                            {row.over72h}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-medium text-amber-700 tabular-nums dark:text-amber-400">
                                            {row.notInvestigated}
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                            {row.complianceRate === null ? (
                                                <span className="font-mono text-xs text-muted-foreground">
                                                    —
                                                </span>
                                            ) : (
                                                <span
                                                    className={cn(
                                                        'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                                                        row.complianceRate >= 80
                                                            ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                            : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                                    )}
                                                >
                                                    {row.complianceRate}%
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-20 border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                            <tr>
                                <td colSpan={2} className="px-3 py-2 text-center">
                                    TOTAL ({filteredRows.length} PUSKESMAS)
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {totals.totalCases}
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {totals.investigatedCount}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-emerald-700 tabular-nums dark:text-emerald-400">
                                    {totals.under24h}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-sky-700 tabular-nums dark:text-sky-400">
                                    {totals.hours24to72}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-rose-700 tabular-nums dark:text-rose-400">
                                    {totals.over72h}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-amber-700 tabular-nums dark:text-amber-400">
                                    {totals.notInvestigated}
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {avgComplianceRate !== null
                                        ? `${avgComplianceRate}%`
                                        : '—'}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </div>
    );
}
