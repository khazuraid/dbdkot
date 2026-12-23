'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, MessageSquare, RotateCcw, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { sendManualNotificationAction } from '@/app/(dashboard)/actions';
import {
    type ManualNotifyContext,
    type ManualNotifyTarget,
    type ManualNotifyTargetOption,
    type PuskesmasOfficerOption,
} from '@/lib/domain/report-labels';
import { buildManualWaTemplate } from '@/lib/domain/wa-templates';

const CONTEXT_TITLE: Record<ManualNotifyContext, string> = {
    REPORT: 'Kirim Notifikasi Laporan',
    PE: 'Kirim Pengingat PE',
    FOGGING: 'Kirim Pengingat Fogging',
};

export function ManualNotifyButton({
    reportId,
    reportNumber,
    patientNik,
    patientName,
    patientAddress,
    patientPhone,
    caseType,
    admissionDate,
    shortPath,
    kelurahan,
    kecamatan,
    kota,
    rt,
    rw,
    sourceFacilityName,
    context,
    targets,
    puskesmasName,
    puskesmasOfficers = [],
    matrixSummary,
    locationUnconfirmed = false,
    includeReplyInstructions = false,
    gatewayEnabled = true,
    label = 'Kirim WA & Notif',
    size = 'sm',
    variant = 'outline',
    className,
}: {
    reportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhone?: string | null;
    caseType?: string | null;
    admissionDate?: Date | string | null;
    shortPath?: string | null;
    kelurahan: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    rt?: string | null;
    rw?: string | null;
    sourceFacilityName?: string | null;
    context: ManualNotifyContext;
    targets: ManualNotifyTargetOption[];
    puskesmasName?: string | null;
    puskesmasOfficers?: PuskesmasOfficerOption[];
    matrixSummary?: string;
    locationUnconfirmed?: boolean;
    includeReplyInstructions?: boolean;
    gatewayEnabled?: boolean;
    label?: string;
    size?: 'xs' | 'sm' | 'default';
    variant?: 'outline' | 'default' | 'secondary' | 'ghost';
    className?: string;
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState<ManualNotifyTarget>(
        targets[0]?.value ?? 'DINKES',
    );
    const [officerId, setOfficerId] = useState<string>('ALL');
    const buildInitialMessage = (forTarget: ManualNotifyTarget = target) =>
        buildManualWaTemplate({
            context,
            target: forTarget,
            puskesmasName,
            reportId,
            reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhone,
            caseType,
            admissionDate,
            kelurahan,
            kecamatan,
            kota,
            rt,
            rw,
            sourceFacilityName,
            locationUnconfirmed,
            includeReplyInstructions,
            pathOverride: shortPath ?? undefined,
            origin:
                typeof window !== 'undefined'
                    ? window.location.origin
                    : undefined,
        });
    const [message, setMessage] = useState(() =>
        buildInitialMessage(targets[0]?.value ?? 'ROLE_MATRIX'),
    );
    const [lastAutoMessage, setLastAutoMessage] = useState(() =>
        buildInitialMessage(targets[0]?.value ?? 'ROLE_MATRIX'),
    );
    const [sendInApp, setSendInApp] = useState(true);
    const [sendWhatsApp, setSendWhatsApp] = useState(true);
    const [pending, startTransition] = useTransition();

    if (targets.length === 0) return null;

    const targetsPuskesmas =
        target === 'PUSKESMAS' || target === 'PUSKESMAS_AND_DINKES';
    const selectedTargetInfo = targets.find((t) => t.value === target);

    function handleOpenChange(next: boolean) {
        if (!next && pending) return;
        if (next) {
            const initialTarget = targets[0]?.value ?? 'ROLE_MATRIX';
            const initialMsg = buildInitialMessage(initialTarget);
            setTarget(initialTarget);
            setOfficerId('ALL');
            setMessage(initialMsg);
            setLastAutoMessage(initialMsg);
            setSendInApp(true);
            setSendWhatsApp(true);
        }
        setOpen(next);
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!sendInApp && !sendWhatsApp) {
            toast.error('Pilih minimal satu kanal (In-App atau WhatsApp).');
            return;
        }

        startTransition(async () => {
            const res = await sendManualNotificationAction({
                reportId,
                context,
                target,
                puskesmasOfficerId:
                    targetsPuskesmas && officerId !== 'ALL'
                        ? officerId
                        : undefined,
                message:
                    target === 'ROLE_MATRIX' && message === lastAutoMessage
                        ? undefined
                        : message.trim() || undefined,
                sendInApp,
                sendWhatsApp,
            });

            if (!res.ok) {
                toast.error(res.error);
                return;
            }

            const parts: string[] = [];
            if (sendInApp) parts.push(`${res.inAppCount} notifikasi in-app`);
            if (sendWhatsApp) {
                if (res.waSentCount > 0) {
                    parts.push(`WA terkirim (${res.waSentCount} nomor)`);
                }
                if (res.waFailedCount > 0) {
                    parts.push(
                        `WA gagal (${res.waFailedCount}${res.waErrorSummary ? `: ${res.waErrorSummary}` : ''})`,
                    );
                }
                if (res.waFallbackCount > 0) {
                    parts.push(
                        res.waOptInCount === 0
                            ? 'WA dicatat (belum ada nomor opt-in aktif)'
                            : `WA log lokal (${res.waFallbackCount}${res.waErrorSummary ? `: ${res.waErrorSummary}` : ''})`,
                    );
                }
                if (res.waSkippedCount > 0) {
                    parts.push(`WA cooldown (${res.waSkippedCount})`);
                }
            }

            const waHadIssues =
                sendWhatsApp &&
                res.waSentCount === 0 &&
                (res.waFailedCount > 0 || res.waFallbackCount > 0);

            if (waHadIssues) {
                toast.warning(`Notifikasi diproses ke ${res.targetLabel}`, {
                    description: parts.join(' · '),
                });
            } else {
                toast.success(`Notifikasi dikirim ke ${res.targetLabel}`, {
                    description: parts.join(' · '),
                });
            }
            setOpen(false);
            router.refresh();
        });
    }

    return (
        <>
            <Button
                type="button"
                size={size}
                variant={variant}
                onClick={() => handleOpenChange(true)}
                className={className}
            >
                <MessageSquare className="size-3.5" aria-hidden />
                <span>{label}</span>
            </Button>

            <Dialog open={open} onOpenChange={handleOpenChange}>
                <DialogContent
                    className="sm:max-w-md"
                    onInteractOutside={(e) => {
                        if (pending || message !== lastAutoMessage) {
                            e.preventDefault();
                        }
                    }}
                    onEscapeKeyDown={(e) => {
                        if (pending) e.preventDefault();
                    }}
                >
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <DialogHeader>
                            <DialogTitle>{CONTEXT_TITLE[context]}</DialogTitle>
                            <DialogDescription>
                                Kirim pemberitahuan manual untuk kasus{' '}
                                <span className="font-mono font-semibold text-foreground">
                                    {reportNumber}
                                </span>{' '}
                                (Kel. {kelurahan ?? '-'}).
                            </DialogDescription>
                        </DialogHeader>

                        {matrixSummary && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--accent)]/30 bg-[var(--active)] px-3 py-2 text-[12px] text-foreground">
                                <Users
                                    className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                    aria-hidden
                                />
                                <span>{matrixSummary}</span>
                            </div>
                        )}

                        {!gatewayEnabled && sendWhatsApp && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                                <AlertTriangle
                                    className="mt-0.5 size-3.5 shrink-0"
                                    aria-hidden
                                />
                                <span>
                                    Gateway WhatsApp sedang nonaktif (mode log
                                    lokal). Pesan WA akan disimpan ke riwayat
                                    tanpa dikirim ke jaringan luar.
                                </span>
                            </div>
                        )}

                        {locationUnconfirmed && context === 'REPORT' && (
                            <div className="rounded-[var(--radius-control)] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                                Koordinat lokasi pasien belum dikonfirmasi.
                                Pesan bawaan meminta penerima memverifikasi
                                lokasi lapangan.
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label
                                htmlFor={`notify-target-${reportId}-${context}`}
                            >
                                Tujuan Notifikasi
                            </Label>
                            <Select
                                value={target}
                                onValueChange={(v) => {
                                    const next = v as ManualNotifyTarget;
                                    setTarget(next);
                                    if (
                                        next !== 'PUSKESMAS' &&
                                        next !== 'PUSKESMAS_AND_DINKES'
                                    ) {
                                        setOfficerId('ALL');
                                    }
                                    if (
                                        !message.trim() ||
                                        message === lastAutoMessage
                                    ) {
                                        const nextMsg =
                                            buildInitialMessage(next);
                                        setMessage(nextMsg);
                                        setLastAutoMessage(nextMsg);
                                    }
                                }}
                            >
                                <SelectTrigger
                                    id={`notify-target-${reportId}-${context}`}
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih tujuan" />
                                </SelectTrigger>
                                <SelectContent>
                                    {targets.map((opt) => (
                                        <SelectItem
                                            key={opt.value}
                                            value={opt.value}
                                        >
                                            {opt.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {selectedTargetInfo?.description && (
                                <p className="text-[11.5px] text-muted-foreground">
                                    {selectedTargetInfo.description}
                                </p>
                            )}
                        </div>

                        {targetsPuskesmas && (
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor={`notify-officer-${reportId}-${context}`}
                                >
                                    Nomor Petugas Arbovirosis Puskesmas Wilayah
                                </Label>
                                {puskesmasOfficers.length > 0 ? (
                                    <>
                                        <Select
                                            value={officerId}
                                            onValueChange={setOfficerId}
                                        >
                                            <SelectTrigger
                                                id={`notify-officer-${reportId}-${context}`}
                                                className="w-full"
                                            >
                                                <SelectValue placeholder="Pilih petugas Arbovirosis Puskesmas" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ALL">
                                                    Semua petugas Arbovirosis opt-in (
                                                    {puskesmasOfficers.length}{' '}
                                                    nomor)
                                                </SelectItem>
                                                {puskesmasOfficers.map((o) => (
                                                    <SelectItem
                                                        key={o.id}
                                                        value={o.id}
                                                    >
                                                        {o.name} · {o.phone}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Wilayah:{' '}
                                            {puskesmasName ??
                                                'Puskesmas terkait'}
                                        </p>
                                    </>
                                ) : (
                                    <p className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 px-3 py-2 text-[12px] text-muted-foreground">
                                        Belum ada petugas Arbovirosis{' '}
                                        {puskesmasName ?? 'Puskesmas wilayah'}{' '}
                                        dengan nomor WhatsApp opt-in aktif.
                                        Notifikasi tetap dikirim ke in-app
                                        Puskesmas.
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label>Kanal Pengiriman</Label>
                            <div className="flex flex-wrap gap-4 text-[13px]">
                                <label className="flex cursor-pointer items-center gap-2 select-none">
                                    <input
                                        type="checkbox"
                                        checked={sendInApp}
                                        onChange={(e) =>
                                            setSendInApp(e.target.checked)
                                        }
                                        className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span>Notifikasi In-App</span>
                                </label>
                                <label className="flex cursor-pointer items-center gap-2 select-none">
                                    <input
                                        type="checkbox"
                                        checked={sendWhatsApp}
                                        onChange={(e) =>
                                            setSendWhatsApp(e.target.checked)
                                        }
                                        className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span>WhatsApp Petugas (Opt-in)</span>
                                </label>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label
                                    htmlFor={`notify-msg-${reportId}-${context}`}
                                >
                                    Isi Pesan
                                </Label>
                                {message !== buildInitialMessage(target) && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const resetMsg =
                                                buildInitialMessage(target);
                                            setMessage(resetMsg);
                                            setLastAutoMessage(resetMsg);
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                                    >
                                        <RotateCcw
                                            className="size-3"
                                            aria-hidden
                                        />
                                        Sesuaikan isi pesan ke tujuan
                                    </button>
                                )}
                            </div>
                            <Textarea
                                id={`notify-msg-${reportId}-${context}`}
                                rows={6}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Tulis pesan pengingat..."
                            />
                            {target === 'ROLE_MATRIX' &&
                                message === lastAutoMessage && (
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Mode otomatis per role: setiap role
                                        sasaran aktif akan menerima isi pesan
                                        sesuai perannya (edit teks di atas untuk
                                        mengirim pesan seragam ke semua).
                                    </p>
                                )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setOpen(false)}
                                disabled={pending}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending ? (
                                    <>
                                        <Loader2 className="size-3.5 animate-spin" />
                                        <span>Mengirim...</span>
                                    </>
                                ) : (
                                    <>
                                        <Send className="size-3.5" />
                                        <span>Kirim Sekarang</span>
                                    </>
                                )}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
