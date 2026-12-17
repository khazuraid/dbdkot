'use client';

import { ChevronRight } from 'lucide-react';
import {
    extractGhprOfficialMetricsCells,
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

export function GhprOfficialTable({
    column2Header,
    rows,
    totals,
    onDrillDown,
}: {
    column2Header: string;
    rows: GhprSurveillanceRow[];
    totals: GhprMetricsBlock;
    onDrillDown?: (key: DrillKey) => void;
}) {
    const totalCells = extractGhprOfficialMetricsCells(totals);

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
                                'sticky left-[44px] z-30 min-w-[210px] max-w-[240px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left',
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
                    {rows.length === 0 ? (
                        <tr>
                            <td
                                colSpan={35}
                                className="border-b border-[var(--rule)] px-4 py-10 text-center text-[13px] text-muted-foreground"
                            >
                                Tidak ada data GHPR untuk kriteria tabel ini pada
                                periode dan filter yang dipilih.
                            </td>
                        </tr>
                    ) : (
                        rows.map((r) => {
                            const cells = extractGhprOfficialMetricsCells(r);
                            const clickable = Boolean(r.drillKey && onDrillDown);
                            return (
                                <tr
                                    key={r.id}
                                    onClick={() =>
                                        r.drillKey && onDrillDown?.(r.drillKey)
                                    }
                                    className={cn(
                                        'group transition-colors hover:bg-[var(--raised)]/70',
                                        clickable && 'cursor-pointer',
                                    )}
                                >
                                    <td className="sticky left-0 z-10 border-r border-b border-[var(--rule)] bg-[var(--surface)] px-2 py-2 text-center font-mono text-muted-foreground tabular-nums group-hover:bg-[var(--raised)]">
                                        {r.no}
                                    </td>
                                    <td
                                        className={cn(
                                            'sticky left-[44px] z-10 border-r border-b border-[var(--rule)] bg-[var(--surface)] px-3 py-2 font-medium text-foreground group-hover:bg-[var(--raised)]',
                                            STICKY_RIGHT_SHADOW,
                                        )}
                                    >
                                        <span className="inline-flex items-center gap-1">
                                            <span className="truncate">
                                                {r.name}
                                            </span>
                                            {clickable && (
                                                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                                            )}
                                        </span>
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
                                                    isTotalCol &&
                                                        'font-semibold text-foreground',
                                                    isHighRiskCol &&
                                                        val > 0 &&
                                                        'font-semibold text-rose-600 dark:text-rose-400',
                                                    isLyssaCol &&
                                                        'bg-sky-50/70 dark:bg-sky-950/30',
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
                        })
                    )}
                </tbody>

                {rows.length > 0 && (
                    <tfoot>
                        <tr className="bg-[var(--raised)] font-semibold text-foreground">
                            <td className="sticky left-0 z-10 border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2.5" />
                            <td
                                className={cn(
                                    'sticky left-[44px] z-10 border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-left',
                                    STICKY_RIGHT_SHADOW,
                                )}
                            >
                                TOTAL KESELURUHAN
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
