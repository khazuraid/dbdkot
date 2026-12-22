import { describe, expect, it } from 'vitest';
import {
    generateShortCode,
    normalizeShortTargetPath,
    shortenAppUrlsInMessage,
} from '../short-links';

describe('short-links utilities', () => {
    it('validates and normalizes safe relative app paths while rejecting open redirects', () => {
        expect(normalizeShortTargetPath('/laporan/abc-123')).toBe(
            '/laporan/abc-123',
        );
        expect(
            normalizeShortTargetPath(
                '  /admin/koreksi-wilayah?tab=cross_border  ',
            ),
        ).toBe('/admin/koreksi-wilayah?tab=cross_border');

        expect(normalizeShortTargetPath('')).toBeNull();
        expect(normalizeShortTargetPath('laporan/abc')).toBeNull();
        expect(normalizeShortTargetPath('//evil.example.com/phish')).toBeNull();
        expect(
            normalizeShortTargetPath('https://evil.example.com/x'),
        ).toBeNull();
        expect(normalizeShortTargetPath('/laporan/abc\nnext')).toBeNull();
        expect(normalizeShortTargetPath('/laporan/abc def')).toBeNull();
    });

    it('generates 6-character unambiguous alphanumeric short codes', () => {
        const codes = Array.from({ length: 20 }, () => generateShortCode(6));
        for (const code of codes) {
            expect(code).toMatch(/^[A-HJ-NP-Za-km-z2-9]{6}$/);
        }
        expect(new Set(codes).size).toBeGreaterThan(15);
    });

    it('shortens internal app links inside WA messages for both configured and fallback origins', async () => {
        const resolver = async (path: string) =>
            path === '/laporan/123'
                ? '/s/a8K3m2'
                : path === '/tindak-lanjut'
                  ? '/s/f0g991'
                  : path;

        const msgWithOrigin = [
            'Info kasus:',
            'Tautan: https://wali-epi.cirebonkota.go.id/laporan/123',
            'Lainnya: https://wali-epi.cirebonkota.go.id/tindak-lanjut',
            'Eksternal: https://kemkes.go.id/laporan/123',
        ].join('\n');

        const resOrigin = await shortenAppUrlsInMessage(
            msgWithOrigin,
            'https://wali-epi.cirebonkota.go.id',
            resolver,
        );
        expect(resOrigin).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/s/a8K3m2',
        );
        expect(resOrigin).toContain(
            'Lainnya: https://wali-epi.cirebonkota.go.id/s/f0g991',
        );
        expect(resOrigin).toContain(
            'Eksternal: https://kemkes.go.id/laporan/123',
        );

        const msgRelative = 'Tautan Detail & Tindak Lanjut: /laporan/123';
        const resRelative = await shortenAppUrlsInMessage(
            msgRelative,
            '',
            resolver,
        );
        expect(resRelative).toBe('Tautan Detail & Tindak Lanjut: /s/a8K3m2');
    });
});
