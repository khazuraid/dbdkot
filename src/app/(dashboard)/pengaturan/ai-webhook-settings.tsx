'use client';

import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Plus,
    RefreshCw,
    Send,
    Trash2,
    Webhook,
} from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { AiAlertCategory } from '@/lib/ai/types';
import type { AiWebhookEndpointView } from '@/lib/domain/ai-webhook';
import {
    createAiWebhookAction,
    deleteAiWebhookAction,
    testAiWebhookAction,
    toggleOrResetAiWebhookAction,
} from './actions';

const WEBHOOK_CATEGORIES: ReadonlyArray<{ id: AiAlertCategory; label: string }> = [
    { id: 'KLB_ANOMALY', label: 'Anomali KLB' },
    { id: 'CLUSTER_MULTI', label: 'Klaster 4 Modul' },
    { id: 'STOCK_CRITICAL', label: 'Stok Kritis VAR/SAR/SABU' },
    { id: 'LOGISTICS_LOW', label: 'Logistik Vektor' },
    { id: 'MULTI_HAZARD', label: 'Multi-Hazard' },
    { id: 'FOGGING_REBOUND', label: 'Rebound Fogging' },
    { id: 'VAR_DROPOUT', label: 'Risiko Putus VAR' },
    { id: 'CROSS_BORDER_SURGE', label: 'Lonjakan Perbatasan' },
    { id: 'SLA_RISK', label: 'Risiko SLA' },
    { id: 'SILENT_FACILITY', label: 'Silent Area' },
    { id: 'DATA_QUALITY', label: 'Kualitas Data' },
    { id: 'INPUT_DATA_ERROR', label: 'Kesalahan Input' },
];

export function AiWebhookSettings({
    initialEndpoints = [],
}: {
    initialEndpoints?: AiWebhookEndpointView[];
}) {
    const [endpoints, setEndpoints] =
        useState<AiWebhookEndpointView[]>(initialEndpoints);
    const [name, setName] = useState('');
    const [url, setUrl] = useState('');
    const [secret, setSecret] = useState('');
    const [minSeverity, setMinSeverity] = useState<
        'MEDIUM' | 'HIGH' | 'CRITICAL'
    >('HIGH');
    const [selectedEvents, setSelectedEvents] = useState<AiAlertCategory[]>([
        'KLB_ANOMALY',
        'CLUSTER_MULTI',
        'STOCK_CRITICAL',
    ]);
    const [nowMs] = useState(() => Date.now());
    const [isPending, startTransition] = useTransition();

    const toggleEvent = (cat: AiAlertCategory) => {
        setSelectedEvents((prev) =>
            prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
        );
    };

    const handleCreate = (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || !url.trim()) {
            toast.error('Nama dan URL endpoint webhook wajib diisi.');
            return;
        }
        startTransition(async () => {
            const res = await createAiWebhookAction({
                name: name.trim(),
                url: url.trim(),
                secret: secret.trim(),
                events: selectedEvents,
                minSeverity,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setEndpoints((prev) => [res.endpoint, ...prev]);
            setName('');
            setUrl('');
            setSecret('');
            toast.success('Endpoint webhook AI berhasil ditambahkan.');
        });
    };

    const handleTest = (id: string) => {
        startTransition(async () => {
            const res = await testAiWebhookAction(id);
            if (res.delivery.ok) {
                toast.success(
                    `Test Ping berhasil (HTTP ${res.delivery.statusCode}, ${res.delivery.durationMs} ms).`,
                );
            } else {
                toast.error(
                    `Test Ping gagal: ${res.delivery.error ?? 'Unknown error'}`,
                );
            }
            setEndpoints((prev) =>
                prev.map((ep) =>
                    ep.id === id
                        ? {
                              ...ep,
                              lastDeliveryAt: res.delivery.at,
                              lastStatusCode: res.delivery.statusCode,
                              consecutiveFailures: res.delivery.ok
                                  ? 0
                                  : ep.consecutiveFailures + 1,
                              recentDeliveries: [
                                  res.delivery,
                                  ...ep.recentDeliveries,
                              ].slice(0, 20),
                          }
                        : ep,
                ),
            );
        });
    };

    const handleToggle = (ep: AiWebhookEndpointView, isActive: boolean) => {
        startTransition(async () => {
            const res = await toggleOrResetAiWebhookAction({
                id: ep.id,
                isActive,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setEndpoints((prev) =>
                prev.map((x) => (x.id === ep.id ? res.endpoint : x)),
            );
            toast.success(
                isActive ? 'Webhook diaktifkan.' : 'Webhook dinonaktifkan.',
            );
        });
    };

    const handleResetCircuit = (ep: AiWebhookEndpointView) => {
        startTransition(async () => {
            const res = await toggleOrResetAiWebhookAction({
                id: ep.id,
                resetCircuitBreaker: true,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setEndpoints((prev) =>
                prev.map((x) => (x.id === ep.id ? res.endpoint : x)),
            );
            toast.success('Circuit breaker direset.');
        });
    };

    const handleDelete = (id: string) => {
        startTransition(async () => {
            const res = await deleteAiWebhookAction(id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setEndpoints((prev) => prev.filter((x) => x.id !== id));
            toast.success('Endpoint webhook dihapus.');
        });
    };

    return (
        <Panel className="space-y-5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                        <Webhook className="size-4 text-[var(--accent)]" />
                        Webhook AI &amp; Integrasi (Outbound Signed)
                    </h3>
                    <p className="mt-1 text-[13px] text-[var(--muted)]">
                        Kirim peringatan VEKTORIS Radar AI (100% Zero PII) ke
                        Dashboard Pemda, n8n, atau bot Telegram. Maksimal 5
                        endpoint aktif dengan tanda tangan{' '}
                        <code className="rounded bg-[var(--raised)] px-1 py-0.5 font-mono text-[11px]">
                            X-Vektoris-Signature
                        </code>{' '}
                        (HMAC-SHA256) &amp; proteksi SSRF.
                    </p>
                </div>
                <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    {endpoints.filter((e) => e.isActive).length} / 5 aktif
                </span>
            </div>

            <form
                onSubmit={handleCreate}
                className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-4"
            >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="ai-wh-name" className="text-[12px]">
                            Nama Integrasi
                        </Label>
                        <Input
                            id="ai-wh-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Dashboard Command Center"
                        />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                        <Label htmlFor="ai-wh-url" className="text-[12px]">
                            URL Endpoint (HTTPS)
                        </Label>
                        <Input
                            id="ai-wh-url"
                            type="url"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="https://pemda.example.go.id/hook"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="ai-wh-secret" className="text-[12px]">
                            Secret HMAC (opsional)
                        </Label>
                        <Input
                            id="ai-wh-secret"
                            type="password"
                            value={secret}
                            onChange={(e) => setSecret(e.target.value)}
                            placeholder="Otomatis acak jika kosong"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="ai-wh-sev" className="text-[12px]">
                            Severitas Minimum
                        </Label>
                        <select
                            id="ai-wh-sev"
                            value={minSeverity}
                            onChange={(e) =>
                                setMinSeverity(
                                    e.target.value as
                                        | 'MEDIUM'
                                        | 'HIGH'
                                        | 'CRITICAL',
                                )
                            }
                            className="h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 text-[13px] text-[var(--text)]"
                        >
                            <option value="MEDIUM">MEDIUM ke atas</option>
                            <option value="HIGH">HIGH ke atas</option>
                            <option value="CRITICAL">CRITICAL saja</option>
                        </select>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <span className="text-[12px] font-medium text-[var(--muted)]">
                        Filter Kategori Alert (kosong = semua kategori)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                        {WEBHOOK_CATEGORIES.map((cat) => {
                            const active = selectedEvents.includes(cat.id);
                            return (
                                <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() => toggleEvent(cat.id)}
                                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                                        active
                                            ? 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--raised)]'
                                    }`}
                                >
                                    {cat.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="flex justify-end">
                    <Button type="submit" disabled={isPending} size="sm">
                        <Plus className="mr-1.5 size-3.5" />
                        Tambah Endpoint Webhook
                    </Button>
                </div>
            </form>

            {endpoints.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-[var(--muted)]">
                    Belum ada endpoint webhook AI eksternal yang dikonfigurasi.
                </p>
            ) : (
                <div className="space-y-3">
                    {endpoints.map((ep) => {
                        const paused =
                            ep.pausedUntil &&
                            new Date(ep.pausedUntil).getTime() > nowMs;
                        return (
                            <div
                                key={ep.id}
                                className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium text-[var(--text)]">
                                                {ep.name}
                                            </span>
                                            <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[10px] text-[var(--muted)]">
                                                ≥ {ep.minSeverity}
                                            </span>
                                            {paused ? (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-[#fecdd3] bg-[#fff1f2] px-2 py-0.5 text-[10px] font-medium text-[#9f1239]">
                                                    <AlertTriangle className="size-3" />
                                                    Dijeda otomatis (5× gagal)
                                                </span>
                                            ) : ep.isActive ? (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2 py-0.5 text-[10px] font-medium text-[#065f46]">
                                                    <CheckCircle2 className="size-3" />
                                                    Aktif
                                                </span>
                                            ) : null}
                                        </div>
                                        <p className="truncate font-mono text-[12px] text-[var(--muted)]">
                                            {ep.url}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Switch
                                            checked={ep.isActive}
                                            onCheckedChange={(v) =>
                                                handleToggle(ep, v)
                                            }
                                            disabled={isPending}
                                            aria-label={`Aktifkan ${ep.name}`}
                                        />
                                        {paused && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={isPending}
                                                onClick={() =>
                                                    handleResetCircuit(ep)
                                                }
                                            >
                                                <RefreshCw className="mr-1 size-3.5" />
                                                Reset
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={isPending}
                                            onClick={() => handleTest(ep.id)}
                                        >
                                            <Send className="mr-1 size-3.5" />
                                            Uji Webhook
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={isPending}
                                            onClick={() => handleDelete(ep.id)}
                                            aria-label={`Hapus ${ep.name}`}
                                        >
                                            <Trash2 className="size-3.5 text-[#e11d48]" />
                                        </Button>
                                    </div>
                                </div>

                                {ep.recentDeliveries.length > 0 && (
                                    <div className="border-t border-[var(--rule)] pt-2">
                                        <p className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
                                            <Activity className="size-3" />
                                            Riwayat Pengiriman Terakhir (maks 20)
                                        </p>
                                        <div className="max-h-36 overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--ground)]">
                                            <table className="w-full text-left text-[11px]">
                                                <tbody className="divide-y divide-[var(--rule)]">
                                                    {ep.recentDeliveries
                                                        .slice(0, 8)
                                                        .map((d) => (
                                                            <tr
                                                                key={
                                                                    d.deliveryId
                                                                }
                                                            >
                                                                <td className="px-2 py-1 font-mono text-[var(--muted)] tabular-nums">
                                                                    {new Date(
                                                                        d.at,
                                                                    ).toLocaleString(
                                                                        'id-ID',
                                                                    )}
                                                                </td>
                                                                <td className="px-2 py-1 font-mono">
                                                                    {d.event}
                                                                </td>
                                                                <td className="px-2 py-1 font-mono tabular-nums">
                                                                    {d.ok ? (
                                                                        <span className="text-[#059669]">
                                                                            HTTP{' '}
                                                                            {
                                                                                d.statusCode
                                                                            }{' '}
                                                                            (
                                                                            {
                                                                                d.durationMs
                                                                            }
                                                                            ms)
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-[#e11d48]">
                                                                            {d.error ??
                                                                                `HTTP ${d.statusCode ?? '-'}`}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </Panel>
    );
}
