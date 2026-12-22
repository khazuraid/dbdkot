'use client';

import {
    Activity,
    ArrowRight,
    PhoneCall,
    ShieldAlert,
    Syringe,
    X,
} from 'lucide-react';
import {
    PublicCaseMap,
    type PublicMapFocusMode,
    type PublicMapProgramLayer,
} from '@/components/landing/public-case-map';
import type {
    PublicCaseGeoPoint,
    PublicGhprGeoPoint,
    PublicKelurahanZone,
    PublicPaghbtbGeoPoint,
    PublicRabiesCenterPin,
} from '@/lib/domain/map-data';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    ABJ_ZONE_META,
    type MetricKey,
    type PublicPortalBranding,
    type PublicSurveillanceSummary,
} from './landing-content';

export function CommandHero({
    cases,
    ghprCases,
    paghbtbCases,
    rabiesCenterPins,
    zones,
    summary,
    branding,
    selectedMetric,
    onSelectMetric,
    mapLayer,
    onMapLayerChange,
}: {
    cases: PublicCaseGeoPoint[];
    ghprCases: PublicGhprGeoPoint[];
    paghbtbCases: PublicPaghbtbGeoPoint[];
    rabiesCenterPins: PublicRabiesCenterPin[];
    zones: PublicKelurahanZone[];
    summary: PublicSurveillanceSummary;
    branding: PublicPortalBranding;
    selectedMetric: MetricKey | null;
    onSelectMetric: (next: MetricKey | null) => void;
    mapLayer: PublicMapProgramLayer;
    onMapLayerChange: (layer: PublicMapProgramLayer) => void;
}) {
    const institutionName = branding.institutionName || 'Dinas Kesehatan Kota';
    const hotline = branding.emergencyHotline || '119';

    const dbdMetrics: readonly {
        key: MetricKey;
        label: string;
        value: number;
        hint: string;
        focusMode: PublicMapFocusMode;
        focusLabel: string;
        dotCls: string;
    }[] = [
        {
            key: 'total',
            label: 'DBD bulan ini',
            value: summary.totalThisMonth,
            hint: 'Laporan KDRS tervalidasi',
            focusMode: 'all',
            focusLabel: 'Semua sebaran kasus DBD',
            dotCls: 'bg-[var(--accent)]',
        },
        {
            key: 'pe',
            label: 'PE DBD selesai',
            value: summary.peCompleted,
            hint: 'Sorot kasus sporadis',
            focusMode: 'sporadic',
            focusLabel: 'Kasus sporadis',
            dotCls: 'bg-[var(--info)]',
        },
        {
            key: 'fogging',
            label: 'Fogging aktif',
            value: summary.foggingActive,
            hint: 'Sorot klaster radius 100 m',
            focusMode: 'cluster',
            focusLabel: 'Klaster radius 100 m',
            dotCls: 'bg-[var(--warning)]',
        },
        {
            key: 'closed',
            label: 'DBD tuntas',
            value: summary.closedCases,
            hint: 'Siklus pemantauan selesai',
            focusMode: 'all',
            focusLabel: 'Semua sebaran kasus DBD',
            dotCls: 'bg-[var(--positive)]',
        },
    ];

    const activeMetric =
        dbdMetrics.find((m) => m.key === selectedMetric) ?? null;
    const activeFocusMode: PublicMapFocusMode =
        activeMetric?.focusMode ?? 'all';

    const abj = summary.abjSummary;
    const abjZone = abj?.zone ?? 'NO_DATA';
    const abjMeta = ABJ_ZONE_META[abjZone];
    const abjPct = abj?.abjPercent ?? null;

    const ghpr = summary.ghprSummary ?? {
        totalThisMonth: 0,
        varGivenCount: 0,
        sarGivenCount: 0,
        kat3Count: 0,
        observingOrCompleted: 0,
        topKecamatan: [],
        rabiesCenters: [],
    };

    const paghbtb = summary.paghbtbSummary ?? {
        totalThisMonth: 0,
        hewanBerbisaCount: 0,
        tumbuhanBeracunCount: 0,
        antivenomGivenCount: 0,
        severeCount: 0,
        topKecamatan: [],
    };

    const programOptions: readonly {
        id: PublicMapProgramLayer;
        label: string;
    }[] = [
        { id: 'all', label: 'Semua' },
        { id: 'dbd', label: 'DBD' },
        { id: 'ghpr', label: 'GHPR' },
        { id: 'paghbtb', label: 'PAGHBTB' },
    ];

    return (
        <section
            id="peta"
            className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--surface)]"
        >
            <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-9">
                {/* Compact Command Header Strip */}
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                    <div className="max-w-3xl min-w-0">
                        <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--ground)] px-3 py-1 text-[12px] font-medium text-muted-foreground">
                            <span
                                aria-hidden
                                className="size-2 shrink-0 rounded-full bg-[var(--positive)]"
                            />
                            <span
                                title={`${institutionName} · Surveilans Aktif`}
                                className="truncate"
                            >
                                {institutionName} · Surveilans Aktif
                            </span>
                        </div>

                        <h1 className="mt-3 text-[24px] leading-[1.14] font-semibold tracking-[-0.025em] text-balance text-foreground sm:text-[30px] lg:text-[34px]">
                            Pantau sebaran DBD, GHPR, dan PAGHBTB secara
                            real-time.
                        </h1>

                        <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">
                            Situasi vektor demam berdarah, Angka Bebas Jentik,
                            gigitan rabies, serta kasus hewan berbisa dan
                            tumbuhan beracun lintas fasilitas kesehatan.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
                        <div
                            role="group"
                            aria-label="Fokus program surveilans"
                            className="inline-flex max-w-full overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-1"
                        >
                            {programOptions.map((opt) => {
                                const isActive = mapLayer === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        aria-pressed={isActive}
                                        onClick={() => {
                                            onMapLayerChange(opt.id);
                                            if (
                                                opt.id !== 'dbd' &&
                                                opt.id !== 'all'
                                            ) {
                                                onSelectMetric(null);
                                            }
                                        }}
                                        className={cn(
                                            'h-8 shrink-0 cursor-pointer rounded-[6px] px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors',
                                            isActive
                                                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>

                        <a
                            href="#darurat"
                            data-variant="outline"
                            className="cta-emergency inline-flex h-10 max-w-full shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--negative)]"
                        >
                            <PhoneCall
                                className="cta-phone size-3.5 shrink-0"
                                aria-hidden
                            />
                            <span className="truncate">Darurat {hotline}</span>
                        </a>
                    </div>
                </div>

                {/* Asymmetric Command Stage: Map dominates (8-col), Mobile puts Map first */}
                <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
                    {/* Interactive Map Stage */}
                    <div className="order-1 min-w-0 lg:order-2 lg:col-span-8">
                        <div className="h-[430px] sm:h-[470px] lg:h-[540px]">
                            <PublicCaseMap
                                cases={cases}
                                ghprCases={ghprCases}
                                paghbtbCases={paghbtbCases}
                                rabiesCenterPins={rabiesCenterPins}
                                zones={zones}
                                fill
                                focusMode={activeFocusMode}
                                focusLabel={activeMetric?.focusLabel}
                                onResetFocus={() => {
                                    onSelectMetric(null);
                                    onMapLayerChange('all');
                                }}
                                programLayer={mapLayer}
                                onProgramLayerChange={(layer) => {
                                    onMapLayerChange(layer);
                                    if (layer !== 'dbd') {
                                        onSelectMetric(null);
                                    }
                                }}
                            />
                        </div>
                    </div>

                    {/* Adaptive Telemetry KPI Rail */}
                    <div className="hero-settle order-2 flex min-w-0 flex-col justify-between gap-3 lg:order-1 lg:col-span-4">
                        {mapLayer === 'ghpr' ? (
                            <div className="flex h-full flex-col justify-between gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                        <Syringe
                                            className="size-3.5 text-[var(--warning)]"
                                            aria-hidden
                                        />
                                        Telemetri GHPR (Rabies)
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => onMapLayerChange('all')}
                                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--active)]"
                                    >
                                        <X className="size-3" aria-hidden />
                                        Semua layer
                                    </button>
                                </div>

                                <dl className="grid flex-1 grid-cols-2 gap-2.5">
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            GHPR bulan ini
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(ghpr.totalThisMonth)}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            Kasus terlapor faskes
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Vaksinasi VAR
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(ghpr.varGivenCount)}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            {formatNumber(ghpr.sarGivenCount)}{' '}
                                            kasus menerima SAR
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Risiko tinggi Kat. III
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(ghpr.kat3Count)}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            Prioritas VAR + SAR segera
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Rabies Center aktif
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                ghpr.rabiesCenters.length,
                                            )}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            {formatNumber(
                                                ghpr.observingOrCompleted,
                                            )}{' '}
                                            observasi / tuntas
                                        </span>
                                    </div>
                                </dl>

                                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-4 py-3 text-[12.5px]">
                                    <span className="text-muted-foreground">
                                        Lihat daftar kontak &amp; lokasi faskes
                                    </span>
                                    <a
                                        href="#direktori-rabies"
                                        className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                                    >
                                        Direktori
                                        <ArrowRight
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                    </a>
                                </div>
                            </div>
                        ) : mapLayer === 'paghbtb' ? (
                            <div className="flex h-full flex-col justify-between gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                        <ShieldAlert
                                            className="size-3.5 text-[#7c3aed] dark:text-[#a78bfa]"
                                            aria-hidden
                                        />
                                        Telemetri PAGHBTB
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => onMapLayerChange('all')}
                                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--active)]"
                                    >
                                        <X className="size-3" aria-hidden />
                                        Semua layer
                                    </button>
                                </div>

                                <dl className="grid flex-1 grid-cols-2 gap-2.5">
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            PAGHBTB bulan ini
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.totalThisMonth,
                                            )}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            Kasus aktif terlapor
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Hewan berbisa
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.hewanBerbisaCount,
                                            )}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            Gigitan / sengatan berbisa
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Tumbuhan / jamur
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.tumbuhanBeracunCount,
                                            )}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            Keracunan flora / jamur
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4">
                                        <dt className="text-[12px] font-medium text-muted-foreground">
                                            Pemberian Antivenom
                                        </dt>
                                        <dd
                                            data-numeric
                                            className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.antivenomGivenCount,
                                            )}
                                        </dd>
                                        <span className="mt-2 text-[11.5px] text-muted-foreground">
                                            {formatNumber(paghbtb.severeCount)}{' '}
                                            peringatan kasus berat
                                        </span>
                                    </div>
                                </dl>

                                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] px-4 py-3 text-[12.5px]">
                                    <span className="text-muted-foreground">
                                        Ringkasan agen &amp; pertolongan awal
                                    </span>
                                    <a
                                        href="#ringkasan-paghbtb"
                                        className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                                    >
                                        Detail
                                        <ArrowRight
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                    </a>
                                </div>
                            </div>
                        ) : (
                            <div className="flex h-full flex-col justify-between gap-3">
                                <div className="flex min-h-7 items-center justify-between gap-2">
                                    <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                        <Activity
                                            className="size-3.5 text-[var(--accent)]"
                                            aria-hidden
                                        />
                                        Ringkasan DBD · klik untuk sorot peta
                                    </p>
                                    {selectedMetric || mapLayer !== 'all' ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onSelectMetric(null);
                                                onMapLayerChange('all');
                                            }}
                                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--active)]"
                                        >
                                            <X className="size-3" aria-hidden />
                                            Reset
                                        </button>
                                    ) : null}
                                </div>

                                <dl className="grid flex-1 grid-cols-2 gap-2.5">
                                    {dbdMetrics.map((m) => {
                                        const active = selectedMetric === m.key;
                                        return (
                                            <div
                                                key={m.key}
                                                className="min-w-0"
                                            >
                                                <button
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() => {
                                                        const next =
                                                            selectedMetric ===
                                                            m.key
                                                                ? null
                                                                : m.key;
                                                        onSelectMetric(next);
                                                        onMapLayerChange(
                                                            next
                                                                ? 'dbd'
                                                                : 'all',
                                                        );
                                                    }}
                                                    className={cn(
                                                        'kpi-tile relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[var(--radius-card)] border p-3.5 text-left focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none sm:p-4',
                                                        active
                                                            ? 'border-[var(--accent)] bg-[var(--active)]'
                                                            : 'border-[var(--border)] bg-[var(--ground)] hover:bg-[var(--raised)]/65',
                                                    )}
                                                >
                                                    <span
                                                        aria-hidden
                                                        className="kpi-tile-bar absolute inset-x-0 top-0 h-0.5 bg-[var(--accent)]"
                                                    />
                                                    <dt className="flex w-full items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                                                        <span
                                                            aria-hidden
                                                            className={cn(
                                                                'kpi-tile-dot size-1.5 shrink-0 rounded-full',
                                                                m.dotCls,
                                                            )}
                                                        />
                                                        <span className="truncate">
                                                            {m.label}
                                                        </span>
                                                    </dt>
                                                    <dd
                                                        data-numeric
                                                        className="mt-2 font-mono text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums sm:text-[28px]"
                                                    >
                                                        {formatNumber(m.value)}
                                                    </dd>
                                                    <span className="mt-2 line-clamp-1 text-[11.5px] text-muted-foreground">
                                                        {m.hint}
                                                    </span>
                                                </button>
                                            </div>
                                        );
                                    })}
                                </dl>

                                {/* Flat 3-Program Cross-Index Strip */}
                                <div className="grid grid-cols-3 divide-x divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)]">
                                    <a
                                        href="#indeks-abj"
                                        className="flex min-w-0 flex-col justify-between p-3 text-left transition-colors hover:bg-[var(--raised)]/60"
                                    >
                                        <span className="truncate text-[11px] font-medium text-muted-foreground">
                                            ABJ SILANTOR
                                        </span>
                                        <span
                                            data-numeric
                                            className="mt-1 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                        >
                                            {abjPct !== null
                                                ? `${abjPct.toFixed(1)}%`
                                                : '—'}
                                        </span>
                                        <span
                                            className={cn(
                                                'mt-1 inline-flex w-fit max-w-full truncate rounded-full border px-1.5 py-0.5 text-[10px] font-medium',
                                                abjMeta.badgeCls,
                                            )}
                                        >
                                            {abjZone === 'NO_DATA'
                                                ? 'Belum ada'
                                                : abjZone}
                                        </span>
                                    </a>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            onSelectMetric(null);
                                            onMapLayerChange('ghpr');
                                        }}
                                        className="flex min-w-0 cursor-pointer flex-col justify-between p-3 text-left transition-colors hover:bg-[var(--raised)]/60"
                                    >
                                        <span className="truncate text-[11px] font-medium text-muted-foreground">
                                            GHPR Rabies
                                        </span>
                                        <span
                                            data-numeric
                                            className="mt-1 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                        >
                                            {formatNumber(ghpr.totalThisMonth)}
                                        </span>
                                        <span className="mt-1 truncate text-[10.5px] font-medium text-[var(--accent)]">
                                            Sorot peta →
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            onSelectMetric(null);
                                            onMapLayerChange('paghbtb');
                                        }}
                                        className="flex min-w-0 cursor-pointer flex-col justify-between p-3 text-left transition-colors hover:bg-[var(--raised)]/60"
                                    >
                                        <span className="truncate text-[11px] font-medium text-muted-foreground">
                                            PAGHBTB
                                        </span>
                                        <span
                                            data-numeric
                                            className="mt-1 font-mono text-[16px] font-semibold text-foreground tabular-nums"
                                        >
                                            {formatNumber(
                                                paghbtb.totalThisMonth,
                                            )}
                                        </span>
                                        <span className="mt-1 truncate text-[10.5px] font-medium text-[var(--accent)]">
                                            Sorot peta →
                                        </span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
