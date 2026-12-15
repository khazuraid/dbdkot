/**
 * Service integrasi API Wilayah Administratif Indonesia:
 * - Kemendagri public static JSON (`https://wilayah.id/api`, tanpa API key)
 * - Sumopod / Custom API Gateway (opsional dengan API key)
 *
 * Menyediakan data administratif terstandarisasi:
 * - Provinsi
 * - Kota / Kabupaten
 * - Kecamatan
 * - Kelurahan / Desa
 */

import { getDb } from '@/db';
import { kelurahan, systemSettings } from '@/db/schema';
import { and, eq, ilike, or, sql } from 'drizzle-orm';
import { escapeLike, isValidWilayahCode } from '@/lib/security';
import { decryptSettingValue, safeFetch } from '@/lib/security-server';
import {
    isWilayahIdProvider,
    normalizeKemendagriCode,
    parseWilayahIdResponse,
    type WilayahLevel,
} from './wilayah-helpers';

export {
    isWilayahIdProvider,
    normalizeKemendagriCode,
    parseWilayahIdResponse,
    type WilayahLevel,
};

export type SumopodProvince = {
    kode: string;
    nama: string;
};

export type SumopodRegencyCity = {
    kode: string;
    kode_provinsi: string;
    nama: string;
    tipe: 'kabupaten' | 'kota';
};

export type SumopodDistrict = {
    kode: string;
    kode_kota: string;
    nama: string;
};

export type SumopodVillage = {
    kode: string;
    kode_kecamatan: string;
    nama: string;
    tipe: 'kelurahan' | 'desa' | 'desa_adat';
};

function filterByQuery<T extends { nama: string }>(rows: T[], q?: string): T[] {
    const needle = q?.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) => r.nama.toLowerCase().includes(needle));
}

// Bounded LRU memory cache (TTL 30 menit, maks 256 entri agar heap tidak membengkak)
type CacheEntry<T> = { data: T; expiresAt: number };
const MEMORY_CACHE_MAX = 256;
const memoryCache = new Map<string, CacheEntry<unknown>>();

function getFromCache<T>(key: string): T | null {
    const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        memoryCache.delete(key);
        return null;
    }
    memoryCache.delete(key);
    memoryCache.set(key, entry);
    return entry.data;
}

function setToCache<T>(key: string, data: T, ttlMs = 30 * 60 * 1000): void {
    const now = Date.now();
    if (memoryCache.has(key)) {
        memoryCache.delete(key);
    } else if (memoryCache.size >= MEMORY_CACHE_MAX) {
        for (const [k, v] of memoryCache) {
            if (now > v.expiresAt) memoryCache.delete(k);
        }
        while (memoryCache.size >= MEMORY_CACHE_MAX) {
            const oldest = memoryCache.keys().next().value;
            if (oldest === undefined) break;
            memoryCache.delete(oldest);
        }
    }
    memoryCache.set(key, { data, expiresAt: now + ttlMs });
}

export async function getSumopodConfig() {
    let provider = process.env.REGIONAL_API_PROVIDER?.trim() || '';
    let baseUrl = process.env.REGIONAL_API_BASE_URL?.trim() || '';
    let apiKey = process.env.SUMOPOD_API_KEY?.trim() || '';
    let cityCode = process.env.REGIONAL_CODE_CITY?.trim() || '32.74';

    let legacyBaseUrl = process.env.SUMOPOD_BASE_URL?.trim() || '';
    let regionalKey = '';
    let legacyKey = '';

    try {
        const db = getDb();
        const rows = await db
            .select({ key: systemSettings.key, value: systemSettings.value })
            .from(systemSettings)
            .where(
                or(
                    eq(systemSettings.key, 'REGIONAL_API_PROVIDER'),
                    eq(systemSettings.key, 'REGIONAL_API_BASE_URL'),
                    eq(systemSettings.key, 'REGIONAL_API_KEY'),
                    eq(systemSettings.key, 'REGIONAL_CODE_CITY'),
                    eq(systemSettings.key, 'SUMOPOD_API_KEY'),
                    eq(systemSettings.key, 'SUMOPOD_BASE_URL'),
                ),
            );
        for (const r of rows) {
            const val = r.value?.trim() || '';
            if (!val) continue;
            if (r.key === 'REGIONAL_API_PROVIDER') provider = val;
            else if (r.key === 'REGIONAL_API_BASE_URL') baseUrl = val;
            else if (r.key === 'REGIONAL_CODE_CITY') cityCode = val;
            else if (r.key === 'SUMOPOD_BASE_URL') legacyBaseUrl = val;
            else if (r.key === 'REGIONAL_API_KEY') {
                regionalKey = decryptSettingValue(val) || '';
            } else if (r.key === 'SUMOPOD_API_KEY') {
                legacyKey = decryptSettingValue(val) || '';
            }
        }
    } catch {
        // Fallback to env
    }

    if (regionalKey) {
        apiKey = regionalKey;
    } else if (legacyKey) {
        apiKey = legacyKey;
    }

    if (!baseUrl) {
        baseUrl = legacyBaseUrl || 'https://wilayah.id/api';
    }
    if (!provider) {
        provider = baseUrl.toLowerCase().includes('wilayah.id')
            ? 'KEMENDAGRI'
            : legacyKey || legacyBaseUrl
              ? 'SUMOPOD'
              : 'KEMENDAGRI';
    }

    return {
        provider,
        apiKey,
        baseUrl: baseUrl.replace(/\/+$/, ''),
        cityCode,
    };
}

async function fetchFromWilayahId(
    path: string,
    baseUrlOverride?: string,
    retries = 2,
): Promise<Array<{ code: string; name: string }> | null> {
    const baseUrl = (
        baseUrlOverride ?? (await getSumopodConfig()).baseUrl
    ).replace(/\/+$/, '');
    const targetUrl = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const response = await safeFetch(targetUrl, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'User-Agent': 'VEKTORIS-Surveillance/1.0',
                },
                next: { revalidate: 3600 },
            });

            if (response.status === 429) {
                await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
                continue;
            }

            if (!response.ok) {
                console.warn(
                    `wilayah.id API returned status ${response.status} for ${targetUrl}`,
                );
                return null;
            }

            const json: unknown = await response.json();
            const parsed = parseWilayahIdResponse(json);
            return parsed.length > 0 ? parsed : null;
        } catch (error) {
            if (attempt === retries - 1) {
                console.error(`Failed to fetch from wilayah.id (${targetUrl}):`, error);
                return null;
            }
            await new Promise((r) => setTimeout(r, 250));
        }
    }
    return null;
}

async function fetchFromSumopod<T>(
    endpoint: string,
    params?: Record<string, string>,
    retries = 3,
): Promise<T | null> {
    const { apiKey, baseUrl } = await getSumopodConfig();
    if (!apiKey) {
        return null;
    }

    const url = new URL(`${baseUrl}${endpoint}`);
    if (params) {
        Object.entries(params).forEach(([k, v]) => {
            if (v) url.searchParams.set(k, v);
        });
    }

    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const response = await safeFetch(url.toString(), {
                method: 'GET',
                headers: {
                    'x-api-key': apiKey,
                    Accept: 'application/json',
                },
                next: { revalidate: 3600 }, // 1 jam ISR cache Next.js
            });

            if (response.status === 429) {
                // Rate limited: backoff 500ms * (attempt + 1)
                await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
                continue;
            }

            if (!response.ok) {
                console.warn(
                    `Sumopod API returned status ${response.status} for ${endpoint}`,
                );
                return null;
            }

            const json = await response.json();
            return (json?.data ?? json) as T;
        } catch (error) {
            if (attempt === retries - 1) {
                console.error(`Failed to fetch from Sumopod (${endpoint}):`, error);
                return null;
            }
            await new Promise((r) => setTimeout(r, 300));
        }
    }
    return null;
}

/**
 * Mengambil daftar 38 provinsi di Indonesia.
 */
export async function getProvinces(q?: string): Promise<SumopodProvince[]> {
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:provinces:${cfg.baseUrl}:${q ?? ''}`;
    const cached = getFromCache<SumopodProvince[]>(cacheKey);
    if (cached) return cached;

    if (useWilayahId) {
        const raw = await fetchFromWilayahId('/provinces.json', cfg.baseUrl);
        if (raw && raw.length > 0) {
            const mapped = filterByQuery(
                raw.map((r) => ({ kode: r.code, nama: r.name })),
                q,
            );
            setToCache(cacheKey, mapped);
            return mapped;
        }
    } else {
        const data = await fetchFromSumopod<SumopodProvince[]>('/api/v1/wilayah/provinsi', {
            ...(q ? { q } : {}),
            perPage: '100',
        });

        if (data && Array.isArray(data) && data.length > 0) {
            setToCache(cacheKey, data);
            return data;
        }
    }

    // Fallback: Daftar provinsi umum di Indonesia
    return filterByQuery(
        [
            { kode: '32', nama: 'Jawa Barat' },
            { kode: '31', nama: 'DKI Jakarta' },
            { kode: '33', nama: 'Jawa Tengah' },
            { kode: '35', nama: 'Jawa Timur' },
            { kode: '34', nama: 'DI Yogyakarta' },
            { kode: '36', nama: 'Banten' },
            { kode: '51', nama: 'Bali' },
            { kode: '12', nama: 'Sumatera Utara' },
            { kode: '13', nama: 'Sumatera Barat' },
            { kode: '73', nama: 'Sulawesi Selatan' },
        ],
        q,
    );
}

/**
 * Mengambil daftar kota/kabupaten berdasarkan kode provinsi (cth: "32" untuk Jawa Barat).
 */
export async function getCities(provinceCode: string, q?: string): Promise<SumopodRegencyCity[]> {
    if (!isValidWilayahCode(provinceCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = normalizeKemendagriCode(provinceCode, 'province');
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:cities:${cfg.baseUrl}:${safeCode}:${q ?? ''}`;
    const cached = getFromCache<SumopodRegencyCity[]>(cacheKey);
    if (cached) return cached;

    if (useWilayahId) {
        const raw = await fetchFromWilayahId(`/regencies/${safeCode}.json`, cfg.baseUrl);
        if (raw && raw.length > 0) {
            const mapped: SumopodRegencyCity[] = filterByQuery(
                raw.map((r) => ({
                    kode: r.code,
                    kode_provinsi: normCode,
                    nama: r.name,
                    tipe: r.name.toUpperCase().startsWith('KOTA') ? 'kota' : 'kabupaten',
                })),
                q,
            );
            setToCache(cacheKey, mapped);
            return mapped;
        }
    } else {
        const data = await fetchFromSumopod<SumopodRegencyCity[]>(`/api/v1/wilayah/provinsi/${safeCode}/kota`, {
            ...(q ? { q } : {}),
            perPage: '100',
        });

        if (data && Array.isArray(data) && data.length > 0) {
            setToCache(cacheKey, data);
            return data;
        }
    }

    // Fallback lokal jika Jawa Barat (32)
    if (normCode === '32') {
        return filterByQuery(
            [
                { kode: '32.74', kode_provinsi: '32', nama: 'Kota Cirebon', tipe: 'kota' },
                { kode: '32.09', kode_provinsi: '32', nama: 'Kabupaten Cirebon', tipe: 'kabupaten' },
                { kode: '32.10', kode_provinsi: '32', nama: 'Kabupaten Majalengka', tipe: 'kabupaten' },
                { kode: '32.12', kode_provinsi: '32', nama: 'Kabupaten Indramayu', tipe: 'kabupaten' },
                { kode: '32.08', kode_provinsi: '32', nama: 'Kabupaten Kuningan', tipe: 'kabupaten' },
                { kode: '32.73', kode_provinsi: '32', nama: 'Kota Bandung', tipe: 'kota' },
            ],
            q,
        );
    }

    return [];
}

/**
 * Mengambil daftar kecamatan berdasarkan kode kota/kabupaten (cth: "32.74" atau "3274" untuk Kota Cirebon).
 */
export async function getDistricts(cityCode: string, q?: string): Promise<SumopodDistrict[]> {
    if (!isValidWilayahCode(cityCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = normalizeKemendagriCode(cityCode, 'regency');
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:districts:${cfg.baseUrl}:${safeCode}:${q ?? ''}`;
    const cached = getFromCache<SumopodDistrict[]>(cacheKey);
    if (cached) return cached;

    if (useWilayahId) {
        const raw = await fetchFromWilayahId(`/districts/${safeCode}.json`, cfg.baseUrl);
        if (raw && raw.length > 0) {
            const mapped: SumopodDistrict[] = filterByQuery(
                raw.map((r) => ({
                    kode: r.code,
                    kode_kota: normCode,
                    nama: r.name,
                })),
                q,
            );
            setToCache(cacheKey, mapped);
            return mapped;
        }
    } else {
        const rawSafe = encodeURIComponent(cityCode.trim());
        const data = await fetchFromSumopod<SumopodDistrict[]>(`/api/v1/wilayah/kota/${rawSafe}/kecamatan`, {
            ...(q ? { q } : {}),
            perPage: '100',
        });

        if (data && Array.isArray(data) && data.length > 0) {
            setToCache(cacheKey, data);
            return data;
        }
    }

    // Fallback ke database lokal WALI-EPI HANYA jika kode kota cocok dengan kota instansi (Kota Cirebon)
    const configuredCity = normalizeKemendagriCode(cfg.cityCode || '32.74', 'regency');
    if (normCode !== configuredCity) {
        return [];
    }

    try {
        const db = getDb();
        const results = await db
            .select({ kecamatan: kelurahan.kecamatan })
            .from(kelurahan)
            .where(q ? ilike(kelurahan.kecamatan, `%${escapeLike(q)}%`) : sql`true`)
            .groupBy(kelurahan.kecamatan)
            .orderBy(kelurahan.kecamatan);

        return results.map((r, idx) => ({
            kode: `${normCode}.${String(idx + 1).padStart(2, '0')}`,
            kode_kota: normCode,
            nama: r.kecamatan,
        }));
    } catch {
        return [];
    }
}

/**
 * Mengambil daftar kelurahan/desa berdasarkan kode kecamatan.
 */
export async function getVillages(districtCode: string, districtName?: string, q?: string): Promise<SumopodVillage[]> {
    if (districtCode && !isValidWilayahCode(districtCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = districtCode ? normalizeKemendagriCode(districtCode, 'district') : '';
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:villages:${cfg.baseUrl}:${safeCode}:${districtName ?? ''}:${q ?? ''}`;
    const cached = getFromCache<SumopodVillage[]>(cacheKey);
    if (cached) return cached;

    if (normCode) {
        if (useWilayahId) {
            const raw = await fetchFromWilayahId(`/villages/${safeCode}.json`, cfg.baseUrl);
            if (raw && raw.length > 0) {
                const mapped: SumopodVillage[] = filterByQuery(
                    raw.map((r) => ({
                        kode: r.code,
                        kode_kecamatan: normCode,
                        nama: r.name,
                        tipe: 'kelurahan',
                    })),
                    q,
                );
                setToCache(cacheKey, mapped);
                return mapped;
            }
        } else {
            const rawSafe = encodeURIComponent(districtCode.trim());
            const data = await fetchFromSumopod<SumopodVillage[]>(`/api/v1/wilayah/kecamatan/${rawSafe}/kelurahan`, {
                ...(q ? { q } : {}),
                perPage: '100',
            });

            if (data && Array.isArray(data) && data.length > 0) {
                setToCache(cacheKey, data);
                return data;
            }
        }
    }

    // Fallback ke database lokal WALI-EPI hanya bila districtName cocok di master lokal
    if (!districtName) {
        return [];
    }

    try {
        const db = getDb();
        const conditions = [ilike(kelurahan.kecamatan, escapeLike(districtName))];
        if (q) {
            conditions.push(ilike(kelurahan.name, `%${escapeLike(q)}%`));
        }

        const results = await db
            .select({ name: kelurahan.name, kecamatan: kelurahan.kecamatan })
            .from(kelurahan)
            .where(sql.join(conditions, sql` and `))
            .orderBy(kelurahan.name);

        return results.map((r, idx) => ({
            kode: `${normCode || '32.74.01'}.${String(idx + 1).padStart(4, '0')}`,
            kode_kecamatan: normCode || '32.74.01',
            nama: r.name,
            tipe: 'kelurahan',
        }));
    } catch {
        return [];
    }
}

export type SumopodSyncResult = {
    ok: boolean;
    error?: string;
    totalDistricts: number;
    totalVillagesFromApi: number;
    createdCount: number;
    existingCount: number;
    items: Array<{
        name: string;
        kecamatan: string;
        status: 'CREATED' | 'EXISTING';
    }>;
};

/**
 * Sinkronisasi otomatis seluruh kelurahan Kota Cirebon (5 Kecamatan, 22 Kelurahan)
 * dari API Wilayah (wilayah.id Kemendagri atau Sumopod/Custom) ke database VEKTORIS.
 */
export async function syncAllKelurahanKotaCirebon(): Promise<SumopodSyncResult> {
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    if (!useWilayahId && !cfg.apiKey) {
        return {
            ok: false,
            error: 'API Key penyedia wilayah belum dikonfigurasi di Pengaturan > API Wilayah.',
            totalDistricts: 0,
            totalVillagesFromApi: 0,
            createdCount: 0,
            existingCount: 0,
            items: [],
        };
    }

    const cityCode = cfg.cityCode || '32.74'; // Default Kota Cirebon
    const districts = await getDistricts(cityCode);
    if (!districts || districts.length === 0) {
        return {
            ok: false,
            error: `Gagal memuat daftar kecamatan (${cityCode}) dari API Wilayah (${cfg.baseUrl}).`,
            totalDistricts: 0,
            totalVillagesFromApi: 0,
            createdCount: 0,
            existingCount: 0,
            items: [],
        };
    }

    const db = getDb();
    let totalVillages = 0;
    let createdCount = 0;
    let existingCount = 0;
    const items: Array<{
        name: string;
        kecamatan: string;
        status: 'CREATED' | 'EXISTING';
    }> = [];

    for (const district of districts) {
        // Jeda 200ms untuk menghindari rate-limit burst
        await new Promise((r) => setTimeout(r, 200));
        const villages = await getVillages(district.kode, district.nama);
        if (!villages || villages.length === 0) continue;

        totalVillages += villages.length;

        for (const v of villages) {
            const trimmedName = v.nama.trim();
            const trimmedDistrict = district.nama.trim();

            const existing = await db
                .select({ id: kelurahan.id })
                .from(kelurahan)
                .where(
                    and(
                        ilike(kelurahan.name, escapeLike(trimmedName)),
                        ilike(kelurahan.kecamatan, escapeLike(trimmedDistrict)),
                    ),
                )
                .limit(1);

            if (existing.length === 0) {
                const now = new Date();
                await db.insert(kelurahan).values({
                    id: crypto.randomUUID(),
                    name: trimmedName,
                    kecamatan: trimmedDistrict,
                    kota: 'Kota Cirebon',
                    provinsi: 'Jawa Barat',
                    boundaryGeojson: null,
                    createdAt: now,
                    updatedAt: now,
                });
                createdCount++;
                items.push({
                    name: trimmedName,
                    kecamatan: trimmedDistrict,
                    status: 'CREATED',
                });
            } else {
                existingCount++;
                items.push({
                    name: trimmedName,
                    kecamatan: trimmedDistrict,
                    status: 'EXISTING',
                });
            }
        }
    }

    return {
        ok: true,
        totalDistricts: districts.length,
        totalVillagesFromApi: totalVillages,
        createdCount,
        existingCount,
        items,
    };
}
