'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Loader2,
    MessageSquare,
    Phone,
    RotateCcw,
    Send,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { sendGhprManualNotifyAction } from '@/app/(dashboard)/ghpr/actions';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type {
    GhprManualNotifyTarget,
    GhprManualNotifyTargetOption,
} from '@/lib/domain/ghpr-labels';
import type { PuskesmasOfficerOption } from '@/lib/domain/report-labels';
import {
    buildWaGhprMessage,
    resolveManualWaCopy,
} from '@/lib/domain/wa-templates';

/**
 * Tombol & dialog kirim WA & notifikasi manual untuk kasus GHPR,
 * mendukung pilihan faskes, petugas Puskesmas, pasien, hingga nomor WA manual.
 */
export function GhprManualNotifyButton({
    reportId,
    reportNumber,
    patientName,
    patientPhonePrimary,
    patientPhoneSecondary,
    kelurahan,
    kecamatan,
    kota,
    animalInfo,
    exposureCategoryLabel,
    varSummary,
    treatmentDate,
    incidentAt,
    shortPath,
    sourceFacilityName,
    puskesmasName,
    rabiesCenterName,
    puskesmasOfficers = [],
    targets,
    matrixSummary,
    gatewayEnabled = true,
    label = 'Kirim WA & Notif',
    size = 'sm',
    variant = 'outline',
    className,
}: {
    reportId: string;
    reportNumber: string;
    patientName: string;
    patientPhonePrimary?: string | null;
    patientPhoneSecondary?: string | null;
    kelurahan: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    animalInfo: string;
    exposureCategoryLabel: string;
    varSummary: string;
    treatmentDate?: Date | string | null;
    incidentAt?: Date | string | null;
    shortPath?: string | null;
    sourceFacilityName?: string | null;
    puskesmasName?: string | null;
    rabiesCenterName?: string | null;
    puskesmasOfficers?: PuskesmasOfficerOption[];
    targets: GhprManualNotifyTargetOption[];
    matrixSummary?: string;
    gatewayEnabled?: boolean;
    label?: string;
    size?: 'xs' | 'sm' | 'default';
    variant?: 'outline' | 'default' | 'secondary' | 'ghost';
    className?: string;
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState<GhprManualNotifyTarget>(
        targets[0]?.value ?? 'CUSTOM_PHONE',
    );
    const [officerId, setOfficerId] = useState<string>('ALL');
    const [customPhone, setCustomPhone] = useState<string>('');
    const [patientPhoneChoice, setPatientPhoneChoice] = useState<
        'PRIMARY' | 'SECONDARY'
    >(patientPhonePrimary ? 'PRIMARY' : 'SECONDARY');
    const [sendInApp, setSendInApp] = useState(true);
    const [sendWhatsApp, setSendWhatsApp] = useState(true);
    const [message, setMessage] = useState('');
    const [lastAutoMessage, setLastAutoMessage] = useState('');
    const [pending, startTransition] = useTransition();

    const buildInitialMessage = (forTarget: GhprManualNotifyTarget = target) => {
        const copy = resolveManualWaCopy({
            target: forTarget,
            programLabel: 'GHPR (Rabies)',
            puskesmasName,
            rabiesCenterName,
            sourceFacilityName,
            patientName,
        });
        return buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: reportId,
            reportNumber,
            patientName,
            patientPhonePrimary,
            patientPhoneSecondary,
            kelurahan,
            kecamatan,
            kota,
            animalInfo,
            exposureCategoryLabel,
            varSummary,
            treatmentDate,
            incidentAt,
            sourceFacilityName,
            puskesmasName,
            titleOverride: copy.title,
            salutationOverride: copy.salutation,
            introOverride: copy.intro,
            statusOrSla: copy.defaultStatus,
            includeReplyInstructions:
                forTarget === 'PUSKESMAS' ||
                forTarget === 'PUSKESMAS_AND_DINKES',
            pathOverride: shortPath ?? undefined,
            origin:
                typeof window !== 'undefined'
                    ? window.location.origin
                    : undefined,
        });
    };

    if (targets.length === 0) return null;

    const isDirectPhoneTarget =
        target === 'PATIENT' || target === 'CUSTOM_PHONE';
    const targetsPuskesmas =
        target === 'PUSKESMAS' || target === 'PUSKESMAS_AND_DINKES';
    const selectedTargetInfo = targets.find((t) => t.value === target);

    function handleOpenChange(next: boolean) {
        setOpen(next);
        if (next) {
            const initialTarget = targets[0]?.value ?? 'CUSTOM_PHONE';
            const initialMsg = buildInitialMessage(initialTarget);
            setTarget(initialTarget);
            setOfficerId('ALL');
            setCustomPhone('');
            setPatientPhoneChoice(
                patientPhonePrimary ? 'PRIMARY' : 'SECONDARY',
            );
            setSendInApp(true);
            setSendWhatsApp(true);
            setMessage(initialMsg);
            setLastAutoMessage(initialMsg);
        }
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (target === 'CUSTOM_PHONE' && !customPhone.trim()) {
            toast.error('Masukkan nomor WhatsApp tujuan terlebih dahulu.');
            return;
        }
        if (!isDirectPhoneTarget && !sendInApp && !sendWhatsApp) {
            toast.error('Pilih minimal satu kanal (In-App atau WhatsApp).');
            return;
        }

        startTransition(async () => {
            const effectiveInApp = !isDirectPhoneTarget && sendInApp;
            const effectiveWa = isDirectPhoneTarget || sendWhatsApp;

            const res = await sendGhprManualNotifyAction({
                ghprReportId: reportId,
                target,
                puskesmasOfficerId:
                    targetsPuskesmas && officerId !== 'ALL'
                        ? officerId
                        : undefined,
                customPhone:
                    target === 'CUSTOM_PHONE' ? customPhone.trim() : undefined,
                patientPhoneChoice:
                    target === 'PATIENT' ? patientPhoneChoice : undefined,
                message:
                    target === 'ROLE_MATRIX' && message === lastAutoMessage
                        ? undefined
                        : message.trim() || undefined,
                sendInApp: effectiveInApp,
                sendWhatsApp: effectiveWa,
            });

            if (!res.ok) {
                toast.error(res.error);
                return;
            }

            const parts: string[] = [];
            if (effectiveInApp) {
                parts.push(`${res.inAppCount} notifikasi in-app`);
            }
            if (effectiveWa) {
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
                effectiveWa &&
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
                    className="sm:max-w-lg"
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
                            <DialogTitle>
                                Kirim WhatsApp &amp; Notifikasi GHPR
                            </DialogTitle>
                            <DialogDescription>
                                Kirim pemberitahuan atau pesan tindak lanjut
                                untuk kasus{' '}
                                <span className="font-mono font-semibold text-foreground">
                                    {reportNumber}
                                </span>{' '}
                                ({patientName} · Kel. {kelurahan ?? '-'}).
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

                        {!gatewayEnabled && (isDirectPhoneTarget || sendWhatsApp) && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                                <AlertTriangle
                                    className="mt-0.5 size-3.5 shrink-0"
                                    aria-hidden
                                />
                                <span>
                                    Gateway WhatsApp sedang nonaktif (mode log
                                    lokal). Pesan WA akan dicatat ke riwayat
                                    tanpa dikirim ke jaringan luar.
                                </span>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor={`ghpr-notify-target-${reportId}`}>
                                Tujuan Pengiriman
                            </Label>
                            <Select
                                value={target}
                                onValueChange={(v) => {
                                    const next = v as GhprManualNotifyTarget;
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
                                    id={`ghpr-notify-target-${reportId}`}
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
                                    htmlFor={`ghpr-notify-officer-${reportId}`}
                                >
                                    Petugas Zoonosis Puskesmas Wilayah
                                </Label>
                                {puskesmasOfficers.length > 0 ? (
                                    <>
                                        <Select
                                            value={officerId}
                                            onValueChange={setOfficerId}
                                        >
                                            <SelectTrigger
                                                id={`ghpr-notify-officer-${reportId}`}
                                                className="w-full"
                                            >
                                                <SelectValue placeholder="Pilih petugas Zoonosis Puskesmas" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ALL">
                                                    Semua petugas Zoonosis opt-in (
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
                                        Belum ada petugas Zoonosis{' '}
                                        {puskesmasName ?? 'Puskesmas wilayah'}{' '}
                                        dengan nomor WhatsApp opt-in aktif.
                                        Notifikasi tetap dikirim ke in-app.
                                    </p>
                                )}
                            </div>
                        )}

                        {target === 'PATIENT' && (
                            <div className="space-y-1.5">
                                <Label>Pilih Nomor HP Pasien / Keluarga</Label>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {patientPhonePrimary && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPatientPhoneChoice('PRIMARY')
                                            }
                                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12.5px] transition-colors ${
                                                patientPhoneChoice === 'PRIMARY'
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 font-semibold text-foreground'
                                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground'
                                            }`}
                                        >
                                            <Phone
                                                className="size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            <span className="truncate">
                                                HP 1: {patientPhonePrimary}
                                            </span>
                                        </button>
                                    )}
                                    {patientPhoneSecondary && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPatientPhoneChoice(
                                                    'SECONDARY',
                                                )
                                            }
                                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12.5px] transition-colors ${
                                                patientPhoneChoice ===
                                                'SECONDARY'
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 font-semibold text-foreground'
                                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground'
                                            }`}
                                        >
                                            <Phone
                                                className="size-3.5 shrink-0"
                                                aria-hidden
                                            />
                                            <span className="truncate">
                                                HP 2: {patientPhoneSecondary}
                                            </span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {target === 'CUSTOM_PHONE' && (
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor={`ghpr-notify-custom-phone-${reportId}`}
                                >
                                    Nomor WhatsApp Tujuan{' '}
                                    <span className="text-[var(--negative)]">
                                        *
                                    </span>
                                </Label>
                                <Input
                                    id={`ghpr-notify-custom-phone-${reportId}`}
                                    type="tel"
                                    value={customPhone}
                                    onChange={(e) =>
                                        setCustomPhone(e.target.value)
                                    }
                                    placeholder="081234567890 atau 6281234567890"
                                    required
                                />
                                <p className="text-[11.5px] text-muted-foreground">
                                    Nomor dinormalisasi otomatis ke format 628xx
                                    sebelum dikirim via WhatsApp.
                                </p>
                            </div>
                        )}

                        {!isDirectPhoneTarget && (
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
                                                setSendWhatsApp(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                        />
                                        <span>WhatsApp Petugas (Opt-in)</span>
                                    </label>
                                </div>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor={`ghpr-notify-msg-${reportId}`}>
                                    Isi Pesan WhatsApp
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
                                id={`ghpr-notify-msg-${reportId}`}
                                rows={6}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                placeholder="Tulis pesan WhatsApp atau pengingat kasus GHPR..."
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
                                        <Loader2
                                            className="size-3.5 animate-spin"
                                            aria-hidden
                                        />
                                        <span>Mengirim...</span>
                                    </>
                                ) : (
                                    <>
                                        <Send
                                            className="size-3.5"
                                            aria-hidden
                                        />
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
