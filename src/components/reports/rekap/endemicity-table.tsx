'use client';

import type { EndemicityResult } from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

export function EndemicityTable({
    data,
    searchQuery,
}: {
    data: EndemicityResult;
    searchQuery: string;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = data.rows.filter((r) => {
        if (!q) return true;
        return (
            r.kelurahan.toLowerCase().includes(q) ||
            r.kecamatan.toLowerCase().includes(q) ||
            r.status.toLowerCase().includes(q) ||
            r.statusLabel.toLowerCase().includes(q)
        );
    });

    const summary = {
        endemis: filteredRows.filter((r) => r.status === 'ENDEMIS').length,
        sporadis: filteredRows.filter((r) => r.status === 'SPORADIS').length,
        potensial: filteredRows.filter((r) => r.status === 'POTENSIAL').length,
        bebas: filteredRows.filter((r) => r.status === 'BEBAS').length,
    };

    const totN2 = filteredRows.reduce((s, r) => s + r.casesN2, 0);
    const totN1 = filteredRows.reduce((s, r) => s + r.casesN1, 0);
    const totN0 = filteredRows.reduce((s, r) => s + r.casesN0, 0);
    const tot3 = filteredRows.reduce((s, r) => s + r.total3Years, 0);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-negative-ink)]">
                        Kelurahan Endemis
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-negative-ink)] tabular-nums">
                        {summary.endemis}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        Kasus berturut 3 tahun
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-warning-ink)]">
                        Kelurahan Sporadis
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-warning-ink)] tabular-nums">
                        {summary.sporadis}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        Kasus tidak tiap tahun
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-info-ink)]">
                        Kelurahan Potensial
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-info-ink)] tabular-nums">
                        {summary.potensial}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        0 Kasus, ABJ &lt; 95%
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] p-3">
                    <p className="text-[11px] font-medium text-[var(--pill-positive-ink)]">
                        Kelurahan Bebas
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-[var(--pill-positive-ink)] tabular-nums">
                        {summary.bebas}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        0 Kasus (3 tahun terakhir)
                    </p>
                </div>
            </div>

            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                <div className="border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 text-center">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground uppercase">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle} · {filteredRows.length} Kelurahan
                    </p>
                </div>
                <div className="relative max-h-[68vh] overflow-auto">
                    <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-20 bg-[var(--raised)] text-[11px] font-semibold text-foreground">
                            <tr className="border-b border-[var(--border)]">
                                <th scope="col" className="w-12 px-3 py-2.5 text-center">
                                    NO
                                </th>
                                <th scope="col" className="px-3 py-2.5">
                                    KELURAHAN
                                </th>
                                <th scope="col" className="px-3 py-2.5">
                                    KECAMATAN
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center font-mono">
                                    KASUS {data.years[0]}
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center font-mono">
                                    KASUS {data.years[1]}
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center font-mono">
                                    KASUS {data.years[2]}
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center font-mono">
                                    TOTAL 3 TH
                                </th>
                                <th scope="col" className="px-3 py-2.5 text-center font-mono">
                                    ABJ RATA2
                                </th>
                                <th scope="col" className="px-3 py-2.5">
                                    STRATIFIKASI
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
                                        Tidak ada kelurahan yang cocok dengan filter saat ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((row, idx) => (
                                    <tr
                                        key={row.kelurahanId ?? `${row.kelurahan}-${idx}`}
                                        className={cn(
                                            idx % 2 === 0
                                                ? 'bg-[var(--surface)]'
                                                : 'bg-[var(--raised)]',
                                            row.total3Years === 0 &&
                                                'text-muted-foreground',
                                        )}
                                    >
                                        <td className="px-3 py-2 text-center font-mono text-[11px] tabular-nums">
                                            {idx + 1}
                                        </td>
                                        <td className="px-3 py-2 font-medium text-foreground">
                                            {row.kelurahan}
                                        </td>
                                        <td className="px-3 py-2 text-muted-foreground">
                                            {row.kecamatan}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.casesN2}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.casesN1}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.casesN0}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono font-semibold text-foreground tabular-nums">
                                            {row.total3Years}
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                                            {row.avgAbj !== null ? `${row.avgAbj}%` : '—'}
                                        </td>
                                        <td className="px-3 py-2">
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium',
                                                    row.status === 'ENDEMIS' &&
                                                        'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                                    row.status === 'SPORADIS' &&
                                                        'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                                    row.status === 'POTENSIAL' &&
                                                        'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
                                                    row.status === 'BEBAS' &&
                                                        'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
                                                )}
                                            >
                                                {row.statusLabel}
                                            </span>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-20 border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                            <tr>
                                <td colSpan={3} className="px-3 py-2 text-center">
                                    TOTAL ({filteredRows.length} KELURAHAN)
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {totN2}
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {totN1}
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {totN0}
                                </td>
                                <td className="px-3 py-2 text-center font-mono tabular-nums">
                                    {tot3}
                                </td>
                                <td colSpan={2} className="px-3 py-2 text-center text-muted-foreground">
                                    —
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </div>
    );
}
