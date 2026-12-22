'use client';

import { createColumnHelper, useTable } from '@tanstack/react-table';
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Building2,
    ChevronRight,
    Columns3,
    LayoutList,
    MoveHorizontal,
    Table2,
} from 'lucide-react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import {
    TanStackDataTable,
    tanStackSortableTableFeatures,
} from '@/components/shell/tanstack-table-client';
import {
    DISCHARGE_STATUS_LABEL,
    type DischargeStatus,
} from '@/lib/domain/form-contracts';
import { CASE_TYPE_LABEL, STATUS_LABEL } from '@/lib/domain/report-labels';
import {
    type AgeGroupBy,
    type AgeGroupCounts,
    computeSurveillanceTotals,
    type DrillKey,
    type SurveillanceReportResult,
    type SurveillanceRow,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

function locationHeaderLabel(level: SurveillanceReportResult['level']): string {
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
    return DISCHARGE_STATUS_LABEL[raw as DischargeStatus] ?? raw;
}

const ageTableHelper = createColumnHelper<
    typeof tanStackSortableTableFeatures,
    SurveillanceRow
>();

function SortGlyph({ sorted }: { sorted: false | 'asc' | 'desc' }) {
    if (sorted === 'asc')
        return <ArrowUp className="size-3 shrink-0" aria-hidden />;
    if (sorted === 'desc')
        return <ArrowDown className="size-3 shrink-0" aria-hidden />;
    return <ArrowUpDown className="size-2.5 shrink-0 opacity-35" aria-hidden />;
}

export type AgeViewMode = 'ringkas' | 'lengkap' | 'dinas';

export function AgeTable({
    data,
    searchQuery,
    onDrillDown,
    mode: controlledMode,
    onModeChange,
    groupBy = 'wilayah',
    onGroupByChange,
    canGroupByPuskesmas = false,
}: {
    data: SurveillanceReportResult;
    searchQuery: string;
    onDrillDown: (key: DrillKey) => void;
    mode?: AgeViewMode;
    onModeChange?: (m: AgeViewMode) => void;
    groupBy?: AgeGroupBy;
    onGroupByChange?: (gb: AgeGroupBy) => void;
    canGroupByPuskesmas?: boolean;
}) {
    const [internalMode, setInternalMode] = useState<AgeViewMode>('ringkas');
    const mode = controlledMode ?? internalMode;
    const setMode = (next: AgeViewMode) => {
        if (onModeChange) onModeChange(next);
        else setInternalMode(next);
    };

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
                (r.rsPenemu?.toLowerCase().includes(q) ?? false) ||
                (r.dateIso?.includes(q) ?? false),
        );
    }, [data.rows, q]);

    const tanStackColumns = useMemo(
        () =>
            ageTableHelper.columns([
                ageTableHelper.accessor((r) => r.dateIso ?? r.name, {
                    id: 'name',
                }),
                ageTableHelper.accessor((r) => r.totalCases.all, {
                    id: 'totalCases',
                }),
                ageTableHelper.accessor((r) => r.diPe, { id: 'peCount' }),
                ageTableHelper.accessor((r) => r.larvasidasi, {
                    id: 'larvaPositive',
                }),
                ageTableHelper.accessor((r) => r.abj ?? -1, {
                    id: 'avgAbj',
                }),
            ]),
        [],
    );

    const tanStackTable = useTable({
        features: tanStackSortableTableFeatures,
        columns: tanStackColumns,
        data: filteredRows,
        getRowId: (row) => row.id,
    });

    const sortedRows = tanStackTable.getRowModel().rows.map((r) => r.original);
    const nameCol = tanStackTable.getColumn('name');
    const totalCol = tanStackTable.getColumn('totalCases');
    const peCol = tanStackTable.getColumn('peCount');
    const larvaCol = tanStackTable.getColumn('larvaPositive');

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
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold tracking-tight text-foreground">
                            {data.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {data.subtitle} · Dikelompokkan per tanggal masuk RS
                        </p>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                        Total: {filteredTotals.totalCases.all} Kasus
                    </span>
                </div>

                <div className="relative isolate max-h-[68vh] w-full overflow-auto">
                    <table className="w-max min-w-full border-separate border-spacing-0 text-center text-xs">
                        <thead className="sticky top-0 z-30 text-[11px] font-semibold text-foreground">
                            <tr>
                                <th
                                    scope="col"
                                    className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    NO
                                </th>
                                <th
                                    scope="col"
                                    className={cn(
                                        'sticky left-[44px] z-40 w-[168px] max-w-[168px] min-w-[168px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    <button
                                        type="button"
                                        onClick={nameCol?.getToggleSortingHandler()}
                                        className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                    >
                                        TANGGAL MASUK
                                        <SortGlyph
                                            sorted={
                                                nameCol?.getIsSorted() ?? false
                                            }
                                        />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[74px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 whitespace-nowrap"
                                >
                                    <button
                                        type="button"
                                        onClick={totalCol?.getToggleSortingHandler()}
                                        className="mx-auto inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                    >
                                        TOTAL
                                        <SortGlyph
                                            sorted={
                                                totalCol?.getIsSorted() ?? false
                                            }
                                        />
                                    </button>
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[54px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap text-sky-700 dark:text-sky-300"
                                >
                                    DD
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[54px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap text-amber-700 dark:text-amber-300"
                                >
                                    DBD
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[54px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap text-rose-700 dark:text-rose-300"
                                >
                                    DSS
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    L
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    P
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[56px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    &lt;1 th
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[60px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    1–4 th
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[64px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    5–14 th
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[72px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    15–44 th
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[60px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    &gt;44 th
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[86px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap text-rose-700 dark:text-rose-400"
                                >
                                    MENINGGAL
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[82px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    BELUM PE
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[84px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    PROSES PE
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[78px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    FOGGING
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[74px] border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 whitespace-nowrap"
                                >
                                    SELESAI
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedRows.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={18}
                                        className="border-b border-[var(--border)] py-10 text-center text-muted-foreground"
                                    >
                                        Belum ada kasus Rumah Sakit pada periode
                                        ini.
                                    </td>
                                </tr>
                            ) : (
                                sortedRows.map((r, idx) => {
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
                                            <td
                                                className={cn(
                                                    'sticky left-0 z-20 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] px-2 py-2 font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums',
                                                    rowBg,
                                                )}
                                            >
                                                {idx + 1}
                                            </td>
                                            <td
                                                className={cn(
                                                    'sticky left-[44px] z-20 w-[168px] max-w-[168px] min-w-[168px] border-r border-b border-[var(--border)] px-3 py-2 text-left font-medium whitespace-nowrap text-foreground',
                                                    STICKY_RIGHT_SHADOW,
                                                    rowBg,
                                                )}
                                            >
                                                {r.name}
                                            </td>
                                            <td
                                                className={cn(
                                                    'border-r border-b border-[var(--border)] px-2.5 py-2 font-mono whitespace-nowrap tabular-nums',
                                                    heatClass(
                                                        r.totalCases.all,
                                                        maxRowCases,
                                                    ),
                                                )}
                                            >
                                                {r.totalCases.all}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.diagnosisCounts.dd}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.diagnosisCounts.dbd}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.diagnosisCounts.dss}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {male}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {female}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {sumB(r.under1)}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {sumB(r.age1_4)}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {sumB(r.age5_14)}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {sumB(r.age15_44)}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {sumB(r.over44)}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono font-semibold whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                                                {r.totalCases.m}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.followUpSummary?.belumPe ??
                                                    0}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.followUpSummary?.dalamPe ??
                                                    0}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.followUpSummary?.fogging ??
                                                    0}
                                            </td>
                                            <td className="border-b border-[var(--border)] px-2 py-2 font-mono whitespace-nowrap tabular-nums">
                                                {r.followUpSummary?.selesai ??
                                                    0}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
                            <tr>
                                <td className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                                    Σ
                                </td>
                                <td
                                    className={cn(
                                        'sticky left-[44px] z-40 w-[168px] max-w-[168px] min-w-[168px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    JUMLAH ({filteredRows.length})
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2.5 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.totalCases.all}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-300">
                                    {filteredTotals.diagnosisCounts.dd}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">
                                    {filteredTotals.diagnosisCounts.dbd}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap text-rose-700 tabular-nums dark:text-rose-300">
                                    {filteredTotals.diagnosisCounts.dss}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.totalGender.l_p +
                                        filteredTotals.totalGender.l_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.totalGender.p_p +
                                        filteredTotals.totalGender.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.under1.l_p +
                                        filteredTotals.under1.l_m +
                                        filteredTotals.under1.p_p +
                                        filteredTotals.under1.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.age1_4.l_p +
                                        filteredTotals.age1_4.l_m +
                                        filteredTotals.age1_4.p_p +
                                        filteredTotals.age1_4.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.age5_14.l_p +
                                        filteredTotals.age5_14.l_m +
                                        filteredTotals.age5_14.p_p +
                                        filteredTotals.age5_14.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.age15_44.l_p +
                                        filteredTotals.age15_44.l_m +
                                        filteredTotals.age15_44.p_p +
                                        filteredTotals.age15_44.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {filteredTotals.over44.l_p +
                                        filteredTotals.over44.l_m +
                                        filteredTotals.over44.p_p +
                                        filteredTotals.over44.p_m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                                    {filteredTotals.totalCases.m}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {fuTotals.belumPe}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {fuTotals.dalamPe}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {fuTotals.fogging}
                                </td>
                                <td className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                    {fuTotals.selesai}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        );
    }

    const isDinas = mode === 'dinas';
    const isCompact = mode === 'ringkas';
    const ageSpan = isCompact ? 10 : 20;
    const totalCols = 2 + ageSpan + 4 + 2 + 4 + 4; // NO + Wilayah + Age + Total L/P(4) + Jumlah Kasus(2) + Diagnosa(4) + Intervensi(4)

    return (
        <div className="min-w-0 space-y-4">
            {!isDinas && data.rtRwUnconfigured && data.level === 'rw' && (
                <div className="flex items-center gap-2 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-2.5 text-xs text-[var(--pill-warning-ink)]">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span>
                        <strong>Master RW/RT belum diatur</strong> untuk
                        kelurahan ini. Baris RW tetap muncul otomatis sesuai
                        pengisian RT/RW pada laporan; atur jumlah RW/RT di
                        Pengaturan bila ingin menampilkan juga baris RW dengan 0
                        kasus.
                    </span>
                </div>
            )}

            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div
                    className={cn(
                        'flex flex-wrap items-center gap-2.5 border-b border-[var(--border)] bg-[var(--raised)]',
                        isDinas
                            ? 'justify-end px-3 py-2 print:hidden'
                            : 'justify-between px-4 py-3',
                    )}
                >
                    {!isDinas && (
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold tracking-tight text-foreground">
                                {data.title}
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {data.subtitle}
                                {data.level !== 'rt_cases' &&
                                    ' · Klik baris wilayah untuk drill-down'}
                            </p>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                        {!isDinas &&
                            canGroupByPuskesmas &&
                            data.level !== 'rt_cases' &&
                            onGroupByChange && (
                                <div
                                    role="group"
                                    aria-label="Pengelompokan baris golongan umur"
                                    className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-xs"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={groupBy === 'wilayah'}
                                        onClick={() =>
                                            onGroupByChange('wilayah')
                                        }
                                        className={cn(
                                            'cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                            groupBy === 'wilayah'
                                                ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                                : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                        )}
                                    >
                                        Per Wilayah
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={groupBy === 'puskesmas'}
                                        onClick={() =>
                                            onGroupByChange('puskesmas')
                                        }
                                        className={cn(
                                            'cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                            groupBy === 'puskesmas'
                                                ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                                : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                        )}
                                    >
                                        Per Puskesmas
                                    </button>
                                </div>
                            )}

                        {!isDinas && (
                            <span className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
                                <MoveHorizontal
                                    className="size-3"
                                    aria-hidden
                                />
                                Geser kanan untuk detail PE &amp; ABJ
                            </span>
                        )}

                        <div
                            role="group"
                            aria-label="Mode tampilan kolom golongan umur"
                            className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-xs"
                        >
                            <button
                                type="button"
                                aria-pressed={mode === 'ringkas'}
                                onClick={() => setMode('ringkas')}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                    mode === 'ringkas'
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                )}
                            >
                                <LayoutList className="size-3.5" aria-hidden />
                                Ringkas (L/P)
                            </button>
                            <button
                                type="button"
                                aria-pressed={mode === 'lengkap'}
                                onClick={() => setMode('lengkap')}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                    mode === 'lengkap'
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                )}
                            >
                                <Columns3 className="size-3.5" aria-hidden />
                                Lengkap (P/M)
                            </button>
                            <button
                                type="button"
                                aria-pressed={mode === 'dinas'}
                                onClick={() => setMode('dinas')}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium transition-colors active:scale-[0.97]',
                                    mode === 'dinas'
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                )}
                            >
                                <Table2 className="size-3.5" aria-hidden />
                                Format Dinas
                            </button>
                        </div>
                    </div>
                </div>

                {mode === 'dinas' ? (
                    <div>
                        <div className="hidden px-3 pt-3 pb-2 text-center print:block">
                            <h3 className="text-xs font-bold tracking-wide text-foreground uppercase underline underline-offset-4">
                                LAPORAN PENDERITA DBD MENURUT GOLONGAN UMUR{' '}
                                {data.locationName}
                            </h3>
                            <p className="mt-1 text-[11px] font-semibold text-muted-foreground uppercase">
                                {data.periodLabel}
                            </p>
                        </div>

                        <div className="relative isolate max-h-[76vh] w-full overflow-auto">
                            <table className="w-max min-w-full border-separate border-spacing-0 text-center text-[11px] text-slate-900 dark:text-slate-100">
                                <thead className="sticky top-0 z-30 font-semibold">
                                    <tr className="bg-[#D9D9D9] text-[10.5px] dark:bg-slate-800">
                                        <th
                                            scope="col"
                                            rowSpan={4}
                                            className="sticky left-0 z-40 w-[40px] max-w-[40px] min-w-[40px] border-r border-b border-slate-400/80 bg-[#D9D9D9] px-1.5 py-2 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800"
                                        >
                                            No
                                        </th>
                                        <th
                                            scope="col"
                                            rowSpan={4}
                                            className={cn(
                                                'sticky left-[40px] z-40 w-[195px] max-w-[195px] min-w-[195px] border-r border-b border-slate-400/80 bg-[#D9D9D9] px-3 py-2 text-left whitespace-nowrap dark:border-slate-700 dark:bg-slate-800',
                                                STICKY_RIGHT_SHADOW,
                                            )}
                                        >
                                            <button
                                                type="button"
                                                onClick={nameCol?.getToggleSortingHandler()}
                                                className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                            >
                                                {data.level === 'kelurahan'
                                                    ? 'Kelurahan'
                                                    : data.level === 'puskesmas'
                                                      ? 'Puskesmas'
                                                      : locationHeaderLabel(
                                                            data.level,
                                                        )}
                                                <SortGlyph
                                                    sorted={
                                                        nameCol?.getIsSorted() ??
                                                        false
                                                    }
                                                />
                                            </button>
                                        </th>
                                        <th
                                            colSpan={24}
                                            className="border-r border-b border-slate-400/80 px-2 py-1 whitespace-nowrap dark:border-slate-700"
                                        >
                                            Golongan Umur
                                        </th>
                                        <th
                                            colSpan={5}
                                            className="border-r border-b border-slate-400/80 px-2 py-1 whitespace-nowrap dark:border-slate-700"
                                        >
                                            Jumlah kasus
                                        </th>
                                        <th
                                            scope="col"
                                            rowSpan={4}
                                            className="min-w-[54px] border-b border-slate-400/80 bg-[#D9D9D9] px-2 py-2 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800"
                                        >
                                            ABJ
                                        </th>
                                    </tr>

                                    <tr className="bg-[#D9D9D9] text-[10px] dark:bg-slate-800">
                                        {[
                                            '< 1 th',
                                            '1 - 4 th',
                                            '5 - 14 th',
                                            '15 - 44 th',
                                            '> 44 th',
                                            'Total',
                                        ].map((lbl) => (
                                            <th
                                                key={lbl}
                                                colSpan={4}
                                                className="border-r border-b border-slate-400/80 px-1.5 py-1 whitespace-nowrap dark:border-slate-700"
                                            >
                                                {lbl}
                                            </th>
                                        ))}
                                        {[
                                            'P',
                                            'M',
                                            'di PE',
                                            'Larvasidasi',
                                            'Difogging',
                                        ].map((lbl) => (
                                            <th
                                                key={lbl}
                                                rowSpan={3}
                                                className="min-w-[44px] border-r border-b border-slate-400/80 px-1.5 py-1 whitespace-nowrap dark:border-slate-700"
                                            >
                                                {lbl}
                                            </th>
                                        ))}
                                    </tr>

                                    <tr className="bg-[#D9D9D9] text-[9.5px] dark:bg-slate-800">
                                        {Array.from({ length: 6 }).map(
                                            (_, idx) => (
                                                <React.Fragment key={idx}>
                                                    <th
                                                        colSpan={2}
                                                        className="border-r border-b border-slate-400/80 px-1 py-0.5 whitespace-nowrap dark:border-slate-700"
                                                    >
                                                        Laki
                                                    </th>
                                                    <th
                                                        colSpan={2}
                                                        className="border-r border-b border-slate-400/80 px-1 py-0.5 whitespace-nowrap dark:border-slate-700"
                                                    >
                                                        Perempuan
                                                    </th>
                                                </React.Fragment>
                                            ),
                                        )}
                                    </tr>

                                    <tr className="bg-[#D9D9D9] text-[9.5px] dark:bg-slate-800">
                                        {Array.from({ length: 12 }).map(
                                            (_, idx) => (
                                                <React.Fragment key={idx}>
                                                    <th className="min-w-[26px] border-r border-b border-slate-400/80 px-1 py-0.5 whitespace-nowrap dark:border-slate-700">
                                                        P
                                                    </th>
                                                    <th className="min-w-[26px] border-r border-b border-slate-400/80 px-1 py-0.5 whitespace-nowrap dark:border-slate-700">
                                                        M
                                                    </th>
                                                </React.Fragment>
                                            ),
                                        )}
                                    </tr>
                                </thead>

                                <tbody>
                                    {sortedRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={32}
                                                className="border-b border-slate-400/80 py-10 text-center text-xs text-muted-foreground dark:border-slate-700"
                                            >
                                                Tidak ada baris yang cocok
                                                dengan filter saat ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        sortedRows.map((r, idx) => {
                                            const ageGroups = [
                                                r.under1,
                                                r.age1_4,
                                                r.age5_14,
                                                r.age15_44,
                                                r.over44,
                                            ];
                                            return (
                                                <tr key={r.id}>
                                                    <td className="sticky left-0 z-20 w-[40px] max-w-[40px] min-w-[40px] border-r border-b border-slate-400/80 bg-[var(--surface)] px-1.5 py-1.5 font-mono text-[10.5px] whitespace-nowrap tabular-nums dark:border-slate-700">
                                                        {idx + 1}.
                                                    </td>
                                                    <td
                                                        className={cn(
                                                            'sticky left-[40px] z-20 w-[195px] max-w-[195px] min-w-[195px] border-r border-b border-slate-400/80 bg-[var(--surface)] px-3 py-1.5 text-left dark:border-slate-700',
                                                            STICKY_RIGHT_SHADOW,
                                                        )}
                                                    >
                                                        <span
                                                            className="block truncate font-medium uppercase"
                                                            title={r.name}
                                                        >
                                                            {r.name}
                                                        </span>
                                                    </td>

                                                    {ageGroups.map(
                                                        (ag, bIdx) => (
                                                            <React.Fragment
                                                                key={bIdx}
                                                            >
                                                                <td className="border-r border-b border-slate-400/80 bg-[#FFF2CC] px-1 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-amber-950/35">
                                                                    {ag.l_p > 0
                                                                        ? ag.l_p
                                                                        : ''}
                                                                </td>
                                                                <td className="border-r border-b border-slate-400/80 bg-[#FCE4D6] px-1 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-950/35">
                                                                    {ag.l_m > 0
                                                                        ? ag.l_m
                                                                        : ''}
                                                                </td>
                                                                <td className="border-r border-b border-slate-400/80 bg-[#FFF2CC] px-1 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-amber-950/35">
                                                                    {ag.p_p > 0
                                                                        ? ag.p_p
                                                                        : ''}
                                                                </td>
                                                                <td className="border-r border-b border-slate-400/80 bg-[#FCE4D6] px-1 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-950/35">
                                                                    {ag.p_m > 0
                                                                        ? ag.p_m
                                                                        : ''}
                                                                </td>
                                                            </React.Fragment>
                                                        ),
                                                    )}

                                                    {/* Total L/P & Jumlah Kasus P/M (coral red) */}
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalGender.l_p}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalGender.l_m}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalGender.p_p}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalGender.p_m}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalCases.p}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#E06666]/85 px-1 py-1.5 font-mono font-semibold tabular-nums dark:border-slate-700 dark:bg-rose-800/75">
                                                        {r.totalCases.m}
                                                    </td>

                                                    {/* di PE, Larvasidasi, Difogging, ABJ (light blue) */}
                                                    <td className="border-r border-b border-slate-400/80 bg-[#CFE2F3] px-1.5 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-sky-950/45">
                                                        {r.diPe > 0
                                                            ? r.diPe
                                                            : ''}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#CFE2F3] px-1.5 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-sky-950/45">
                                                        {r.larvasidasi > 0
                                                            ? r.larvasidasi
                                                            : ''}
                                                    </td>
                                                    <td className="border-r border-b border-slate-400/80 bg-[#CFE2F3] px-1.5 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-sky-950/45">
                                                        {r.difogging > 0
                                                            ? r.difogging
                                                            : ''}
                                                    </td>
                                                    <td className="border-b border-slate-400/80 bg-[#CFE2F3] px-1.5 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-sky-950/45">
                                                        {r.abj !== null
                                                            ? r.abj
                                                                  .toFixed(1)
                                                                  .replace(
                                                                      '.',
                                                                      ',',
                                                                  )
                                                            : ''}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>

                                <tfoot className="sticky bottom-0 z-30 font-bold">
                                    <tr>
                                        <td
                                            colSpan={2}
                                            className={cn(
                                                'sticky left-0 z-40 border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-3 py-2 text-center whitespace-nowrap dark:border-slate-700 dark:bg-rose-800/80',
                                                STICKY_RIGHT_SHADOW,
                                            )}
                                        >
                                            Jumlah
                                        </td>
                                        {[
                                            filteredTotals.under1,
                                            filteredTotals.age1_4,
                                            filteredTotals.age5_14,
                                            filteredTotals.age15_44,
                                            filteredTotals.over44,
                                            filteredTotals.totalGender,
                                        ].map((ag, idx) => (
                                            <React.Fragment key={idx}>
                                                <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                                    {ag.l_p}
                                                </td>
                                                <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                                    {ag.l_m}
                                                </td>
                                                <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                                    {ag.p_p}
                                                </td>
                                                <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                                    {ag.p_m}
                                                </td>
                                            </React.Fragment>
                                        ))}
                                        <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {filteredTotals.totalCases.p}
                                        </td>
                                        <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {filteredTotals.totalCases.m}
                                        </td>
                                        <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {filteredTotals.diPe}
                                        </td>
                                        <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {filteredTotals.larvasidasi}
                                        </td>
                                        <td className="border-t-2 border-r border-slate-400/80 bg-[#E06666]/90 px-1.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {filteredTotals.difogging}
                                        </td>
                                        <td className="border-t-2 border-slate-400/80 bg-[#E06666]/90 px-1.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-rose-800/80">
                                            {(filteredTotals.avgAbj ?? 0)
                                                .toFixed(1)
                                                .replace('.', ',')}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div className="relative isolate max-h-[68vh] w-full overflow-auto">
                        <table className="w-max min-w-full border-separate border-spacing-0 text-center text-[11px]">
                            <thead className="sticky top-0 z-30 text-foreground">
                                <tr className="text-[10.5px] font-semibold">
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 whitespace-nowrap"
                                    >
                                        NO
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className={cn(
                                            'sticky left-[44px] z-40 w-[200px] max-w-[200px] min-w-[200px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left whitespace-nowrap',
                                            STICKY_RIGHT_SHADOW,
                                        )}
                                    >
                                        <button
                                            type="button"
                                            onClick={nameCol?.getToggleSortingHandler()}
                                            className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                        >
                                            {locationHeaderLabel(data.level)}
                                            <SortGlyph
                                                sorted={
                                                    nameCol?.getIsSorted() ??
                                                    false
                                                }
                                            />
                                        </button>
                                    </th>
                                    <th
                                        colSpan={ageSpan}
                                        className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 whitespace-nowrap text-[var(--accent)]"
                                    >
                                        GOLONGAN UMUR
                                    </th>
                                    <th
                                        colSpan={4}
                                        className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 whitespace-nowrap"
                                    >
                                        TOTAL L / P
                                    </th>
                                    <th
                                        colSpan={2}
                                        rowSpan={2}
                                        className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 whitespace-nowrap text-amber-700 dark:text-amber-300"
                                    >
                                        <button
                                            type="button"
                                            onClick={totalCol?.getToggleSortingHandler()}
                                            className="mx-auto inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                        >
                                            KASUS
                                            <SortGlyph
                                                sorted={
                                                    totalCol?.getIsSorted() ??
                                                    false
                                                }
                                            />
                                        </button>
                                    </th>
                                    <th
                                        colSpan={4}
                                        rowSpan={2}
                                        className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 whitespace-nowrap text-[var(--accent)]"
                                    >
                                        DIAGNOSA
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className="min-w-[56px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 whitespace-nowrap"
                                    >
                                        <button
                                            type="button"
                                            onClick={peCol?.getToggleSortingHandler()}
                                            className="mx-auto inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                        >
                                            DI PE
                                            <SortGlyph
                                                sorted={
                                                    peCol?.getIsSorted() ??
                                                    false
                                                }
                                            />
                                        </button>
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className="min-w-[62px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 whitespace-nowrap"
                                    >
                                        <button
                                            type="button"
                                            onClick={larvaCol?.getToggleSortingHandler()}
                                            className="mx-auto inline-flex cursor-pointer items-center gap-1 hover:text-[var(--accent)]"
                                        >
                                            LARVA
                                            <SortGlyph
                                                sorted={
                                                    larvaCol?.getIsSorted() ??
                                                    false
                                                }
                                            />
                                        </button>
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className="min-w-[68px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 whitespace-nowrap"
                                    >
                                        FOGGING
                                    </th>
                                    <th
                                        scope="col"
                                        rowSpan={3}
                                        className="min-w-[70px] border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2 whitespace-nowrap"
                                    >
                                        ABJ (%)
                                    </th>
                                </tr>

                                <tr className="text-[10px] font-semibold">
                                    {[
                                        '< 1 th',
                                        '1–4 th',
                                        '5–14 th',
                                        '15–44 th',
                                        '> 44 th',
                                    ].map((lbl, i) => (
                                        <th
                                            key={lbl}
                                            colSpan={isCompact ? 2 : 4}
                                            className={cn(
                                                'border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap',
                                                i === 4
                                                    ? 'border-r-2 border-[var(--border)]'
                                                    : 'border-r border-[var(--border)]',
                                            )}
                                        >
                                            {lbl}
                                        </th>
                                    ))}
                                    <th
                                        colSpan={2}
                                        className="border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap"
                                    >
                                        L
                                    </th>
                                    <th
                                        colSpan={2}
                                        className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap"
                                    >
                                        P
                                    </th>
                                </tr>

                                <tr className="text-[9.5px] font-medium text-muted-foreground">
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
                                    <th className="min-w-[34px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap">
                                        P
                                    </th>
                                    <th className="min-w-[34px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-rose-600 dark:text-rose-400">
                                        M
                                    </th>
                                    <th className="min-w-[34px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap">
                                        P
                                    </th>
                                    <th className="min-w-[34px] border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-rose-600 dark:text-rose-400">
                                        M
                                    </th>
                                    <th className="min-w-[36px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap">
                                        P
                                    </th>
                                    <th className="min-w-[36px] border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-rose-600 dark:text-rose-400">
                                        M
                                    </th>
                                    <th className="min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-sky-700 dark:text-sky-300">
                                        DD
                                    </th>
                                    <th className="min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-amber-700 dark:text-amber-300">
                                        DBD
                                    </th>
                                    <th className="min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap text-rose-700 dark:text-rose-300">
                                        DSS
                                    </th>
                                    <th className="min-w-[48px] border-r-2 border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 font-semibold whitespace-nowrap">
                                        TOTAL
                                    </th>
                                </tr>
                            </thead>

                            <tbody>
                                {sortedRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={totalCols}
                                            className="border-b border-[var(--border)] py-10 text-center text-xs text-muted-foreground"
                                        >
                                            Tidak ada baris wilayah yang cocok
                                            dengan filter saat ini.
                                        </td>
                                    </tr>
                                ) : (
                                    sortedRows.map((r, idx) => {
                                        const rowBg =
                                            idx % 2 === 0
                                                ? 'bg-[var(--surface)]'
                                                : 'bg-[var(--raised)]';
                                        const isZero = r.totalCases.all === 0;
                                        const drillKey = r.drillKey;
                                        const canDrill = Boolean(drillKey);
                                        return (
                                            <tr
                                                key={r.id}
                                                className={cn(
                                                    rowBg,
                                                    isZero &&
                                                        'text-muted-foreground',
                                                )}
                                            >
                                                <td
                                                    className={cn(
                                                        'sticky left-0 z-20 w-[44px] max-w-[44px] min-w-[44px] border-r border-b border-[var(--border)] px-2 py-2 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground tabular-nums',
                                                        rowBg,
                                                    )}
                                                >
                                                    {idx + 1}
                                                </td>
                                                <td
                                                    className={cn(
                                                        'sticky left-[44px] z-20 w-[200px] max-w-[200px] min-w-[200px] border-r border-b border-[var(--border)] px-3 py-2 text-left',
                                                        STICKY_RIGHT_SHADOW,
                                                        rowBg,
                                                    )}
                                                >
                                                    {canDrill && drillKey ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                onDrillDown(
                                                                    drillKey,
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
                                                                        RT/RW
                                                                        belum
                                                                        diatur
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <ChevronRight
                                                                className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[var(--accent)]"
                                                                aria-hidden
                                                            />
                                                        </button>
                                                    ) : (
                                                        <span className="block truncate font-medium text-foreground">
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
                                                        'border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums',
                                                        heatClass(
                                                            r.totalCases.all,
                                                            maxRowCases,
                                                        ),
                                                    )}
                                                >
                                                    {r.totalCases.p}
                                                </td>
                                                <td className="border-r-2 border-b border-[var(--border)] px-1.5 py-2 font-mono font-semibold whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                                                    {r.totalCases.m}
                                                </td>

                                                {/* Diagnosa (DD, DBD, DSS, TOTAL) */}
                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
                                                    {r.diagnosisCounts.dd}
                                                </td>
                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
                                                    {r.diagnosisCounts.dbd}
                                                </td>
                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
                                                    {r.diagnosisCounts.dss}
                                                </td>
                                                <td className="border-r-2 border-b border-[var(--border)] bg-[var(--raised)]/40 px-1.5 py-2 font-mono font-semibold whitespace-nowrap tabular-nums">
                                                    {r.diagnosisCounts.total}
                                                </td>

                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap text-[var(--accent)] tabular-nums">
                                                    {r.diPe}
                                                </td>
                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
                                                    {r.larvasidasi}
                                                </td>
                                                <td className="border-r border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
                                                    {r.difogging}
                                                </td>
                                                <td className="border-b border-[var(--border)] px-1.5 py-2 font-mono whitespace-nowrap tabular-nums">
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

                            <tfoot className="sticky bottom-0 z-30 font-semibold text-foreground">
                                <tr>
                                    <td className="sticky left-0 z-40 w-[44px] max-w-[44px] min-w-[44px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground">
                                        Σ
                                    </td>
                                    <td
                                        className={cn(
                                            'sticky left-[44px] z-40 w-[200px] max-w-[200px] min-w-[200px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left whitespace-nowrap uppercase',
                                            STICKY_RIGHT_SHADOW,
                                        )}
                                    >
                                        JUMLAH ({filteredRows.length})
                                    </td>
                                    <BracketCells
                                        counts={filteredTotals.under1}
                                        compact={isCompact}
                                        isFoot
                                    />
                                    <BracketCells
                                        counts={filteredTotals.age1_4}
                                        compact={isCompact}
                                        isFoot
                                    />
                                    <BracketCells
                                        counts={filteredTotals.age5_14}
                                        compact={isCompact}
                                        isFoot
                                    />
                                    <BracketCells
                                        counts={filteredTotals.age15_44}
                                        compact={isCompact}
                                        isFoot
                                    />
                                    <BracketCells
                                        counts={filteredTotals.over44}
                                        compact={isCompact}
                                        thickRight
                                        isFoot
                                    />
                                    <FullBracketCells
                                        counts={filteredTotals.totalGender}
                                        thickRight
                                        isFoot
                                    />
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                        {filteredTotals.totalCases.p}
                                    </td>
                                    <td className="border-t-2 border-r-2 border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                                        {filteredTotals.totalCases.m}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-300">
                                        {filteredTotals.diagnosisCounts.dd}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">
                                        {filteredTotals.diagnosisCounts.dbd}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap text-rose-700 tabular-nums dark:text-rose-300">
                                        {filteredTotals.diagnosisCounts.dss}
                                    </td>
                                    <td className="border-t-2 border-r-2 border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono font-bold whitespace-nowrap tabular-nums">
                                        {filteredTotals.diagnosisCounts.total}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap text-[var(--accent)] tabular-nums">
                                        {filteredTotals.diPe}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                        {filteredTotals.larvasidasi}
                                    </td>
                                    <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                        {filteredTotals.difogging}
                                    </td>
                                    <td className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-1.5 py-2.5 font-mono whitespace-nowrap tabular-nums">
                                        {filteredTotals.avgAbj !== null
                                            ? `${filteredTotals.avgAbj}%`
                                            : '—'}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
            </div>

            {/* RT Case List Validation Table (non-PII) */}
            {!isDinas && data.level === 'rt_cases' && (
                <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                    <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--raised)] px-4 py-2.5">
                        <h3 className="text-xs font-semibold tracking-wide text-foreground uppercase">
                            Daftar Kasus di RT Terpilih (Validasi Non-PII)
                        </h3>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {data.rtCases.length} kasus
                        </span>
                    </div>
                    <TanStackDataTable
                        rows={data.rtCases}
                        getRowId={(c) => c.id}
                        borderless
                        compact
                        minWidth={860}
                        empty="Tidak ada kasus tercatat pada RT ini di periode terpilih (0 kasus)."
                        columns={[
                            {
                                key: 'no',
                                header: 'NO',
                                align: 'center',
                                className: 'font-mono text-[11px] tabular-nums',
                                sortable: false,
                                cell: (_c, idx) => idx + 1,
                            },
                            {
                                key: 'reportNumber',
                                header: 'NO. LAPORAN',
                                sortBy: (c) => c.reportNumber,
                                cell: (c) => (
                                    <Link
                                        href={`/laporan/${c.id}`}
                                        className="font-mono font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                    >
                                        {c.reportNumber}
                                    </Link>
                                ),
                            },
                            {
                                key: 'admissionDateIso',
                                header: 'TGL MASUK',
                                className:
                                    'font-mono text-muted-foreground tabular-nums',
                                sortBy: (c) => c.admissionDateIso,
                                cell: (c) => c.admissionDateIso,
                            },
                            {
                                key: 'age',
                                header: 'UMUR',
                                align: 'center',
                                className: 'font-mono tabular-nums',
                                sortBy: (c) => c.age,
                                cell: (c) => `${c.age} th`,
                            },
                            {
                                key: 'gender',
                                header: 'JK',
                                align: 'center',
                                className: 'font-mono',
                                sortBy: (c) => c.gender,
                                cell: (c) => c.gender,
                            },
                            {
                                key: 'caseType',
                                header: 'KLASIFIKASI',
                                sortBy: (c) =>
                                    CASE_TYPE_LABEL[c.caseType] ?? c.caseType,
                                cell: (c) =>
                                    CASE_TYPE_LABEL[c.caseType] ?? c.caseType,
                            },
                            {
                                key: 'status',
                                header: 'STATUS',
                                sortBy: (c) =>
                                    STATUS_LABEL[c.status] ?? c.status,
                                cell: (c) => STATUS_LABEL[c.status] ?? c.status,
                            },
                            {
                                key: 'dischargeStatus',
                                header: 'KEPULANGAN',
                                className: 'text-muted-foreground',
                                sortBy: (c) =>
                                    dischargeLabel(c.dischargeStatus),
                                cell: (c) => dischargeLabel(c.dischargeStatus),
                            },
                            {
                                key: 'faskesPenemu',
                                header: 'FASKES PENEMU',
                                className: 'text-muted-foreground',
                                sortBy: (c) => c.faskesPenemu,
                                cell: (c) => c.faskesPenemu,
                            },
                        ]}
                    />
                </div>
            )}

            {/* Faskes Penemu summary cards */}
            {!isDinas && data.faskesPenemu.length > 0 && (
                <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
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
            <th className="min-w-[34px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap">
                L
            </th>
            <th
                className={cn(
                    'min-w-[34px] border-b border-[var(--border)] bg-[var(--raised)] px-1.5 py-1 whitespace-nowrap',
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
            <th className="min-w-[38px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1 py-1 whitespace-nowrap">
                L(P)
            </th>
            <th className="min-w-[38px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1 py-1 whitespace-nowrap text-rose-600 dark:text-rose-400">
                L(M)
            </th>
            <th className="min-w-[38px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-1 py-1 whitespace-nowrap">
                P(P)
            </th>
            <th
                className={cn(
                    'min-w-[38px] border-b border-[var(--border)] bg-[var(--raised)] px-1 py-1 whitespace-nowrap text-rose-600 dark:text-rose-400',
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
    isFoot,
}: {
    counts: AgeGroupCounts;
    compact: boolean;
    thickRight?: boolean;
    isFoot?: boolean;
}) {
    const rowBorder = isFoot
        ? 'border-t-2 border-[var(--border)] bg-[var(--raised)] py-2.5'
        : 'border-b border-[var(--border)] py-2';
    if (compact) {
        const lTot = counts.l_p + counts.l_m;
        const pTot = counts.p_p + counts.p_m;
        return (
            <>
                <td
                    className={cn(
                        'min-w-[34px] border-r border-[var(--border)] px-1.5 font-mono whitespace-nowrap tabular-nums',
                        rowBorder,
                        !isFoot && lTot === 0 && 'text-muted-foreground/50',
                    )}
                >
                    {lTot}
                </td>
                <td
                    className={cn(
                        'min-w-[34px] px-1.5 font-mono whitespace-nowrap tabular-nums',
                        rowBorder,
                        !isFoot && pTot === 0 && 'text-muted-foreground/50',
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
    return (
        <FullBracketCells
            counts={counts}
            thickRight={thickRight}
            isFoot={isFoot}
        />
    );
}

function FullBracketCells({
    counts,
    thickRight,
    highlight,
    isFoot,
}: {
    counts: AgeGroupCounts;
    thickRight?: boolean;
    highlight?: boolean;
    isFoot?: boolean;
}) {
    const rowBorder = isFoot
        ? 'border-t-2 border-[var(--border)] bg-[var(--raised)] py-2.5'
        : 'border-b border-[var(--border)] py-2';
    return (
        <>
            <td
                className={cn(
                    'min-w-[34px] border-r border-[var(--border)] px-1.5 font-mono whitespace-nowrap tabular-nums',
                    rowBorder,
                    highlight && 'font-semibold',
                    !isFoot &&
                        !highlight &&
                        counts.l_p === 0 &&
                        'text-muted-foreground/50',
                )}
            >
                {counts.l_p}
            </td>
            <td
                className={cn(
                    'min-w-[34px] border-r border-[var(--border)] px-1.5 font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400',
                    rowBorder,
                    highlight && 'font-semibold',
                    !isFoot && counts.l_m === 0 && 'opacity-50',
                )}
            >
                {counts.l_m}
            </td>
            <td
                className={cn(
                    'min-w-[34px] border-r border-[var(--border)] px-1.5 font-mono whitespace-nowrap tabular-nums',
                    rowBorder,
                    highlight && 'font-semibold',
                    !isFoot &&
                        !highlight &&
                        counts.p_p === 0 &&
                        'text-muted-foreground/50',
                )}
            >
                {counts.p_p}
            </td>
            <td
                className={cn(
                    'min-w-[34px] px-1.5 font-mono whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400',
                    rowBorder,
                    highlight && 'font-semibold',
                    !isFoot && counts.p_m === 0 && 'opacity-50',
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
