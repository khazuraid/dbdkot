'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import '@/app/map.css';
import type { GeoJsonObject } from 'geojson';
import { Layers, Map as MapIcon, Table2, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { StatusText } from '@/components/shell/status-text';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import { Button } from '@/components/ui/button';
import type { AbjZoneOrEmpty } from '@/lib/abj-calculator';
import type { AbjMapZone } from '@/lib/domain/abj';
import { ABJ_ZONE_LABEL, ABJ_ZONE_TONE } from '@/lib/domain/abj-labels';
import { formatNumber } from '@/lib/format';
import {
    ABJ_CHOROPLETH_TIERS,
    getAbjZoneStyle,
} from '@/lib/geo/abj-choropleth';
import { escapeHtml } from '@/lib/security';
import { cn } from '@/lib/utils';

const DEFAULT_CENTER: [number, number] = [-6.72, 108.55];
const DEFAULT_ZOOM = 12;

export function AbjChoroplethMap({
    zones,
    height = 460,
}: {
    zones: AbjMapZone[];
    height?: number;
}) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
    const [zoneFilter, setZoneFilter] = useState<AbjZoneOrEmpty | 'ALL'>('ALL');
    const [selectedZone, setSelectedZone] = useState<AbjMapZone | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layersByIdRef = useRef<
        Map<string, { layer: L.GeoJSON; zone: AbjMapZone }>
    >(new Map());

    const filteredZones = useMemo(() => {
        if (zoneFilter === 'ALL') return zones;
        return zones.filter((z) => z.zone === zoneFilter);
    }, [zones, zoneFilter]);

    const mappedCount = useMemo(
        () => zones.filter((z) => Boolean(z.boundaryGeojson)).length,
        [zones],
    );

    const tierCounts = useMemo(() => {
        const counts: Record<AbjZoneOrEmpty, number> = {
            AMAN: 0,
            WASPADA: 0,
            RAWAN: 0,
            NO_DATA: 0,
        };
        for (const z of zones) counts[z.zone] += 1;
        return counts;
    }, [zones]);

    useEffect(() => {
        if (viewMode !== 'map') return;
        const el = containerRef.current;
        if (!el) return;

        if (mapRef.current) {
            try {
                mapRef.current.remove();
            } catch {}
            mapRef.current = null;
        }
        if ((el as unknown as { _leaflet_id?: unknown })._leaflet_id) {
            delete (el as unknown as { _leaflet_id?: unknown })._leaflet_id;
        }

        const map = L.map(el, {
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            zoomControl: true,
            scrollWheelZoom: false,
            attributionControl: true,
        });
        mapRef.current = map;

        L.tileLayer('/api/tiles/{z}/{x}/{y}', {
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 19,
        }).addTo(map);

        const group = L.featureGroup();
        const layerMap = new Map<
            string,
            { layer: L.GeoJSON; zone: AbjMapZone }
        >();

        for (const z of filteredZones) {
            if (!z.boundaryGeojson) continue;
            const style = getAbjZoneStyle(z.zone, isDark);

            try {
                const layer = L.geoJSON(
                    z.boundaryGeojson as unknown as GeoJsonObject,
                    {
                        style: () => ({
                            color: style.strokeColor,
                            weight: 1.4,
                            fillColor: style.fillColor,
                            fillOpacity: style.fillOpacity,
                        }),
                    },
                );

                const abjText =
                    z.abj !== null ? `${z.abj.toFixed(1)}%` : 'Belum ada data';
                const tooltipHtml = `
                    <div style="font-size:12px;line-height:1.4;min-width:170px">
                        <div style="font-weight:600">${escapeHtml(z.kelurahanName)}</div>
                        <div style="opacity:0.75;font-size:11px">Kec. ${escapeHtml(z.kecamatan)}</div>
                        <div style="margin-top:4px;font-family:monospace">
                            <strong>ABJ: ${escapeHtml(abjText)}</strong>
                            ${z.hi !== null ? ` · HI ${z.hi.toFixed(1)}%` : ''}
                        </div>
                        <div style="font-size:11px;margin-top:2px">
                            ${z.housesInspected > 0 ? `${z.housesFree}/${z.housesInspected} rumah bebas` : 'Belum lapor periode ini'}
                            ${z.dbdCaseCount > 0 ? ` · ${z.dbdCaseCount} kasus DBD` : ''}
                        </div>
                    </div>
                `;

                layer.bindTooltip(tooltipHtml, {
                    sticky: true,
                    direction: 'top',
                });

                layer.on('click', () => {
                    setSelectedZone(z);
                });

                layer.addTo(group);
                layerMap.set(z.kelurahanId, { layer, zone: z });
            } catch {
                // Skip invalid GeoJSON silently
            }
        }

        layersByIdRef.current = layerMap;
        group.addTo(map);
        const bounds = group.getBounds();
        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
        }

        return () => {
            layersByIdRef.current.clear();
            if (mapRef.current) {
                try {
                    mapRef.current.remove();
                } catch {}
                mapRef.current = null;
            }
            if (
                el &&
                (el as unknown as { _leaflet_id?: unknown })._leaflet_id
            ) {
                delete (el as unknown as { _leaflet_id?: unknown })._leaflet_id;
            }
        };
    }, [filteredZones, isDark, viewMode]);

    useEffect(() => {
        for (const [id, entry] of layersByIdRef.current.entries()) {
            const style = getAbjZoneStyle(entry.zone.zone, isDark);
            const isSelected = selectedZone?.kelurahanId === id;
            entry.layer.setStyle({
                color: style.strokeColor,
                weight: isSelected ? 2.8 : 1.4,
                fillColor: style.fillColor,
                fillOpacity: style.fillOpacity,
            });
            if (isSelected) {
                entry.layer.bringToFront();
            }
        }
    }, [selectedZone?.kelurahanId, isDark]);

    return (
        <div className="space-y-3">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setZoneFilter('ALL')}
                        className={cn(
                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-medium transition-colors',
                            zoneFilter === 'ALL'
                                ? 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Layers className="size-3.5" />
                        Semua ({zones.length})
                    </button>
                    {ABJ_CHOROPLETH_TIERS.map((tier) => (
                        <button
                            key={tier.zone}
                            type="button"
                            onClick={() =>
                                setZoneFilter(
                                    zoneFilter === tier.zone
                                        ? 'ALL'
                                        : tier.zone,
                                )
                            }
                            className={cn(
                                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-medium transition-colors',
                                zoneFilter === tier.zone
                                    ? 'border-[var(--accent)] bg-[var(--active)] text-foreground'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <span
                                aria-hidden
                                className="size-2.5 rounded-full"
                                style={{
                                    backgroundColor: isDark
                                        ? tier.fillDark
                                        : tier.fillLight,
                                }}
                            />
                            <span>{tier.label}</span>
                            <span className="font-mono text-[11px] tabular-nums opacity-75">
                                ({tierCounts[tier.zone]})
                            </span>
                        </button>
                    ))}
                </div>

                <div className="inline-flex items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-0.5">
                    <button
                        type="button"
                        onClick={() => setViewMode('map')}
                        className={cn(
                            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors',
                            viewMode === 'map'
                                ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <MapIcon className="size-3.5" />
                        Peta
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={cn(
                            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors',
                            viewMode === 'table'
                                ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Table2 className="size-3.5" />
                        Tabel Zona
                    </button>
                </div>
            </div>

            {viewMode === 'map' ? (
                <div className="relative isolate z-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)]">
                    <div
                        ref={containerRef}
                        className="map-basemap-positron w-full bg-[#eef2f6] dark:bg-[#0f172a]"
                        style={{ height }}
                    />

                    {/* Floating Legend */}
                    <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] max-w-[240px] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-sm backdrop-blur-sm">
                        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Zonasi ABJ (Baku Mutu ≥ 95%)
                        </p>
                        <ul className="mt-2 space-y-1.5 text-[11.5px]">
                            {ABJ_CHOROPLETH_TIERS.map((tier) => (
                                <li
                                    key={tier.zone}
                                    className="flex items-center justify-between gap-2"
                                >
                                    <span className="flex items-center gap-1.5 text-foreground">
                                        <span
                                            className="size-2.5 shrink-0 rounded-xs"
                                            style={{
                                                backgroundColor: isDark
                                                    ? tier.fillDark
                                                    : tier.fillLight,
                                            }}
                                        />
                                        {tier.label}
                                    </span>
                                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                        {tier.rangeLabel}
                                    </span>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-2 border-t border-[var(--rule)] pt-1.5 text-[11px] text-muted-foreground">
                            {mappedCount} dari {zones.length} kelurahan memiliki
                            batas poligon.
                        </p>
                    </div>

                    {/* Selected Kelurahan Detail Drawer */}
                    {selectedZone ? (
                        <div className="pointer-events-auto absolute top-3 right-3 z-[400] w-[280px] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]/96 p-3.5 shadow-md backdrop-blur-sm">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="truncate text-[14px] font-semibold text-foreground">
                                        Kel. {selectedZone.kelurahanName}
                                    </p>
                                    <p className="truncate text-[12px] text-muted-foreground">
                                        Kec. {selectedZone.kecamatan}
                                        {selectedZone.puskesmasName
                                            ? ` · ${selectedZone.puskesmasName}`
                                            : ''}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => setSelectedZone(null)}
                                    aria-label="Tutup detail kelurahan"
                                >
                                    <X className="size-3.5" />
                                </Button>
                            </div>

                            <div className="mt-3 flex items-center justify-between">
                                <span className="font-mono text-[24px] font-semibold tabular-nums">
                                    {selectedZone.abj !== null
                                        ? `${selectedZone.abj.toFixed(1)}%`
                                        : '—'}
                                </span>
                                <StatusText
                                    tone={ABJ_ZONE_TONE[selectedZone.zone]}
                                >
                                    {ABJ_ZONE_LABEL[selectedZone.zone]}
                                </StatusText>
                            </div>

                            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--rule)] pt-2.5 text-[11.5px]">
                                <div>
                                    <dt className="text-muted-foreground">
                                        HI
                                    </dt>
                                    <dd className="font-mono font-medium tabular-nums">
                                        {selectedZone.hi !== null
                                            ? `${selectedZone.hi.toFixed(1)}%`
                                            : '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        CI
                                    </dt>
                                    <dd className="font-mono font-medium tabular-nums">
                                        {selectedZone.ci !== null
                                            ? `${selectedZone.ci.toFixed(1)}%`
                                            : '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        BI
                                    </dt>
                                    <dd className="font-mono font-medium tabular-nums">
                                        {selectedZone.bi !== null
                                            ? `${selectedZone.bi.toFixed(1)}%`
                                            : '—'}
                                    </dd>
                                </div>
                            </dl>

                            <div className="mt-2.5 space-y-1 border-t border-[var(--rule)] pt-2 text-[12px] text-muted-foreground">
                                <p>
                                    Rumah bebas/diperiksa:{' '}
                                    <strong className="font-mono text-foreground tabular-nums">
                                        {formatNumber(selectedZone.housesFree)}/
                                        {formatNumber(
                                            selectedZone.housesInspected,
                                        )}
                                    </strong>
                                </p>
                                <p>
                                    Laporan survei:{' '}
                                    <strong className="font-mono text-foreground tabular-nums">
                                        {selectedZone.surveyCount}
                                    </strong>{' '}
                                    ({selectedZone.verifiedCount} terverifikasi)
                                </p>
                                <p>
                                    Kasus DBD periode sama:{' '}
                                    <strong className="font-mono text-foreground tabular-nums">
                                        {formatNumber(
                                            selectedZone.dbdCaseCount,
                                        )}
                                    </strong>
                                </p>
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : (
                <TanStackDataTable
                    rows={filteredZones}
                    getRowId={(z) => z.kelurahanId}
                    compact
                    searchable={filteredZones.length > 8}
                    searchPlaceholder="Cari kelurahan, kecamatan, puskesmas…"
                    minWidth={860}
                    empty="Tidak ada kelurahan pada filter zona ini."
                    columns={[
                        {
                            key: 'kelurahan',
                            header: 'Kelurahan',
                            className: 'font-medium text-foreground',
                            sortBy: (z) => z.kelurahanName,
                            cell: (z) => z.kelurahanName,
                        },
                        {
                            key: 'kecamatan',
                            header: 'Kecamatan',
                            className: 'text-muted-foreground',
                            sortBy: (z) => z.kecamatan,
                            cell: (z) => z.kecamatan,
                        },
                        {
                            key: 'puskesmas',
                            header: 'Puskesmas',
                            className: 'text-muted-foreground',
                            sortBy: (z) => z.puskesmasName ?? '',
                            cell: (z) => z.puskesmasName ?? '—',
                        },
                        {
                            key: 'surveyCount',
                            header: 'Survei',
                            align: 'right',
                            className: 'font-mono',
                            sortBy: (z) => z.surveyCount,
                            cell: (z) => z.surveyCount,
                        },
                        {
                            key: 'houses',
                            header: 'Rumah',
                            align: 'right',
                            className: 'font-mono',
                            sortBy: (z) => z.housesInspected,
                            cell: (z) => formatNumber(z.housesInspected),
                        },
                        {
                            key: 'abj',
                            header: 'ABJ %',
                            align: 'right',
                            className: 'font-mono font-semibold',
                            sortBy: (z) => z.abj,
                            cell: (z) =>
                                z.abj !== null ? `${z.abj.toFixed(1)}%` : '—',
                        },
                        {
                            key: 'hi',
                            header: 'HI %',
                            align: 'right',
                            className: 'font-mono',
                            sortBy: (z) => z.hi,
                            cell: (z) =>
                                z.hi !== null ? `${z.hi.toFixed(1)}%` : '—',
                        },
                        {
                            key: 'ci',
                            header: 'CI %',
                            align: 'right',
                            className: 'font-mono',
                            sortBy: (z) => z.ci,
                            cell: (z) =>
                                z.ci !== null ? `${z.ci.toFixed(1)}%` : '—',
                        },
                        {
                            key: 'dbdCaseCount',
                            header: 'Kasus DBD',
                            align: 'right',
                            className: 'font-mono',
                            sortBy: (z) => z.dbdCaseCount,
                            cell: (z) => formatNumber(z.dbdCaseCount),
                        },
                        {
                            key: 'zone',
                            header: 'Status Zona',
                            sortBy: (z) => ABJ_ZONE_LABEL[z.zone],
                            cell: (z) => (
                                <StatusText tone={ABJ_ZONE_TONE[z.zone]}>
                                    {ABJ_ZONE_LABEL[z.zone]}
                                </StatusText>
                            ),
                        },
                    ]}
                />
            )}
        </div>
    );
}
