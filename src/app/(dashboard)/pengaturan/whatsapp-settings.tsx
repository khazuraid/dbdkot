'use client';

import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Copy,
    Eye,
    EyeOff,
    Info,
    KeyRound,
    MessageSquare,
    Moon,
    RefreshCw,
    RotateCcw,
    Save,
    Send,
    ShieldCheck,
    Webhook,
    WifiOff,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/shell/page';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
    WaAntiBanConfig,
    WaWebhookDashboardData,
} from '@/lib/openwa-webhook';
import { MASKED_SECRET, maskPhone } from '@/lib/security';
import { cn } from '@/lib/utils';
import type { WaProvider, WhatsAppGatewaySummary } from '@/lib/whatsapp';
import {
    clearWaGatewayCooldownAction,
    registerOpenWaWebhookAction,
    resetSuppressedWaContactAction,
    saveWhatsAppAntiBanSettingsAction,
    saveWhatsAppGatewayAction,
    saveWhatsAppWebhookSecretAction,
    simulateWaReplyAction,
    testWhatsAppGatewayAction,
} from './actions';

const RECOMMENDED_WEBHOOK_EVENTS = [
    {
        id: 'session.status',
        desc: 'Circuit breaker saat sesi putus / QR ulang',
    },
    { id: 'message.ack', desc: 'Status Terkirim → Sampai (✓✓) → Dibaca' },
    {
        id: 'message.failed',
        desc: 'Auto-suppress nomor mati / pemblokir (3× gagal)',
    },
    {
        id: 'message.received',
        desc: 'Kontak Hangat 2-arah + konfirmasi balasan TERIMA / TOLAK petugas',
    },
] as const;

const DEFAULT_ANTIBAN: WaAntiBanConfig = {
    gatewayPhone: '',
    dailyLimit: 100,
    dailyColdLimit: 15,
    quietHoursEnabled: true,
    quietStartHourWib: 21,
    quietEndHourWib: 6,
    autoSuppressEnabled: true,
    suppressAfterFailures: 3,
};

function generateClientHexSecret(bytes = 32): string {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function formatWibShort(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

type Props = {
    initial?: WhatsAppGatewaySummary;
    webhookDashboard?: WaWebhookDashboardData;
    appOrigin?: string;
    canManage: boolean;
};

export function WhatsAppSettings({
    initial,
    webhookDashboard,
    appOrigin = '',
    canManage,
}: Props) {
    const router = useRouter();
    const [isSaving, startSave] = useTransition();
    const [isTesting, startTest] = useTransition();
    const [isSavingSecret, startSaveSecret] = useTransition();
    const [isRegistering, startRegister] = useTransition();
    const [isSavingAntiBan, startSaveAntiBan] = useTransition();
    const [isResetting, startReset] = useTransition();
    const [isSimulatingReply, startSimulateReply] = useTransition();
    const [simPhone, setSimPhone] = useState('');
    const [simText, setSimText] = useState('TERIMA ');
    const [simResult, setSimResult] = useState<{
        ok: boolean;
        message: string;
    } | null>(null);

    const [showToken, setShowToken] = useState(false);
    const [showWebhookSecret, setShowWebhookSecret] = useState(false);

    const [provider, setProvider] = useState<WaProvider>(
        initial?.provider ?? 'openwa',
    );
    const [enabled, setEnabled] = useState(initial?.enabled ?? false);
    const [baseUrl, setBaseUrl] = useState(
        initial?.baseUrl || 'http://openwa:2785',
    );
    const [sessionId, setSessionId] = useState(initial?.sessionId || '');
    const [hasStoredToken, setHasStoredToken] = useState(
        Boolean(initial?.hasToken),
    );
    const [token, setToken] = useState(initial?.hasToken ? MASKED_SECRET : '');
    const [testPhone, setTestPhone] = useState('');

    // Webhook secret & callback URL state
    const [hasWebhookSecret, setHasWebhookSecret] = useState(
        Boolean(webhookDashboard?.hasWebhookSecret),
    );
    const [webhookSecret, setWebhookSecret] = useState(
        webhookDashboard?.hasWebhookSecret ? MASKED_SECRET : '',
    );
    const publicCallbackUrl = appOrigin
        ? `${appOrigin.replace(/\/+$/, '')}/api/webhooks/openwa`
        : 'https://dbd.kesling.biz.id/api/webhooks/openwa';
    const internalCallbackUrl = 'http://app:3000/api/webhooks/openwa';
    const [callbackMode, setCallbackMode] = useState<'public' | 'internal'>(
        baseUrl.includes('openwa:2785') ? 'internal' : 'public',
    );

    // Anti-Ban 6-Layer config state
    const initialAntiBan = webhookDashboard?.antiBan ?? DEFAULT_ANTIBAN;
    const [gatewayPhone, setGatewayPhone] = useState(
        initialAntiBan.gatewayPhone,
    );
    const [dailyLimit, setDailyLimit] = useState(
        String(initialAntiBan.dailyLimit),
    );
    const [dailyColdLimit, setDailyColdLimit] = useState(
        String(initialAntiBan.dailyColdLimit),
    );
    const [quietHoursEnabled, setQuietHoursEnabled] = useState(
        initialAntiBan.quietHoursEnabled,
    );
    const [quietStartHour, setQuietStartHour] = useState(
        String(initialAntiBan.quietStartHourWib),
    );
    const [quietEndHour, setQuietEndHour] = useState(
        String(initialAntiBan.quietEndHourWib),
    );
    const [autoSuppressEnabled, setAutoSuppressEnabled] = useState(
        initialAntiBan.autoSuppressEnabled,
    );
    const [suppressAfterFailures, setSuppressAfterFailures] = useState(
        String(initialAntiBan.suppressAfterFailures),
    );

    const envManaged = Boolean(initial?.envManaged);
    const secretEnvManaged = Boolean(webhookDashboard?.secretEnvManaged);
    const sessionState = webhookDashboard?.sessionState ?? null;
    const sessionStatusNorm = (sessionState?.status ?? '').toLowerCase();
    const isSessionHealthy = [
        'ready',
        'connected',
        'authenticated',
        'working',
        'open',
        'online',
    ].includes(sessionStatusNorm);
    const isSessionDisconnected = Boolean(
        sessionStatusNorm && !isSessionHealthy,
    );
    const activeCooldownUntil = webhookDashboard?.activeCooldownUntil ?? null;

    const copyText = (value: string, label: string) => {
        void navigator.clipboard
            ?.writeText(value)
            .then(() => toast.success(`${label} disalin ke clipboard.`))
            .catch(() => toast.error('Gagal menyalin teks.'));
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        startSave(async () => {
            const res = await saveWhatsAppGatewayAction({
                provider,
                baseUrl,
                sessionId: provider === 'openwa' ? sessionId : '',
                token,
                enabled,
            });
            if (res.ok) {
                if (token && token !== MASKED_SECRET) {
                    setHasStoredToken(true);
                }
                if (enabled) {
                    toast.success(
                        'Konfigurasi WhatsApp Gateway berhasil disimpan.',
                    );
                } else {
                    toast.warning(
                        'Konfigurasi disimpan, tetapi pengiriman WhatsApp masih nonaktif.',
                    );
                }
                router.refresh();
            } else {
                toast.error(
                    res.error || 'Gagal menyimpan konfigurasi WhatsApp.',
                );
            }
        });
    };

    const handleTest = () => {
        startTest(async () => {
            const res = await testWhatsAppGatewayAction(testPhone);
            if ('error' in res && res.error) {
                toast.error(res.error);
                return;
            }
            if (res.ok) {
                toast.success('Pesan tes WhatsApp berhasil dikirim.');
                router.refresh();
            } else if (res.deliveryStatus === 'FALLBACK_LOGGED') {
                toast.warning(
                    res.detail ||
                        'Gateway belum aktif; pesan tes dicatat ke log lokal.',
                );
            } else {
                toast.error(
                    `Pengiriman tes gagal${res.detail ? `: ${res.detail}` : '.'}`,
                );
            }
        });
    };

    const handleSaveWebhookSecret = () => {
        if (!webhookSecret || webhookSecret === MASKED_SECRET) {
            toast.info(
                'Klik "Generate Secret" atau ketik secret baru terlebih dahulu.',
            );
            return;
        }
        startSaveSecret(async () => {
            const res = await saveWhatsAppWebhookSecretAction(webhookSecret);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setHasWebhookSecret(true);
            toast.success(
                'Webhook Secret disimpan terenkripsi. Gunakan secret yang sama di OpenWA.',
            );
            router.refresh();
        });
    };

    const handleRegisterOpenWa = () => {
        const targetUrl =
            callbackMode === 'internal'
                ? internalCallbackUrl
                : publicCallbackUrl;
        startRegister(async () => {
            const res = await registerOpenWaWebhookAction({
                callbackUrl: targetUrl,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setHasWebhookSecret(true);
            if (!webhookSecret) {
                setWebhookSecret(MASKED_SECRET);
            }
            toast.success(res.detail);
            router.refresh();
        });
    };

    const handleSimulateReply = () => {
        setSimResult(null);
        startSimulateReply(async () => {
            const res = await simulateWaReplyAction({
                senderPhone: simPhone,
                text: simText,
            });
            if (!res.ok) {
                setSimResult({ ok: false, message: res.error });
                toast.error(res.error);
                return;
            }
            setSimResult({ ok: true, message: res.summary });
            toast.success(res.summary);
            router.refresh();
        });
    };

    const handleSaveAntiBan = (e: React.FormEvent) => {
        e.preventDefault();
        startSaveAntiBan(async () => {
            const res = await saveWhatsAppAntiBanSettingsAction({
                gatewayPhone,
                dailyLimit: Number(dailyLimit) || 100,
                dailyColdLimit: Number(dailyColdLimit) || 15,
                quietHoursEnabled,
                quietStartHourWib: Number(quietStartHour) || 21,
                quietEndHourWib: Number(quietEndHour) || 6,
                autoSuppressEnabled,
                suppressAfterFailures: Number(suppressAfterFailures) || 3,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Pengaturan proteksi Anti-Blokir berhasil disimpan.');
            router.refresh();
        });
    };

    const handleResetSuppressed = (phone: string) => {
        startReset(async () => {
            const res = await resetSuppressedWaContactAction(phone);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(`Penangguhan nomor ${maskPhone(phone)} direset.`);
            router.refresh();
        });
    };

    const handleClearCooldown = () => {
        startReset(async () => {
            const res = await clearWaGatewayCooldownAction();
            if (res.ok) {
                toast.success('Jeda cooldown gateway dibersihkan.');
                router.refresh();
            }
        });
    };

    const todayTotal = webhookDashboard?.todaySentTotal ?? 0;
    const todayCold = webhookDashboard?.todaySentCold ?? 0;
    const warmCount = webhookDashboard?.warmContactCount ?? 0;
    const suppressedContacts = webhookDashboard?.suppressedContacts ?? [];
    const recentEvents = webhookDashboard?.recentEvents ?? [];
    const hasReceivedInboundEvent = recentEvents.some((ev) =>
        [
            'message.received',
            'message',
            'message.any',
            'message.in',
            'messages.upsert',
        ].includes(ev.eventType.toLowerCase()),
    );

    return (
        <div className="space-y-6">
            {/* 1. Live Health & Anti-Ban Telemetry Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Status Sesi OpenWA
                        </span>
                        {isSessionHealthy ? (
                            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : isSessionDisconnected ? (
                            <WifiOff className="size-4 text-rose-600 dark:text-rose-400" />
                        ) : (
                            <Activity className="size-4 text-muted-foreground" />
                        )}
                    </div>
                    <p
                        className={cn(
                            'mt-1.5 text-sm font-semibold',
                            isSessionHealthy
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : isSessionDisconnected
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-foreground',
                        )}
                    >
                        {isSessionHealthy
                            ? 'Terhubung (Ready)'
                            : isSessionDisconnected
                              ? `Terputus (${sessionState?.status})`
                              : 'Menunggu Event Webhook'}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                        Update: {formatWibShort(sessionState?.updatedAt)}
                    </p>
                </div>

                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Kuota Harian (WIB)
                        </span>
                        <ShieldCheck className="size-4 text-[var(--accent)]" />
                    </div>
                    <p className="mt-1.5 font-mono text-lg font-semibold text-foreground tabular-nums">
                        {todayTotal}{' '}
                        <span className="text-xs font-normal text-muted-foreground">
                            / {initialAntiBan.dailyLimit}
                        </span>
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                        Kontak dingin: {todayCold} /{' '}
                        {initialAntiBan.dailyColdLimit}
                    </p>
                </div>

                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Kontak Hangat 2-Arah
                        </span>
                        <MessageSquare className="size-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <p className="mt-1.5 font-mono text-lg font-semibold text-foreground tabular-nums">
                        {warmCount}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                        Petugas sudah chat gateway
                    </p>
                </div>

                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Nomor Ditangguhkan
                        </span>
                        <AlertTriangle
                            className={cn(
                                'size-4',
                                suppressedContacts.length > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-muted-foreground',
                            )}
                        />
                    </div>
                    <p className="mt-1.5 font-mono text-lg font-semibold text-foreground tabular-nums">
                        {suppressedContacts.length}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                        Auto-stop gagal ≥ {initialAntiBan.suppressAfterFailures}
                        ×
                    </p>
                </div>
            </div>

            {activeCooldownUntil && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-3 text-[12.5px] text-[var(--pill-warning-ink)]">
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <div>
                            <p className="font-semibold">
                                Auto-Cooldown Anti-Blokir Sedang Aktif (sampai{' '}
                                {formatWibShort(activeCooldownUntil)} WIB)
                            </p>
                            <p className="mt-0.5 opacity-90">
                                {sessionState?.cooldownReason ||
                                    'Pengiriman WA dijeda sementara untuk mencegah pemblokiran.'}
                            </p>
                        </div>
                    </div>
                    {canManage && (
                        <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={isResetting}
                            onClick={handleClearCooldown}
                            className="shrink-0"
                        >
                            Lanjutkan Sekarang
                        </Button>
                    )}
                </div>
            )}

            {/* 2. Gateway Connection Settings */}
            <Panel padded title="Gateway WhatsApp (OpenWA / Webhook)">
                <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] p-4 text-[13px] text-[var(--pill-info-ink)]">
                    <div className="flex items-start gap-3">
                        <MessageSquare className="size-5 shrink-0 text-[var(--pill-info-ink)]" />
                        <div className="space-y-1">
                            <p className="font-semibold">
                                Integrasi Sidecar OpenWA & Notifikasi Surveilans
                            </p>
                            <p className="leading-relaxed">
                                Buka dashboard OpenWA (mis.{' '}
                                <code className="font-mono text-[12px]">
                                    https://wa.kesling.biz.id
                                </code>{' '}
                                atau lokal{' '}
                                <code className="font-mono text-[12px]">
                                    http://127.0.0.1:2785
                                </code>
                                ) untuk scan QR dan membuat API Key, lalu isi
                                Base URL, Session ID, dan API Key di bawah.
                            </p>
                        </div>
                    </div>
                </div>

                {envManaged && (
                    <div className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-3.5 text-[12.5px] text-[var(--pill-warning-ink)]">
                        <Info className="mt-0.5 size-4 shrink-0" />
                        <p>
                            Variabel lingkungan{' '}
                            <code className="font-mono">WHATSAPP_API_URL</code>{' '}
                            sedang aktif dan menimpa konfigurasi database di
                            bawah.
                        </p>
                    </div>
                )}

                <form onSubmit={handleSave} className="space-y-5">
                    <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-4 py-3">
                        <div>
                            <Label
                                htmlFor="wa-enabled"
                                className="text-[13.5px] font-medium"
                            >
                                Aktifkan Pengiriman WhatsApp
                            </Label>
                            <p className="text-[12px] text-muted-foreground">
                                Jika nonaktif, pesan tetap dicatat di log lokal{' '}
                                <code className="font-mono">wa_dispatches</code>
                                .
                            </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                            <span
                                className={
                                    enabled
                                        ? 'text-[12px] font-medium text-[var(--positive)]'
                                        : 'text-[12px] font-medium text-muted-foreground'
                                }
                            >
                                {enabled ? 'Aktif' : 'Nonaktif'}
                            </span>
                            <Switch
                                id="wa-enabled"
                                checked={enabled}
                                onCheckedChange={setEnabled}
                                disabled={!canManage || envManaged}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-provider">
                                Provider Gateway
                            </Label>
                            <Select
                                value={provider}
                                onValueChange={(v) =>
                                    setProvider(v as WaProvider)
                                }
                                disabled={!canManage || envManaged}
                            >
                                <SelectTrigger id="wa-provider">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="openwa">
                                        OpenWA (Self-hosted Sidecar)
                                    </SelectItem>
                                    <SelectItem value="generic">
                                        Webhook HTTP Generik (Bearer)
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="wa-base-url">
                                {provider === 'openwa'
                                    ? 'Base URL OpenWA'
                                    : 'URL Webhook'}
                            </Label>
                            <Input
                                id="wa-base-url"
                                value={baseUrl}
                                onChange={(e) => setBaseUrl(e.target.value)}
                                placeholder={
                                    provider === 'openwa'
                                        ? 'http://openwa:2785'
                                        : 'https://gateway.example.com/send'
                                }
                                className="font-mono text-[13px]"
                                disabled={!canManage || envManaged}
                            />
                        </div>

                        {provider === 'openwa' && (
                            <div className="space-y-1.5">
                                <Label htmlFor="wa-session-id">
                                    Session ID OpenWA
                                </Label>
                                <Input
                                    id="wa-session-id"
                                    value={sessionId}
                                    onChange={(e) =>
                                        setSessionId(e.target.value)
                                    }
                                    placeholder="UUID penuh (36 karakter) atau nama session"
                                    className="font-mono text-[13px]"
                                    disabled={!canManage || envManaged}
                                />
                                <p className="text-[11.5px] text-muted-foreground">
                                    Salin UUID penuh dari detail session di
                                    dashboard OpenWA.
                                </p>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="wa-token">
                                {provider === 'openwa'
                                    ? 'API Key OpenWA (X-API-Key)'
                                    : 'Bearer Token'}
                            </Label>
                            <div className="relative">
                                <Input
                                    id="wa-token"
                                    type={
                                        showToken && token !== MASKED_SECRET
                                            ? 'text'
                                            : 'password'
                                    }
                                    value={token}
                                    onFocus={() => {
                                        if (token === MASKED_SECRET) {
                                            setToken('');
                                        }
                                    }}
                                    onBlur={() => {
                                        if (!token && hasStoredToken) {
                                            setToken(MASKED_SECRET);
                                        }
                                    }}
                                    onChange={(e) => setToken(e.target.value)}
                                    placeholder={
                                        hasStoredToken
                                            ? 'Tersimpan (biarkan kosong untuk tidak mengubah)'
                                            : 'Tempel API Key dari dashboard OpenWA'
                                    }
                                    className="pr-10 font-mono text-[13px]"
                                    disabled={!canManage || envManaged}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowToken((v) => !v)}
                                    disabled={token === MASKED_SECRET}
                                    className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground disabled:opacity-40"
                                    aria-label={
                                        showToken
                                            ? 'Sembunyikan token'
                                            : 'Tampilkan token'
                                    }
                                >
                                    {showToken && token !== MASKED_SECRET ? (
                                        <EyeOff className="size-4" />
                                    ) : (
                                        <Eye className="size-4" />
                                    )}
                                </button>
                            </div>
                            {hasStoredToken && (
                                <p className="text-[11.5px] text-muted-foreground">
                                    API Key tersimpan terenkripsi di server.
                                </p>
                            )}
                        </div>
                    </div>

                    {canManage && !envManaged && (
                        <div className="flex justify-end pt-1">
                            <Button
                                type="submit"
                                disabled={isSaving}
                                className="gap-2"
                            >
                                <Save className="size-4" />
                                {isSaving
                                    ? 'Menyimpan…'
                                    : 'Simpan Konfigurasi WhatsApp'}
                            </Button>
                        </div>
                    )}
                </form>
            </Panel>

            {/* 3. OpenWA Real-Time Webhooks Panel */}
            <Panel
                padded
                title="Webhook Real-Time OpenWA (Status Sesi, Centang 2 & Anti-Blokir)"
                subtitle="Terima callback HTTP real-time dari OpenWA secara aman (verifikasi HMAC-SHA256 & deduplikasi idempotencyKey)"
            >
                <div className="space-y-5">
                    {/* Callback URLs */}
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] font-semibold text-foreground">
                                    Callback URL Publik (HTTPS)
                                </span>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    onClick={() =>
                                        copyText(
                                            publicCallbackUrl,
                                            'URL Webhook Publik',
                                        )
                                    }
                                    className="h-6 gap-1 text-[11px]"
                                >
                                    <Copy className="size-3" />
                                    Salin
                                </Button>
                            </div>
                            <p className="mt-1 truncate font-mono text-[12px] text-[var(--accent)]">
                                {publicCallbackUrl}
                            </p>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                                Gunakan ini jika OpenWA di domain/server
                                terpisah (mis. wa.kesling.biz.id).
                            </p>
                        </div>

                        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] font-semibold text-foreground">
                                    Callback URL Internal Docker
                                </span>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    onClick={() =>
                                        copyText(
                                            internalCallbackUrl,
                                            'URL Webhook Internal',
                                        )
                                    }
                                    className="h-6 gap-1 text-[11px]"
                                >
                                    <Copy className="size-3" />
                                    Salin
                                </Button>
                            </div>
                            <p className="mt-1 truncate font-mono text-[12px] text-[var(--accent)]">
                                {internalCallbackUrl}
                            </p>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                                Gunakan ini jika OpenWA &amp; VEKTORIS dalam 1
                                stack Docker Compose Coolify.
                            </p>
                        </div>
                    </div>

                    {/* Webhook Secret Management */}
                    <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label
                                htmlFor="wa-webhook-secret"
                                className="flex items-center gap-1.5 text-[13px] font-semibold"
                            >
                                <KeyRound className="size-3.5 text-[var(--accent)]" />
                                Webhook Secret (HMAC-SHA256)
                            </Label>
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                                    hasWebhookSecret
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                                )}
                            >
                                {hasWebhookSecret
                                    ? secretEnvManaged
                                        ? 'Aktif (via Env)'
                                        : 'Tersimpan Terenkripsi'
                                    : 'Belum Diatur'}
                            </span>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row">
                            <div className="relative flex-1">
                                <Input
                                    id="wa-webhook-secret"
                                    type={
                                        showWebhookSecret &&
                                        webhookSecret !== MASKED_SECRET
                                            ? 'text'
                                            : 'password'
                                    }
                                    value={webhookSecret}
                                    onFocus={() => {
                                        if (webhookSecret === MASKED_SECRET) {
                                            setWebhookSecret('');
                                        }
                                    }}
                                    onBlur={() => {
                                        if (
                                            !webhookSecret &&
                                            hasWebhookSecret
                                        ) {
                                            setWebhookSecret(MASKED_SECRET);
                                        }
                                    }}
                                    onChange={(e) =>
                                        setWebhookSecret(e.target.value)
                                    }
                                    placeholder="Minimal 16 karakter (klik Generate untuk membuat 64 karakter acak)"
                                    className="pr-10 font-mono text-[12.5px]"
                                    disabled={!canManage || secretEnvManaged}
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowWebhookSecret((v) => !v)
                                    }
                                    disabled={webhookSecret === MASKED_SECRET}
                                    className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground disabled:opacity-40"
                                    aria-label="Tampilkan secret"
                                >
                                    {showWebhookSecret &&
                                    webhookSecret !== MASKED_SECRET ? (
                                        <EyeOff className="size-4" />
                                    ) : (
                                        <Eye className="size-4" />
                                    )}
                                </button>
                            </div>
                            {canManage && !secretEnvManaged && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            const gen =
                                                generateClientHexSecret(32);
                                            setWebhookSecret(gen);
                                            setShowWebhookSecret(true);
                                            toast.info(
                                                'Secret acak dibuat — klik Simpan Secret & salin untuk OpenWA.',
                                            );
                                        }}
                                        className="gap-1.5"
                                    >
                                        <RefreshCw className="size-3.5" />
                                        Generate
                                    </Button>
                                    {webhookSecret &&
                                        webhookSecret !== MASKED_SECRET && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                    copyText(
                                                        webhookSecret,
                                                        'Webhook Secret',
                                                    )
                                                }
                                                className="gap-1.5"
                                            >
                                                <Copy className="size-3.5" />
                                                Salin
                                            </Button>
                                        )}
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={isSavingSecret}
                                        onClick={handleSaveWebhookSecret}
                                        className="gap-1.5"
                                    >
                                        <Save className="size-3.5" />
                                        {isSavingSecret
                                            ? 'Menyimpan…'
                                            : 'Simpan Secret'}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 4 Recommended Events + 1-Click Registration */}
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                        <p className="text-[12.5px] font-semibold text-foreground">
                            4 Event yang Diaktifkan di OpenWA (Add Webhook)
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {RECOMMENDED_WEBHOOK_EVENTS.map((ev) => (
                                <div
                                    key={ev.id}
                                    className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--ground)]/50 px-2.5 py-2 text-[11.5px]"
                                >
                                    <code className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                                        {ev.id}
                                    </code>
                                    <span className="text-muted-foreground">
                                        {ev.desc}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {canManage && provider === 'openwa' && (
                            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border)] pt-3">
                                <div className="flex items-center gap-2 text-xs">
                                    <span className="text-muted-foreground">
                                        Daftarkan URL:
                                    </span>
                                    <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--ground)] p-0.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCallbackMode('public')
                                            }
                                            className={cn(
                                                'rounded px-2 py-1 text-[11px] font-medium',
                                                callbackMode === 'public'
                                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            Publik HTTPS
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCallbackMode('internal')
                                            }
                                            className={cn(
                                                'rounded px-2 py-1 text-[11px] font-medium',
                                                callbackMode === 'internal'
                                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            Internal Docker
                                        </button>
                                    </div>
                                </div>

                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isRegistering}
                                    onClick={handleRegisterOpenWa}
                                    className="gap-1.5"
                                >
                                    <Webhook className="size-3.5" />
                                    {isRegistering
                                        ? 'Mendaftarkan ke OpenWA…'
                                        : 'Daftarkan Otomatis ke OpenWA (1-Klik)'}
                                </Button>
                            </div>
                        )}
                    </div>

                    {/* 2-Way Reply Readiness & Simulator */}
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[12.5px] font-semibold text-foreground">
                                Konfirmasi 2-Arah Petugas (Balas TERIMA / TOLAK)
                            </p>
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                                    hasWebhookSecret && hasReceivedInboundEvent
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : hasWebhookSecret
                                          ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                                          : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                                )}
                            >
                                {hasWebhookSecret && hasReceivedInboundEvent
                                    ? 'Aktif (Pesan Masuk Terverifikasi)'
                                    : hasWebhookSecret
                                      ? 'Secret Siap · Menunggu Pesan Masuk Pertama'
                                      : 'Perlu Daftar Webhook OpenWA'}
                            </span>
                        </div>
                        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                            Agar balasan{' '}
                            <code className="font-mono">TERIMA</code> /{' '}
                            <code className="font-mono">TOLAK</code> dari HP
                            petugas langsung memproses laporan DBD &amp; GHPR:
                            (1) pastikan webhook OpenWA aktif pada event{' '}
                            <code className="font-mono">message.received</code>{' '}
                            (klik tombol 1-Klik di atas), dan (2) nomor WA
                            petugas terdaftar di profil akun Puskesmas/Admin
                            yang aktif.
                        </p>

                        {canManage && (
                            <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border)] pt-3 sm:grid-cols-12 sm:items-end">
                                <div className="space-y-1 sm:col-span-4">
                                    <Label
                                        htmlFor="wa-sim-phone"
                                        className="text-[11px]"
                                    >
                                        No. WA Pengirim (Akun Petugas)
                                    </Label>
                                    <Input
                                        id="wa-sim-phone"
                                        value={simPhone}
                                        onChange={(e) =>
                                            setSimPhone(e.target.value)
                                        }
                                        placeholder="0812xxxx"
                                        className="font-mono text-[12.5px]"
                                    />
                                </div>
                                <div className="space-y-1 sm:col-span-5">
                                    <Label
                                        htmlFor="wa-sim-text"
                                        className="text-[11px]"
                                    >
                                        Simulasi Teks Balasan WA
                                    </Label>
                                    <Input
                                        id="wa-sim-text"
                                        value={simText}
                                        onChange={(e) =>
                                            setSimText(e.target.value)
                                        }
                                        placeholder="TERIMA RS-20261214-0001"
                                        className="font-mono text-[12.5px]"
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isSimulatingReply}
                                        onClick={handleSimulateReply}
                                        className="w-full gap-1.5"
                                    >
                                        <Send className="size-3.5" />
                                        {isSimulatingReply
                                            ? 'Memproses…'
                                            : 'Simulasi Balasan'}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {simResult && (
                            <p
                                className={cn(
                                    'text-[11.5px] font-medium',
                                    simResult.ok
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400',
                                )}
                            >
                                {simResult.message}
                            </p>
                        )}
                    </div>

                    {/* Recent Webhook Events Audit Table */}
                    <div className="space-y-2">
                        <p className="text-[12.5px] font-semibold text-foreground">
                            Riwayat 10 Event Webhook Terbaru
                        </p>
                        {recentEvents.length === 0 ? (
                            <p className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-4 text-center text-[12px] text-muted-foreground">
                                Belum ada event webhook masuk. Setelah webhook
                                didaftarkan di OpenWA, event status sesi &amp;
                                centang pengiriman akan muncul di sini secara
                                real-time.
                            </p>
                        ) : (
                            <TanStackDataTable
                                rows={recentEvents}
                                getRowId={(ev) => ev.id}
                                compact
                                minWidth={520}
                                empty="Belum ada event webhook masuk."
                                columns={[
                                    {
                                        key: 'receivedAt',
                                        header: 'Waktu',
                                        className:
                                            'font-mono text-[11px] text-muted-foreground whitespace-nowrap',
                                        sortBy: (ev) => ev.receivedAt,
                                        cell: (ev) =>
                                            formatWibShort(ev.receivedAt),
                                    },
                                    {
                                        key: 'eventType',
                                        header: 'Event',
                                        className: 'whitespace-nowrap',
                                        sortBy: (ev) => ev.eventType,
                                        cell: (ev) => (
                                            <code className="rounded bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                                                {ev.eventType}
                                            </code>
                                        ),
                                    },
                                    {
                                        key: 'statusSummary',
                                        header: 'Ringkasan Proses',
                                        className: 'text-foreground',
                                        sortBy: (ev) => ev.statusSummary ?? '',
                                        cell: (ev) => ev.statusSummary ?? '—',
                                    },
                                ]}
                            />
                        )}
                    </div>
                </div>
            </Panel>

            {/* 4. 6-Layer Anti-Ban Protection Settings */}
            <Panel
                padded
                title="Proteksi Anti-Blokir WhatsApp (6 Lapis)"
                subtitle="Kendalikan kuota harian, prioritas kontak hangat 2-arah, jam tenang WIB, dan auto-suppress nomor gagal"
            >
                <form onSubmit={handleSaveAntiBan} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-gw-phone">
                                Nomor WA Gateway (untuk tombol Sapa)
                            </Label>
                            <Input
                                id="wa-gw-phone"
                                value={gatewayPhone}
                                onChange={(e) =>
                                    setGatewayPhone(e.target.value)
                                }
                                placeholder="Contoh: 081234567890"
                                className="font-mono text-[13px]"
                                disabled={!canManage}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Muncul sebagai tombol 1-klik di profil petugas
                                agar mereka bisa menyapa gateway (chat 2-arah).
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="wa-daily-cap">
                                Batas Harian Total (pesan/hari)
                            </Label>
                            <Input
                                id="wa-daily-cap"
                                type="number"
                                min={5}
                                max={2000}
                                value={dailyLimit}
                                onChange={(e) => setDailyLimit(e.target.value)}
                                className="font-mono text-[13px]"
                                disabled={!canManage}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Rekomendasi aman nomor baru: 50–100/hari.
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="wa-cold-cap">
                                Batas Kontak Dingin (pesan/hari)
                            </Label>
                            <Input
                                id="wa-cold-cap"
                                type="number"
                                min={1}
                                max={500}
                                value={dailyColdLimit}
                                onChange={(e) =>
                                    setDailyColdLimit(e.target.value)
                                }
                                className="font-mono text-[13px]"
                                disabled={!canManage}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Batasi kirim ke nomor yang belum pernah chat
                                gateway (default: 15/hari).
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Moon className="size-4 text-[var(--accent)]" />
                                    <div>
                                        <Label
                                            htmlFor="wa-quiet-toggle"
                                            className="text-[13px] font-medium"
                                        >
                                            Jam Tenang (Quiet Hours WIB)
                                        </Label>
                                        <p className="text-[11px] text-muted-foreground">
                                            Tahan pengingat rutin malam hari
                                            (Klaster &amp; Manual tetap lewat).
                                        </p>
                                    </div>
                                </div>
                                <Switch
                                    id="wa-quiet-toggle"
                                    checked={quietHoursEnabled}
                                    onCheckedChange={setQuietHoursEnabled}
                                    disabled={!canManage}
                                />
                            </div>
                            {quietHoursEnabled && (
                                <div className="grid grid-cols-2 gap-2.5 pt-1">
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="wa-quiet-start"
                                            className="text-[11px]"
                                        >
                                            Mulai (WIB, 0–23)
                                        </Label>
                                        <Input
                                            id="wa-quiet-start"
                                            type="number"
                                            min={0}
                                            max={23}
                                            value={quietStartHour}
                                            onChange={(e) =>
                                                setQuietStartHour(
                                                    e.target.value,
                                                )
                                            }
                                            className="h-8 font-mono text-xs"
                                            disabled={!canManage}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="wa-quiet-end"
                                            className="text-[11px]"
                                        >
                                            Selesai (WIB, 0–23)
                                        </Label>
                                        <Input
                                            id="wa-quiet-end"
                                            type="number"
                                            min={0}
                                            max={23}
                                            value={quietEndHour}
                                            onChange={(e) =>
                                                setQuietEndHour(e.target.value)
                                            }
                                            className="h-8 font-mono text-xs"
                                            disabled={!canManage}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="size-4 text-[var(--positive)]" />
                                    <div>
                                        <Label
                                            htmlFor="wa-suppress-toggle"
                                            className="text-[13px] font-medium"
                                        >
                                            Auto-Suppress Nomor Bermasalah
                                        </Label>
                                        <p className="text-[11px] text-muted-foreground">
                                            Hentikan kirim otomatis jika nomor
                                            gagal berulang (mati/blokir).
                                        </p>
                                    </div>
                                </div>
                                <Switch
                                    id="wa-suppress-toggle"
                                    checked={autoSuppressEnabled}
                                    onCheckedChange={setAutoSuppressEnabled}
                                    disabled={!canManage}
                                />
                            </div>
                            {autoSuppressEnabled && (
                                <div className="space-y-1 pt-1">
                                    <Label
                                        htmlFor="wa-suppress-count"
                                        className="text-[11px]"
                                    >
                                        Tangguhkan setelah gagal berturut-turut
                                    </Label>
                                    <Input
                                        id="wa-suppress-count"
                                        type="number"
                                        min={2}
                                        max={10}
                                        value={suppressAfterFailures}
                                        onChange={(e) =>
                                            setSuppressAfterFailures(
                                                e.target.value,
                                            )
                                        }
                                        className="h-8 w-28 font-mono text-xs"
                                        disabled={!canManage}
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {canManage && (
                        <div className="flex justify-end">
                            <Button
                                type="submit"
                                disabled={isSavingAntiBan}
                                className="gap-2"
                            >
                                <Save className="size-4" />
                                {isSavingAntiBan
                                    ? 'Menyimpan…'
                                    : 'Simpan Pengaturan Anti-Blokir'}
                            </Button>
                        </div>
                    )}
                </form>

                {suppressedContacts.length > 0 && (
                    <div className="mt-5 space-y-2 border-t border-[var(--border)] pt-4">
                        <p className="text-[12.5px] font-semibold text-foreground">
                            Nomor yang Sedang Ditangguhkan (
                            {suppressedContacts.length})
                        </p>
                        <ul className="space-y-2">
                            {suppressedContacts.map((c) => (
                                <li
                                    key={c.phone}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/50 px-3 py-2 text-xs"
                                >
                                    <div className="min-w-0">
                                        <span className="font-mono font-semibold text-foreground">
                                            {c.phone}
                                        </span>
                                        <span className="ml-2 text-muted-foreground">
                                            · {c.consecutiveFailures}× gagal
                                            {c.suppressReason
                                                ? ` — ${c.suppressReason}`
                                                : ''}
                                        </span>
                                    </div>
                                    {canManage && (
                                        <Button
                                            type="button"
                                            size="xs"
                                            variant="outline"
                                            disabled={isResetting}
                                            onClick={() =>
                                                handleResetSuppressed(c.phone)
                                            }
                                            className="gap-1"
                                        >
                                            <RotateCcw className="size-3" />
                                            Reset
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </Panel>

            {/* 5. Test Message Dispatch */}
            <Panel padded title="Uji Coba Pengiriman Pesan">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1 space-y-1.5">
                        <Label htmlFor="wa-test-phone">
                            Nomor WhatsApp Tujuan
                        </Label>
                        <Input
                            id="wa-test-phone"
                            value={testPhone}
                            onChange={(e) => setTestPhone(e.target.value)}
                            placeholder="Contoh: 081234567890"
                            className="font-mono text-[13px]"
                            disabled={!canManage}
                        />
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleTest}
                        disabled={!canManage || isTesting || !testPhone.trim()}
                        className="gap-2"
                    >
                        <Send className="size-4" />
                        {isTesting ? 'Mengirim…' : 'Kirim Pesan Tes'}
                    </Button>
                </div>
            </Panel>

            {/* 6. Anti-Ban Best Practices Reference */}
            <Panel padded title="Praktik Aman Anti-Blokir">
                <div className="flex items-start gap-3 text-[12.5px] text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--positive)]" />
                    <ul className="list-inside list-disc space-y-1.5 leading-relaxed">
                        <li>
                            Gunakan nomor WhatsApp khusus yang sudah aktif dan
                            memiliki riwayat chat wajar (hindari kartu SIM baru
                            langsung mengirim banyak pesan).
                        </li>
                        <li>
                            Isi <strong>Nomor WA Gateway</strong> di atas agar
                            petugas Puskesmas &amp; Dinkes bisa klik tombol{' '}
                            <strong>Sapa Gateway WA</strong> di profil mereka
                            (mencatat interaksi 2-arah tanpa auto-reply).
                        </li>
                        <li>
                            Worker membatasi laju kirim (1 pesan/5 detik + jeda
                            acak 4–9 detik + variasi penutup + cooldown duplikat
                            + circuit breaker webhook), sementara notifikasi
                            in-app dan email SMTP tetap berjalan sebagai
                            cadangan.
                        </li>
                    </ul>
                </div>
            </Panel>
        </div>
    );
}
