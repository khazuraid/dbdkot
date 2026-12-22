'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import '@/app/map.css';
import type { GeoJsonObject } from 'geojson';
import { Hand, LocateFixed, Lock, MapPin, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import type {
    PublicCaseGeoPoint,
    PublicGhprGeoPoint,
    PublicKelurahanZone,
    PublicLeptoGeoPoint,
    PublicPaghbtbGeoPoint,
    PublicRabiesCenterPin,
} from '@/lib/domain/map-data';
import { formatNumber } from '@/lib/format';
import { computeBoundaryBounds } from '@/lib/geo/boundary-schema';
import {
    buildChoroplethScale,
    getChoroplethBucket,
} from '@/lib/geo/choropleth';
import { escapeHtml } from '@/lib/security';
import { cn } from '@/lib/utils';

export type PublicMapFocusMode = 'all' | 'cluster' | 'sporadic';
export type PublicMapProgramLayer =
    | 'all'
    | 'dbd'
    | 'ghpr'
    | 'paghbtb'
    | 'lepto';

const DEFAULT_CENTER: [number, number] = [-6.72, 108.55];
const DEFAULT_ZOOM = 12;

const GHPR_CHOROPLETH_LIGHT = [
    '#e2e8f0',
    '#fef3c7',
    '#fde68a',
    '#fbbf24',
    '#f59e0b',
    '#d97706',
    '#92400e',
] as const;

const GHPR_CHOROPLETH_DARK = [
    '#1e293b',
    '#451a03',
    '#78350f',
    '#92400e',
    '#b45309',
    '#d97706',
    '#fbbf24',
] as const;

const PAGHBTB_CHOROPLETH_LIGHT = [
    '#e2e8f0',
    '#f3e8ff',
    '#e9d5ff',
    '#c084fc',
    '#9333ea',
    '#7c3aed',
    '#5b21b6',
] as const;

const PAGHBTB_CHOROPLETH_DARK = [
    '#1e293b',
    '#2e1065',
    '#4c1d95',
    '#5b21b6',
    '#7c3aed',
    '#8b5cf6',
    '#a78bfa',
] as const;

const LEPTO_CHOROPLETH_LIGHT = [
    '#e2e8f0',
    '#d1fae5',
    '#a7f3d0',
    '#6ee7b7',
    '#34d399',
    '#059669',
    '#065f46',
] as const;

const LEPTO_CHOROPLETH_DARK = [
    '#1e293b',
    '#022c22',
    '#064e3b',
    '#065f46',
    '#047857',
    '#10b981',
    '#34d399',
] as const;

const LEPTO_CLASS_LABEL: Record<string, string> = {
    SUSPEK: 'Suspek',
    PROBABLE: 'Probable',
    KONFIRMASI: 'Konfirmasi',
};

const PAGHBTB_CATEGORY_LABEL: Record<string, string> = {
    HEWAN_BERBISA: 'Hewan Berbisa',
    TUMBUHAN_JAMUR_BERACUN: 'Tumbuhan / Jamur Beracun',
};

const PAGHBTB_GRADE_LABEL: Record<string, string> = {
    TIDAK_ADA: 'Tanpa Envenomasi',
    LOKAL: 'Lokal',
    SISTEMIK_RINGAN: 'Sistemik Ringan',
    SISTEMIK_SEDANG: 'Sistemik Sedang',
    SISTEMIK_BERAT: 'Sistemik Berat',
    KRITIS: 'Kritis',
};

const ANIMAL_LABEL: Record<string, string> = {
    ANJING: 'Anjing',
    KUCING: 'Kucing',
    MONYET: 'Monyet',
    KELELAWAR: 'Kelelawar',
    MUSANG: 'Musang',
    RUBAH: 'Rubah',
    LAINNYA: 'Lainnya',
};

const EXPOSURE_LABEL: Record<string, string> = {
    KATEGORI_1: 'Kategori I',
    KATEGORI_2: 'Kategori II',
    KATEGORI_3: 'Kategori III',
};

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function PublicCaseMapInner({
    cases,
    ghprCases = [],
    paghbtbCases = [],
    leptoCases = [],
    rabiesCenterPins = [],
    zones = [],
    height = 420,
    fill = false,
    focusMode = 'all',
    focusLabel,
    onResetFocus,
    programLayer,
    onProgramLayerChange,
    hideLayerToggle = false,
}: {
    cases: PublicCaseGeoPoint[];
    ghprCases?: PublicGhprGeoPoint[];
    paghbtbCases?: PublicPaghbtbGeoPoint[];
    leptoCases?: PublicLeptoGeoPoint[];
    rabiesCenterPins?: PublicRabiesCenterPin[];
    zones?: PublicKelurahanZone[];
    height?: number;
    fill?: boolean;
    focusMode?: PublicMapFocusMode;
    focusLabel?: string;
    onResetFocus?: () => void;
    programLayer?: PublicMapProgramLayer;
    onProgramLayerChange?: (layer: PublicMapProgramLayer) => void;
    hideLayerToggle?: boolean;
}) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layersRef = useRef<{
        zones: L.LayerGroup;
        rings: L.LayerGroup;
        facilities: L.LayerGroup;
        markers: L.LayerGroup | null;
    } | null>(null);
    const hasMountedLayersRef = useRef(false);
    const [ready, setReady] = useState(false);
    const [basemap, setBasemap] = useState<'carto' | 'osm'>('carto');
    const [internalLayer, setInternalLayer] =
        useState<PublicMapProgramLayer>('all');
    const [isCoarsePointer, setIsCoarsePointer] = useState(false);
    const [panUnlocked, setPanUnlocked] = useState(false);
    const panLocked = isCoarsePointer && !panUnlocked;

    const activeLayer = programLayer ?? internalLayer;
    const setActiveLayer = (next: PublicMapProgramLayer) => {
        if (programLayer === undefined) {
            setInternalLayer(next);
        }
        onProgramLayerChange?.(next);
    };

    const showDbd = activeLayer === 'all' || activeLayer === 'dbd';
    const showGhpr = activeLayer === 'all' || activeLayer === 'ghpr';
    const showPaghbtb = activeLayer === 'all' || activeLayer === 'paghbtb';
    const showLepto = activeLayer === 'all' || activeLayer === 'lepto';

    const choroplethScale = useMemo(
        () =>
            buildChoroplethScale(
                zones.map((z) =>
                    activeLayer === 'dbd'
                        ? z.reportCount
                        : activeLayer === 'ghpr'
                          ? z.ghprCount
                          : activeLayer === 'paghbtb'
                            ? z.paghbtbCount
                            : activeLayer === 'lepto'
                              ? z.leptoCount
                              : z.reportCount +
                                z.ghprCount +
                                z.paghbtbCount +
                                z.leptoCount,
                ),
            ),
        [zones, activeLayer],
    );

    const clusterCount = cases.filter((c) => Boolean(c.clusterId)).length;
    const focusedDbdCount = !showDbd
        ? 0
        : focusMode === 'cluster'
          ? clusterCount
          : focusMode === 'sporadic'
            ? cases.length - clusterCount
            : cases.length;
    const visibleGhprCount = showGhpr ? ghprCases.length : 0;
    const visiblePaghbtbCount = showPaghbtb ? paghbtbCases.length : 0;
    const visibleLeptoCount = showLepto ? leptoCases.length : 0;
    const visibleRcCount = showGhpr ? rabiesCenterPins.length : 0;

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
            facilities: L.layerGroup().addTo(map),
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

    // 2. Sync choropleth zones, DBD/GHPR markers, Rabies Center pins, and camera focus
    useEffect(() => {
        const map = mapRef.current;
        const layers = layersRef.current;
        if (!map || !layers) return;

        // 2a. Choropleth polygons
        layers.zones.clearLayers();
        const zoneCoords: [number, number][] = [];
        if (zones.length > 0) {
            const borderColor = isDark ? '#0f172a' : '#ffffff';
            const hoverBorder = isDark ? '#f8fafc' : '#0f172a';
            for (const z of zones) {
                const countForLayer =
                    activeLayer === 'dbd'
                        ? z.reportCount
                        : activeLayer === 'ghpr'
                          ? z.ghprCount
                          : activeLayer === 'paghbtb'
                            ? z.paghbtbCount
                            : activeLayer === 'lepto'
                              ? z.leptoCount
                              : z.reportCount +
                                z.ghprCount +
                                z.paghbtbCount +
                                z.leptoCount;
                const bucket = getChoroplethBucket(
                    countForLayer,
                    choroplethScale,
                    isDark,
                );
                const fillColor =
                    activeLayer === 'ghpr'
                        ? isDark
                            ? GHPR_CHOROPLETH_DARK[bucket.level]
                            : GHPR_CHOROPLETH_LIGHT[bucket.level]
                        : activeLayer === 'paghbtb'
                          ? isDark
                              ? PAGHBTB_CHOROPLETH_DARK[bucket.level]
                              : PAGHBTB_CHOROPLETH_LIGHT[bucket.level]
                          : activeLayer === 'lepto'
                            ? isDark
                                ? LEPTO_CHOROPLETH_DARK[bucket.level]
                                : LEPTO_CHOROPLETH_LIGHT[bucket.level]
                            : bucket.color;

                const baseStyle: L.PathOptions = {
                    color: borderColor,
                    weight: 1.2,
                    fillColor,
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
                            <div style="margin-top:4px;display:flex;flex-direction:column;gap:2px;">
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:#29618a;"></span>
                                    <span>DBD: <strong>${escapeHtml(formatNumber(z.reportCount))}</strong> kasus</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:#d97706;"></span>
                                    <span>GHPR: <strong>${escapeHtml(formatNumber(z.ghprCount))}</strong> kasus</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:#7c3aed;"></span>
                                    <span>PAGHBTB: <strong>${escapeHtml(formatNumber(z.paghbtbCount))}</strong> kasus</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:#059669;"></span>
                                    <span>Leptospirosis: <strong>${escapeHtml(formatNumber(z.leptoCount))}</strong> kasus</span>
                                </div>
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

        // 2b. Markers, 100m Cluster Rings, and Rabies Center Pins
        layers.rings.clearLayers();
        layers.facilities.clearLayers();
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

        if (showDbd) {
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
        }

        if (showGhpr) {
            for (const g of ghprCases) {
                const isKat3 = g.exposureCategory === 'KATEGORI_3';
                allLatLngs.push([g.lat, g.lng]);
                if (activeLayer === 'ghpr') {
                    focusLatLngs.push([g.lat, g.lng]);
                }

                const marker = L.circleMarker([g.lat, g.lng], {
                    radius: 7,
                    color: '#ffffff',
                    weight: 1.8,
                    opacity: 1,
                    fillColor: isKat3 ? '#ea580c' : '#d97706',
                    fillOpacity: 0.94,
                });

                const safeCat = escapeHtml(
                    EXPOSURE_LABEL[g.exposureCategory] ?? g.exposureCategory,
                );
                const safeAnimal = escapeHtml(
                    ANIMAL_LABEL[g.animalType] ?? g.animalType,
                );
                const safeKelurahan = g.kelurahan
                    ? `Kel. ${escapeHtml(g.kelurahan)}`
                    : g.kecamatan
                      ? `Kec. ${escapeHtml(g.kecamatan)}`
                      : 'Wilayah Kota';

                const popupHtml = `
                    <div style="font-family: inherit; min-width: 185px; padding: 2px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                            <span style="font-size: 12px; font-weight: 700; color: #b45309;">
                                Kasus GHPR (Rabies)
                            </span>
                            <span style="font-size: 10px; background: ${isKat3 ? '#ffedd5' : '#fef3c7'}; color: ${isKat3 ? '#c2410c' : '#92400e'}; padding: 2px 6px; border-radius: 999px; font-weight: 600;">
                                ${safeCat}
                            </span>
                        </div>
                        <div style="font-size: 11px; color: #52525b; line-height: 1.45;">
                            <div>Hewan: <strong>${safeAnimal}</strong></div>
                            <div>Wilayah: <strong>${safeKelurahan}</strong></div>
                            <div style="margin-top: 4px; font-size: 10px; color: #71717a; border-top: 1px solid #f4f4f5; padding-top: 3px;">
                                Data spasial terverifikasi (Anonim)
                            </div>
                        </div>
                    </div>
                `;
                marker.bindPopup(popupHtml, { maxWidth: 250 });
                clusterGroup.addLayer(marker);
            }

            const rcIcon = L.divIcon({
                className: '',
                iconSize: [22, 22],
                iconAnchor: [11, 11],
                html: '<div style="width:22px;height:22px;border-radius:999px;background:#0f766e;color:#ffffff;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.32);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;line-height:1;">+</div>',
            });

            for (const rc of rabiesCenterPins) {
                allLatLngs.push([rc.lat, rc.lng]);
                if (activeLayer === 'ghpr') {
                    focusLatLngs.push([rc.lat, rc.lng]);
                }

                const pin = L.marker([rc.lat, rc.lng], { icon: rcIcon });
                const safeName = escapeHtml(rc.name);
                const safeType = escapeHtml(
                    rc.type === 'RUMAH_SAKIT'
                        ? 'Rumah Sakit'
                        : rc.type === 'PUSKESMAS'
                          ? 'Puskesmas'
                          : rc.type,
                );
                const safeAddr = rc.address
                    ? `<div>${escapeHtml(rc.address)}</div>`
                    : '';
                const safePhone = rc.phoneNumber
                    ? `<div style="margin-top:3px;">Telp: <strong>${escapeHtml(rc.phoneNumber)}</strong></div>`
                    : '';

                pin.bindPopup(
                    `<div style="font-family: inherit; min-width: 190px; padding: 2px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
                            <span style="font-size:11px;font-weight:700;color:#0f766e;text-transform:uppercase;letter-spacing:0.04em;">Rabies Center</span>
                            <span style="font-size:10px;background:#ccfbf1;color:#115e59;padding:2px 6px;border-radius:999px;font-weight:600;">${safeType}</span>
                        </div>
                        <div style="font-size:12.5px;font-weight:700;color:#0f172a;margin-bottom:3px;">${safeName}</div>
                        <div style="font-size:11px;color:#52525b;line-height:1.4;">${safeAddr}${safePhone}</div>
                    </div>`,
                    { maxWidth: 260 },
                );
                layers.facilities.addLayer(pin);
            }
        }

        if (showPaghbtb) {
            for (const p of paghbtbCases) {
                allLatLngs.push([p.lat, p.lng]);
                if (activeLayer === 'paghbtb') {
                    focusLatLngs.push([p.lat, p.lng]);
                }

                const marker = L.circleMarker([p.lat, p.lng], {
                    radius: 7,
                    color: '#ffffff',
                    weight: 1.8,
                    opacity: 1,
                    fillColor: isDark ? '#a78bfa' : '#7c3aed',
                    fillOpacity: 0.94,
                });

                const safeCat = escapeHtml(
                    PAGHBTB_CATEGORY_LABEL[p.agentCategory] ?? p.agentCategory,
                );
                const safeGrade = escapeHtml(
                    PAGHBTB_GRADE_LABEL[p.envenomationGrade] ??
                        p.envenomationGrade,
                );
                const safeKelurahan = p.kelurahan
                    ? `Kel. ${escapeHtml(p.kelurahan)}`
                    : p.kecamatan
                      ? `Kec. ${escapeHtml(p.kecamatan)}`
                      : 'Wilayah Kota';

                const popupHtml = `
                    <div style="font-family: inherit; min-width: 190px; padding: 2px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                            <span style="font-size: 12px; font-weight: 700; color: #6d28d9;">
                                Kasus PAGHBTB
                            </span>
                            ${
                                p.antivenomGiven
                                    ? '<span style="font-size: 10px; background: #ede9fe; color: #5b21b6; padding: 2px 6px; border-radius: 999px; font-weight: 600;">Antivenom Diberikan</span>'
                                    : ''
                            }
                        </div>
                        <div style="font-size: 11px; color: #52525b; line-height: 1.45;">
                            <div>Kategori: <strong>${safeCat}</strong></div>
                            <div>Derajat: <strong>${safeGrade}</strong></div>
                            <div>Wilayah: <strong>${safeKelurahan}</strong></div>
                            <div style="margin-top: 4px; font-size: 10px; color: #71717a; border-top: 1px solid #f4f4f5; padding-top: 3px;">
                                Data spasial terverifikasi (Anonim)
                            </div>
                        </div>
                    </div>
                `;
                marker.bindPopup(popupHtml, { maxWidth: 250 });
                clusterGroup.addLayer(marker);
            }
        }

        if (showLepto) {
            for (const l of leptoCases) {
                allLatLngs.push([l.lat, l.lng]);
                if (activeLayer === 'lepto') {
                    focusLatLngs.push([l.lat, l.lng]);
                }

                const marker = L.circleMarker([l.lat, l.lng], {
                    radius: 7,
                    color: l.isKlbAlert ? '#e11d48' : '#ffffff',
                    weight: l.isKlbAlert ? 2.2 : 1.8,
                    opacity: 1,
                    fillColor: isDark ? '#34d399' : '#059669',
                    fillOpacity: 0.94,
                });

                const safeClass = escapeHtml(
                    LEPTO_CLASS_LABEL[l.caseClass] ?? l.caseClass,
                );
                const safeKelurahan = l.kelurahan
                    ? `Kel. ${escapeHtml(l.kelurahan)}`
                    : l.kecamatan
                      ? `Kec. ${escapeHtml(l.kecamatan)}`
                      : 'Wilayah Kota';

                const popupHtml = `
                    <div style="font-family: inherit; min-width: 190px; padding: 2px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                            <span style="font-size: 12px; font-weight: 700; color: #047857;">
                                Kasus Leptospirosis
                            </span>
                            <span style="font-size: 10px; background: #d1fae5; color: #065f46; padding: 2px 6px; border-radius: 999px; font-weight: 600;">
                                ${safeClass}
                            </span>
                        </div>
                        <div style="font-size: 11px; color: #52525b; line-height: 1.45;">
                            ${
                                l.isKlbAlert
                                    ? '<div style="margin-bottom:3px;color:#be123c;font-weight:600;">Sinyal Kewaspadaan KLB</div>'
                                    : ''
                            }
                            <div>Wilayah: <strong>${safeKelurahan}</strong></div>
                            <div style="margin-top: 4px; font-size: 10px; color: #71717a; border-top: 1px solid #f4f4f5; padding-top: 3px;">
                                Data spasial terverifikasi (Anonim)
                            </div>
                        </div>
                    </div>
                `;
                marker.bindPopup(popupHtml, { maxWidth: 250 });
                clusterGroup.addLayer(marker);
            }
        }

        clusterGroup.addTo(map);
        layers.markers = clusterGroup;

        const targetLatLngs =
            (focusMode !== 'all' ||
                activeLayer === 'ghpr' ||
                activeLayer === 'paghbtb' ||
                activeLayer === 'lepto') &&
            focusLatLngs.length > 0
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
    }, [
        cases,
        ghprCases,
        paghbtbCases,
        leptoCases,
        rabiesCenterPins,
        zones,
        focusMode,
        activeLayer,
        showDbd,
        showGhpr,
        showPaghbtb,
        showLepto,
        choroplethScale,
        isDark,
    ]);

    function resetView() {
        onResetFocus?.();
        if (!mapRef.current) return;
        const shouldAnimate = !prefersReducedMotion();
        const coords: [number, number][] = [];
        if (showDbd) {
            for (const c of cases) coords.push([c.lat, c.lng]);
        }
        if (showGhpr) {
            for (const g of ghprCases) coords.push([g.lat, g.lng]);
            for (const rc of rabiesCenterPins) coords.push([rc.lat, rc.lng]);
        }
        if (showPaghbtb) {
            for (const p of paghbtbCases) coords.push([p.lat, p.lng]);
        }
        if (showLepto) {
            for (const l of leptoCases) coords.push([l.lat, l.lng]);
        }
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

    const mapTitle =
        activeLayer === 'dbd'
            ? 'Sebaran DBD'
            : activeLayer === 'ghpr'
              ? 'Sebaran GHPR & Rabies Center'
              : activeLayer === 'paghbtb'
                ? 'Sebaran PAGHBTB (Bisa & Racun)'
                : activeLayer === 'lepto'
                  ? 'Sebaran Leptospirosis'
                  : 'Peta sebaran terpadu';

    const gradientStyle =
        activeLayer === 'ghpr'
            ? isDark
                ? 'linear-gradient(90deg,#1e293b,#78350f,#d97706,#fbbf24)'
                : 'linear-gradient(90deg,#e2e8f0,#fde68a,#f59e0b,#92400e)'
            : activeLayer === 'paghbtb'
              ? isDark
                  ? 'linear-gradient(90deg,#1e293b,#4c1d95,#7c3aed,#a78bfa)'
                  : 'linear-gradient(90deg,#e2e8f0,#e9d5ff,#9333ea,#5b21b6)'
              : activeLayer === 'lepto'
                ? isDark
                    ? 'linear-gradient(90deg,#1e293b,#064e3b,#059669,#34d399)'
                    : 'linear-gradient(90deg,#e2e8f0,#a7f3d0,#34d399,#065f46)'
                : isDark
                  ? 'linear-gradient(90deg,#1e293b,#1e3a5f,#2b82b8,#7dd3fc)'
                  : 'linear-gradient(90deg,#e2e8f0,#bae6fd,#4895c7,#163a59)';

    return (
        <div
            className={
                fill
                    ? 'relative flex h-full min-h-[340px] flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]'
                    : 'relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]'
            }
        >
            {/* Compact Top Bar inside Map Frame */}
            <div className="flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-foreground">
                            {mapTitle}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                            Titik GPS anonim (~330 m) · Tanpa GPS tampil di
                            zona kelurahan
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={resetView}
                        aria-label="Pusatkan peta"
                        title="Pusatkan peta"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--raised)] hover:text-foreground active:scale-[0.96] sm:hidden"
                    >
                        <LocateFixed className="size-4" strokeWidth={1.5} />
                    </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:justify-end">
                    {!hideLayerToggle ? (
                        <div
                            role="group"
                            aria-label="Filter program pada peta"
                            className="inline-flex max-w-full min-w-0 items-center overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-[11px]"
                        >
                            {(
                                [
                                    { id: 'all', label: 'Semua' },
                                    { id: 'dbd', label: 'DBD' },
                                    { id: 'ghpr', label: 'GHPR' },
                                    { id: 'paghbtb', label: 'PAGHBTB' },
                                    { id: 'lepto', label: 'Lepto' },
                                ] as const
                            ).map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setActiveLayer(opt.id)}
                                    aria-pressed={activeLayer === opt.id}
                                    className={cn(
                                        'h-6 shrink-0 cursor-pointer rounded-[5px] px-2 font-medium whitespace-nowrap transition-colors',
                                        activeLayer === opt.id
                                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    ) : null}

                    <div
                        role="group"
                        aria-label="Pilih gaya peta dasar"
                        className="inline-flex shrink-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-[11px]"
                    >
                        <button
                            type="button"
                            onClick={() => setBasemap('carto')}
                            aria-pressed={basemap === 'carto'}
                            className={cn(
                                'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                basemap === 'carto'
                                    ? 'bg-[var(--surface)] text-foreground'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Mono
                        </button>
                        <button
                            type="button"
                            onClick={() => setBasemap('osm')}
                            aria-pressed={basemap === 'osm'}
                            className={cn(
                                'h-6 cursor-pointer rounded-[5px] px-2 font-medium transition-colors',
                                basemap === 'osm'
                                    ? 'bg-[var(--surface)] text-foreground'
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
                        className="hidden size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--raised)] hover:text-foreground active:scale-[0.96] sm:inline-flex"
                    >
                        <LocateFixed className="size-4" strokeWidth={1.5} />
                    </button>
                </div>
            </div>

            {/* Native Leaflet Map Container with smooth loading crossfade */}
            <div
                className={cn(
                    fill
                        ? 'relative isolate z-0 min-h-0 flex-1'
                        : 'relative isolate z-0',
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
                                ? 'absolute bottom-8 left-3 z-[400] inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--accent-ink)] shadow-[var(--elev-pop)]'
                                : 'absolute bottom-8 left-3 z-[400] inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 text-[12px] font-medium text-foreground shadow-[var(--elev-pop)] backdrop-blur-sm'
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
                {focusMode !== 'all' && focusLabel && showDbd ? (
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
                            ({focusedDbdCount})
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

            {/* Bottom Legend */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-[11.5px] text-muted-foreground sm:px-4 sm:py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {zones.length > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                aria-hidden
                                className="h-2.5 w-10 rounded-full border border-black/10"
                                style={{ background: gradientStyle }}
                            />
                            <span>Kepadatan kelurahan</span>
                        </span>
                    )}
                    {showDbd && (
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[#29618a]"
                            />
                            {focusedDbdCount} DBD
                        </span>
                    )}
                    {showDbd && clusterCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-[var(--negative)]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[var(--negative)]"
                            />
                            {clusterCount} klaster
                        </span>
                    )}
                    {showGhpr && (
                        <span className="inline-flex items-center gap-1.5 text-[#b45309] dark:text-[#fbbf24]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[#d97706]"
                            />
                            {visibleGhprCount} GHPR
                        </span>
                    )}
                    {showGhpr && visibleRcCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 text-[#0f766e] dark:text-[#2dd4bf]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[#0f766e]"
                            />
                            {visibleRcCount} Rabies Center
                        </span>
                    )}
                    {showPaghbtb && (
                        <span className="inline-flex items-center gap-1.5 text-[#6d28d9] dark:text-[#c4b5fd]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[#7c3aed] dark:bg-[#a78bfa]"
                            />
                            {visiblePaghbtbCount} PAGHBTB
                        </span>
                    )}
                    {showLepto && (
                        <span className="inline-flex items-center gap-1.5 text-[#047857] dark:text-[#6ee7b7]">
                            <span
                                aria-hidden
                                className="size-2 rounded-full bg-[#059669] dark:bg-[#34d399]"
                            />
                            {visibleLeptoCount} Lepto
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
