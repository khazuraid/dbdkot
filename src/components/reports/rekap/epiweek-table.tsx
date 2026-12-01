'use client';

import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import type {
    DrillKey,
    EpiWeekReportResult,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

function locHeader(level: EpiWeekReportResult['level']): string {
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
            return 'RUMAH SAKIT';
    }
}

export function EpiweekTable({
    data,
    searchQuery,
    activeWeek,
    onDrillDown,
}: {
    data: EpiWeekReportResult;
    searchQuery: string;
    activeWeek?: number;
    onDrillDown: (key: DrillKey) => void;
}) {
    const q = searchQuery.trim().toLowerCase();
    const filteredRows = useMemo(() => {
        if (!q) return data.rows;
        return data.rows.filter(
            (r) =>
                r.name.toLowerCase().includes(q) ||
                (r.kecamatan?.toLowerCase().includes(q) ?? false) ||
                (r.kelurahan?.toLowerCase().includes(q) ?? false) ||
                (r.rw?.toLowerCase().includes(q) ?? false) ||
                (r.rt?.toLowerCase().includes(q) ?? false),
        );
    }, [data.rows, q]);

    const { totalWeeks, grandTotal } = useMemo(() => {
        const weeks = new Array<number>(data.weekCount).fill(0);
        let gt = 0;
        for (const r of filteredRows) {
            for (let i = 0; i < data.weekCount; i++) {
                weeks[i] += r.weeks[i] ?? 0;
            }
            gt += r.total;
        }
        return { totalWeeks: weeks, grandTotal: gt };
    }, [filteredRows, data.weekCount]);

    const totalCols = 2 + data.weekCount + 1;

    return (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
            <div className="border-b border-[var(--border)] bg-[var(--raised)] px-4 py-3 text-center">
                <h2 className="text-sm font-semibold tracking-tight text-foreground uppercase">
                    {data.title}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {data.subtitle} · Minggu ISO Senin–Minggu ({data.weekCount}{' '}
                    minggu) · Total: {grandTotal} Kasus
                </p>
            </div>

            <div className="relative max-h-[68vh] overflow-auto">
                <table className="w-full border-collapse text-center text-[11px]">
                    <thead className="sticky top-0 z-20 bg-[var(--raised)] text-foreground">
                        <tr className="border-b border-[var(--border)] font-semibold">
                            <th
                                scope="col"
                                className="sticky left-0 z-30 w-10 border-r border-[var(--border)] bg-[var(--raised)] px-2 py-2"
                            >
                                NO
                            </th>
                            <th
                                scope="col"
                                className="sticky left-10 z-30 min-w-[180px] border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-left"
                            >
                                {locHeader(data.level)}
                            </th>
                            {Array.from({ length: data.weekCount }, (_, i) => {
                                const wNum = i + 1;
                                const isActive = activeWeek === wNum;
                                return (
                                    <th
                                        key={wNum}
                                        scope="col"
                                        className={cn(
                                            'min-w-[36px] border-r border-[var(--border)] px-1.5 py-2 font-mono text-[10px]',
                                            isActive
                                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                                : 'bg-[var(--raised)]',
                                        )}
                                    >
                                        W{wNum}
                                    </th>
                                );
                            })}
                            <th
                                scope="col"
                                className="sticky right-0 z-30 min-w-[56px] border-l-2 border-[var(--border)] bg-[var(--raised)] px-2.5 py-2 text-[var(--accent)]"
                            >
                                TOTAL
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
                                    Tidak ada data SKDR mingguan yang cocok
                                    dengan filter saat ini.
                                </td>
                            </tr>
                        ) : (
                            filteredRows.map((row, idx) => {
                                const rowBg =
                                    idx % 2 === 0
                                        ? 'bg-[var(--surface)]'
                                        : 'bg-[var(--raised)]';
                                const canDrill = Boolean(row.drillKey);
                                return (
                                    <tr key={row.id} className={rowBg}>
                                        <td
                                            className={cn(
                                                'sticky left-0 z-10 border-r border-[var(--border)] px-2 py-1.5 font-mono text-[10.5px] tabular-nums',
                                                rowBg,
                                            )}
                                        >
                                            {idx + 1}
                                        </td>
                                        <td
                                            className={cn(
                                                'sticky left-10 z-10 border-r-2 border-[var(--border)] px-3 py-1.5 text-left',
                                                rowBg,
                                            )}
                                        >
                                            {canDrill ? (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onDrillDown(
                                                            row.drillKey!,
                                                        )
                                                    }
                                                    className={cn(
                                                        'group flex w-full items-center justify-between gap-2 text-left font-medium transition-colors active:scale-[0.99]',
                                                        row.total === 0
                                                            ? 'text-muted-foreground'
                                                            : 'text-foreground',
                                                        '[@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--accent)]',
                                                    )}
                                                >
                                                    <span className="truncate">
                                                        {row.name}
                                                    </span>
                                                    <ChevronRight
                                                        className="size-3.5 shrink-0 text-muted-foreground/70 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-[var(--accent)]"
                                                        aria-hidden
                                                    />
                                                </button>
                                            ) : (
                                                <span className="font-medium text-foreground">
                                                    {row.name}
                                                </span>
                                            )}
                                        </td>

                                        {row.weeks.map((count, wIdx) => (
                                            <td
                                                key={wIdx}
                                                className={cn(
                                                    'border-r border-[var(--border)] px-1 py-1.5 font-mono tabular-nums',
                                                    count >= 5
                                                        ? 'bg-[var(--pill-negative-bg)] font-semibold text-[var(--pill-negative-ink)]'
                                                        : count > 0
                                                          ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                          : 'text-muted-foreground/70',
                                                )}
                                            >
                                                {count}
                                            </td>
                                        ))}

                                        <td
                                            className={cn(
                                                'sticky right-0 z-10 border-l-2 border-[var(--border)] px-2.5 py-1.5 font-mono font-semibold text-foreground tabular-nums',
                                                rowBg,
                                            )}
                                        >
                                            {row.total}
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
                                className="sticky left-0 z-30 border-r-2 border-[var(--border)] bg-[var(--raised)] px-3 py-2 text-center"
                            >
                                TOTAL MINGGUAN ({filteredRows.length})
                            </td>
                            {totalWeeks.map((tot, i) => (
                                <td
                                    key={i}
                                    className="border-r border-[var(--border)] bg-[var(--raised)] px-1 py-2 font-mono tabular-nums"
                                >
                                    {tot}
                                </td>
                            ))}
                            <td className="sticky right-0 z-30 border-l-2 border-[var(--border)] bg-[var(--raised)] px-2.5 py-2 font-mono text-[var(--accent)] tabular-nums">
                                {grandTotal}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
