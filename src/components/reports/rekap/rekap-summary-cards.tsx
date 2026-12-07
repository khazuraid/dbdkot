'use client';

import {
    Activity,
    CheckCircle2,
    HeartPulse,
    ShieldAlert,
    Users,
} from 'lucide-react';
import {
    DIAGNOSIS_FILTER_OPTIONS,
    type DiagnosisKey,
    type SurveillanceReportResult,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

export function RekapSummaryCards({
    totals,
    activeDiagnosis,
    onDiagnosisChange,
}: {
    totals: SurveillanceReportResult['totals'];
    activeDiagnosis?: DiagnosisKey;
    onDiagnosisChange?: (dx: DiagnosisKey | '') => void;
}) {
    const totalAll = totals.totalCases.all;
    const totalMale = totals.totalGender.l_p + totals.totalGender.l_m;
    const totalFemale = totals.totalGender.p_p + totals.totalGender.p_m;
    const deaths = totals.totalCases.m;
    const cfr = totalAll > 0 ? ((deaths / totalAll) * 100).toFixed(1) : '0.0';
    const pePct =
        totalAll > 0 ? Math.round((totals.diPe / totalAll) * 100) : 0;
    const abj = totals.avgAbj;

    const dxCounts = totals.diagnosisCounts;
    const dxCards: Array<{
        key: DiagnosisKey | '';
        label: string;
        count: number;
        toneClass: string;
    }> = [
        {
            key: 'SUSPECTED_DENGUE',
            label: DIAGNOSIS_FILTER_OPTIONS[0].label,
            count: dxCounts.suspectedDengue,
            toneClass: 'text-sky-700 dark:text-sky-300',
        },
        {
            key: 'DENGUE',
            label: DIAGNOSIS_FILTER_OPTIONS[1].label,
            count: dxCounts.dengue,
            toneClass: 'text-teal-700 dark:text-teal-300',
        },
        {
            key: 'DHF',
            label: DIAGNOSIS_FILTER_OPTIONS[2].label,
            count: dxCounts.dhf,
            toneClass: 'text-amber-700 dark:text-amber-300',
        },
        {
            key: 'DSS',
            label: DIAGNOSIS_FILTER_OPTIONS[3].label,
            count: dxCounts.dss,
            toneClass: 'text-rose-700 dark:text-rose-300',
        },
        {
            key: '',
            label: 'TOTAL',
            count: dxCounts.total,
            toneClass: 'text-foreground',
        },
    ];

    return (
        <div className="print:hidden overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                {/* Total Kasus */}
                <div className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Total Kasus
                        </span>
                        <Users
                            className="size-3.5 text-[var(--accent)]"
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-xl font-semibold tracking-tight text-foreground tabular-nums">
                            {totalAll}
                        </span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                            L {totalMale} · P {totalFemale}
                        </span>
                    </div>
                    <div className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-[var(--raised)]">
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
                <div className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Meninggal (CFR)
                        </span>
                        <HeartPulse
                            className={cn(
                                'size-3.5',
                                deaths > 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-muted-foreground/70',
                            )}
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span
                            className={cn(
                                'font-mono text-xl font-semibold tracking-tight tabular-nums',
                                deaths > 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-foreground',
                            )}
                        >
                            {deaths}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {cfr}%
                        </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                        Hidup / perawatan: {totals.totalCases.p}
                    </p>
                </div>

                {/* Cakupan PE */}
                <div className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Sudah di-PE
                        </span>
                        <Activity
                            className="size-3.5 text-[var(--accent)]"
                            aria-hidden
                        />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-xl font-semibold tracking-tight text-foreground tabular-nums">
                            {totals.diPe}
                        </span>
                        <span className="font-mono text-[11px] font-medium text-[var(--accent)] tabular-nums">
                            {pePct}%
                        </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                        Larva: {totals.larvasidasi} · Fogging:{' '}
                        {totals.difogging}
                    </p>
                </div>

                {/* Rata-rata ABJ */}
                <div className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Rata-rata ABJ
                        </span>
                        {abj === null ? (
                            <Activity
                                className="size-3.5 text-muted-foreground/70"
                                aria-hidden
                            />
                        ) : abj >= 95 ? (
                            <CheckCircle2
                                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden
                            />
                        ) : (
                            <ShieldAlert
                                className="size-3.5 text-rose-600 dark:text-rose-400"
                                aria-hidden
                            />
                        )}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                        <span
                            className={cn(
                                'font-mono text-xl font-semibold tracking-tight tabular-nums',
                                abj === null
                                    ? 'text-muted-foreground'
                                    : abj >= 95
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400',
                            )}
                        >
                            {abj !== null ? `${abj}%` : '—'}
                        </span>
                        {abj !== null && (
                            <span
                                className={cn(
                                    'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                                    abj >= 95
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
                                )}
                            >
                                {abj >= 95 ? 'Target ≥95%' : '< 95%'}
                            </span>
                        )}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {abj === null
                            ? 'Belum ada data jentik PE'
                            : abj >= 95
                              ? 'Memenuhi target Kemenkes'
                              : 'Perlu PSN & tindak lanjut'}
                    </p>
                </div>
            </div>

            {/* Per-Diagnosis Breakdown Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--raised)]/60 px-4 py-2">
                <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Rekap Per Diagnosa
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                    {dxCards.map((item) => {
                        const isSelected =
                            item.key === ''
                                ? !activeDiagnosis
                                : activeDiagnosis === item.key;
                        return (
                            <button
                                key={item.label}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => {
                                    if (!onDiagnosisChange) return;
                                    if (item.key === '') {
                                        onDiagnosisChange('');
                                    } else {
                                        onDiagnosisChange(
                                            activeDiagnosis === item.key
                                                ? ''
                                                : item.key,
                                        );
                                    }
                                }}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors active:scale-[0.98]',
                                    isSelected
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:border-[var(--accent)]/50 hover:text-foreground',
                                )}
                            >
                                <span className="font-medium">
                                    {item.label}
                                </span>
                                <span
                                    className={cn(
                                        'font-mono font-semibold tabular-nums',
                                        isSelected
                                            ? 'text-[var(--accent)]'
                                            : item.toneClass,
                                    )}
                                >
                                    {item.count}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
