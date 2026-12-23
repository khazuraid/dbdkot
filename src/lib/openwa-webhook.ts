import crypto from 'node:crypto';
import {
    and,
    count,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    sql,
} from 'drizzle-orm';
import { getDb } from '../db';
import {
    notifications,
    systemSettings,
    users,
    waContactTrust,
    waDispatches,
    waWebhookEvents,
} from '../db/schema';
import {
    decryptSettingValue,
    encryptSettingValue,
    getTrustedWhatsAppOrigins,
    safeFetch,
} from './security-server';

export const OPENWA_RECOMMENDED_EVENTS = [
    'session.status',
    'message.ack',
    'message.failed',
    'message.received',
] as const;

export type OpenWaRecommendedEvent = (typeof OPENWA_RECOMMENDED_EVENTS)[number];

export type WaDeliveryStatus =
    'SENT' | 'DELIVERED' | 'READ' | 'FALLBACK_LOGGED' | 'FAILED';

export type WaSessionState = {
    status: string;
    sessionId?: string | null;
    engine?: string | null;
    updatedAt: string;
    lastDisconnectAlertAt?: string | null;
    cooldownUntil?: string | null;
    cooldownReason?: string | null;
};

export type WaAntiBanConfig = {
    gatewayPhone: string;
    dailyLimit: number;
    dailyColdLimit: number;
    quietHoursEnabled: boolean;
    quietStartHourWib: number;
    quietEndHourWib: number;
    autoSuppressEnabled: boolean;
    suppressAfterFailures: number;
};

export const DEFAULT_WA_ANTIBAN_CONFIG: WaAntiBanConfig = {
    gatewayPhone: '',
    dailyLimit: 100,
    dailyColdLimit: 15,
    quietHoursEnabled: true,
    quietStartHourWib: 21,
    quietEndHourWib: 6,
    autoSuppressEnabled: true,
    suppressAfterFailures: 3,
};

export type AntiBanDecision =
    | { allowed: true; contactWarmth: 'WARM' | 'COLD' }
    | {
          allowed: false;
          code:
              | 'SESSION_DISCONNECTED'
              | 'GATEWAY_COOLDOWN'
              | 'CONTACT_SUPPRESSED'
              | 'QUIET_HOURS'
              | 'DAILY_CAP_REACHED'
              | 'COLD_DAILY_CAP_REACHED';
          reason: string;
      };

export type OpenWaWebhookPayload = {
    event: string;
    timestamp?: string | number;
    sessionId?: string;
    idempotencyKey?: string;
    data?: Record<string, unknown>;
};

export type ProcessWebhookResult = {
    ok: true;
    event: string;
    deduplicated: boolean;
    statusSummary: string;
    updatedDispatchId?: string;
};

export type WaWebhookEventRow = {
    id: string;
    eventType: string;
    sessionId: string | null;
    externalMessageId: string | null;
    statusSummary: string | null;
    receivedAt: string;
};

export type SuppressedContactRow = {
    phone: string;
    consecutiveFailures: number;
    suppressReason: string | null;
    updatedAt: string;
};

export type WaWebhookDashboardData = {
    hasWebhookSecret: boolean;
    secretEnvManaged: boolean;
    sessionState: WaSessionState | null;
    activeCooldownUntil: string | null;
    antiBan: WaAntiBanConfig;
    todaySentTotal: number;
    todaySentCold: number;
    warmContactCount: number;
    suppressedContacts: SuppressedContactRow[];
    recentEvents: WaWebhookEventRow[];
};

const DISCONNECTED_SESSION_STATUSES = new Set([
    'disconnected',
    'logged_out',
    'loggedout',
    'logout',
    'qr',
    'qr_ready',
    'scan_qr_code',
    'failed',
    'stopped',
    'auth_failure',
    'close',
    'closed',
]);

const HEALTHY_SESSION_STATUSES = new Set([
    'ready',
    'connected',
    'authenticated',
    'working',
    'open',
    'online',
]);

export const URGENT_ALERT_EVENTS: ReadonlySet<string> = new Set([
    'CLUSTER_ALERT',
    'GHPR_LYSSA_KLB_ALERT',
    'PAGHBTB_SEVERE_ALERT',
    'LEPTO_KLB_ALERT',
]);

const QUIET_HOURS_BYPASS_EVENTS = new Set([
    ...URGENT_ALERT_EVENTS,
    'MANUAL_ALERT',
    'TEST',
]);

/**
 * Strips WhatsApp JID suffixes (`@c.us`, `@s.whatsapp.net`, `:12@s.whatsapp.net`)
 * and normalizes Indonesian numbers to `62...` digits.
 */
export function normalizeWaJidOrPhone(raw: string | null | undefined): string {
    if (!raw) return '';
    const withoutJid = raw.trim().split('@')[0]?.split(':')[0] ?? '';
    const digits = withoutJid.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
}

export type InboundWaSenderInfo = {
    senderPhone: string;
    fromMe: boolean;
    isGroup: boolean;
    isLidOnly: boolean;
};

/**
 * Extracts and normalizes the sender phone from OpenWA / Baileys inbound
 * message payloads, prioritizing PN fields over WhatsApp `@lid` JIDs.
 */
export function extractInboundWaSender(
    data: Record<string, unknown>,
): InboundWaSenderInfo {
    const key =
        data.key && typeof data.key === 'object'
            ? (data.key as Record<string, unknown>)
            : null;
    const contact =
        data.contact && typeof data.contact === 'object'
            ? (data.contact as Record<string, unknown>)
            : null;
    const fromMe = Boolean(data.fromMe ?? key?.fromMe);

    const rawContextIds = [
        data.from,
        data.chatId,
        key?.remoteJid,
        data.participant,
        key?.participant,
    ]
        .filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0,
        )
        .map((v) => v.trim().toLowerCase());

    const isGroup = rawContextIds.some(
        (id) => id.endsWith('@g.us') || id.endsWith('@broadcast'),
    );

    const candidateFields = [
        data.senderPn,
        data.participantPn,
        data.fromPn,
        data.phone,
        data.sender,
        data.author,
        key?.remoteJidAlt,
        key?.participantAlt,
        contact?.number,
        contact?.id,
        data.from,
        data.chatId,
        key?.remoteJid,
    ];

    let lidPresent = false;
    for (const rawCandidate of candidateFields) {
        if (typeof rawCandidate !== 'string') continue;
        const trimmed = rawCandidate.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();
        if (lower.endsWith('@g.us') || lower.endsWith('@broadcast')) {
            continue;
        }
        if (lower.endsWith('@lid')) {
            lidPresent = true;
            continue;
        }
        const normalized = normalizeWaJidOrPhone(trimmed);
        if (normalized && normalized.length >= 8 && normalized.length <= 15) {
            return {
                senderPhone: normalized,
                fromMe,
                isGroup,
                isLidOnly: false,
            };
        }
    }

    return {
        senderPhone: '',
        fromMe,
        isGroup,
        isLidOnly: lidPresent,
    };
}

/**
 * Timing-safe HMAC-SHA256 verification for OpenWA `X-OpenWA-Signature` header.
 * Accepts `sha256=<hex>` or raw `<hex>`. Always fail-closed when secret or header is empty.
 */
export function verifyOpenWaSignature(
    rawBody: string | Buffer,
    signatureHeader: string | null | undefined,
    secret: string | null | undefined,
): boolean {
    const cleanSecret = secret?.trim() ?? '';
    const cleanHeader = signatureHeader?.trim() ?? '';
    if (!cleanSecret || !cleanHeader) return false;

    const providedHex = cleanHeader
        .replace(/^sha256=/i, '')
        .trim()
        .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

    const expectedHex = crypto
        .createHmac('sha256', cleanSecret)
        .update(rawBody)
        .digest('hex');

    const a = Buffer.from(providedHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

/**
 * Extracts OpenWA message identifier from send-text responses or webhook `data`.
 */
export function extractOpenWaMessageId(body: unknown): string | null {
    let parsed: unknown = body;
    if (typeof body === 'string') {
        const trimmed = body.trim();
        if (
            !trimmed ||
            (!trimmed.startsWith('{') && !trimmed.startsWith('['))
        ) {
            return null;
        }
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            return null;
        }
    }
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;

    const directCandidates = [obj.messageId, obj.id, obj.msgId];
    for (const c of directCandidates) {
        if (typeof c === 'string' && c.trim()) return c.trim();
    }

    if (obj.key && typeof obj.key === 'object') {
        const keyId = (obj.key as Record<string, unknown>).id;
        if (typeof keyId === 'string' && keyId.trim()) return keyId.trim();
    }

    if (obj.data && typeof obj.data === 'object') {
        const nested = extractOpenWaMessageId(obj.data);
        if (nested) return nested;
    }

    if (obj.message && typeof obj.message === 'object') {
        const nested = extractOpenWaMessageId(obj.message);
        if (nested) return nested;
    }

    return null;
}

/**
 * Maps OpenWA / Baileys ack states (string or numeric) into WALI-EPI delivery statuses.
 */
export function mapOpenWaAckToDeliveryStatus(
    ack: unknown,
): Exclude<WaDeliveryStatus, 'FALLBACK_LOGGED'> | null {
    if (typeof ack === 'number' && Number.isFinite(ack)) {
        if (ack < 0) return 'FAILED';
        if (ack === 1) return 'SENT';
        if (ack === 2) return 'DELIVERED';
        if (ack >= 3) return 'READ';
        return null;
    }
    if (typeof ack === 'string') {
        const norm = ack.trim().toLowerCase();
        if (norm === 'failed' || norm === 'error' || norm === 'undelivered') {
            return 'FAILED';
        }
        if (norm === 'read' || norm === 'played' || norm === 'seen') {
            return 'READ';
        }
        if (
            norm === 'delivered' ||
            norm === 'delivery_ack' ||
            norm === 'device'
        ) {
            return 'DELIVERED';
        }
        if (norm === 'sent' || norm === 'server' || norm === 'server_ack') {
            return 'SENT';
        }
    }
    return null;
}

const DELIVERY_RANK: Record<WaDeliveryStatus, number> = {
    FALLBACK_LOGGED: 0,
    FAILED: 0,
    SENT: 1,
    DELIVERED: 2,
    READ: 3,
};

/**
 * Ensures webhook ack updates progress monotonically (`SENT -> DELIVERED -> READ`)
 * and never downgrade `DELIVERED`/`READ` back to `SENT` or `FAILED`.
 */
export function shouldAdvanceDeliveryStatus(
    current: string | null | undefined,
    next: Exclude<WaDeliveryStatus, 'FALLBACK_LOGGED'>,
): boolean {
    const cur = (current ?? 'FALLBACK_LOGGED') as WaDeliveryStatus;
    if (next === 'FAILED') {
        return cur !== 'DELIVERED' && cur !== 'READ' && cur !== 'FAILED';
    }
    const curRank = DELIVERY_RANK[cur] ?? 0;
    const nextRank = DELIVERY_RANK[next] ?? 0;
    return nextRank > curRank;
}

export function isSessionDisconnectedStatus(
    status: string | null | undefined,
): boolean {
    if (!status) return false;
    return DISCONNECTED_SESSION_STATUSES.has(status.trim().toLowerCase());
}

export function isSessionHealthyStatus(
    status: string | null | undefined,
): boolean {
    if (!status) return false;
    return HEALTHY_SESSION_STATUSES.has(status.trim().toLowerCase());
}

/**
 * Computes current hour (0-23) in Asia/Jakarta (WIB, UTC+7) and tests if it falls
 * within `[startHour, endHour)` (supports overnight wrap like 21..6).
 */
export function isWithinQuietHoursWib(
    now: Date,
    startHourWib: number,
    endHourWib: number,
): boolean {
    const start = ((Math.floor(startHourWib) % 24) + 24) % 24;
    const end = ((Math.floor(endHourWib) % 24) + 24) % 24;
    if (start === end) return false;
    const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
    const wibHour = new Date(wibMs).getUTCHours();
    if (start > end) {
        return wibHour >= start || wibHour < end;
    }
    return wibHour >= start && wibHour < end;
}

/**
 * Pure 6-layer anti-ban policy evaluator.
 * - `TEST` bypasses quiet hours, daily caps, and stale session cache so Admin can test/recover.
 * - `CLUSTER_ALERT` & `MANUAL_ALERT` bypass quiet hours and cold-contact cap.
 * - `session.status` circuit breaker & auto-cooldown protect against hammering a dead/limited gateway.
 */
export function evaluateAntiBanGuard(params: {
    eventKind: string;
    alertSeverity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    now?: Date;
    config: WaAntiBanConfig;
    sessionState: WaSessionState | null;
    isWarmContact: boolean;
    isContactSuppressed: boolean;
    suppressReason?: string | null;
    todaySentTotal: number;
    todaySentCold: number;
}): AntiBanDecision {
    const now = params.now ?? new Date();
    const warmth: 'WARM' | 'COLD' = params.isWarmContact ? 'WARM' : 'COLD';
    const isCriticalAiAlert =
        params.eventKind === 'AI_EWS_ALERT' &&
        params.alertSeverity === 'CRITICAL';
    const bypassQuietHours =
        isCriticalAiAlert || QUIET_HOURS_BYPASS_EVENTS.has(params.eventKind);
    const bypassDailyCap =
        isCriticalAiAlert || URGENT_ALERT_EVENTS.has(params.eventKind);

    if (params.eventKind === 'TEST') {
        return { allowed: true, contactWarmth: warmth };
    }

    // Layer 1: Session Circuit Breaker
    if (
        params.sessionState &&
        isSessionDisconnectedStatus(params.sessionState.status)
    ) {
        return {
            allowed: false,
            code: 'SESSION_DISCONNECTED',
            reason: `Pengiriman WA dijeda otomatis karena sesi OpenWA berstatus "${params.sessionState.status}".`,
        };
    }

    // Layer 2: Auto-Cooldown (triggered by HTTP 429 or repeated failures)
    if (params.sessionState?.cooldownUntil) {
        const until = new Date(params.sessionState.cooldownUntil);
        if (!Number.isNaN(until.getTime()) && until.getTime() > now.getTime()) {
            const mins = Math.max(
                1,
                Math.ceil((until.getTime() - now.getTime()) / 60_000),
            );
            return {
                allowed: false,
                code: 'GATEWAY_COOLDOWN',
                reason: `Anti-blokir: pengiriman dijeda sementara (${mins} menit lagi) ${params.sessionState.cooldownReason ? `— ${params.sessionState.cooldownReason}` : ''}`.trim(),
            };
        }
    }

    // Layer 3: Auto-Suppressed Dead / Blocking Contact
    if (params.config.autoSuppressEnabled && params.isContactSuppressed) {
        return {
            allowed: false,
            code: 'CONTACT_SUPPRESSED',
            reason:
                params.suppressReason?.trim() ||
                'Nomor tujuan ditangguhkan otomatis setelah gagal terkirim berulang (cek di Pengaturan WA).',
        };
    }

    // Layer 4: Quiet Hours WIB (non-urgent events only; AI_EWS_ALERT CRITICAL only bypasses)
    if (
        params.config.quietHoursEnabled &&
        !bypassQuietHours &&
        isWithinQuietHoursWib(
            now,
            params.config.quietStartHourWib,
            params.config.quietEndHourWib,
        )
    ) {
        const s = String(params.config.quietStartHourWib).padStart(2, '0');
        const e = String(params.config.quietEndHourWib).padStart(2, '0');
        return {
            allowed: false,
            code: 'QUIET_HOURS',
            reason: `Ditahan selama jam tenang anti-blokir (${s}:00–${e}:00 WIB); notifikasi In-App tetap terkirim.`,
        };
    }

    // Layer 5: Daily Total Cap (allow urgent KLB / cluster / severe / CRITICAL AI alerts even at cap)
    if (
        !bypassDailyCap &&
        params.config.dailyLimit > 0 &&
        params.todaySentTotal >= params.config.dailyLimit
    ) {
        return {
            allowed: false,
            code: 'DAILY_CAP_REACHED',
            reason: `Batas aman harian WhatsApp tercapai (${params.todaySentTotal}/${params.config.dailyLimit} pesan hari ini).`,
        };
    }

    // Layer 6: Cold Contact Daily Cap (prioritize 2-way warm contacts)
    if (
        !params.isWarmContact &&
        !bypassQuietHours &&
        params.config.dailyColdLimit > 0 &&
        params.todaySentCold >= params.config.dailyColdLimit
    ) {
        return {
            allowed: false,
            code: 'COLD_DAILY_CAP_REACHED',
            reason: `Batas aman kontak dingin harian tercapai (${params.todaySentCold}/${params.config.dailyColdLimit}). Minta petugas menyapa nomor gateway agar menjadi kontak hangat 2-arah.`,
        };
    }

    return { allowed: true, contactWarmth: warmth };
}

/**
 * Adds a subtle WIB time greeting and short per-recipient ref code when fanning out
 * to multiple officers so bulk messages are never 100% byte-identical.
 */
export function buildRecipientMessageVariant(
    baseMessage: string,
    recipientIndex: number,
    totalRecipients: number,
    now: Date = new Date(),
): string {
    if (totalRecipients <= 1) return baseMessage;
    const wibDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const h = wibDate.getUTCHours();
    const m = String(wibDate.getUTCMinutes()).padStart(2, '0');
    const hh = String(h).padStart(2, '0');
    const salam =
        h >= 4 && h < 11
            ? 'Selamat pagi'
            : h >= 11 && h < 15
              ? 'Selamat siang'
              : h >= 15 && h < 18
                ? 'Selamat sore'
                : 'Selamat malam';
    const refTag = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `${baseMessage}\n_${salam} · ${hh}:${m} WIB · Ref #${recipientIndex + 1}-${refTag}_`;
}

// ---------------------------------------------------------------------------
// Persistent Settings & DB Helpers
// ---------------------------------------------------------------------------

export async function readWebhookSecret(): Promise<{
    secret: string;
    envManaged: boolean;
}> {
    const envSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
    if (envSecret) {
        return { secret: envSecret, envManaged: true };
    }
    try {
        const [row] = await getDb()
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'WHATSAPP_WEBHOOK_SECRET'))
            .limit(1);
        const plain = decryptSettingValue(row?.value)?.trim() ?? '';
        return { secret: plain, envManaged: false };
    } catch {
        return { secret: '', envManaged: false };
    }
}

export async function saveWebhookSecret(secret: string): Promise<void> {
    const now = new Date();
    const encrypted = encryptSettingValue(secret.trim());
    await getDb()
        .insert(systemSettings)
        .values({
            key: 'WHATSAPP_WEBHOOK_SECRET',
            value: encrypted,
            type: 'string',
            category: 'WHATSAPP',
            description: 'Secret HMAC-SHA256 untuk verifikasi webhook OpenWA',
            isPublic: false,
            createdAt: now,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
                value: encrypted,
                category: 'WHATSAPP',
                isPublic: false,
                updatedAt: now,
            },
        });
}

export async function readAntiBanConfig(): Promise<WaAntiBanConfig> {
    try {
        const [row] = await getDb()
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'whatsapp_antiban_config'))
            .limit(1);
        if (!row?.value) return { ...DEFAULT_WA_ANTIBAN_CONFIG };
        const parsed = JSON.parse(row.value) as Partial<WaAntiBanConfig>;
        return {
            gatewayPhone: normalizeWaJidOrPhone(parsed.gatewayPhone ?? ''),
            dailyLimit:
                typeof parsed.dailyLimit === 'number' &&
                Number.isFinite(parsed.dailyLimit) &&
                parsed.dailyLimit >= 5 &&
                parsed.dailyLimit <= 2000
                    ? Math.floor(parsed.dailyLimit)
                    : DEFAULT_WA_ANTIBAN_CONFIG.dailyLimit,
            dailyColdLimit:
                typeof parsed.dailyColdLimit === 'number' &&
                Number.isFinite(parsed.dailyColdLimit) &&
                parsed.dailyColdLimit >= 1 &&
                parsed.dailyColdLimit <= 500
                    ? Math.floor(parsed.dailyColdLimit)
                    : DEFAULT_WA_ANTIBAN_CONFIG.dailyColdLimit,
            quietHoursEnabled:
                typeof parsed.quietHoursEnabled === 'boolean'
                    ? parsed.quietHoursEnabled
                    : DEFAULT_WA_ANTIBAN_CONFIG.quietHoursEnabled,
            quietStartHourWib:
                typeof parsed.quietStartHourWib === 'number' &&
                parsed.quietStartHourWib >= 0 &&
                parsed.quietStartHourWib <= 23
                    ? Math.floor(parsed.quietStartHourWib)
                    : DEFAULT_WA_ANTIBAN_CONFIG.quietStartHourWib,
            quietEndHourWib:
                typeof parsed.quietEndHourWib === 'number' &&
                parsed.quietEndHourWib >= 0 &&
                parsed.quietEndHourWib <= 23
                    ? Math.floor(parsed.quietEndHourWib)
                    : DEFAULT_WA_ANTIBAN_CONFIG.quietEndHourWib,
            autoSuppressEnabled:
                typeof parsed.autoSuppressEnabled === 'boolean'
                    ? parsed.autoSuppressEnabled
                    : DEFAULT_WA_ANTIBAN_CONFIG.autoSuppressEnabled,
            suppressAfterFailures:
                typeof parsed.suppressAfterFailures === 'number' &&
                parsed.suppressAfterFailures >= 2 &&
                parsed.suppressAfterFailures <= 10
                    ? Math.floor(parsed.suppressAfterFailures)
                    : DEFAULT_WA_ANTIBAN_CONFIG.suppressAfterFailures,
        };
    } catch {
        return { ...DEFAULT_WA_ANTIBAN_CONFIG };
    }
}

export async function saveAntiBanConfig(
    config: WaAntiBanConfig,
): Promise<void> {
    const now = new Date();
    const payload = JSON.stringify({
        ...config,
        gatewayPhone: normalizeWaJidOrPhone(config.gatewayPhone),
    });
    await getDb()
        .insert(systemSettings)
        .values({
            key: 'whatsapp_antiban_config',
            value: payload,
            type: 'json',
            category: 'WHATSAPP',
            description:
                'Konfigurasi proteksi anti-blokir WhatsApp (kuota harian, jam tenang WIB, auto-suppress)',
            isPublic: false,
            createdAt: now,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
                value: payload,
                type: 'json',
                category: 'WHATSAPP',
                isPublic: false,
                updatedAt: now,
            },
        });
}

export async function readSessionState(): Promise<WaSessionState | null> {
    try {
        const [row] = await getDb()
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'whatsapp_session_state'))
            .limit(1);
        if (!row?.value) return null;
        return JSON.parse(row.value) as WaSessionState;
    } catch {
        return null;
    }
}

export async function writeSessionState(
    patch: Partial<WaSessionState> & { status: string },
): Promise<WaSessionState> {
    const prev = await readSessionState();
    const now = new Date();
    const next: WaSessionState = {
        ...prev,
        ...patch,
        updatedAt: now.toISOString(),
    };
    const serialized = JSON.stringify(next);
    await getDb()
        .insert(systemSettings)
        .values({
            key: 'whatsapp_session_state',
            value: serialized,
            type: 'json',
            category: 'WHATSAPP',
            description: 'Status sesi OpenWA real-time dari webhook',
            isPublic: false,
            createdAt: now,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
                value: serialized,
                type: 'json',
                category: 'WHATSAPP',
                updatedAt: now,
            },
        });
    return next;
}

export async function triggerGatewayCooldown(
    durationMinutes: number,
    reason: string,
): Promise<void> {
    try {
        const prev = await readSessionState();
        const until = new Date(
            Date.now() + Math.max(1, durationMinutes) * 60_000,
        ).toISOString();
        await writeSessionState({
            status: prev?.status ?? 'ready',
            sessionId: prev?.sessionId ?? null,
            engine: prev?.engine ?? null,
            lastDisconnectAlertAt: prev?.lastDisconnectAlertAt ?? null,
            cooldownUntil: until,
            cooldownReason: reason,
        });
    } catch {
        // Non-fatal
    }
}

export async function clearGatewayCooldown(): Promise<void> {
    try {
        const prev = await readSessionState();
        if (!prev?.cooldownUntil) return;
        await writeSessionState({
            status: prev.status,
            sessionId: prev.sessionId ?? null,
            engine: prev.engine ?? null,
            lastDisconnectAlertAt: prev.lastDisconnectAlertAt ?? null,
            cooldownUntil: null,
            cooldownReason: null,
        });
    } catch {
        // Non-fatal
    }
}

function startOfTodayWibUtc(now: Date = new Date()): Date {
    const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
    const d = new Date(wibMs);
    const midnightWibUtcMs =
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) -
        7 * 60 * 60 * 1000;
    return new Date(midnightWibUtcMs);
}

export async function getTodaySendUsage(): Promise<{
    todaySentTotal: number;
    todaySentCold: number;
}> {
    try {
        const db = getDb();
        const since = startOfTodayWibUtc();
        const [tot] = await db
            .select({
                total: count(),
                cold: sql<number>`count(*) filter (where (${waDispatches.responseMeta}->>'contactWarmth') = 'COLD')`.mapWith(
                    Number,
                ),
            })
            .from(waDispatches)
            .where(
                and(
                    eq(waDispatches.providerMode, 'WEBHOOK'),
                    inArray(waDispatches.deliveryStatus, [
                        'SENT',
                        'DELIVERED',
                        'READ',
                    ]),
                    gte(waDispatches.createdAt, since),
                ),
            );
        return {
            todaySentTotal: Number(tot?.total ?? 0),
            todaySentCold: Number(tot?.cold ?? 0),
        };
    } catch {
        return { todaySentTotal: 0, todaySentCold: 0 };
    }
}

export async function countRecentGatewayFailures(
    windowMinutes = 15,
): Promise<number> {
    try {
        const since = new Date(Date.now() - windowMinutes * 60_000);
        const [row] = await getDb()
            .select({ n: count() })
            .from(waDispatches)
            .where(
                and(
                    eq(waDispatches.providerMode, 'WEBHOOK'),
                    eq(waDispatches.deliveryStatus, 'FAILED'),
                    gte(waDispatches.createdAt, since),
                ),
            );
        return Number(row?.n ?? 0);
    } catch {
        return 0;
    }
}

export async function getContactTrustState(phone: string): Promise<{
    isWarm: boolean;
    lastInboundAt: Date | null;
    isSuppressed: boolean;
    suppressReason: string | null;
    consecutiveFailures: number;
}> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) {
        return {
            isWarm: false,
            lastInboundAt: null,
            isSuppressed: false,
            suppressReason: null,
            consecutiveFailures: 0,
        };
    }
    try {
        const [row] = await getDb()
            .select({
                lastInboundAt: waContactTrust.lastInboundAt,
                isSuppressed: waContactTrust.isSuppressed,
                suppressReason: waContactTrust.suppressReason,
                consecutiveFailures: waContactTrust.consecutiveFailures,
            })
            .from(waContactTrust)
            .where(eq(waContactTrust.phone, clean))
            .limit(1);
        return {
            isWarm: Boolean(row?.lastInboundAt),
            lastInboundAt: row?.lastInboundAt ?? null,
            isSuppressed: Boolean(row?.isSuppressed),
            suppressReason: row?.suppressReason ?? null,
            consecutiveFailures: row?.consecutiveFailures ?? 0,
        };
    } catch {
        return {
            isWarm: false,
            lastInboundAt: null,
            isSuppressed: false,
            suppressReason: null,
            consecutiveFailures: 0,
        };
    }
}

export async function recordContactOutbound(phone: string): Promise<void> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) return;
    const now = new Date();
    try {
        await getDb()
            .insert(waContactTrust)
            .values({
                phone: clean,
                lastOutboundAt: now,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: waContactTrust.phone,
                set: { lastOutboundAt: now, updatedAt: now },
            });
    } catch {
        // Non-fatal
    }
}

export async function recordContactInbound(phone: string): Promise<void> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) return;
    const now = new Date();
    try {
        await getDb()
            .insert(waContactTrust)
            .values({
                phone: clean,
                lastInboundAt: now,
                consecutiveFailures: 0,
                isSuppressed: false,
                suppressReason: null,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: waContactTrust.phone,
                set: {
                    lastInboundAt: now,
                    consecutiveFailures: 0,
                    isSuppressed: false,
                    suppressReason: null,
                    updatedAt: now,
                },
            });
    } catch {
        // Non-fatal
    }
}

export async function recordContactDeliverySuccess(
    phone: string,
    status: 'DELIVERED' | 'READ',
): Promise<void> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) return;
    const now = new Date();
    try {
        await getDb()
            .insert(waContactTrust)
            .values({
                phone: clean,
                lastDeliveredAt: now,
                lastReadAt: status === 'READ' ? now : null,
                consecutiveFailures: 0,
                isSuppressed: false,
                suppressReason: null,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: waContactTrust.phone,
                set: {
                    lastDeliveredAt: now,
                    ...(status === 'READ' ? { lastReadAt: now } : {}),
                    consecutiveFailures: 0,
                    isSuppressed: false,
                    suppressReason: null,
                    updatedAt: now,
                },
            });
    } catch {
        // Non-fatal
    }
}

export async function recordContactDeliveryFailure(
    phone: string,
    reason?: string,
): Promise<void> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) return;
    const now = new Date();
    try {
        const config = await readAntiBanConfig();
        const prev = await getContactTrustState(clean);
        const nextCount = prev.consecutiveFailures + 1;
        const shouldSuppress =
            config.autoSuppressEnabled &&
            nextCount >= config.suppressAfterFailures;
        const suppressReason = shouldSuppress
            ? `Auto-suppress: ${nextCount}× gagal kirim berturut-turut${reason ? ` (${reason})` : ''}`
            : prev.suppressReason;

        await getDb()
            .insert(waContactTrust)
            .values({
                phone: clean,
                consecutiveFailures: nextCount,
                isSuppressed: shouldSuppress,
                suppressReason,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: waContactTrust.phone,
                set: {
                    consecutiveFailures: nextCount,
                    isSuppressed: shouldSuppress || prev.isSuppressed,
                    suppressReason,
                    updatedAt: now,
                },
            });
    } catch {
        // Non-fatal
    }
}

export async function resetSuppressedContact(phone: string): Promise<void> {
    const clean = normalizeWaJidOrPhone(phone);
    if (!clean) return;
    await getDb()
        .update(waContactTrust)
        .set({
            consecutiveFailures: 0,
            isSuppressed: false,
            suppressReason: null,
            updatedAt: new Date(),
        })
        .where(eq(waContactTrust.phone, clean));
}

async function notifyAdminsSessionDisconnected(
    status: string,
    sessionId?: string | null,
): Promise<void> {
    const db = getDb();
    const admins = await db
        .select({ id: users.id })
        .from(users)
        .where(
            and(
                eq(users.role, 'ADMIN'),
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
            ),
        );
    if (admins.length === 0) return;

    const sessionNote = sessionId ? ` (session ${sessionId.slice(0, 12)})` : '';
    await db
        .insert(notifications)
        .values(
            admins.map((a) => ({
                userId: a.id,
                title: 'Sesi WhatsApp OpenWA terputus',
                message: `Status OpenWA berubah menjadi "${status}"${sessionNote}. Pengiriman WA dijeda otomatis demi anti-blokir — silakan scan QR ulang di OpenWA.`,
                type: 'WA_SESSION_ALERT',
                entityType: 'SYSTEM',
                entityId: null,
            })),
        )
        .onConflictDoNothing();
}

// ---------------------------------------------------------------------------
// Inbound Webhook Event Processor
// ---------------------------------------------------------------------------

export async function processOpenWaWebhookEvent(
    payload: OpenWaWebhookPayload,
): Promise<ProcessWebhookResult> {
    const db = getDb();
    const event = String(payload.event ?? '')
        .trim()
        .toLowerCase();
    const data = (payload.data ?? {}) as Record<string, unknown>;
    const sessionId =
        typeof payload.sessionId === 'string'
            ? payload.sessionId.trim()
            : typeof data.sessionId === 'string'
              ? data.sessionId.trim()
              : null;
    const externalMessageId = extractOpenWaMessageId(data);

    const rawIdemp =
        typeof payload.idempotencyKey === 'string' &&
        payload.idempotencyKey.trim()
            ? payload.idempotencyKey.trim()
            : crypto
                  .createHash('sha256')
                  .update(
                      JSON.stringify({
                          event,
                          sessionId,
                          ts: payload.timestamp ?? '',
                          msgId: externalMessageId ?? '',
                          ack: data.ack ?? data.status ?? '',
                      }),
                  )
                  .digest('hex');

    // Deduplicate incoming retries cleanly via unique idempotencyKey
    const inserted = await db
        .insert(waWebhookEvents)
        .values({
            idempotencyKey: rawIdemp.slice(0, 180),
            sessionId,
            eventType: event || 'unknown',
            externalMessageId,
            statusSummary: 'Memproses',
            payloadMeta: {
                timestamp: payload.timestamp ?? null,
                status:
                    typeof data.status === 'string'
                        ? data.status
                        : typeof data.ack === 'string' ||
                            typeof data.ack === 'number'
                          ? data.ack
                          : null,
            },
        })
        .onConflictDoNothing({ target: waWebhookEvents.idempotencyKey })
        .returning({ id: waWebhookEvents.id });

    if (inserted.length === 0) {
        return {
            ok: true,
            event,
            deduplicated: true,
            statusSummary: 'Duplikat dilewati (idempotencyKey)',
        };
    }

    const eventRowId = inserted[0].id;
    let statusSummary = `Event ${event} dicatat`;
    let updatedDispatchId: string | undefined;

    if (event === 'session.status' || event === 'session.qr') {
        const rawStatus =
            event === 'session.qr'
                ? 'qr_ready'
                : String(data.status ?? data.state ?? 'unknown')
                      .trim()
                      .toLowerCase();
        const engine =
            typeof data.engine === 'string' ? data.engine.trim() : null;
        const prev = await readSessionState();

        const isDisconnected = isSessionDisconnectedStatus(rawStatus);
        const isHealthy = isSessionHealthyStatus(rawStatus);
        let nextLastAlert = prev?.lastDisconnectAlertAt ?? null;

        if (isDisconnected) {
            const lastAlertMs = nextLastAlert
                ? new Date(nextLastAlert).getTime()
                : 0;
            const cooldownPassed =
                !lastAlertMs || Date.now() - lastAlertMs > 30 * 60_000;
            if (cooldownPassed) {
                await notifyAdminsSessionDisconnected(rawStatus, sessionId);
                nextLastAlert = new Date().toISOString();
            }
            statusSummary = `Sesi terputus (${rawStatus}) — pengiriman WA dijeda otomatis`;
        } else if (isHealthy) {
            statusSummary = `Sesi aktif (${rawStatus}) — siap mengirim`;
        } else {
            statusSummary = `Status sesi: ${rawStatus}`;
        }

        await writeSessionState({
            status: rawStatus,
            sessionId,
            engine: engine ?? prev?.engine ?? null,
            lastDisconnectAlertAt: nextLastAlert,
            cooldownUntil: isHealthy ? null : (prev?.cooldownUntil ?? null),
            cooldownReason: isHealthy ? null : (prev?.cooldownReason ?? null),
        });
    } else if (
        event === 'message.ack' ||
        event === 'message.receipt' ||
        event === 'message.failed' ||
        event === 'message.sent'
    ) {
        const nextStatus =
            event === 'message.failed'
                ? 'FAILED'
                : event === 'message.sent'
                  ? 'SENT'
                  : mapOpenWaAckToDeliveryStatus(
                        data.ack ?? data.status ?? data.receiptType,
                    );
        const failureReason =
            typeof data.error === 'string'
                ? data.error
                : typeof data.reason === 'string'
                  ? data.reason
                  : undefined;

        if (externalMessageId && nextStatus) {
            const [dispatch] = await db
                .select({
                    id: waDispatches.id,
                    recipientPhone: waDispatches.recipientPhone,
                    deliveryStatus: waDispatches.deliveryStatus,
                    responseMeta: waDispatches.responseMeta,
                })
                .from(waDispatches)
                .where(eq(waDispatches.externalMessageId, externalMessageId))
                .orderBy(desc(waDispatches.createdAt))
                .limit(1);

            if (dispatch) {
                if (
                    shouldAdvanceDeliveryStatus(
                        dispatch.deliveryStatus,
                        nextStatus,
                    )
                ) {
                    const prevMeta =
                        dispatch.responseMeta &&
                        typeof dispatch.responseMeta === 'object'
                            ? (dispatch.responseMeta as Record<string, unknown>)
                            : {};
                    await db
                        .update(waDispatches)
                        .set({
                            deliveryStatus: nextStatus,
                            responseMeta: {
                                ...prevMeta,
                                ackStatus: nextStatus,
                                ackUpdatedAt: new Date().toISOString(),
                                ...(failureReason
                                    ? { error: failureReason }
                                    : {}),
                            },
                        })
                        .where(eq(waDispatches.id, dispatch.id));
                    updatedDispatchId = dispatch.id;
                }

                if (nextStatus === 'DELIVERED' || nextStatus === 'READ') {
                    await recordContactDeliverySuccess(
                        dispatch.recipientPhone,
                        nextStatus,
                    );
                } else if (nextStatus === 'FAILED') {
                    await recordContactDeliveryFailure(
                        dispatch.recipientPhone,
                        failureReason,
                    );
                }
                statusSummary = `Status pesan diperbarui → ${nextStatus}`;
            } else {
                // Even if message wasn't sent via WALI-EPI, track failures on known phone
                const targetPhone = normalizeWaJidOrPhone(
                    String(data.chatId ?? data.to ?? ''),
                );
                if (nextStatus === 'FAILED' && targetPhone) {
                    await recordContactDeliveryFailure(
                        targetPhone,
                        failureReason,
                    );
                }
                statusSummary = `Ack ${nextStatus} diterima (ID tidak ditemukan di log lokal)`;
            }
        } else {
            statusSummary = `Event ${event} tanpa messageId/status valid`;
        }
    } else if (
        event === 'message.received' ||
        event === 'message' ||
        event === 'message.any' ||
        event === 'message.in' ||
        event === 'messages.upsert'
    ) {
        const eventData =
            Array.isArray(data.messages) &&
            data.messages[0] &&
            typeof data.messages[0] === 'object'
                ? (data.messages[0] as Record<string, unknown>)
                : data;
        const senderInfo = extractInboundWaSender(eventData);
        if (!senderInfo.fromMe && !senderInfo.isGroup) {
            const { extractInboundWaMessage, handleInboundWaReplyCommand } =
                await import('./domain/wa-reply-handler');
            const inbound = extractInboundWaMessage(eventData);

            let senderPhone = senderInfo.senderPhone;
            if (
                !senderPhone &&
                senderInfo.isLidOnly &&
                inbound.quotedMessageId
            ) {
                const [quoted] = await db
                    .select({ recipientPhone: waDispatches.recipientPhone })
                    .from(waDispatches)
                    .where(
                        eq(
                            waDispatches.externalMessageId,
                            inbound.quotedMessageId,
                        ),
                    )
                    .orderBy(desc(waDispatches.createdAt))
                    .limit(1);
                if (quoted?.recipientPhone) {
                    senderPhone = normalizeWaJidOrPhone(quoted.recipientPhone);
                }
            }

            if (senderPhone) {
                const prevSession = await readSessionState();
                if (isSessionDisconnectedStatus(prevSession?.status)) {
                    await writeSessionState({
                        status: 'connected',
                        sessionId: sessionId ?? prevSession?.sessionId ?? null,
                        engine: prevSession?.engine ?? null,
                        lastDisconnectAlertAt:
                            prevSession?.lastDisconnectAlertAt ?? null,
                        cooldownUntil: null,
                        cooldownReason: null,
                    });
                }

                await recordContactInbound(senderPhone);
                const maskedPhone = `${senderPhone.slice(0, 4)}••••${senderPhone.slice(-3)}`;
                try {
                    const replyRes = inbound.text
                        ? await handleInboundWaReplyCommand({
                              senderPhone,
                              text: inbound.text,
                              quotedMessageId: inbound.quotedMessageId,
                          })
                        : { handled: false };

                    statusSummary = replyRes.summary
                        ? replyRes.summary
                        : `Kontak 2-arah terverifikasi (${maskedPhone}) — tanpa auto-reply`;
                } catch (err) {
                    console.error(
                        '[openwa-webhook] wa-reply handler error:',
                        err,
                    );
                    statusSummary = `Kontak 2-arah terverifikasi (${maskedPhone})`;
                }
            } else {
                statusSummary = senderInfo.isLidOnly
                    ? 'Pesan masuk (@lid tanpa nomor HP — balas dengan kutip pesan tugas)'
                    : 'Pesan masuk (nomor tidak terbaca)';
            }
        } else {
            statusSummary = senderInfo.fromMe
                ? 'Pesan keluar sendiri dilewati'
                : 'Pesan grup dilewati';
        }
    }

    await db
        .update(waWebhookEvents)
        .set({ statusSummary })
        .where(eq(waWebhookEvents.id, eventRowId));

    return {
        ok: true,
        event,
        deduplicated: false,
        statusSummary,
        updatedDispatchId,
    };
}

// ---------------------------------------------------------------------------
// Dashboard Read Helpers & OpenWA Registration API Client
// ---------------------------------------------------------------------------

export async function getWhatsAppWebhookDashboardData(): Promise<WaWebhookDashboardData> {
    const db = getDb();
    const [
        secretInfo,
        sessionState,
        antiBan,
        usage,
        warmRows,
        suppressedRows,
        eventRows,
    ] = await Promise.all([
        readWebhookSecret(),
        readSessionState(),
        readAntiBanConfig(),
        getTodaySendUsage(),
        db
            .select({ n: count() })
            .from(waContactTrust)
            .where(isNotNull(waContactTrust.lastInboundAt))
            .catch(() => [{ n: 0 }]),
        db
            .select({
                phone: waContactTrust.phone,
                consecutiveFailures: waContactTrust.consecutiveFailures,
                suppressReason: waContactTrust.suppressReason,
                updatedAt: waContactTrust.updatedAt,
            })
            .from(waContactTrust)
            .where(eq(waContactTrust.isSuppressed, true))
            .orderBy(desc(waContactTrust.updatedAt))
            .limit(20)
            .catch(() => []),
        db
            .select({
                id: waWebhookEvents.id,
                eventType: waWebhookEvents.eventType,
                sessionId: waWebhookEvents.sessionId,
                externalMessageId: waWebhookEvents.externalMessageId,
                statusSummary: waWebhookEvents.statusSummary,
                receivedAt: waWebhookEvents.receivedAt,
            })
            .from(waWebhookEvents)
            .orderBy(desc(waWebhookEvents.receivedAt))
            .limit(10)
            .catch(() => []),
    ]);

    const activeCooldownUntil =
        sessionState?.cooldownUntil &&
        new Date(sessionState.cooldownUntil).getTime() > Date.now()
            ? sessionState.cooldownUntil
            : null;

    return {
        hasWebhookSecret: Boolean(secretInfo.secret),
        secretEnvManaged: secretInfo.envManaged,
        sessionState,
        activeCooldownUntil,
        antiBan,
        todaySentTotal: usage.todaySentTotal,
        todaySentCold: usage.todaySentCold,
        warmContactCount: Number(warmRows[0]?.n ?? 0),
        suppressedContacts: suppressedRows.map((r) => ({
            phone: r.phone,
            consecutiveFailures: r.consecutiveFailures,
            suppressReason: r.suppressReason,
            updatedAt: r.updatedAt.toISOString(),
        })),
        recentEvents: eventRows.map((e) => ({
            id: e.id,
            eventType: e.eventType,
            sessionId: e.sessionId,
            externalMessageId: e.externalMessageId,
            statusSummary: e.statusSummary,
            receivedAt: e.receivedAt.toISOString(),
        })),
    };
}

export async function getOpenWaWebhookHealthSummary(): Promise<{
    healthy: boolean;
    sessionStatus: string | null;
    lastEventAt: string | null;
    lastAckAt: string | null;
    warnings: string[];
}> {
    const db = getDb();
    const cutoff24h = new Date(Date.now() - 24 * 3_600_000);
    const [sessionState, lastEventRows, lastAckRows, recentSentRows] =
        await Promise.all([
            readSessionState(),
            db
                .select({ receivedAt: waWebhookEvents.receivedAt })
                .from(waWebhookEvents)
                .orderBy(desc(waWebhookEvents.receivedAt))
                .limit(1)
                .catch(() => []),
            db
                .select({ receivedAt: waWebhookEvents.receivedAt })
                .from(waWebhookEvents)
                .where(inArray(waWebhookEvents.eventType, ['message.ack', 'message.receipt']))
                .orderBy(desc(waWebhookEvents.receivedAt))
                .limit(1)
                .catch(() => []),
            db
                .select({ n: count() })
                .from(waDispatches)
                .where(
                    and(
                        gte(waDispatches.createdAt, cutoff24h),
                        eq(waDispatches.providerMode, 'WEBHOOK'),
                    ),
                )
                .catch(() => [{ n: 0 }]),
        ]);

    const warnings: string[] = [];
    const sessionStatus = sessionState?.status ?? null;
    const lastEventAt = lastEventRows[0]?.receivedAt?.toISOString() ?? null;
    const lastAckAt = lastAckRows[0]?.receivedAt?.toISOString() ?? null;
    const sent24h = Number(recentSentRows[0]?.n ?? 0);

    if (sessionStatus && isSessionDisconnectedStatus(sessionStatus)) {
        warnings.push(
            `Sesi OpenWA berstatus "${sessionStatus}" — periksa koneksi QR / gateway di Pengaturan.`,
        );
    }

    if (sent24h >= 3) {
        const lastAckMs = lastAckAt ? new Date(lastAckAt).getTime() : 0;
        if (!lastAckMs || lastAckMs < cutoff24h.getTime()) {
            warnings.push(
                'Tidak ada event message.ack dalam 24 jam terakhir padahal ada pengiriman WA aktif (periksa URL webhook OpenWA / secret).',
            );
        }
    }

    return {
        healthy: warnings.length === 0,
        sessionStatus,
        lastEventAt,
        lastAckAt,
        warnings,
    };
}

export async function getUserWaWarmthInfo(
    userPhone: string | null | undefined,
): Promise<{
    isWarm: boolean;
    lastInboundAt: string | null;
    isSuppressed: boolean;
    gatewayPhone: string;
}> {
    const [antiBan, trust] = await Promise.all([
        readAntiBanConfig(),
        getContactTrustState(userPhone ?? ''),
    ]);
    return {
        isWarm: trust.isWarm,
        lastInboundAt: trust.lastInboundAt?.toISOString() ?? null,
        isSuppressed: trust.isSuppressed,
        gatewayPhone: antiBan.gatewayPhone,
    };
}

export async function registerOpenWaWebhookWithGateway(params: {
    baseUrl: string;
    sessionId: string;
    apiKey?: string;
    callbackUrl: string;
    secret: string;
    events?: readonly string[];
}): Promise<{ ok: true; detail: string } | { ok: false; error: string }> {
    const base = params.baseUrl.trim().replace(/\/+$/, '');
    const sessionId = params.sessionId.trim();
    if (!base || !sessionId) {
        return {
            ok: false,
            error: 'Base URL dan Session ID OpenWA harus dikonfigurasi terlebih dahulu.',
        };
    }

    const events =
        params.events && params.events.length > 0
            ? [...params.events]
            : [...OPENWA_RECOMMENDED_EVENTS];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
        const res = await safeFetch(
            `${base}/api/sessions/${encodeURIComponent(sessionId)}/webhooks`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(params.apiKey ? { 'X-API-Key': params.apiKey } : {}),
                },
                body: JSON.stringify({
                    url: params.callbackUrl.trim(),
                    events,
                    secret: params.secret.trim(),
                    retryCount: 3,
                }),
                signal: controller.signal,
            },
            { allowedInternalOrigins: getTrustedWhatsAppOrigins() },
        );

        const bodyText = await res.text().catch(() => '');
        if (!res.ok) {
            return {
                ok: false,
                error: `OpenWA menolak pendaftaran webhook (HTTP ${res.status}): ${bodyText.slice(0, 180) || res.statusText}`,
            };
        }

        return {
            ok: true,
            detail: `Webhook terdaftar di OpenWA (${events.join(', ')}).`,
        };
    } catch (err) {
        return {
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : 'Gagal menghubungi API OpenWA.',
        };
    } finally {
        clearTimeout(timer);
    }
}
