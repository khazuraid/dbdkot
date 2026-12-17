'use client';

import type { GhprReportDetail } from '@/lib/domain/ghpr';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import {
    GHPR_ANIMAL_CONDITION_LABEL,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_VAR_REGIMEN_LABEL,
    type GhprAnimalCondition,
} from '@/lib/domain/ghpr-labels';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';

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
            <dt className="text-[11.5px] font-medium text-muted-foreground">
                {label}
            </dt>
            <dd className="mt-0.5 text-[13px] text-foreground">{children}</dd>
        </div>
    );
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

    return (
        <div className="space-y-4">
            {/* Card 1: Identitas & Kontak */}
            <Panel padded title="Identitas & Kontak Pasien">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                    <DetailField label="Nama Pasien">
                        <span className="font-medium">{detail.patientName}</span>
                    </DetailField>
                    <DetailField label="NIK">
                        <span className="font-mono">
                            {detail.patientNik || '—'}
                        </span>
                    </DetailField>
                    <DetailField label="Tempat, Tanggal Lahir & Umur">
                        {detail.patientBirthPlace
                            ? `${detail.patientBirthPlace}, `
                            : ''}
                        <span className="font-mono">{birthStr}</span>{' '}
                        <span className="text-muted-foreground">
                            ({detail.patientAge} th ·{' '}
                            {detail.patientAge < 15 ? '<15 Th' : '≥15 Th'})
                        </span>
                    </DetailField>
                    <DetailField label="Jenis Kelamin">
                        {detail.patientGender === 'L'
                            ? 'Laki-laki (L)'
                            : 'Perempuan (P)'}
                    </DetailField>
                    <DetailField label="No. HP Utama & Cadangan">
                        <span className="font-mono">
                            {detail.phonePrimary || '—'}
                        </span>
                        {detail.phoneSecondary ? (
                            <span className="font-mono text-muted-foreground">
                                {' '}
                                · {detail.phoneSecondary}
                            </span>
                        ) : null}
                    </DetailField>
                    {detail.patientOccupation && (
                        <DetailField label="Pekerjaan">
                            {detail.patientOccupation}
                        </DetailField>
                    )}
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
            <Panel padded title="Kejadian & Domisili">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                    <DetailField label="Tanggal Berobat">
                        {(detail.treatmentDate ?? detail.incidentAt).toLocaleDateString(
                            'id-ID',
                            {
                                timeZone: 'Asia/Jakarta',
                                dateStyle: 'medium',
                            },
                        )}
                        {!detail.treatmentDate && (
                            <span className="ml-1.5 text-[11.5px] text-muted-foreground">
                                (dari tgl kejadian)
                            </span>
                        )}
                    </DetailField>
                    <DetailField label="Waktu Kejadian">
                        {detail.incidentAt.toLocaleString('id-ID', {
                            timeZone: 'Asia/Jakarta',
                            dateStyle: 'medium',
                            timeStyle: 'short',
                        })}{' '}
                        WIB
                    </DetailField>
                    <DetailField label="Alamat Lokasi Kejadian">
                        {detail.incidentSameAsDomicile
                            ? 'Sama dengan alamat domisili'
                            : (detail.incidentAddress || '—')}
                    </DetailField>
                    <DetailField label="Alamat Domisili" fullWidth>
                        {detail.patientAddress}
                        {detail.kelurahan ? `, Kel. ${detail.kelurahan}` : ''}
                        {detail.kecamatan ? `, Kec. ${detail.kecamatan}` : ''}
                        {detail.kota ? `, ${detail.kota}` : ''}
                    </DetailField>
                    <DetailField label="Kronologi Kejadian" fullWidth>
                        <p className="whitespace-pre-line text-muted-foreground">
                            {detail.chronology || '—'}
                        </p>
                    </DetailField>
                </dl>
            </Panel>

            {/* Card 3: Hewan, Pajanan & Tatalaksana Awal */}
            <Panel padded title="Hewan Penular, Pajanan & Tatalaksana Awal">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                    <DetailField label="Jenis & Kepemilikan HPR">
                        <span className="font-medium">
                            {GHPR_ANIMAL_LABEL[detail.animalType]}
                            {detail.animalType === 'LAINNYA' &&
                            detail.animalTypeOther
                                ? ` (${detail.animalTypeOther})`
                                : ''}
                        </span>{' '}
                        ·{' '}
                        <span className="text-muted-foreground">
                            {GHPR_ANIMAL_OWNERSHIP_LABEL[detail.animalOwnership]}
                        </span>
                        {detail.hasProvocation ? ' · Ada provokasi' : ''}
                    </DetailField>
                    <DetailField label="Kondisi & Imunisasi HPR">
                        {detail.animalConditionAtIncident
                            ? (GHPR_ANIMAL_CONDITION_LABEL[
                                  detail.animalConditionAtIncident as GhprAnimalCondition
                              ] ?? detail.animalConditionAtIncident)
                            : '—'}
                        {' · Vaksin 1 th: '}
                        <strong>
                            {detail.animalVaccinatedLastYear === 'YA'
                                ? 'Ya'
                                : detail.animalVaccinatedLastYear === 'TIDAK'
                                  ? 'Tidak'
                                  : 'Tidak Tahu'}
                        </strong>
                    </DetailField>
                    <DetailField label="Kategori Pajanan & Risiko">
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <Badge
                                variant={
                                    detail.exposureCategory === 'KATEGORI_3'
                                        ? 'destructive'
                                        : 'outline'
                                }
                            >
                                {GHPR_EXPOSURE_LABEL[detail.exposureCategory]}
                            </Badge>
                            <span className="text-[12px] text-muted-foreground">
                                {detail.isHighRiskWound
                                    ? 'Luka risiko tinggi'
                                    : 'Risiko standar'}
                            </span>
                        </div>
                    </DetailField>
                    <DetailField label="Area Tubuh & Jenis Luka">
                        {detail.woundAreaSpecific || '—'}
                        {detail.woundType ? ` · ${detail.woundType}` : ''}
                    </DetailField>
                    <DetailField label="Cuci Luka">
                        {woundWashLabel}
                        <span className="text-muted-foreground">
                            {' '}
                            (Sabun 15 mnt:{' '}
                            {detail.woundWashWithSoap15m ? 'Ya' : 'Tidak'},
                            Antiseptik:{' '}
                            {detail.woundAntisepticGiven ? 'Ya' : 'Tidak'})
                        </span>
                    </DetailField>
                    <DetailField label="Pemberian VAR & SAR Awal">
                        <div>
                            VAR: <strong>{detail.varGiven ? 'Ya' : 'Tidak'}</strong>
                            {detail.varGiven
                                ? ` · ${detail.varActionType ?? 'VAR'} · Hari ke-${detail.varInitialDay ?? 0} · ${GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]}`
                                : ''}
                        </div>
                        <div className="text-[12px] text-muted-foreground">
                            SAR:{' '}
                            <strong className="text-foreground">
                                {detail.sarGiven ? 'Diberikan' : 'Tidak'}
                            </strong>
                            {detail.sarGiven
                                ? ` · ${detail.sarType ?? ''} ${detail.sarDose ?? ''} (Skin test: ${detail.sarSkinTestResult ?? '-'})`
                                : ''}
                        </div>
                    </DetailField>
                    <DetailField label="Riwayat PrEP / PEP Pasien">
                        PrEP:{' '}
                        {detail.prepStatus === 'PERNAH'
                            ? 'Pernah'
                            : 'Belum pernah'}
                        {' · PEP: '}
                        {pepLabel}
                        {detail.previousExposureInterval
                            ? ` (${intervalDisplay})`
                            : ''}
                    </DetailField>
                    <DetailField label="Pertimbangan Penundaan VAR">
                        Sehat & berpemilik:{' '}
                        <strong>
                            {detail.deferralAnimalHealthyOwned ? 'Ya' : 'Tidak'}
                        </strong>
                        {' · Obs. Disnak 14H: '}
                        <strong>
                            {detail.deferralObservable14d ? 'Ya' : 'Tidak'}
                        </strong>
                    </DetailField>
                </dl>
            </Panel>
        </div>
    );
}
