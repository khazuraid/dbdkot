'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle,
    Building2,
    ChevronRight,
    Columns3,
    LayoutList,
} from 'lucide-react';
import {
    CASE_TYPE_LABEL,
    STATUS_LABEL,
} from '@/lib/domain/report-labels';
import { DISCHARGE_STATUS_LABEL, type DischargeStatus } from '@/lib/domain/form-contracts';
import {
    computeSurveillanceTotals,
    type AgeGroupCounts,
    type DrillKey,
    type SurveillanceReportResult,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

function locationHeaderLabel(level: SurveillanceReportResult['level']): string {
    switch (level) {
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
            return 'TANGGAL MASUK';
    }
}

function heatClass(count: number, maxCount: number): string {
    if (count <= 0 || maxCount <= 0) return '';
    const ratio = count / maxCount;
    if (ratio >= 0.66) {
        return 'bg-[color-mix(in_srgb,var(--accent)_18%,var(--surface))] font-semibold text-foreground';
    }
    if (ratio >= 0.33) {
        return 'bg-[color-mix(in_srgb,var(--accent)_11%,var(--surface))] font-semibold text-foreground';
    }
    return 'bg-[color-mix(in_srgb,var(--accent)_6%,var(--surface))] font-medium text-foreground';
}

function dischargeLabel(raw: string | null): string {
    if (!raw) return 'Tidak diketahui';
    return (
        DISCHARGE_STATUS_LABEL[raw as DischargeStatus] ?? raw
    );
}

export function AgeTable({
    data,
    searchQuery,
    onDrillDown,
}: {
    data: SurveillanceReportResult;
    searchQuery: string;
    onDrillDown: (key: DrillKey) => void;
}) {
    const [mode, setMode] = useState<'ringkas' | 'lengkap'>('ringkas');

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
                (r.dateIso?.includes(q) ?? false),
        );
    }, [data.rows, q]);

    const filteredTotals = useMemo(
        () => computeSurveillanceTotals(filteredRows),
        [filteredRows],
    );

    const maxRowCases = useMemo(
        () => Math.max(0, ...filteredRows.map((r) => r.totalCases.all)),
        [filteredRows],
    );

    // Special simplified per-date table for RUMAH_SAKIT
    if (data.level === 'rs_daily') {
        const fuTotals = filteredRows.reduce(
            (acc, r) => {
                acc.belumPe += r.followUpSummary?.belumPe ?? 0;
                acc.dalamPe += r.followUpSummary?.dalamPe ?? 0;
                acc.fogging += r.followUpSummary?.fogging ?? 0;
                acc.selesai += r.followUpSummary?.selesai ?? 0;
                return acc;
            },
            { belumPe: 0, dalamPe: 0, fogging: 0, selesai: 0 },
        );

        return (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 text-center">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground uppercase">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle} · Dikelompokkan per tanggal masuk RS
                    </p>
                </div>

                <div className="relative max-h-[68vh] overflow-auto">
                    <table className="w-full border-collapse text-center text-xs">
                        <thead className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--raised)] text-[11px] font-semibold text-foreground">
                            <tr>
                                <th scope="col" className="sticky left-0 z-30 w-10 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5">
                                    NO
                                </th>
                                <th scope="col" className="sticky left-10 z-30 min-w-[150px] border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left">
                                    TANGGAL MASUK
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2.5 py-2.5">
                                    JUMLAH
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    L
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    P
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    &lt;1 th
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    1–4 th
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    5–14 th
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    15–44 th
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    &gt;44 th
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5 text-rose-700 dark:text-rose-400">
                                    MENINGGAL
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    BELUM PE
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    PROSES PE
                                </th>
                                <th scope="col" className="border-r border-[var(--border)] px-2 py-2.5">
                                    FOGGING
                                </th>
                                <th scope="col" className="px-2 py-2.5">
                                    SELESAI
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={15}
                                        className="py-10 text-center text-muted-foreground"
                                    >
                                        Belum ada kasus Rumah Sakit pada periode ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((r, idx) => {
                                    const rowBg =
                                        idx % 2 === 0
                                            ? 'bg-[var(--surface)]'
                                            : 'bg-[var(--raised)]';
                                    const sumB = (b: AgeGroupCounts) =>
                                        b.l_p + b.l_m + b.p_p + b.p_m;
                                    const male =
                                        r.totalGender.l_p + r.totalGender.l_m;
                                    const female =
                                        r.totalGender.p_p + r.totalGender.p_m;
                                    return (
                                        <tr key={r.id} className={rowBg}>
                                            <td className={cn('sticky left-0 z-10 border-r border-[var(--border)] px-2 py-2 font-mono text-[11px] tabular-nums', rowBg)}>
                                                {idx + 1}
                                            </td>
                                            <td className={cn('sticky left-10 z-10 border-r border-[var(--border)] px-3 py-2 text-left font-medium text-foreground whitespace-nowrap', rowBg)}>
                                                {r.name}
                                            </td>
                                            <td className={cn('border-r border-[var(--border)] px-2.5 py-2 font-mono tabular-nums', heatClass(r.totalCases.all, maxRowCases))}>
                                                {r.totalCases.all}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {male}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {female}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {sumB(r.under1)}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {sumB(r.age1_4)}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {sumB(r.age5_14)}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {sumB(r.age15_44)}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {sumB(r.over44)}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono font-semibold text-rose-600 tabular-nums dark:text-rose-400">
                                                {r.totalCases.m}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {r.followUpSummary?.belumPe ?? 0}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {r.followUpSummary?.dalamPe ?? 0}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                                {r.followUpSummary?.fogging ?? 0}
                                            </td>
                                            <td className="px-2 py-2 font-mono tabular-nums">
                                                {r.followUpSummary?.selesai ?? 0}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-20 border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                            <tr>
                                <td
                                    colSpan={2}
                                    className="sticky left-0 z-30 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-center"
                                >
                                    JUMLAH
                                </td>
                                <td className="border-r border-[var(--border)] px-2.5 py-2 font-mono tabular-nums">
                                    {filteredTotals.totalCases.all}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.totalGender.l_p +
                                        filteredTotals.totalGender.l_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.totalGender.p_p +
                                        filteredTotals.totalGender.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.under1.l_p +
                                        filteredTotals.under1.l_m +
                                        filteredTotals.under1.p_p +
                                        filteredTotals.under1.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.age1_4.l_p +
                                        filteredTotals.age1_4.l_m +
                                        filteredTotals.age1_4.p_p +
                                        filteredTotals.age1_4.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.age5_14.l_p +
                                        filteredTotals.age5_14.l_m +
                                        filteredTotals.age5_14.p_p +
                                        filteredTotals.age5_14.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.age15_44.l_p +
                                        filteredTotals.age15_44.l_m +
                                        filteredTotals.age15_44.p_p +
                                        filteredTotals.age15_44.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {filteredTotals.over44.l_p +
                                        filteredTotals.over44.l_m +
                                        filteredTotals.over44.p_p +
                                        filteredTotals.over44.p_m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono text-rose-600 tabular-nums dark:text-rose-400">
                                    {filteredTotals.totalCases.m}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {fuTotals.belumPe}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {fuTotals.dalamPe}
                                </td>
                                <td className="border-r border-[var(--border)] px-2 py-2 font-mono tabular-nums">
                                    {fuTotals.fogging}
                                </td>
                                <td className="px-2 py-2 font-mono tabular-nums">
                                    {fuTotals.selesai}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        );
    }

    const isCompact = mode === 'ringkas';
    const ageSpan = isCompact ? 10 : 20;
    const totalCols = 2 + ageSpan + 4 + 2 + 4; // NO + Wilayah + Age + Total L/P(4) + Jumlah Kasus(2) + Intervensi(4)

    return (
        <div className="space-y-4">
            {data.rtRwUnconfigured && data.level === 'rw' && (
                <div className="flex items-center gap-2 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-2.5 text-xs text-[var(--pill-warning-ink)]">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span>
                        <strong>RT/RW belum diatur oleh Puskesmas</strong> untuk
                        kelurahan ini. Baris RW 0-kasus otomatis muncul setelah
                        Puskesmas mengisi jumlah RW &amp; RT di menu Pengaturan.
                    </span>
                </div>
            )}

            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold tracking-tight text-foreground uppercase">
                            {data.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {data.subtitle}
                            {data.level !== 'rt_cases' &&
                                ' · Klik baris wilayah untuk drill-down'}
                        </p>
                    </div>

                    <div
                        role="group"
                        aria-label="Mode tampilan kolom golongan umur"
                        className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-xs"
                    >
                        <button
                            type="button"
                            aria-pressed={isCompact}
                            onClick={() => setMode('ringkas')}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                isCompact
                                    ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                    : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                            )}
                        >
                            <LayoutList className="size-3.5" aria-hidden />
                            Ringkas (L/P)
                        </button>
                        <button
                            type="button"
                            aria-pressed={!isCompact}
                            onClick={() => setMode('lengkap')}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                !isCompact
                                    ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                    : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                            )}
                        >
                            <Columns3 className="size-3.5" aria-hidden />
                            Lengkap (P/M)
                        </button>
                    </div>
                </div>

                <div className="relative max-h-[68vh] overflow-auto">
                    <table className="w-full border-collapse text-center text-[11px]">
                        <thead className="sticky top-0 z-20 bg-[var(--raised)] text-foreground">
                            <tr className="border-b border-[var(--border)] text-[10.5px] font-semibold">
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="sticky left-0 z-30 w-10 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                                >
                                    NO
                                </th>
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="sticky left-10 z-30 min-w-[180px] border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-1.5 text-left"
                                >
                                    {locationHeaderLabel(data.level)}
                                </th>
                                <th
                                    colSpan={ageSpan}
                                    className="border-r-2 border-[var(--border)] bg-[var(--raised)] py-1 text-[var(--accent)]"
                                >
                                    GOLONGAN UMUR
                                </th>
                                <th
                                    colSpan={4}
                                    className="border-r-2 border-[var(--border)] bg-[var(--raised)] py-1"
                                >
                                    TOTAL L / P
                                </th>
                                <th
                                    colSpan={2}
                                    rowSpan={2}
                                    className="border-r-2 border-[var(--border)] bg-[var(--raised)] py-1 text-amber-700 dark:text-amber-300"
                                >
                                    KASUS
                                </th>
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="min-w-[52px] border-r border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                                >
                                    DI PE
                                </th>
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="min-w-[60px] border-r border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                                >
                                    LARVA
                                </th>
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="min-w-[60px] border-r border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                                >
                                    FOGGING
                                </th>
                                <th
                                    scope="col"
                                    rowSpan={3}
                                    className="min-w-[64px] bg-[var(--raised)] px-2 py-1.5"
                                >
                                    ABJ (%)
                                </th>
                            </tr>

                            <tr className="border-b border-[var(--border)] text-[10px] font-semibold">
                                {['< 1 th', '1–4 th', '5–14 th', '15–44 th', '> 44 th'].map(
                                    (lbl, i) => (
                                        <th
                                            key={lbl}
                                            colSpan={isCompact ? 2 : 4}
                                            className={cn(
                                                'bg-[var(--raised)] py-1',
                                                i === 4
                                                    ? 'border-r-2 border-[var(--border)]'
                                                    : 'border-r border-[var(--border)]',
                                            )}
                                        >
                                            {lbl}
                                        </th>
                                    ),
                                )}
                                <th
                                    colSpan={2}
                                    className="border-r border-[var(--border)] bg-[var(--raised)] py-1"
                                >
                                    L
                                </th>
                                <th
                                    colSpan={2}
                                    className="border-r-2 border-[var(--border)] bg-[var(--raised)] py-1"
                                >
                                    P
                                </th>
                            </tr>

                            <tr className="border-b border-[var(--border)] text-[9.5px] font-medium text-muted-foreground">
                                {Array.from({ length: 5 }).map((_, i) =>
                                    isCompact ? (
                                        <CompactSubHeaders
                                            key={i}
                                            thickRight={i === 4}
                                        />
                                    ) : (
                                        <FullSubHeaders
                                            key={i}
                                            thickRight={i === 4}
                                        />
                                    ),
                                )}
                                <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-1">
                                    P
                                </th>
                                <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 text-rose-600 dark:text-rose-400">
                                    M
                                </th>
                                <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-1">
                                    P
                                </th>
                                <th className="border-r-2 border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 text-rose-600 dark:text-rose-400">
                                    M
                                </th>
                                <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-1">
                                    P
                                </th>
                                <th className="border-r-2 border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 text-rose-600 dark:text-rose-400">
                                    M
                                </th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-[var(--border)]">
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={totalCols}
                                        className="py-10 text-center text-xs text-muted-foreground"
                                    >
                                        Tidak ada baris wilayah yang cocok dengan
                                        filter saat ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((r, idx) => {
                                    const rowBg =
                                        idx % 2 === 0
                                            ? 'bg-[var(--surface)]'
                                            : 'bg-[var(--raised)]';
                                    const isZero = r.totalCases.all === 0;
                                    const canDrill = Boolean(r.drillKey);
                                    return (
                                        <tr
                                            key={r.id}
                                            className={cn(
                                                rowBg,
                                                isZero && 'text-muted-foreground',
                                            )}
                                        >
                                            <td
                                                className={cn(
                                                    'sticky left-0 z-10 border-r border-[var(--border)] px-1.5 py-2 font-mono text-[10.5px] tabular-nums',
                                                    rowBg,
                                                )}
                                            >
                                                {idx + 1}
                                            </td>
                                            <td
                                                className={cn(
                                                    'sticky left-10 z-10 border-r-2 border-[var(--border)] px-3 py-2 text-left',
                                                    rowBg,
                                                )}
                                            >
                                                {canDrill ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            onDrillDown(
                                                                r.drillKey!,
                                                            )
                                                        }
                                                        className={cn(
                                                            'group flex w-full items-center justify-between gap-2 text-left font-medium transition-colors active:scale-[0.99]',
                                                            isZero
                                                                ? 'text-muted-foreground'
                                                                : 'text-foreground',
                                                            '[@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--accent)]',
                                                        )}
                                                    >
                                                        <span className="min-w-0 truncate">
                                                            {r.name}
                                                            {r.rtRwUnconfigured && (
                                                                <span className="ml-1.5 rounded bg-[var(--pill-warning-bg)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--pill-warning-ink)]">
                                                                    RT/RW belum diatur
                                                                </span>
                                                            )}
                                                        </span>
                                                        <ChevronRight
                                                            className="size-3.5 shrink-0 text-muted-foreground/70 transition-transform [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[var(--accent)]"
                                                            aria-hidden
                                                        />
                                                    </button>
                                                ) : (
                                                    <span className="font-medium text-foreground">
                                                        {r.name}
                                                    </span>
                                                )}
                                            </td>

                                            <BracketCells
                                                counts={r.under1}
                                                compact={isCompact}
                                            />
                                            <BracketCells
                                                counts={r.age1_4}
                                                compact={isCompact}
                                            />
                                            <BracketCells
                                                counts={r.age5_14}
                                                compact={isCompact}
                                            />
                                            <BracketCells
                                                counts={r.age15_44}
                                                compact={isCompact}
                                            />
                                            <BracketCells
                                                counts={r.over44}
                                                compact={isCompact}
                                                thickRight
                                            />

                                            {/* Total L/P */}
                                            <FullBracketCells
                                                counts={r.totalGender}
                                                thickRight
                                                highlight
                                            />

                                            {/* Jumlah Kasus */}
                                            <td
                                                className={cn(
                                                    'border-r border-[var(--border)] px-1.5 py-1.5 font-mono tabular-nums',
                                                    heatClass(
                                                        r.totalCases.all,
                                                        maxRowCases,
                                                    ),
                                                )}
                                            >
                                                {r.totalCases.p}
                                            </td>
                                            <td className="border-r-2 border-[var(--border)] px-1.5 py-1.5 font-mono font-semibold text-rose-600 tabular-nums dark:text-rose-400">
                                                {r.totalCases.m}
                                            </td>

                                            <td className="border-r border-[var(--border)] px-1.5 py-1.5 font-mono text-[var(--accent)] tabular-nums">
                                                {r.diPe}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-1.5 py-1.5 font-mono tabular-nums">
                                                {r.larvasidasi}
                                            </td>
                                            <td className="border-r border-[var(--border)] px-1.5 py-1.5 font-mono tabular-nums">
                                                {r.difogging}
                                            </td>
                                            <td className="px-1.5 py-1.5 font-mono tabular-nums">
                                                {r.abj !== null ? (
                                                    <span
                                                        className={cn(
                                                            'rounded px-1.5 py-0.5 text-[10px] font-medium',
                                                            r.abj >= 95
                                                                ? 'bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                                : 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                                        )}
                                                    >
                                                        {r.abj}%
                                                    </span>
                                                ) : (
                                                    <span className="text-muted-foreground">
                                                        —
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>

                        <tfoot className="sticky bottom-0 z-20 border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                            <tr>
                                <td
                                    colSpan={2}
                                    className="sticky left-0 z-30 border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-center uppercase"
                                >
                                    JUMLAH ({filteredRows.length})
                                </td>
                                <BracketCells
                                    counts={filteredTotals.under1}
                                    compact={isCompact}
                                />
                                <BracketCells
                                    counts={filteredTotals.age1_4}
                                    compact={isCompact}
                                />
                                <BracketCells
                                    counts={filteredTotals.age5_14}
                                    compact={isCompact}
                                />
                                <BracketCells
                                    counts={filteredTotals.age15_44}
                                    compact={isCompact}
                                />
                                <BracketCells
                                    counts={filteredTotals.over44}
                                    compact={isCompact}
                                    thickRight
                                />
                                <FullBracketCells
                                    counts={filteredTotals.totalGender}
                                    thickRight
                                />
                                <td className="border-r border-[var(--border)] px-1.5 py-2 font-mono tabular-nums">
                                    {filteredTotals.totalCases.p}
                                </td>
                                <td className="border-r-2 border-[var(--border)] px-1.5 py-2 font-mono text-rose-600 tabular-nums dark:text-rose-400">
                                    {filteredTotals.totalCases.m}
                                </td>
                                <td className="border-r border-[var(--border)] px-1.5 py-2 font-mono text-[var(--accent)] tabular-nums">
                                    {filteredTotals.diPe}
                                </td>
                                <td className="border-r border-[var(--border)] px-1.5 py-2 font-mono tabular-nums">
                                    {filteredTotals.larvasidasi}
                                </td>
                                <td className="border-r border-[var(--border)] px-1.5 py-2 font-mono tabular-nums">
                                    {filteredTotals.difogging}
                                </td>
                                <td className="px-1.5 py-2 font-mono tabular-nums">
                                    {filteredTotals.avgAbj !== null
                                        ? `${filteredTotals.avgAbj}%`
                                        : '—'}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            {/* RT Case List Validation Table (non-PII) */}
            {data.level === 'rt_cases' && (
                <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                    <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--raised)] px-4 py-2.5">
                        <h3 className="text-xs font-semibold tracking-wide text-foreground uppercase">
                            Daftar Kasus di RT Terpilih (Validasi Non-PII)
                        </h3>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {data.rtCases.length} kasus
                        </span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                            <thead className="border-b border-[var(--border)] bg-[var(--raised)] text-[11px] font-semibold text-foreground">
                                <tr>
                                    <th className="w-10 px-3 py-2 text-center">NO</th>
                                    <th className="px-3 py-2">NO. LAPORAN</th>
                                    <th className="px-3 py-2">TGL MASUK</th>
                                    <th className="px-3 py-2 text-center">UMUR</th>
                                    <th className="px-3 py-2 text-center">JK</th>
                                    <th className="px-3 py-2">KLASIFIKASI</th>
                                    <th className="px-3 py-2">STATUS</th>
                                    <th className="px-3 py-2">KEPULANGAN</th>
                                    <th className="px-3 py-2">FASKES PENEMU</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                                {data.rtCases.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={9}
                                            className="py-8 text-center text-muted-foreground"
                                        >
                                            Tidak ada kasus tercatat pada RT ini
                                            di periode terpilih (0 kasus).
                                        </td>
                                    </tr>
                                ) : (
                                    data.rtCases.map((c, idx) => (
                                        <tr
                                            key={c.id}
                                            className={
                                                idx % 2 === 0
                                                    ? 'bg-[var(--surface)]'
                                                    : 'bg-[var(--raised)]'
                                            }
                                        >
                                            <td className="px-3 py-2 text-center font-mono text-[11px] tabular-nums">
                                                {idx + 1}
                                            </td>
                                            <td className="px-3 py-2">
                                                <Link
                                                    href={`/laporan/${c.id}`}
                                                    className="font-mono font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                                >
                                                    {c.reportNumber}
                                                </Link>
                                            </td>
                                            <td className="px-3 py-2 font-mono text-muted-foreground tabular-nums">
                                                {c.admissionDateIso}
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono tabular-nums">
                                                {c.age} th
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono">
                                                {c.gender}
                                            </td>
                                            <td className="px-3 py-2">
                                                {CASE_TYPE_LABEL[c.caseType] ??
                                                    c.caseType}
                                            </td>
                                            <td className="px-3 py-2">
                                                {STATUS_LABEL[c.status] ??
                                                    c.status}
                                            </td>
                                            <td className="px-3 py-2 text-muted-foreground">
                                                {dischargeLabel(
                                                    c.dischargeStatus,
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-muted-foreground">
                                                {c.faskesPenemu}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Faskes Penemu summary cards */}
            {data.faskesPenemu.length > 0 && (
                <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                    <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--raised)] px-4 py-2.5">
                        <div className="flex items-center gap-2">
                            <Building2
                                className="size-4 text-[var(--accent)]"
                                aria-hidden
                            />
                            <h3 className="text-xs font-semibold tracking-wider text-foreground uppercase">
                                Distribusi Faskes Penemu
                            </h3>
                        </div>
                        <span className="font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                            {data.faskesPenemu.reduce(
                                (acc, f) => acc + f.count,
                                0,
                            )}{' '}
                            Kasus
                        </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                        {data.faskesPenemu.map((item, idx) => {
                            const denom = data.totals.totalCases.all || 1;
                            const pct = ((item.count / denom) * 100).toFixed(1);
                            return (
                                <div
                                    key={`${item.category}-${item.name}`}
                                    className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-3 py-2 text-xs"
                                >
                                    <div className="min-w-0 pr-2">
                                        <p
                                            className="truncate font-medium text-foreground"
                                            title={item.name}
                                        >
                                            <span className="mr-1.5 font-mono text-muted-foreground">
                                                {idx + 1}.
                                            </span>
                                            {item.name}
                                        </p>
                                        <p className="text-[10.5px] text-muted-foreground">
                                            {item.category === 'RUMAH_SAKIT'
                                                ? 'Rumah Sakit'
                                                : item.category === 'PUSKESMAS'
                                                  ? 'Puskesmas'
                                                  : 'Faskes Luar'}{' '}
                                            · {pct}%
                                        </p>
                                    </div>
                                    <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-semibold text-[var(--accent)] tabular-nums">
                                        {item.count}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

function CompactSubHeaders({ thickRight }: { thickRight?: boolean }) {
    return (
        <>
            <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-1">
                L
            </th>
            <th
                className={cn(
                    'bg-[var(--raised)] px-1.5 py-1',
                    thickRight
                        ? 'border-r-2 border-[var(--border)]'
                        : 'border-r border-[var(--border)]',
                )}
            >
                P
            </th>
        </>
    );
}

function FullSubHeaders({ thickRight }: { thickRight?: boolean }) {
    return (
        <>
            <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1 py-1">
                L(P)
            </th>
            <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1 py-1 text-rose-600 dark:text-rose-400">
                L(M)
            </th>
            <th className="border-r border-[var(--border)] bg-[var(--raised)] px-1 py-1">
                P(P)
            </th>
            <th
                className={cn(
                    'bg-[var(--raised)] px-1 py-1 text-rose-600 dark:text-rose-400',
                    thickRight
                        ? 'border-r-2 border-[var(--border)]'
                        : 'border-r border-[var(--border)]',
                )}
            >
                P(M)
            </th>
        </>
    );
}

function BracketCells({
    counts,
    compact,
    thickRight,
}: {
    counts: AgeGroupCounts;
    compact: boolean;
    thickRight?: boolean;
}) {
    if (compact) {
        const lTot = counts.l_p + counts.l_m;
        const pTot = counts.p_p + counts.p_m;
        return (
            <>
                <td className="border-r border-[var(--border)] px-1.5 py-1.5 font-mono tabular-nums">
                    {lTot}
                </td>
                <td
                    className={cn(
                        'px-1.5 py-1.5 font-mono tabular-nums',
                        thickRight
                            ? 'border-r-2 border-[var(--border)]'
                            : 'border-r border-[var(--border)]',
                    )}
                >
                    {pTot}
                </td>
            </>
        );
    }
    return <FullBracketCells counts={counts} thickRight={thickRight} />;
}

function FullBracketCells({
    counts,
    thickRight,
    highlight,
}: {
    counts: AgeGroupCounts;
    thickRight?: boolean;
    highlight?: boolean;
}) {
    return (
        <>
            <td
                className={cn(
                    'border-r border-[var(--border)] px-1 py-1.5 font-mono tabular-nums',
                    highlight && 'font-semibold',
                )}
            >
                {counts.l_p}
            </td>
            <td
                className={cn(
                    'border-r border-[var(--border)] px-1 py-1.5 font-mono text-rose-600 tabular-nums dark:text-rose-400',
                    highlight && 'font-semibold',
                )}
            >
                {counts.l_m}
            </td>
            <td
                className={cn(
                    'border-r border-[var(--border)] px-1 py-1.5 font-mono tabular-nums',
                    highlight && 'font-semibold',
                )}
            >
                {counts.p_p}
            </td>
            <td
                className={cn(
                    'px-1 py-1.5 font-mono text-rose-600 tabular-nums dark:text-rose-400',
                    highlight && 'font-semibold',
                    thickRight
                        ? 'border-r-2 border-[var(--border)]'
                        : 'border-r border-[var(--border)]',
                )}
            >
                {counts.p_m}
            </td>
        </>
    );
}
