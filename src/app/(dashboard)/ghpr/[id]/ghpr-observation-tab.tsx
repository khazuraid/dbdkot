'use client';

import { useState } from 'react';
import { Loader2, Stethoscope } from 'lucide-react';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_RESULTS,
    GHPR_PATIENT_OUTCOMES,
    GHPR_PATIENT_OUTCOME_LABEL,
    type GhprObservationResult,
    type GhprPatientOutcome,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { updateObservationAction } from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
) => void;

export function GhprObservationTab({
    detail,
    canManageObservation,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    canManageObservation: boolean;
    pending: boolean;
    runAction: RunActionFn;
}) {
    const [obsResult, setObsResult] = useState<GhprObservationResult>(
        detail.observationResult,
    );
    const [obsNotes, setObsNotes] = useState(detail.observationNotes ?? '');
    const [disnakOfficer, setDisnakOfficer] = useState(
        detail.disnakOfficerName ?? '',
    );
    const [labTested, setLabTested] = useState(detail.labSpecimenTested);
    const [labResult, setLabResult] = useState<
        'PENDING' | 'POSITIVE' | 'NEGATIVE'
    >(
        (detail.labSpecimenResult as 'PENDING' | 'POSITIVE' | 'NEGATIVE') ??
            'PENDING',
    );
    const [outcome, setOutcome] = useState<GhprPatientOutcome>(
        detail.patientOutcome,
    );
    const [outcomeNotes, setOutcomeNotes] = useState(detail.outcomeNotes ?? '');

    return (
        <div className="space-y-4">
            <Panel
                padded
                title="Observasi HPR 14 Hari & Outcome Pasien"
                subtitle={
                    detail.observationTargetEndDate
                        ? `Target akhir observasi H-14: ${formatDate(detail.observationTargetEndDate)}`
                        : 'Koordinasi Dinas Peternakan / Puskeswan'
                }
            >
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
                            disabled={!canManageObservation}
                            value={obsResult}
                            onChange={(e) =>
                                setObsResult(
                                    e.target.value as GhprObservationResult,
                                )
                            }
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                        >
                            {GHPR_OBSERVATION_RESULTS.map((o) => (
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
                            Petugas Dinas Peternakan / Puskeswan
                        </label>
                        <Input
                            id="ghpr-disnak-officer"
                            disabled={!canManageObservation}
                            value={disnakOfficer}
                            onChange={(e) => setDisnakOfficer(e.target.value)}
                            placeholder="Nama petugas / dokter hewan"
                        />
                    </div>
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
                    <div className="space-y-1.5 pt-1">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
                            <input
                                type="checkbox"
                                disabled={!canManageObservation}
                                checked={labTested}
                                onChange={(e) => setLabTested(e.target.checked)}
                                className="size-4 accent-[var(--accent)]"
                            />
                            <span>Kirim Spesimen Otak HPR ke Lab Veteriner</span>
                        </label>
                        {labTested && (
                            <select
                                aria-label="Hasil laboratorium veteriner"
                                disabled={!canManageObservation}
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
                                <option value="NEGATIVE">Negatif Rabies</option>
                                <option value="POSITIVE">
                                    Positif Rabies (Alert KLB)
                                </option>
                            </select>
                        )}
                    </div>
                    <div className="sm:col-span-2">
                        <Textarea
                            rows={2}
                            aria-label="Catatan observasi hewan"
                            disabled={!canManageObservation}
                            value={obsNotes}
                            onChange={(e) => setObsNotes(e.target.value)}
                            placeholder="Catatan observasi hewan & koordinasi lintas sektor..."
                        />
                    </div>
                    <div className="sm:col-span-2">
                        <Input
                            aria-label="Catatan outcome pasien"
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
                                        'Observasi HPR & status pasien diperbarui.',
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
                                Simpan Observasi & Outcome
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
