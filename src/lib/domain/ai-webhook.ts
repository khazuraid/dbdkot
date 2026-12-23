import crypto from 'node:crypto';
import { count, desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { aiWebhookEndpoints } from '@/db/schema';
import type { AiAlertCategory, AiAlertRecord, AiAlertSeverity, AiProgram } from '@/lib/ai/types';
import { decryptSettingValue, encryptSettingValue, safeFetch } from '@/lib/security-server';

export const MAX_ACTIVE_AI_WEBHOOKS = 5;
export const AI_WEBHOOK_TIMEOUT_MS = 5_000;
export const AI_WEBHOOK_CIRCUIT_BREAKER_THRESHOLD = 5;
export const AI_WEBHOOK_PAUSE_MINUTES = 30;
export const MAX_RECENT_DELIVERIES = 20;

const SEVERITY_RANK: Record<AiAlertSeverity, number> = {
    LOW: 1,
    MEDIUM: 2,
    HIGH: 3,
    CRITICAL: 4,
};

export type AiWebhookDeliveryLog = {
    deliveryId: string;
    event: string;
    alertKey?: string | null;
    statusCode: number | null;
    ok: boolean;
    durationMs: number;
    error?: string | null;
    at: string;
};

export type AiWebhookEndpointView = {
    id: string;
    name: string;
    url: string;
    events: string[];
    minSeverity: AiAlertSeverity;
    isActive: boolean;
    consecutiveFailures: number;
    pausedUntil: string | null;
    lastDeliveryAt: string | null;
    lastStatusCode: number | null;
    recentDeliveries: AiWebhookDeliveryLog[];
    createdAt: string;
    updatedAt: string;
};

export type AiWebhookZeroPiiPayload = {
    alertKey: string;
    shortCode: string;
    category: AiAlertCategory;
    program: AiProgram;
    severity: AiAlertSeverity;
    kelurahan: string | null;
    kecamatan: string | null;
    title: string;
    summary: string;
    factors: Array<{ code: string; label: string; points?: number; detail?: string }>;
    createdAt: string;
    link: string;
};

/**
 * Computes HMAC-SHA256 signature over `${timestamp}.${rawBody}`.
 */
export function signAiWebhookPayload(
    rawBody: string,
    secret: string,
    timestampMs: number | string,
): string {
    const hmac = crypto
        .createHmac('sha256', secret)
        .update(`${timestampMs}.${rawBody}`)
        .digest('hex');
    return `sha256=${hmac}`;
}

export function buildAiWebhookHeaders(params: {
    rawBody: string;
    secret: string;
    event: 'ai_alert.created' | 'ai_alert.test';
    deliveryId: string;
    timestampMs: number;
}): Record<string, string> {
    return {
        'Content-Type': 'application/json',
        'X-Vektoris-Signature': signAiWebhookPayload(
            params.rawBody,
            params.secret,
            params.timestampMs,
        ),
        'X-Vektoris-Event': params.event,
        'X-Vektoris-Delivery-Id': params.deliveryId,
        'X-Vektoris-Timestamp': String(params.timestampMs),
    };
}

/**
 * Timing-safe verification with anti-replay window (default 5 minutes).
 */
export function verifyAiWebhookSignature(params: {
    rawBody: string;
    signatureHeader: string | null | undefined;
    timestampHeader: string | null | undefined;
    secret: string;
    nowMs?: number;
    maxSkewMs?: number;
}): boolean {
    const sig = params.signatureHeader?.trim() ?? '';
    const tsRaw = params.timestampHeader?.trim() ?? '';
    if (!sig || !tsRaw || !params.secret.trim()) return false;

    const tsNum = Number(tsRaw);
    if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
    const nowMs = params.nowMs ?? Date.now();
    const maxSkew = params.maxSkewMs ?? 5 * 60 * 1000;
    if (Math.abs(nowMs - tsNum) > maxSkew) return false;

    const expected = signAiWebhookPayload(params.rawBody, params.secret, tsRaw)
        .replace(/^sha256=/i, '')
        .toLowerCase();
    const provided = sig.replace(/^sha256=/i, '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(provided)) return false;

    return crypto.timingSafeEqual(
        Buffer.from(provided, 'hex'),
        Buffer.from(expected, 'hex'),
    );
}

/**
 * Checks whether an endpoint subscription matches the alert category, severity, and circuit breaker state.
 */
export function shouldSendToWebhookEndpoint(
    endpoint: {
        isActive: boolean;
        pausedUntil: Date | null;
        events: readonly string[];
        minSeverity: string;
    },
    alert: { category: AiAlertCategory; severity: AiAlertSeverity },
    now: Date = new Date(),
): boolean {
    if (!endpoint.isActive) return false;
    if (endpoint.pausedUntil && endpoint.pausedUntil.getTime() > now.getTime()) {
        return false;
    }
    const minRank =
        SEVERITY_RANK[endpoint.minSeverity as AiAlertSeverity] ??
        SEVERITY_RANK.HIGH;
    if ((SEVERITY_RANK[alert.severity] ?? 0) < minRank) return false;
    if (endpoint.events.length > 0 && !endpoint.events.includes(alert.category)) {
        return false;
    }
    return true;
}

/**
 * Strictly constructs a Zero-PII payload for outbound webhooks.
 */
export function buildZeroPiiWebhookPayload(
    alert: AiAlertRecord,
): AiWebhookZeroPiiPayload {
    const cleanText = (s: string) =>
        s
            .replace(/\b\d{16}\b/g, '[NIK]')
            .replace(/\b(?:\+?62|08)\d{7,12}\b/g, '[HP]');

    return {
        alertKey: alert.alertKey,
        shortCode: alert.shortCode,
        category: alert.category,
        program: alert.program,
        severity: alert.severity,
        kelurahan: alert.kelurahan,
        kecamatan: alert.kecamatan ?? null,
        title: cleanText(alert.title),
        summary: cleanText(alert.summary),
        factors: alert.factors.map((f) => ({
            code: f.code,
            label: f.label,
            ...(f.points !== undefined ? { points: f.points } : {}),
            ...(f.detail ? { detail: cleanText(f.detail) } : {}),
        })),
        createdAt: alert.createdAt,
        link: '/radar-ai',
    };
}

function toView(row: typeof aiWebhookEndpoints.$inferSelect): AiWebhookEndpointView {
    const deliveries = Array.isArray(row.recentDeliveriesJson)
        ? (row.recentDeliveriesJson as AiWebhookDeliveryLog[])
        : [];
    return {
        id: row.id,
        name: row.name,
        url: row.url,
        events: row.events ?? [],
        minSeverity: (row.minSeverity as AiAlertSeverity) || 'HIGH',
        isActive: row.isActive,
        consecutiveFailures: row.consecutiveFailures,
        pausedUntil: row.pausedUntil ? row.pausedUntil.toISOString() : null,
        lastDeliveryAt: row.lastDeliveryAt ? row.lastDeliveryAt.toISOString() : null,
        lastStatusCode: row.lastStatusCode,
        recentDeliveries: deliveries.slice(0, MAX_RECENT_DELIVERIES),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

export async function listAiWebhookEndpoints(): Promise<AiWebhookEndpointView[]> {
    const rows = await getDb()
        .select()
        .from(aiWebhookEndpoints)
        .orderBy(desc(aiWebhookEndpoints.createdAt));
    return rows.map(toView);
}

export async function createAiWebhookEndpoint(input: {
    name: string;
    url: string;
    secret: string;
    events: string[];
    minSeverity: AiAlertSeverity;
    isActive?: boolean;
    createdById?: string | null;
}): Promise<{ ok: true; endpoint: AiWebhookEndpointView } | { ok: false; error: string }> {
    const db = getDb();
    const isActive = input.isActive ?? true;

    if (isActive) {
        const [{ n }] = await db
            .select({ n: count() })
            .from(aiWebhookEndpoints)
            .where(eq(aiWebhookEndpoints.isActive, true));
        if (Number(n) >= MAX_ACTIVE_AI_WEBHOOKS) {
            return {
                ok: false,
                error: `Maksimal ${MAX_ACTIVE_AI_WEBHOOKS} endpoint webhook aktif diperbolehkan.`,
            };
        }
    }

    const cleanUrl = input.url.trim();
    if (
        process.env.NODE_ENV === 'production' &&
        !cleanUrl.toLowerCase().startsWith('https://')
    ) {
        return {
            ok: false,
            error: 'URL webhook wajib menggunakan HTTPS di lingkungan produksi.',
        };
    }

    const secret =
        input.secret.trim() || crypto.randomBytes(24).toString('hex');
    const [created] = await db
        .insert(aiWebhookEndpoints)
        .values({
            name: input.name.trim(),
            url: cleanUrl,
            secretEncrypted: encryptSettingValue(secret),
            events: input.events,
            minSeverity: input.minSeverity,
            isActive,
            createdById: input.createdById ?? null,
        })
        .returning();

    return { ok: true, endpoint: toView(created) };
}

export async function updateAiWebhookEndpoint(
    id: string,
    patch: {
        name?: string;
        url?: string;
        secret?: string;
        events?: string[];
        minSeverity?: AiAlertSeverity;
        isActive?: boolean;
        resetCircuitBreaker?: boolean;
    },
): Promise<{ ok: true; endpoint: AiWebhookEndpointView } | { ok: false; error: string }> {
    const db = getDb();
    const [existing] = await db
        .select()
        .from(aiWebhookEndpoints)
        .where(eq(aiWebhookEndpoints.id, id))
        .limit(1);
    if (!existing) {
        return { ok: false, error: 'Endpoint webhook tidak ditemukan.' };
    }

    if (patch.isActive === true && !existing.isActive) {
        const [{ n }] = await db
            .select({ n: count() })
            .from(aiWebhookEndpoints)
            .where(eq(aiWebhookEndpoints.isActive, true));
        if (Number(n) >= MAX_ACTIVE_AI_WEBHOOKS) {
            return {
                ok: false,
                error: `Maksimal ${MAX_ACTIVE_AI_WEBHOOKS} endpoint webhook aktif diperbolehkan.`,
            };
        }
    }

    const nextUrl = patch.url?.trim() ?? existing.url;
    if (
        process.env.NODE_ENV === 'production' &&
        !nextUrl.toLowerCase().startsWith('https://')
    ) {
        return {
            ok: false,
            error: 'URL webhook wajib menggunakan HTTPS di lingkungan produksi.',
        };
    }

    const [updated] = await db
        .update(aiWebhookEndpoints)
        .set({
            name: patch.name?.trim() ?? existing.name,
            url: nextUrl,
            ...(patch.secret && patch.secret.trim()
                ? { secretEncrypted: encryptSettingValue(patch.secret.trim()) }
                : {}),
            events: patch.events ?? existing.events,
            minSeverity: patch.minSeverity ?? existing.minSeverity,
            isActive: patch.isActive ?? existing.isActive,
            ...(patch.resetCircuitBreaker
                ? { consecutiveFailures: 0, pausedUntil: null }
                : {}),
            updatedAt: new Date(),
        })
        .where(eq(aiWebhookEndpoints.id, id))
        .returning();

    return { ok: true, endpoint: toView(updated) };
}

export async function deleteAiWebhookEndpoint(id: string): Promise<boolean> {
    const deleted = await getDb()
        .delete(aiWebhookEndpoints)
        .where(eq(aiWebhookEndpoints.id, id))
        .returning({ id: aiWebhookEndpoints.id });
    return deleted.length > 0;
}

export function computeNextCircuitBreakerState(
    currentFailures: number,
    ok: boolean,
    now: Date = new Date(),
): { consecutiveFailures: number; pausedUntil: Date | null } {
    if (ok) {
        return { consecutiveFailures: 0, pausedUntil: null };
    }
    const nextFailures = currentFailures + 1;
    if (nextFailures >= AI_WEBHOOK_CIRCUIT_BREAKER_THRESHOLD) {
        return {
            consecutiveFailures: nextFailures,
            pausedUntil: new Date(
                now.getTime() + AI_WEBHOOK_PAUSE_MINUTES * 60_000,
            ),
        };
    }
    return { consecutiveFailures: nextFailures, pausedUntil: null };
}

export async function deliverAiWebhook(params: {
    endpointId: string;
    event: 'ai_alert.created' | 'ai_alert.test';
    payload: AiWebhookZeroPiiPayload | Record<string, unknown>;
    alertKey?: string | null;
}): Promise<AiWebhookDeliveryLog> {
    const db = getDb();
    const deliveryId = crypto.randomUUID();
    const timestampMs = Date.now();
    const startMs = Date.now();

    const [endpoint] = await db
        .select()
        .from(aiWebhookEndpoints)
        .where(eq(aiWebhookEndpoints.id, params.endpointId))
        .limit(1);

    if (!endpoint) {
        return {
            deliveryId,
            event: params.event,
            alertKey: params.alertKey ?? null,
            statusCode: null,
            ok: false,
            durationMs: 0,
            error: 'Endpoint tidak ditemukan.',
            at: new Date().toISOString(),
        };
    }

    const secret = decryptSettingValue(endpoint.secretEncrypted);
    const rawBody = JSON.stringify({
        event: params.event,
        deliveryId,
        timestamp: timestampMs,
        data: params.payload,
    });
    const headers = buildAiWebhookHeaders({
        rawBody,
        secret,
        event: params.event,
        deliveryId,
        timestampMs,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_WEBHOOK_TIMEOUT_MS);
    let statusCode: number | null = null;
    let ok = false;
    let error: string | null = null;

    try {
        const res = await safeFetch(
            endpoint.url,
            {
                method: 'POST',
                headers,
                body: rawBody,
                signal: controller.signal,
            },
            { allowHttp: process.env.NODE_ENV !== 'production' },
        );
        statusCode = res.status;
        ok = res.ok;
        if (!res.ok) {
            error = `HTTP ${res.status} ${res.statusText}`.trim();
        }
    } catch (err) {
        error =
            err instanceof Error
                ? err.name === 'AbortError'
                    ? 'Timeout (> 5 detik)'
                    : err.message
                : String(err);
    } finally {
        clearTimeout(timer);
    }

    const durationMs = Date.now() - startMs;
    const logEntry: AiWebhookDeliveryLog = {
        deliveryId,
        event: params.event,
        alertKey: params.alertKey ?? null,
        statusCode,
        ok,
        durationMs,
        error,
        at: new Date().toISOString(),
    };

    const prevLogs = Array.isArray(endpoint.recentDeliveriesJson)
        ? (endpoint.recentDeliveriesJson as AiWebhookDeliveryLog[])
        : [];
    const nextLogs = [logEntry, ...prevLogs].slice(0, MAX_RECENT_DELIVERIES);
    const cbState = computeNextCircuitBreakerState(
        endpoint.consecutiveFailures,
        ok,
    );

    await db
        .update(aiWebhookEndpoints)
        .set({
            consecutiveFailures: cbState.consecutiveFailures,
            pausedUntil: cbState.pausedUntil,
            lastDeliveryAt: new Date(),
            lastStatusCode: statusCode,
            recentDeliveriesJson: nextLogs,
            updatedAt: new Date(),
        })
        .where(eq(aiWebhookEndpoints.id, endpoint.id));

    return logEntry;
}

export async function sendTestAiWebhook(
    endpointId: string,
): Promise<AiWebhookDeliveryLog> {
    return deliverAiWebhook({
        endpointId,
        event: 'ai_alert.test',
        payload: {
            message: 'Uji koneksi webhook VEKTORIS Radar AI berhasil (0 PII).',
            service: 'vektoris-radar-ai',
            environment: process.env.NODE_ENV ?? 'production',
        },
        alertKey: 'test-ping',
    });
}
