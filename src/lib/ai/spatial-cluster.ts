import type {
    BoundaryGeoJson,
    Position,
} from '@/lib/geo/boundary-schema';
import { haversineMeters } from '@/lib/spatial-cluster';
import type {
    AiAlertSeverity,
    AiProgram,
    CoordinateValidationResult,
    SpatialClusterItem,
} from './types';

export const MODULE_CLUSTER_RULES: Record<
    Exclude<AiProgram, 'ALL'>,
    { radiusMeters: number; windowDays: number; minCases: number }
> = {
    DBD: { radiusMeters: 100, windowDays: 14, minCases: 2 },
    GHPR: { radiusMeters: 500, windowDays: 30, minCases: 2 },
    LEPTO: { radiusMeters: 300, windowDays: 21, minCases: 2 },
    PAGHBTB: { radiusMeters: 500, windowDays: 30, minCases: 2 },
};

export type MultiClusterPoint = {
    id: string;
    program: Exclude<AiProgram, 'ALL'>;
    latitude: number;
    longitude: number;
    createdAt: Date;
    kelurahan: string | null;
    kecamatan: string | null;
    institutionId: string | null;
};

// Grid cell ~0.005 deg (~550m at equator / Cirebon latitude ~-6.71)
const GRID_CELL_DEG = 0.005;

function gridKey(lat: number, lng: number): string {
    return `${Math.floor(lat / GRID_CELL_DEG)}:${Math.floor(lng / GRID_CELL_DEG)}`;
}

/**
 * Grid-bucketed multi-module spatial-temporal cluster detector (~O(n)).
 * Covers DBD (<=100m, 14d), GHPR (<=500m, 30d), LEPTO (<=300m, 21d), PAGHBTB (<=500m, 30d).
 */
export function detectMultiModuleClusters(
    points: readonly MultiClusterPoint[],
): SpatialClusterItem[] {
    const byProgram = new Map<
        Exclude<AiProgram, 'ALL'>,
        MultiClusterPoint[]
    >();
    for (const p of points) {
        if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) {
            continue;
        }
        if (Math.abs(p.latitude) < 0.0001 && Math.abs(p.longitude) < 0.0001) {
            continue;
        }
        const list = byProgram.get(p.program) ?? [];
        list.push(p);
        byProgram.set(p.program, list);
    }

    const clusters: SpatialClusterItem[] = [];

    for (const [program, pts] of byProgram.entries()) {
        const rule = MODULE_CLUSTER_RULES[program];
        const windowMs = rule.windowDays * 86_400_000;
        const buckets = new Map<string, MultiClusterPoint[]>();

        for (const p of pts) {
            const key = gridKey(p.latitude, p.longitude);
            const bucket = buckets.get(key) ?? [];
            bucket.push(p);
            buckets.set(key, bucket);
        }

        const visited = new Set<string>();

        for (const seed of pts) {
            if (visited.has(seed.id)) continue;

            // BFS connected component within radius & window
            const component: MultiClusterPoint[] = [];
            const queue: MultiClusterPoint[] = [seed];
            visited.add(seed.id);

            while (queue.length > 0) {
                const curr = queue.shift()!;
                component.push(curr);

                const baseLatIdx = Math.floor(curr.latitude / GRID_CELL_DEG);
                const baseLngIdx = Math.floor(curr.longitude / GRID_CELL_DEG);

                for (let dLat = -1; dLat <= 1; dLat++) {
                    for (let dLng = -1; dLng <= 1; dLng++) {
                        const neighbors = buckets.get(
                            `${baseLatIdx + dLat}:${baseLngIdx + dLng}`,
                        );
                        if (!neighbors) continue;
                        for (const cand of neighbors) {
                            if (visited.has(cand.id)) continue;
                            if (
                                Math.abs(
                                    curr.createdAt.getTime() -
                                        cand.createdAt.getTime(),
                                ) > windowMs
                            ) {
                                continue;
                            }
                            const dist = haversineMeters(
                                curr.latitude,
                                curr.longitude,
                                cand.latitude,
                                cand.longitude,
                            );
                            if (dist <= rule.radiusMeters) {
                                visited.add(cand.id);
                                queue.push(cand);
                            }
                        }
                    }
                }
            }

            if (component.length < rule.minCases) continue;

            component.sort(
                (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
            );
            const centerLat =
                component.reduce((s, p) => s + p.latitude, 0) / component.length;
            const centerLng =
                component.reduce((s, p) => s + p.longitude, 0) / component.length;
            const last = component.at(-1)!;
            const first = component[0];
            const dateTag = last.createdAt
                .toISOString()
                .slice(0, 10)
                .replace(/-/g, '');
            const clusterId = `AI-${program}-${dateTag}-${first.id.slice(0, 6).toUpperCase()}`;

            const severity: AiAlertSeverity =
                component.length >= 4 || (program === 'GHPR' && component.length >= 3)
                    ? 'CRITICAL'
                    : component.length >= 2
                      ? 'HIGH'
                      : 'MEDIUM';

            clusters.push({
                clusterId,
                program,
                radiusMeters: rule.radiusMeters,
                windowDays: rule.windowDays,
                caseCount: component.length,
                kelurahan: last.kelurahan ?? first.kelurahan,
                kecamatan: last.kecamatan ?? first.kecamatan,
                institutionId: last.institutionId ?? first.institutionId,
                centerLat: Number(centerLat.toFixed(6)),
                centerLng: Number(centerLng.toFixed(6)),
                severity,
                firstCaseAt: first.createdAt.toISOString(),
                lastCaseAt: last.createdAt.toISOString(),
                reportIds: component.map((c) => c.id),
            });
        }
    }

    clusters.sort((a, b) => b.caseCount - a.caseCount);
    return clusters;
}

// ---------------------------------------------------------------------------
// Ray Casting Point-in-Polygon & Coordinate Guard
// ---------------------------------------------------------------------------

function pointInRing(lat: number, lng: number, ring: Position[]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0]; // lng
        const yi = ring[i][1]; // lat
        const xj = ring[j][0];
        const yj = ring[j][1];

        const intersect =
            yi > lat !== yj > lat &&
            lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
        if (intersect) inside = !inside;
    }
    return inside;
}

function pointInPolygonCoords(
    lat: number,
    lng: number,
    polygon: Position[][],
): boolean {
    if (polygon.length === 0) return false;
    if (!pointInRing(lat, lng, polygon[0])) return false;
    // Exclude holes
    for (let h = 1; h < polygon.length; h++) {
        if (pointInRing(lat, lng, polygon[h])) return false;
    }
    return true;
}

export function isPointInBoundary(
    lat: number,
    lng: number,
    boundary: BoundaryGeoJson | null | undefined,
): boolean {
    if (!boundary) return false;
    if (boundary.type === 'Polygon') {
        return pointInPolygonCoords(lat, lng, boundary.coordinates);
    }
    for (const poly of boundary.coordinates) {
        if (pointInPolygonCoords(lat, lng, poly)) return true;
    }
    return false;
}

function boundaryCentroid(boundary: BoundaryGeoJson): {
    lat: number;
    lng: number;
} | null {
    const ring =
        boundary.type === 'Polygon'
            ? boundary.coordinates[0]
            : boundary.coordinates[0]?.[0];
    if (!ring || ring.length === 0) return null;
    let sumLat = 0;
    let sumLng = 0;
    for (const [lng, lat] of ring) {
        sumLat += lat;
        sumLng += lng;
    }
    return { lat: sumLat / ring.length, lng: sumLng / ring.length };
}

export type KelurahanBoundaryEntry = {
    name: string;
    kecamatan: string;
    boundaryGeojson: BoundaryGeoJson | null;
};

function normArea(s?: string | null): string {
    return (s ?? '')
        .trim()
        .toLowerCase()
        .replace(/^(kelurahan|kel\.?|desa|ds\.?)\s+/, '')
        .replace(/\s+/g, ' ');
}

/** Cirebon bounding envelope (generous buffer for adjacent kabupaten/kota). */
const CIREBON_LAT_MIN = -7.6;
const CIREBON_LAT_MAX = -5.8;
const CIREBON_LNG_MIN = 107.6;
const CIREBON_LNG_MAX = 109.5;

function inCirebonRegion(lat: number, lng: number): boolean {
    return (
        lat >= CIREBON_LAT_MIN &&
        lat <= CIREBON_LAT_MAX &&
        lng >= CIREBON_LNG_MIN &&
        lng <= CIREBON_LNG_MAX
    );
}

/**
 * Reverse Point-in-Polygon lookup across kelurahan GeoJSON boundaries.
 */
export function findKelurahanByPoint(
    lat: number,
    lng: number,
    boundaries: readonly KelurahanBoundaryEntry[],
): { name: string; kecamatan: string } | null {
    for (const entry of boundaries) {
        if (
            entry.boundaryGeojson &&
            isPointInBoundary(lat, lng, entry.boundaryGeojson)
        ) {
            return { name: entry.name, kecamatan: entry.kecamatan };
        }
    }
    return null;
}

/**
 * Validates lat/lng against Null Island, Swapped Lat/Lng, Missing Minus Sign,
 * Cirebon envelope, and Kelurahan Point-in-Polygon (plus Reverse-Polygon hint).
 */
export function validateCoordinates(
    lat: number | null | undefined,
    lng: number | null | undefined,
    selectedKelurahan: string | null | undefined,
    boundaries: readonly KelurahanBoundaryEntry[],
): CoordinateValidationResult | null {
    if (
        lat === null ||
        lat === undefined ||
        lng === null ||
        lng === undefined ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng)
    ) {
        return null;
    }

    // 1. Null Island (0, 0)
    if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) {
        return {
            isValid: false,
            issue: 'NULL_ISLAND',
            message:
                'Koordinat berada di titik (0, 0) / Null Island — silakan tentukan lokasi aktual pada peta.',
            detectedKelurahan: null,
            detectedKecamatan: null,
            distanceMeters: null,
        };
    }

    // 2. Swapped Lat/Lng (e.g. lat ~108.55, lng ~-6.71)
    if (inCirebonRegion(lng, lat) && !inCirebonRegion(lat, lng)) {
        const reverse = findKelurahanByPoint(lng, lat, boundaries);
        return {
            isValid: false,
            issue: 'SWAPPED_LAT_LNG',
            message: `Koordinat tampak tertukar (lat=${lat.toFixed(4)}, lng=${lng.toFixed(4)}). Nilai yang benar kemungkinan lat=${lng.toFixed(5)}, lng=${lat.toFixed(5)}.`,
            detectedKelurahan: reverse?.name ?? null,
            detectedKecamatan: reverse?.kecamatan ?? null,
            distanceMeters: null,
            autoFixLat: lng,
            autoFixLng: lat,
            autoFixLabel: 'Tukar Lat/Lng otomatis',
        };
    }

    // 3. Missing minus sign (lat > 0 for Southern Hemisphere Cirebon)
    if (lat > 0 && inCirebonRegion(-lat, lng)) {
        const reverse = findKelurahanByPoint(-lat, lng, boundaries);
        return {
            isValid: false,
            issue: 'MISSING_MINUS_SIGN',
            message: `Tanda minus (-) pada latitude tampaknya terlewat (lat=${lat.toFixed(4)}). Wilayah Cirebon berada di lintang selatan (${(-lat).toFixed(5)}).`,
            detectedKelurahan: reverse?.name ?? null,
            detectedKecamatan: reverse?.kecamatan ?? null,
            distanceMeters: null,
            autoFixLat: -lat,
            autoFixLng: lng,
            autoFixLabel: 'Tambahkan tanda minus (-) latitude',
        };
    }

    // 4. Out of wider Cirebon region
    if (!inCirebonRegion(lat, lng)) {
        return {
            isValid: false,
            issue: 'OUT_OF_REGION',
            message: `Koordinat (${lat.toFixed(4)}, ${lng.toFixed(4)}) berada di luar wilayah Cirebon & sekitarnya. Pastikan titik GPS benar atau jalur Lintas Wilayah sesuai.`,
            detectedKelurahan: null,
            detectedKecamatan: null,
            distanceMeters: null,
        };
    }

    // 5. Point-in-Polygon vs selected kelurahan
    const targetNorm = normArea(selectedKelurahan);
    if (!targetNorm || boundaries.length === 0) {
        const reverse = findKelurahanByPoint(lat, lng, boundaries);
        return {
            isValid: true,
            issue: 'NONE',
            message: null,
            detectedKelurahan: reverse?.name ?? null,
            detectedKecamatan: reverse?.kecamatan ?? null,
            distanceMeters: null,
        };
    }

    const selectedEntry = boundaries.find(
        (b) => normArea(b.name) === targetNorm,
    );
    if (selectedEntry?.boundaryGeojson) {
        const inside = isPointInBoundary(
            lat,
            lng,
            selectedEntry.boundaryGeojson,
        );
        if (!inside) {
            const reverse = findKelurahanByPoint(lat, lng, boundaries);
            const centroid = boundaryCentroid(selectedEntry.boundaryGeojson);
            const dist = centroid
                ? Math.round(
                      haversineMeters(lat, lng, centroid.lat, centroid.lng),
                  )
                : null;
            const revLabel = reverse
                ? ` Titik GPS sebenarnya berada di Kel. ${reverse.name} (Kec. ${reverse.kecamatan}).`
                : '';
            return {
                isValid: false,
                issue: 'OUT_OF_POLYGON',
                message: `Pin GPS berada di luar poligon Kel. ${selectedEntry.name}${dist ? ` (~${dist} m dari pusat kelurahan)` : ''}.${revLabel}`,
                detectedKelurahan: reverse?.name ?? null,
                detectedKecamatan: reverse?.kecamatan ?? null,
                distanceMeters: dist,
            };
        }
    }

    return {
        isValid: true,
        issue: 'NONE',
        message: null,
        detectedKelurahan: selectedEntry?.name ?? null,
        detectedKecamatan: selectedEntry?.kecamatan ?? null,
        distanceMeters: 0,
    };
}
