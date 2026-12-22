'use client';

import {
    CheckCircle2,
    MapPin,
    PawPrint,
    Phone,
    ShieldAlert,
    User,
    XCircle,
} from 'lucide-react';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    formatGhprExposureLabel,
    GHPR_ANIMAL_CONDITION_LABEL,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_VAR_REGIMEN_LABEL,
    type GhprAnimalCondition,
} from '@/lib/domain/ghpr-labels';
import { cn } from '@/lib/utils';

function DetailField({
    label,
    children,
    fullWidth,
}: {
    label: string;
    children: React.ReactNode;
    fullWidth?: boolean;
}) {
    return (
        <div className={fullWidth ? 'sm:col-span-2' : undefined}>
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {label}
            </dt>
            <dd className="mt-1 text-[13px] text-foreground">{children}</dd>
        </div>
    );
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'PS';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GhprSummaryTab({ detail }: { detail: GhprReportDetail }) {
    const birthStr = detail.patientBirthDate
        ? toDateIsoJakarta(detail.patientBirthDate)
        : '—';

    const intervalDisplay =
        detail.previousExposureInterval === 'LESS_THAN_3M'
            ? '< 3 bulan'
            : detail.previousExposureInterval === 'BETWEEN_3M_12M'
              ? '3–12 bulan'
              : detail.previousExposureInterval === 'MORE_THAN_12M'
                ? '> 12 bulan'
                : '—';

    const woundWashLabel =
        detail.woundWashTiming === 'LE_12H'
            ? '≤ 12 jam sejak kejadian'
            : detail.woundWashTiming === 'GT_12H'
              ? '> 12 jam sejak kejadian'
              : 'Belum / Tidak dicuci';

    const pepLabel =
        detail.pepStatus === 'PERNAH_LENGKAP'
            ? 'Pernah (Lengkap)'
            : detail.pepStatus === 'PERNAH_2_DOSIS'
              ? 'Pernah (2 dosis)'
              : 'Belum pernah';

    const vaccineChip =
        detail.animalVaccinatedLastYear === 'YA'
            ? {
                  label: 'Vaksin 1 th: Ya',
                  cls: 'border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
              }
            : detail.animalVaccinatedLastYear === 'TIDAK'
              ? {
                    label: 'Vaksin 1 th: Tidak',
                    cls: 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
                }
              : {
                    label: 'Vaksin 1 th: Tidak Tahu',
                    cls: 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
                };

    return (
        <div className="space-y-4">
            {/* Card 1: Identitas & Kontak */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2.5">
                        <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                            <User className="size-4" aria-hidden />
                        </span>
                        <span>Identitas & Kontak Pasien</span>
                    </span>
                }
            >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--ground)]/65 p-3">
                    <div className="flex items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[13px] font-bold text-white">
                            {getInitials(detail.patientName)}
                        </span>
                        <div>
                            <p className="text-[14px] font-semibold text-foreground">
                                {detail.patientName}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                <Badge
                                    variant="outline"
                                    className="text-[10.5px]"
                                >
                                    {detail.patientGender === 'L'
                                        ? 'Laki-laki'
                                        : 'Perempuan'}
                                </Badge>
                                <Badge
                                    variant="outline"
                                    className="text-[10.5px]"
                                >
                                    {detail.patientAge} tahun ·{' '}
                                    {detail.patientAge < 15
                                        ? '<15 Th'
                                        : '≥15 Th'}
                                </Badge>
                                {detail.patientOccupation && (
                                    <span>· {detail.patientOccupation}</span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {detail.phonePrimary && (
                            <a
                                href={`tel:${detail.phonePrimary}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[12px] font-medium text-foreground transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                                <Phone
                                    className="size-3 text-[var(--accent)]"
                                    aria-hidden
                                />
                                {detail.phonePrimary}
                            </a>
                        )}
                        {detail.phoneSecondary && (
                            <a
                                href={`tel:${detail.phoneSecondary}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-[12px] text-muted-foreground transition-colors hover:border-[var(--accent)] hover:text-foreground"
                            >
                                <Phone className="size-3" aria-hidden />
                                {detail.phoneSecondary}
                            </a>
                        )}
                    </div>
                </div>

                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                    <DetailField label="NIK">
                        <span className="rounded bg-[var(--raised)] px-2 py-0.5 font-mono text-[12.5px]">
                            {detail.patientNik || '—'}
                        </span>
                    </DetailField>
                    <DetailField label="Tempat & Tanggal Lahir">
                        {detail.patientBirthPlace
                            ? `${detail.patientBirthPlace}, `
                            : ''}
                        <span className="font-mono">{birthStr}</span>
                    </DetailField>
                    {detail.medicalRecordNumber && (
                        <DetailField label="Nomor RM (Arsip)">
                            <span className="font-mono">
                                {detail.medicalRecordNumber}
                            </span>
                        </DetailField>
                    )}
                </dl>
            </Panel>

            {/* Card 2: Kejadian & Domisili */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2.5">
                        <span className="grid size-7 place-items-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                            <MapPin className="size-4" aria-hidden />
                        </span>
                        <span>Kejadian & Domisili</span>
                    </span>
                }
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--ground)]/50 p-3">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Tanggal Berobat
                            </p>
                            <p className="mt-1 text-[13px] font-semibold text-foreground">
                                {(
                                    detail.treatmentDate ?? detail.incidentAt
                                ).toLocaleDateString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    dateStyle: 'medium',
                                })}
                                {!detail.treatmentDate && (
                                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                        (dari tgl kejadian)
                                    </span>
                                )}
                            </p>
                        </div>
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--ground)]/50 p-3">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Waktu Kejadian
                            </p>
                            <p className="mt-1 text-[13px] font-semibold text-foreground">
                                {detail.incidentAt.toLocaleString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}{' '}
                                WIB
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Alamat Domisili
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                                {detail.patientAddress}
                                {detail.kelurahan
                                    ? `, Kel. ${detail.kelurahan}`
                                    : ''}
                                {detail.kecamatan
                                    ? `, Kec. ${detail.kecamatan}`
                                    : ''}
                                {detail.kota ? `, ${detail.kota}` : ''}
                            </p>
                        </div>
                        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Lokasi Kejadian
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                                {detail.incidentSameAsDomicile
                                    ? 'Sama dengan alamat domisili pasien'
                                    : detail.incidentAddress || '—'}
                            </p>
                        </div>
                    </div>

                    <div className="rounded-lg border border-[var(--border)] bg-[var(--raised)]/35 p-3">
                        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                            Kronologi Kejadian
                        </p>
                        <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-muted-foreground">
                            {detail.chronology ||
                                'Tidak ada catatan kronologi.'}
                        </p>
                    </div>
                </div>
            </Panel>

            {/* Card 3: Hewan, Pajanan & Tatalaksana Awal */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2.5">
                        <span className="grid size-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            <PawPrint className="size-4" aria-hidden />
                        </span>
                        <span>Hewan Penular, Pajanan & Tatalaksana Awal</span>
                    </span>
                }
            >
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--ground)]/60 p-3">
                        <Badge variant="outline" className="font-semibold">
                            <PawPrint className="mr-1 size-3" aria-hidden />
                            {GHPR_ANIMAL_LABEL[detail.animalType]}
                            {detail.animalType === 'LAINNYA' &&
                            detail.animalTypeOther
                                ? ` (${detail.animalTypeOther})`
                                : ''}
                        </Badge>
                        <Badge variant="outline">
                            {
                                GHPR_ANIMAL_OWNERSHIP_LABEL[
                                    detail.animalOwnership
                                ]
                            }
                        </Badge>
                        <Badge variant="outline" className={vaccineChip.cls}>
                            {vaccineChip.label}
                        </Badge>
                        {detail.animalConditionAtIncident && (
                            <Badge variant="outline">
                                Kondisi:{' '}
                                {GHPR_ANIMAL_CONDITION_LABEL[
                                    detail.animalConditionAtIncident as GhprAnimalCondition
                                ] ?? detail.animalConditionAtIncident}
                            </Badge>
                        )}
                        {detail.hasProvocation && (
                            <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                            >
                                Ada Provokasi
                            </Badge>
                        )}
                    </div>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                        <DetailField label="Kategori Pajanan & Risiko">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                    variant={
                                        detail.exposureCategory === 'KATEGORI_3'
                                            ? 'destructive'
                                            : 'outline'
                                    }
                                    className={cn(
                                        detail.exposureCategory ===
                                            'KATEGORI_2' &&
                                            'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                                    )}
                                >
                                    <ShieldAlert
                                        className="mr-1 size-3"
                                        aria-hidden
                                    />
                                    {formatGhprExposureLabel(
                                        detail.exposureCategory,
                                        detail.isHighRiskWound,
                                    )}
                                </Badge>
                            </div>
                        </DetailField>
                        <DetailField label="Area Tubuh & Jenis Luka">
                            <span>{detail.woundAreaSpecific || '—'}</span>
                            {detail.woundType ? (
                                <span className="text-muted-foreground">
                                    {' '}
                                    · {detail.woundType}
                                </span>
                            ) : null}
                        </DetailField>

                        <DetailField label="Tatalaksana Cuci Luka" fullWidth>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline">
                                    {woundWashLabel}
                                </Badge>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium',
                                        detail.woundWashWithSoap15m
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {detail.woundWashWithSoap15m ? (
                                        <CheckCircle2
                                            className="size-3"
                                            aria-hidden
                                        />
                                    ) : (
                                        <XCircle
                                            className="size-3"
                                            aria-hidden
                                        />
                                    )}
                                    Sabun 15 menit
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium',
                                        detail.woundAntisepticGiven
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {detail.woundAntisepticGiven ? (
                                        <CheckCircle2
                                            className="size-3"
                                            aria-hidden
                                        />
                                    ) : (
                                        <XCircle
                                            className="size-3"
                                            aria-hidden
                                        />
                                    )}
                                    Antiseptik
                                </span>
                            </div>
                        </DetailField>

                        <DetailField label="Pemberian VAR & SAR Awal">
                            <div className="space-y-1 rounded-lg border border-[var(--border)] bg-[var(--ground)]/50 p-2.5 text-[12.5px]">
                                <div>
                                    VAR:{' '}
                                    <strong>
                                        {detail.varGiven ? 'Ya' : 'Tidak'}
                                    </strong>
                                    {detail.varGiven
                                        ? ` · ${detail.varActionType ?? 'VAR'} · Hari ke-${detail.varInitialDay ?? 0} · ${GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]}`
                                        : ''}
                                </div>
                                <div className="text-[12px] text-muted-foreground">
                                    SAR:{' '}
                                    <strong className="text-foreground">
                                        {detail.sarGiven
                                            ? 'Diberikan'
                                            : 'Tidak'}
                                    </strong>
                                    {detail.sarGiven
                                        ? ` · ${detail.sarType ?? ''} ${detail.sarDose ?? ''} (Skin test: ${detail.sarSkinTestResult ?? '-'})`
                                        : ''}
                                </div>
                            </div>
                        </DetailField>

                        <DetailField label="Riwayat PrEP / PEP & Penundaan">
                            <div className="space-y-1 rounded-lg border border-[var(--border)] bg-[var(--ground)]/50 p-2.5 text-[12.5px]">
                                <div>
                                    PrEP:{' '}
                                    <strong>
                                        {detail.prepStatus === 'PERNAH'
                                            ? 'Pernah'
                                            : 'Belum pernah'}
                                    </strong>
                                    {' · PEP: '}
                                    <strong>{pepLabel}</strong>
                                    {detail.previousExposureInterval
                                        ? ` (${intervalDisplay})`
                                        : ''}
                                </div>
                                <div className="text-[12px] text-muted-foreground">
                                    Sehat & berpemilik:{' '}
                                    <strong className="text-foreground">
                                        {detail.deferralAnimalHealthyOwned
                                            ? 'Ya'
                                            : 'Tidak'}
                                    </strong>
                                    {' · Obs. Disnak 14H: '}
                                    <strong className="text-foreground">
                                        {detail.deferralObservable14d
                                            ? 'Ya'
                                            : 'Tidak'}
                                    </strong>
                                </div>
                            </div>
                        </DetailField>
                    </dl>
                </div>
            </Panel>
        </div>
    );
}
