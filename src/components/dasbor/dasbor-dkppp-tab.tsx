'use client';

import {
    Activity,
    ArrowRight,
    Search,
    ShieldAlert,
    Syringe,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Empty, Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { GhprListRow } from '@/lib/domain/ghpr';
import {
    GHPR_ANIMAL_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    type GhprObservationResult,
} from '@/lib/domain/ghpr-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type DkpppFilter = 'all' | 'observing' | 'kat3' | 'done';

export function DasborDkpppTab({
    stats,
    recentRows,
}: {
    stats: {
        total: number;
        needAction: number;
        observing14d: number;
        highRiskOrKat3: number;
        klbAlertCount: number;
    };
    recentRows: GhprListRow[];
}) {
    const [filter, setFilter] = useState<DkpppFilter>('all');
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return recentRows.filter((r) => {
            if (filter === 'observing' && r.observationResult !== 'OBSERVING') {
                return false;
            }
            if (
                filter === 'kat3' &&
                r.exposureCategory !== 'KATEGORI_3' &&
                !r.isHighRiskWound
            ) {
                return false;
            }
            if (filter === 'done' && r.observationResult === 'OBSERVING') {
                return false;
            }
            if (!q) return true;
            const hay =
                `${r.reportNumber} ${r.patientName} ${r.kelurahan ?? ''} ${r.kecamatan ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [recentRows, filter, search]);

    return (
        <section
            aria-label="Dasbor pemantauan hewan HPR DKPPP"
            className="space-y-4"
        >
            <StatRow className="grid-cols-2 lg:grid-cols-4">
                <Stat
                    label="Dalam Observasi 14H"
                    value={stats.observing14d}
                    icon={Activity}
                    signal={stats.observing14d > 0 ? 'warn' : 'good'}
                    hint="HPR aktif dipantau Keswan"
                />
                <Stat
                    label="Perlu Tindak Lanjut"
                    value={stats.needAction}
                    icon={Syringe}
                    signal={stats.needAction > 0 ? 'warn' : 'good'}
                    hint="Kasus GHPR terbuka"
                />
                <Stat
                    label="Risiko Tinggi / Kat. III"
                    value={stats.highRiskOrKat3}
                    icon={ShieldAlert}
                    signal={stats.highRiskOrKat3 > 0 ? 'bad' : 'good'}
                    hint="Prioritas observasi hewan"
                />
                <Stat
                    label="Alert KLB / Total"
                    value={stats.klbAlertCount}
                    icon={ShieldAlert}
                    signal={stats.klbAlertCount > 0 ? 'bad' : 'neutral'}
                    hint={`Dari ${formatNumber(stats.total)} kasus GHPR`}
                />
            </StatRow>

            <Panel
                title="Antrean Pemantauan Hewan Penular Rabies (HPR)"
                aside={
                    <Button asChild size="xs">
                        <Link href="/ghpr/pemantauan">
                            Buka Semua Pemantauan
                            <ArrowRight className="size-3" aria-hidden />
                        </Link>
                    </Button>
                }
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                        {(
                            [
                                { key: 'all', label: 'Semua' },
                                { key: 'observing', label: 'Observasi 14H' },
                                { key: 'kat3', label: 'Kat. III / Berat' },
                                { key: 'done', label: 'Selesai' },
                            ] as const
                        ).map((t) => (
                            <button
                                key={t.key}
                                type="button"
                                aria-pressed={filter === t.key}
                                onClick={() => setFilter(t.key)}
                                className={cn(
                                    'cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                                    filter === t.key
                                        ? 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari kasus, kelurahan…"
                            aria-label="Cari pemantauan HPR"
                            className="h-8 pl-8 text-[12px]"
                        />
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="p-8">
                        <Empty>
                            Tidak ada kasus pemantauan hewan pada filter ini.
                        </Empty>
                    </div>
                ) : (
                    <ul className="divide-y divide-[var(--rule)]">
                        {filtered.map((r) => (
                            <li
                                key={r.id}
                                className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-[var(--raised)]/30 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Link
                                            href={`/ghpr/pemantauan/${r.id}`}
                                            className="truncate text-[13px] font-semibold text-foreground hover:text-[var(--accent)] hover:underline"
                                        >
                                            {r.patientName}
                                        </Link>
                                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                            {r.reportNumber}
                                        </span>
                                    </div>
                                    <p className="text-[12px] text-muted-foreground tabular-nums">
                                        {GHPR_ANIMAL_LABEL[r.animalType] ??
                                            r.animalType}{' '}
                                        ·{' '}
                                        {GHPR_EXPOSURE_LABEL[
                                            r.exposureCategory
                                        ] ?? r.exposureCategory}{' '}
                                        · Kel. {r.kelurahan ?? '—'} ·{' '}
                                        {formatDate(r.incidentAt)}
                                    </p>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                                    <StatusText
                                        tone={
                                            GHPR_OBSERVATION_TONE[
                                                r.observationResult as GhprObservationResult
                                            ] ?? 'neutral'
                                        }
                                    >
                                        {GHPR_OBSERVATION_LABEL[
                                            r.observationResult as GhprObservationResult
                                        ] ?? 'Belum diobservasi'}
                                    </StatusText>
                                    <Button asChild variant="outline" size="xs">
                                        <Link href={`/ghpr/pemantauan/${r.id}`}>
                                            Pantau
                                            <ArrowRight
                                                className="size-3"
                                                aria-hidden
                                            />
                                        </Link>
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
        </section>
    );
}
