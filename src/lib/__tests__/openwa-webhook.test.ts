import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    extractInboundWaMessage,
    parseWaReplyCommand,
} from '../domain/wa-reply-handler';
import {
    buildRecipientMessageVariant,
    DEFAULT_WA_ANTIBAN_CONFIG,
    evaluateAntiBanGuard,
    extractInboundWaSender,
    extractOpenWaMessageId,
    isWithinQuietHoursWib,
    mapOpenWaAckToDeliveryStatus,
    normalizeWaJidOrPhone,
    shouldAdvanceDeliveryStatus,
    verifyOpenWaSignature,
} from '../openwa-webhook';

describe('OpenWA Webhook cryptographic verification & parsers', () => {
    const secret = 'super-secret-openwa-webhook-key-2026';
    const rawBody = JSON.stringify({
        event: 'message.ack',
        sessionId: '8f3c2b1a-9d4e-4c7a-8b2f-1e6d5a4c3b2a',
        data: { id: 'msg_123', ack: 'delivered' },
    });
    const validHex = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');

    it('accepts valid HMAC-SHA256 signatures with or without sha256= prefix', () => {
        expect(
            verifyOpenWaSignature(rawBody, `sha256=${validHex}`, secret),
        ).toBe(true);
        expect(verifyOpenWaSignature(rawBody, validHex, secret)).toBe(true);
    });

    it('rejects tampered payloads, wrong secrets, empty headers, or malformed signatures', () => {
        expect(
            verifyOpenWaSignature(`${rawBody} `, `sha256=${validHex}`, secret),
        ).toBe(false);
        expect(
            verifyOpenWaSignature(
                rawBody,
                `sha256=${validHex}`,
                'wrong-secret',
            ),
        ).toBe(false);
        expect(verifyOpenWaSignature(rawBody, '', secret)).toBe(false);
        expect(verifyOpenWaSignature(rawBody, null, secret)).toBe(false);
        expect(verifyOpenWaSignature(rawBody, `sha256=${validHex}`, '')).toBe(
            false,
        );
        expect(verifyOpenWaSignature(rawBody, 'sha256=not-hex', secret)).toBe(
            false,
        );
    });

    it('normalizes OpenWA JIDs and Indonesian phone formats', () => {
        expect(normalizeWaJidOrPhone('6281234567890@c.us')).toBe(
            '6281234567890',
        );
        expect(normalizeWaJidOrPhone('6281234567890:14@s.whatsapp.net')).toBe(
            '6281234567890',
        );
        expect(normalizeWaJidOrPhone('0812-3456-7890')).toBe('6281234567890');
        expect(normalizeWaJidOrPhone('')).toBe('');
    });

    it('extracts message IDs across OpenWA JSON response shapes', () => {
        expect(
            extractOpenWaMessageId(
                JSON.stringify({ success: true, messageId: 'true_123' }),
            ),
        ).toBe('true_123');
        expect(extractOpenWaMessageId({ data: { id: 'nested_456' } })).toBe(
            'nested_456',
        );
        expect(
            extractOpenWaMessageId({ message: { key: { id: 'baileys_789' } } }),
        ).toBe('baileys_789');
        expect(extractOpenWaMessageId('<html>error</html>')).toBeNull();
    });

    it('maps ack values and enforces monotonic delivery status progression', () => {
        expect(mapOpenWaAckToDeliveryStatus('sent')).toBe('SENT');
        expect(mapOpenWaAckToDeliveryStatus('delivered')).toBe('DELIVERED');
        expect(mapOpenWaAckToDeliveryStatus('read')).toBe('READ');
        expect(mapOpenWaAckToDeliveryStatus('failed')).toBe('FAILED');
        expect(mapOpenWaAckToDeliveryStatus(2)).toBe('DELIVERED');
        expect(mapOpenWaAckToDeliveryStatus(3)).toBe('READ');
        expect(mapOpenWaAckToDeliveryStatus(-1)).toBe('FAILED');

        expect(shouldAdvanceDeliveryStatus('SENT', 'DELIVERED')).toBe(true);
        expect(shouldAdvanceDeliveryStatus('DELIVERED', 'READ')).toBe(true);
        expect(shouldAdvanceDeliveryStatus('SENT', 'FAILED')).toBe(true);
        expect(shouldAdvanceDeliveryStatus('READ', 'DELIVERED')).toBe(false);
        expect(shouldAdvanceDeliveryStatus('READ', 'SENT')).toBe(false);
        expect(shouldAdvanceDeliveryStatus('DELIVERED', 'FAILED')).toBe(false);
    });
});

describe('6-Layer Anti-Ban Guard Policy', () => {
    // 2026-12-02 10:00 WIB = 2026-12-02 03:00 UTC (daytime, outside 21-06 quiet hours)
    const daytimeWib = new Date(Date.UTC(2026, 11, 2, 3, 0, 0));
    // 2026-12-02 22:30 WIB = 2026-12-02 15:30 UTC (inside 21-06 quiet hours)
    const nightWib = new Date(Date.UTC(2026, 11, 2, 15, 30, 0));

    it('detects WIB quiet hours accurately across midnight wrap', () => {
        expect(isWithinQuietHoursWib(daytimeWib, 21, 6)).toBe(false);
        expect(isWithinQuietHoursWib(nightWib, 21, 6)).toBe(true);
        // 05:59 WIB = 22:59 UTC previous day
        expect(
            isWithinQuietHoursWib(
                new Date(Date.UTC(2026, 11, 1, 22, 59)),
                21,
                6,
            ),
        ).toBe(true);
        // 06:00 WIB = 23:00 UTC previous day
        expect(
            isWithinQuietHoursWib(
                new Date(Date.UTC(2026, 11, 1, 23, 0)),
                21,
                6,
            ),
        ).toBe(false);
    });

    it('pauses outbound messages when OpenWA session is disconnected, except TEST', () => {
        const blocked = evaluateAntiBanGuard({
            eventKind: 'ASSIGNMENT',
            now: daytimeWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'disconnected',
                updatedAt: daytimeWib.toISOString(),
            },
            isWarmContact: true,
            isContactSuppressed: false,
            todaySentTotal: 0,
            todaySentCold: 0,
        });
        expect(blocked.allowed).toBe(false);
        if (!blocked.allowed) expect(blocked.code).toBe('SESSION_DISCONNECTED');

        const testAllowed = evaluateAntiBanGuard({
            eventKind: 'TEST',
            now: daytimeWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'disconnected',
                updatedAt: daytimeWib.toISOString(),
            },
            isWarmContact: false,
            isContactSuppressed: true,
            todaySentTotal: 999,
            todaySentCold: 999,
        });
        expect(testAllowed.allowed).toBe(true);
    });

    it('enforces gateway cooldown, contact suppression, and quiet hours (with urgent bypass)', () => {
        const cooldown = evaluateAntiBanGuard({
            eventKind: 'ASSIGNMENT',
            now: daytimeWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'ready',
                updatedAt: daytimeWib.toISOString(),
                cooldownUntil: new Date(
                    daytimeWib.getTime() + 10 * 60_000,
                ).toISOString(),
                cooldownReason: 'HTTP 429',
            },
            isWarmContact: true,
            isContactSuppressed: false,
            todaySentTotal: 1,
            todaySentCold: 0,
        });
        expect(cooldown.allowed).toBe(false);
        if (!cooldown.allowed) expect(cooldown.code).toBe('GATEWAY_COOLDOWN');

        const suppressed = evaluateAntiBanGuard({
            eventKind: 'ASSIGNMENT',
            now: daytimeWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'ready',
                updatedAt: daytimeWib.toISOString(),
            },
            isWarmContact: false,
            isContactSuppressed: true,
            suppressReason: 'Auto-suppress: 3x gagal',
            todaySentTotal: 1,
            todaySentCold: 0,
        });
        expect(suppressed.allowed).toBe(false);
        if (!suppressed.allowed) {
            expect(suppressed.code).toBe('CONTACT_SUPPRESSED');
        }

        const quietBlocked = evaluateAntiBanGuard({
            eventKind: 'SLA_WARNING_6H',
            now: nightWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'ready',
                updatedAt: nightWib.toISOString(),
            },
            isWarmContact: true,
            isContactSuppressed: false,
            todaySentTotal: 1,
            todaySentCold: 0,
        });
        expect(quietBlocked.allowed).toBe(false);
        if (!quietBlocked.allowed)
            expect(quietBlocked.code).toBe('QUIET_HOURS');

        const urgentAllowed = evaluateAntiBanGuard({
            eventKind: 'CLUSTER_ALERT',
            now: nightWib,
            config: DEFAULT_WA_ANTIBAN_CONFIG,
            sessionState: {
                status: 'ready',
                updatedAt: nightWib.toISOString(),
            },
            isWarmContact: false,
            isContactSuppressed: false,
            todaySentTotal: 1,
            todaySentCold: 0,
        });
        expect(urgentAllowed.allowed).toBe(true);
    });

    it('allows urgent cross-program alerts during quiet hours and above daily limits', () => {
        const deepNightWib = new Date(Date.UTC(2026, 11, 2, 16, 0, 0)); // 23:00 WIB
        for (const eventKind of [
            'GHPR_LYSSA_KLB_ALERT',
            'PAGHBTB_SEVERE_ALERT',
            'LEPTO_KLB_ALERT',
        ]) {
            const decision = evaluateAntiBanGuard({
                eventKind,
                now: deepNightWib,
                config: {
                    ...DEFAULT_WA_ANTIBAN_CONFIG,
                    dailyLimit: 5,
                    dailyColdLimit: 2,
                },
                sessionState: {
                    status: 'ready',
                    updatedAt: deepNightWib.toISOString(),
                },
                isWarmContact: false,
                isContactSuppressed: false,
                todaySentTotal: 100,
                todaySentCold: 100,
            });
            expect(decision.allowed).toBe(true);
        }
    });

    it('enforces daily cold cap while still allowing 2-way warm contacts', () => {
        const coldBlocked = evaluateAntiBanGuard({
            eventKind: 'ASSIGNMENT',
            now: daytimeWib,
            config: { ...DEFAULT_WA_ANTIBAN_CONFIG, dailyColdLimit: 10 },
            sessionState: {
                status: 'ready',
                updatedAt: daytimeWib.toISOString(),
            },
            isWarmContact: false,
            isContactSuppressed: false,
            todaySentTotal: 20,
            todaySentCold: 10,
        });
        expect(coldBlocked.allowed).toBe(false);
        if (!coldBlocked.allowed) {
            expect(coldBlocked.code).toBe('COLD_DAILY_CAP_REACHED');
        }

        const warmAllowed = evaluateAntiBanGuard({
            eventKind: 'ASSIGNMENT',
            now: daytimeWib,
            config: { ...DEFAULT_WA_ANTIBAN_CONFIG, dailyColdLimit: 10 },
            sessionState: {
                status: 'ready',
                updatedAt: daytimeWib.toISOString(),
            },
            isWarmContact: true,
            isContactSuppressed: false,
            todaySentTotal: 20,
            todaySentCold: 10,
        });
        expect(warmAllowed).toEqual({ allowed: true, contactWarmth: 'WARM' });
    });

    it('adds subtle per-recipient variation only for multi-recipient fan-out', () => {
        expect(buildRecipientMessageVariant('Halo', 0, 1, daytimeWib)).toBe(
            'Halo',
        );
        const variant = buildRecipientMessageVariant('Halo', 1, 3, daytimeWib);
        expect(variant).toContain('Halo');
        expect(variant).toContain('Selamat pagi');
        expect(variant).toContain('Ref #2-');
    });
});

describe('2-Way WhatsApp Reply Confirmation Parser', () => {
    it('parses TERIMA / SIAP / DITERIMA commands with or without report number', () => {
        expect(parseWaReplyCommand('TERIMA')).toEqual({
            action: 'ACCEPT',
            reportNumber: null,
        });
        expect(parseWaReplyCommand('siap!')).toEqual({
            action: 'ACCEPT',
            reportNumber: null,
        });
        expect(parseWaReplyCommand('diterima rs-20261203-0042')).toEqual({
            action: 'ACCEPT',
            reportNumber: 'RS-20261203-0042',
        });
        expect(parseWaReplyCommand('TERIMA #PKM-2026-0009')).toEqual({
            action: 'ACCEPT',
            reportNumber: 'PKM-2026-0009',
        });
        expect(parseWaReplyCommand('*TERIMA RS-20261214-0001*')).toEqual({
            action: 'ACCEPT',
            reportNumber: 'RS-20261214-0001',
        });
        expect(parseWaReplyCommand('TERIMA GHPR-RS-20261215-0001')).toEqual({
            action: 'ACCEPT',
            reportNumber: 'GHPR-RS-20261215-0001',
        });
        expect(parseWaReplyCommand('TERIMA LEPTO-RS-20261215-0001')).toEqual({
            action: 'ACCEPT',
            reportNumber: 'LEPTO-RS-20261215-0001',
        });
    });

    it('parses TOLAK / KEMBALIKAN commands with optional report number and reason', () => {
        expect(
            parseWaReplyCommand(
                'TOLAK RS-20261203-0042 Alamat masuk wilayah Puskesmas Kesambi',
            ),
        ).toEqual({
            action: 'REJECT',
            reportNumber: 'RS-20261203-0042',
            reason: 'Alamat masuk wilayah Puskesmas Kesambi',
        });

        expect(
            parseWaReplyCommand(
                'TOLAK GHPR-RS-20261215-0001 <Bukan wilayah kerja kami>',
            ),
        ).toEqual({
            action: 'REJECT',
            reportNumber: 'GHPR-RS-20261215-0001',
            reason: 'Bukan wilayah kerja kami',
        });

        expect(
            parseWaReplyCommand(
                'TOLAK LEPTO-RS-20261215-0001 Bukan wilayah kerja kami',
            ),
        ).toEqual({
            action: 'REJECT',
            reportNumber: 'LEPTO-RS-20261215-0001',
            reason: 'Bukan wilayah kerja kami',
        });

        expect(
            parseWaReplyCommand('tolak alamat bukan wilayah kerja kami'),
        ).toEqual({
            action: 'REJECT',
            reportNumber: null,
            reason: 'alamat bukan wilayah kerja kami',
        });

        expect(parseWaReplyCommand('KEMBALIKAN RS-20261203-0042')).toEqual({
            action: 'REJECT',
            reportNumber: 'RS-20261203-0042',
            reason: '',
        });
    });

    it('ignores casual chat and polite replies to prevent false-positive acceptance or auto-reply', () => {
        expect(parseWaReplyCommand('Terima kasih banyak pak')).toBeNull();
        expect(parseWaReplyCommand('Siap laksanakan nanti sore ya')).toBeNull();
        expect(parseWaReplyCommand('Halo admin, mohon info')).toBeNull();
        expect(parseWaReplyCommand('')).toBeNull();
    });

    it('extracts inbound body text and quotedMessageId across OpenWA / Baileys shapes', () => {
        expect(
            extractInboundWaMessage({
                body: 'TERIMA',
                quotedMessageId: 'msg-111',
            }),
        ).toEqual({ text: 'TERIMA', quotedMessageId: 'msg-111' });

        expect(
            extractInboundWaMessage({
                message: {
                    extendedTextMessage: {
                        text: 'TOLAK Bukan wilayah kami',
                        contextInfo: { stanzaId: 'baileys-999' },
                    },
                },
            }),
        ).toEqual({
            text: 'TOLAK Bukan wilayah kami',
            quotedMessageId: 'baileys-999',
        });

        expect(
            extractInboundWaMessage({
                message: {
                    ephemeralMessage: {
                        message: {
                            extendedTextMessage: {
                                text: 'TERIMA RS-20261214-0001',
                                contextInfo: { stanzaId: 'eph-555' },
                            },
                        },
                    },
                },
            }),
        ).toEqual({
            text: 'TERIMA RS-20261214-0001',
            quotedMessageId: 'eph-555',
        });
    });

    it('extracts sender phone across @lid, PN alternatives, and group JIDs', () => {
        expect(
            extractInboundWaSender({
                from: '123456789012345@lid',
                senderPn: '6281234567890@s.whatsapp.net',
            }),
        ).toEqual({
            senderPhone: '6281234567890',
            fromMe: false,
            isGroup: false,
            isLidOnly: false,
        });

        expect(
            extractInboundWaSender({
                from: '123456789012345@lid',
                key: { remoteJid: '123456789012345@lid', fromMe: false },
            }),
        ).toEqual({
            senderPhone: '',
            fromMe: false,
            isGroup: false,
            isLidOnly: true,
        });

        expect(
            extractInboundWaSender({
                from: '120363012345678901@g.us',
                senderPn: '6281234567890',
            }).isGroup,
        ).toBe(true);
    });

    it('parses VEKTORIS Radar AI 2-way commands and rejects casual chat', () => {
        expect(parseWaReplyCommand('RADAR')).toEqual({ action: 'AI_RADAR' });
        expect(parseWaReplyCommand('ringkasan!')).toEqual({ action: 'AI_RADAR' });
        expect(parseWaReplyCommand('AKSI')).toEqual({ action: 'AI_ACTIONS' });
        expect(parseWaReplyCommand('prioritas')).toEqual({ action: 'AI_ACTIONS' });
        expect(parseWaReplyCommand('TANYA kelurahan mana paling rawan DBD?')).toEqual({
            action: 'AI_ASK',
            question: 'kelurahan mana paling rawan DBD?',
        });
        expect(parseWaReplyCommand('ACK A1B2C3')).toEqual({
            action: 'AI_ACK',
            alertCode: 'A1B2C3',
        });
        expect(parseWaReplyCommand('SELESAI A1B2C3')).toEqual({
            action: 'AI_RESOLVE',
            alertCode: 'A1B2C3',
        });
        expect(parseWaReplyCommand('Selesai')).toEqual({
            action: 'AI_RESOLVE',
            alertCode: null,
        });
        // Anti-false-positive on casual messages
        expect(parseWaReplyCommand('Terima kasih sudah radar info')).toBeNull();
        expect(parseWaReplyCommand('Saya mau tanya sebentar pak')).toBeNull();
        expect(parseWaReplyCommand('Pekerjaan sudah selesai semua terima kasih')).toBeNull();
    });

    it('allows only CRITICAL AI_EWS_ALERT to bypass quiet hours and daily cap', () => {
        const quietNightUtc = new Date('2026-12-23T16:00:00Z'); // 23:00 WIB
        const baseParams = {
            now: quietNightUtc,
            config: {
                gatewayPhone: '',
                dailyLimit: 10,
                dailyColdLimit: 5,
                quietHoursEnabled: true,
                quietStartHourWib: 21,
                quietEndHourWib: 6,
                autoSuppressEnabled: true,
                suppressAfterFailures: 3,
            },
            sessionState: { status: 'ready', updatedAt: quietNightUtc.toISOString() },
            isWarmContact: true,
            isContactSuppressed: false,
            todaySentTotal: 15,
            todaySentCold: 0,
        };

        const critical = evaluateAntiBanGuard({
            ...baseParams,
            eventKind: 'AI_EWS_ALERT',
            alertSeverity: 'CRITICAL',
        });
        expect(critical.allowed).toBe(true);

        const high = evaluateAntiBanGuard({
            ...baseParams,
            eventKind: 'AI_EWS_ALERT',
            alertSeverity: 'HIGH',
        });
        expect(high.allowed).toBe(false);
        if (!high.allowed) expect(high.code).toBe('QUIET_HOURS');

        const medium = evaluateAntiBanGuard({
            ...baseParams,
            eventKind: 'AI_EWS_ALERT',
            alertSeverity: 'MEDIUM',
        });
        expect(medium.allowed).toBe(false);
    });
});
