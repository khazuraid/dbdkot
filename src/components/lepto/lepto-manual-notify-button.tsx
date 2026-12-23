'use client';

import {
    AlertTriangle,
    Loader2,
    MessageSquare,
    Phone,
    RotateCcw,
    Send,
    Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { sendLeptoManualNotificationAction } from '@/app/(dashboard)/lepto/actions';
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
    LeptoManualNotifyTarget,
    LeptoManualNotifyTargetOption,
} from '@/lib/domain/lepto-labels';
import type { PuskesmasOfficerOption } from '@/lib/domain/report-labels';
import {
    buildWaLeptoMessage,
    resolveManualWaCopy,
} from '@/lib/domain/wa-templates';

export function LeptoManualNotifyButton({
    reportId,
    reportNumber,
    patientNik,
    patientName,
    patientAddress,
    patientPhonePrimary,
    patientPhoneSecondary,
    kelurahan,
    kecamatan,
    kota,
    rt,
    rw,
    onsetDate,
    caseClassLabel,
    outcomeLabel,
    isKlbAlert = false,
    shortPath,
    sourceFacilityName,
    puskesmasName,
    puskesmasOfficers = [],
    targets,
    matrixSummary,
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
    patientName: string;
    patientAddress?: string | null;
    patientPhonePrimary?: string | null;
    patientPhoneSecondary?: string | null;
    kelurahan: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    rt?: string | null;
    rw?: string | null;
    onsetDate?: Date | string | null;
    caseClassLabel?: string | null;
    outcomeLabel?: string | null;
    isKlbAlert?: boolean;
    shortPath?: string | null;
    sourceFacilityName?: string | null;
    puskesmasName?: string | null;
    puskesmasOfficers?: PuskesmasOfficerOption[];
    targets: LeptoManualNotifyTargetOption[];
    matrixSummary?: string;
    includeReplyInstructions?: boolean;
    gatewayEnabled?: boolean;
    label?: string;
    size?: 'xs' | 'sm' | 'default';
    variant?: 'outline' | 'default' | 'secondary' | 'ghost';
    className?: string;
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState<LeptoManualNotifyTarget>(
        targets[0]?.value ?? 'ROLE_MATRIX',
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

    const buildInitialMessage = (
        forTarget: LeptoManualNotifyTarget = target,
    ) => {
        const copy = resolveManualWaCopy({
            target: forTarget,
            programLabel: 'Leptospirosis',
            puskesmasName,
            sourceFacilityName,
            patientName,
        });
        return buildWaLeptoMessage({
            eventKind: 'LEPTO_ASSIGNMENT',
            leptoReportId: reportId,
            reportNumber,
            patientNik,
            patientName,
            patientAddress,
            patientPhone: patientPhonePrimary ?? patientPhoneSecondary,
            kelurahan,
            kecamatan,
            kota,
            rt,
            rw,
            onsetDate,
            caseClassLabel,
            outcomeLabel,
            isKlbAlert,
            sourceFacilityName,
            puskesmasName,
            titleOverride: copy.title,
            salutationOverride: copy.salutation,
            introOverride: copy.intro,
            statusOrSla: copy.defaultStatus,
            includeReplyInstructions:
                (forTarget === 'PUSKESMAS' ||
                    forTarget === 'PUSKESMAS_AND_DINKES') &&
                includeReplyInstructions,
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
        if (!next && pending) return;
        setOpen(next);
        if (next) {
            const initialTarget = targets[0]?.value ?? 'ROLE_MATRIX';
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

            const res = await sendLeptoManualNotificationAction({
                leptoReportId: reportId,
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

            if (effectiveWa && res.waSentCount > 0) {
                toast.success(
                    `WhatsApp Leptospirosis terkirim ke ${res.targetLabel} (${res.waSentCount} penerima).`,
                );
            } else if (effectiveInApp && res.inAppCount > 0) {
                toast.success(
                    `Notifikasi in-app dikirim ke ${res.targetLabel} (${res.inAppCount} akun).`,
                    {
                        description: res.waErrorSummary ?? undefined,
                    },
                );
            } else {
                toast.warning(
                    res.waErrorSummary ||
                        'Pesan dicatat pada log lokal (gateway belum aktif / belum ada nomor WA opt-in).',
                );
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
                {label}
            </Button>

            <Dialog open={open} onOpenChange={handleOpenChange}>
                <DialogContent
                    className="sm:max-w-[540px]"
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
                                Kirim WhatsApp &amp; Notifikasi · {reportNumber}
                            </DialogTitle>
                            <DialogDescription>
                                Koordinasi tindak lanjut kasus Leptospirosis{' '}
                                <span className="font-medium text-foreground">
                                    {patientName}
                                </span>{' '}
                                (Kel. {kelurahan ?? '-'}).
                            </DialogDescription>
                        </DialogHeader>

                        {matrixSummary && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--accent)]/30 bg-[var(--active)] px-3 py-2 text-[12px] text-foreground">
                                <Users
                                    className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                    aria-hidden
                                />
                                <span>{matrixSummary}</span>
                            </div>
                        )}

                        {!gatewayEnabled &&
                            (isDirectPhoneTarget || sendWhatsApp) && (
                                <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                                    <AlertTriangle
                                        className="mt-0.5 size-4 shrink-0"
                                        aria-hidden
                                    />
                                    <span>
                                        Gateway WhatsApp belum aktif. Pesan
                                        tetap dikirim ke notifikasi in-app &amp;
                                        dicatat sebagai log lokal.
                                    </span>
                                </div>
                            )}

                        <div className="space-y-1.5">
                            <Label htmlFor={`lepto-notify-target-${reportId}`}>
                                Tujuan Notifikasi
                            </Label>
                            <Select
                                value={target}
                                onValueChange={(v) => {
                                    const next = v as LeptoManualNotifyTarget;
                                    setTarget(next);
                                    setOfficerId('ALL');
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
                                    id={`lepto-notify-target-${reportId}`}
                                    className="w-full min-w-0"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {targets.map((t) => (
                                        <SelectItem
                                            key={t.value}
                                            value={t.value}
                                        >
                                            {t.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {selectedTargetInfo && (
                                <p className="text-[11.5px] text-muted-foreground">
                                    {selectedTargetInfo.description}
                                </p>
                            )}
                        </div>

                        {targetsPuskesmas && puskesmasOfficers.length > 0 && (
                            <div className="space-y-1.5">
                                <Label>
                                    Petugas Sasaran{' '}
                                    {puskesmasName ?? 'Puskesmas'}
                                </Label>
                                <Select
                                    value={officerId}
                                    onValueChange={setOfficerId}
                                >
                                    <SelectTrigger className="w-full min-w-0">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL">
                                            Semua petugas sasaran wilayah aktif (
                                            {puskesmasOfficers.length} nomor)
                                        </SelectItem>
                                        {puskesmasOfficers.map((o) => (
                                            <SelectItem key={o.id} value={o.id}>
                                                {o.name} · {o.phone}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {target === 'PATIENT' && (
                            <div className="space-y-1.5">
                                <Label>Pilih Nomor HP Pasien / Keluarga</Label>
                                <Select
                                    value={patientPhoneChoice}
                                    onValueChange={(v) =>
                                        setPatientPhoneChoice(
                                            v as 'PRIMARY' | 'SECONDARY',
                                        )
                                    }
                                >
                                    <SelectTrigger className="w-full min-w-0">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {patientPhonePrimary && (
                                            <SelectItem value="PRIMARY">
                                                HP 1 (Utama):{' '}
                                                {patientPhonePrimary}
                                            </SelectItem>
                                        )}
                                        {patientPhoneSecondary && (
                                            <SelectItem value="SECONDARY">
                                                HP 2 (Keluarga):{' '}
                                                {patientPhoneSecondary}
                                            </SelectItem>
                                        )}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {target === 'CUSTOM_PHONE' && (
                            <div className="space-y-1.5">
                                <Label htmlFor="lepto-custom-phone">
                                    Nomor WhatsApp Tujuan
                                </Label>
                                <div className="relative">
                                    <Phone
                                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <Input
                                        id="lepto-custom-phone"
                                        value={customPhone}
                                        onChange={(e) =>
                                            setCustomPhone(e.target.value)
                                        }
                                        placeholder="0812xxxxxxxx atau 62812xxxxxxxx"
                                        className="pl-8 font-mono"
                                    />
                                </div>
                            </div>
                        )}

                        {!isDirectPhoneTarget && (
                            <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                                <label className="inline-flex cursor-pointer items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={sendInApp}
                                        onChange={(e) =>
                                            setSendInApp(e.target.checked)
                                        }
                                        className="accent-[var(--accent)]"
                                    />
                                    Notifikasi In-App
                                </label>
                                <label className="inline-flex cursor-pointer items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={sendWhatsApp}
                                        onChange={(e) =>
                                            setSendWhatsApp(e.target.checked)
                                        }
                                        className="accent-[var(--accent)]"
                                    />
                                    WhatsApp Otomatis
                                </label>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Label htmlFor="lepto-wa-message">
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
                                id="lepto-wa-message"
                                rows={7}
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                className="font-mono text-[12px]"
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
                            <Button
                                type="submit"
                                disabled={pending}
                                className="bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
                            >
                                {pending ? (
                                    <>
                                        <Loader2
                                            className="size-3.5 animate-spin"
                                            aria-hidden
                                        />
                                        Mengirim…
                                    </>
                                ) : (
                                    <>
                                        <Send
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Kirim Sekarang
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
