'use client';

import { useState } from 'react';
import {
    CheckCircle2,
    Loader2,
    ShieldCheck,
    Stethoscope,
} from 'lucide-react';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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

export function GhprObservationTab({
    detail,
    actorName,
    canManageObservation,
    canManageAnimalMonitoring,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    actorName: string;
    canManageObservation: boolean;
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

    return (
        <div className="space-y-4">
            <Panel
                padded
                title="Pemantauan Hewan 14 Hari (Tindak Lanjut DKPPP / Kesehatan Hewan)"
                subtitle={
                    detail.observationTargetEndDate
                        ? `Target akhir observasi H-14: ${formatDate(detail.observationTargetEndDate)}`
                        : 'Koordinasi DKPPP / Puskeswan — terpisah dari status klinis pasien'
                }
                aside={
                    <StatusText
                        tone={GHPR_OBSERVATION_TONE[detail.observationResult]}
                    >
                        {animalCompleted
                            ? `Selesai Dipantau · ${GHPR_OBSERVATION_LABEL[detail.observationResult]}`
                            : GHPR_OBSERVATION_LABEL[detail.observationResult]}
                    </StatusText>
                }
            >
                {animalCompleted && detail.animalMonitoringCompletedAt && (
                    <div className="mb-3.5 rounded-[var(--radius-control)] border border-emerald-500/30 bg-emerald-50/70 px-3 py-2 text-[12px] text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                        Pemantauan hewan diselesaikan pada{' '}
                        <strong>
                            {formatDate(detail.animalMonitoringCompletedAt)}
                        </strong>
                        {detail.disnakOfficerName
                            ? ` oleh ${detail.disnakOfficerName}`
                            : detail.animalMonitoringCompletedByName
                              ? ` oleh ${detail.animalMonitoringCompletedByName}`
                              : ''}
                        .
                    </div>
                )}

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                        <label
                            htmlFor="ghpr-obs-result"
                            className="mb-1 block text-[12px] font-medium"
                        >
                            Hasil Observasi HPR (14 Hari)
                        </label>
                        <select
                            id="ghpr-obs-result"
                            disabled={!canEditAnimalForm}
                            value={
                                canEditAnimalForm
                                    ? effectiveAnimalResult
                                    : detail.observationResult
                            }
                            onChange={(e) =>
                                setObsResult(
                                    e.target.value as GhprObservationResult,
                                )
                            }
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                        >
                            {(canEditAnimalForm
                                ? DKPPP_EDITABLE_RESULTS
                                : GHPR_OBSERVATION_RESULTS
                            ).map((o) => (
                                <option key={o} value={o}>
                                    {GHPR_OBSERVATION_LABEL[o]}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label
                            htmlFor="ghpr-disnak-officer"
                            className="mb-1 block text-[12px] font-medium"
                        >
                            Petugas DKPPP / Medik Veteriner
                        </label>
                        <Input
                            id="ghpr-disnak-officer"
                            disabled={!canEditAnimalForm}
                            value={disnakOfficer}
                            onChange={(e) => setDisnakOfficer(e.target.value)}
                            placeholder="Nama petugas / dokter hewan"
                        />
                    </div>
                    <div className="space-y-1.5 pt-1 sm:col-span-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
                            <input
                                type="checkbox"
                                disabled={!canEditAnimalForm}
                                checked={labTested}
                                onChange={(e) => setLabTested(e.target.checked)}
                                className="size-4 accent-[var(--accent)]"
                            />
                            <span>Kirim Spesimen Otak HPR ke Lab Veteriner</span>
                        </label>
                        {labTested && (
                            <select
                                aria-label="Hasil laboratorium veteriner"
                                disabled={!canEditAnimalForm}
                                value={labResult}
                                onChange={(e) =>
                                    setLabResult(
                                        e.target.value as
                                            | 'PENDING'
                                            | 'POSITIVE'
                                            | 'NEGATIVE',
                                    )
                                }
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] sm:max-w-xs"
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
                    <div className="space-y-1 sm:col-span-2">
                        <label
                            htmlFor="ghpr-obs-notes"
                            className="block text-[12px] font-medium"
                        >
                            Keterangan Tindak Lanjut Pemantauan Hewan{' '}
                            {canEditAnimalForm && (
                                <span className="text-rose-500">*</span>
                            )}
                        </label>
                        <Textarea
                            id="ghpr-obs-notes"
                            rows={2}
                            disabled={!canEditAnimalForm}
                            value={obsNotes}
                            onChange={(e) => {
                                setObsNotes(e.target.value);
                                if (animalNotesError) setAnimalNotesError(null);
                            }}
                            placeholder="Catatan pemeriksaan fisik, isolasi/pengandangan HPR 14 hari, dan tindak lanjut DKPPP..."
                        />
                        {animalNotesError && (
                            <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                {animalNotesError}
                            </p>
                        )}
                    </div>
                    {canEditAnimalForm && (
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
                                            completeAnimalMonitoringAction({
                                                reportId: detail.id,
                                                observationResult:
                                                    effectiveAnimalResult,
                                                observationNotes:
                                                    obsNotes.trim(),
                                                disnakOfficerName:
                                                    disnakOfficer.trim() ||
                                                    undefined,
                                                labSpecimenTested: labTested,
                                                labSpecimenResult: labTested
                                                    ? labResult
                                                    : undefined,
                                            }),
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
                    )}
                </div>
            </Panel>

            <Panel
                padded
                title="Status Akhir Pasien (Klinis Faskes / Dinas Kesehatan)"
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

            <Panel padded title="Riwayat Penanganan Kasus">
                {detail.history.length === 0 ? (
                    <p className="text-[12.5px] text-muted-foreground">
                        Belum ada riwayat tercatat.
                    </p>
                ) : (
                    <ul className="space-y-2.5 text-[12.5px]">
                        {detail.history.map((h) => (
                            <li
                                key={h.id}
                                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-2 last:border-b-0 last:pb-0"
                            >
                                <span>
                                    <strong className="text-foreground">
                                        {h.performedByName ?? 'Sistem'}:
                                    </strong>{' '}
                                    {h.description}
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                    {h.createdAt.toLocaleString('id-ID', {
                                        timeZone: 'Asia/Jakarta',
                                    })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
        </div>
    );
}
