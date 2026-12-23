import { describe, expect, it } from 'vitest';
import {
    buildAiWebhookHeaders,
    buildZeroPiiWebhookPayload,
    computeNextCircuitBreakerState,
    shouldSendToWebhookEndpoint,
    verifyAiWebhookSignature,
} from '../domain/ai-webhook';
import { isPrivateIp } from '../security-server';

describe('AI Outbound Signed Webhook', () => {
    it('signs and verifies HMAC-SHA256 payloads with timestamp anti-replay window', () => {
        const rawBody = JSON.stringify({ hello: 'vektoris' });
        const secret = 'super-secret-hmac-key';
        const nowMs = Date.now();
        const headers = buildAiWebhookHeaders({
            rawBody,
            secret,
            event: 'ai_alert.created',
            deliveryId: 'del-1',
            timestampMs: nowMs,
        });

        expect(
            verifyAiWebhookSignature({
                rawBody,
                signatureHeader: headers['X-Vektoris-Signature'],
                timestampHeader: headers['X-Vektoris-Timestamp'],
                secret,
                nowMs,
            }),
        ).toBe(true);

        // Stale replay (> 5 min) rejected
        expect(
            verifyAiWebhookSignature({
                rawBody,
                signatureHeader: headers['X-Vektoris-Signature'],
                timestampHeader: String(nowMs - 10 * 60 * 1000),
                secret,
                nowMs,
            }),
        ).toBe(false);

        // Tampered body rejected
        expect(
            verifyAiWebhookSignature({
                rawBody: rawBody + ' ',
                signatureHeader: headers['X-Vektoris-Signature'],
                timestampHeader: headers['X-Vektoris-Timestamp'],
                secret,
                nowMs,
            }),
        ).toBe(false);
    });

    it('filters by event category, minSeverity, and circuit breaker pause', () => {
        const now = new Date('2026-12-23T12:00:00Z');
        const ep = {
            isActive: true,
            pausedUntil: null,
            events: ['KLB_ANOMALY', 'CLUSTER_MULTI'],
            minSeverity: 'HIGH',
        };
        expect(
            shouldSendToWebhookEndpoint(
                ep,
                { category: 'KLB_ANOMALY', severity: 'CRITICAL' },
                now,
            ),
        ).toBe(true);
        expect(
            shouldSendToWebhookEndpoint(
                ep,
                { category: 'KLB_ANOMALY', severity: 'MEDIUM' },
                now,
            ),
        ).toBe(false);
        expect(
            shouldSendToWebhookEndpoint(
                ep,
                { category: 'DATA_QUALITY', severity: 'CRITICAL' },
                now,
            ),
        ).toBe(false);
        expect(
            shouldSendToWebhookEndpoint(
                { ...ep, pausedUntil: new Date(now.getTime() + 60_000) },
                { category: 'KLB_ANOMALY', severity: 'CRITICAL' },
                now,
            ),
        ).toBe(false);
    });

    it('trips circuit breaker after 5 consecutive failures and resets on success', () => {
        const now = new Date('2026-12-23T12:00:00Z');
        expect(computeNextCircuitBreakerState(3, false, now).pausedUntil).toBeNull();
        const tripped = computeNextCircuitBreakerState(4, false, now);
        expect(tripped.consecutiveFailures).toBe(5);
        expect(tripped.pausedUntil).not.toBeNull();
        expect(computeNextCircuitBreakerState(5, true, now)).toEqual({
            consecutiveFailures: 0,
            pausedUntil: null,
        });
    });

    it('redacts accidental PII from outbound payload and blocks private IPs (SSRF guard)', () => {
        const payload = buildZeroPiiWebhookPayload({
            id: 'id-1',
            alertKey: 'key-1',
            shortCode: 'ABC123',
            category: 'KLB_ANOMALY',
            program: 'DBD',
            severity: 'HIGH',
            entityType: null,
            entityId: null,
            kelurahan: 'Kejaksan',
            institutionId: null,
            title: 'Test NIK 3274015505950001',
            summary: 'HP 081234567890',
            factors: [],
            status: 'ACTIVE',
            notifiedAt: null,
            acknowledgedBy: null,
            acknowledgedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });
        expect(payload.title).not.toContain('3274015505950001');
        expect(payload.summary).not.toContain('081234567890');
        expect(isPrivateIp('127.0.0.1')).toBe(true);
        expect(isPrivateIp('169.254.169.254')).toBe(true);
        expect(isPrivateIp('10.0.0.5')).toBe(true);
    });
});
