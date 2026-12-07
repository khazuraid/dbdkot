'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import '@/app/map.css';
import type { GeoJsonObject } from 'geojson';
import { useTheme } from 'next-themes';
import { Hand, LocateFixed, Lock, MapPin, X } from 'lucide-react';
import type {
    PublicCaseGeoPoint,
    PublicKelurahanZone,
} from '@/lib/domain/map-data';
import { computeBoundaryBounds } from '@/lib/geo/boundary-schema';
import {
    buildChoroplethScale,
    getChoroplethBucket,
} from '@/lib/geo/choropleth';
import { formatNumber } from '@/lib/format';
import { escapeHtml } from '@/lib/security';
import { cn } from '@/lib/utils';

export type PublicMapFocusMode = 'all' | 'cluster' | 'sporadic';

const DEFAULT_CENTER: [number, number] = [-6.72, 108.55];
const DEFAULT_ZOOM = 12;

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function PublicCaseMapInner({
    cases,
    zones = [],
    height = 420,
    fill = false,
    focusMode = 'all',
    focusLabel,
    onResetFocus,
}: {
    cases: PublicCaseGeoPoint[];
    zones?: PublicKelurahanZone[];
    height?: number;
    fill?: boolean;
    focusMode?: PublicMapFocusMode;
    focusLabel?: string;
    onResetFocus?: () => void;
}) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layersRef = useRef<{
        zones: L.LayerGroup;
        rings: L.LayerGroup;
        markers: L.LayerGroup | null;
    } | null>(null);
    const hasMountedLayersRef = useRef(false);
    const [ready, setReady] = useState(false);
    const [basemap, setBasemap] = useState<'carto' | 'osm'>('carto');
    const [isCoarsePointer, setIsCoarsePointer] = useState(false);
    const [panUnlocked, setPanUnlocked] = useState(false);
    const panLocked = isCoarsePointer && !panUnlocked;

    const choroplethScale = useMemo(
        () => buildChoroplethScale(zones.map((z) => z.reportCount)),
        [zones],
    );

    const clusterCount = cases.filter((c) => Boolean(c.clusterId)).length;
    const focusedCount =
        focusMode === 'cluster'
            ? clusterCount
            : focusMode === 'sporadic'
              ? cases.length - clusterCount
              : cases.length;

    // 1. Initialize Leaflet once on mount and crossfade when tiles/map settle
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        if (mapRef.current) {
            try {
                mapRef.current.remove();
            } catch {}
            mapRef.current = null;
        }
        if ((el as unknown as { _leaflet_id?: number })._leaflet_id) {
            delete (el as unknown as { _leaflet_id?: number })._leaflet_id;
        }

        const map = L.map(el, {
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            zoomControl: false,
            scrollWheelZoom: false,
        });
        mapRef.current = map;

        let settled = false;
        const markReady = () => {
            if (settled) return;
            settled = true;
            setReady(true);
        };

        const tileLayer = L.tileLayer('/api/tiles/{z}/{x}/{y}', {
            maxZoom: 19,
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        }).addTo(map);

        tileLayer.once('load', markReady);
        map.whenReady(() => {
            window.setTimeout(markReady, 420);
        });

        L.control.zoom({ position: 'bottomright' }).addTo(map);

        layersRef.current = {
            zones: L.layerGroup().addTo(map),
            rings: L.layerGroup().addTo(map),
            markers: null,
        };
        hasMountedLayersRef.current = false;

        const resizeObserver =
            typeof ResizeObserver !== 'undefined'
                ? new ResizeObserver(() => {
                      map.invalidateSize({ animate: false });
                  })
                : null;
        resizeObserver?.observe(el);

        const coarseMq = window.matchMedia('(pointer: coarse)');
        const syncPointer = () => {
            const coarse = coarseMq.matches;
            setIsCoarsePointer(coarse);
            if (!coarse) {
                map.dragging.enable();
            }
        };
        syncPointer();
        if (coarseMq.matches) {
            map.dragging.disable();
        }
        coarseMq.addEventListener('change', syncPointer);

        return () => {
            settled = true;
            coarseMq.removeEventListener('change', syncPointer);
            resizeObserver?.disconnect();
            try {
                map.remove();
            } catch {}
            mapRef.current = null;
            layersRef.current = null;
            hasMountedLayersRef.current = false;
        };
    }, []);

    // Keep Leaflet dragging synchronized with touch pan lock state
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        if (panLocked) {
            map.dragging.disable();
        } else {
            map.dragging.enable();
        }
    }, [panLocked]);

    // 2. Sync choropleth zones, markers, cluster rings, and camera focus
    useEffect(() => {
        const map = mapRef.current;
        const layers = layersRef.current;
        if (!map || !layers) return;

        // 2a. Choropleth polygons matching /laporan/analitik
        layers.zones.clearLayers();
        const zoneCoords: [number, number][] = [];
        if (zones.length > 0) {
            const borderColor = isDark ? '#0f172a' : '#ffffff';
            const hoverBorder = isDark ? '#f8fafc' : '#0f172a';
            for (const z of zones) {
                const bucket = getChoroplethBucket(
                    z.reportCount,
                    choroplethScale,
                    isDark,
                );
                const baseStyle: L.PathOptions = {
                    color: borderColor,
                    weight: 1.2,
                    fillColor: bucket.color,
                    fillOpacity: 0.84,
                };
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
                        </div>`,
                        { sticky: true },
                    );
                    layers.zones.addLayer(geo);
                    const b = computeBoundaryBounds(z.boundaryGeojson);
                    if (b) zoneCoords.push(b[0], b[1]);
                } catch {
                    // ignore invalid geojson
                }
            }
        }

        // 2b. Markers & 100m Cluster Rings
        layers.rings.clearLayers();
        if (layers.markers) {
            map.removeLayer(layers.markers);
            layers.markers = null;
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

        const allLatLngs: [number, number][] = [...zoneCoords];
        const focusLatLngs: [number, number][] = [];

        for (const c of cases) {
            const isClustered = Boolean(c.clusterId);
            const isFocused =
                focusMode === 'all' ||
                (focusMode === 'cluster' && isClustered) ||
                (focusMode === 'sporadic' && !isClustered);

            allLatLngs.push([c.lat, c.lng]);
            if (isFocused) {
                focusLatLngs.push([c.lat, c.lng]);
            }

            if (isClustered) {
                const ring = L.circle([c.lat, c.lng], {
                    radius: 100,
                    color: '#e11d48',
                    weight: focusMode === 'cluster' ? 2 : 1.5,
                    dashArray: '5 4',
                    opacity: focusMode === 'sporadic' ? 0.25 : 0.9,
                    fillColor: '#e11d48',
                    fillOpacity:
                        focusMode === 'cluster'
                            ? 0.18
                            : focusMode === 'sporadic'
                              ? 0.03
                              : 0.12,
                });
                layers.rings.addLayer(ring);
            }

            const marker = L.circleMarker([c.lat, c.lng], {
                radius: isFocused ? (focusMode === 'all' ? 6.5 : 8) : 5,
                color: '#ffffff',
                weight: isFocused ? 1.8 : 1,
                opacity: isFocused ? 1 : 0.35,
                fillColor: isClustered ? '#e11d48' : '#29618a',
                fillOpacity: isFocused ? 0.94 : 0.22,
            });

            const safeCaseType = escapeHtml(c.caseType || 'DBD');
            const safeKelurahan = c.kelurahan
                ? `Kel. ${escapeHtml(c.kelurahan)}`
                : 'Wilayah Kota';
            const popupHtml = `
                <div style="font-family: inherit; min-width: 170px; padding: 2px;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                        <span style="font-size: 12px; font-weight: 700; color: ${isClustered ? '#e11d48' : '#29618a'};">
                            Kasus ${safeCaseType}
                        </span>
                        ${
                            isClustered
                                ? '<span style="font-size: 10px; background: #ffe4e6; color: #be123c; padding: 2px 6px; border-radius: 999px; font-weight: 600;">Klaster 100m</span>'
                                : '<span style="font-size: 10px; background: #e0f2fe; color: #163a59; padding: 2px 6px; border-radius: 999px; font-weight: 600;">Kasus Tunggal</span>'
                        }
                    </div>
                    <div style="font-size: 11px; color: #52525b; line-height: 1.4;">
                        <div>Wilayah: <strong>${safeKelurahan}</strong></div>
                        <div style="margin-top: 4px; font-size: 10px; color: #71717a; border-top: 1px solid #f4f4f5; padding-top: 3px;">
                            Data spasial terverifikasi (Anonim)
                        </div>
                    </div>
                </div>
            `;
            marker.bindPopup(popupHtml, { maxWidth: 240 });
            clusterGroup.addLayer(marker);
        }

        clusterGroup.addTo(map);
        layers.markers = clusterGroup;

        const targetLatLngs =
            focusMode !== 'all' && focusLatLngs.length > 0
                ? focusLatLngs
                : allLatLngs;
        const shouldAnimate =
            hasMountedLayersRef.current && !prefersReducedMotion();

        if (targetLatLngs.length > 0) {
            map.fitBounds(L.latLngBounds(targetLatLngs), {
                padding: [28, 28],
                maxZoom: 14,
                animate: shouldAnimate,
                duration: 0.25,
                easeLinearity: 0.25,
            });
        }
        hasMountedLayersRef.current = true;
    }, [cases, zones, focusMode, choroplethScale, isDark]);

    function resetView() {
        onResetFocus?.();
        if (!mapRef.current) return;
        const shouldAnimate = !prefersReducedMotion();
        const coords: [number, number][] = cases.map((c) => [c.lat, c.lng]);
        for (const z of zones) {
            const b = computeBoundaryBounds(z.boundaryGeojson);
            if (b) coords.push(b[0], b[1]);
        }
        if (coords.length > 0) {
            mapRef.current.fitBounds(L.latLngBounds(coords), {
                padding: [28, 28],
                maxZoom: 14,
                animate: shouldAnimate,
                duration: 0.25,
                easeLinearity: 0.25,
            });
        } else {
            mapRef.current.setView(DEFAULT_CENTER, DEFAULT_ZOOM, {
                animate: shouldAnimate,
                duration: 0.25,
            });
        }
    }

    return (
        <div
            className={
                fill
                    ? 'relative flex h-full min-h-[340px] flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]'
                    : 'relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]'
            }
        >
            {/* Top Bar inside Map Frame */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
                <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">
                        Peta sebaran choropleth DBD
                    </p>
                    <p className="text-[11.5px] text-muted-foreground">
                        Kepadatan wilayah &amp; koordinat anonim
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <div
                        role="group"
                        aria-label="Pilih gaya peta dasar"
                        className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-[11px]"
                    >
                        <button
                            type="button"
                            onClick={() => setBasemap('carto')}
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
                            onClick={() => setBasemap('osm')}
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
                    <button
                        type="button"
                        onClick={resetView}
                        aria-label="Pusatkan peta"
                        title="Pusatkan peta"
                        className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--raised)] hover:text-foreground active:scale-[0.96]"
                    >
                        <LocateFixed className="size-4" strokeWidth={1.5} />
                    </button>
                </div>
            </div>

            {/* Native Leaflet Map Container with smooth loading crossfade */}
            <div
                className={cn(
                    fill ? 'relative isolate z-0 min-h-0 flex-1' : 'relative isolate z-0',
                    basemap === 'carto'
                        ? 'map-basemap-positron'
                        : 'map-basemap-osm',
                )}
                style={fill ? undefined : { height }}
            >
                <div
                    ref={containerRef}
                    style={fill ? undefined : { height }}
                    data-ready={ready ? 'true' : 'false'}
                    data-pan-locked={panLocked ? 'true' : 'false'}
                    className={
                        fill
                            ? 'map-stage h-full w-full bg-[#eef2f6] focus:outline-none dark:bg-[#0f172a]'
                            : 'map-stage w-full bg-[#eef2f6] focus:outline-none dark:bg-[#0f172a]'
                    }
                />

                {/* Touch-only scroll vs pan toggle */}
                {isCoarsePointer ? (
                    <button
                        type="button"
                        onClick={() => setPanUnlocked((prev) => !prev)}
                        aria-pressed={panUnlocked}
                        className={
                            panUnlocked
                                ? 'absolute bottom-14 left-3 z-[400] inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent)] px-3.5 text-[12px] font-medium text-[var(--accent-ink)] shadow-[var(--elev-pop)]'
                                : 'absolute bottom-14 left-3 z-[400] inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 text-[12px] font-medium text-foreground shadow-[var(--elev-pop)] backdrop-blur-sm'
                        }
                    >
                        {panUnlocked ? (
                            <>
                                <Lock
                                    className="size-3.5 shrink-0"
                                    strokeWidth={1.75}
                                    aria-hidden
                                />
                                Kunci gulir
                            </>
                        ) : (
                            <>
                                <Hand
                                    className="size-3.5 shrink-0 text-[var(--accent)]"
                                    strokeWidth={1.75}
                                    aria-hidden
                                />
                                Geser peta
                            </>
                        )}
                    </button>
                ) : null}

                {/* Crossfade loading veil */}
                <div
                    aria-hidden={ready}
                    className={
                        ready
                            ? 'map-skeleton-overlay pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--surface)] opacity-0'
                            : 'map-skeleton-overlay absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--surface)] opacity-100'
                    }
                >
                    <MapPin
                        className="size-4 text-[var(--accent)]"
                        strokeWidth={1.5}
                    />
                    <span className="text-[12px] text-muted-foreground">
                        Menyiapkan peta sebaran
                    </span>
                </div>

                {/* Active filter indicator chip */}
                {focusMode !== 'all' && focusLabel ? (
                    <div className="summary-reveal absolute top-3 left-3 z-[400] flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 py-1.5 text-[12px] text-foreground shadow-[var(--elev-soft)] backdrop-blur-sm">
                        <span
                            aria-hidden
                            className={
                                focusMode === 'cluster'
                                    ? 'size-1.5 rounded-full bg-[var(--negative)]'
                                    : 'size-1.5 rounded-full bg-[#29618a]'
                            }
                        />
                        <span className="font-medium">{focusLabel}</span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                            ({focusedCount})
                        </span>
                        {onResetFocus ? (
                            <button
                                type="button"
                                onClick={onResetFocus}
                                aria-label="Hapus sorotan peta"
                                className="ml-0.5 grid size-5 place-items-center rounded text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                <X className="size-3.5" strokeWidth={1.5} />
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {/* Bottom Legend matching /laporan/analitik */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-[11.5px] text-muted-foreground">
                <div className="flex flex-wrap items-center gap-3.5">
                    {zones.length > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                aria-hidden
                                className="h-2.5 w-12 rounded-full border border-black/10"
                                style={{
                                    background: isDark
                                        ? 'linear-gradient(90deg,#1e293b,#1e3a5f,#2b82b8,#7dd3fc)'
                                        : 'linear-gradient(90deg,#e2e8f0,#bae6fd,#4895c7,#163a59)',
                                }}
                            />
                            <span>Kepadatan kelurahan</span>
                        </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            aria-hidden
                            className="size-2 rounded-full bg-[#29618a]"
                        />
                        {focusedCount} titik
                    </span>
                    {clusterCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-[var(--negative)]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[var(--negative)]"
                            />
                            {clusterCount} klaster 100 m
                        </span>
                    )}
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                    Identitas pasien dianonimkan
                </span>
            </div>
        </div>
    );
}
