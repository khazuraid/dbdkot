import { describe, expect, it } from 'vitest';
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
} from '../services/wilayah-helpers';

describe('Kemendagri wilayah.id adapter helpers', () => {
    it('normalizes dotted and undotted Kemendagri codes per level', () => {
        expect(normalizeKemendagriCode('32', 'province')).toBe('32');
        expect(normalizeKemendagriCode('3274', 'regency')).toBe('32.74');
        expect(normalizeKemendagriCode('32.74', 'regency')).toBe('32.74');
        expect(normalizeKemendagriCode('327401', 'district')).toBe('32.74.01');
        expect(normalizeKemendagriCode('32.74.01', 'district')).toBe(
            '32.74.01',
        );
        expect(normalizeKemendagriCode('3274011001', 'village')).toBe(
            '32.74.01.1001',
        );
        expect(normalizeKemendagriCode('32.74.01.1001', 'village')).toBe(
            '32.74.01.1001',
        );
    });

    it('detects wilayah.id / KEMENDAGRI provider reliably', () => {
        expect(
            isWilayahIdProvider('KEMENDAGRI', 'https://wilayah.id/api'),
        ).toBe(true);
        expect(isWilayahIdProvider('CUSTOM', 'https://wilayah.id/api')).toBe(
            true,
        );
        expect(
            isWilayahIdProvider('SUMOPOD', 'https://api-services.sumopod.com'),
        ).toBe(false);
    });

    it('parses wilayah.id JSON responses and filters invalid items', () => {
        expect(
            parseWilayahIdResponse({
                data: [
                    { code: '32.74', name: 'Kota Cirebon' },
                    { code: '32.09', name: 'Kabupaten Cirebon' },
                    { invalid: true },
                ],
                meta: { administrative_area_level: 2 },
            }),
        ).toEqual([
            { code: '32.74', name: 'Kota Cirebon' },
            { code: '32.09', name: 'Kabupaten Cirebon' },
        ]);

        expect(parseWilayahIdResponse(null)).toEqual([]);
        expect(parseWilayahIdResponse({ data: 'unexpected' })).toEqual([]);
    });

    it('classifies regency vs city names and normalizes master codes', () => {
        expect(classifyRegencyType('Kota Cirebon')).toBe('kota');
        expect(classifyRegencyType('KOTA ADM. JAKARTA PUSAT')).toBe('kota');
        expect(classifyRegencyType('Kabupaten Cirebon')).toBe('kabupaten');

        expect(normalizeWilayahMasterCode('32', 'PROVINCE')).toBe('32');
        expect(normalizeWilayahMasterCode('3274', 'REGENCY')).toBe('32.74');
        expect(normalizeWilayahMasterCode('327401', 'DISTRICT')).toBe(
            '32.74.01',
        );
        expect(normalizeWilayahMasterCode('3274011001', 'VILLAGE')).toBe(
            '32.74.01.1001',
        );
    });

    it('detects Sumopod URLs cleanly and adapts JWT, baseUrl, code format, and envelope pagination', () => {
        expect(
            isSumopodProvider('KEMENDAGRI', 'https://api-services.sumopod.com'),
        ).toBe(true);
        expect(
            isWilayahIdProvider(
                'KEMENDAGRI',
                'https://api-services.sumopod.com',
            ),
        ).toBe(false);
        expect(isSumopodProvider('KEMENDAGRI', 'https://wilayah.id/api')).toBe(
            false,
        );

        expect(
            normalizeSumopodBaseUrl(
                'https://api-services.sumopod.com/api/v1/wilayah/',
            ),
        ).toBe('https://api-services.sumopod.com');
        expect(normalizeSumopodApiKey('Bearer eyJhbGciOi.test.sig')).toBe(
            'eyJhbGciOi.test.sig',
        );
        expect(toSumopodCode('32.74', 'regency')).toBe('3274');
        expect(toSumopodCode('32.74.01', 'district')).toBe('327401');
        expect(toSumopodCode('32.74.01.1001', 'village')).toBe('3274011001');

        expect(
            parseSumopodListResponse({
                success: true,
                message: 'OK',
                data: [{ kode: '32', nama: 'Jawa Barat' }],
                meta: { page: 1, per_page: 20, total: 38, total_pages: 2 },
            }),
        ).toEqual({
            data: [{ kode: '32', nama: 'Jawa Barat' }],
            page: 1,
            totalPages: 2,
            total: 38,
        });
    });
});
