export type WilayahLevel = 'province' | 'regency' | 'district' | 'village';
export type WilayahMasterLevel =
    'PROVINCE' | 'REGENCY' | 'DISTRICT' | 'VILLAGE';

export function classifyRegencyType(name: string): 'kota' | 'kabupaten' {
    return name.trim().toUpperCase().startsWith('KOTA') ? 'kota' : 'kabupaten';
}

export function normalizeWilayahMasterCode(
    code: string,
    level: WilayahMasterLevel,
): string {
    const levelMap: Record<WilayahMasterLevel, WilayahLevel> = {
        PROVINCE: 'province',
        REGENCY: 'regency',
        DISTRICT: 'district',
        VILLAGE: 'village',
    };
    return normalizeKemendagriCode(code, levelMap[level]);
}

/**
 * Normalisasi kode wilayah Kemendagri agar mendukung input bertitik (`32.74.01`)
 * maupun tanpa titik (`327401`).
 */
export function normalizeKemendagriCode(
    code: string,
    level: WilayahLevel,
): string {
    const trimmed = code.trim();
    if (!trimmed || trimmed.includes('.')) {
        return trimmed;
    }

    const digits = trimmed.replace(/[^0-9]/g, '');
    if (level === 'province' && digits.length >= 2) {
        return digits.slice(0, 2);
    }
    if (level === 'regency' && digits.length === 4) {
        return `${digits.slice(0, 2)}.${digits.slice(2, 4)}`;
    }
    if (level === 'district' && digits.length === 6) {
        return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}`;
    }
    if (level === 'village' && digits.length === 10) {
        return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 10)}`;
    }
    return trimmed;
}

export function isSumopodProvider(provider: string, baseUrl: string): boolean {
    const p = provider.trim().toUpperCase();
    const u = baseUrl.trim().toLowerCase();
    return (
        p === 'SUMOPOD' ||
        u.includes('sumopod.com') ||
        u.includes('apiindonesia.id') ||
        u.includes('/api/v1/wilayah')
    );
}

export function isWilayahIdProvider(
    provider: string,
    baseUrl: string,
): boolean {
    if (isSumopodProvider(provider, baseUrl)) {
        return false;
    }
    const p = provider.trim().toUpperCase();
    const u = baseUrl.trim().toLowerCase();
    return u.includes('wilayah.id') || p === 'KEMENDAGRI';
}

export function normalizeSumopodBaseUrl(baseUrl: string): string {
    return baseUrl
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/api\/v1\/wilayah$/i, '');
}

export function normalizeSumopodApiKey(raw: string): string {
    return raw
        .trim()
        .replace(/^Bearer\s+/i, '')
        .trim();
}

export function toSumopodCode(code: string, level: WilayahLevel): string {
    const digits = code.replace(/\D/g, '');
    if (!digits) return code.trim();
    if (level === 'province') return digits.slice(0, 2);
    if (level === 'regency') return digits.slice(0, 4);
    if (level === 'district') return digits.slice(0, 6);
    return digits.slice(0, 10);
}

export function parseSumopodListResponse<T>(json: unknown): {
    data: T[];
    page: number;
    totalPages: number;
    total: number;
} {
    if (Array.isArray(json)) {
        return {
            data: json as T[],
            page: 1,
            totalPages: 1,
            total: json.length,
        };
    }
    if (!json || typeof json !== 'object') {
        return { data: [], page: 1, totalPages: 1, total: 0 };
    }
    const obj = json as {
        data?: unknown;
        meta?: {
            page?: unknown;
            total_pages?: unknown;
            total?: unknown;
        };
    };
    const data = Array.isArray(obj.data) ? (obj.data as T[]) : [];
    const page =
        typeof obj.meta?.page === 'number' && obj.meta.page >= 1
            ? obj.meta.page
            : 1;
    const totalPages =
        typeof obj.meta?.total_pages === 'number' && obj.meta.total_pages >= 1
            ? obj.meta.total_pages
            : 1;
    const total =
        typeof obj.meta?.total === 'number' && obj.meta.total >= 0
            ? obj.meta.total
            : data.length;
    return { data, page, totalPages, total };
}

export function parseWilayahIdResponse(
    json: unknown,
): Array<{ code: string; name: string }> {
    const rawList =
        json && typeof json === 'object' && 'data' in json
            ? (json as { data?: unknown }).data
            : json;
    if (!Array.isArray(rawList)) return [];

    const out: Array<{ code: string; name: string }> = [];
    for (const item of rawList) {
        if (
            item &&
            typeof item === 'object' &&
            typeof (item as { code?: unknown }).code === 'string' &&
            typeof (item as { name?: unknown }).name === 'string'
        ) {
            out.push({
                code: (item as { code: string }).code.trim(),
                name: (item as { name: string }).name.trim(),
            });
        }
    }
    return out;
}
