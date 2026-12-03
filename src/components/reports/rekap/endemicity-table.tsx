'use client';

import type { EndemicityResult } from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

const STICKY_RIGHT_SHADOW =
    'shadow-[4px_0_10px_-4px_rgb(15_23_42/0.14)] dark:shadow-[4px_0_12px_-4px_rgb(0_0_0/0.45)]';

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
        <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3">
                <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground">
                        {data.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {data.subtitle} · {filteredRows.length} kelurahan ·
                        Total {tot3} kasus (3 tahun)
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-negative-ink)] tabular-nums">
                        Endemis{' '}
                        <strong className="font-mono">{summary.endemis}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-warning-ink)] tabular-nums">
                        Sporadis{' '}
                        <strong className="font-mono">
                            {summary.sporadis}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-info-ink)] tabular-nums">
                        Potensial{' '}
                        <strong className="font-mono">
                            {summary.potensial}
                        </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2.5 py-0.5 font-medium text-[var(--pill-positive-ink)] tabular-nums">
                        Bebas{' '}
                        <strong className="font-mono">{summary.bebas}</strong>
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
                                        'sticky left-[44px] z-40 w-[190px] min-w-[190px] max-w-[190px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    KELURAHAN
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[140px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap"
                                >
                                    KECAMATAN
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap"
                                >
                                    KASUS {data.years[0]}
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap"
                                >
                                    KASUS {data.years[1]}
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap"
                                >
                                    KASUS {data.years[2]}
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap"
                                >
                                    TOTAL 3 TH
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[96px] border-r border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono whitespace-nowrap"
                                >
                                    ABJ RATA2
                                </th>
                                <th
                                    scope="col"
                                    className="min-w-[130px] border-b border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap"
                                >
                                    STRATIFIKASI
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
                                        Tidak ada kelurahan yang cocok dengan
                                        filter saat ini.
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
                                            key={
                                                row.kelurahanId ??
                                                `${row.kelurahan}-${idx}`
                                            }
                                            className={cn(
                                                rowBg,
                                                row.total3Years === 0 &&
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
                                                    'sticky left-[44px] z-20 w-[190px] min-w-[190px] max-w-[190px] border-r border-b border-[var(--border)] px-3 py-2 font-medium text-foreground',
                                                    STICKY_RIGHT_SHADOW,
                                                    rowBg,
                                                )}
                                            >
                                                <span className="block truncate">
                                                    {row.kelurahan}
                                                </span>
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-muted-foreground whitespace-nowrap">
                                                {row.kecamatan}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.casesN2}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.casesN1}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.casesN0}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono font-semibold text-foreground tabular-nums whitespace-nowrap">
                                                {row.total3Years}
                                            </td>
                                            <td className="border-r border-b border-[var(--border)] px-3 py-2 text-center font-mono tabular-nums whitespace-nowrap">
                                                {row.avgAbj !== null
                                                    ? `${row.avgAbj}%`
                                                    : '—'}
                                            </td>
                                            <td className="border-b border-[var(--border)] px-3 py-2 whitespace-nowrap">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap',
                                                        row.status ===
                                                            'ENDEMIS' &&
                                                            'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                                                        row.status ===
                                                            'SPORADIS' &&
                                                            'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                                        row.status ===
                                                            'POTENSIAL' &&
                                                            'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
                                                        row.status ===
                                                            'BEBAS' &&
                                                            'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
                                                    )}
                                                >
                                                    {row.statusLabel}
                                                </span>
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
                                        'sticky left-[44px] z-40 w-[190px] min-w-[190px] max-w-[190px] border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 whitespace-nowrap',
                                        STICKY_RIGHT_SHADOW,
                                    )}
                                >
                                    TOTAL ({filteredRows.length} KELURAHAN)
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                                    —
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {totN2}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {totN1}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {totN0}
                                </td>
                                <td className="border-t-2 border-r border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                                    {tot3}
                                </td>
                                <td
                                    colSpan={2}
                                    className="border-t-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2.5 text-center text-muted-foreground whitespace-nowrap"
                                >
                                    —
                                </td>
                            </tr>
                        </tfoot>
                    </table>
            </div>
        </div>
    );
}
