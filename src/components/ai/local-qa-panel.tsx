'use client';

import {
    Activity,
    ArrowRight,
    ArrowUpRight,
    Bug,
    Check,
    Copy,
    Flame,
    Loader2,
    Package,
    RotateCcw,
    Search,
    SendHorizontal,
    ShieldCheck,
    Sparkles,
    TrendingUp,
    Wrench,
    X,
    Zap,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type ComponentType } from 'react';
import { toast } from 'sonner';
import { VoiceDictationButton } from '@/components/ai/voice-dictation-button';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import type { LocalQaItem } from '@/lib/ai/local-qa';

type QaLink = { label: string; href: string };

type QaExchange = {
    id: string;
    question: string;
    intent: string;
    answer: string;
    bullets: string[];
    items?: LocalQaItem[];
    links: QaLink[];
    durationMs: number;
};

type QuickPrompt = {
    category: string;
    question: string;
    icon: ComponentType<{ className?: string }>;
};

const QUICK_PROMPTS: QuickPrompt[] = [
    {
        category: 'Risiko Wilayah',
        question: 'Kelurahan mana paling rawan DBD?',
        icon: Flame,
    },
    {
        category: 'Proyeksi Tren',
        question: 'Bagaimana proyeksi tren DBD 2 minggu ke depan?',
        icon: TrendingUp,
    },
    {
        category: 'Stok & Logistik',
        question: 'Stok VAR, SABU, abate, atau insektisida mana yang mau habis?',
        icon: Package,
    },
    {
        category: 'Kualitas Input',
        question: 'Ada laporan yang salah input atau perlu diperbaiki?',
        icon: Wrench,
    },
    {
        category: 'Klaster Zoonosis',
        question: 'Ada klaster rabies bulan ini?',
        icon: Bug,
    },
    {
        category: 'Evaluasi Fogging',
        question: 'Ada fogging yang kasusnya muncul lagi?',
        icon: Activity,
    },
];

const INTENT_LABEL: Record<string, string> = {
    TOP_RISK: 'Risiko Wilayah',
    TREND_FORECAST: 'Proyeksi Tren',
    STOCK_AND_LOGISTICS: 'Stok & Logistik',
    INPUT_ERROR: 'Kualitas Input',
    FACILITY_QUALITY: 'Kualitas Faskes',
    CONTAINER_BREEDING: 'Sarang Jentik',
    FOGGING_REBOUND: 'Evaluasi Fogging',
    VAR_DROPOUT: 'Drop-Out VAR',
    SLA_RISK: 'Risiko SLA',
    CLUSTERS: 'Klaster Aktif',
    SECURITY_ANOMALY: 'Keamanan PII',
    SECURITY_RESTRICTED: 'Akses Terbatas',
    SUMMARY: 'Ringkasan',
    HELP: 'Panduan',
};

const MAX_HISTORY = 6;

export function LocalQaPanel({
    onSelectTab,
}: {
    onSelectTab?: (tab: string) => void;
}) {
    const [question, setQuestion] = useState('');
    const [loading, setLoading] = useState(false);
    const [history, setHistory] = useState<QaExchange[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const activeExchange =
        history.find((item) => item.id === activeId) ?? history[0] ?? null;

    const askLocalAi = async (rawQ: string) => {
        const clean = rawQ.trim();
        if (!clean || loading) return;
        setQuestion(clean);
        setLoading(true);
        try {
            const res = await fetch('/api/ai/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ question: clean }),
            });
            const data = (await res.json()) as {
                error?: string;
                intent?: string;
                answer?: string;
                bullets?: string[];
                items?: LocalQaItem[];
                links?: QaLink[];
                durationMs?: number;
            };
            if (!res.ok) {
                toast.error(data.error ?? 'Gagal memproses pertanyaan.');
                return;
            }
            const id = `qa-${Date.now()}-${history.length}`;
            const exchange: QaExchange = {
                id,
                question: clean,
                intent: data.intent ?? 'SUMMARY',
                answer: data.answer ?? '',
                bullets: data.bullets ?? [],
                items: data.items,
                links: data.links ?? [],
                durationMs: data.durationMs ?? 0,
            };
            setHistory((prev) => [exchange, ...prev].slice(0, MAX_HISTORY));
            setActiveId(id);
        } catch {
            toast.error('Tidak dapat terhubung ke layanan Tanya Data lokal.');
        } finally {
            setLoading(false);
        }
    };

    const handleCopyAnswer = async (item: QaExchange) => {
        const lines = [
            `Pertanyaan: ${item.question}`,
            item.answer,
            ...item.bullets.map((b, i) => `${i + 1}. ${b}`),
        ];
        try {
            await navigator.clipboard.writeText(lines.join('\n'));
            setCopiedId(item.id);
            toast.success('Jawaban berhasil disalin.');
            setTimeout(() => {
                setCopiedId((cur) => (cur === item.id ? null : cur));
            }, 1800);
        } catch {
            toast.error('Gagal menyalin jawaban.');
        }
    };

    const handleReset = () => {
        setHistory([]);
        setActiveId(null);
        setQuestion('');
    };

    const visibleLinks = (activeExchange?.links ?? []).filter((lnk) => {
        if (lnk.href !== '/radar-ai') return true;
        return (
            Boolean(onSelectTab) &&
            lnk.label.toLowerCase().includes('koreksi')
        );
    });

    const showCardGrid = !activeExchange && !loading;

    return (
        <Panel className="overflow-hidden">
            {/* Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--accent)]/20 bg-[var(--active)] text-[var(--accent)]">
                        <Sparkles className="size-4" aria-hidden />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-[15px] leading-snug font-semibold text-[var(--text)]">
                            Tanya Data VEKTORIS
                        </h2>
                        <p className="text-[12px] text-[var(--muted)]">
                            Pencarian instan snapshot surveilans sesuai hak
                            akses Anda
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                        Lokal
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted)] tabular-nums">
                        <Zap className="size-3 text-[var(--accent)]" aria-hidden />
                        &lt;10 ms
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                        <ShieldCheck
                            className="size-3 text-[var(--positive)]"
                            aria-hidden
                        />
                        0 PII
                    </span>
                    {history.length > 0 && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleReset}
                            className="ml-1 h-7 gap-1 px-2 text-[11.5px] text-[var(--muted)] hover:text-[var(--text)]"
                        >
                            <RotateCcw className="size-3" aria-hidden />
                            Bersihkan
                        </Button>
                    )}
                </div>
            </div>

            {/* Body */}
            <div className="space-y-4 p-5">
                {/* Unified Command-Bar Composer */}
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        void askLocalAi(question);
                    }}
                    className="flex flex-wrap items-center gap-1.5 rounded-[12px] border border-[var(--control)] bg-[var(--ground)] p-1.5 pl-3.5 transition-all focus-within:border-[var(--accent)] focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--accent)]/15"
                >
                    <Search
                        className="size-4 shrink-0 text-[var(--faint)]"
                        aria-hidden
                    />
                    <input
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Tanyakan risiko kelurahan, proyeksi tren, stok logistik, atau koreksi input…"
                        aria-label="Pertanyaan untuk Tanya Data VEKTORIS"
                        className="min-w-[180px] flex-1 bg-transparent py-1.5 text-[13.5px] text-[var(--text)] placeholder:text-[var(--faint)] focus:outline-none"
                    />
                    <div className="flex shrink-0 items-center gap-1">
                        {question.length > 0 && !loading && (
                            <button
                                type="button"
                                onClick={() => setQuestion('')}
                                aria-label="Hapus teks pertanyaan"
                                className="flex size-8 items-center justify-center rounded-[8px] text-[var(--faint)] transition hover:bg-[var(--raised)] hover:text-[var(--text)]"
                            >
                                <X className="size-3.5" aria-hidden />
                            </button>
                        )}
                        <VoiceDictationButton
                            label="Dikte Pertanyaan"
                            className="h-8 rounded-[8px] border-transparent bg-transparent px-2.5 text-[var(--muted)] shadow-none hover:bg-[var(--raised)] hover:text-[var(--text)]"
                            onTranscript={(text) => {
                                setQuestion(text);
                                void askLocalAi(text);
                            }}
                        />
                        <Button
                            type="submit"
                            size="sm"
                            disabled={loading || !question.trim()}
                            className="h-8 gap-1.5 rounded-[8px] px-3.5"
                        >
                            {loading ? (
                                <>
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                    <span>Mencari…</span>
                                </>
                            ) : (
                                <>
                                    <SendHorizontal
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    <span>Tanya</span>
                                </>
                            )}
                        </Button>
                    </div>
                </form>

                {/* Loading Skeleton */}
                {loading && (
                    <div
                        className="animate-pulse overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]"
                        aria-busy="true"
                        aria-label="Sedang memproses pertanyaan"
                    >
                        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--ground)]/80 px-4 py-2.5">
                            <div className="h-3.5 w-52 rounded bg-[var(--raised)]" />
                            <div className="h-4 w-16 rounded-full bg-[var(--raised)]" />
                        </div>
                        <div className="space-y-2.5 p-4">
                            <div className="h-4 w-3/4 rounded bg-[var(--raised)]" />
                            <div className="h-9 w-full rounded-[8px] bg-[var(--raised)]/70" />
                            <div className="h-9 w-full rounded-[8px] bg-[var(--raised)]/70" />
                        </div>
                    </div>
                )}

                {/* Active Clinical Answer Card */}
                {!loading && activeExchange && (
                    <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--ground)]/80 px-4 py-2.5">
                            <p className="min-w-0 truncate text-[12.5px] font-medium text-[var(--muted)]">
                                <span className="sr-only">Pertanyaan: </span>
                                &ldquo;{activeExchange.question}&rdquo;
                            </p>
                            <div className="flex shrink-0 items-center gap-1.5">
                                <span className="rounded-full border border-[var(--accent)]/25 bg-[var(--active)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]">
                                    {INTENT_LABEL[activeExchange.intent] ??
                                        activeExchange.intent}
                                </span>
                                <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--muted)] tabular-nums">
                                    {activeExchange.durationMs} ms
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        void handleCopyAnswer(activeExchange)
                                    }
                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--muted)] transition hover:border-[var(--control)] hover:text-[var(--text)]"
                                >
                                    {copiedId === activeExchange.id ? (
                                        <>
                                            <Check
                                                className="size-3 text-[var(--positive)]"
                                                aria-hidden
                                            />
                                            <span>Disalin</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy
                                                className="size-3"
                                                aria-hidden
                                            />
                                            <span>Salin</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-3 p-4">
                            <p className="text-[14px] leading-relaxed font-semibold text-[var(--text)]">
                                {activeExchange.answer}
                            </p>

                            {activeExchange.items &&
                            activeExchange.items.length > 0 ? (
                                <ul className="space-y-2">
                                    {activeExchange.items.map((item, idx) => (
                                        <li
                                            key={`${item.title}-${idx}`}
                                            className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border)]/80 bg-[var(--ground)]/60 px-3 py-2.5 text-[12.5px] transition hover:border-[var(--accent)]/40 hover:bg-[var(--active)]/40"
                                        >
                                            <div className="flex min-w-0 flex-1 items-start gap-3">
                                                <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                                                    {String(idx + 1).padStart(
                                                        2,
                                                        '0',
                                                    )}
                                                </span>
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-[12.5px] font-semibold text-[var(--text)]">
                                                            {item.title}
                                                        </span>
                                                        {item.badge && (
                                                            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                                                                {item.badge}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="leading-relaxed text-[var(--muted)]">
                                                        {item.detail}
                                                    </p>
                                                </div>
                                            </div>
                                            {item.href && (
                                                <Link
                                                    href={item.href}
                                                    className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--active)] hover:text-[var(--accent)]"
                                                >
                                                    {item.actionLabel ?? 'Buka'}
                                                    <ArrowRight
                                                        className="size-3"
                                                        aria-hidden
                                                    />
                                                </Link>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            ) : activeExchange.bullets.length > 0 ? (
                                <ul className="space-y-2">
                                    {activeExchange.bullets.map((bullet, idx) => (
                                        <li
                                            key={idx}
                                            className="flex items-start gap-3 rounded-[8px] border border-[var(--border)]/80 bg-[var(--ground)]/60 px-3 py-2 text-[12.5px] leading-relaxed text-[var(--text)]"
                                        >
                                            <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                                                {String(idx + 1).padStart(
                                                    2,
                                                    '0',
                                                )}
                                            </span>
                                            <span className="min-w-0">
                                                {bullet}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}

                            {visibleLinks.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3">
                                    {visibleLinks.map((lnk) => {
                                        const isKoreksiTab =
                                            lnk.href === '/radar-ai' &&
                                            lnk.label
                                                .toLowerCase()
                                                .includes('koreksi') &&
                                            onSelectTab;
                                        if (isKoreksiTab) {
                                            return (
                                                <button
                                                    key={`${lnk.href}-${lnk.label}`}
                                                    type="button"
                                                    onClick={() =>
                                                        onSelectTab('koreksi')
                                                    }
                                                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--control)] bg-[var(--surface)] px-3 py-1 text-[11.5px] font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--active)] hover:text-[var(--accent)]"
                                                >
                                                    {lnk.label}
                                                    <ArrowRight
                                                        className="size-3"
                                                        aria-hidden
                                                    />
                                                </button>
                                            );
                                        }
                                        return (
                                            <Link
                                                key={`${lnk.href}-${lnk.label}`}
                                                href={lnk.href}
                                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--control)] bg-[var(--surface)] px-3 py-1 text-[11.5px] font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--active)] hover:text-[var(--accent)]"
                                            >
                                                {lnk.label}
                                                <ArrowRight
                                                    className="size-3"
                                                    aria-hidden
                                                />
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Categorized Quick Prompts: card grid when idle, compact strip when active */}
                {showCardGrid ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {QUICK_PROMPTS.map((item) => {
                            const Icon = item.icon;
                            return (
                                <button
                                    key={item.question}
                                    type="button"
                                    onClick={() => void askLocalAi(item.question)}
                                    className="group flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--ground)]/70 p-3 text-left transition hover:border-[var(--accent)]/50 hover:bg-[var(--active)]/60"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--muted)] uppercase group-hover:text-[var(--accent)]">
                                            <Icon
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            {item.category}
                                        </span>
                                        <ArrowUpRight
                                            className="size-3.5 text-[var(--faint)] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]"
                                            aria-hidden
                                        />
                                    </div>
                                    <p className="text-[12.5px] leading-snug font-medium text-[var(--text)]">
                                        {item.question}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <div className="space-y-2 pt-1">
                        <p className="text-[11px] font-medium tracking-wide text-[var(--faint)] uppercase">
                            Pertanyaan cepat lain
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {QUICK_PROMPTS.map((item) => (
                                <button
                                    key={item.question}
                                    type="button"
                                    disabled={loading}
                                    onClick={() => void askLocalAi(item.question)}
                                    className="rounded-full border border-[var(--border)] bg-[var(--raised)]/80 px-2.5 py-1 text-[11.5px] text-[var(--muted)] transition hover:border-[var(--accent)]/50 hover:bg-[var(--active)]/70 hover:text-[var(--text)] disabled:opacity-50"
                                >
                                    {item.question}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Session History Pills */}
                {history.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-3">
                        <span className="mr-1 text-[11px] font-medium text-[var(--faint)]">
                            Riwayat sesi:
                        </span>
                        {history.map((item) => {
                            const isActive = item.id === activeExchange?.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setActiveId(item.id)}
                                    className={`max-w-[220px] truncate rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                                        isActive
                                            ? 'border-[var(--accent)]/40 bg-[var(--active)] font-medium text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--control)] hover:text-[var(--text)]'
                                    }`}
                                >
                                    {item.question}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </Panel>
    );
}
