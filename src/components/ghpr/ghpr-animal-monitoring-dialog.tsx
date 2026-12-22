'use client';

import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    FileEdit,
    Loader2,
    PawPrint,
    ShieldCheck,
    Skull,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { completeAnimalMonitoringAction } from '@/app/(dashboard)/ghpr/actions';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
    GHPR_OBSERVATION_LABEL,
    type GhprObservationResult,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const DKPPP_RESULT_OPTIONS = [
    'OBSERVING',
    'HEALTHY_14D',
    'RABIES_SYMPTOMS',
    'DIED',
    'ESCAPED_LOST',
] as const;

type DkpppResultOption = (typeof DKPPP_RESULT_OPTIONS)[number];

const RESULT_CARD_STYLE: Record<
    DkpppResultOption,
    {
        icon: typeof CheckCircle2;
        activeCls: string;
        desc: string;
    }
> = {
    OBSERVING: {
        icon: Clock,
        activeCls:
            'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)] ring-2 ring-[var(--warning)]/20',
        desc: 'Pemantauan 14 hari masih berjalan',
    },
    HEALTHY_14D: {
        icon: CheckCircle2,
        activeCls:
            'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)] ring-2 ring-[var(--positive)]/20',
        desc: 'HPR sehat setelah 14 hari observasi',
    },
    RABIES_SYMPTOMS: {
        icon: AlertTriangle,
        activeCls:
            'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)] ring-2 ring-[var(--negative)]/20',
        desc: 'Gejala klinis rabies (Alert KLB)',
    },
    DIED: {
        icon: Skull,
        activeCls:
            'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)] ring-2 ring-[var(--negative)]/20',
        desc: 'HPR mati dalam masa pemantauan',
    },
    ESCAPED_LOST: {
        icon: PawPrint,
        activeCls:
            'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)] ring-2 ring-[var(--control)]/40',
        desc: 'HPR kabur / hilang / tak ditemukan',
    },
};

export function GhprAnimalMonitoringDialog({
    reportId,
    reportNumber,
    incidentAt,
    locationLabel,
    animalSummary,
    observationTargetEndDate,
    currentResult,
    currentNotes,
    currentOfficerName,
    currentLabTested = false,
    currentLabResult,
    defaultOfficerName,
    triggerVariant = 'row',
}: {
    reportId: string;
    reportNumber: string;
    incidentAt: Date | string;
    locationLabel: string;
    animalSummary: string;
    observationTargetEndDate?: Date | string | null;
    currentResult: GhprObservationResult;
    currentNotes?: string | null;
    currentOfficerName?: string | null;
    currentLabTested?: boolean;
    currentLabResult?: string | null;
    defaultOfficerName: string;
    triggerVariant?: 'row' | 'header';
}) {
    const router = useRouter();
    const alreadyCompleted = isGhprAnimalMonitoringCompleted(currentResult);

    const initialResult: DkpppResultOption =
        alreadyCompleted && currentResult !== 'NOT_STARTED'
            ? (currentResult as DkpppResultOption)
            : 'HEALTHY_14D';

    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [obsResult, setObsResult] =
        useState<DkpppResultOption>(initialResult);
    const [officerName, setOfficerName] = useState(
        currentOfficerName?.trim() || defaultOfficerName,
    );
    const [labTested, setLabTested] = useState(Boolean(currentLabTested));
    const [labResult, setLabResult] = useState<
        'PENDING' | 'POSITIVE' | 'NEGATIVE'
    >(
        currentLabResult === 'POSITIVE' || currentLabResult === 'NEGATIVE'
            ? currentLabResult
            : 'PENDING',
    );
    const [notes, setNotes] = useState(currentNotes ?? '');
    const [notesError, setNotesError] = useState<string | null>(null);

    function handleOpenChange(nextOpen: boolean) {
        setOpen(nextOpen);
        if (nextOpen) {
            setObsResult(
                alreadyCompleted && currentResult !== 'NOT_STARTED'
                    ? (currentResult as DkpppResultOption)
                    : 'HEALTHY_14D',
            );
            setOfficerName(currentOfficerName?.trim() || defaultOfficerName);
            setLabTested(Boolean(currentLabTested));
            setLabResult(
                currentLabResult === 'POSITIVE' ||
                    currentLabResult === 'NEGATIVE'
                    ? currentLabResult
                    : 'PENDING',
            );
            setNotes(currentNotes ?? '');
            setNotesError(null);
        }
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setNotesError(null);

        const trimmedNotes = notes.trim();
        if (trimmedNotes.length < 5) {
            setNotesError(
                'Catat keterangan tindak lanjut pemantauan hewan minimal 5 karakter.',
            );
            return;
        }

        setPending(true);
        try {
            const res = await completeAnimalMonitoringAction({
                reportId,
                observationResult: obsResult,
                observationNotes: trimmedNotes,
                disnakOfficerName: officerName.trim() || undefined,
                labSpecimenTested: labTested,
                labSpecimenResult: labTested ? labResult : undefined,
            });
            if (!res.ok) {
                toast.error(
                    res.error ?? 'Gagal menyimpan tindak lanjut hewan.',
                );
                setPending(false);
                return;
            }
            toast.success('Tindak lanjut pemantauan hewan berhasil disimpan.');
            setPending(false);
            setOpen(false);
            router.refresh();
        } catch (err) {
            console.error('completeAnimalMonitoringAction error:', err);
            toast.error('Terjadi kendala saat menyimpan tindak lanjut.');
            setPending(false);
        }
    }

    const highConcernSelected =
        obsResult === 'DIED' || obsResult === 'RABIES_SYMPTOMS';

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                {triggerVariant === 'header' ? (
                    <Button
                        size="sm"
                        variant={alreadyCompleted ? 'secondary' : 'default'}
                    >
                        {alreadyCompleted ? (
                            <>
                                <FileEdit className="size-3.5" aria-hidden />
                                Ubah Pemantauan
                            </>
                        ) : (
                            <>
                                <CheckCircle2
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Selesai Pemantauan
                            </>
                        )}
                    </Button>
                ) : alreadyCompleted ? (
                    <Button size="sm" variant="secondary">
                        <FileEdit className="size-3.5" aria-hidden />
                        Ubah Pemantauan
                    </Button>
                ) : (
                    <Button size="sm" variant="default">
                        <CheckCircle2 className="size-3.5" aria-hidden />
                        Selesai Pemantauan
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ShieldCheck
                            className="size-4 text-[var(--accent)]"
                            aria-hidden
                        />
                        Pemantauan Hewan 14 Hari (Tindak Lanjut DKPPP)
                    </DialogTitle>
                    <DialogDescription>
                        Catat hasil pemantauan hewan penular rabies (HPR) 14
                        hari dan keterangan lapangan. Data medis pasien/VAR
                        tidak ikut berubah.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 p-3 text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                                {reportNumber}
                            </span>
                            <Badge
                                variant="outline"
                                className="text-[11px] tabular-nums"
                            >
                                Gigitan: {formatDate(incidentAt)}
                            </Badge>
                        </div>
                        <p className="text-foreground">
                            <strong>Lokasi:</strong> {locationLabel}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                            <strong>Hewan:</strong> {animalSummary}
                            {observationTargetEndDate
                                ? ` · Target H-14: ${formatDate(observationTargetEndDate)}`
                                : ''}
                        </p>
                    </div>

                    <fieldset className="space-y-2">
                        <legend className="text-[12px] font-medium text-foreground">
                            Hasil Pemantauan Hewan (14 Hari){' '}
                            <span className="text-[var(--negative)]">*</span>
                        </legend>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {DKPPP_RESULT_OPTIONS.map((opt) => {
                                const cfg = RESULT_CARD_STYLE[opt];
                                const Icon = cfg.icon;
                                const selected = obsResult === opt;
                                return (
                                    <label
                                        key={opt}
                                        className={cn(
                                            'flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 text-left transition-[border-color,background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.99]',
                                            selected
                                                ? cfg.activeCls
                                                : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                            pending &&
                                                'pointer-events-none opacity-60',
                                        )}
                                    >
                                        <input
                                            type="radio"
                                            name={`dkppp-res-${reportId}`}
                                            value={opt}
                                            checked={selected}
                                            disabled={pending}
                                            onChange={() => setObsResult(opt)}
                                            className="sr-only"
                                        />
                                        <Icon
                                            className="mt-0.5 size-3.5 shrink-0"
                                            aria-hidden
                                        />
                                        <div className="min-w-0 space-y-0.5">
                                            <p className="text-[12px] leading-snug font-semibold">
                                                {GHPR_OBSERVATION_LABEL[opt]}
                                            </p>
                                            <p className="text-[11px] leading-snug opacity-80">
                                                {cfg.desc}
                                            </p>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                        <div className="space-y-1.5">
                            <label
                                htmlFor={`dkppp-officer-${reportId}`}
                                className="block text-[12px] font-medium text-foreground"
                            >
                                Petugas DKPPP / Medik Veteriner
                            </label>
                            <Input
                                id={`dkppp-officer-${reportId}`}
                                value={officerName}
                                disabled={pending}
                                onChange={(e) => setOfficerName(e.target.value)}
                                placeholder="Nama petugas kesehatan hewan / Puskeswan"
                                className="h-9"
                            />
                        </div>

                        <div className="flex min-h-9 items-center">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-foreground">
                                <input
                                    type="checkbox"
                                    checked={labTested}
                                    disabled={pending}
                                    onChange={(e) =>
                                        setLabTested(e.target.checked)
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                <span>
                                    Kirim Spesimen Otak HPR ke Lab Veteriner
                                </span>
                            </label>
                        </div>
                    </div>

                    {highConcernSelected && (
                        <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-3 py-2 text-[11.5px] font-medium text-[var(--pill-warning-ink)]">
                            <AlertTriangle
                                className="mt-0.5 size-3.5 shrink-0"
                                aria-hidden
                            />
                            <span>
                                HPR mati/bergejala rabies dianjurkan pengambilan
                                spesimen otak ke Lab Veteriner.
                            </span>
                        </div>
                    )}

                    {labTested && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor={`dkppp-lab-${reportId}`}
                                className="block text-[12px] font-medium text-foreground"
                            >
                                Hasil Laboratorium Veteriner
                            </label>
                            <select
                                id={`dkppp-lab-${reportId}`}
                                value={labResult}
                                disabled={pending}
                                onChange={(e) =>
                                    setLabResult(
                                        e.target.value as
                                            | 'PENDING'
                                            | 'POSITIVE'
                                            | 'NEGATIVE',
                                    )
                                }
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20"
                            >
                                <option value="PENDING">
                                    Menunggu Hasil Lab
                                </option>
                                <option value="NEGATIVE">
                                    Negatif Rabies (-)
                                </option>
                                <option value="POSITIVE">
                                    Positif Rabies (+) — Alert KLB
                                </option>
                            </select>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label
                            htmlFor={`dkppp-notes-${reportId}`}
                            className="block text-[12px] font-medium text-foreground"
                        >
                            Keterangan Tindak Lanjut DKPPP{' '}
                            <span className="text-[var(--negative)]">*</span>
                        </label>
                        <Textarea
                            id={`dkppp-notes-${reportId}`}
                            rows={3}
                            value={notes}
                            disabled={pending}
                            onChange={(e) => {
                                setNotes(e.target.value);
                                if (notesError) setNotesError(null);
                            }}
                            placeholder="Contoh: HPR telah dikandangkan/diobservasi selama 14 hari di rumah pemilik dalam kondisi sehat, tidak menunjukkan gejala agresif/hidrofobia, dan dijadwalkan vaksinasi rabies."
                            aria-invalid={Boolean(notesError)}
                        />
                        {notesError && (
                            <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                {notesError}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <p className="text-[12px] font-medium text-foreground">
                            Dokumentasi Pemantauan (Opsional)
                        </p>
                        <AttachmentDropzone
                            ghprReportId={reportId}
                            title="Unggah foto/berkas observasi hewan"
                            subtitle="PDF, JPG, PNG, WEBP (maks. 10 MB)"
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() => setOpen(false)}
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
                                    Menyimpan…
                                </>
                            ) : isGhprAnimalMonitoringCompleted(obsResult) ? (
                                <>
                                    <CheckCircle2
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Selesai Pemantauan Hewan
                                </>
                            ) : (
                                <>
                                    <ShieldCheck
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Simpan Catatan Pemantauan
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
