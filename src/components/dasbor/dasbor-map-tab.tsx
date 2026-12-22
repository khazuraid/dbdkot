'use client';

import {
    AlertCircle,
    ArrowRight,
    Droplets,
    MapPin,
    ShieldAlert,
    ShieldCheck,
    Syringe,
} from 'lucide-react';
import Link from 'next/link';
import { FacilityMapPanel } from '@/components/reports/facility-map-panel';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import type { DashboardMultiProgramMapData } from '@/lib/domain/map-data';
import { formatNumber } from '@/lib/format';
import type { Role } from '@/lib/roles';

const PROGRAM_COLORS = [
    { key: 'dbd', label: 'DBD', hex: '#0284c7' },
    { key: 'ghpr', label: 'GHPR', hex: '#d97706' },
    { key: 'paghbtb', label: 'PAGHBTB', hex: '#e11d48' },
    { key: 'lepto', label: 'Lepto', hex: '#0d9488' },
] as const;

export function DasborMapTab({
    role,
    mapData,
    uncoveredCount = 0,
    showDbd = false,
    activePrograms,
}: {
    role: Role;
    mapData: DashboardMultiProgramMapData | null;
    uncoveredCount?: number;
    showDbd?: boolean;
    activePrograms: {
        dbd: boolean;
        ghpr: boolean;
        paghbtb: boolean;
        lepto: boolean;
    };
}) {
    const stats = mapData?.stats;
    const legendPrograms = PROGRAM_COLORS.filter((p) => activePrograms[p.key]);

    return (
        <section
            aria-label="Peta kasus berdasarkan GPS dan zona kelurahan"
            className="space-y-4"
        >
            <div className="surface flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--active)] text-[var(--accent)]">
                        <MapPin className="size-4" aria-hidden />
                    </span>
                    <div>
                        <p className="text-[13px] font-semibold text-foreground">
                            Peta Sebaran Kasus (GPS &amp; Zona Kelurahan)
                        </p>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                            {stats ? (
                                <>
                                    <strong className="font-mono text-foreground">
                                        {formatNumber(stats.gpsCases)}
                                    </strong>{' '}
                                    kasus bertitik GPS ·{' '}
                                    <strong className="font-mono text-foreground">
                                        {formatNumber(stats.zoneOnlyCases)}
                                    </strong>{' '}
                                    kasus tanpa GPS ditampilkan via zona
                                    kelurahan · Total{' '}
                                    <strong className="font-mono text-foreground">
                                        {formatNumber(stats.totalCases)}
                                    </strong>{' '}
                                    kasus
                                </>
                            ) : (
                                'Memuat sebaran koordinat kasus dan batas kelurahan…'
                            )}
                        </p>
                    </div>
                </div>

                {legendPrograms.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                        {legendPrograms.map((p) => (
                            <span
                                key={p.key}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--ground)] px-2.5 py-1 text-[11px] font-medium text-foreground tabular-nums"
                            >
                                <span
                                    aria-hidden
                                    className="size-2 rounded-full"
                                    style={{ backgroundColor: p.hex }}
                                />
                                {p.label}
                                {stats ? (
                                    <span className="font-mono text-muted-foreground">
                                        {formatNumber(stats.byProgram[p.key])}
                                    </span>
                                ) : null}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {showDbd &&
                uncoveredCount > 0 &&
                (role === 'DINKES' || role === 'ADMIN') && (
                    <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-3.5 py-2.5 text-[12px]">
                        <AlertCircle
                            className="mt-0.5 size-4 shrink-0 text-[var(--warning)]"
                            strokeWidth={1.5}
                            aria-hidden
                        />
                        <p className="text-muted-foreground">
                            <strong className="font-medium text-foreground">
                                {formatNumber(uncoveredCount)} kelurahan
                            </strong>{' '}
                            belum terpetakan ke wilayah kerja Puskesmas.{' '}
                            <Link
                                href="/admin/koreksi-wilayah"
                                className="font-medium text-[var(--accent)] underline underline-offset-4"
                            >
                                Koreksi wilayah
                            </Link>
                        </p>
                    </div>
                )}

            <Panel padded={false} className="p-3">
                {mapData ? (
                    <FacilityMapPanel
                        points={mapData.points}
                        zones={mapData.zones}
                        cases={mapData.cases}
                        height="calc(100dvh - 19rem)"
                    />
                ) : (
                    <div className="flex h-[360px] items-center justify-center text-[13px] text-muted-foreground">
                        Data peta belum tersedia.
                    </div>
                )}
            </Panel>
        </section>
    );
}

export function DasborOverviewCardGrid({
    showDbd,
    dbdCounts,
    abjLabel,
    abjPercent,
    ghprStats,
    paghbtbStats,
    leptoStats,
    onOpenTab,
}: {
    showDbd: boolean;
    dbdCounts: {
        total: number;
        needAction: number;
        slaOverdue: number;
        verifiedThisMonth: number;
    } | null;
    abjLabel?: string | null;
    abjPercent?: number | null;
    ghprStats?: {
        total: number;
        needAction: number;
        observing14d: number;
        klbAlertCount: number;
        varStock?: number;
        sarStock?: number;
    } | null;
    paghbtbStats?: {
        total: number;
        needAction: number;
        severeCases: number;
        antivenomGiven: number;
        sabuStock?: number;
    } | null;
    leptoStats?: {
        total: number;
        active: number;
        needAction: number;
        klb: number;
        confirmed: number;
        died: number;
    } | null;
    onOpenTab: (tab: 'dbd' | 'ghpr' | 'paghbtb' | 'lepto') => void;
}) {
    return (
        <div className="grid gap-3 md:grid-cols-2">
            {showDbd && dbdCounts && (
                <div className="surface flex flex-col justify-between gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--active)] text-[var(--accent)]">
                                <ShieldCheck className="size-4" aria-hidden />
                            </span>
                            <div>
                                <h3 className="text-[13.5px] font-semibold text-foreground">
                                    Arbovirosis / DBD
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    KDRS, PE 72 jam, ABJ &amp; fogging
                                </p>
                            </div>
                        </div>
                        {dbdCounts.slaOverdue > 0 ? (
                            <StatusText tone="bad">
                                {formatNumber(dbdCounts.slaOverdue)} lewat SLA
                            </StatusText>
                        ) : dbdCounts.needAction > 0 ? (
                            <StatusText tone="warn">
                                {formatNumber(dbdCounts.needAction)} antrean
                            </StatusText>
                        ) : (
                            <StatusText tone="good">Terkendali</StatusText>
                        )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
                        <span>
                            Total:{' '}
                            <strong className="font-mono text-[15px] text-foreground tabular-nums">
                                {formatNumber(dbdCounts.total)}
                            </strong>
                        </span>
                        <span>
                            Verifikasi bln ini:{' '}
                            <strong className="font-mono text-foreground tabular-nums">
                                {formatNumber(dbdCounts.verifiedThisMonth)}
                            </strong>
                        </span>
                        {abjPercent !== null && abjPercent !== undefined && (
                            <span>
                                ABJ:{' '}
                                <strong className="font-mono text-foreground tabular-nums">
                                    {abjPercent.toFixed(1)}%
                                </strong>
                                {abjLabel ? ` (${abjLabel})` : ''}
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTab('dbd')}
                        >
                            Lihat Tab DBD
                        </Button>
                        <Button asChild variant="ghost" size="xs">
                            <Link href="/laporan">
                                Buka Modul
                                <ArrowRight className="size-3" aria-hidden />
                            </Link>
                        </Button>
                    </div>
                </div>
            )}

            {ghprStats && (
                <div className="surface flex flex-col justify-between gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-warning-bg)] text-[var(--warning)]">
                                <Syringe className="size-4" aria-hidden />
                            </span>
                            <div>
                                <h3 className="text-[13.5px] font-semibold text-foreground">
                                    GHPR (Rabies)
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Gigitan HPR, observasi 14H &amp; VAR/SAR
                                </p>
                            </div>
                        </div>
                        {ghprStats.klbAlertCount > 0 ? (
                            <StatusText tone="bad">
                                Alert KLB:{' '}
                                {formatNumber(ghprStats.klbAlertCount)}
                            </StatusText>
                        ) : ghprStats.needAction > 0 ? (
                            <StatusText tone="warn">
                                {formatNumber(ghprStats.needAction)} antrean
                            </StatusText>
                        ) : (
                            <StatusText tone="good">Terkendali</StatusText>
                        )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
                        <span>
                            Total:{' '}
                            <strong className="font-mono text-[15px] text-foreground tabular-nums">
                                {formatNumber(ghprStats.total)}
                            </strong>
                        </span>
                        <span>
                            Obs. 14H:{' '}
                            <strong className="font-mono text-foreground tabular-nums">
                                {formatNumber(ghprStats.observing14d)}
                            </strong>
                        </span>
                        {ghprStats.varStock !== undefined && (
                            <span>
                                Stok VAR/SAR:{' '}
                                <strong className="font-mono text-foreground tabular-nums">
                                    {formatNumber(ghprStats.varStock)}/
                                    {formatNumber(ghprStats.sarStock ?? 0)}
                                </strong>
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTab('ghpr')}
                        >
                            Lihat Tab GHPR
                        </Button>
                        <Button asChild variant="ghost" size="xs">
                            <Link href="/ghpr">
                                Buka Modul
                                <ArrowRight className="size-3" aria-hidden />
                            </Link>
                        </Button>
                    </div>
                </div>
            )}

            {paghbtbStats && (
                <div className="surface flex flex-col justify-between gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-negative-bg)] text-[var(--negative)]">
                                <ShieldAlert className="size-4" aria-hidden />
                            </span>
                            <div>
                                <h3 className="text-[13.5px] font-semibold text-foreground">
                                    PAGHBTB
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Hewan berbisa, tumbuhan beracun &amp; SABU
                                </p>
                            </div>
                        </div>
                        {paghbtbStats.severeCases > 0 ? (
                            <StatusText tone="bad">
                                {formatNumber(paghbtbStats.severeCases)} berat
                            </StatusText>
                        ) : paghbtbStats.needAction > 0 ? (
                            <StatusText tone="warn">
                                {formatNumber(paghbtbStats.needAction)} antrean
                            </StatusText>
                        ) : (
                            <StatusText tone="good">Terkendali</StatusText>
                        )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
                        <span>
                            Total:{' '}
                            <strong className="font-mono text-[15px] text-foreground tabular-nums">
                                {formatNumber(paghbtbStats.total)}
                            </strong>
                        </span>
                        <span>
                            Pakai SABU:{' '}
                            <strong className="font-mono text-foreground tabular-nums">
                                {formatNumber(paghbtbStats.antivenomGiven)}
                            </strong>
                        </span>
                        {paghbtbStats.sabuStock !== undefined && (
                            <span>
                                Stok SABU:{' '}
                                <strong className="font-mono text-foreground tabular-nums">
                                    {formatNumber(paghbtbStats.sabuStock)} vial
                                </strong>
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTab('paghbtb')}
                        >
                            Lihat Tab PAGHBTB
                        </Button>
                        <Button asChild variant="ghost" size="xs">
                            <Link href="/paghbtb">
                                Buka Modul
                                <ArrowRight className="size-3" aria-hidden />
                            </Link>
                        </Button>
                    </div>
                </div>
            )}

            {leptoStats && (
                <div className="surface flex flex-col justify-between gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--active)] text-[var(--accent)]">
                                <Droplets className="size-4" aria-hidden />
                            </span>
                            <div>
                                <h3 className="text-[13.5px] font-semibold text-foreground">
                                    Leptospirosis
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Register kasus, PE &amp; laporan mingguan
                                </p>
                            </div>
                        </div>
                        {leptoStats.klb > 0 ? (
                            <StatusText tone="bad">
                                Alert KLB: {formatNumber(leptoStats.klb)}
                            </StatusText>
                        ) : leptoStats.needAction > 0 ? (
                            <StatusText tone="warn">
                                {formatNumber(leptoStats.needAction)} antrean
                            </StatusText>
                        ) : (
                            <StatusText tone="good">Terkendali</StatusText>
                        )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
                        <span>
                            Total:{' '}
                            <strong className="font-mono text-[15px] text-foreground tabular-nums">
                                {formatNumber(leptoStats.total)}
                            </strong>
                        </span>
                        <span>
                            Konfirmasi:{' '}
                            <strong className="font-mono text-foreground tabular-nums">
                                {formatNumber(leptoStats.confirmed)}
                            </strong>
                        </span>
                        <span>
                            Meninggal:{' '}
                            <strong className="font-mono text-foreground tabular-nums">
                                {formatNumber(leptoStats.died)}
                            </strong>
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onOpenTab('lepto')}
                        >
                            Lihat Tab Lepto
                        </Button>
                        <Button asChild variant="ghost" size="xs">
                            <Link href="/lepto">
                                Buka Modul
                                <ArrowRight className="size-3" aria-hidden />
                            </Link>
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
