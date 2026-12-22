'use server';

import { consumeRateLimit } from '@/lib/rate-limit';
import { safeFetch } from '@/lib/security-server';
import { requireActor } from '@/lib/session';

export type GeocodeResult = {
    ok: boolean;
    lat?: number;
    lng?: number;
    displayName?: string;
    isFallback?: boolean;
    error?: string;
};

/**
 * PII-safe Nominatim geocoding for any program module (DBD, GHPR, PAGHBTB,
 * Leptospirosis). Sends only administrative area tokens (kelurahan, kecamatan,
 * kota) — never the full street address — and lets the user refine the pin
 * locally on the Leaflet map.
 */
export async function geocodeDomicileAddress(params: {
    address?: string;
    kelurahan?: string;
    kecamatan?: string;
    kota?: string;
}): Promise<GeocodeResult> {
    const actor = await requireActor();

    const rate = await consumeRateLimit(`geocode:${actor.userId}`, 60, 20);
    if (!rate.allowed) {
        return {
            ok: false,
            error: 'Terlalu banyak permintaan pencarian lokasi. Coba sebentar lagi.',
        };
    }

    const NOMINATIM_SEARCH =
        process.env.NOMINATIM_URL ??
        'https://nominatim.openstreetmap.org/search';

    const clean = (s?: string) => (s ?? '').trim();
    const kel = clean(params.kelurahan);
    const kec = clean(params.kecamatan);
    const kota = clean(params.kota);

    const queries: { q: string; isFallback: boolean }[] = [];

    if (kel && (kec || kota)) {
        queries.push({
            q: [`Kelurahan ${kel}`, kec, kota, 'Indonesia']
                .filter(Boolean)
                .join(', '),
            isFallback: false,
        });
        queries.push({
            q: [kel, kec, kota, 'Indonesia'].filter(Boolean).join(', '),
            isFallback: true,
        });
    }

    if (kec && kota) {
        queries.push({
            q: [`Kecamatan ${kec}`, kota, 'Indonesia']
                .filter(Boolean)
                .join(', '),
            isFallback: true,
        });
    } else if (kota) {
        queries.push({
            q: [kota, 'Indonesia'].filter(Boolean).join(', '),
            isFallback: true,
        });
    }

    if (queries.length === 0) {
        return {
            ok: false,
            error: 'Mohon isi alamat domisili atau pilih kelurahan/kecamatan terlebih dahulu.',
        };
    }

    for (const { q, isFallback } of queries) {
        try {
            const url = new URL(NOMINATIM_SEARCH);
            url.searchParams.set('q', q);
            url.searchParams.set('format', 'jsonv2');
            url.searchParams.set('countrycodes', 'id');
            url.searchParams.set('limit', '1');

            const res = await safeFetch(url.toString(), {
                headers: {
                    Accept: 'application/json',
                    'Accept-Language': 'id,en;q=0.8',
                    'User-Agent': 'wali-epi-surveilans/1.0',
                },
                signal: AbortSignal.timeout(6000),
            });

            if (!res.ok) continue;

            const items = (await res.json()) as {
                lat?: string;
                lon?: string;
                display_name?: string;
            }[];

            if (Array.isArray(items) && items.length > 0) {
                const first = items[0];
                const lat = Number(first?.lat);
                const lng = Number(first?.lon);
                if (Number.isFinite(lat) && Number.isFinite(lng)) {
                    return {
                        ok: true,
                        lat: Math.round(lat * 1_000_000) / 1_000_000,
                        lng: Math.round(lng * 1_000_000) / 1_000_000,
                        displayName: first?.display_name ?? q,
                        isFallback,
                    };
                }
            }
        } catch {
            // Try next fallback query
        }
    }

    return {
        ok: false,
        error: 'Koordinat tidak ditemukan di peta untuk alamat tersebut. Silakan periksa kembali nama kelurahan/kecamatan.',
    };
}
