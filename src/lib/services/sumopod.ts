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

import { and, asc, count, eq, ilike, isNull, max, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { kelurahan, systemSettings, wilayahMaster } from '@/db/schema';
import { escapeLike, isValidWilayahCode, MASKED_SECRET } from '@/lib/security';
import { decryptSettingValue, safeFetch } from '@/lib/security-server';
import {
    classifyRegencyType,
    isSumopodProvider,
    isWilayahIdProvider,
    normalizeKemendagriCode,
    normalizeSumopodApiKey,
    normalizeSumopodBaseUrl,
    normalizeWilayahMasterCode,
    parseSumopodListResponse,
    parseWilayahIdResponse,
    toSumopodCode,
    type WilayahLevel,
    type WilayahMasterLevel,
} from './wilayah-helpers';

export {
    classifyRegencyType,
    isSumopodProvider,
    isWilayahIdProvider,
    normalizeKemendagriCode,
    normalizeSumopodApiKey,
    normalizeSumopodBaseUrl,
    normalizeWilayahMasterCode,
    parseSumopodListResponse,
    parseWilayahIdResponse,
    toSumopodCode,
    type WilayahLevel,
    type WilayahMasterLevel,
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
                console.error(
                    `Failed to fetch from wilayah.id (${targetUrl}):`,
                    error,
                );
                return null;
            }
            await new Promise((r) => setTimeout(r, 250));
        }
    }
    return null;
}

type SumopodFetchPageResult<T> =
    | {
          ok: true;
          data: T[];
          page: number;
          totalPages: number;
          total: number;
      }
    | { ok: false; status?: number; error: string };

async function fetchFromSumopod<T>(
    cfg: SumopodResolvedConfig,
    endpoint: string,
    params?: Record<string, string>,
    retries = 3,
): Promise<SumopodFetchPageResult<T>> {
    const cleanKey = normalizeSumopodApiKey(cfg.apiKey);
    if (!cleanKey) {
        return {
            ok: false,
            error: 'API Key (JWT) Sumopod belum diisi di Pengaturan > API Wilayah.',
        };
    }

    const rootUrl = normalizeSumopodBaseUrl(cfg.baseUrl);
    const url = new URL(`${rootUrl}${endpoint}`);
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
                    'x-api-key': cleanKey,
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
                let detail = response.statusText || '';
                const errJson: unknown = await response
                    .json()
                    .catch(() => null);
                if (errJson && typeof errJson === 'object') {
                    const msg =
                        (errJson as { message?: unknown }).message ??
                        (errJson as { error?: unknown }).error;
                    if (typeof msg === 'string' && msg.trim()) {
                        detail = msg.trim();
                    }
                }
                const errorMsg = `Sumopod HTTP ${response.status}${detail ? `: ${detail}` : ''}`;
                console.warn(
                    `Sumopod API returned ${errorMsg} for ${endpoint}`,
                );
                return { ok: false, status: response.status, error: errorMsg };
            }

            const json: unknown = await response.json();
            const parsed = parseSumopodListResponse<T>(json);
            return { ok: true, ...parsed };
        } catch (error) {
            if (attempt === retries - 1) {
                const msg =
                    error instanceof Error ? error.message : 'Koneksi gagal';
                console.error(
                    `Failed to fetch from Sumopod (${endpoint}):`,
                    error,
                );
                return { ok: false, error: msg };
            }
            await new Promise((r) => setTimeout(r, 300));
        }
    }
    return {
        ok: false,
        error: 'Gagal menghubungi API Sumopod setelah beberapa percobaan.',
    };
}

async function fetchAllSumopodPages<T>(
    cfg: SumopodResolvedConfig,
    endpoint: string,
    params?: Record<string, string>,
    maxPages = 25,
): Promise<
    | { ok: true; data: T[]; total: number }
    | { ok: false; status?: number; error: string }
> {
    const all: T[] = [];
    let page = 1;
    let totalPages = 1;
    let total = 0;

    do {
        const res = await fetchFromSumopod<T>(cfg, endpoint, {
            ...params,
            page: String(page),
            per_page: '100',
        });
        if (!res.ok) {
            if (page === 1) return res;
            break;
        }
        all.push(...res.data);
        totalPages = Math.min(res.totalPages, maxPages);
        total = res.total;
        if (res.data.length === 0) break;
        page++;
    } while (page <= totalPages);

    return { ok: true, data: all, total };
}

type SumopodResolvedConfig = {
    provider: string;
    apiKey: string;
    baseUrl: string;
    cityCode: string;
};

async function readWilayahFromDb(
    level: WilayahMasterLevel,
    parentCode: string | null,
) {
    try {
        const db = getDb();
        return await db
            .select({
                code: wilayahMaster.code,
                parentCode: wilayahMaster.parentCode,
                name: wilayahMaster.name,
                type: wilayahMaster.type,
            })
            .from(wilayahMaster)
            .where(
                and(
                    eq(wilayahMaster.level, level),
                    parentCode === null
                        ? isNull(wilayahMaster.parentCode)
                        : eq(wilayahMaster.parentCode, parentCode),
                ),
            )
            .orderBy(asc(wilayahMaster.code));
    } catch {
        return [];
    }
}

async function upsertWilayahToDb(
    rows: Array<{
        code: string;
        parentCode: string | null;
        level: WilayahMasterLevel;
        name: string;
        type?: string | null;
    }>,
): Promise<number> {
    if (rows.length === 0) return 0;
    const deduped = new Map<
        string,
        {
            code: string;
            parentCode: string | null;
            level: WilayahMasterLevel;
            name: string;
            type: string | null;
        }
    >();
    for (const r of rows) {
        const code = normalizeWilayahMasterCode(r.code, r.level);
        const name = r.name.trim();
        if (!code || !name) continue;
        deduped.set(code, {
            code,
            parentCode: r.parentCode,
            level: r.level,
            name,
            type: r.type ?? null,
        });
    }
    if (deduped.size === 0) return 0;

    try {
        const db = getDb();
        const now = new Date();
        const values = Array.from(deduped.values()).map((v) => ({
            ...v,
            syncedAt: now,
        }));
        await db
            .insert(wilayahMaster)
            .values(values)
            .onConflictDoUpdate({
                target: wilayahMaster.code,
                set: {
                    parentCode: sql`excluded.parent_code`,
                    level: sql`excluded.level`,
                    name: sql`excluded.name`,
                    type: sql`excluded.type`,
                    syncedAt: now,
                },
            });
        return values.length;
    } catch {
        return 0;
    }
}

async function fetchProvincesFromApi(
    cfg: SumopodResolvedConfig,
): Promise<SumopodProvince[]> {
    if (isWilayahIdProvider(cfg.provider, cfg.baseUrl)) {
        const raw = await fetchFromWilayahId('/provinces.json', cfg.baseUrl);
        if (!raw || raw.length === 0) return [];
        return raw.map((r) => ({
            kode: normalizeWilayahMasterCode(r.code, 'PROVINCE'),
            nama: r.name,
        }));
    }

    const res = await fetchAllSumopodPages<SumopodProvince>(
        cfg,
        '/api/v1/wilayah/provinsi',
    );
    if (!res.ok || res.data.length === 0) return [];
    return res.data.map((r) => ({
        kode: normalizeWilayahMasterCode(r.kode, 'PROVINCE'),
        nama: r.nama,
    }));
}

async function fetchCitiesFromApi(
    cfg: SumopodResolvedConfig,
    normProvCode: string,
): Promise<SumopodRegencyCity[]> {
    if (isWilayahIdProvider(cfg.provider, cfg.baseUrl)) {
        const safeCode = encodeURIComponent(normProvCode);
        const raw = await fetchFromWilayahId(
            `/regencies/${safeCode}.json`,
            cfg.baseUrl,
        );
        if (!raw || raw.length === 0) return [];
        return raw.map((r) => ({
            kode: normalizeKemendagriCode(r.code, 'regency'),
            kode_provinsi: normProvCode,
            nama: r.name,
            tipe: classifyRegencyType(r.name),
        }));
    }

    const sumopodProv = encodeURIComponent(
        toSumopodCode(normProvCode, 'province'),
    );
    const res = await fetchAllSumopodPages<SumopodRegencyCity>(
        cfg,
        `/api/v1/wilayah/provinsi/${sumopodProv}/kota`,
    );
    if (!res.ok || res.data.length === 0) return [];
    return res.data.map((r) => ({
        kode: normalizeKemendagriCode(r.kode, 'regency'),
        kode_provinsi: normProvCode,
        nama: r.nama,
        tipe: r.tipe ?? classifyRegencyType(r.nama),
    }));
}

async function fetchDistrictsFromApi(
    cfg: SumopodResolvedConfig,
    normCityCode: string,
    rawCityCode: string,
): Promise<SumopodDistrict[]> {
    if (isWilayahIdProvider(cfg.provider, cfg.baseUrl)) {
        const safeCode = encodeURIComponent(normCityCode);
        const raw = await fetchFromWilayahId(
            `/districts/${safeCode}.json`,
            cfg.baseUrl,
        );
        if (!raw || raw.length === 0) return [];
        return raw.map((r) => ({
            kode: normalizeKemendagriCode(r.code, 'district'),
            kode_kota: normCityCode,
            nama: r.name,
        }));
    }

    const sumopodCity = encodeURIComponent(
        toSumopodCode(rawCityCode || normCityCode, 'regency'),
    );
    const res = await fetchAllSumopodPages<SumopodDistrict>(
        cfg,
        `/api/v1/wilayah/kota/${sumopodCity}/kecamatan`,
    );
    if (!res.ok || res.data.length === 0) return [];
    return res.data.map((r) => ({
        kode: normalizeKemendagriCode(r.kode, 'district'),
        kode_kota: normCityCode,
        nama: r.nama,
    }));
}

async function fetchVillagesFromApi(
    cfg: SumopodResolvedConfig,
    normDistrictCode: string,
    rawDistrictCode: string,
): Promise<SumopodVillage[]> {
    if (isWilayahIdProvider(cfg.provider, cfg.baseUrl)) {
        const safeCode = encodeURIComponent(normDistrictCode);
        const raw = await fetchFromWilayahId(
            `/villages/${safeCode}.json`,
            cfg.baseUrl,
        );
        if (!raw || raw.length === 0) return [];
        return raw.map((r) => ({
            kode: normalizeKemendagriCode(r.code, 'village'),
            kode_kecamatan: normDistrictCode,
            nama: r.name,
            tipe: 'kelurahan',
        }));
    }

    const sumopodDist = encodeURIComponent(
        toSumopodCode(rawDistrictCode || normDistrictCode, 'district'),
    );
    const res = await fetchAllSumopodPages<SumopodVillage>(
        cfg,
        `/api/v1/wilayah/kecamatan/${sumopodDist}/kelurahan`,
    );
    if (!res.ok || res.data.length === 0) return [];
    return res.data.map((r) => ({
        kode: normalizeKemendagriCode(r.kode, 'village'),
        kode_kecamatan: normDistrictCode,
        nama: r.nama,
        tipe: r.tipe ?? 'kelurahan',
    }));
}

/**
 * Mengambil daftar 38 provinsi di Indonesia (DB-first, auto-simpan saat fetch pertama).
 */
export async function getProvinces(q?: string): Promise<SumopodProvince[]> {
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:provinces:${cfg.baseUrl}:${q ?? ''}`;
    const cached = getFromCache<SumopodProvince[]>(cacheKey);
    if (cached) return cached;

    const dbRows = await readWilayahFromDb('PROVINCE', null);
    if (dbRows.length > 0) {
        const mapped = filterByQuery(
            dbRows.map((r) => ({ kode: r.code, nama: r.name })),
            q,
        );
        setToCache(cacheKey, mapped);
        return mapped;
    }

    const apiRows = await fetchProvincesFromApi(cfg);
    if (apiRows.length > 0) {
        await upsertWilayahToDb(
            apiRows.map((r) => ({
                code: r.kode,
                parentCode: null,
                level: 'PROVINCE',
                name: r.nama,
                type: null,
            })),
        );
        const filtered = filterByQuery(apiRows, q);
        setToCache(cacheKey, filtered);
        return filtered;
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
 * Mengambil daftar kota/kabupaten berdasarkan kode provinsi (DB-first, auto-simpan saat fetch pertama).
 */
export async function getCities(
    provinceCode: string,
    q?: string,
): Promise<SumopodRegencyCity[]> {
    if (!isValidWilayahCode(provinceCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = normalizeKemendagriCode(provinceCode, 'province');
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:cities:${cfg.baseUrl}:${safeCode}:${q ?? ''}`;
    const cached = getFromCache<SumopodRegencyCity[]>(cacheKey);
    if (cached) return cached;

    const dbRows = await readWilayahFromDb('REGENCY', normCode);
    if (dbRows.length > 0) {
        const mapped: SumopodRegencyCity[] = filterByQuery(
            dbRows.map((r) => ({
                kode: r.code,
                kode_provinsi: normCode,
                nama: r.name,
                tipe: r.type === 'kota' ? 'kota' : classifyRegencyType(r.name),
            })),
            q,
        );
        setToCache(cacheKey, mapped);
        return mapped;
    }

    const apiRows = await fetchCitiesFromApi(cfg, normCode);
    if (apiRows.length > 0) {
        await upsertWilayahToDb(
            apiRows.map((r) => ({
                code: r.kode,
                parentCode: normCode,
                level: 'REGENCY',
                name: r.nama,
                type: r.tipe,
            })),
        );
        const filtered = filterByQuery(apiRows, q);
        setToCache(cacheKey, filtered);
        return filtered;
    }

    // Fallback lokal jika Jawa Barat (32)
    if (normCode === '32') {
        return filterByQuery(
            [
                {
                    kode: '32.74',
                    kode_provinsi: '32',
                    nama: 'Kota Cirebon',
                    tipe: 'kota',
                },
                {
                    kode: '32.09',
                    kode_provinsi: '32',
                    nama: 'Kabupaten Cirebon',
                    tipe: 'kabupaten',
                },
                {
                    kode: '32.10',
                    kode_provinsi: '32',
                    nama: 'Kabupaten Majalengka',
                    tipe: 'kabupaten',
                },
                {
                    kode: '32.12',
                    kode_provinsi: '32',
                    nama: 'Kabupaten Indramayu',
                    tipe: 'kabupaten',
                },
                {
                    kode: '32.08',
                    kode_provinsi: '32',
                    nama: 'Kabupaten Kuningan',
                    tipe: 'kabupaten',
                },
                {
                    kode: '32.73',
                    kode_provinsi: '32',
                    nama: 'Kota Bandung',
                    tipe: 'kota',
                },
            ],
            q,
        );
    }

    return [];
}

/**
 * Mengambil daftar kecamatan berdasarkan kode kota/kabupaten (DB-first, auto-simpan saat fetch pertama).
 */
export async function getDistricts(
    cityCode: string,
    q?: string,
): Promise<SumopodDistrict[]> {
    if (!isValidWilayahCode(cityCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = normalizeKemendagriCode(cityCode, 'regency');
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:districts:${cfg.baseUrl}:${safeCode}:${q ?? ''}`;
    const cached = getFromCache<SumopodDistrict[]>(cacheKey);
    if (cached) return cached;

    const dbRows = await readWilayahFromDb('DISTRICT', normCode);
    if (dbRows.length > 0) {
        const mapped: SumopodDistrict[] = filterByQuery(
            dbRows.map((r) => ({
                kode: r.code,
                kode_kota: normCode,
                nama: r.name,
            })),
            q,
        );
        setToCache(cacheKey, mapped);
        return mapped;
    }

    const apiRows = await fetchDistrictsFromApi(cfg, normCode, cityCode);
    if (apiRows.length > 0) {
        await upsertWilayahToDb(
            apiRows.map((r) => ({
                code: r.kode,
                parentCode: normCode,
                level: 'DISTRICT',
                name: r.nama,
                type: null,
            })),
        );
        const filtered = filterByQuery(apiRows, q);
        setToCache(cacheKey, filtered);
        return filtered;
    }

    // Fallback ke database lokal WALI-EPI HANYA jika kode kota cocok dengan kota instansi (Kota Cirebon)
    const configuredCity = normalizeKemendagriCode(
        cfg.cityCode || '32.74',
        'regency',
    );
    if (normCode !== configuredCity) {
        return [];
    }

    try {
        const db = getDb();
        const results = await db
            .select({ kecamatan: kelurahan.kecamatan })
            .from(kelurahan)
            .where(
                q
                    ? ilike(kelurahan.kecamatan, `%${escapeLike(q)}%`)
                    : sql`true`,
            )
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
 * Mengambil daftar kelurahan/desa berdasarkan kode kecamatan (DB-first, auto-simpan saat fetch pertama).
 */
export async function getVillages(
    districtCode: string,
    districtName?: string,
    q?: string,
): Promise<SumopodVillage[]> {
    if (districtCode && !isValidWilayahCode(districtCode)) return [];
    const cfg = await getSumopodConfig();
    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    const normCode = districtCode
        ? normalizeKemendagriCode(districtCode, 'district')
        : '';
    const safeCode = encodeURIComponent(normCode);
    const cacheKey = `${useWilayahId ? 'wid' : 'sp'}:villages:${cfg.baseUrl}:${safeCode}:${districtName ?? ''}:${q ?? ''}`;
    const cached = getFromCache<SumopodVillage[]>(cacheKey);
    if (cached) return cached;

    if (normCode) {
        const dbRows = await readWilayahFromDb('VILLAGE', normCode);
        if (dbRows.length > 0) {
            const mapped: SumopodVillage[] = filterByQuery(
                dbRows.map((r) => ({
                    kode: r.code,
                    kode_kecamatan: normCode,
                    nama: r.name,
                    tipe:
                        r.type === 'desa' || r.type === 'desa_adat'
                            ? r.type
                            : 'kelurahan',
                })),
                q,
            );
            setToCache(cacheKey, mapped);
            return mapped;
        }

        const apiRows = await fetchVillagesFromApi(cfg, normCode, districtCode);
        if (apiRows.length > 0) {
            await upsertWilayahToDb(
                apiRows.map((r) => ({
                    code: r.kode,
                    parentCode: normCode,
                    level: 'VILLAGE',
                    name: r.nama,
                    type: r.tipe,
                })),
            );
            const filtered = filterByQuery(apiRows, q);
            setToCache(cacheKey, filtered);
            return filtered;
        }
    }

    // Fallback ke database lokal WALI-EPI hanya bila districtName cocok di master lokal
    if (!districtName) {
        return [];
    }

    try {
        const db = getDb();
        const conditions = [
            ilike(kelurahan.kecamatan, escapeLike(districtName)),
        ];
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

export type WilayahDbStats = {
    provinces: number;
    cities: number;
    districts: number;
    villages: number;
    lastSyncedAt: string | null;
};

export async function getWilayahDbStats(): Promise<WilayahDbStats> {
    const empty: WilayahDbStats = {
        provinces: 0,
        cities: 0,
        districts: 0,
        villages: 0,
        lastSyncedAt: null,
    };
    try {
        await ensureDatabaseSchema();
        const db = getDb();
        const rows = await db
            .select({
                level: wilayahMaster.level,
                total: count(),
                latest: max(wilayahMaster.syncedAt),
            })
            .from(wilayahMaster)
            .groupBy(wilayahMaster.level);

        const stats: WilayahDbStats = { ...empty };
        let latestMs = 0;
        for (const row of rows) {
            const total = Number(row.total) || 0;
            if (row.level === 'PROVINCE') stats.provinces = total;
            else if (row.level === 'REGENCY') stats.cities = total;
            else if (row.level === 'DISTRICT') stats.districts = total;
            else if (row.level === 'VILLAGE') stats.villages = total;

            if (row.latest) {
                const d =
                    row.latest instanceof Date
                        ? row.latest
                        : new Date(row.latest);
                if (!Number.isNaN(d.getTime()) && d.getTime() > latestMs) {
                    latestMs = d.getTime();
                }
            }
        }
        if (latestMs > 0) {
            stats.lastSyncedAt = new Date(latestMs).toISOString();
        }
        return stats;
    } catch {
        return empty;
    }
}

export type SyncWilayahKotaResult = {
    ok: boolean;
    error?: string;
    totalProvinces: number;
    totalCities: number;
    failedProvinces: number;
    stats?: WilayahDbStats;
};

/**
 * Menarik seluruh daftar Provinsi + Kota/Kabupaten se-Indonesia dari API Wilayah
 * dan menyimpannya ke tabel `wilayah_master` agar dropdown tidak terus-menerus memanggil API eksternal.
 */
export async function syncAllWilayahKotaToDb(override?: {
    provider?: string;
    baseUrl?: string;
    apiKey?: string;
}): Promise<SyncWilayahKotaResult> {
    await ensureDatabaseSchema();
    const storedCfg = await getSumopodConfig();
    const rawOverrideKey = override?.apiKey?.trim();
    const resolvedKey =
        rawOverrideKey && rawOverrideKey !== MASKED_SECRET
            ? rawOverrideKey
            : storedCfg.apiKey;
    const cfg: SumopodResolvedConfig = {
        provider: override?.provider?.trim() || storedCfg.provider,
        baseUrl:
            override?.baseUrl?.trim().replace(/\/+$/, '') || storedCfg.baseUrl,
        apiKey: resolvedKey,
        cityCode: storedCfg.cityCode,
    };

    const useWilayahId = isWilayahIdProvider(cfg.provider, cfg.baseUrl);
    if (!useWilayahId && !normalizeSumopodApiKey(cfg.apiKey)) {
        return {
            ok: false,
            error: 'Token / API Key JWT Sumopod belum diisi di Pengaturan > API Wilayah (gunakan raw JWT tanpa prefix "Bearer ").',
            totalProvinces: 0,
            totalCities: 0,
            failedProvinces: 0,
        };
    }

    if (!useWilayahId) {
        const provRes = await fetchAllSumopodPages<SumopodProvince>(
            cfg,
            '/api/v1/wilayah/provinsi',
        );
        if (!provRes.ok || provRes.data.length === 0) {
            return {
                ok: false,
                error: provRes.ok
                    ? `Daftar provinsi kosong dari API Sumopod (${cfg.baseUrl}).`
                    : `Gagal memuat daftar provinsi dari API Wilayah (${cfg.baseUrl}): ${provRes.error}`,
                totalProvinces: 0,
                totalCities: 0,
                failedProvinces: 0,
            };
        }

        const provinces = provRes.data.map((r) => ({
            kode: normalizeWilayahMasterCode(r.kode, 'PROVINCE'),
            nama: r.nama,
        }));
        await upsertWilayahToDb(
            provinces.map((p) => ({
                code: p.kode,
                parentCode: null,
                level: 'PROVINCE',
                name: p.nama,
                type: null,
            })),
        );

        const cityRes = await fetchAllSumopodPages<SumopodRegencyCity>(
            cfg,
            '/api/v1/wilayah/kota',
        );
        if (!cityRes.ok || cityRes.data.length === 0) {
            return {
                ok: false,
                error: cityRes.ok
                    ? `Daftar kota/kabupaten kosong dari API Sumopod (${cfg.baseUrl}).`
                    : `Gagal memuat daftar kota/kabupaten dari API Wilayah (${cfg.baseUrl}): ${cityRes.error}`,
                totalProvinces: provinces.length,
                totalCities: 0,
                failedProvinces: 0,
            };
        }

        const totalCities = await upsertWilayahToDb(
            cityRes.data.map((c) => ({
                code: normalizeKemendagriCode(c.kode, 'regency'),
                parentCode: normalizeKemendagriCode(
                    c.kode_provinsi,
                    'province',
                ),
                level: 'REGENCY',
                name: c.nama,
                type: c.tipe ?? classifyRegencyType(c.nama),
            })),
        );

        memoryCache.clear();
        const stats = await getWilayahDbStats();
        return {
            ok: true,
            totalProvinces: provinces.length,
            totalCities,
            failedProvinces: 0,
            stats,
        };
    }

    const provinces = await fetchProvincesFromApi(cfg);
    if (provinces.length === 0) {
        return {
            ok: false,
            error: `Gagal memuat daftar provinsi dari API Wilayah (${cfg.baseUrl}).`,
            totalProvinces: 0,
            totalCities: 0,
            failedProvinces: 0,
        };
    }

    await upsertWilayahToDb(
        provinces.map((p) => ({
            code: p.kode,
            parentCode: null,
            level: 'PROVINCE',
            name: p.nama,
            type: null,
        })),
    );

    const BATCH_SIZE = 5;
    let totalCities = 0;
    let syncedProvinces = 0;
    let failedProvinces = 0;

    for (let i = 0; i < provinces.length; i += BATCH_SIZE) {
        if (i > 0) {
            await new Promise((r) => setTimeout(r, 120));
        }
        const batch = provinces.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
            batch.map(async (prov) => ({
                prov,
                cities: await fetchCitiesFromApi(cfg, prov.kode),
            })),
        );

        const cityRows: Array<{
            code: string;
            parentCode: string | null;
            level: WilayahMasterLevel;
            name: string;
            type: string;
        }> = [];

        for (const { prov, cities } of batchResults) {
            if (cities.length === 0) {
                failedProvinces++;
                continue;
            }
            syncedProvinces++;
            totalCities += cities.length;
            for (const c of cities) {
                cityRows.push({
                    code: c.kode,
                    parentCode: prov.kode,
                    level: 'REGENCY',
                    name: c.nama,
                    type: c.tipe,
                });
            }
        }

        if (cityRows.length > 0) {
            await upsertWilayahToDb(cityRows);
        }
    }

    if (totalCities === 0) {
        return {
            ok: false,
            error: `Gagal memuat daftar kota/kabupaten dari API Wilayah (${cfg.baseUrl}).`,
            totalProvinces: syncedProvinces,
            totalCities: 0,
            failedProvinces,
        };
    }

    memoryCache.clear();
    const stats = await getWilayahDbStats();
    return {
        ok: true,
        totalProvinces: syncedProvinces,
        totalCities,
        failedProvinces,
        stats,
    };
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
    const normCityCode = normalizeKemendagriCode(cityCode, 'regency');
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
    let resolvedCityName = 'Kota Cirebon';
    let resolvedProvName = 'Jawa Barat';
    try {
        const [cityRow] = await db
            .select({
                name: wilayahMaster.name,
                parentCode: wilayahMaster.parentCode,
            })
            .from(wilayahMaster)
            .where(
                and(
                    eq(wilayahMaster.level, 'REGENCY'),
                    eq(wilayahMaster.code, normCityCode),
                ),
            )
            .limit(1);
        if (cityRow) {
            resolvedCityName = cityRow.name;
            if (cityRow.parentCode) {
                const [provRow] = await db
                    .select({ name: wilayahMaster.name })
                    .from(wilayahMaster)
                    .where(
                        and(
                            eq(wilayahMaster.level, 'PROVINCE'),
                            eq(wilayahMaster.code, cityRow.parentCode),
                        ),
                    )
                    .limit(1);
                if (provRow) resolvedProvName = provRow.name;
            }
        }
    } catch {
        // Fallback ke Kota Cirebon / Jawa Barat
    }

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
                    kota: resolvedCityName,
                    provinsi: resolvedProvName,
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
