'use client';

import { Search } from 'lucide-react';
import { useMemo } from 'react';
import { Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { Input } from '@/components/ui/input';
import {
    computePaghbtbSpecialRecapTotals,
    flattenPaghbtbSpecialBlocks,
    formatPaghbtbSpecialDate,
    getPaghbtbSpecialDisplayCells,
    groupPaghbtbSpecialRows,
    PAGHBTB_SPECIAL_REPORT_HEADERS,
    type PaghbtbSpecialReportRow,
} from '@/lib/domain/paghbtb-special-report';
import { cn } from '@/lib/utils';

type Props = {
    rows: PaghbtbSpecialReportRow[];
    searchQuery: string;
    onSearchChange: (value: string) => void;
};

/**
 * Laporan Khusus PAGHBTB: 20-column register grouped by WIB year then month,
 * with a local search across the main identity columns.
 */
export function PaghbtbSpecialReportTable({
    rows,
    searchQuery,
    onSearchChange,
}: Props) {
    const q = searchQuery.trim().toLowerCase();

    const filtered = useMemo(
        () =>
            q
                ? rows.filter((r) =>
                      [
                          r.patientName,
                          r.kabKota,
                          r.kecamatan,
                          r.kelurahan,
                          r.occupation,
                          r.address,
                          r.agentLabel,
                          r.symptoms,
                          r.facilityName,
                          r.puskesmasName,
                      ]
                          .join(' ')
                          .toLowerCase()
                          .includes(q),
                  )
                : rows,
        [rows, q],
    );

    const blocks = useMemo(() => groupPaghbtbSpecialRows(filtered), [filtered]);
    const totals = useMemo(
        () => computePaghbtbSpecialRecapTotals(filtered),
        [filtered],
    );

    const flatCount = useMemo(
        () => flattenPaghbtbSpecialBlocks(blocks).length,
        [blocks],
    );

    return (
        <div className="space-y-4">
            <StatRow className="grid-cols-2 lg:grid-cols-4">
                <Stat
                    label="Total Kasus"
                    value={totals.total}
                    hint="Seluruh periode & filter aktif"
                />
                <Stat
                    label="Kasus Berat / Meninggal"
                    value={totals.severe}
                    signal={totals.severe > 0 ? 'bad' : 'good'}
                />
                <Stat
                    label="Dapat SABU / Total Vial"
                    value={`${totals.sabuGiven} / ${totals.totalVials}`}
                />
                <Stat
                    label="Sembuh / Meninggal"
                    value={`${totals.recovered} / ${totals.died}`}
                    signal={totals.died > 0 ? 'bad' : 'good'}
                />
            </StatRow>

            <Panel padded className="print:hidden">
                <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder="Cari nama, wilayah, agen, faskes…"
                        aria-label="Cari baris Laporan Khusus"
                        className="h-9 pl-8 text-[12.5px]"
                    />
                </div>
            </Panel>

            <Panel>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[2600px] border-collapse text-left text-[12px]">
                        <thead>
                            <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                {PAGHBTB_SPECIAL_REPORT_HEADERS.map((h, i) => (
                                    <th
                                        key={h}
                                        className={cn(
                                            'px-2.5 py-2.5 align-bottom',
                                            i >= 4 && i <= 6 && 'text-right',
                                            i === 16 && 'text-right',
                                        )}
                                    >
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--rule)]">
                            {blocks.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={
                                            PAGHBTB_SPECIAL_REPORT_HEADERS.length
                                        }
                                        className="px-4 py-10 text-center text-muted-foreground"
                                    >
                                        Tidak ada kasus PAGHBTB pada periode dan
                                        filter ini.
                                    </td>
                                </tr>
                            ) : (
                                blocks.map((yearBlock) => (
                                    <YearSection
                                        key={yearBlock.year}
                                        block={yearBlock}
                                    />
                                ))
                            )}
                        </tbody>
                    </table>
                    {blocks.length > 0 && (
                        <p className="px-3 py-2 text-[11px] text-muted-foreground">
                            {flatCount} baris kasus ditampilkan · dikelompokkan
                            per tahun & bulan kejadian (WIB).
                        </p>
                    )}
                </div>
            </Panel>
        </div>
    );
}

function YearSection({
    block,
}: {
    block: ReturnType<typeof groupPaghbtbSpecialRows>[number];
}) {
    return (
        <>
            <tr className="bg-teal-600 text-white">
                <td
                    colSpan={PAGHBTB_SPECIAL_REPORT_HEADERS.length}
                    className="px-3 py-2 text-[12px] font-bold tracking-wide"
                >
                    {block.label} — {block.totalCases} KASUS
                </td>
            </tr>
            {block.months.map((monthBlock) => (
                <MonthSection key={monthBlock.month} block={monthBlock} />
            ))}
        </>
    );
}

function MonthSection({
    block,
}: {
    block: ReturnType<typeof groupPaghbtbSpecialRows>[number]['months'][number];
}) {
    return (
        <>
            <tr className="bg-[var(--raised)] font-semibold">
                <td
                    colSpan={PAGHBTB_SPECIAL_REPORT_HEADERS.length}
                    className="px-3 py-1.5 text-[11.5px] uppercase"
                >
                    {block.monthLabel} — {block.rows.length} kasus
                </td>
            </tr>
            {block.rows.map((r) => {
                const cells = getPaghbtbSpecialDisplayCells(r, r.no);
                return (
                    <tr
                        key={r.id}
                        className="align-top hover:bg-[var(--raised)]/40"
                    >
                        {cells.map((cell, idx) => (
                            <td
                                key={idx}
                                className={cn(
                                    'px-2.5 py-1.5',
                                    typeof cell === 'number'
                                        ? 'text-center font-mono'
                                        : 'whitespace-pre-line',
                                    idx === 0 &&
                                        'sticky left-0 bg-[var(--surface)] font-mono text-muted-foreground',
                                )}
                            >
                                {typeof cell === 'number'
                                    ? cell
                                    : formatSpecialCell(idx, cell)}
                            </td>
                        ))}
                    </tr>
                );
            })}
        </>
    );
}

/** Date columns already arrive formatted; numbers stay numeric for sorting. */
function formatSpecialCell(_idx: number, value: string): string {
    return value;
}

export function formatSpecialDateSafe(
    value: string | null | undefined,
): string {
    return formatPaghbtbSpecialDate(value);
}
