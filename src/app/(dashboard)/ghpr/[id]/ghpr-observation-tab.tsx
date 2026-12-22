'use client';

import {
    ExternalLink,
    History,
    Loader2,
    PawPrint,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    GHPR_PATIENT_OUTCOME_LABEL,
    GHPR_PATIENT_OUTCOMES,
    type GhprPatientOutcome,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { updateObservationAction } from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
) => void;

export function GhprObservationTab({
    detail,
    canManageObservation,
    canViewAnimalMonitoring = false,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    canManageObservation: boolean;
    canViewAnimalMonitoring?: boolean;
    pending: boolean;
    runAction: RunActionFn;
}) {
    const animalCompleted = isGhprAnimalMonitoringCompleted(
        detail.observationResult,
    );
    const [outcome, setOutcome] = useState<GhprPatientOutcome>(
        detail.patientOutcome,
    );
    const [outcomeNotes, setOutcomeNotes] = useState(detail.outcomeNotes ?? '');

    return (
        <div className="space-y-4">
            {canViewAnimalMonitoring && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <PawPrint
                                className="size-4 text-[var(--positive)]"
                                aria-hidden
                            />
                            <span>Ringkasan Pemantauan Hewan (DKPPP)</span>
                        </span>
                    }
                    subtitle="Pengisian dan pembaruan tindak lanjut 14 hari dikelola khusus di halaman Pemantauan Hewan (DKPPP)."
                    aside={
                        <StatusText
                            tone={
                                GHPR_OBSERVATION_TONE[detail.observationResult]
                            }
                        >
                            {animalCompleted
                                ? `Selesai · ${GHPR_OBSERVATION_LABEL[detail.observationResult]}`
                                : GHPR_OBSERVATION_LABEL[
                                      detail.observationResult
                                  ]}
                        </StatusText>
                    }
                >
                    <div className="space-y-3 text-[12.5px]">
                        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
                            <div>
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    {animalCompleted
                                        ? 'Tanggal Selesai'
                                        : 'Target H-14'}
                                </dt>
                                <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                                    {animalCompleted &&
                                    detail.animalMonitoringCompletedAt
                                        ? formatDate(
                                              detail.animalMonitoringCompletedAt,
                                          )
                                        : detail.observationTargetEndDate
                                          ? formatDate(
                                                detail.observationTargetEndDate,
                                            )
                                          : formatDate(detail.incidentAt)}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Petugas DKPPP
                                </dt>
                                <dd className="mt-0.5 font-medium text-foreground">
                                    {detail.disnakOfficerName || '—'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Spesimen Lab Veteriner
                                </dt>
                                <dd className="mt-0.5">
                                    {detail.labSpecimenTested ? (
                                        <Badge
                                            variant="outline"
                                            className={cn(
                                                'text-[11px]',
                                                detail.labSpecimenResult ===
                                                    'POSITIVE'
                                                    ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                    : detail.labSpecimenResult ===
                                                        'NEGATIVE'
                                                      ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                      : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                            )}
                                        >
                                            {detail.labSpecimenResult ===
                                            'POSITIVE'
                                                ? 'Positif Rabies (+)'
                                                : detail.labSpecimenResult ===
                                                    'NEGATIVE'
                                                  ? 'Negatif (-)'
                                                  : 'Menunggu Hasil'}
                                        </Badge>
                                    ) : (
                                        <span className="text-muted-foreground">
                                            Tidak diambil
                                        </span>
                                    )}
                                </dd>
                            </div>
                        </dl>

                        {detail.observationNotes?.trim() && (
                            <p className="border-t border-[var(--rule)] pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                                {detail.observationNotes}
                            </p>
                        )}

                        <div className="flex justify-end border-t border-[var(--rule)] pt-3">
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="active:scale-[0.97]"
                            >
                                <Link href={`/ghpr/pemantauan/${detail.id}`}>
                                    <ExternalLink
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Buka Pemantauan Hewan (DKPPP)
                                </Link>
                            </Button>
                        </div>
                    </div>
                </Panel>
            )}

            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <Stethoscope
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                        <span>
                            Status Akhir Pasien (Klinis Faskes / Dinas
                            Kesehatan)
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
                                setOutcome(e.target.value as GhprPatientOutcome)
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
                                className="active:scale-[0.97]"
                                onClick={() =>
                                    runAction(
                                        () =>
                                            updateObservationAction({
                                                reportId: detail.id,
                                                observationResult:
                                                    detail.observationResult,
                                                observationNotes:
                                                    detail.observationNotes ??
                                                    undefined,
                                                disnakOfficerName:
                                                    detail.disnakOfficerName ??
                                                    undefined,
                                                labSpecimenTested:
                                                    detail.labSpecimenTested,
                                                labSpecimenResult:
                                                    detail.labSpecimenTested &&
                                                    (detail.labSpecimenResult ===
                                                        'POSITIVE' ||
                                                        detail.labSpecimenResult ===
                                                            'NEGATIVE' ||
                                                        detail.labSpecimenResult ===
                                                            'PENDING')
                                                        ? detail.labSpecimenResult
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
                    <span className="flex items-center gap-2">
                        <History
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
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
                                        'absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-[var(--surface)]',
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
                                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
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
