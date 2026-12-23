'use client';

import {
    Activity,
    AlertTriangle,
    ArrowRight,
    Bug,
    CheckCircle2,
    Copy,
    MessageSquareText,
    Package,
    Radar,
    RefreshCw,
    Send,
    ShieldAlert,
    Sparkles,
    TrendingUp,
    Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import {
    Area,
    CartesianGrid,
    ComposedChart,
    Line,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { VoiceDictationButton } from '@/components/ai/voice-dictation-button';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
    AiAlertRecord,
    AiRadarSnapshot,
    CityAlertStatus,
    PriorityActionItem,
} from '@/lib/ai/types';
import {
    acknowledgeAiAlertAction,
    applyAutoRoutingReassignAction,
    refreshRadarSnapshotAction,
    resolveAiAlertAction,
    sendExecutiveBriefingWaAction,
} from './actions';

const CITY_STATUS_STYLE: Record<CityAlertStatus, string> = {
    AMAN: 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46] dark:border-[#065f46] dark:bg-[#022c22] dark:text-[#6ee7b7]',
    WASPADA:
        'border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-[#92400e] dark:bg-[#451a03] dark:text-[#fcd34d]',
    SIAGA: 'border-[#fed7aa] bg-[#fff7ed] text-[#9a3412] dark:border-[#9a3412] dark:bg-[#431407] dark:text-[#fdba74]',
    'KLB / KRITIS':
        'border-[#fecdd3] bg-[#fff1f2] text-[#9f1239] dark:border-[#9f1239] dark:bg-[#4c0519] dark:text-[#fda4af]',
};

const SEV_STYLE: Record<string, string> = {
    CRITICAL:
        'border-[#fecdd3] bg-[#fff1f2] text-[#9f1239] dark:border-[#9f1239] dark:bg-[#4c0519] dark:text-[#fda4af]',
    HIGH: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-[#92400e] dark:bg-[#451a03] dark:text-[#fcd34d]',
    MEDIUM: 'border-[#bae6fd] bg-[#f0f9ff] text-[#075985] dark:border-[#075985] dark:bg-[#082f49] dark:text-[#7dd3fc]',
    LOW: 'border-[var(--border)] bg-[var(--raised)] text-[var(--muted)]',
};

const QUICK_QUESTIONS = [
    'Kelurahan mana paling rawan DBD?',
    'Bagaimana proyeksi tren DBD 2 minggu ke depan?',
    'Stok VAR, SABU, abate, atau insektisida mana yang mau habis?',
    'Ada laporan yang salah input atau perlu diperbaiki?',
    'Ada klaster rabies bulan ini?',
    'Ada fogging yang kasusnya muncul lagi?',
];

export function RadarAiWorkspace({
    snapshot,
    initialAlerts,
    priorities,
    isSuperAdmin,
    canSendWaBriefing,
    canReassignWilayah,
    initialTab,
}: {
    snapshot: AiRadarSnapshot;
    initialAlerts: AiAlertRecord[];
    priorities: PriorityActionItem[];
    isSuperAdmin: boolean;
    canSendWaBriefing: boolean;
    canReassignWilayah: boolean;
    initialTab?: string;
}) {
    const [alerts, setAlerts] = useState<AiAlertRecord[]>(initialAlerts);
    const [question, setQuestion] = useState('');
    const [qaLoading, setQaLoading] = useState(false);
    const [qaResult, setQaResult] = useState<{
        answer: string;
        bullets: string[];
        links: Array<{ label: string; href: string }>;
        durationMs: number;
    } | null>(null);
    const [isPending, startTransition] = useTransition();

    const activeAlerts = alerts.filter((a) => a.status !== 'RESOLVED');

    const chartData = snapshot.endemicChannels.DBD.weeks
        .slice(
            Math.max(0, snapshot.endemicChannels.DBD.currentEpiWeek - 10),
            snapshot.endemicChannels.DBD.currentEpiWeek,
        )
        .map((w) => ({
            label: `M${w.epiWeek}`,
            p50: w.p50,
            p75: w.p75,
            p90: w.p90,
            kasus: w.currentYearCount,
            proyeksi: null as number | null,
        }))
        .concat(
            snapshot.endemicChannels.DBD.forecastWeeks.map((fw) => ({
                label: fw.label,
                p50: 0,
                p75: 0,
                p90: 0,
                kasus: 0,
                proyeksi: fw.predicted,
            })),
        );

    const askLocalAi = async (rawQ: string) => {
        const clean = rawQ.trim();
        if (!clean) return;
        setQuestion(clean);
        setQaLoading(true);
        try {
            const res = await fetch('/api/ai/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: clean }),
            });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error ?? 'Gagal memproses pertanyaan.');
                return;
            }
            setQaResult({
                answer: data.answer,
                bullets: data.bullets ?? [],
                links: data.links ?? [],
                durationMs: data.durationMs ?? 0,
            });
        } catch {
            toast.error('Tidak dapat terhubung ke layanan Tanya Data lokal.');
        } finally {
            setQaLoading(false);
        }
    };

    const handleCopyBriefing = async () => {
        try {
            await navigator.clipboard.writeText(
                snapshot.executiveSummary.waBriefingText,
            );
            toast.success('Briefing WA berhasil disalin (0 PII).');
        } catch {
            toast.error('Gagal menyalin teks briefing.');
        }
    };

    const handleSendBriefing = () => {
        startTransition(async () => {
            const res = await sendExecutiveBriefingWaAction();
            if (!res.ok) toast.error(res.error);
            else toast.success('Briefing Radar AI dikirim ke WhatsApp Dinkes.');
        });
    };

    const handleRefresh = () => {
        startTransition(async () => {
            const res = await refreshRadarSnapshotAction();
            if (!res.ok) toast.error(res.error);
            else
                toast.success(
                    `Radar AI diperbarui (${res.sweepDurationMs} ms, ${res.alertsUpserted} alert baru).`,
                );
        });
    };

    const handleAlertAction = (
        id: string,
        next: 'ACKNOWLEDGED' | 'RESOLVED',
    ) => {
        startTransition(async () => {
            const res =
                next === 'ACKNOWLEDGED'
                    ? await acknowledgeAiAlertAction(id)
                    : await resolveAiAlertAction(id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setAlerts((prev) =>
                prev.map((a) => (a.id === id ? { ...a, status: next } : a)),
            );
            toast.success(
                next === 'ACKNOWLEDGED'
                    ? 'Alert dikonfirmasi diterima.'
                    : 'Alert ditandai selesai.',
            );
        });
    };

    const handleOneClickReassign = (
        s: AiRadarSnapshot['autoRoutingSuggestions'][number],
    ) => {
        if (!s.puskesmasId) {
            toast.error('Puskesmas tujuan belum terpetakan di master.');
            return;
        }
        startTransition(async () => {
            const res = await applyAutoRoutingReassignAction({
                reportId: s.reportId,
                kelurahan: s.kelurahan,
                kecamatan: s.kecamatan,
                puskesmasId: s.puskesmasId!,
            });
            if (!res.ok) toast.error(res.error);
            else toast.success(`Laporan ${s.reportNumber} berhasil didisposisikan ke ${s.puskesmasName}.`);
        });
    };

    const defaultTab =
        initialTab === 'koreksi'
            ? 'koreksi'
            : initialTab === 'logistik'
              ? 'logistik'
              : initialTab === 'keamanan' && isSuperAdmin
                ? 'keamanan'
                : 'ringkasan';

    return (
        <div className="space-y-5">
            {/* Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                    <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold ${CITY_STATUS_STYLE[snapshot.cityStatus]}`}
                    >
                        <Radar className="size-3.5" />
                        Status: {snapshot.cityStatus}
                    </span>
                    <span className="font-mono text-[12px] text-[var(--muted)] tabular-nums">
                        {activeAlerts.length} alert aktif ·{' '}
                        {snapshot.criticalAlertCount} kritis · sweep{' '}
                        {snapshot.sweepDurationMs} ms
                    </span>
                    <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            snapshot.webhookHealth.healthy
                                ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]'
                                : 'border-[#fecdd3] bg-[#fff1f2] text-[#9f1239]'
                        }`}
                    >
                        {snapshot.webhookHealth.healthy ? (
                            <CheckCircle2 className="size-3" />
                        ) : (
                            <AlertTriangle className="size-3" />
                        )}
                        Webhook OpenWA:{' '}
                        {snapshot.webhookHealth.healthy
                            ? 'Sehat'
                            : 'Perlu Dicek'}
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[var(--faint)] tabular-nums">
                        Update:{' '}
                        {new Date(snapshot.generatedAt).toLocaleString('id-ID')}
                    </span>
                    {canSendWaBriefing && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleRefresh}
                            disabled={isPending}
                        >
                            <RefreshCw
                                className={`mr-1.5 size-3.5 ${isPending ? 'animate-spin' : ''}`}
                            />
                            Pindai Ulang
                        </Button>
                    )}
                </div>
            </div>

            {!snapshot.webhookHealth.healthy &&
                snapshot.webhookHealth.warnings.length > 0 && (
                    <div className="rounded-[var(--radius-card)] border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-[13px] text-[#9f1239] dark:border-[#9f1239] dark:bg-[#4c0519]/40 dark:text-[#fda4af]">
                        <p className="font-semibold">
                            Peringatan Kesehatan Webhook OpenWA:
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12px]">
                            {snapshot.webhookHealth.warnings.map((w) => (
                                <li key={w}>{w}</li>
                            ))}
                        </ul>
                    </div>
                )}

            <Tabs defaultValue={defaultTab}>
                <TabsList className="flex-wrap">
                    <TabsTrigger value="ringkasan">
                        Ringkasan &amp; Risiko
                    </TabsTrigger>
                    <TabsTrigger value="koreksi">
                        Kesalahan Input &amp; Koreksi (
                        {snapshot.inputErrorFindings.length})
                    </TabsTrigger>
                    <TabsTrigger value="logistik">
                        Logistik Vektor &amp; Jentik
                    </TabsTrigger>
                    <TabsTrigger value="alerts">
                        Semua Alert ({activeAlerts.length})
                    </TabsTrigger>
                    {isSuperAdmin && (
                        <TabsTrigger value="keamanan">
                            Keamanan PII ({snapshot.securityAnomalies.length})
                        </TabsTrigger>
                    )}
                </TabsList>

                {/* TAB 1: Ringkasan, Prioritas, Tanya Data, Endemic Channel, Risk Score */}
                <TabsContent value="ringkasan" className="space-y-5 pt-4">
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                        {/* Executive NLG Summary */}
                        <Panel className="space-y-3 p-5 lg:col-span-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                    <Sparkles className="size-4 text-[var(--accent)]" />
                                    Ringkasan Eksekutif AI (0 PII)
                                </h2>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleCopyBriefing}
                                    >
                                        <Copy className="mr-1.5 size-3.5" />
                                        Salin Briefing WA
                                    </Button>
                                    {canSendWaBriefing && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleSendBriefing}
                                            disabled={isPending}
                                        >
                                            <Send className="mr-1.5 size-3.5" />
                                            Kirim ke WA
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <p className="text-[14px] font-medium text-[var(--text)]">
                                {snapshot.executiveSummary.headline}
                            </p>
                            <div className="space-y-1.5 text-[13px] leading-relaxed text-[var(--muted)]">
                                {snapshot.executiveSummary.paragraphs.map(
                                    (p, i) => (
                                        <p key={i}>{p}</p>
                                    ),
                                )}
                            </div>
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3">
                                <p className="mb-1.5 text-[12px] font-semibold text-[var(--text)]">
                                    Rekomendasi Aksi 24–72 Jam
                                </p>
                                <ol className="list-decimal space-y-1 pl-5 text-[12.5px] text-[var(--muted)]">
                                    {snapshot.executiveSummary.recommendations24to72h.map(
                                        (r, i) => (
                                            <li key={i}>{r}</li>
                                        ),
                                    )}
                                </ol>
                            </div>
                        </Panel>

                        {/* Top 5 Prioritas Aksi Role */}
                        <Panel className="space-y-3 p-5">
                            <h2 className="text-[15px] font-semibold text-[var(--text)]">
                                Top 5 Prioritas Aksi Hari Ini
                            </h2>
                            {priorities.length === 0 ? (
                                <p className="text-[13px] text-[var(--muted)]">
                                    Tidak ada tindakan mendesak pada peran Anda
                                    saat ini.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {priorities.map((p) => (
                                        <Link
                                            key={p.id}
                                            href={p.href}
                                            className="group block rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3 transition hover:border-[var(--accent)] hover:bg-[var(--active)]"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="text-[12.5px] font-medium text-[var(--text)]">
                                                    {p.rank}. {p.title}
                                                </span>
                                                <span
                                                    className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${SEV_STYLE[p.severity] ?? SEV_STYLE.LOW}`}
                                                >
                                                    {p.severity}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                                                {p.subtitle}
                                            </p>
                                            <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                                                {p.ctaLabel}
                                                <ArrowRight className="size-3 transition group-hover:translate-x-0.5" />
                                            </span>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </Panel>
                    </div>

                    {/* Tanya Data VEKTORIS */}
                    <Panel className="space-y-3 p-5">
                        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                            <MessageSquareText className="size-4 text-[var(--accent)]" />
                            Tanya Data VEKTORIS (Lokal · &lt;10 ms · 0 PII)
                        </h2>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                void askLocalAi(question);
                            }}
                            className="flex flex-wrap gap-2"
                        >
                            <Input
                                value={question}
                                onChange={(e) => setQuestion(e.target.value)}
                                placeholder="Contoh: Kelurahan mana paling rawan DBD?"
                                className="min-w-[240px] flex-1"
                            />
                            <VoiceDictationButton
                                label="Dikte Pertanyaan"
                                onTranscript={(text) => {
                                    setQuestion(text);
                                    void askLocalAi(text);
                                }}
                            />
                            <Button type="submit" disabled={qaLoading}>
                                {qaLoading ? 'Mencari…' : 'Tanya'}
                            </Button>
                        </form>
                        <div className="flex flex-wrap gap-1.5">
                            {QUICK_QUESTIONS.map((q) => (
                                <button
                                    key={q}
                                    type="button"
                                    onClick={() => void askLocalAi(q)}
                                    className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-1 text-[11.5px] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
                                >
                                    {q}
                                </button>
                            ))}
                        </div>
                        {qaResult && (
                            <div className="rounded-[var(--radius-control)] border border-[var(--accent)]/30 bg-[var(--active)] p-3.5 text-[13px]">
                                <div className="flex items-start justify-between gap-2">
                                    <p className="font-medium text-[var(--text)]">
                                        {qaResult.answer}
                                    </p>
                                    <span className="shrink-0 font-mono text-[10px] text-[var(--muted)] tabular-nums">
                                        {qaResult.durationMs} ms
                                    </span>
                                </div>
                                {qaResult.bullets.length > 0 && (
                                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[12.5px] text-[var(--muted)]">
                                        {qaResult.bullets.map((b, i) => (
                                            <li key={i}>{b}</li>
                                        ))}
                                    </ul>
                                )}
                                {qaResult.links.length > 0 && (
                                    <div className="mt-2.5 flex flex-wrap gap-2">
                                        {qaResult.links.map((lnk) => (
                                            <Link
                                                key={lnk.href}
                                                href={lnk.href}
                                                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--control)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text)] hover:bg-[var(--raised)]"
                                            >
                                                {lnk.label}
                                                <ArrowRight className="size-3" />
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </Panel>

                    {/* Endemic Channel & Kelurahan Risk */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <Panel className="space-y-3 p-5">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                    <TrendingUp className="size-4 text-[var(--accent)]" />
                                    Endemic Channel DBD &amp; Proyeksi 4 Mgg
                                </h2>
                                <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                                    {snapshot.endemicChannels.DBD.direction} ·{' '}
                                    {snapshot.endemicChannels.DBD.endemicZone}
                                </span>
                            </div>
                            <div className="h-60 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={chartData}>
                                        <CartesianGrid
                                            strokeDasharray="3 3"
                                            stroke="var(--border)"
                                        />
                                        <XAxis
                                            dataKey="label"
                                            tick={{ fontSize: 11 }}
                                        />
                                        <YAxis tick={{ fontSize: 11 }} />
                                        <Tooltip />
                                        <Area
                                            type="monotone"
                                            dataKey="p90"
                                            fill="#fecdd3"
                                            stroke="#e11d48"
                                            fillOpacity={0.25}
                                            name="Ambang P90"
                                        />
                                        <Area
                                            type="monotone"
                                            dataKey="p75"
                                            fill="#fde68a"
                                            stroke="#d97706"
                                            fillOpacity={0.25}
                                            name="Ambang P75"
                                        />
                                        <Line
                                            type="monotone"
                                            dataKey="kasus"
                                            stroke="#0d9488"
                                            strokeWidth={2.5}
                                            name="Kasus Aktual"
                                        />
                                        <Line
                                            type="monotone"
                                            dataKey="proyeksi"
                                            stroke="#0284c7"
                                            strokeDasharray="5 5"
                                            strokeWidth={2.5}
                                            connectNulls
                                            name="Proyeksi Holt"
                                        />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        </Panel>

                        <Panel className="space-y-3 p-5">
                            <h2 className="text-[15px] font-semibold text-[var(--text)]">
                                Skor Risiko Kelurahan (0–100 · Explainable)
                            </h2>
                            {snapshot.kelurahanRisks.length === 0 ? (
                                <p className="text-[13px] text-[var(--muted)]">
                                    Belum ada data risiko kelurahan di lingkup
                                    akses Anda.
                                </p>
                            ) : (
                                <div className="max-h-60 overflow-y-auto">
                                    <table className="ledger w-full text-left text-[12.5px]">
                                        <thead>
                                            <tr>
                                                <th className="px-2 py-2">
                                                    Kelurahan
                                                </th>
                                                <th className="px-2 py-2 text-right">
                                                    Skor
                                                </th>
                                                <th className="px-2 py-2 text-right">
                                                    14h
                                                </th>
                                                <th className="px-2 py-2 text-right">
                                                    ABJ
                                                </th>
                                                <th className="px-2 py-2">
                                                    EARS
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {snapshot.kelurahanRisks
                                                .slice(0, 15)
                                                .map((k) => (
                                                    <tr
                                                        key={`${k.kelurahan}-${k.program}`}
                                                        title={k.factors
                                                            .map(
                                                                (f) =>
                                                                    `${f.label} (+${f.points})`,
                                                            )
                                                            .join(' · ')}
                                                    >
                                                        <td className="px-2 py-2 font-medium">
                                                            {k.kelurahan}
                                                        </td>
                                                        <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                                                            {k.score}
                                                        </td>
                                                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                                                            {k.cases14d}
                                                        </td>
                                                        <td className="px-2 py-2 text-right font-mono tabular-nums">
                                                            {k.latestAbj !==
                                                            null
                                                                ? `${k.latestAbj.toFixed(1)}%`
                                                                : '-'}
                                                        </td>
                                                        <td className="px-2 py-2 font-mono text-[11px]">
                                                            {k.ears.level}
                                                        </td>
                                                    </tr>
                                                ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Panel>
                    </div>
                </TabsContent>

                {/* TAB 2: Kesalahan Input, Skor Kualitas Faskes & 1-Klik Auto-Routing */}
                <TabsContent value="koreksi" className="space-y-5 pt-4">
                    {snapshot.autoRoutingSuggestions.length > 0 && (
                        <Panel className="space-y-3 p-5">
                            <h2 className="text-[15px] font-semibold text-[var(--text)]">
                                Saran Auto-Routing &amp; Disposisi 1-Klik
                            </h2>
                            <div className="space-y-2.5">
                                {snapshot.autoRoutingSuggestions.map((s) => (
                                    <div
                                        key={s.reportId}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3"
                                    >
                                        <div className="space-y-0.5 text-[12.5px]">
                                            <p className="font-medium text-[var(--text)]">
                                                {s.reportNumber} →{' '}
                                                {s.puskesmasName ?? s.kelurahan}{' '}
                                                <span className="font-mono text-[11px] text-[var(--accent)]">
                                                    ({s.confidencePercent}% yakin)
                                                </span>
                                            </p>
                                            <p className="text-[11.5px] text-[var(--muted)]">
                                                {s.reasons.join(' · ')}
                                            </p>
                                        </div>
                                        {canReassignWilayah && s.puskesmasId && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isPending}
                                                onClick={() =>
                                                    handleOneClickReassign(s)
                                                }
                                            >
                                                Disposisi ke{' '}
                                                {s.puskesmasName ?? 'Puskesmas'}
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    )}

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                        <Panel className="space-y-3 p-5 lg:col-span-2">
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                <Wrench className="size-4 text-[var(--accent)]" />
                                Antrean Kesalahan Input (Auto-Resolve)
                            </h2>
                            {snapshot.inputErrorFindings.length === 0 ? (
                                <p className="text-[13px] text-[var(--muted)]">
                                    Bersih — tidak ada laporan dengan anomali
                                    input menunggu koreksi.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {snapshot.inputErrorFindings.map((e) => (
                                        <div
                                            key={`${e.entityType}-${e.entityId}`}
                                            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3"
                                        >
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-[12px] font-semibold text-[var(--text)]">
                                                        {e.reportNumber}
                                                    </span>
                                                    <span
                                                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${SEV_STYLE[e.severity]}`}
                                                    >
                                                        {e.program}
                                                    </span>
                                                </div>
                                                <p className="text-[12.5px] text-[var(--muted)]">
                                                    {e.summary}
                                                </p>
                                            </div>
                                            <Button
                                                asChild
                                                variant="outline"
                                                size="sm"
                                            >
                                                <Link href={e.editPath}>
                                                    Buka &amp; Perbaiki
                                                </Link>
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Panel>

                        <Panel className="space-y-3 p-5">
                            <h2 className="text-[15px] font-semibold text-[var(--text)]">
                                Skor Kualitas Input Faskes
                            </h2>
                            {snapshot.facilityQualityScores.length === 0 ? (
                                <p className="text-[13px] text-[var(--muted)]">
                                    Belum ada data skor faskes.
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {snapshot.facilityQualityScores
                                        .slice(0, 10)
                                        .map((f) => (
                                            <div
                                                key={f.institutionId}
                                                className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-3 py-2 text-[12.5px]"
                                            >
                                                <div className="min-w-0 pr-2">
                                                    <p className="truncate font-medium text-[var(--text)]">
                                                        {f.institutionName}
                                                    </p>
                                                    <p className="text-[11px] text-[var(--muted)] tabular-nums">
                                                        {f.errorCount} error ·{' '}
                                                        {f.wrongDataRejections}{' '}
                                                        tolak data
                                                    </p>
                                                </div>
                                                <span className="font-mono text-[14px] font-semibold text-[var(--text)] tabular-nums">
                                                    {f.score}
                                                </span>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </Panel>
                    </div>
                </TabsContent>

                {/* TAB 3: Logistik Vektor, Stok Serum & Intelijen Sarang Jentik ABJ */}
                <TabsContent value="logistik" className="space-y-5 pt-4">
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <Panel className="space-y-3 p-5">
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                <Package className="size-4 text-[var(--accent)]" />
                                Logistik Vektor &amp; Proyeksi Anggaran Fogging
                            </h2>
                            <p className="text-[12.5px] text-[var(--muted)]">
                                {snapshot.vectorLogistics.summary}
                            </p>
                            <div className="grid grid-cols-3 gap-2 text-center">
                                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-2.5">
                                    <p className="text-[11px] text-[var(--muted)]">
                                        Est. Abate 30h
                                    </p>
                                    <p className="font-mono text-[15px] font-semibold tabular-nums">
                                        {
                                            snapshot.vectorLogistics
                                                .estimatedMonthlyAbateKg
                                        }{' '}
                                        kg
                                    </p>
                                </div>
                                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-2.5">
                                    <p className="text-[11px] text-[var(--muted)]">
                                        Est. Insektisida
                                    </p>
                                    <p className="font-mono text-[15px] font-semibold tabular-nums">
                                        {
                                            snapshot.vectorLogistics
                                                .estimatedMonthlyInsecticideLiter
                                        }{' '}
                                        L
                                    </p>
                                </div>
                                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-2.5">
                                    <p className="text-[11px] text-[var(--muted)]">
                                        Est. Anggaran
                                    </p>
                                    <p className="font-mono text-[13px] font-semibold tabular-nums">
                                        Rp{' '}
                                        {snapshot.vectorLogistics.estimatedNextMonthBudgetIdr.toLocaleString(
                                            'id-ID',
                                        )}
                                    </p>
                                </div>
                            </div>
                            {snapshot.stockReallocations.length > 0 && (
                                <div className="space-y-1.5 border-t border-[var(--rule)] pt-3">
                                    <p className="text-[12px] font-semibold text-[var(--text)]">
                                        Saran Realokasi VAR/SAR/SABU
                                    </p>
                                    {snapshot.stockReallocations.map((r, i) => (
                                        <p
                                            key={i}
                                            className="text-[12px] text-[var(--muted)]"
                                        >
                                            • {r.reason}
                                        </p>
                                    ))}
                                </div>
                            )}
                        </Panel>

                        <Panel className="space-y-3 p-5">
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                <Bug className="size-4 text-[var(--accent)]" />
                                Intelijen Sarang Jentik Dominan (ABJ)
                            </h2>
                            {snapshot.containerIntel.length === 0 ? (
                                <p className="text-[13px] text-[var(--muted)]">
                                    Belum ada rincian kontainer positif ABJ pada
                                    periode ini.
                                </p>
                            ) : (
                                <div className="max-h-72 space-y-2.5 overflow-y-auto">
                                    {snapshot.containerIntel.map((c) => (
                                        <div
                                            key={c.kelurahan}
                                            className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3 text-[12.5px]"
                                        >
                                            <p className="font-semibold text-[var(--text)]">
                                                Kel. {c.kelurahan}
                                            </p>
                                            <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                                                {c.topContainers
                                                    .map(
                                                        (t) =>
                                                            `${t.label} (${t.sharePercent}%, ${t.location})`,
                                                    )
                                                    .join(' · ')}
                                            </p>
                                            <p className="mt-1 text-[11.5px] text-[var(--accent)]">
                                                {c.psnAdvice}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Panel>
                    </div>
                </TabsContent>

                {/* TAB 4: Daftar Alert Aktif (Acknowledge / Resolve) */}
                <TabsContent value="alerts" className="space-y-3 pt-4">
                    <Panel className="p-5">
                        {activeAlerts.length === 0 ? (
                            <p className="py-6 text-center text-[13px] text-[var(--muted)]">
                                Tidak ada peringatan AI aktif saat ini.
                            </p>
                        ) : (
                            <div className="space-y-2.5">
                                {activeAlerts.map((a) => (
                                    <div
                                        key={a.id}
                                        className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3.5"
                                    >
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${SEV_STYLE[a.severity] ?? SEV_STYLE.LOW}`}
                                                >
                                                    {a.severity}
                                                </span>
                                                <span className="font-mono text-[11px] text-[var(--muted)]">
                                                    #{a.shortCode} · {a.program}{' '}
                                                    · {a.status}
                                                </span>
                                            </div>
                                            <p className="text-[13.5px] font-medium text-[var(--text)]">
                                                {a.title}
                                            </p>
                                            <p className="text-[12.5px] text-[var(--muted)]">
                                                {a.summary}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {a.status === 'ACTIVE' && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isPending}
                                                    onClick={() =>
                                                        handleAlertAction(
                                                            a.id,
                                                            'ACKNOWLEDGED',
                                                        )
                                                    }
                                                >
                                                    ACK
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isPending}
                                                onClick={() =>
                                                    handleAlertAction(
                                                        a.id,
                                                        'RESOLVED',
                                                    )
                                                }
                                            >
                                                Selesai
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Panel>
                </TabsContent>

                {/* TAB 5: Security Anomaly (Strictly Super Admin) */}
                {isSuperAdmin && (
                    <TabsContent value="keamanan" className="space-y-3 pt-4">
                        <Panel className="space-y-3 p-5">
                            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text)]">
                                <ShieldAlert className="size-4 text-[#e11d48]" />
                                Security Behavior Guard (Khusus Super Admin)
                            </h2>
                            {snapshot.securityAnomalies.length === 0 ? (
                                <p className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                                    <Activity className="size-4 text-[#059669]" />
                                    Tidak terdeteksi anomali akses PII massal
                                    atau percobaan PIN gagal.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {snapshot.securityAnomalies.map((sec) => (
                                        <div
                                            key={sec.id}
                                            className="rounded-[var(--radius-control)] border border-[#fecdd3] bg-[#fff1f2] p-3 text-[12.5px] text-[#9f1239] dark:border-[#9f1239] dark:bg-[#4c0519]/40 dark:text-[#fda4af]"
                                        >
                                            <p className="font-semibold">
                                                [{sec.severity}] {sec.title}
                                            </p>
                                            <p className="mt-0.5">
                                                {sec.detail}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Panel>
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}
