import type { BoundaryGeoJson } from '@/lib/geo/boundary-schema';
import { findKelurahanByPoint } from './spatial-cluster';
import type { AutoRoutingSuggestion } from './types';

export type RoutingKelurahanEntry = {
    name: string;
    kecamatan: string;
    boundaryGeojson: BoundaryGeoJson | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
};

export type RoutingHistoryEntry = {
    addressTokens: string[];
    kelurahan: string;
};

function normArea(s?: string | null): string {
    return (s ?? '')
        .trim()
        .toLowerCase()
        .replace(/^(kelurahan|kel\.?|desa|ds\.?)\s+/, '')
        .replace(/\s+/g, ' ');
}

function tokenizeAddress(raw?: string | null): string[] {
    if (!raw) return [];
    return raw
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(
            (t) =>
                t.length >= 3 &&
                ![
                    'jalan',
                    'jln',
                    'gang',
                    'gg',
                    'blok',
                    'nomor',
                    'nomer',
                    'kelurahan',
                    'kel',
                    'desa',
                    'kecamatan',
                    'kec',
                    'kota',
                    'cirebon',
                    'jawa',
                    'barat',
                    'rt',
                    'rw',
                ].includes(t),
        );
}

/**
 * Recommends optimal Kelurahan & Puskesmas routing by fusing:
 * 1) Reverse Point-in-Polygon from patient GPS coordinates (highest weight)
 * 2) Fuzzy token matching of address against master kelurahan names
 * 3) Historical successful corrections from `entity_history` (optional)
 */
export function suggestAutoRouting(input: {
    latitude?: number | null;
    longitude?: number | null;
    addressHint?: string | null;
    currentKelurahan?: string | null;
    kelurahanEntries: readonly RoutingKelurahanEntry[];
    historyHints?: readonly RoutingHistoryEntry[];
}): AutoRoutingSuggestion | null {
    if (input.kelurahanEntries.length === 0) return null;

    const scores = new Map<
        string,
        {
            entry: RoutingKelurahanEntry;
            score: number;
            reasons: string[];
        }
    >();

    const addScore = (
        entry: RoutingKelurahanEntry,
        points: number,
        reason: string,
    ) => {
        const key = normArea(entry.name);
        const curr = scores.get(key) ?? { entry, score: 0, reasons: [] };
        curr.score += points;
        if (!curr.reasons.includes(reason)) {
            curr.reasons.push(reason);
        }
        scores.set(key, curr);
    };

    // 1. Reverse Point-in-Polygon
    if (
        input.latitude !== null &&
        input.latitude !== undefined &&
        input.longitude !== null &&
        input.longitude !== undefined &&
        Number.isFinite(input.latitude) &&
        Number.isFinite(input.longitude)
    ) {
        const pip = findKelurahanByPoint(
            input.latitude,
            input.longitude,
            input.kelurahanEntries,
        );
        if (pip) {
            const matched = input.kelurahanEntries.find(
                (e) => normArea(e.name) === normArea(pip.name),
            );
            if (matched) {
                addScore(
                    matched,
                    65,
                    `Pin GPS berada di dalam poligon Kel. ${matched.name} (Reverse Point-in-Polygon)`,
                );
            }
        }
    }

    // 2. Fuzzy token match on addressHint
    const addrTokens = tokenizeAddress(input.addressHint);
    if (addrTokens.length > 0) {
        const addrJoined = addrTokens.join(' ');
        for (const entry of input.kelurahanEntries) {
            const kelNorm = normArea(entry.name);
            if (!kelNorm) continue;
            if (addrJoined.includes(kelNorm)) {
                addScore(
                    entry,
                    30,
                    `Teks alamat memuat nama Kel. ${entry.name}`,
                );
            } else {
                const kelTokens = kelNorm.split(' ').filter((t) => t.length >= 4);
                const overlap = kelTokens.filter((kt) =>
                    addrTokens.some(
                        (at) => at === kt || at.includes(kt) || kt.includes(at),
                    ),
                );
                if (overlap.length > 0 && overlap.length >= kelTokens.length) {
                    addScore(
                        entry,
                        22,
                        `Kemiripan kata alamat dengan Kel. ${entry.name}`,
                    );
                }
            }
        }
    }

    // 3. Historical correction patterns (non-PII token hints)
    if (input.historyHints && addrTokens.length > 0) {
        const addrSet = new Set(addrTokens);
        const histHits = new Map<string, number>();
        for (const h of input.historyHints) {
            const shared = h.addressTokens.filter((t) => addrSet.has(t)).length;
            if (shared >= 1) {
                const key = normArea(h.kelurahan);
                histHits.set(key, (histHits.get(key) ?? 0) + 1);
            }
        }
        for (const [key, count] of histHits.entries()) {
            const matched = input.kelurahanEntries.find(
                (e) => normArea(e.name) === key,
            );
            if (matched) {
                addScore(
                    matched,
                    Math.min(20, count * 10),
                    `Pola koreksi wilayah historis (${count} kasus serupa)`,
                );
            }
        }
    }

    const ranked = Array.from(scores.values()).sort(
        (a, b) => b.score - a.score,
    );
    const best = ranked[0];
    if (!best || best.score < 22) return null;

    const confidencePercent = Math.min(99, Math.round(best.score));
    return {
        kelurahan: best.entry.name,
        kecamatan: best.entry.kecamatan,
        puskesmasId: best.entry.puskesmasId,
        puskesmasName: best.entry.puskesmasName,
        confidencePercent,
        reasons: best.reasons,
    };
}
