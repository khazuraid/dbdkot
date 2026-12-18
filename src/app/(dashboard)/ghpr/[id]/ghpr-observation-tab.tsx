'use client';

import { useState } from 'react';
import {
    AlertTriangle,
    CalendarClock,
    CheckCircle2,
    Clock,
    History,
    Loader2,
    MapPin,
    PawPrint,
    Phone,
    ShieldCheck,
    Skull,
    Stethoscope,
} from 'lucide-react';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_RESULTS,
    GHPR_OBSERVATION_TONE,
    GHPR_PATIENT_OUTCOMES,
    GHPR_PATIENT_OUTCOME_LABEL,
    isGhprAnimalMonitoringCompleted,
    type GhprObservationResult,
    type GhprPatientOutcome,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
    completeAnimalMonitoringAction,
    updateObservationAction,
} from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
) => void;

const DKPPP_EDITABLE_RESULTS = GHPR_OBSERVATION_RESULTS.filter(
    (o) => o !== 'NOT_STARTED',
);

const RESULT_CARD_STYLE: Record<
    Exclude<GhprObservationResult, 'NOT_STARTED'>,
    {
        icon: typeof CheckCircle2;
        activeCls: string;
        desc: string;
    }
> = {
    OBSERVING: {
        icon: Clock,
        activeCls:
            'border-amber-500 bg-amber-50/90 text-amber-950 ring-2 ring-amber-500/20 dark:bg-amber-950/40 dark:text-amber-100',
        desc: 'Pemantauan 14 hari masih berlangsung',
    },
    HEALTHY_14D: {
        icon: CheckCircle2,
        activeCls:
            'border-emerald-500 bg-emerald-50/90 text-emerald-950 ring-2 ring-emerald-500/20 dark:bg-emerald-950/40 dark:text-emerald-100',
        desc: 'HPR sehat setelah 14 hari observasi',
    },
    RABIES_SYMPTOMS: {
        icon: AlertTriangle,
        activeCls:
            'border-rose-500 bg-rose-50/90 text-rose-950 ring-2 ring-rose-500/20 dark:bg-rose-950/40 dark:text-rose-100',
        desc: 'Menunjukkan gejala klinis rabies (Alert KLB)',
    },
    DIED: {
        icon: Skull,
        activeCls:
            'border-rose-500 bg-rose-50/90 text-rose-950 ring-2 ring-rose-500/20 dark:bg-rose-950/40 dark:text-rose-100',
        desc: 'HPR mati dalam masa pemantauan',
    },
    ESCAPED_LOST: {
        icon: PawPrint,
        activeCls:
            'border-slate-500 bg-slate-100 text-slate-900 ring-2 ring-slate-400/25 dark:bg-slate-900/60 dark:text-slate-100',
        desc: 'HPR kabur / hilang / tidak ditemukan',
    },
};

function computeElapsedObservationDays(incidentAt: Date, targetEndDate: Date | null): {
    elapsed: number;
    pct: number;
} {
    const startMs = incidentAt.getTime();
    const endMs = targetEndDate
        ? targetEndDate.getTime()
        : startMs + 14 * 24 * 60 * 60 * 1000;
    const refMs = Date.now();
    const totalMs = Math.max(1, endMs - startMs);
    const elapsedDays = Math.max(
        0,
        Math.min(14, Math.floor((refMs - startMs) / (1000 * 60 * 60 * 24))),
    );
    const pct = Math.max(0, Math.min(100, Math.round(((refMs - startMs) / totalMs) * 100)));
    return { elapsed: elapsedDays, pct };
}

export function GhprObservationTab({
    detail,
    actorName,
    canManageObservation,
    canViewAnimalMonitoring = false,
    canManageAnimalMonitoring,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    actorName: string;
    canManageObservation: boolean;
    canViewAnimalMonitoring?: boolean;
    canManageAnimalMonitoring: boolean;
    pending: boolean;
    runAction: RunActionFn;
}) {
    const animalCompleted = isGhprAnimalMonitoringCompleted(
        detail.observationResult,
    );
    const [obsResult, setObsResult] = useState<GhprObservationResult>(
        detail.observationResult === 'NOT_STARTED'
            ? 'HEALTHY_14D'
            : detail.observationResult,
    );
    const [obsNotes, setObsNotes] = useState(detail.observationNotes ?? '');
    const [disnakOfficer, setDisnakOfficer] = useState(
        detail.disnakOfficerName?.trim() || actorName,
    );
    const [labTested, setLabTested] = useState(detail.labSpecimenTested);
    const [labResult, setLabResult] = useState<
        'PENDING' | 'POSITIVE' | 'NEGATIVE'
    >(
        (detail.labSpecimenResult as 'PENDING' | 'POSITIVE' | 'NEGATIVE') ??
            'PENDING',
    );
    const [animalNotesError, setAnimalNotesError] = useState<string | null>(
        null,
    );

    const [outcome, setOutcome] = useState<GhprPatientOutcome>(
        detail.patientOutcome,
    );
    const [outcomeNotes, setOutcomeNotes] = useState(detail.outcomeNotes ?? '');

    const canEditAnimalForm = canManageAnimalMonitoring;
    const effectiveAnimalResult: Exclude<GhprObservationResult, 'NOT_STARTED'> =
        obsResult === 'NOT_STARTED' ? 'HEALTHY_14D' : obsResult;

    const locationText =
        [
            detail.incidentKelurahan ?? detail.kelurahan
                ? `Kel. ${detail.incidentKelurahan ?? detail.kelurahan}`
                : null,
            detail.incidentKecamatan ?? detail.kecamatan
                ? `Kec. ${detail.incidentKecamatan ?? detail.kecamatan}`
                : null,
            detail.crossBorderTargetCity ?? detail.incidentKota ?? detail.kota,
        ]
            .filter(Boolean)
            .join(', ') || 'Wilayah belum tercatat';

    const [{ elapsed, pct }] = useState(() =>
        computeElapsedObservationDays(
            detail.incidentAt,
            detail.observationTargetEndDate,
        ),
    );

    return (
        <div className="space-y-4">
            {canViewAnimalMonitoring && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2.5">
                            <span className="grid size-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                <PawPrint className="size-4" aria-hidden />
                            </span>
                            <span>
                                Pemantauan Hewan 14 Hari (Tindak Lanjut DKPPP)
                            </span>
                        </span>
                    }
                    subtitle={
                        detail.observationTargetEndDate
                            ? `Target akhir observasi H-14: ${formatDate(detail.observationTargetEndDate)}`
                            : 'Koordinasi DKPPP / Puskeswan — terpisah dari status klinis pasien'
                    }
                    aside={
                        <StatusText
                            tone={
                                GHPR_OBSERVATION_TONE[detail.observationResult]
                            }
                        >
                            {animalCompleted
                                ? `Selesai Dipantau · ${GHPR_OBSERVATION_LABEL[detail.observationResult]}`
                                : GHPR_OBSERVATION_LABEL[
                                      detail.observationResult
                                  ]}
                        </StatusText>
                    }
                >
                    {/* Field Context & 14-Day Progress Strip */}
                    <div className="mb-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--ground)]/65 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge
                                variant="outline"
                                className="bg-[var(--surface)]"
                            >
                                <PawPrint
                                    className="mr-1 size-3 text-emerald-600"
                                    aria-hidden
                                />
                                {GHPR_ANIMAL_LABEL[detail.animalType]} ·{' '}
                                {
                                    GHPR_ANIMAL_OWNERSHIP_LABEL[
                                        detail.animalOwnership
                                    ]
                                }
                            </Badge>
                            <Badge
                                variant="outline"
                                className="bg-[var(--surface)]"
                            >
                                <MapPin
                                    className="mr-1 size-3 text-sky-600"
                                    aria-hidden
                                />
                                {locationText}
                            </Badge>
                            {detail.phonePrimary && (
                                <a
                                    href={`tel:${detail.phonePrimary}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-foreground transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                >
                                    <Phone
                                        className="size-3 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    {detail.phonePrimary}
                                </a>
                            )}
                        </div>

                        {animalCompleted &&
                        detail.animalMonitoringCompletedAt ? (
                            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-50/80 px-3 py-2 text-[12px] text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
                                <CheckCircle2
                                    className="size-4 shrink-0 text-emerald-600"
                                    aria-hidden
                                />
                                <span>
                                    Pemantauan hewan diselesaikan pada{' '}
                                    <strong>
                                        {formatDate(
                                            detail.animalMonitoringCompletedAt,
                                        )}
                                    </strong>
                                    {detail.disnakOfficerName
                                        ? ` oleh ${detail.disnakOfficerName}`
                                        : detail.animalMonitoringCompletedByName
                                          ? ` oleh ${detail.animalMonitoringCompletedByName}`
                                          : ''}
                                    .
                                </span>
                            </div>
                        ) : (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11.5px]">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                        <CalendarClock
                                            className="size-3.5 text-amber-600"
                                            aria-hidden
                                        />
                                        Rentang Observasi H0 (
                                        {formatDate(detail.incidentAt)}) – H14{' '}
                                        {detail.observationTargetEndDate
                                            ? `(${formatDate(detail.observationTargetEndDate)})`
                                            : ''}
                                    </span>
                                    <span className="font-mono font-semibold text-muted-foreground">
                                        Hari ke-{elapsed} dari 14 hari
                                    </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    <div
                                        className="h-full rounded-full bg-amber-500 transition-all"
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {canEditAnimalForm ? (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <p className="text-[12px] font-semibold text-foreground">
                                    Hasil Observasi HPR (14 Hari)
                                </p>
                                <div
                                    role="radiogroup"
                                    aria-label="Hasil Observasi HPR (14 Hari)"
                                    className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
                                >
                                    {DKPPP_EDITABLE_RESULTS.map((option) => {
                                        const cfg = RESULT_CARD_STYLE[option];
                                        const Icon = cfg.icon;
                                        const selected =
                                            effectiveAnimalResult === option;
                                        return (
                                            <button
                                                key={option}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                onClick={() =>
                                                    setObsResult(option)
                                                }
                                                className={cn(
                                                    'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-left transition-all',
                                                    selected
                                                        ? cfg.activeCls
                                                        : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]/60',
                                                )}
                                            >
                                                <Icon
                                                    className="mt-0.5 size-4 shrink-0"
                                                    aria-hidden
                                                />
                                                <div className="min-w-0">
                                                    <p className="text-[12.5px] font-semibold leading-tight">
                                                        {
                                                            GHPR_OBSERVATION_LABEL[
                                                                option
                                                            ]
                                                        }
                                                    </p>
                                                    <p className="mt-0.5 text-[11px] opacity-80">
                                                        {cfg.desc}
                                                    </p>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="ghpr-disnak-officer"
                                        className="mb-1 block text-[12px] font-medium"
                                    >
                                        Petugas DKPPP / Medik Veteriner
                                    </label>
                                    <Input
                                        id="ghpr-disnak-officer"
                                        value={disnakOfficer}
                                        onChange={(e) =>
                                            setDisnakOfficer(e.target.value)
                                        }
                                        placeholder="Nama petugas / dokter hewan"
                                    />
                                </div>
                                <div className="space-y-1.5 pt-1">
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
                                        <input
                                            type="checkbox"
                                            checked={labTested}
                                            onChange={(e) =>
                                                setLabTested(e.target.checked)
                                            }
                                            className="size-4 accent-[var(--accent)]"
                                        />
                                        <span>
                                            Kirim Spesimen Otak HPR ke Lab
                                            Veteriner
                                        </span>
                                    </label>
                                    {labTested && (
                                        <select
                                            aria-label="Hasil laboratorium veteriner"
                                            value={labResult}
                                            onChange={(e) =>
                                                setLabResult(
                                                    e.target.value as
                                                        | 'PENDING'
                                                        | 'POSITIVE'
                                                        | 'NEGATIVE',
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                                        >
                                            <option value="PENDING">
                                                Menunggu Hasil Lab
                                            </option>
                                            <option value="NEGATIVE">
                                                Negatif Rabies
                                            </option>
                                            <option value="POSITIVE">
                                                Positif Rabies (Alert KLB)
                                            </option>
                                        </select>
                                    )}
                                </div>
                                <div className="space-y-1 sm:col-span-2">
                                    <label
                                        htmlFor="ghpr-obs-notes"
                                        className="block text-[12px] font-medium"
                                    >
                                        Keterangan Tindak Lanjut Pemantauan
                                        Hewan{' '}
                                        <span className="text-rose-500">*</span>
                                    </label>
                                    <Textarea
                                        id="ghpr-obs-notes"
                                        rows={3}
                                        value={obsNotes}
                                        onChange={(e) => {
                                            setObsNotes(e.target.value);
                                            if (animalNotesError)
                                                setAnimalNotesError(null);
                                        }}
                                        placeholder="Catatan pemeriksaan fisik, isolasi/pengandangan HPR 14 hari, dan tindak lanjut DKPPP..."
                                    />
                                    {animalNotesError && (
                                        <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                            {animalNotesError}
                                        </p>
                                    )}
                                </div>
                                <div className="flex justify-end sm:col-span-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={pending}
                                        onClick={() => {
                                            if (obsNotes.trim().length < 5) {
                                                setAnimalNotesError(
                                                    'Catat keterangan tindak lanjut pemantauan hewan minimal 5 karakter.',
                                                );
                                                return;
                                            }
                                            runAction(
                                                () =>
                                                    completeAnimalMonitoringAction(
                                                        {
                                                            reportId: detail.id,
                                                            observationResult:
                                                                effectiveAnimalResult,
                                                            observationNotes:
                                                                obsNotes.trim(),
                                                            disnakOfficerName:
                                                                disnakOfficer.trim() ||
                                                                undefined,
                                                            labSpecimenTested:
                                                                labTested,
                                                            labSpecimenResult:
                                                                labTested
                                                                    ? labResult
                                                                    : undefined,
                                                        },
                                                    ),
                                                'Tindak lanjut pemantauan hewan berhasil disimpan.',
                                            );
                                        }}
                                    >
                                        {pending ? (
                                            <Loader2
                                                className="size-4 animate-spin"
                                                aria-hidden
                                            />
                                        ) : isGhprAnimalMonitoringCompleted(
                                              effectiveAnimalResult,
                                          ) ? (
                                            <CheckCircle2
                                                className="size-4"
                                                aria-hidden
                                            />
                                        ) : (
                                            <ShieldCheck
                                                className="size-4"
                                                aria-hidden
                                            />
                                        )}
                                        {isGhprAnimalMonitoringCompleted(
                                            effectiveAnimalResult,
                                        )
                                            ? 'Selesai Pemantauan Hewan'
                                            : 'Simpan Catatan Pemantauan'}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-[12.5px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <StatusText
                                    tone={
                                        GHPR_OBSERVATION_TONE[
                                            detail.observationResult
                                        ]
                                    }
                                >
                                    {
                                        GHPR_OBSERVATION_LABEL[
                                            detail.observationResult
                                        ]
                                    }
                                </StatusText>
                                {detail.labSpecimenTested && (
                                    <Badge
                                        variant={
                                            detail.labSpecimenResult ===
                                            'POSITIVE'
                                                ? 'destructive'
                                                : 'outline'
                                        }
                                        className="text-[11px]"
                                    >
                                        Lab Spesimen:{' '}
                                        {detail.labSpecimenResult === 'POSITIVE'
                                            ? 'Positif Rabies (+)'
                                            : detail.labSpecimenResult ===
                                                'NEGATIVE'
                                              ? 'Negatif (-)'
                                              : 'Menunggu Hasil'}
                                    </Badge>
                                )}
                            </div>
                            {detail.disnakOfficerName && (
                                <p className="text-[12px] text-muted-foreground">
                                    Petugas DKPPP / Medik Veteriner:{' '}
                                    <strong className="text-foreground">
                                        {detail.disnakOfficerName}
                                    </strong>
                                </p>
                            )}
                            <div className="rounded-lg border border-[var(--border)] bg-[var(--ground)]/60 p-2.5 text-[12.5px] text-muted-foreground">
                                {detail.observationNotes?.trim() ||
                                    'Belum ada keterangan tindak lanjut pemantauan hewan dari DKPPP.'}
                            </div>
                            <p className="text-[11.5px] italic text-muted-foreground">
                                Hanya lihat — tindak lanjut pemantauan hewan
                                hanya dapat diinput oleh petugas DKPPP.
                            </p>
                        </div>
                    )}
                </Panel>
            )}

            <Panel
                padded
                title={
                    <span className="flex items-center gap-2.5">
                        <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                            <Stethoscope className="size-4" aria-hidden />
                        </span>
                        <span>
                            Status Akhir Pasien (Klinis Faskes / Dinas Kesehatan)
                        </span>
                    </span>
                }
                subtitle={
                    canManageObservation
                        ? 'Diisi oleh petugas medis Puskesmas, Rabies Center, atau Dinas Kesehatan.'
                        : 'Hanya lihat — diisi oleh fasilitas kesehatan atau Dinas Kesehatan.'
                }
            >
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                        <label
                            htmlFor="ghpr-patient-outcome"
                            className="mb-1 block text-[12px] font-medium"
                        >
                            Status Akhir Pasien
                        </label>
                        <select
                            id="ghpr-patient-outcome"
                            disabled={!canManageObservation}
                            value={outcome}
                            onChange={(e) =>
                                setOutcome(
                                    e.target.value as GhprPatientOutcome,
                                )
                            }
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                        >
                            {GHPR_PATIENT_OUTCOMES.map((o) => (
                                <option key={o} value={o}>
                                    {GHPR_PATIENT_OUTCOME_LABEL[o]}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label
                            htmlFor="ghpr-outcome-notes"
                            className="mb-1 block text-[12px] font-medium"
                        >
                            Catatan Klinis Pasien
                        </label>
                        <Input
                            id="ghpr-outcome-notes"
                            disabled={!canManageObservation}
                            value={outcomeNotes}
                            onChange={(e) => setOutcomeNotes(e.target.value)}
                            placeholder="Catatan klinis / status akhir pasien (opsional)"
                        />
                    </div>
                    {canManageObservation && (
                        <div className="flex justify-end sm:col-span-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={pending}
                                onClick={() =>
                                    runAction(
                                        () =>
                                            updateObservationAction({
                                                reportId: detail.id,
                                                observationResult: obsResult,
                                                observationNotes: obsNotes,
                                                disnakOfficerName:
                                                    disnakOfficer,
                                                labSpecimenTested: labTested,
                                                labSpecimenResult: labTested
                                                    ? labResult
                                                    : undefined,
                                                patientOutcome: outcome,
                                                outcomeNotes,
                                            }),
                                        'Status akhir pasien diperbarui.',
                                    )
                                }
                            >
                                {pending ? (
                                    <Loader2
                                        className="size-4 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <Stethoscope
                                        className="size-4"
                                        aria-hidden
                                    />
                                )}
                                Simpan Status Pasien
                            </Button>
                        </div>
                    )}
                </div>
            </Panel>

            <Panel
                padded
                title={
                    <span className="flex items-center gap-2.5">
                        <span className="grid size-7 place-items-center rounded-lg bg-[var(--raised)] text-muted-foreground">
                            <History className="size-4" aria-hidden />
                        </span>
                        <span>Riwayat Penanganan Kasus</span>
                    </span>
                }
            >
                {detail.history.length === 0 ? (
                    <p className="text-[12.5px] text-muted-foreground">
                        Belum ada riwayat tercatat.
                    </p>
                ) : (
                    <ol className="relative ml-2 space-y-4 border-l border-[var(--border)] pl-5 text-[12.5px]">
                        {detail.history.map((h, idx) => (
                            <li key={h.id} className="relative">
                                <span
                                    className={cn(
                                        'absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-[var(--surface)]',
                                        idx === 0
                                            ? 'bg-[var(--accent)]'
                                            : 'bg-muted-foreground/45',
                                    )}
                                    aria-hidden
                                />
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <strong className="text-foreground">
                                        {h.performedByName ?? 'Sistem'}
                                    </strong>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                        {h.createdAt.toLocaleString('id-ID', {
                                            timeZone: 'Asia/Jakarta',
                                        })}
                                    </span>
                                </div>
                                <p className="mt-0.5 text-muted-foreground">
                                    {h.description}
                                </p>
                            </li>
                        ))}
                    </ol>
                )}
            </Panel>
        </div>
    );
}
