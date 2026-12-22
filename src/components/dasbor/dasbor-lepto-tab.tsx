'use client';

import {
    Activity,
    ArrowRight,
    ClipboardCheck,
    Droplets,
    Plus,
    Search,
    ShieldAlert,
    Skull,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Empty, Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { LeptoListRow } from '@/lib/domain/lepto';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASS_TONE,
    LEPTO_NEED_ACTION_STATUSES,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    leptoStatusLabel,
    leptoStatusTone,
} from '@/lib/domain/lepto-labels';
import { formatDate, formatNumber } from '@/lib/format';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

type LeptoDashFilter = 'all' | 'action' | 'klb' | 'confirmed';

export function DasborLeptoTab({
    role,
    stats,
    recentRows,
    canCreate,
    isReadOnly,
}: {
    role: Role;
    stats: {
        total: number;
        active: number;
        needAction: number;
        klb: number;
        died: number;
        confirmed: number;
    };
    recentRows: LeptoListRow[];
    canCreate: boolean;
    isReadOnly: boolean;
}) {
    const [filter, setFilter] = useState<LeptoDashFilter>('all');
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const actionList = LEPTO_NEED_ACTION_STATUSES[role] ?? [
            'ASSIGNED',
            'SUBMITTED',
        ];
        return recentRows.filter((r) => {
            if (filter === 'action' && !actionList.includes(r.status)) {
                return false;
            }
            if (filter === 'klb' && !r.isKlbAlert) return false;
            if (filter === 'confirmed' && r.caseClass !== 'KONFIRMASI') {
                return false;
            }
            if (!q) return true;
            const hay =
                `${r.reportNumber} ${r.patientName} ${r.kelurahan ?? ''} ${r.kecamatan ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [recentRows, filter, search, role]);

    return (
        <section
            aria-label="Ringkasan surveilans Leptospirosis"
            className="space-y-4"
        >
            <StatRow className="grid-cols-2 lg:grid-cols-4">
                <Stat
                    label="Perlu Tindakan"
                    value={stats.needAction}
                    icon={Activity}
                    signal={stats.needAction > 0 ? 'warn' : 'good'}
                    hint="Antrean disposisi / verifikasi"
                />
                <Stat
                    label="Kasus Aktif / Konfirmasi"
                    value={stats.active}
                    icon={Droplets}
                    hint={`${formatNumber(stats.confirmed)} kasus konfirmasi`}
                />
                <Stat
                    label="Alert KLB"
                    value={stats.klb}
                    icon={ShieldAlert}
                    signal={stats.klb > 0 ? 'bad' : 'good'}
                    hint="Penandaan KLB / bencana"
                />
                <Stat
                    label="Total / Meninggal"
                    value={stats.total}
                    icon={Skull}
                    signal={stats.died > 0 ? 'bad' : 'neutral'}
                    hint={`${formatNumber(stats.died)} meninggal tercatat`}
                />
            </StatRow>

            <Panel
                title="Kasus Leptospirosis Terbaru"
                aside={
                    <div className="flex flex-wrap items-center gap-1.5">
                        {role !== 'RUMAH_SAKIT' && (
                            <Button asChild variant="outline" size="xs">
                                <Link href="/lepto/pemantauan">
                                    Pemantauan Mingguan
                                </Link>
                            </Button>
                        )}
                        {role !== 'RUMAH_SAKIT' && (
                            <Button asChild variant="outline" size="xs">
                                <Link href="/lepto/pe">
                                    <ClipboardCheck
                                        className="size-3"
                                        aria-hidden
                                    />
                                    PE Lepto
                                </Link>
                            </Button>
                        )}
                        <Button asChild variant="outline" size="xs">
                            <Link href="/lepto/rekap">Rekap Lepto</Link>
                        </Button>
                        {canCreate && !isReadOnly && (
                            <Button asChild size="xs">
                                <Link href="/lepto/baru">
                                    <Plus className="size-3" aria-hidden />
                                    Lapor Lepto
                                </Link>
                            </Button>
                        )}
                    </div>
                }
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                        {(
                            [
                                { key: 'all', label: 'Semua' },
                                { key: 'action', label: 'Perlu Tindakan' },
                                { key: 'klb', label: 'KLB' },
                                { key: 'confirmed', label: 'Konfirmasi' },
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
                            placeholder="Cari pasien, no. laporan…"
                            aria-label="Cari kasus Leptospirosis"
                            className="h-8 pl-8 text-[12px]"
                        />
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="p-8">
                        <Empty>
                            Tidak ada kasus Leptospirosis pada filter ini.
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
                                            href={`/lepto/${r.id}`}
                                            className="truncate text-[13px] font-semibold text-foreground hover:text-[var(--accent)] hover:underline"
                                        >
                                            {r.patientName}
                                        </Link>
                                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                            {r.reportNumber}
                                        </span>
                                        {r.isKlbAlert && (
                                            <span className="rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2 py-0.5 text-[10.5px] leading-none font-medium text-[var(--pill-negative-ink)]">
                                                KLB
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[12px] text-muted-foreground tabular-nums">
                                        {r.kelurahan
                                            ? `Kel. ${r.kelurahan}`
                                            : 'Wilayah belum tercatat'}
                                        {r.kecamatan ? ` · ${r.kecamatan}` : ''}
                                        {' · Onset '}
                                        {formatDate(r.onsetDate)}
                                    </p>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                                    <StatusText
                                        tone={
                                            LEPTO_CASE_CLASS_TONE[r.caseClass]
                                        }
                                    >
                                        {LEPTO_CASE_CLASS_LABEL[r.caseClass]}
                                    </StatusText>
                                    <StatusText
                                        tone={LEPTO_OUTCOME_TONE[r.outcome]}
                                    >
                                        {LEPTO_OUTCOME_LABEL[r.outcome]}
                                    </StatusText>
                                    <StatusText
                                        tone={leptoStatusTone(r.status)}
                                    >
                                        {leptoStatusLabel(r.status)}
                                    </StatusText>
                                    <Button asChild variant="outline" size="xs">
                                        <Link href={`/lepto/${r.id}`}>
                                            Buka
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
