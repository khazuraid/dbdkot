'use client';

import {
    Activity,
    CheckCircle2,
    HeartPulse,
    ShieldAlert,
    Users,
} from 'lucide-react';
import type { SurveillanceReportResult } from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

export function RekapSummaryCards({
    totals,
}: {
    totals: SurveillanceReportResult['totals'];
}) {
    const totalAll = totals.totalCases.all;
    const totalMale = totals.totalGender.l_p + totals.totalGender.l_m;
    const totalFemale = totals.totalGender.p_p + totals.totalGender.p_m;
    const deaths = totals.totalCases.m;
    const cfr =
        totalAll > 0 ? ((deaths / totalAll) * 100).toFixed(1) : '0.0';
    const pePct =
        totalAll > 0 ? Math.round((totals.diPe / totalAll) * 100) : 0;
    const abj = totals.avgAbj;

    return (
        <div className="print:hidden grid grid-cols-2 gap-3 lg:grid-cols-4">
            {/* Total Kasus */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Total Kasus
                    </p>
                    <Users className="size-4 text-[var(--accent)]" aria-hidden />
                </div>
                <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {totalAll}
                </p>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                    <span>L: {totalMale}</span>
                    <span className="text-[var(--border)]">·</span>
                    <span>P: {totalFemale}</span>
                </div>
                <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                    <div
                        className="bg-[var(--viz-1)]"
                        style={{
                            width:
                                totalAll > 0
                                    ? `${(totalMale / totalAll) * 100}%`
                                    : '0%',
                        }}
                    />
                    <div
                        className="bg-[var(--viz-2)]"
                        style={{
                            width:
                                totalAll > 0
                                    ? `${(totalFemale / totalAll) * 100}%`
                                    : '0%',
                        }}
                    />
                </div>
            </div>

            {/* Meninggal / CFR */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Meninggal (CFR)
                    </p>
                    <HeartPulse
                        className={cn(
                            'size-4',
                            deaths > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-muted-foreground',
                        )}
                        aria-hidden
                    />
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                    <span
                        className={cn(
                            'font-mono text-2xl font-semibold tracking-tight tabular-nums',
                            deaths > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-foreground',
                        )}
                    >
                        {deaths}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        ({cfr}%)
                    </span>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                    Penderita hidup: {totals.totalCases.p}
                </p>
            </div>

            {/* Cakupan PE */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Sudah di-PE
                    </p>
                    <Activity className="size-4 text-[var(--accent)]" aria-hidden />
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                        {totals.diPe}
                    </span>
                    <span className="font-mono text-xs font-medium text-[var(--accent)] tabular-nums">
                        {pePct}%
                    </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                    <div
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${Math.min(100, pePct)}%` }}
                    />
                </div>
                <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                    Larvasidasi: {totals.larvasidasi} · Fogging: {totals.difogging}
                </p>
            </div>

            {/* Rata-rata ABJ */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Rata-rata ABJ
                    </p>
                    {abj === null ? (
                        <Activity
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                    ) : abj >= 95 ? (
                        <CheckCircle2
                            className="size-4 text-emerald-600 dark:text-emerald-400"
                            aria-hidden
                        />
                    ) : (
                        <ShieldAlert
                            className="size-4 text-rose-600 dark:text-rose-400"
                            aria-hidden
                        />
                    )}
                </div>
                <p
                    className={cn(
                        'mt-1.5 font-mono text-2xl font-semibold tracking-tight tabular-nums',
                        abj === null
                            ? 'text-muted-foreground'
                            : abj >= 95
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400',
                    )}
                >
                    {abj !== null ? `${abj}%` : '—'}
                </p>
                <p className="mt-2 text-[11px] text-muted-foreground">
                    {abj === null
                        ? 'Belum ada data jentik PE'
                        : abj >= 95
                          ? 'Memenuhi target Kemenkes (≥ 95%)'
                          : 'Di bawah target Kemenkes (< 95%)'}
                </p>
            </div>
        </div>
    );
}
