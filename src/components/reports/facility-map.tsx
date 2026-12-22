'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import '@/app/map.css';
import Link from 'next/link';
import type { GeoJsonObject } from 'geojson';
import { useTheme } from 'next-themes';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
    Building2,
    Crosshair,
    Info,
    Layers,
    LocateFixed,
    MapPin,
    Radar,
    SlidersHorizontal,
    Table2,
    X,
} from 'lucide-react';
import { SpringSheet } from '@/components/ui/drawer';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import type {
    CaseGeoPoint,
    FacilityPoint,
    KelurahanZone,
} from '@/lib/domain/map-data';
import {
    CASE_TYPE_LABEL,
    STATUS_LABEL,
    type ReportStatus,
} from '@/lib/domain/report-labels';
import { computeBoundaryBounds } from '@/lib/geo/boundary-schema';
import {
    buildChoroplethScale,
    getChoroplethBucket,
} from '@/lib/geo/choropleth';
import { formatNumber } from '@/lib/format';
import { escapeHtml } from '@/lib/security';
import { cn } from '@/lib/utils';
import { ChoroplethLegendCard } from './choropleth-legend-card';

const TYPE_META: Record<string, { label: string; color: string; hex: string }> =
    {
        RUMAH_SAKIT: {
            label: 'Rumah Sakit',
            color: 'var(--viz-1)',
            hex: '#0284c7',
        },
        PUSKESMAS: {
            label: 'Puskesmas',
            color: 'var(--viz-2)',
            hex: '#0d9488',
        },
        DINAS_KESEHATAN: {
            label: 'Dinas Kesehatan',
            color: 'var(--viz-3)',
            hex: '#059669',
        },
    };

const PROGRAM_META: Record<
    'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    { label: string; hex: string }
> = {
    DBD: { label: 'DBD', hex: '#0284c7' },
    GHPR: { label: 'GHPR', hex: '#d97706' },
    PAGHBTB: { label: 'PAGHBTB', hex: '#e11d48' },
    LEPTO: { label: 'Lepto', hex: '#0d9488' },
};

const DEFAULT_CENTER: [number, number] = [-6.72, 108.55];
const DEFAULT_ZOOM = 12;

export default function FacilityMap({
    points,
    zones = [],
    cases = [],
    height = 380,
    layout = 'compact',
    selectedCaseId,
    onSelectCase,
    unmappedBoundaryCount = 0,
    canManageBoundaries = false,
}: {
    points: FacilityPoint[];
    zones?: KelurahanZone[];
    cases?: CaseGeoPoint[];
    height?: number | string;
    layout?: 'nar' | 'compact';
    selectedCaseId?: string | null;
    onSelectCase?: (caseId: string) => void;
    unmappedBoundaryCount?: number;
    canManageBoundaries?: boolean;
}) {
    const isNar = layout === 'nar';
    const reduce = Boolean(useReducedMotion());
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    const [view, setView] = useState<'map' | 'table'>('map');
    const [tableTab, setTableTab] = useState<'faskes' | 'zona' | 'klaster'>(
        isNar && zones.length > 0 ? 'zona' : 'faskes',
    );
    const [basemap, setBasemap] = useState<'carto' | 'osm'>('carto');
    const [showFacilities, setShowFacilities] = useState(!isNar);
    const [showCases, setShowCases] = useState(
        isNar ? zones.length === 0 : true,
    );
    const [onlyClusters, setOnlyClusters] = useState(false);
    const [programFilter, setProgramFilter] = useState<
        'ALL' | 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO'
    >('ALL');
    const [showZones, setShowZones] = useState(zones.length > 0);
    const [selectedZoneId, setSelectedZoneId] = useState('');
    const [filterSheetOpen, setFilterSheetOpen] = useState(false);
    const [activeCase, setActiveCase] = useState<CaseGeoPoint | null>(null);
    const [popoverAnchor, setPopoverAnchor] = useState<{
        x: number;
        y: number;
        w: number;
        h: number;
    } | null>(null);
    const [locating, setLocating] = useState(false);

    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileLayerRef = useRef<L.TileLayer | null>(null);
    const layerGroupsRef = useRef<{
        zones: L.LayerGroup;
        facilities: L.LayerGroup;
        rings: L.LayerGroup;
        cases: L.LayerGroup | null;
    } | null>(null);

    const max = useMemo(() => Math.max(...points.map((p) => p.n), 1), [points]);

    const choroplethScale = useMemo(
        () => buildChoroplethScale(zones.map((z) => z.reportCount)),
        [zones],
    );

    const totalCasesInZones = useMemo(
        () => zones.reduce((sum, z) => sum + z.reportCount, 0),
        [zones],
    );

    const zonesWithCasesCount = useMemo(
        () => zones.filter((z) => z.reportCount > 0).length,
        [zones],
    );

    const availablePrograms = useMemo(() => {
        const set = new Set<'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO'>();
        for (const c of cases) {
            if (c.program) set.add(c.program);
        }
        return Array.from(set);
    }, [cases]);

    const visibleCases = useMemo(() => {
        let base = cases;
        if (programFilter !== 'ALL') {
            base = base.filter((c) => (c.program ?? 'DBD') === programFilter);
        }
        if (onlyClusters) {
            base = base.filter((c) => Boolean(c.clusterId));
        }
        return base;
    }, [cases, onlyClusters, programFilter]);

    const clusteredCasesCount = useMemo(
        () => cases.filter((c) => Boolean(c.clusterId)).length,
        [cases],
    );

    const clusterSiblings = useMemo(() => {
        if (!activeCase?.clusterId) return [];
        return cases.filter((c) => c.clusterId === activeCase.clusterId);
    }, [activeCase, cases]);

    const activeFilterCount =
        (showFacilities ? 0 : 1) +
        (showCases ? 0 : 1) +
        (onlyClusters ? 1 : 0) +
        (zones.length > 0 && !showZones ? 1 : 0) +
        (selectedZoneId ? 1 : 0);

    const openCasePopover = useCallback(
        (c: CaseGeoPoint) => {
            setActiveCase(c);
            onSelectCase?.(c.id);
            const map = mapRef.current;
            if (map) {
                const pt = map.latLngToContainerPoint([c.lat, c.lng]);
                const sz = map.getSize();
                setPopoverAnchor({ x: pt.x, y: pt.y, w: sz.x, h: sz.y });
            }
        },
        [onSelectCase],
    );

    // Sync external selectedCaseId (from queue drawer) to map focus
    useEffect(() => {
        if (!selectedCaseId || view !== 'map') return;
        const found = cases.find((c) => c.id === selectedCaseId);
        if (!found) return;
        const map = mapRef.current;
        if (!map) return;
        map.setView([found.lat, found.lng], Math.max(map.getZoom(), 15), {
            animate: !reduce,
            duration: 0.25,
        });
        setActiveCase(found);
        const pt = map.latLngToContainerPoint([found.lat, found.lng]);
        const sz = map.getSize();
        setPopoverAnchor({ x: pt.x, y: pt.y, w: sz.x, h: sz.y });
    }, [selectedCaseId, cases, view, reduce]);

    const countsByType = useMemo(() => {
        const counts = new Map<string, number>();
        for (const p of points) {
            counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
        }
        return Object.entries(TYPE_META).map(([type, meta]) => ({
            type,
            ...meta,
            count: counts.get(type) ?? 0,
        }));
    }, [points]);

    // Initialize native Leaflet map when view === 'map'
    useEffect(() => {
        if (view !== 'map') return;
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
            zoomControl: false,
            scrollWheelZoom: false,
        });
        mapRef.current = map;

        L.control.zoom({ position: 'bottomright' }).addTo(map);

        const zonesGroup = L.layerGroup().addTo(map);
        const ringsGroup = L.layerGroup().addTo(map);
        const facilitiesGroup = L.layerGroup().addTo(map);

        layerGroupsRef.current = {
            zones: zonesGroup,
            facilities: facilitiesGroup,
            rings: ringsGroup,
            cases: null,
        };

        return () => {
            tileLayerRef.current = null;
            if (mapRef.current) {
                try {
                    mapRef.current.remove();
                } catch {}
                mapRef.current = null;
            }
            layerGroupsRef.current = null;
            if (el && (el as unknown as { _leaflet_id?: unknown })._leaflet_id) {
                delete (el as unknown as { _leaflet_id?: unknown })._leaflet_id;
            }
        };
    }, [view]);

    // Initialize tile layer once over our API-key-free OSM proxy; monochrome
    // Positron vs full-color OSM styling switches instantaneously via CSS.
    useEffect(() => {
        if (view !== 'map') return;
        const map = mapRef.current;
        if (!map || tileLayerRef.current) return;

        const layer = L.tileLayer('/api/tiles/{z}/{x}/{y}', {
            maxZoom: 19,
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        });
        layer.addTo(map);
        layer.bringToBack();
        tileLayerRef.current = layer;
    }, [view]);

    // Sync layers & auto-fit bounds
    useEffect(() => {
        if (view !== 'map') return;
        const map = mapRef.current;
        const groups = layerGroupsRef.current;
        if (!map || !groups) return;

        // 1. Choropleth Kelurahan Polygons
        groups.zones.clearLayers();
        if (showZones && zones.length > 0) {
            const borderColor = isDark ? '#0f172a' : '#ffffff';
            const hoverBorder = isDark ? '#f8fafc' : '#0f172a';

            for (const z of zones) {
                const bucket = getChoroplethBucket(
                    z.reportCount,
                    choroplethScale,
                    isDark,
                );
                const isSelected =
                    selectedZoneId === '' || selectedZoneId === z.id;
                const isFocused = selectedZoneId === z.id;

                const baseStyle: L.PathOptions = {
                    color: isFocused ? hoverBorder : borderColor,
                    weight: isFocused ? 2.4 : 1.2,
                    fillColor: bucket.color,
                    fillOpacity: isSelected ? 0.86 : 0.3,
                };

                const breakdownLines = z.byProgram
                    ? (
                          [
                              ['DBD', z.byProgram.dbd],
                              ['GHPR', z.byProgram.ghpr],
                              ['PAGHBTB', z.byProgram.paghbtb],
                              ['Lepto', z.byProgram.lepto],
                          ] as const
                      )
                          .filter(([, n]) => n > 0)
                          .map(
                              ([label, n]) =>
                                  `${label}: <strong>${escapeHtml(formatNumber(n))}</strong>`,
                          )
                          .join(' · ')
                    : Object.entries(z.byCaseType ?? {})
                          .filter(([, n]) => n > 0)
                          .sort((a, b) => b[1] - a[1])
                          .map(([k, n]) => {
                              const label =
                                  CASE_TYPE_LABEL[
                                      k as keyof typeof CASE_TYPE_LABEL
                                  ] ?? k;
                              return `${escapeHtml(label)}: <strong>${escapeHtml(formatNumber(n))}</strong>`;
                          })
                          .join(' · ');

                try {
                    const geo = L.geoJSON(
                        z.boundaryGeojson as unknown as GeoJsonObject,
                        {
                            style: () => baseStyle,
                            onEachFeature: (_feature, featureLayer) => {
                                const path = featureLayer as L.Path;
                                path.on('mouseover', () => {
                                    path.setStyle({
                                        color: hoverBorder,
                                        weight: 2.2,
                                        fillOpacity: 0.94,
                                    });
                                    path.bringToFront();
                                });
                                path.on('mouseout', () => {
                                    path.setStyle(baseStyle);
                                });
                                path.on('click', () => {
                                    setSelectedZoneId((prev) =>
                                        prev === z.id ? '' : z.id,
                                    );
                                });
                            },
                        },
                    );

                    geo.bindTooltip(
                        `<div style="font-size:12px;line-height:1.45;">
                            <div style="font-weight:600;">Kel. ${escapeHtml(z.name)}</div>
                            <div style="color:#64748b;font-size:11px;">Kec. ${escapeHtml(z.kecamatan)}, ${escapeHtml(z.kota)}</div>
                            <div style="margin-top:4px;display:flex;align-items:center;gap:6px;">
                                <span style="display:inline-block;width:9px;height:9px;border-radius:999px;background:${bucket.color};border:1px solid rgba(0,0,0,0.15);"></span>
                                <strong>${escapeHtml(formatNumber(z.reportCount))} kasus</strong>
                                <span style="color:#64748b;">(${escapeHtml(bucket.label)})</span>
                            </div>
                            ${
                                breakdownLines
                                    ? `<div style="margin-top:3px;font-size:11px;color:#475569;">${breakdownLines}</div>`
                                    : ''
                            }
                            ${
                                z.puskesmasNames.length > 0
                                    ? `<div style="margin-top:2px;font-size:11px;color:#64748b;">${escapeHtml(z.puskesmasNames.join(', '))}</div>`
                                    : ''
                            }
                        </div>`,
                        { sticky: true },
                    );
                    groups.zones.addLayer(geo);
                } catch {
                    // ignore invalid geojson
                }
            }
        }

        // 2. Facilities
        groups.facilities.clearLayers();
        if (showFacilities) {
            for (const p of points) {
                const meta = TYPE_META[p.type] ?? {
                    label: p.type,
                    hex: '#0284c7',
                };
                const marker = L.circleMarker([p.lat, p.lng], {
                    radius: 6 + 8 * Math.sqrt(p.n / max),
                    color: '#ffffff',
                    fillColor: meta.hex,
                    fillOpacity: 0.9,
                    weight: 2,
                });
                marker.bindTooltip(
                    `<div style="font-size:12px;">
                        <strong>${escapeHtml(p.name)}</strong><br/>
                        <span style="color:#64748b;">${escapeHtml(meta.label)}</span> · <strong>${escapeHtml(formatNumber(p.n))}</strong> laporan
                    </div>`,
                    { direction: 'top' },
                );
                groups.facilities.addLayer(marker);
            }
        }

        // 3. Case Cluster Rings (100m) + Case Marker Cluster
        groups.rings.clearLayers();
        if (groups.cases) {
            map.removeLayer(groups.cases);
            groups.cases = null;
        }

        if (showCases && visibleCases.length > 0) {
            for (const c of visibleCases) {
                if (c.clusterId) {
                    const ring = L.circle([c.lat, c.lng], {
                        radius: 100,
                        color: '#e11d48',
                        weight: 1.5,
                        dashArray: '5 4',
                        fillColor: '#e11d48',
                        fillOpacity: 0.14,
                    });
                    ring.on('click', () => openCasePopover(c));
                    groups.rings.addLayer(ring);
                }
            }

            const factory = (
                L as unknown as {
                    markerClusterGroup?: (
                        opts?: Record<string, unknown>,
                    ) => L.LayerGroup;
                }
            ).markerClusterGroup;
            const clusterGroup = factory
                ? factory({ maxClusterRadius: 40 })
                : L.layerGroup();

            for (const c of visibleCases) {
                const isClustered = Boolean(c.clusterId);
                const prog = c.program ?? 'DBD';
                const progMeta = PROGRAM_META[prog];
                const color = isClustered ? '#e11d48' : progMeta.hex;
                const marker = L.circleMarker([c.lat, c.lng], {
                    radius: 7,
                    color: '#ffffff',
                    weight: 1.8,
                    fillColor: color,
                    fillOpacity: 0.92,
                });

                const sourceLabel = c.institutionName
                    ? `${c.institutionType === 'PUSKESMAS' ? 'PKM' : 'RS'} ${c.institutionName}`
                    : c.sourceType === 'PUSKESMAS_POLI'
                      ? 'Puskesmas'
                      : 'Rumah Sakit';

                const caseLabel =
                    c.subtitle ??
                    (c.caseType
                        ? (CASE_TYPE_LABEL[c.caseType] ?? c.caseType)
                        : progMeta.label);
                marker.bindTooltip(
                    `<div style="font-size:11.5px;line-height:1.35;padding:1px 3px;">
                        <span style="display:inline-block;margin-right:4px;padding:1px 5px;border-radius:4px;background:${color};color:#fff;font-size:10px;font-weight:700;">${escapeHtml(progMeta.label)}</span>
                        <strong style="font-family:monospace;">${escapeHtml(c.reportNumber)}</strong><br/>
                        <span style="color:#475569;">${escapeHtml(caseLabel)}</span><br/>
                        <span style="color:#64748b;">Sumber: ${escapeHtml(sourceLabel)}</span><br/>
                        <span style="color:#64748b;">Kel. ${escapeHtml(c.kelurahan ?? '-')}</span>
                        ${isClustered ? '<br/><span style="color:#e11d48;font-weight:600;">Klaster 100m</span>' : ''}
                    </div>`,
                    { direction: 'top' },
                );
                marker.on('click', () => openCasePopover(c));
                clusterGroup.addLayer(marker);
            }

            map.addLayer(clusterGroup);
            groups.cases = clusterGroup;
        }

        // 4. Auto-fit bounds
        fitMapToData(
            map,
            showFacilities ? points : [],
            zones,
            showCases ? visibleCases : [],
            selectedZoneId,
            showZones,
        );
    }, [
        view,
        points,
        zones,
        visibleCases,
        showFacilities,
        showCases,
        showZones,
        selectedZoneId,
        max,
        choroplethScale,
        isDark,
        openCasePopover,
    ]);

    // Keep origin-aware cluster popover anchored when map pans/zooms
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !activeCase || view !== 'map') return;
        const sync = () => {
            const pt = map.latLngToContainerPoint([
                activeCase.lat,
                activeCase.lng,
            ]);
            const sz = map.getSize();
            setPopoverAnchor({ x: pt.x, y: pt.y, w: sz.x, h: sz.y });
        };
        map.on('move zoom resize', sync);
        return () => {
            map.off('move zoom resize', sync);
        };
    }, [activeCase, view]);

    const popoverPlacement = useMemo(() => {
        if (!popoverAnchor) return null;
        const cardW = 284;
        const cardH = 196;
        const pad = 12;
        const gap = 14;
        const { x, y, w, h } = popoverAnchor;
        const openAbove = y > cardH + gap + pad;
        const left = Math.min(
            Math.max(x - cardW / 2, pad),
            Math.max(pad, w - cardW - pad),
        );
        const top = openAbove
            ? Math.max(pad, y - cardH - gap)
            : Math.min(y + gap, Math.max(pad, h - cardH - pad));
        const originX = Math.min(
            92,
            Math.max(8, Math.round(((x - left) / cardW) * 100)),
        );
        const originY = openAbove ? 100 : 0;
        return {
            left,
            top,
            origin: `${originX}% ${originY}%`,
            nudgeY: openAbove ? 6 : -6,
        };
    }, [popoverAnchor]);

    function handleResetBounds() {
        if (!mapRef.current) return;
        setSelectedZoneId('');
        fitMapToData(
            mapRef.current,
            showFacilities ? points : [],
            zones,
            showCases ? visibleCases : [],
            '',
            showZones,
        );
    }

    function handleLocate() {
        if (!mapRef.current || !navigator.geolocation || locating) return;
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                mapRef.current?.setView(
                    [pos.coords.latitude, pos.coords.longitude],
                    15,
                    { animate: true },
                );
                setLocating(false);
            },
            () => setLocating(false),
            { enableHighAccuracy: true, timeout: 8000 },
        );
    }

    const mapCanvas = (
        <div
            className={cn(
                'relative isolate z-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[#eef2f6] dark:bg-[#0f172a]',
                basemap === 'carto' ? 'map-basemap-positron' : 'map-basemap-osm',
            )}
            style={{ height }}
        >
            <div ref={containerRef} className="z-0 h-full w-full" />

            {/* Multi-program filter pills */}
            {availablePrograms.length > 1 && (
                <div
                    role="group"
                    aria-label="Filter program pada peta"
                    className="absolute top-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/95 p-1 shadow-sm backdrop-blur-sm"
                >
                    <button
                        type="button"
                        onClick={() => setProgramFilter('ALL')}
                        aria-pressed={programFilter === 'ALL'}
                        className={cn(
                            'cursor-pointer rounded-[6px] px-2 py-1 text-[11px] font-medium transition-colors',
                            programFilter === 'ALL'
                                ? 'bg-[var(--active)] text-[var(--accent)]'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        Semua ({cases.length})
                    </button>
                    {availablePrograms.map((p) => {
                        const meta = PROGRAM_META[p];
                        const count = cases.filter(
                            (c) => (c.program ?? 'DBD') === p,
                        ).length;
                        return (
                            <button
                                key={p}
                                type="button"
                                onClick={() => setProgramFilter(p)}
                                aria-pressed={programFilter === p}
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2 py-1 text-[11px] font-medium transition-colors',
                                    programFilter === p
                                        ? 'bg-[var(--active)] text-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <span
                                    aria-hidden
                                    className="size-2 rounded-full"
                                    style={{ backgroundColor: meta.hex }}
                                />
                                {meta.label} ({count})
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Geolocate button */}
            <button
                type="button"
                onClick={handleLocate}
                aria-label="Pusatkan ke lokasi saya"
                title="Pusatkan ke lokasi saya"
                disabled={locating}
                className={cn(
                    'absolute right-2.5 z-[400] grid size-[32px] place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-foreground shadow-sm transition-colors hover:bg-[var(--raised)] disabled:opacity-50',
                    isNar ? 'top-2.5' : 'top-2.5',
                )}
            >
                <LocateFixed className="size-3.5" aria-hidden />
            </button>

            {/* Compact bottom-left legend only in compact mode */}
            {!isNar && (
                <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] flex max-w-[calc(100%-150px)] flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 py-1.5 text-[11px] shadow-xs backdrop-blur-sm">
                    {zones.length > 0 && showZones && (
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                aria-hidden
                                className="h-2.5 w-10 rounded-full border border-black/10"
                                style={{
                                    background: isDark
                                        ? 'linear-gradient(90deg,#1e293b,#1e3a5f,#2b82b8,#7dd3fc)'
                                        : 'linear-gradient(90deg,#e2e8f0,#bae6fd,#4895c7,#163a59)',
                                }}
                            />
                            <span className="font-medium text-foreground">
                                Kepadatan Wilayah
                            </span>
                        </span>
                    )}
                    {countsByType.map((item) => (
                        <span
                            key={item.type}
                            className="inline-flex items-center gap-1.5"
                        >
                            <span
                                aria-hidden
                                className="size-2.5 rounded-full border border-white/80"
                                style={{ backgroundColor: item.hex }}
                            />
                            <span className="font-medium text-foreground">
                                {item.label}
                            </span>
                            <span className="font-mono text-muted-foreground">
                                ({item.count})
                            </span>
                        </span>
                    ))}
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            aria-hidden
                            className="size-2.5 rounded-full border border-dashed border-[#e11d48] bg-[#e11d48]/25"
                        />
                        <span className="font-medium text-foreground">
                            Klaster 100m
                        </span>
                        <span className="font-mono text-muted-foreground">
                            ({clusteredCasesCount})
                        </span>
                    </span>
                </div>
            )}

            {/* Origin-Aware Spring Popover Detail Klaster 100m */}
            <AnimatePresence>
                {activeCase && (
                    <motion.div
                        key={activeCase.id}
                        data-translucent="true"
                        initial={
                            reduce
                                ? { opacity: 0 }
                                : {
                                      opacity: 0,
                                      scale: 0.92,
                                      y: popoverPlacement?.nudgeY ?? 6,
                                  }
                        }
                        animate={
                            reduce
                                ? { opacity: 1 }
                                : { opacity: 1, scale: 1, y: 0 }
                        }
                        exit={
                            reduce
                                ? { opacity: 0 }
                                : {
                                      opacity: 0,
                                      scale: 0.94,
                                      y: (popoverPlacement?.nudgeY ?? 6) * 0.6,
                                  }
                        }
                        transition={
                            reduce
                                ? { duration: 0.14, ease: 'easeOut' }
                                : {
                                      type: 'spring',
                                      duration: 0.28,
                                      bounce: 0.14,
                                  }
                        }
                        style={
                            popoverPlacement
                                ? {
                                      left: popoverPlacement.left,
                                      top: popoverPlacement.top,
                                      transformOrigin: popoverPlacement.origin,
                                  }
                                : {
                                      right: 12,
                                      bottom: 48,
                                      transformOrigin: 'bottom right',
                                  }
                        }
                        className="absolute z-[450] flex w-[284px] items-start justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]/95 p-3.5 shadow-[var(--elev-pop)] backdrop-blur-md"
                    >
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-mono text-[13px] font-semibold text-foreground">
                                    {activeCase.reportNumber}
                                </p>
                                <span className="rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]">
                                    {activeCase.program
                                        ? PROGRAM_META[activeCase.program].label
                                        : activeCase.caseType
                                          ? (CASE_TYPE_LABEL[
                                                activeCase.caseType
                                            ] ?? activeCase.caseType)
                                          : 'DBD'}
                                </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                                <span className="truncate font-medium text-foreground">
                                    {activeCase.institutionName
                                        ? `${activeCase.institutionType === 'PUSKESMAS' ? 'PKM' : 'RS'} ${activeCase.institutionName}`
                                        : activeCase.sourceType ===
                                            'PUSKESMAS_POLI'
                                          ? 'Puskesmas'
                                          : 'Rumah Sakit'}
                                </span>
                            </div>
                            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                                Kel. {activeCase.kelurahan ?? '-'}
                                {activeCase.kecamatan
                                    ? `, Kec. ${activeCase.kecamatan}`
                                    : ''}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                                Status:{' '}
                                <span className="font-medium text-foreground">
                                    {STATUS_LABEL[
                                        activeCase.status as ReportStatus
                                    ] ?? activeCase.status}
                                </span>
                            </p>
                            {activeCase.clusterId && (
                                <div className="mt-1.5 rounded-[var(--radius-control)] border border-[#e11d48]/25 bg-[#e11d48]/8 px-2 py-1">
                                    <p className="font-mono text-[10.5px] font-semibold text-[#e11d48]">
                                        ● Klaster 100m ({activeCase.clusterId})
                                        {clusterSiblings.length > 1
                                            ? ` · ${clusterSiblings.length} kasus`
                                            : ''}
                                    </p>
                                    {clusterSiblings.length > 1 && (
                                        <div className="mt-1 flex flex-wrap gap-1">
                                            {clusterSiblings
                                                .slice(0, 4)
                                                .map((sib) => (
                                                    <button
                                                        key={sib.id}
                                                        type="button"
                                                        onClick={() =>
                                                            openCasePopover(sib)
                                                        }
                                                        className={cn(
                                                            'cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors',
                                                            sib.id ===
                                                                activeCase.id
                                                                ? 'bg-[#e11d48] text-white'
                                                                : 'bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                                        )}
                                                    >
                                                        {sib.reportNumber.slice(
                                                            -4,
                                                        )}
                                                    </button>
                                                ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            <Link
                                href={
                                    activeCase.detailHref ??
                                    `/laporan/${activeCase.id}`
                                }
                                className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] hover:underline"
                            >
                                Buka detail kasus →
                            </Link>
                        </div>
                        <button
                            type="button"
                            aria-label="Tutup kartu kasus"
                            onClick={() => setActiveCase(null)}
                            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--raised)] hover:text-foreground active:scale-[0.94]"
                        >
                            <X className="size-3.5" aria-hidden />
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Draggable Swipe-to-Dismiss Panel Filter Peta (compact mode) */}
            {!isNar && (
                <SpringSheet
                    contained
                    open={filterSheetOpen}
                    onOpenChange={setFilterSheetOpen}
                    title="Filter Lapisan Peta"
                    description="Tarik ke bawah untuk menutup panel filter"
                >
                    <div className="space-y-3.5">
                        <div className="grid gap-2 sm:grid-cols-2">
                            <button
                                type="button"
                                onClick={() => setShowFacilities((v) => !v)}
                                aria-pressed={showFacilities}
                                className={cn(
                                    'flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border px-3 py-2.5 text-left text-[12.5px] transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]',
                                    showFacilities
                                        ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-foreground'
                                        : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground',
                                )}
                            >
                                <span className="inline-flex items-center gap-2 font-medium">
                                    <Building2
                                        className="size-3.5 text-[#0284c7]"
                                        aria-hidden
                                    />
                                    Fasilitas Kesehatan
                                </span>
                                <span className="font-mono text-[11px] tabular-nums">
                                    {points.length}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowCases((v) => !v)}
                                aria-pressed={showCases}
                                className={cn(
                                    'flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border px-3 py-2.5 text-left text-[12.5px] transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]',
                                    showCases
                                        ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-foreground'
                                        : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground',
                                )}
                            >
                                <span className="inline-flex items-center gap-2 font-medium">
                                    <Radar
                                        className="size-3.5 text-[#e11d48]"
                                        aria-hidden
                                    />
                                    Titik Kasus GPS
                                </span>
                                <span className="font-mono text-[11px] tabular-nums">
                                    {cases.length}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setOnlyClusters((v) => !v);
                                    if (!showCases) setShowCases(true);
                                }}
                                aria-pressed={onlyClusters}
                                className={cn(
                                    'flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border px-3 py-2.5 text-left text-[12.5px] transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]',
                                    onlyClusters
                                        ? 'border-[#e11d48]/60 bg-[#e11d48]/10 text-foreground'
                                        : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground',
                                )}
                            >
                                <span className="inline-flex items-center gap-2 font-medium">
                                    <span
                                        aria-hidden
                                        className="size-2.5 rounded-full border border-dashed border-[#e11d48] bg-[#e11d48]/30"
                                    />
                                    Hanya Klaster 100m
                                </span>
                                <span className="font-mono text-[11px] tabular-nums">
                                    {clusteredCasesCount}
                                </span>
                            </button>

                            {zones.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setShowZones((v) => !v)}
                                    aria-pressed={showZones}
                                    className={cn(
                                        'flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border px-3 py-2.5 text-left text-[12.5px] transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]',
                                        showZones
                                            ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-foreground'
                                            : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-2 font-medium">
                                        <Layers
                                            className="size-3.5 text-[#0f766e]"
                                            aria-hidden
                                        />
                                        Choropleth Kelurahan
                                    </span>
                                    <span className="font-mono text-[11px] tabular-nums">
                                        {zones.length}
                                    </span>
                                </button>
                            )}
                        </div>

                        {zones.length > 0 && showZones && (
                            <label className="block space-y-1.5">
                                <span className="text-[11.5px] font-medium text-muted-foreground">
                                    Fokus Wilayah Kelurahan
                                </span>
                                <select
                                    aria-label="Fokus zona kelurahan di panel filter"
                                    value={selectedZoneId}
                                    onChange={(e) =>
                                        setSelectedZoneId(e.target.value)
                                    }
                                    className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus:border-[var(--accent)]"
                                >
                                    <option value="">
                                        Semua zona ({zones.length})
                                    </option>
                                    {zones.map((z) => (
                                        <option key={z.id} value={z.id}>
                                            Kel. {z.name} ({z.reportCount}{' '}
                                            kasus)
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}

                        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowFacilities(true);
                                    setShowCases(true);
                                    setOnlyClusters(false);
                                    setShowZones(zones.length > 0);
                                    handleResetBounds();
                                }}
                                className="cursor-pointer text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                            >
                                Reset semua filter
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterSheetOpen(false)}
                                className="inline-flex h-8 cursor-pointer items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 text-[12px] font-medium text-white transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
                            >
                                Terapkan
                            </button>
                        </div>
                    </div>
                </SpringSheet>
            )}
        </div>
    );

    const tableSection = (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
                {(
                    [
                        {
                            id: 'zona',
                            label: `Zona Kelurahan (${zones.length})`,
                        },
                        {
                            id: 'klaster',
                            label: `Kasus GPS (${cases.length})`,
                        },
                        {
                            id: 'faskes',
                            label: `Faskes (${points.length})`,
                        },
                    ] as const
                ).map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setTableTab(t.id)}
                        className={cn(
                            'rounded-[var(--radius-control)] border px-2.5 py-1 text-[12px] font-medium transition-colors',
                            tableTab === t.id
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <div
                className="overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]"
                style={{
                    maxHeight:
                        typeof height === 'number'
                            ? height - 38
                            : `calc(${height} - 38px)`,
                }}
            >
                {tableTab === 'faskes' && (
                    <TanStackDataTable
                        rows={points}
                        getRowId={(p) => p.id}
                        borderless
                        compact
                        minWidth={520}
                        empty="Belum ada faskes dengan koordinat GPS."
                        columns={[
                            {
                                key: 'name',
                                header: 'Fasilitas',
                                className: 'font-medium',
                                sortBy: (p) => p.name,
                                cell: (p) => p.name,
                            },
                            {
                                key: 'type',
                                header: 'Jenis',
                                className: 'text-muted-foreground',
                                sortBy: (p) => TYPE_META[p.type]?.label ?? p.type,
                                cell: (p) => TYPE_META[p.type]?.label ?? p.type,
                            },
                            {
                                key: 'coords',
                                header: 'Koordinat GPS',
                                className:
                                    'font-mono text-[11.5px] text-muted-foreground',
                                sortBy: (p) => p.lat,
                                cell: (p) =>
                                    `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`,
                            },
                            {
                                key: 'n',
                                header: 'Laporan',
                                align: 'right',
                                className: 'font-medium',
                                sortBy: (p) => p.n,
                                cell: (p) => formatNumber(p.n),
                            },
                        ]}
                    />
                )}

                {tableTab === 'klaster' && (
                    <TanStackDataTable
                        rows={cases}
                        getRowId={(c) => c.id}
                        borderless
                        compact
                        minWidth={680}
                        empty="Belum ada kasus dengan titik koordinat GPS."
                        columns={[
                            {
                                key: 'reportNumber',
                                header: 'No. Laporan',
                                sortBy: (c) => c.reportNumber,
                                cell: (c) => (
                                    <Link
                                        href={`/laporan/${c.id}`}
                                        className="font-mono text-[12.5px] font-medium text-[var(--accent)] hover:underline"
                                    >
                                        {c.reportNumber}
                                    </Link>
                                ),
                            },
                            {
                                key: 'caseType',
                                header: 'Diagnosis',
                                sortBy: (c) =>
                                    c.caseType
                                        ? (CASE_TYPE_LABEL[c.caseType] ??
                                          c.caseType)
                                        : 'DBD',
                                cell: (c) => (
                                    <span className="text-[11px] font-semibold text-[var(--accent)]">
                                        {c.caseType
                                            ? (CASE_TYPE_LABEL[c.caseType] ??
                                              c.caseType)
                                            : 'DBD'}
                                    </span>
                                ),
                            },
                            {
                                key: 'source',
                                header: 'Sumber Lapor',
                                className: 'text-[12px] text-muted-foreground',
                                sortBy: (c) =>
                                    c.institutionName ?? c.sourceType ?? '',
                                cell: (c) =>
                                    c.institutionName
                                        ? `${c.institutionType === 'PUSKESMAS' ? 'PKM' : 'RS'} ${c.institutionName}`
                                        : c.sourceType === 'PUSKESMAS_POLI'
                                          ? 'Puskesmas'
                                          : 'Rumah Sakit',
                            },
                            {
                                key: 'kelurahan',
                                header: 'Kelurahan',
                                sortBy: (c) => c.kelurahan ?? '',
                                cell: (c) => c.kelurahan ?? '-',
                            },
                            {
                                key: 'status',
                                header: 'Status',
                                className: 'text-[12px]',
                                sortBy: (c) =>
                                    STATUS_LABEL[c.status as ReportStatus] ??
                                    c.status,
                                cell: (c) =>
                                    STATUS_LABEL[c.status as ReportStatus] ??
                                    c.status,
                            },
                            {
                                key: 'clusterId',
                                header: 'Klaster 100m',
                                className: 'font-mono text-[11.5px]',
                                sortBy: (c) => c.clusterId ?? '',
                                cell: (c) =>
                                    c.clusterId ? (
                                        <span className="font-semibold text-[#e11d48]">
                                            {c.clusterId}
                                        </span>
                                    ) : (
                                        <span className="text-muted-foreground">
                                            Tunggal
                                        </span>
                                    ),
                            },
                        ]}
                    />
                )}

                {tableTab === 'zona' && (
                    <TanStackDataTable
                        rows={zones}
                        getRowId={(z) => z.id}
                        borderless
                        compact
                        minWidth={560}
                        empty="Belum ada poligon zonasi kelurahan."
                        columns={[
                            {
                                key: 'name',
                                header: 'Kelurahan',
                                className: 'font-medium',
                                sortBy: (z) => z.name,
                                cell: (z) => `Kel. ${z.name}`,
                            },
                            {
                                key: 'kecamatan',
                                header: 'Kecamatan / Kota',
                                className: 'text-muted-foreground',
                                sortBy: (z) => `${z.kecamatan}, ${z.kota}`,
                                cell: (z) => `${z.kecamatan}, ${z.kota}`,
                            },
                            {
                                key: 'puskesmas',
                                header: 'Puskesmas Pengampu',
                                className: 'text-[12px]',
                                sortBy: (z) => z.puskesmasNames.join(', '),
                                cell: (z) =>
                                    z.puskesmasNames.length > 0
                                        ? z.puskesmasNames.join(', ')
                                        : 'Belum dipetakan',
                            },
                            {
                                key: 'reportCount',
                                header: 'Kasus',
                                align: 'right',
                                className: 'font-medium',
                                sortBy: (z) => z.reportCount,
                                cell: (z) => formatNumber(z.reportCount),
                            },
                        ]}
                    />
                )}
            </div>
        </div>
    );

    if (isNar) {
        return (
            <figure className="m-0 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_300px]">
                {/* Left: Clean Choropleth Map + Minimal Controls + Caption */}
                <div className="flex min-w-0 flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                            {unmappedBoundaryCount > 0 && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 text-[11.5px]">
                                    <Info className="size-3" aria-hidden />
                                    {formatNumber(unmappedBoundaryCount)}{' '}
                                    kelurahan belum memiliki batas poligon
                                    {canManageBoundaries && (
                                        <Link
                                            href="/admin/kelurahan"
                                            className="font-medium text-[var(--accent)] hover:underline"
                                        >
                                            Atur
                                        </Link>
                                    )}
                                </span>
                            )}
                            {selectedZoneId && (
                                <button
                                    type="button"
                                    onClick={handleResetBounds}
                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--accent)]"
                                >
                                    <Crosshair className="size-3" aria-hidden />
                                    Tampilkan semua wilayah
                                </button>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            {view === 'map' && (
                                <button
                                    type="button"
                                    onClick={handleResetBounds}
                                    title="Reset zoom ke seluruh wilayah"
                                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    <Crosshair className="size-3" aria-hidden />
                                    Reset Zoom
                                </button>
                            )}
                            <div
                                role="group"
                                aria-label="Mode tampilan sebaran"
                                className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
                            >
                                <button
                                    type="button"
                                    onClick={() => setView('map')}
                                    aria-pressed={view === 'map'}
                                    className={cn(
                                        'inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px] font-medium transition-colors',
                                        view === 'map'
                                            ? 'bg-[var(--accent)] text-white shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <MapPin className="size-3" aria-hidden />
                                    Peta
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setView('table')}
                                    aria-pressed={view === 'table'}
                                    className={cn(
                                        'inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px] font-medium transition-colors',
                                        view === 'table'
                                            ? 'bg-[var(--accent)] text-white shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <Table2 className="size-3" aria-hidden />
                                    Tabel
                                </button>
                            </div>
                        </div>
                    </div>

                    {view === 'map' ? mapCanvas : tableSection}

                    <figcaption className="text-[12px] text-muted-foreground">
                        {formatNumber(totalCasesInZones)} kasus tersebar di{' '}
                        {formatNumber(zonesWithCasesCount)} dari{' '}
                        {formatNumber(zones.length)} kelurahan berpoligon.
                        Arahkan kursor ke wilayah untuk detail jumlah kasus,
                        atau klik wilayah untuk memfokuskan peta.
                    </figcaption>
                </div>

                {/* Right: Dedicated NAR Kesling Legend Card */}
                <ChoroplethLegendCard
                    scale={choroplethScale}
                    isDark={isDark}
                    zones={zones}
                    totalCasesInZones={totalCasesInZones}
                    casePointsCount={cases.length}
                    clusteredCount={clusteredCasesCount}
                    facilitiesCount={points.length}
                    showCases={showCases}
                    onToggleCases={() => setShowCases((v) => !v)}
                    onlyClusters={onlyClusters}
                    onToggleOnlyClusters={() => {
                        setOnlyClusters((v) => !v);
                        if (!showCases) setShowCases(true);
                    }}
                    showFacilities={showFacilities}
                    onToggleFacilities={() => setShowFacilities((v) => !v)}
                    basemap={basemap}
                    onChangeBasemap={setBasemap}
                    selectedZoneId={selectedZoneId}
                    onSelectZone={setSelectedZoneId}
                />
            </figure>
        );
    }

    return (
        <figure className="m-0 flex flex-col gap-3">
            {/* Compact Control & Layer Bar (used on /dasbor?view=map) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setShowFacilities((v) => !v)}
                        aria-pressed={showFacilities}
                        className={cn(
                            'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[11.5px] font-medium transition-colors',
                            showFacilities
                                ? 'border-[var(--accent)]/50 bg-[var(--surface)] text-foreground shadow-2xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Building2
                            className="size-3.5 text-[#0284c7]"
                            aria-hidden
                        />
                        Faskes ({points.length})
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowCases((v) => !v)}
                        aria-pressed={showCases}
                        className={cn(
                            'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[11.5px] font-medium transition-colors',
                            showCases
                                ? 'border-[var(--accent)]/50 bg-[var(--surface)] text-foreground shadow-2xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Radar
                            className="size-3.5 text-[#e11d48]"
                            aria-hidden
                        />
                        Titik Kasus &amp; Klaster 100m ({cases.length})
                    </button>

                    {zones.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setShowZones((v) => !v)}
                            aria-pressed={showZones}
                            className={cn(
                                'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[11.5px] font-medium transition-colors',
                                showZones
                                    ? 'border-[var(--accent)]/50 bg-[var(--surface)] text-foreground shadow-2xs'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Layers
                                className="size-3.5 text-[#0f766e]"
                                aria-hidden
                            />
                            Choropleth ({zones.length})
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {zones.length > 0 && showZones && view === 'map' && (
                        <select
                            aria-label="Fokus zona kelurahan"
                            value={selectedZoneId}
                            onChange={(e) => setSelectedZoneId(e.target.value)}
                            className="h-7 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[11.5px] text-foreground outline-none focus:border-[var(--accent)]"
                        >
                            <option value="">
                                Semua zona ({zones.length})
                            </option>
                            {zones.map((z) => (
                                <option key={z.id} value={z.id}>
                                    Kel. {z.name} ({z.reportCount})
                                </option>
                            ))}
                        </select>
                    )}

                    {view === 'map' && (
                        <>
                            <div
                                role="group"
                                aria-label="Pilih gaya peta dasar"
                                className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]"
                            >
                                <button
                                    type="button"
                                    onClick={() => setBasemap('carto')}
                                    aria-pressed={basemap === 'carto'}
                                    className={cn(
                                        'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                        basemap === 'carto'
                                            ? 'bg-[var(--raised)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    Monokrom
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setBasemap('osm')}
                                    aria-pressed={basemap === 'osm'}
                                    className={cn(
                                        'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                        basemap === 'osm'
                                            ? 'bg-[var(--raised)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    OSM
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => setFilterSheetOpen(true)}
                                aria-expanded={filterSheetOpen}
                                className={cn(
                                    'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[11.5px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                                    filterSheetOpen || activeFilterCount > 0
                                        ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                )}
                            >
                                <SlidersHorizontal
                                    className="size-3"
                                    aria-hidden
                                />
                                Filter Peta
                                {activeFilterCount > 0 ? (
                                    <span className="rounded-full bg-[var(--accent)] px-1.5 font-mono text-[10px] text-white tabular-nums">
                                        {activeFilterCount}
                                    </span>
                                ) : null}
                            </button>
                            <button
                                type="button"
                                onClick={handleResetBounds}
                                title="Reset zoom ke seluruh wilayah"
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[11.5px] font-medium text-muted-foreground transition-[color,transform] duration-150 ease-[var(--ease-out)] hover:text-foreground active:scale-[0.97]"
                            >
                                <Crosshair className="size-3" aria-hidden />
                                Reset
                            </button>
                        </>
                    )}

                    <div
                        role="group"
                        aria-label="Mode tampilan sebaran"
                        className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
                    >
                        <button
                            type="button"
                            onClick={() => setView('map')}
                            aria-pressed={view === 'map'}
                            className={cn(
                                'inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px] font-medium transition-colors',
                                view === 'map'
                                    ? 'bg-[var(--accent)] text-white shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <MapPin className="size-3" aria-hidden />
                            Peta
                        </button>
                        <button
                            type="button"
                            onClick={() => setView('table')}
                            aria-pressed={view === 'table'}
                            className={cn(
                                'inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px] font-medium transition-colors',
                                view === 'table'
                                    ? 'bg-[var(--accent)] text-white shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Table2 className="size-3" aria-hidden />
                            Tabel
                        </button>
                    </div>
                </div>
            </div>

            {view === 'map' ? mapCanvas : tableSection}

            <figcaption className="text-[11.5px] text-muted-foreground">
                {formatNumber(totalCasesInZones)} kasus tersebar di{' '}
                {formatNumber(zonesWithCasesCount)} dari{' '}
                {formatNumber(zones.length)} kelurahan berpoligon ·{' '}
                {formatNumber(cases.length)} titik kasus GPS ·{' '}
                {formatNumber(points.length)} faskes aktif.
            </figcaption>
        </figure>
    );
}

function fitMapToData(
    map: L.Map,
    points: FacilityPoint[],
    zones: KelurahanZone[],
    cases: CaseGeoPoint[],
    selectedZoneId: string,
    showZones: boolean,
) {
    try {
        const container = map.getContainer();
        if (!container) return;
        const size = map.getSize();
        if (size.x === 0 || size.y === 0) {
            map.invalidateSize();
        }

        if (selectedZoneId && showZones) {
            const target = zones.find((z) => z.id === selectedZoneId);
            if (target) {
                const bounds = computeBoundaryBounds(target.boundaryGeojson);
                if (bounds) {
                    map.fitBounds(bounds, {
                        padding: [28, 28],
                        maxZoom: 15,
                        animate: false,
                    });
                    return;
                }
            }
        }

        const coords: [number, number][] = [
            ...points.map((p): [number, number] => [p.lat, p.lng]),
            ...cases.map((c): [number, number] => [c.lat, c.lng]),
        ];

        if (showZones) {
            for (const z of zones) {
                const b = computeBoundaryBounds(z.boundaryGeojson);
                if (b) {
                    coords.push(b[0], b[1]);
                }
            }
        }

        if (coords.length === 0) return;

        if (coords.length === 1) {
            map.setView(coords[0], 13, { animate: false });
            return;
        }

        map.fitBounds(L.latLngBounds(coords), {
            padding: [28, 28],
            maxZoom: 14,
            animate: false,
        });
    } catch {
        // Safe guard against transient unmount
    }
}
