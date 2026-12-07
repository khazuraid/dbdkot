'use client';

import { Building2, Layers, Map as MapIcon, Radar } from 'lucide-react';
import type { ChoroplethScale } from '@/lib/geo/choropleth';
import type { KelurahanZone } from '@/lib/domain/map-data';
import { CASE_TYPE_LABEL } from '@/lib/domain/report-labels';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export function ChoroplethLegendCard({
    scale,
    isDark,
    zones,
    totalCasesInZones,
    casePointsCount,
    clusteredCount,
    facilitiesCount,
    showCases,
    onToggleCases,
    onlyClusters,
    onToggleOnlyClusters,
    showFacilities,
    onToggleFacilities,
    basemap,
    onChangeBasemap,
    selectedZoneId,
    onSelectZone,
}: {
    scale: ChoroplethScale;
    isDark: boolean;
    zones: KelurahanZone[];
    totalCasesInZones: number;
    casePointsCount: number;
    clusteredCount: number;
    facilitiesCount: number;
    showCases: boolean;
    onToggleCases: () => void;
    onlyClusters: boolean;
    onToggleOnlyClusters: () => void;
    showFacilities: boolean;
    onToggleFacilities: () => void;
    basemap: 'carto' | 'osm';
    onChangeBasemap: (next: 'carto' | 'osm') => void;
    selectedZoneId: string;
    onSelectZone: (zoneId: string) => void;
}) {
    const categoryCounts = new Map<string, number>();
    for (const z of zones) {
        for (const [k, v] of Object.entries(z.byCaseType ?? {})) {
            categoryCounts.set(k, (categoryCounts.get(k) ?? 0) + v);
        }
    }

    const activeCategories = Array.from(categoryCounts.entries())
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1]);

    const topZones = [...zones]
        .filter((z) => z.reportCount > 0)
        .sort((a, b) => b.reportCount - a.reportCount)
        .slice(0, 5);

    return (
        <aside
            aria-label="Legenda peta choropleth"
            className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
        >
            {/* Header */}
            <div>
                <h3 className="text-[14px] font-semibold tracking-tight text-foreground">
                    Legenda
                </h3>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                    Kepekatan warna wilayah = jumlah kasus
                </p>
            </div>

            {/* 7-step Choropleth Scale */}
            <ul className="space-y-1.5">
                {scale.steps.map((step) => {
                    const swatch = isDark ? step.colorDark : step.colorLight;
                    return (
                        <li
                            key={step.level}
                            className="flex items-center justify-between gap-2 text-[12px]"
                        >
                            <span className="inline-flex items-center gap-2 text-foreground">
                                <span
                                    aria-hidden
                                    className="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
                                    style={{ backgroundColor: swatch }}
                                />
                                <span>{step.label}</span>
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                {step.rangeLabel}
                            </span>
                        </li>
                    );
                })}
            </ul>

            <hr className="border-[var(--rule)]" />

            {/* Active Filter Category Breakdown */}
            <div className="space-y-2">
                <p className="text-[11.5px] font-medium text-muted-foreground">
                    Kategori sesuai filter aktif
                </p>
                {activeCategories.length === 0 ? (
                    <p className="text-[12px] text-muted-foreground">
                        Belum ada kasus pada wilayah &amp; filter aktif (
                        {formatNumber(totalCasesInZones)}).
                    </p>
                ) : (
                    <ul className="space-y-1">
                        {activeCategories.map(([key, count]) => (
                            <li
                                key={key}
                                className="flex items-center justify-between gap-2 text-[12px]"
                            >
                                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                    <span
                                        aria-hidden
                                        className="size-1.5 rounded-full bg-[var(--accent)]"
                                    />
                                    {CASE_TYPE_LABEL[
                                        key as keyof typeof CASE_TYPE_LABEL
                                    ] ?? key}
                                </span>
                                <span className="font-mono text-[11.5px] font-medium text-muted-foreground tabular-nums">
                                    {formatNumber(count)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}

                {topZones.length > 0 && (
                    <div className="pt-1.5">
                        <p className="mb-1 text-[11px] font-medium text-muted-foreground">
                            Kelurahan dengan kasus terbanyak
                        </p>
                        <ul className="space-y-0.5">
                            {topZones.map((z) => {
                                const isFocused = selectedZoneId === z.id;
                                return (
                                    <li key={z.id}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onSelectZone(
                                                    isFocused ? '' : z.id,
                                                )
                                            }
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 rounded-[6px] px-1.5 py-1 text-left text-[12px] transition-colors',
                                                isFocused
                                                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                    : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                            )}
                                        >
                                            <span className="truncate">
                                                • {z.name}
                                            </span>
                                            <span className="font-mono text-[11px] tabular-nums">
                                                {formatNumber(z.reportCount)}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}
            </div>

            <hr className="border-[var(--rule)]" />

            {/* Optional Surveillance Layers & Basemap */}
            <div className="space-y-2">
                <p className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
                    <Layers className="size-3.5" aria-hidden />
                    Lapisan Tambahan
                </p>

                <div className="flex flex-col gap-1.5">
                    <button
                        type="button"
                        onClick={onToggleCases}
                        aria-pressed={showCases}
                        className={cn(
                            'flex items-center justify-between rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[12px] transition-colors',
                            showCases
                                ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] font-medium text-foreground'
                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <Radar
                                className="size-3.5 text-[#e11d48]"
                                aria-hidden
                            />
                            Titik Kasus &amp; Klaster 100m
                        </span>
                        <span className="font-mono text-[11px] tabular-nums">
                            {formatNumber(casePointsCount)}
                        </span>
                    </button>

                    {showCases && clusteredCount > 0 && (
                        <button
                            type="button"
                            onClick={onToggleOnlyClusters}
                            aria-pressed={onlyClusters}
                            className={cn(
                                'flex items-center justify-between rounded-[var(--radius-control)] border px-2.5 py-1 text-[11.5px] transition-colors',
                                onlyClusters
                                    ? 'border-[#e11d48]/50 bg-[#e11d48]/10 font-medium text-[#e11d48]'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <span>Hanya Klaster 100m</span>
                            <span className="font-mono text-[11px] tabular-nums">
                                {formatNumber(clusteredCount)}
                            </span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onToggleFacilities}
                        aria-pressed={showFacilities}
                        className={cn(
                            'flex items-center justify-between rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[12px] transition-colors',
                            showFacilities
                                ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] font-medium text-foreground'
                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <Building2
                                className="size-3.5 text-[#0284c7]"
                                aria-hidden
                            />
                            Titik Faskes
                        </span>
                        <span className="font-mono text-[11px] tabular-nums">
                            {formatNumber(facilitiesCount)}
                        </span>
                    </button>
                </div>

                {/* Basemap toggle */}
                <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                        <MapIcon className="size-3.5" aria-hidden />
                        Peta Dasar
                    </span>
                    <div
                        role="group"
                        aria-label="Pilih gaya peta dasar"
                        className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-0.5 text-[11px]"
                    >
                        <button
                            type="button"
                            onClick={() => onChangeBasemap('carto')}
                            aria-pressed={basemap === 'carto'}
                            className={cn(
                                'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                basemap === 'carto'
                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Monokrom
                        </button>
                        <button
                            type="button"
                            onClick={() => onChangeBasemap('osm')}
                            aria-pressed={basemap === 'osm'}
                            className={cn(
                                'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                basemap === 'osm'
                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            OSM
                        </button>
                    </div>
                </div>
            </div>
        </aside>
    );
}
