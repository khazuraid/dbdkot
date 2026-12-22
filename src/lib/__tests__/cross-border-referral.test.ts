import { beforeAll, describe, expect, it } from 'vitest';
import {
    buildCrossBorderWaMessage,
    createUnlockCookieValue,
    CROSS_BORDER_REFERRAL_TTL_MS,
    doesCityMatch,
    generateReferralPin,
    generateReferralToken,
    hashReferralPin,
    hashReferralToken,
    normalizeTargetCity,
    verifyReferralPinHash,
    verifyUnlockCookieValue,
} from '../domain/cross-border-referral';
import { getNavForActor } from '../nav';
import { DEFAULT_ROLE_PERMISSIONS } from '../permissions';
import { buildWhatsAppDocumentRequest } from '../whatsapp';

describe('Cross-border referral security, matching & WA dispatch', () => {
    beforeAll(() => {
        process.env.PII_HASH_KEY =
            process.env.PII_HASH_KEY ||
            '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    });

    it('uses a strict 3-day (72h) TTL', () => {
        expect(CROSS_BORDER_REFERRAL_TTL_MS).toBe(72 * 60 * 60 * 1000);
    });

    it('normalizes city names and prevents Kota vs Kabupaten Cirebon collision', () => {
        expect(normalizeTargetCity('Kab. Cirebon')).toBe('kab cirebon');
        expect(normalizeTargetCity('Kabupaten   Cirebon')).toBe('kab cirebon');
        expect(normalizeTargetCity('Kota Cirebon')).toBe('kota cirebon');

        expect(doesCityMatch('kab cirebon', 'Kabupaten Cirebon')).toBe(true);
        expect(doesCityMatch('kab cirebon', 'KAB. CIREBON')).toBe(true);
        expect(doesCityMatch('kab cirebon', 'Kab. Cirebon')).toBe(true);
        expect(doesCityMatch('kab cirebon', 'Kota Cirebon')).toBe(false);
        expect(doesCityMatch('kota cirebon', 'Kabupaten Cirebon')).toBe(false);
        expect(doesCityMatch('kota bandung', 'KOTA BANDUNG')).toBe(true);
        expect(
            normalizeTargetCity('Kabupaten Administrasi Kepulauan Seribu'),
        ).toBe('kab adm kepulauan seribu');
        expect(
            doesCityMatch(
                'Kabupaten Administrasi Kepulauan Seribu',
                'Kab. Adm. Kepulauan Seribu',
            ),
        ).toBe(true);
        expect(doesCityMatch('kab cirebon', 'Cirebon')).toBe(true);
        expect(doesCityMatch('kab indramayu', 'Kabupaten Majalengka')).toBe(
            false,
        );
    });

    it('generates and verifies cryptographically strong tokens, PINs, and unlock cookies', () => {
        const token = generateReferralToken();
        expect(token.length).toBeGreaterThanOrEqual(40);
        expect(hashReferralToken(token)).toMatch(/^[0-9a-f]{64}$/);
        expect(hashReferralToken(token)).not.toBe(token);

        const pin = generateReferralPin();
        expect(pin).toMatch(/^\d{6}$/);
        const pinHash = hashReferralPin('ref-1', pin);
        expect(verifyReferralPinHash('ref-1', pin, pinHash)).toBe(true);
        expect(verifyReferralPinHash('ref-1', '000000', pinHash)).toBe(
            pin === '000000',
        );
        expect(verifyReferralPinHash('ref-2', pin, pinHash)).toBe(false);

        const now = 1_700_000_000_000;
        const cookie = createUnlockCookieValue('ref-abc', now);
        expect(verifyUnlockCookieValue(cookie, 'ref-abc', now + 1000)).toBe(
            true,
        );
        expect(verifyUnlockCookieValue(cookie, 'ref-other', now + 1000)).toBe(
            false,
        );
        expect(
            verifyUnlockCookieValue(`${cookie}x`, 'ref-abc', now + 1000),
        ).toBe(false);
        expect(
            verifyUnlockCookieValue(cookie, 'ref-abc', now + 31 * 60 * 1000),
        ).toBe(false);
    });

    it('builds WA intro message with Dinkes verification badge, link, PIN, and no plaintext PII', () => {
        const msg = buildCrossBorderWaMessage({
            program: 'DBD',
            reportNumber: 'KDRS-20261222-0001',
            targetCity: 'Kabupaten Cirebon',
            sourceFacilityName: 'RSUD Gunung Jati',
            kelurahan: 'Ciperna',
            kecamatan: 'Talun',
            verifiedByName: 'dr. Budi',
            verifiedAt: new Date('2026-12-22T03:00:00Z'),
            publicUrl: 'https://vektoris.example.id/rujukan/secret-token',
            pin: '482910',
            expiresAt: new Date('2026-12-25T03:00:00Z'),
            portalInstitutionName: 'Dinas Kesehatan Kota Cirebon',
            pdfAttached: true,
        });
        expect(msg).toContain('Terverifikasi Dinas Kesehatan');
        expect(msg).toContain('dr. Budi');
        expect(msg).toContain('https://vektoris.example.id/rujukan/secret-token');
        expect(msg).toContain('482910');
        expect(msg).toContain('3 hari');
        expect(msg).not.toContain('NIK');
    });

    it('builds OpenWA send-document request with base64 PDF payload', () => {
        const req = buildWhatsAppDocumentRequest(
            {
                provider: 'openwa',
                url: 'http://openwa:2785',
                sessionId: 'wali-epi-main',
                token: 'secret-key',
            },
            '6281234567890',
            {
                documentBase64: 'JVBERi0xLjQK',
                filename: 'Rujukan-DBD-001.pdf',
                mimetype: 'application/pdf',
                caption: 'Surat Rujukan',
                message: 'Surat Rujukan',
                eventKind: 'CROSS_BORDER_REFERRAL',
            },
        );
        expect(req.url).toBe(
            'http://openwa:2785/api/sessions/wali-epi-main/messages/send-document',
        );
        expect(req.headers['X-API-Key']).toBe('secret-key');
        const body = JSON.parse(req.body) as Record<string, unknown>;
        expect(body).toMatchObject({
            chatId: '6281234567890@c.us',
            base64: 'JVBERi0xLjQK',
            mimetype: 'application/pdf',
            filename: 'Rujukan-DBD-001.pdf',
            caption: 'Surat Rujukan',
        });
    });

    it('exposes /admin/rujukan-luar-wilayah ONLY to ADMIN and DINKES nav', () => {
        const hrefsOf = (
            role: 'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT',
            profile: keyof typeof DEFAULT_ROLE_PERMISSIONS,
        ) =>
            getNavForActor(
                role,
                'ALL',
                DEFAULT_ROLE_PERMISSIONS[profile],
            ).flatMap((g) => g.items.map((i) => i.href));

        expect(hrefsOf('ADMIN', 'SUPER_ADMIN')).toContain(
            '/admin/rujukan-luar-wilayah',
        );
        expect(hrefsOf('DINKES', 'DINKES')).toContain(
            '/admin/rujukan-luar-wilayah',
        );
        expect(hrefsOf('PUSKESMAS', 'SURVEILANS_PUSKESMAS')).not.toContain(
            '/admin/rujukan-luar-wilayah',
        );
        expect(hrefsOf('RUMAH_SAKIT', 'SURVEILANS_RS')).not.toContain(
            '/admin/rujukan-luar-wilayah',
        );
        expect(hrefsOf('DINKES', 'DKPPP')).not.toContain(
            '/admin/rujukan-luar-wilayah',
        );
    });
});
