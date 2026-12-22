'use client';

import {
    CheckCircle2,
    ExternalLink,
    MapPin,
    PawPrint,
    Phone,
    ShieldAlert,
    User,
    XCircle,
} from 'lucide-react';
import { PatientMapPanel } from '@/components/reports/patient-map-panel';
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
        <div className={cn('min-w-0', fullWidth && 'sm:col-span-2')}>
            <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                {label}
            </dt>
            <dd className="mt-1 text-[13px] leading-relaxed text-foreground">
                {children}
            </dd>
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
                  cls: 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
              }
            : detail.animalVaccinatedLastYear === 'TIDAK'
              ? {
                    label: 'Vaksin 1 th: Tidak',
                    cls: 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                }
              : {
                    label: 'Vaksin 1 th: Tidak Tahu',
                    cls: 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                };

    const rtRwText =
        detail.rt || detail.rw
            ? `RT ${detail.rt ?? '-'}/RW ${detail.rw ?? '-'}`
            : null;
    const addressHasRtRw = Boolean(
        detail.patientAddress && /\bRT\b/i.test(detail.patientAddress),
    );
    const fullDomicileText = [
        detail.patientAddress,
        addressHasRtRw ? null : rtRwText,
        detail.kelurahan ? `Kel. ${detail.kelurahan}` : null,
        detail.kecamatan ? `Kec. ${detail.kecamatan}` : null,
        detail.kota,
        detail.provinsi,
    ]
        .filter(Boolean)
        .join(', ');

    const hasCoordinates =
        typeof detail.latitude === 'number' &&
        typeof detail.longitude === 'number' &&
        Number.isFinite(detail.latitude) &&
        Number.isFinite(detail.longitude);

    return (
        <div className="space-y-4">
            {/* Panel 1: Identitas & Kontak */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <User
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                        <span>Identitas &amp; Kontak Pasien</span>
                    </span>
                }
            >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                    <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[var(--accent)]/25 bg-[var(--active)] text-[13px] font-semibold text-[var(--accent)]">
                            {getInitials(detail.patientName)}
                        </span>
                        <div className="min-w-0">
                            <p
                                className="truncate text-[15px] font-semibold text-foreground"
                                title={detail.patientName}
                            >
                                {detail.patientName}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground tabular-nums">
                                <span>
                                    {detail.patientGender === 'L'
                                        ? 'Laki-laki'
                                        : 'Perempuan'}
                                </span>
                                <span aria-hidden>·</span>
                                <span>
                                    {detail.patientAge} tahun (
                                    {detail.patientAge < 15
                                        ? '<15 Th'
                                        : '≥15 Th'}
                                    )
                                </span>
                                {detail.patientOccupation && (
                                    <>
                                        <span aria-hidden>·</span>
                                        <span>{detail.patientOccupation}</span>
                                    </>
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {detail.phonePrimary && (
                            <a
                                href={`tel:${detail.phonePrimary}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[12px] font-medium text-foreground tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-[0.97]"
                            >
                                <Phone
                                    className="size-3.5 text-[var(--accent)]"
                                    aria-hidden
                                />
                                {detail.phonePrimary}
                            </a>
                        )}
                        {detail.phoneSecondary && (
                            <a
                                href={`tel:${detail.phoneSecondary}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[12px] text-muted-foreground tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--accent)] hover:text-foreground active:scale-[0.97]"
                            >
                                <Phone className="size-3.5" aria-hidden />
                                {detail.phoneSecondary}
                            </a>
                        )}
                    </div>
                </div>

                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pt-4 sm:grid-cols-3">
                    <DetailField label="NIK">
                        <span className="font-mono text-[13px] tabular-nums">
                            {detail.patientNik || '—'}
                        </span>
                    </DetailField>
                    <DetailField label="Tempat &amp; Tanggal Lahir">
                        {detail.patientBirthPlace
                            ? `${detail.patientBirthPlace}, `
                            : ''}
                        <span className="font-mono tabular-nums">
                            {birthStr}
                        </span>
                    </DetailField>
                    <DetailField label="Nomor RM (Arsip)">
                        <span className="font-mono tabular-nums">
                            {detail.medicalRecordNumber || '—'}
                        </span>
                    </DetailField>
                </dl>
            </Panel>

            {/* Panel 2: Kejadian, Domisili & Geospasial */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <MapPin
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                        <span>Kejadian, Domisili &amp; Geospasial</span>
                    </span>
                }
                aside={
                    Boolean(detail.crossBorderTargetCity?.trim()) ? (
                        <Badge
                            variant="outline"
                            className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[11px] font-medium text-[var(--pill-warning-ink)]"
                        >
                            Luar Wilayah · {detail.crossBorderTargetCity}
                        </Badge>
                    ) : undefined
                }
            >
                <div className="divide-y divide-[var(--rule)]">
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                        <DetailField label="Tanggal Berobat">
                            <span className="font-medium tabular-nums">
                                {(
                                    detail.treatmentDate ?? detail.incidentAt
                                ).toLocaleDateString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    dateStyle: 'medium',
                                })}
                            </span>
                            {!detail.treatmentDate && (
                                <span className="ml-1.5 text-[11.5px] text-muted-foreground">
                                    (dari tanggal kejadian)
                                </span>
                            )}
                        </DetailField>
                        <DetailField label="Waktu Kejadian">
                            <span className="font-medium tabular-nums">
                                {detail.incidentAt.toLocaleString('id-ID', {
                                    timeZone: 'Asia/Jakarta',
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}{' '}
                                WIB
                            </span>
                        </DetailField>
                    </dl>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 py-4 sm:grid-cols-2">
                        <DetailField label="Alamat Domisili">
                            <span className="[overflow-wrap:anywhere]">
                                {fullDomicileText || '—'}
                            </span>
                        </DetailField>
                        <DetailField label="Lokasi Kejadian">
                            <span className="[overflow-wrap:anywhere]">
                                {detail.incidentSameAsDomicile
                                    ? 'Sama dengan alamat domisili pasien'
                                    : detail.incidentAddress || '—'}
                            </span>
                        </DetailField>
                    </dl>

                    <dl className="py-4">
                        <DetailField label="Kronologi Kejadian" fullWidth>
                            <p className="max-w-[72ch] whitespace-pre-line text-muted-foreground">
                                {detail.chronology ||
                                    'Tidak ada catatan kronologi.'}
                            </p>
                        </DetailField>
                    </dl>

                    <div className="space-y-3 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                Koordinat Geospasial Domisili
                            </p>
                            {hasCoordinates ? (
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="font-mono text-[12px] text-foreground tabular-nums">
                                        {detail.latitude!.toFixed(6)},{' '}
                                        {detail.longitude!.toFixed(6)}
                                    </span>
                                    <a
                                        href={`https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                    >
                                        <span>Buka Maps</span>
                                        <ExternalLink
                                            className="size-3"
                                            aria-hidden
                                        />
                                    </a>
                                </div>
                            ) : (
                                <span className="text-[12px] text-muted-foreground">
                                    Koordinat domisili belum ditandai
                                </span>
                            )}
                        </div>
                        {hasCoordinates && (
                            <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)]">
                                <PatientMapPanel
                                    lat={detail.latitude}
                                    lng={detail.longitude}
                                    interactive={false}
                                    height="220px"
                                />
                            </div>
                        )}
                    </div>
                </div>
            </Panel>

            {/* Panel 3: Hewan, Pajanan & Tatalaksana Awal */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <PawPrint
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                        <span>
                            Hewan Penular, Pajanan &amp; Tatalaksana Awal
                        </span>
                    </span>
                }
            >
                <div className="divide-y divide-[var(--rule)]">
                    <div className="flex flex-wrap items-center gap-2 pb-4">
                        <Badge
                            variant="outline"
                            className="border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] font-semibold text-[var(--pill-neutral-ink)]"
                        >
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
                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]"
                            >
                                Ada Provokasi
                            </Badge>
                        )}
                    </div>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 py-4 sm:grid-cols-2">
                        <DetailField label="Kategori Pajanan &amp; Risiko">
                            <Badge
                                variant="outline"
                                className={cn(
                                    'text-[11.5px] font-semibold',
                                    detail.exposureCategory === 'KATEGORI_3' ||
                                        detail.isHighRiskWound
                                        ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                        : detail.exposureCategory ===
                                            'KATEGORI_2'
                                          ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                          : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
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
                        </DetailField>
                        <DetailField label="Area Tubuh &amp; Jenis Luka">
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
                                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium',
                                        detail.woundWashWithSoap15m
                                            ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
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
                                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium',
                                        detail.woundAntisepticGiven
                                            ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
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
                    </dl>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pt-4 sm:grid-cols-2">
                        <DetailField label="Pemberian VAR &amp; SAR Awal">
                            <p>
                                VAR:{' '}
                                <strong className="font-semibold">
                                    {detail.varGiven ? 'Ya' : 'Tidak'}
                                </strong>
                                {detail.varGiven
                                    ? ` · ${detail.varActionType ?? 'VAR'} · Hari ke-${detail.varInitialDay ?? 0} · ${GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]}`
                                    : ''}
                            </p>
                            <p className="mt-0.5 text-[12px] text-muted-foreground">
                                SAR:{' '}
                                <strong className="font-medium text-foreground">
                                    {detail.sarGiven ? 'Diberikan' : 'Tidak'}
                                </strong>
                                {detail.sarGiven
                                    ? ` · ${detail.sarType ?? ''} ${detail.sarDose ?? ''} (Skin test: ${detail.sarSkinTestResult ?? '-'})`
                                    : ''}
                            </p>
                        </DetailField>

                        <DetailField label="Riwayat PrEP / PEP &amp; Penundaan">
                            <p>
                                PrEP:{' '}
                                <strong className="font-semibold">
                                    {detail.prepStatus === 'PERNAH'
                                        ? 'Pernah'
                                        : 'Belum pernah'}
                                </strong>
                                {' · PEP: '}
                                <strong className="font-semibold">
                                    {pepLabel}
                                </strong>
                                {detail.previousExposureInterval
                                    ? ` (${intervalDisplay})`
                                    : ''}
                            </p>
                            <p className="mt-0.5 text-[12px] text-muted-foreground">
                                Sehat &amp; berpemilik:{' '}
                                <strong className="font-medium text-foreground">
                                    {detail.deferralAnimalHealthyOwned
                                        ? 'Ya'
                                        : 'Tidak'}
                                </strong>
                                {' · Obs. DKPPP 14H: '}
                                <strong className="font-medium text-foreground">
                                    {detail.deferralObservable14d
                                        ? 'Ya'
                                        : 'Tidak'}
                                </strong>
                            </p>
                        </DetailField>
                    </dl>
                </div>
            </Panel>
        </div>
    );
}
