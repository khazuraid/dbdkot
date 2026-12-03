'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    ChevronDown,
    ChevronUp,
    Loader2,
    MessageSquare,
    RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { StatusText } from '@/components/shell/status-text';
import { retryWaDispatchAction } from '@/app/(dashboard)/actions';
import { getWaEventLabel } from '@/lib/domain/wa-templates';

export type WaDispatchLogEntry = {
    id: string;
    eventKind: string;
    recipientPhone: string;
    recipientRole: string | null;
    providerMode: string;
    status: string;
    message: string;
    errorSummary: string | null;
    createdAt: Date | string;
};

const ROLE_BADGE_LABEL: Record<string, string> = {
    ADMIN: 'Admin',
    DINKES: 'Dinkes',
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'Rumah Sakit',
};

const STATUS_DISPLAY: Record<
    string,
    { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }
> = {
    SENT: { label: 'Terkirim (✓)', tone: 'good' },
    DELIVERED: { label: 'Sampai (✓✓)', tone: 'good' },
    READ: { label: 'Dibaca (✓✓)', tone: 'good' },
    FALLBACK_LOGGED: { label: 'Log Lokal', tone: 'warn' },
    FAILED: { label: 'Gagal', tone: 'bad' },
};

function formatTimestamp(value: Date | string): string {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

export function WaDispatchLog({
    reportId,
    entries,
    gatewayEnabled = true,
}: {
    reportId: string;
    entries: WaDispatchLogEntry[];
    gatewayEnabled?: boolean;
}) {
    const router = useRouter();
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [retryingId, setRetryingId] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    function handleRetry(entry: WaDispatchLogEntry) {
        setRetryingId(entry.id);
        startTransition(async () => {
            try {
                const res = await retryWaDispatchAction(entry.id, reportId);
                if (!res.ok) {
                    toast.error(res.error);
                    return;
                }
                if (res.result.deliveryStatus === 'SENT') {
                    toast.success('Pesan WhatsApp berhasil dikirim ulang.');
                } else if (res.result.deliveryStatus === 'FALLBACK_LOGGED') {
                    toast.warning('Tercatat di log lokal', {
                        description:
                            res.result.detail ??
                            'Gateway WhatsApp nonaktif atau belum ada nomor tujuan.',
                    });
                } else {
                    toast.error('Pengiriman ulang WhatsApp gagal', {
                        description:
                            res.result.errorDetail ??
                            res.result.detail ??
                            'Periksa koneksi gateway WhatsApp.',
                    });
                }
                router.refresh();
            } finally {
                setRetryingId(null);
            }
        });
    }

    return (
        <div className="space-y-3">
            {!gatewayEnabled && (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden
                    />
                    <p>
                        Gateway WhatsApp saat ini tidak aktif (mode{' '}
                        <span className="font-mono font-semibold">
                            LOCAL_FALLBACK
                        </span>
                        ). Pesan dicatat sebagai log lokal hingga gateway
                        diaktifkan di Pengaturan.
                    </p>
                </div>
            )}

            {entries.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                    Belum ada riwayat pengiriman WhatsApp untuk laporan ini.
                    Gunakan tombol Kirim WA &amp; Notif untuk mengirim
                    pemberitahuan manual.
                </p>
            ) : (
                <ul className="flex flex-col gap-2 text-[12.5px]">
                    {entries.map((entry) => {
                        const isExpanded = expandedId === entry.id;
                        const canRetry =
                            entry.status === 'FAILED' ||
                            entry.status === 'FALLBACK_LOGGED';
                        const isThisRetrying =
                            pending && retryingId === entry.id;
                        const statusInfo = STATUS_DISPLAY[entry.status] ?? {
                            label: entry.status,
                            tone: 'neutral' as const,
                        };
                        const roleLabel = entry.recipientRole
                            ? (ROLE_BADGE_LABEL[entry.recipientRole] ??
                              entry.recipientRole)
                            : null;

                        return (
                            <li
                                key={entry.id}
                                className="rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] px-3 py-2.5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        <MessageSquare
                                            className="size-3.5 shrink-0 text-[var(--accent)]"
                                            aria-hidden
                                        />
                                        <span className="font-medium text-foreground">
                                            {getWaEventLabel(entry.eventKind)}
                                        </span>
                                        {roleLabel && (
                                            <span className="rounded border border-[var(--border)] bg-[var(--raised)] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                                {roleLabel}
                                            </span>
                                        )}
                                        <span className="font-mono text-[12px] text-muted-foreground">
                                            {entry.recipientPhone}
                                        </span>
                                        <span className="text-[11px] text-muted-foreground/80">
                                            · {formatTimestamp(entry.createdAt)}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <StatusText tone={statusInfo.tone}>
                                            {statusInfo.label}
                                        </StatusText>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="xs"
                                            onClick={() =>
                                                setExpandedId(
                                                    isExpanded
                                                        ? null
                                                        : entry.id,
                                                )
                                            }
                                            className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                                        >
                                            {isExpanded ? (
                                                <>
                                                    <ChevronUp className="size-3" />
                                                    <span>Tutup</span>
                                                </>
                                            ) : (
                                                <>
                                                    <ChevronDown className="size-3" />
                                                    <span>Pratinjau</span>
                                                </>
                                            )}
                                        </Button>
                                        {canRetry && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="xs"
                                                disabled={pending}
                                                onClick={() =>
                                                    handleRetry(entry)
                                                }
                                                className="h-6 gap-1 px-2 text-[11px]"
                                            >
                                                {isThisRetrying ? (
                                                    <Loader2 className="size-3 animate-spin" />
                                                ) : (
                                                    <RotateCcw className="size-3" />
                                                )}
                                                <span>Kirim Ulang</span>
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                {entry.errorSummary && (
                                    <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                                        Keterangan: {entry.errorSummary}
                                    </p>
                                )}

                                {isExpanded && (
                                    <pre className="mt-2 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-foreground">
                                        {entry.message}
                                    </pre>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
