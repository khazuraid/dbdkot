import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../db';
import { systemSettings, waDispatches } from '../db/schema';
import {
    clearGatewayCooldown,
    countRecentGatewayFailures,
    evaluateAntiBanGuard,
    extractOpenWaMessageId,
    getContactTrustState,
    getTodaySendUsage,
    isSessionDisconnectedStatus,
    readAntiBanConfig,
    readSessionState,
    recordContactDeliveryFailure,
    recordContactOutbound,
    triggerGatewayCooldown,
    writeSessionState,
} from './openwa-webhook';
import { isValidUuid } from './security';
import {
    decryptSettingValue,
    getTrustedWhatsAppOrigins,
    safeFetch,
} from './security-server';

export type WaProvider = 'openwa' | 'generic';

export type WaEventKind =
    | 'ASSIGNMENT'
    | 'NEW_REPORT'
    | 'REPORT_REJECTED'
    | 'CLUSTER_ALERT'
    | 'SLA_WARNING_6H'
    | 'SLA_ESCALATION_24H'
    | 'PE_SLA_WARNING'
    | 'PE_SLA_WARNING_12H'
    | 'PE_STARTED'
    | 'PE_COMPLETED'
    | 'PE_VERIFIED'
    | 'PE_REJECTED'
    | 'FOGGING_REQUIRED'
    | 'FOGGING_SCHEDULED'
    | 'FOGGING_H_MINUS_1'
    | 'FOGGING_DAY_0'
    | 'FOGGING_COMPLETED'
    | 'CROSS_BORDER'
    | 'CROSS_BORDER_REFERRAL'
    | 'MANUAL_ALERT'
    | 'TEST'
    | 'GHPR_ASSIGNMENT'
    | 'GHPR_CROSS_BORDER'
    | 'GHPR_REJECTED'
    | 'GHPR_SLA_BREACH'
    | 'GHPR_RC_REFERRAL'
    | 'GHPR_UNMAPPED'
    | 'GHPR_VERIFIED'
    | 'GHPR_VAR_REMINDER_H1'
    | 'GHPR_VAR_DAY0'
    | 'GHPR_OBS_14D_REMINDER'
    | 'GHPR_LYSSA_KLB_ALERT'
    | 'PAGHBTB_ASSIGNED'
    | 'PAGHBTB_ACCEPTED'
    | 'PAGHBTB_REJECTED'
    | 'PAGHBTB_REASSIGNED'
    | 'PAGHBTB_CROSS_BORDER'
    | 'PAGHBTB_VERIFIED'
    | 'PAGHBTB_CLOSED'
    | 'PAGHBTB_SEVERE_ALERT'
    | 'LEPTO_NEW_REPORT'
    | 'LEPTO_ASSIGNMENT'
    | 'LEPTO_CROSS_BORDER'
    | 'LEPTO_REJECTED'
    | 'LEPTO_PE_COMPLETED'
    | 'LEPTO_PE_VERIFIED'
    | 'LEPTO_PE_REJECTED'
    | 'LEPTO_KLB_ALERT'
    | 'LEPTO_WEEKLY_REMINDER'
    | 'AI_EWS_ALERT';

export type DispatchWhatsAppInput = {
    recipientPhone: string;
    recipientRole?: string | null;
    institutionId?: string | null;
    reportRSId?: string | null;
    ghprReportId?: string | null;
    paghbtbReportId?: string | null;
    leptoReportId?: string | null;
    eventKind: WaEventKind;
    alertSeverity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    alertCode?: string;
    message: string;
    bypassCooldown?: boolean;
};

export type DispatchWhatsAppResult = {
    id: string;
    providerMode: 'WEBHOOK' | 'LOCAL_FALLBACK';
    deliveryStatus:
        'SENT' | 'DELIVERED' | 'READ' | 'FALLBACK_LOGGED' | 'FAILED';
    detail?: string;
    retryable?: boolean;
    retryAfterSeconds?: number;
    errorDetail?: string;
};

export type GatewayConfig = {
    provider: WaProvider;
    url: string;
    sessionId?: string;
    token?: string;
    enabled: boolean;
    envManaged?: boolean;
};

export type WhatsAppGatewaySummary = {
    provider: WaProvider;
    baseUrl: string;
    sessionId: string;
    enabled: boolean;
    hasToken: boolean;
    envManaged: boolean;
};

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const DISPATCH_TIMEOUT_MS = 15_000;

export function normalizeIndonesianPhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
}

export function getCooldownMs(eventKind: WaEventKind): number {
    if (
        eventKind === 'TEST' ||
        eventKind === 'MANUAL_ALERT' ||
        eventKind === 'CROSS_BORDER_REFERRAL' ||
        eventKind === 'GHPR_LYSSA_KLB_ALERT' ||
        eventKind === 'PAGHBTB_SEVERE_ALERT' ||
        eventKind === 'LEPTO_KLB_ALERT'
    ) {
        return 0;
    }
    if (eventKind === 'CLUSTER_ALERT') {
        return 60 * 60 * 1000;
    }
    if (
        eventKind === 'SLA_WARNING_6H' ||
        eventKind === 'SLA_ESCALATION_24H' ||
        eventKind === 'GHPR_SLA_BREACH' ||
        eventKind === 'PE_SLA_WARNING' ||
        eventKind === 'PE_SLA_WARNING_12H'
    ) {
        return 6 * 60 * 60 * 1000;
    }
    // Referral and unmapped notices are one-shot per case: they are already
    // guarded by status checks at the call site, so no extra suppression.
    if (eventKind === 'GHPR_RC_REFERRAL' || eventKind === 'GHPR_UNMAPPED') {
        return 0;
    }
    return 10 * 60 * 1000;
}

const NON_RETRYABLE_ERROR_CODES = new Set([
    'INVALID_PHONE',
    'INVALID_SESSION',
    'SESSION_NOT_FOUND',
    'SESSION_DISCONNECTED',
    'CONFIG_ERROR',
    'SSRF_BLOCKED',
    'BAD_REQUEST',
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
]);

/**
 * Determines whether a WhatsApp gateway failure should be retried by BullMQ.
 * 429 / 408 / 5xx / transient network/timeout errors are retryable;
 * 400 / 401 / 403 / 404 / dead session / config errors are permanent failures.
 */
export function isRetryableGatewayFailure(
    httpStatus?: number | null,
    errorCode?: string | null,
): boolean {
    const normalizedCode = errorCode?.trim().toUpperCase() ?? '';
    if (normalizedCode && NON_RETRYABLE_ERROR_CODES.has(normalizedCode)) {
        return false;
    }
    if (typeof httpStatus === 'number' && Number.isFinite(httpStatus)) {
        if (httpStatus === 429 || httpStatus === 408) return true;
        if (httpStatus >= 500 && httpStatus < 600) return true;
        if (httpStatus >= 400 && httpStatus < 500) return false;
    }
    return true;
}

/**
 * Extracts a concise human-readable failure or fallback summary from
 * `wa_dispatches.response_meta` for UI display and toast notifications.
 */
export function extractWaErrorSummary(responseMeta: unknown): string | null {
    if (!responseMeta || typeof responseMeta !== 'object') return null;
    const meta = responseMeta as Record<string, unknown>;

    if (meta.reason === 'NO_RECIPIENT_PHONE') {
        return 'Belum ada petugas tujuan yang mengaktifkan nomor WhatsApp.';
    }
    if (meta.skipped === 'duplicate_cooldown') {
        return 'Dilewati karena cooldown pesan duplikat.';
    }
    if (
        typeof meta.antiBanCode === 'string' &&
        typeof meta.reason === 'string'
    ) {
        return meta.reason.trim();
    }
    if (meta.rateLimited === true) {
        const code =
            typeof meta.code === 'string' && meta.code.trim()
                ? meta.code.trim()
                : 'HTTP 429';
        const retrySec =
            typeof meta.retryAfterSeconds === 'number' &&
            Number.isFinite(meta.retryAfterSeconds)
                ? ` (coba lagi ${meta.retryAfterSeconds} dtk)`
                : '';
        return `Rate limit gateway (${code})${retrySec}`;
    }
    if (typeof meta.error === 'string' && meta.error.trim()) {
        return meta.error.trim();
    }
    if (typeof meta.reason === 'string' && meta.reason.trim()) {
        return meta.reason.trim();
    }
    if (typeof meta.httpStatus === 'number' && meta.httpStatus >= 400) {
        const body = typeof meta.body === 'string' ? meta.body : '';
        return extractGatewayErrorDetail(meta.httpStatus, body);
    }
    if (typeof meta.note === 'string' && meta.note.trim()) {
        return meta.note.trim();
    }
    return null;
}

export function parseRateLimitMeta(
    status: number,
    bodyText: string,
    retryAfterHeader?: string | null,
): { rateLimited: boolean; code?: string; retryAfterSeconds?: number } {
    if (status !== 429) return { rateLimited: false };
    let code: string | undefined;
    let retryAfterSeconds: number | undefined;
    try {
        const parsed = JSON.parse(bodyText) as {
            code?: unknown;
            retryAfterSeconds?: unknown;
        };
        if (typeof parsed.code === 'string') code = parsed.code;
        if (
            typeof parsed.retryAfterSeconds === 'number' &&
            Number.isFinite(parsed.retryAfterSeconds)
        ) {
            retryAfterSeconds = parsed.retryAfterSeconds;
        }
    } catch {
        // Non-JSON 429 body
    }
    if (retryAfterSeconds === undefined && retryAfterHeader) {
        const n = Number(retryAfterHeader);
        if (Number.isFinite(n) && n >= 0) retryAfterSeconds = n;
    }
    return { rateLimited: true, code, retryAfterSeconds };
}

export function extractGatewayErrorDetail(
    status: number,
    bodyText: string,
): string {
    let msg = '';
    const trimmed = bodyText.trim();
    if (trimmed) {
        try {
            const parsed = JSON.parse(trimmed) as {
                message?: unknown;
                error?: unknown;
            };
            if (Array.isArray(parsed.message)) {
                msg = parsed.message
                    .filter((m): m is string => typeof m === 'string')
                    .join('; ')
                    .trim();
            } else if (typeof parsed.message === 'string') {
                msg = parsed.message.trim();
            } else if (typeof parsed.error === 'string') {
                msg = parsed.error.trim();
            }
        } catch {
            if (!/^\s*</.test(trimmed)) {
                msg = trimmed;
            }
        }
    }
    if (!msg) return `HTTP ${status}`;
    const clipped = msg.length > 200 ? `${msg.slice(0, 197)}...` : msg;
    return `HTTP ${status}: ${clipped}`;
}

export function matchOpenWaSessionId(
    sessions: unknown,
    rawSessionId: string,
): string | undefined {
    const raw = rawSessionId.trim();
    if (!raw || !Array.isArray(sessions)) return undefined;
    const rows = sessions.filter(
        (s): s is { id: string; name?: unknown } =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof (s as { id?: unknown }).id === 'string' &&
            (s as { id: string }).id.length > 0,
    );
    const byId = rows.find((s) => s.id === raw);
    if (byId) return byId.id;
    const byName = rows.find((s) => s.name === raw);
    if (byName) return byName.id;
    const byPrefix = rows.filter((s) => s.id.startsWith(raw));
    return byPrefix.length === 1 ? byPrefix[0].id : undefined;
}

export async function resolveOpenWaSessionId(
    gateway: GatewayConfig,
): Promise<GatewayConfig> {
    const raw = gateway.sessionId?.trim() ?? '';
    if (gateway.provider !== 'openwa' || !raw || isValidUuid(raw)) {
        return gateway;
    }
    const base = gateway.url.trim().replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
        const res = await safeFetch(
            `${base}/api/sessions`,
            {
                method: 'GET',
                headers: gateway.token ? { 'X-API-Key': gateway.token } : {},
                signal: controller.signal,
            },
            { allowedInternalOrigins: getTrustedWhatsAppOrigins() },
        );
        if (!res.ok) return gateway;
        const data: unknown = await res.json().catch(() => null);
        const resolved = matchOpenWaSessionId(data, raw);
        return resolved ? { ...gateway, sessionId: resolved } : gateway;
    } catch {
        return gateway;
    } finally {
        clearTimeout(timer);
    }
}

export function buildWhatsAppRequest(
    gateway: Pick<GatewayConfig, 'provider' | 'url' | 'sessionId' | 'token'>,
    phone: string,
    input: Pick<DispatchWhatsAppInput, 'message' | 'eventKind' | 'reportRSId'>,
): { url: string; headers: Record<string, string>; body: string } {
    if (gateway.provider === 'openwa') {
        const sessionId = gateway.sessionId?.trim() ?? '';
        if (!SESSION_ID_RE.test(sessionId)) {
            throw new Error('Session ID OpenWA tidak valid atau belum diisi.');
        }
        const base = gateway.url.trim().replace(/\/+$/, '');
        return {
            url: `${base}/api/sessions/${encodeURIComponent(sessionId)}/messages/send-text`,
            headers: {
                'Content-Type': 'application/json',
                ...(gateway.token ? { 'X-API-Key': gateway.token } : {}),
            },
            body: JSON.stringify({
                chatId: `${phone}@c.us`,
                text: input.message,
            }),
        };
    }

    return {
        url: gateway.url.trim(),
        headers: {
            'Content-Type': 'application/json',
            ...(gateway.token
                ? { Authorization: `Bearer ${gateway.token}` }
                : {}),
        },
        body: JSON.stringify({
            target: phone,
            phone,
            message: input.message,
            eventKind: input.eventKind,
            reportRSId: input.reportRSId ?? null,
        }),
    };
}

export type DispatchWhatsAppDocumentInput = DispatchWhatsAppInput & {
    documentBase64: string;
    filename: string;
    mimetype?: string;
    caption?: string;
};

export function buildWhatsAppDocumentRequest(
    gateway: Pick<GatewayConfig, 'provider' | 'url' | 'sessionId' | 'token'>,
    phone: string,
    input: Pick<
        DispatchWhatsAppDocumentInput,
        | 'documentBase64'
        | 'filename'
        | 'mimetype'
        | 'caption'
        | 'message'
        | 'eventKind'
        | 'reportRSId'
    >,
): { url: string; headers: Record<string, string>; body: string } {
    const mimetype = input.mimetype?.trim() || 'application/pdf';
    if (gateway.provider === 'openwa') {
        const sessionId = gateway.sessionId?.trim() ?? '';
        if (!SESSION_ID_RE.test(sessionId)) {
            throw new Error('Session ID OpenWA tidak valid atau belum diisi.');
        }
        const base = gateway.url.trim().replace(/\/+$/, '');
        return {
            url: `${base}/api/sessions/${encodeURIComponent(sessionId)}/messages/send-document`,
            headers: {
                'Content-Type': 'application/json',
                ...(gateway.token ? { 'X-API-Key': gateway.token } : {}),
            },
            body: JSON.stringify({
                chatId: `${phone}@c.us`,
                base64: input.documentBase64,
                mimetype,
                filename: input.filename,
                ...(input.caption ? { caption: input.caption } : {}),
            }),
        };
    }

    return {
        url: gateway.url.trim(),
        headers: {
            'Content-Type': 'application/json',
            ...(gateway.token
                ? { Authorization: `Bearer ${gateway.token}` }
                : {}),
        },
        body: JSON.stringify({
            target: phone,
            phone,
            message: input.caption ?? input.message,
            documentBase64: input.documentBase64,
            filename: input.filename,
            mimetype,
            eventKind: input.eventKind,
            reportRSId: input.reportRSId ?? null,
        }),
    };
}

type StoredGatewayJson = {
    provider?: string;
    baseUrl?: string;
    webhookUrl?: string;
    sessionId?: string;
    token?: string;
    enabled?: boolean;
};

async function readStoredGatewayConfig(): Promise<GatewayConfig> {
    const envUrl = process.env.WHATSAPP_API_URL?.trim();
    const envToken = process.env.WHATSAPP_API_TOKEN?.trim();
    const envSession = process.env.WHATSAPP_SESSION_ID?.trim();
    const envProviderRaw = process.env.WHATSAPP_PROVIDER?.trim().toLowerCase();
    if (envUrl) {
        const provider: WaProvider =
            envProviderRaw === 'openwa' || envProviderRaw === 'generic'
                ? envProviderRaw
                : envSession
                  ? 'openwa'
                  : 'generic';
        return {
            provider,
            url: envUrl,
            sessionId: envSession || undefined,
            token: envToken || undefined,
            enabled: true,
            envManaged: true,
        };
    }

    try {
        const [setting] = await getDb()
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'whatsapp_gateway'))
            .limit(1);
        const rawStored = decryptSettingValue(setting?.value);
        let val: StoredGatewayJson | undefined;
        if (rawStored) {
            try {
                val = JSON.parse(rawStored) as StoredGatewayJson;
            } catch {
                val = undefined;
            }
        }
        const url = (val?.baseUrl ?? val?.webhookUrl ?? '').trim();
        const sessionId = val?.sessionId?.trim() || undefined;
        const provider: WaProvider =
            val?.provider === 'openwa' || val?.provider === 'generic'
                ? val.provider
                : sessionId
                  ? 'openwa'
                  : 'generic';
        return {
            provider,
            url,
            sessionId,
            token: val?.token?.trim() || undefined,
            enabled: Boolean(val?.enabled && url),
            envManaged: false,
        };
    } catch {
        // DB config optional; fallback logging remains available.
    }

    return { provider: 'openwa', url: '', enabled: false, envManaged: false };
}

async function resolveGatewayConfig(): Promise<GatewayConfig> {
    const cfg = await readStoredGatewayConfig();
    if (!cfg.enabled || !cfg.url) {
        return { ...cfg, url: '', enabled: false };
    }
    return cfg;
}

export async function resolveConfiguredGatewayForAdmin(): Promise<GatewayConfig> {
    const cfg = await readStoredGatewayConfig();
    if (!cfg.url) return { ...cfg, url: '', enabled: false };
    return resolveOpenWaSessionId(cfg);
}

export async function getWhatsAppGatewaySummary(): Promise<WhatsAppGatewaySummary> {
    const cfg = await readStoredGatewayConfig();
    return {
        provider: cfg.provider,
        baseUrl: cfg.url,
        sessionId: cfg.sessionId ?? '',
        enabled: cfg.enabled,
        hasToken: Boolean(cfg.token),
        envManaged: Boolean(cfg.envManaged),
    };
}

/**
 * Sends a WhatsApp dispatch through OpenWA or a generic HTTP webhook adapter,
 * or falls back cleanly to a durable local audit row in `wa_dispatches`.
 */
export async function dispatchWhatsApp(
    input: DispatchWhatsAppInput,
): Promise<DispatchWhatsAppResult> {
    const phone = normalizeIndonesianPhone(input.recipientPhone);
    const db = getDb();

    if (!phone) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: input.recipientPhone || '-',
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: input.message,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FAILED',
                responseMeta: { reason: 'Nomor WhatsApp kosong/tidak valid' },
            })
            .returning({ id: waDispatches.id });
        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FAILED',
            detail: 'Nomor WhatsApp kosong/tidak valid',
            errorDetail: 'Nomor WhatsApp kosong/tidak valid',
            retryable: false,
        };
    }

    const gateway = await resolveGatewayConfig();
    if (!gateway.enabled) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: input.message,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    note: 'Gateway webhook belum dikonfigurasi; pesan dicatat pada log lokal.',
                },
            })
            .returning({ id: waDispatches.id });

        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FALLBACK_LOGGED',
            detail: 'Gateway WA belum aktif; dicatat pada log lokal.',
            retryable: false,
        };
    }

    const cooldownMs = input.bypassCooldown
        ? 0
        : getCooldownMs(input.eventKind);
    if (cooldownMs > 0) {
        const since = new Date(Date.now() - cooldownMs);
        const [recent] = await db
            .select({ id: waDispatches.id })
            .from(waDispatches)
            .where(
                and(
                    eq(waDispatches.recipientPhone, phone),
                    eq(waDispatches.eventKind, input.eventKind),
                    inArray(waDispatches.deliveryStatus, [
                        'SENT',
                        'DELIVERED',
                        'READ',
                    ]),
                    gte(waDispatches.createdAt, since),
                    input.reportRSId
                        ? eq(waDispatches.reportRSId, input.reportRSId)
                        : input.ghprReportId
                          ? eq(waDispatches.ghprReportId, input.ghprReportId)
                          : input.paghbtbReportId
                            ? eq(
                                  waDispatches.paghbtbReportId,
                                  input.paghbtbReportId,
                              )
                            : input.leptoReportId
                              ? eq(
                                    waDispatches.leptoReportId,
                                    input.leptoReportId,
                                )
                              : and(
                                    isNull(waDispatches.reportRSId),
                                    isNull(waDispatches.ghprReportId),
                                    isNull(waDispatches.paghbtbReportId),
                                    isNull(waDispatches.leptoReportId),
                                ),
                ),
            )
            .limit(1);

        if (recent) {
            const [row] = await db
                .insert(waDispatches)
                .values({
                    recipientPhone: phone,
                    recipientRole: input.recipientRole ?? null,
                    institutionId: input.institutionId ?? null,
                    reportRSId: input.reportRSId ?? null,
                    ghprReportId: input.ghprReportId ?? null,
                    paghbtbReportId: input.paghbtbReportId ?? null,
                    leptoReportId: input.leptoReportId ?? null,
                    eventKind: input.eventKind,
                    message: input.message,
                    providerMode: 'LOCAL_FALLBACK',
                    deliveryStatus: 'FALLBACK_LOGGED',
                    responseMeta: {
                        skipped: 'duplicate_cooldown',
                        cooldownMs,
                        previousDispatchId: recent.id,
                    },
                })
                .returning({ id: waDispatches.id });

            return {
                id: row.id,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                detail: 'Dilewati (cooldown duplikat)',
            };
        }
    }

    // 6-Layer Anti-Ban Guard (session circuit breaker, cooldown, contact suppress, quiet hours, daily caps)
    const [antiBanConfig, sessionState, contactTrust, usage] =
        await Promise.all([
            readAntiBanConfig(),
            readSessionState(),
            getContactTrustState(phone),
            getTodaySendUsage(),
        ]);

    const guard = evaluateAntiBanGuard({
        eventKind: input.eventKind,
        alertSeverity: input.alertSeverity,
        config: antiBanConfig,
        sessionState,
        isWarmContact: contactTrust.isWarm,
        isContactSuppressed: contactTrust.isSuppressed,
        suppressReason: contactTrust.suppressReason,
        todaySentTotal: usage.todaySentTotal,
        todaySentCold: usage.todaySentCold,
    });

    if (!guard.allowed) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: input.message,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    antiBanCode: guard.code,
                    reason: guard.reason,
                },
            })
            .returning({ id: waDispatches.id });

        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FALLBACK_LOGGED',
            detail: guard.reason,
            retryable: false,
        };
    }

    try {
        const resolvedGateway = await resolveOpenWaSessionId(gateway);
        const req = buildWhatsAppRequest(resolvedGateway, phone, input);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), DISPATCH_TIMEOUT_MS);
        let res: Response;
        try {
            res = await safeFetch(
                req.url,
                {
                    method: 'POST',
                    headers: req.headers,
                    body: req.body,
                    signal: controller.signal,
                },
                { allowedInternalOrigins: getTrustedWhatsAppOrigins() },
            );
        } finally {
            clearTimeout(timer);
        }

        const bodyText = await res.text().catch(() => '');
        const status = res.ok ? 'SENT' : 'FAILED';
        const externalMessageId = res.ok
            ? extractOpenWaMessageId(bodyText)
            : null;
        const rateLimit = parseRateLimitMeta(
            res.status,
            bodyText,
            res.headers.get('retry-after'),
        );

        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: input.message,
                providerMode: 'WEBHOOK',
                deliveryStatus: status,
                externalMessageId,
                responseMeta: {
                    provider: gateway.provider,
                    httpStatus: res.status,
                    contactWarmth: guard.contactWarmth,
                    ...(externalMessageId ? { externalMessageId } : {}),
                    ...(input.alertCode ? { alertCode: input.alertCode } : {}),
                    ...(input.alertSeverity ? { alertSeverity: input.alertSeverity } : {}),
                    ...(rateLimit.rateLimited ? rateLimit : {}),
                    body: bodyText.slice(0, 500),
                },
            })
            .returning({ id: waDispatches.id });

        const detail = res.ok
            ? undefined
            : rateLimit.rateLimited
              ? `Rate limited (${rateLimit.code ?? 'HTTP 429'})`
              : extractGatewayErrorDetail(res.status, bodyText);
        const retryable = res.ok
            ? false
            : isRetryableGatewayFailure(res.status, rateLimit.code);

        if (res.ok) {
            await recordContactOutbound(phone);
            if (
                sessionState &&
                (isSessionDisconnectedStatus(sessionState.status) ||
                    sessionState.cooldownUntil)
            ) {
                await writeSessionState({
                    status: 'ready',
                    sessionId:
                        resolvedGateway.sessionId ?? sessionState.sessionId,
                    cooldownUntil: null,
                    cooldownReason: null,
                });
            } else {
                await clearGatewayCooldown();
            }
        } else {
            if (rateLimit.rateLimited) {
                const mins = Math.max(
                    15,
                    Math.ceil((rateLimit.retryAfterSeconds ?? 900) / 60),
                );
                await triggerGatewayCooldown(
                    mins,
                    `HTTP 429 ${rateLimit.code ?? 'SEND_PACING_LIMITED'}`,
                );
            } else {
                const recentFails = await countRecentGatewayFailures(15);
                if (recentFails >= 3) {
                    await triggerGatewayCooldown(
                        15,
                        `${recentFails}× kegagalan gateway dalam 15 menit terakhir`,
                    );
                }
                if (res.status >= 400 && res.status < 500) {
                    await recordContactDeliveryFailure(phone, detail);
                }
            }
        }

        return {
            id: row.id,
            providerMode: 'WEBHOOK',
            deliveryStatus: status,
            detail,
            errorDetail: detail,
            retryable,
            retryAfterSeconds: rateLimit.retryAfterSeconds,
        };
    } catch (err) {
        const reason = err instanceof Error ? err.message : 'Network error';
        const isConfigError =
            reason.includes('Session ID OpenWA tidak valid') ||
            reason.includes('tidak diizinkan');
        const retryable = isRetryableGatewayFailure(
            null,
            isConfigError ? 'CONFIG_ERROR' : 'NETWORK_ERROR',
        );
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: input.message,
                providerMode: 'WEBHOOK',
                deliveryStatus: 'FAILED',
                responseMeta: { provider: gateway.provider, error: reason },
            })
            .returning({ id: waDispatches.id });

        const recentFails = await countRecentGatewayFailures(15);
        if (recentFails >= 3) {
            await triggerGatewayCooldown(
                15,
                `${recentFails}× gangguan koneksi gateway dalam 15 menit`,
            );
        }

        return {
            id: row.id,
            providerMode: 'WEBHOOK',
            deliveryStatus: 'FAILED',
            detail: reason,
            errorDetail: reason,
            retryable,
        };
    }
}

const DOCUMENT_DISPATCH_TIMEOUT_MS = 25_000;

/**
 * Dispatches a document/PDF attachment via OpenWA `send-document` (or generic webhook).
 * Never throws: returns structured delivery status and records into `wa_dispatches`.
 */
export async function dispatchWhatsAppDocument(
    input: DispatchWhatsAppDocumentInput,
): Promise<DispatchWhatsAppResult> {
    const db = getDb();
    const phone = normalizeIndonesianPhone(input.recipientPhone);
    if (!phone || phone.length < 9 || phone.length > 16) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: input.recipientPhone || '-',
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: `[PDF: ${input.filename}] ${input.caption ?? input.message}`,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FAILED',
                responseMeta: { reason: 'Nomor WhatsApp kosong/tidak valid' },
            })
            .returning({ id: waDispatches.id });
        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FAILED',
            detail: 'Nomor WhatsApp kosong/tidak valid',
            errorDetail: 'Nomor WhatsApp kosong/tidak valid',
            retryable: false,
        };
    }

    const gateway = await resolveGatewayConfig();
    if (!gateway.enabled) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: `[PDF: ${input.filename}] ${input.caption ?? input.message}`,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    note: 'Gateway webhook belum dikonfigurasi; dokumen dicatat pada log lokal.',
                    filename: input.filename,
                },
            })
            .returning({ id: waDispatches.id });
        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FALLBACK_LOGGED',
            detail: 'Gateway WA belum aktif; dicatat pada log lokal.',
            retryable: false,
        };
    }

    const [antiBanConfig, sessionState, contactTrust, usage] =
        await Promise.all([
            readAntiBanConfig(),
            readSessionState(),
            getContactTrustState(phone),
            getTodaySendUsage(),
        ]);

    const guard = evaluateAntiBanGuard({
        eventKind: input.eventKind,
        alertSeverity: input.alertSeverity,
        config: antiBanConfig,
        sessionState,
        isWarmContact: contactTrust.isWarm,
        isContactSuppressed: contactTrust.isSuppressed,
        suppressReason: contactTrust.suppressReason,
        todaySentTotal: usage.todaySentTotal,
        todaySentCold: usage.todaySentCold,
    });

    if (!guard.allowed) {
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: `[PDF: ${input.filename}] ${input.caption ?? input.message}`,
                providerMode: 'LOCAL_FALLBACK',
                deliveryStatus: 'FALLBACK_LOGGED',
                responseMeta: {
                    antiBanCode: guard.code,
                    reason: guard.reason,
                    filename: input.filename,
                },
            })
            .returning({ id: waDispatches.id });
        return {
            id: row.id,
            providerMode: 'LOCAL_FALLBACK',
            deliveryStatus: 'FALLBACK_LOGGED',
            detail: guard.reason,
            retryable: false,
        };
    }

    try {
        const resolvedGateway = await resolveOpenWaSessionId(gateway);
        const req = buildWhatsAppDocumentRequest(resolvedGateway, phone, input);
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            DOCUMENT_DISPATCH_TIMEOUT_MS,
        );
        let res: Response;
        try {
            res = await safeFetch(
                req.url,
                {
                    method: 'POST',
                    headers: req.headers,
                    body: req.body,
                    signal: controller.signal,
                },
                { allowedInternalOrigins: getTrustedWhatsAppOrigins() },
            );
        } finally {
            clearTimeout(timer);
        }

        const bodyText = await res.text().catch(() => '');
        const status = res.ok ? 'SENT' : 'FAILED';
        const externalMessageId = res.ok
            ? extractOpenWaMessageId(bodyText)
            : null;
        const rateLimit = parseRateLimitMeta(
            res.status,
            bodyText,
            res.headers.get('retry-after'),
        );

        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: `[PDF: ${input.filename}] ${input.caption ?? input.message}`,
                providerMode: 'WEBHOOK',
                deliveryStatus: status,
                externalMessageId,
                responseMeta: {
                    provider: gateway.provider,
                    mediaType: 'document',
                    filename: input.filename,
                    httpStatus: res.status,
                    contactWarmth: guard.contactWarmth,
                    ...(externalMessageId ? { externalMessageId } : {}),
                    ...(rateLimit.rateLimited ? rateLimit : {}),
                    body: bodyText.slice(0, 500),
                },
            })
            .returning({ id: waDispatches.id });

        const detail = res.ok
            ? undefined
            : rateLimit.rateLimited
              ? `Rate limited (${rateLimit.code ?? 'HTTP 429'})`
              : extractGatewayErrorDetail(res.status, bodyText);
        const retryable = res.ok
            ? false
            : isRetryableGatewayFailure(res.status, rateLimit.code);

        if (res.ok) {
            await recordContactOutbound(phone);
        }

        return {
            id: row.id,
            providerMode: 'WEBHOOK',
            deliveryStatus: status,
            detail,
            errorDetail: detail,
            retryable,
            retryAfterSeconds: rateLimit.retryAfterSeconds,
        };
    } catch (err) {
        const reason = err instanceof Error ? err.message : 'Network error';
        const [row] = await db
            .insert(waDispatches)
            .values({
                recipientPhone: phone,
                recipientRole: input.recipientRole ?? null,
                institutionId: input.institutionId ?? null,
                reportRSId: input.reportRSId ?? null,
                ghprReportId: input.ghprReportId ?? null,
                paghbtbReportId: input.paghbtbReportId ?? null,
                leptoReportId: input.leptoReportId ?? null,
                eventKind: input.eventKind,
                message: `[PDF: ${input.filename}] ${input.caption ?? input.message}`,
                providerMode: 'WEBHOOK',
                deliveryStatus: 'FAILED',
                responseMeta: {
                    provider: gateway.provider,
                    mediaType: 'document',
                    filename: input.filename,
                    error: reason,
                },
            })
            .returning({ id: waDispatches.id });
        return {
            id: row.id,
            providerMode: 'WEBHOOK',
            deliveryStatus: 'FAILED',
            detail: reason,
            errorDetail: reason,
            retryable: true,
        };
    }
}
