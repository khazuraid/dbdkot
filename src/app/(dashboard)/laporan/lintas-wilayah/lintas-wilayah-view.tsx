'use client';

import { useMemo, useState } from 'react';
import { Empty, Panel } from '@/components/shell/page';
import { cn } from '@/lib/utils';
import type { PuskesmasOption } from '@/app/(dashboard)/admin/koreksi-wilayah/reassign-control';
import { DispositionCard, type CrossBorderRow } from './disposition-card';

type FilterTab = 'all' | 'OUT_OF_CITY' | 'CROSS_PUSKESMAS' | 'ARCHIVED';

export function LintasWilayahView({
    rows,
    puskesmasOptions,
}: {
    rows: CrossBorderRow[];
    puskesmasOptions: PuskesmasOption[];
}) {
    const [tab, setTab] = useState<FilterTab>('all');

    const counts = useMemo(() => {
        let outOfCity = 0;
        let crossPuskesmas = 0;
        let archived = 0;
        for (const r of rows) {
            if (r.category === 'OUT_OF_CITY') outOfCity += 1;
            else if (r.category === 'CROSS_PUSKESMAS') crossPuskesmas += 1;
            else archived += 1;
        }
        return {
            total: rows.length,
            outOfCity,
            crossPuskesmas,
            archived,
        };
    }, [rows]);

    const visibleRows = useMemo(() => {
        if (tab === 'all') return rows;
        return rows.filter((r) => r.category === tab);
    }, [rows, tab]);

    const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
        { id: 'all', label: 'Semua', count: counts.total },
        { id: 'OUT_OF_CITY', label: 'Luar Kota/Kab', count: counts.outOfCity },
        {
            id: 'CROSS_PUSKESMAS',
            label: 'Ditolak / Lintas Puskesmas',
            count: counts.crossPuskesmas,
        },
        { id: 'ARCHIVED', label: 'Diarsipkan', count: counts.archived },
    ];

    return (
        <div className="space-y-4">
            {/* Summary strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Total Kasus Lintas Wilayah
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
                        {counts.total}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Luar Kota/Kab (Pending)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--warning)]">
                        {counts.outOfCity}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Ditolak / Lintas Puskesmas
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--negative)]">
                        {counts.crossPuskesmas}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
                    <p className="text-[11.5px] font-medium text-muted-foreground">
                        Sudah Diarsipkan
                    </p>
                    <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--positive)]">
                        {counts.archived}
                    </p>
                </div>
            </div>

            {/* Filter tabs */}
            <div
                role="tablist"
                aria-label="Filter kategori lintas wilayah"
                className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
            >
                {tabs.map((item) => {
                    const active = tab === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setTab(item.id)}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
                                active
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent)]'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <span>{item.label}</span>
                            <span
                                className={cn(
                                    'rounded-full px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums',
                                    active
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'bg-[var(--raised)] text-muted-foreground',
                                )}
                            >
                                {item.count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {visibleRows.length === 0 ? (
                <Panel title="Antrian Lintas Wilayah">
                    <Empty
                        action={{
                            href: '/laporan',
                            label: 'Lihat semua laporan',
                        }}
                    >
                        Tidak ada laporan pada kategori ini saat ini.
                    </Empty>
                </Panel>
            ) : (
                <div className="flex flex-col gap-3">
                    {visibleRows.map((r) => (
                        <DispositionCard
                            key={r.id}
                            row={r}
                            puskesmasOptions={puskesmasOptions}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
