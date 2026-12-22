'use client';

import {
    AlertTriangle,
    CheckCircle2,
    FileEdit,
    Loader2,
    ShieldCheck,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { completeAnimalMonitoringAction } from '@/app/(dashboard)/ghpr/actions';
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

const DKPPP_RESULT_OPTIONS = [
    'HEALTHY_14D',
    'RABIES_SYMPTOMS',
    'DIED',
    'ESCAPED_LOST',
    'OBSERVING',
] as const;

type DkpppResultOption = (typeof DKPPP_RESULT_OPTIONS)[number];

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
                        variant={alreadyCompleted ? 'outline' : 'default'}
                    >
                        {alreadyCompleted ? (
                            <>
                                <FileEdit className="size-3.5" aria-hidden />
                                Ubah Tinjut Hewan
                            </>
                        ) : (
                            <>
                                <CheckCircle2
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Selesai Pemantauan Hewan
                            </>
                        )}
                    </Button>
                ) : alreadyCompleted ? (
                    <Button size="xs" variant="ghost">
                        <FileEdit className="size-3" aria-hidden />
                        Ubah Tinjut
                    </Button>
                ) : (
                    <Button size="xs" variant="default">
                        <CheckCircle2 className="size-3" aria-hidden />
                        Selesai Pantau
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ShieldCheck
                            className="size-4 text-[var(--accent)]"
                            aria-hidden
                        />
                        Tindak Lanjut Pemantauan Hewan (DKPPP)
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
                            <span className="font-mono font-semibold text-foreground">
                                {reportNumber}
                            </span>
                            <Badge variant="outline" className="text-[10.5px]">
                                Gigitan: {formatDate(incidentAt)}
                            </Badge>
                        </div>
                        <p className="text-foreground">
                            <strong>Lokasi:</strong> {locationLabel}
                        </p>
                        <p className="text-muted-foreground">
                            <strong>Hewan:</strong> {animalSummary}
                            {observationTargetEndDate
                                ? ` · Target H-14: ${formatDate(observationTargetEndDate)}`
                                : ''}
                        </p>
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor={`dkppp-res-${reportId}`}
                            className="block text-[12px] font-medium text-foreground"
                        >
                            Hasil Akhir Pemantauan Hewan (14 Hari){' '}
                            <span className="text-rose-500">*</span>
                        </label>
                        <select
                            id={`dkppp-res-${reportId}`}
                            value={obsResult}
                            disabled={pending}
                            onChange={(e) =>
                                setObsResult(
                                    e.target.value as DkpppResultOption,
                                )
                            }
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20"
                        >
                            {DKPPP_RESULT_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                    {opt === 'OBSERVING'
                                        ? `${GHPR_OBSERVATION_LABEL[opt]} (Catatan Progres)`
                                        : GHPR_OBSERVATION_LABEL[opt]}
                                </option>
                            ))}
                        </select>
                    </div>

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
                        />
                    </div>

                    <div
                        className={
                            highConcernSelected
                                ? 'space-y-2 rounded-[var(--radius-control)] border border-amber-500/45 bg-amber-50/70 p-3 dark:bg-amber-950/25'
                                : 'space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 p-3'
                        }
                    >
                        {highConcernSelected && (
                            <p className="flex items-start gap-1.5 text-[11.5px] font-medium text-amber-800 dark:text-amber-200">
                                <AlertTriangle
                                    className="mt-0.5 size-3.5 shrink-0"
                                    aria-hidden
                                />
                                <span>
                                    HPR mati/bergejala rabies dianjurkan
                                    pengambilan spesimen otak ke Lab Veteriner.
                                </span>
                            </p>
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
                            <input
                                type="checkbox"
                                checked={labTested}
                                disabled={pending}
                                onChange={(e) => setLabTested(e.target.checked)}
                                className="size-4 accent-[var(--accent)]"
                            />
                            <span>
                                Kirim Spesimen Otak HPR ke Lab Veteriner
                            </span>
                        </label>
                        {labTested && (
                            <select
                                aria-label="Hasil laboratorium veteriner"
                                value={labResult}
                                disabled={pending}
                                onChange={(e) =>
                                    setLabResult(
                                        e.target.value as
                                            'PENDING' | 'POSITIVE' | 'NEGATIVE',
                                    )
                                }
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                            >
                                <option value="PENDING">
                                    Menunggu Hasil Lab
                                </option>
                                <option value="NEGATIVE">Negatif Rabies</option>
                                <option value="POSITIVE">
                                    Positif Rabies (Alert KLB)
                                </option>
                            </select>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor={`dkppp-notes-${reportId}`}
                            className="block text-[12px] font-medium text-foreground"
                        >
                            Keterangan Tindak Lanjut DKPPP{' '}
                            <span className="text-rose-500">*</span>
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
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <CheckCircle2
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Simpan Tindak Lanjut
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
