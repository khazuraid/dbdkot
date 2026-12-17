'use client';

import { ChevronRight } from 'lucide-react';
import {
    extractGhprOfficialMetricsCells,
    sumGhprMetricsBlocks,
    type GhprMetricsBlock,
    type GhprSurveillanceRow,
} from '@/lib/domain/ghpr-rekap-types';
import type { DrillKey } from '@/lib/domain/surveillance-types';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

const AGE_HEADERS = [
    '< 5',
    '5 - 9',
    '10 - 14',
    '15 - 19',
    '20 - 45',
    '46 - 64',
    '64 >',
] as const;

function DataRow({
    row,
    rowNumber,
    onDrillDown,
}: {
    row: GhprSurveillanceRow;
    rowNumber: number;
    onDrillDown?: (key: DrillKey) => void;
}) {
    const cells = extractGhprOfficialMetricsCells(row);
    const clickable = Boolean(row.drillKey && onDrillDown);

    return (
        <tr
            onClick={() => row.drillKey && onDrillDown?.(row.drillKey)}
            className={cn(
                'group transition-colors hover:bg-[var(--raised)]/70',
                clickable && 'cursor-pointer',
            )}
        >
            <td className="sticky left-0 z-10 border-r border-b border-[var(--rule)] bg-[var(--surface)] px-2 py-2 text-center font-mono text-muted-foreground tabular-nums group-hover:bg-[var(--raised)]">
                {rowNumber}
            </td>
            <td
                className={cn(
                    'sticky left-[44px] z-10 border-r border-b border-[var(--rule)] bg-[var(--surface)] px-3 py-2 font-medium text-foreground group-hover:bg-[var(--raised)]',
                    STICKY_RIGHT_SHADOW,
                )}
            >
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <span className="truncate">{row.name}</span>
                            {row.isOutsideWilayah && (
                                <span className="shrink-0 rounded-full border border-amber-300/80 bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    Luar
                                </span>
                            )}
                        </div>
                        {row.originRegion && (
                            <p className="mt-0.5 truncate text-[10.5px] font-normal text-muted-foreground">
                                {row.originRegion}
                            </p>
                        )}
                    </div>
                    {clickable && (
                        <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    )}
                </div>
            </td>
            {cells.map((val, idx) => {
                const colNum = idx + 3;
                const isTotalCol = colNum === 17;
                const isHighRiskCol = colNum === 20;
                const isLyssaCol = colNum === 29;
                return (
                    <td
                        key={colNum}
                        className={cn(
                            'border-b border-[var(--rule)] px-2 py-2 text-right font-mono tabular-nums',
                            colNum < 35 && 'border-r',
                            isTotalCol && 'font-semibold text-foreground',
                            isHighRiskCol &&
                                val > 0 &&
                                'font-semibold text-rose-600 dark:text-rose-400',
                            isLyssaCol && 'bg-sky-50/70 dark:bg-sky-950/30',
                            isLyssaCol &&
                                val > 0 &&
                                'font-bold text-rose-600 dark:text-rose-400',
                        )}
                    >
                        {formatNumber(val)}
                    </td>
                );
            })}
        </tr>
    );
}

function SectionBannerRow({
    variant,
    title,
    caseCount,
    rowCount,
}: {
    variant: 'in' | 'out';
    title: string;
    caseCount: number;
    rowCount: number;
}) {
    const isOut = variant === 'out';
    return (
        <tr>
            <td
                colSpan={2}
                className={cn(
                    'sticky left-0 z-10 border-r border-b border-[var(--border)] px-3 py-1.5 text-left text-[11px] font-semibold tracking-[0.02em]',
                    STICKY_RIGHT_SHADOW,
                    isOut
                        ? 'bg-amber-50/90 text-amber-900 dark:bg-amber-950/45 dark:text-amber-200'
                        : 'bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200',
                )}
            >
                <span className="inline-flex items-center gap-2">
                    <span
                        className={cn(
                            'inline-block size-2 rounded-full',
                            isOut ? 'bg-amber-500' : 'bg-emerald-600',
                        )}
                        aria-hidden
                    />
                    <span>{title}</span>
                    <span className="rounded-full bg-black/8 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums dark:bg-white/12">
                        {rowCount} baris · {formatNumber(caseCount)} kasus
                    </span>
                </span>
            </td>
            <td
                colSpan={33}
                className={cn(
                    'border-b border-[var(--border)] px-2 py-1.5',
                    isOut
                        ? 'bg-amber-50/40 dark:bg-amber-950/20'
                        : 'bg-emerald-50/40 dark:bg-emerald-950/20',
                )}
            />
        </tr>
    );
}

function SubtotalRow({
    label,
    totals,
    variant,
}: {
    label: string;
    totals: GhprMetricsBlock;
    variant: 'in' | 'out';
}) {
    const cells = extractGhprOfficialMetricsCells(totals);
    const isOut = variant === 'out';
    return (
        <tr className="font-semibold text-foreground">
            <td
                className={cn(
                    'sticky left-0 z-10 border-r border-b border-[var(--border)] px-2 py-2',
                    isOut
                        ? 'bg-amber-50/80 dark:bg-amber-950/35'
                        : 'bg-emerald-50/80 dark:bg-emerald-950/35',
                )}
            />
            <td
                className={cn(
                    'sticky left-[44px] z-10 border-r border-b border-[var(--border)] px-3 py-2 text-left text-[11.5px]',
                    STICKY_RIGHT_SHADOW,
                    isOut
                        ? 'bg-amber-50/80 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
                        : 'bg-emerald-50/80 text-emerald-950 dark:bg-emerald-950/35 dark:text-emerald-100',
                )}
            >
                {label}
            </td>
            {cells.map((val, idx) => {
                const colNum = idx + 3;
                const isLyssaCol = colNum === 29;
                return (
                    <td
                        key={colNum}
                        className={cn(
                            'border-b border-[var(--border)] px-2 py-2 text-right font-mono tabular-nums',
                            colNum < 35 && 'border-r',
                            isLyssaCol
                                ? 'bg-sky-100/70 dark:bg-sky-950/40'
                                : isOut
                                  ? 'bg-amber-50/45 dark:bg-amber-950/20'
                                  : 'bg-emerald-50/45 dark:bg-emerald-950/20',
                        )}
                    >
                        {formatNumber(val)}
                    </td>
                );
            })}
        </tr>
    );
}

export function GhprOfficialTable({
    column2Header,
    rows,
    totals,
    inRegionTotals,
    outsideRegionTotals,
    regionFilter = 'all',
    onDrillDown,
}: {
    column2Header: string;
    rows: GhprSurveillanceRow[];
    totals: GhprMetricsBlock;
    inRegionTotals?: GhprMetricsBlock;
    outsideRegionTotals?: GhprMetricsBlock;
    regionFilter?: 'all' | 'in' | 'out';
    onDrillDown?: (key: DrillKey) => void;
}) {
    const inRows = rows.filter((r) => !r.isOutsideWilayah);
    const outRows = rows.filter((r) => Boolean(r.isOutsideWilayah));

    const computedInTotals = inRegionTotals ?? sumGhprMetricsBlocks(inRows);
    const computedOutTotals = outsideRegionTotals ?? sumGhprMetricsBlocks(outRows);

    const hasOutside = outRows.length > 0;
    const showInSection =
        regionFilter !== 'out' &&
        (inRows.length > 0 || regionFilter === 'in');
    const showOutSection =
        regionFilter !== 'in' &&
        (outRows.length > 0 || regionFilter === 'out');
    const splitSections = hasOutside || regionFilter !== 'all';

    const visibleRowsCount =
        (showInSection ? inRows.length : 0) +
        (showOutSection ? outRows.length : 0);

    const footerTotals =
        regionFilter === 'in'
            ? computedInTotals
            : regionFilter === 'out'
              ? computedOutTotals
              : totals;
    const totalCells = extractGhprOfficialMetricsCells(footerTotals);

    return (
        <div className="overflow-x-auto">
            <table className="w-max min-w-full border-separate border-spacing-0 text-[11.5px]">
                <thead>
                    {/* Row 1: Top-level merged headers */}
                    <tr className="bg-[var(--raised)] text-center text-[10.5px] font-semibold tracking-[0.01em] text-foreground">
                        <th
                            rowSpan={3}
                            className="sticky left-0 z-30 w-[44px] min-w-[44px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-2"
                        >
                            NO
                        </th>
                        <th
                            rowSpan={3}
                            className={cn(
                                'sticky left-[44px] z-30 w-[240px] min-w-[230px] max-w-[260px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left',
                                STICKY_RIGHT_SHADOW,
                            )}
                        >
                            {column2Header.toUpperCase()}
                        </th>
                        <th
                            colSpan={14}
                            className="border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                        >
                            JENIS KELAMIN/UMUR
                        </th>
                        <th
                            rowSpan={3}
                            className="min-w-[80px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 leading-tight"
                        >
                            JUMLAH
                            <br />
                            KASUS GHPR
                        </th>
                        <th
                            colSpan={4}
                            className="border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                        >
                            KATEGORI GIGITAN
                        </th>
                        <th
                            colSpan={6}
                            className="border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                        >
                            PENGOBATAN
                        </th>
                        <th
                            rowSpan={3}
                            className="min-w-[48px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                        >
                            SAR
                        </th>
                        <th
                            rowSpan={3}
                            className="min-w-[78px] border-r border-b border-[var(--border)] bg-sky-100/80 px-2 py-1.5 leading-tight text-sky-950 dark:bg-sky-950/50 dark:text-sky-100"
                        >
                            LYSSA/
                            <br />
                            RABIES
                            <br />
                            POSITIF
                        </th>
                        <th
                            colSpan={4}
                            className="border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5"
                        >
                            JENIS HEWAN PENGGIGIT
                        </th>
                        <th
                            rowSpan={3}
                            className="min-w-[88px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 leading-tight"
                        >
                            SPESIMEN
                            <br />
                            HEWAN YANG
                            <br />
                            DIPERIKSA
                        </th>
                        <th
                            rowSpan={3}
                            className="min-w-[78px] border-b border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 leading-tight"
                        >
                            SPESIMEN
                            <br />
                            HEWAN
                            <br />
                            POSITIF
                        </th>
                    </tr>

                    {/* Row 2: Sub-groups */}
                    <tr className="bg-[var(--raised)] text-center text-[10px] font-semibold text-foreground">
                        <th
                            colSpan={7}
                            className="border-r border-b border-[var(--border)] px-2 py-1"
                        >
                            LAKI-LAKI
                        </th>
                        <th
                            colSpan={7}
                            className="border-r border-b border-[var(--border)] px-2 py-1"
                        >
                            PEREMPUAN
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[66px] border-r border-b border-[var(--border)] px-1.5 py-1 leading-tight"
                        >
                            KATEGORI 1
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[66px] border-r border-b border-[var(--border)] px-1.5 py-1 leading-tight"
                        >
                            KATEGORI 2
                        </th>
                        <th
                            colSpan={2}
                            className="border-r border-b border-[var(--border)] px-2 py-1"
                        >
                            KATEGORI 3
                        </th>
                        <th
                            colSpan={2}
                            className="border-r border-b border-[var(--border)] px-2 py-1"
                        >
                            CUCI LUKA
                        </th>
                        <th
                            colSpan={2}
                            className="border-r border-b border-[var(--border)] px-2 py-1"
                        >
                            VAR 1
                        </th>
                        <th className="min-w-[62px] border-r border-b border-[var(--border)] px-1.5 py-1">
                            VAR 2
                        </th>
                        <th className="min-w-[62px] border-r border-b border-[var(--border)] px-1.5 py-1">
                            VAR 3
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[54px] border-r border-b border-[var(--border)] px-1.5 py-1"
                        >
                            ANJING
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[54px] border-r border-b border-[var(--border)] px-1.5 py-1"
                        >
                            KUCING
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[58px] border-r border-b border-[var(--border)] px-1.5 py-1"
                        >
                            MONYET
                        </th>
                        <th
                            rowSpan={2}
                            className="min-w-[58px] border-r border-b border-[var(--border)] px-1.5 py-1 leading-tight"
                        >
                            LAIN -<br />
                            LAIN
                        </th>
                    </tr>

                    {/* Row 3: Leaf headers */}
                    <tr className="bg-[var(--raised)] text-center text-[10px] font-semibold text-muted-foreground">
                        {AGE_HEADERS.map((lbl) => (
                            <th
                                key={`l-${lbl}`}
                                className="min-w-[44px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap"
                            >
                                {lbl}
                            </th>
                        ))}
                        {AGE_HEADERS.map((lbl) => (
                            <th
                                key={`p-${lbl}`}
                                className="min-w-[44px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap"
                            >
                                {lbl}
                            </th>
                        ))}
                        <th className="min-w-[70px] border-r border-b border-[var(--border)] px-1.5 py-1 leading-tight">
                            RISIKO TINGGI
                        </th>
                        <th className="min-w-[54px] border-r border-b border-[var(--border)] px-1.5 py-1">
                            TIDAK
                        </th>
                        <th className="min-w-[60px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            sd 12 jam
                        </th>
                        <th className="min-w-[56px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            &gt;12 jam
                        </th>
                        <th className="min-w-[60px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            (1 dosis)
                        </th>
                        <th className="min-w-[60px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            (1 dosis)
                        </th>
                        <th className="min-w-[60px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            (1 dosis)
                        </th>
                        <th className="min-w-[60px] border-r border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">
                            (1 dosis)
                        </th>
                    </tr>

                    {/* Row 4: Column numbers 1..35 */}
                    <tr className="bg-[var(--ground)] text-center font-mono text-[10px] font-medium text-muted-foreground tabular-nums">
                        <th className="sticky left-0 z-30 border-r border-b border-[var(--border)] bg-[var(--ground)] px-2 py-1">
                            1
                        </th>
                        <th
                            className={cn(
                                'sticky left-[44px] z-30 border-r border-b border-[var(--border)] bg-[var(--ground)] px-3 py-1',
                                STICKY_RIGHT_SHADOW,
                            )}
                        >
                            2
                        </th>
                        {Array.from({ length: 33 }, (_, i) => {
                            const colNum = i + 3;
                            const isLyssaCol = colNum === 29;
                            return (
                                <th
                                    key={colNum}
                                    className={cn(
                                        'border-b border-[var(--border)] px-1.5 py-1',
                                        colNum < 35 && 'border-r',
                                        isLyssaCol &&
                                            'bg-sky-100/70 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
                                    )}
                                >
                                    {colNum}
                                </th>
                            );
                        })}
                    </tr>
                </thead>

                <tbody>
                    {visibleRowsCount === 0 ? (
                        <tr>
                            <td
                                colSpan={35}
                                className="border-b border-[var(--rule)] px-4 py-10 text-center text-[13px] text-muted-foreground"
                            >
                                Tidak ada data GHPR untuk kriteria tabel ini pada
                                periode dan filter yang dipilih.
                            </td>
                        </tr>
                    ) : splitSections ? (
                        <>
                            {showInSection && (
                                <>
                                    <SectionBannerRow
                                        variant="in"
                                        title="A. DALAM WILAYAH"
                                        rowCount={inRows.length}
                                        caseCount={computedInTotals.totalCases}
                                    />
                                    {inRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={35}
                                                className="border-b border-[var(--rule)] px-4 py-4 text-center text-[12px] text-muted-foreground"
                                            >
                                                Belum ada kasus dalam wilayah pada
                                                pilihan filter ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        inRows.map((r, idx) => (
                                            <DataRow
                                                key={r.id}
                                                row={r}
                                                rowNumber={idx + 1}
                                                onDrillDown={onDrillDown}
                                            />
                                        ))
                                    )}
                                    <SubtotalRow
                                        variant="in"
                                        label="Subtotal Dalam Wilayah"
                                        totals={computedInTotals}
                                    />
                                </>
                            )}

                            {showOutSection && (
                                <>
                                    <SectionBannerRow
                                        variant="out"
                                        title="B. LUAR WILAYAH"
                                        rowCount={outRows.length}
                                        caseCount={computedOutTotals.totalCases}
                                    />
                                    {outRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={35}
                                                className="border-b border-[var(--rule)] px-4 py-4 text-center text-[12px] text-muted-foreground"
                                            >
                                                Tidak ada kasus luar wilayah pada
                                                pilihan filter ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        outRows.map((r, idx) => (
                                            <DataRow
                                                key={r.id}
                                                row={r}
                                                rowNumber={idx + 1}
                                                onDrillDown={onDrillDown}
                                            />
                                        ))
                                    )}
                                    <SubtotalRow
                                        variant="out"
                                        label="Subtotal Luar Wilayah"
                                        totals={computedOutTotals}
                                    />
                                </>
                            )}
                        </>
                    ) : (
                        inRows.map((r, idx) => (
                            <DataRow
                                key={r.id}
                                row={r}
                                rowNumber={idx + 1}
                                onDrillDown={onDrillDown}
                            />
                        ))
                    )}
                </tbody>

                {visibleRowsCount > 0 && (
                    <tfoot>
                        <tr className="bg-[var(--raised)] font-semibold text-foreground">
                            <td className="sticky left-0 z-10 border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5" />
                            <td
                                className={cn(
                                    'sticky left-[44px] z-10 border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                {regionFilter === 'in'
                                    ? 'TOTAL DALAM WILAYAH'
                                    : regionFilter === 'out'
                                      ? 'TOTAL LUAR WILAYAH'
                                      : 'TOTAL KESELURUHAN'}
                            </td>
                            {totalCells.map((val, idx) => {
                                const colNum = idx + 3;
                                const isLyssaCol = colNum === 29;
                                return (
                                    <td
                                        key={colNum}
                                        className={cn(
                                            'border-t-2 border-[var(--border)] px-2 py-2.5 text-right font-mono tabular-nums',
                                            colNum < 35 && 'border-r',
                                            isLyssaCol &&
                                                'bg-sky-100/70 text-sky-950 dark:bg-sky-950/45 dark:text-sky-100',
                                        )}
                                    >
                                        {formatNumber(val)}
                                    </td>
                                );
                            })}
                        </tr>
                    </tfoot>
                )}
            </table>
        </div>
    );
}
