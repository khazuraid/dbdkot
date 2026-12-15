import { describe, expect, it } from 'vitest';
import {
    isWilayahIdProvider,
    normalizeKemendagriCode,
    parseWilayahIdResponse,
} from '../services/wilayah-helpers';

describe('Kemendagri wilayah.id adapter helpers', () => {
    it('normalizes dotted and undotted Kemendagri codes per level', () => {
        expect(normalizeKemendagriCode('32', 'province')).toBe('32');
        expect(normalizeKemendagriCode('3274', 'regency')).toBe('32.74');
        expect(normalizeKemendagriCode('32.74', 'regency')).toBe('32.74');
        expect(normalizeKemendagriCode('327401', 'district')).toBe('32.74.01');
        expect(normalizeKemendagriCode('32.74.01', 'district')).toBe('32.74.01');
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
});
