'use client';

import {
    Activity,
    ExternalLink,
    MapPin,
    Phone,
    ShieldAlert,
    User,
} from 'lucide-react';
import { PatientMapPanel } from '@/components/reports/patient-map-panel';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_SYMPTOM_TAGS,
} from '@/lib/domain/paghbtb-labels';
import { cn } from '@/lib/utils';

const BODY_MAP = new Map<string, string>(
    PAGHBTB_BODY_AREA_TAGS.map((t) => [t.key, t.label]),
);
const SYMPTOM_MAP = new Map<string, string>(
    PAGHBTB_SYMPTOM_TAGS.map((t) => [t.key, t.label]),
);
const FIRST_AID_MAP = new Map<string, string>(
    PAGHBTB_FIRST_AID_TAGS.map((t) => [t.key, t.label]),
);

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

function fmtDate(v?: Date | string | null, withTime = false): string {
    if (!v) return '—';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        dateStyle: 'medium',
        ...(withTime ? { timeStyle: 'short' } : {}),
    }).format(d);
}

function getEnvenomationBadgeClass(grade: string): string {
    if (
        grade === 'SISTEMIK_NEUROTOKSIK' ||
        grade === 'SISTEMIK_HEMATOTOKSIK' ||
        grade === 'KARDIOVASKULAR_RENAL'
    ) {
        return 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]';
    }
    if (grade === 'LOKAL' || grade === 'KERACUNAN_TUMBUHAN_JAMUR') {
        return 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

export function PaghbtbSummaryTab({ detail }: { detail: PaghbtbReportDetail }) {
    const birthStr = detail.patientBirthDate
        ? toDateIsoJakarta(detail.patientBirthDate)
        : '—';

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

    const incidentLoc = detail.incidentSameAsDomicile
        ? 'Sama dengan alamat domisili pasien'
        : [
              detail.incidentAddress,
              detail.incidentKelurahan
                  ? `Kel. ${detail.incidentKelurahan}`
                  : null,
              detail.incidentKecamatan
                  ? `Kec. ${detail.incidentKecamatan}`
                  : null,
              detail.incidentKota,
          ]
              .filter(Boolean)
              .join(', ') || '—';

    const bodyText =
        detail.affectedBodyAreas.length > 0
            ? detail.affectedBodyAreas
                  .map((k) => BODY_MAP.get(k) ?? k)
                  .join(', ') +
              (detail.affectedBodyDetail
                  ? ` (${detail.affectedBodyDetail})`
                  : '')
            : detail.affectedBodyDetail || '—';

    const firstAidText =
        detail.firstAidTags.length > 0
            ? detail.firstAidTags.map((k) => FIRST_AID_MAP.get(k) ?? k)
            : [];

    const hasCoordinates =
        typeof detail.latitude === 'number' &&
        typeof detail.longitude === 'number' &&
        Number.isFinite(detail.latitude) &&
        Number.isFinite(detail.longitude);

    const envenomationLabel =
        PAGHBTB_ENVENOMATION_LABEL[detail.envenomationGrade] ??
        detail.envenomationGrade;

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
                                <span>{detail.patientAge} tahun</span>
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
                                {fmtDate(
                                    detail.treatmentDate ?? detail.incidentAt,
                                )}
                            </span>
                            {!detail.treatmentDate && (
                                <span className="ml-1.5 text-[11.5px] text-muted-foreground">
                                    (dari tanggal kejadian)
                                </span>
                            )}
                        </DetailField>
                        <DetailField label="Waktu Kejadian">
                            <span className="font-medium tabular-nums">
                                {fmtDate(detail.incidentAt, true)} WIB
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
                                {incidentLoc}
                            </span>
                        </DetailField>
                    </dl>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 py-4 sm:grid-cols-2">
                        <DetailField label="Aktivitas Saat Kejadian">
                            {detail.activityAtIncident || '—'}
                        </DetailField>
                        <DetailField label="Kronologi Kejadian">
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
                                    Belum diisi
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

            {/* Panel 3: Paparan, Envenomasi & Tatalaksana (15 Baris Kemenkes) */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <ShieldAlert
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                        <span>
                            Paparan, Envenomasi &amp; Tatalaksana (Kemenkes RI)
                        </span>
                    </span>
                }
            >
                <div className="divide-y divide-[var(--rule)]">
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                        <DetailField label="8. Jenis Hewan / Tumbuhan">
                            <span className="font-medium text-foreground">
                                {getPaghbtbAgentLabel(detail.agentType)}
                            </span>
                            {detail.agentDetail && (
                                <span className="text-muted-foreground">
                                    {' '}
                                    ({detail.agentDetail})
                                </span>
                            )}
                            <p className="mt-0.5 text-[12px] text-muted-foreground">
                                {PAGHBTB_AGENT_CATEGORY_LABEL[
                                    detail.agentCategory
                                ] ?? detail.agentCategory}
                            </p>
                        </DetailField>
                        <DetailField label="9–10. Mekanisme &amp; Jumlah">
                            <span className="tabular-nums">
                                {PAGHBTB_MECHANISM_LABEL[
                                    detail.exposureMechanism
                                ] ?? detail.exposureMechanism}{' '}
                                · {detail.biteCount} kali
                            </span>
                        </DetailField>
                        <DetailField label="11. Bagian Tubuh Terkena">
                            {bodyText}
                        </DetailField>
                        <DetailField label="Derajat Envenomasi">
                            <Badge
                                variant="outline"
                                className={cn(
                                    'text-[11px] font-semibold',
                                    getEnvenomationBadgeClass(
                                        detail.envenomationGrade,
                                    ),
                                )}
                            >
                                {envenomationLabel}
                            </Badge>
                        </DetailField>
                    </dl>

                    {detail.symptomTags.length > 0 && (
                        <dl className="py-4">
                            <DetailField label="Gejala Klinis Tercatat" fullWidth>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                    {detail.symptomTags.map((k) => (
                                        <Badge
                                            key={k}
                                            variant="outline"
                                            className="border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[11px] text-[var(--pill-neutral-ink)]"
                                        >
                                            {SYMPTOM_MAP.get(k) ?? k}
                                        </Badge>
                                    ))}
                                </div>
                            </DetailField>
                        </dl>
                    )}

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 py-4 sm:grid-cols-2">
                        <DetailField
                            label="12. Tatalaksana Awal IGD"
                            fullWidth
                        >
                            {firstAidText.length > 0 && (
                                <div className="mb-1.5 flex flex-wrap gap-1.5">
                                    {firstAidText.map((label) => (
                                        <Badge
                                            key={label}
                                            variant="outline"
                                            className="border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[11px] text-[var(--pill-info-ink)]"
                                        >
                                            {label}
                                        </Badge>
                                    ))}
                                </div>
                            )}
                            <p className="whitespace-pre-line text-muted-foreground">
                                {detail.igdInitialTreatment ||
                                    (firstAidText.length > 0 ? '' : '—')}
                            </p>
                        </DetailField>
                        <DetailField label="13. Rencana Rawat">
                            {PAGHBTB_CARE_PLAN_LABEL[detail.carePlan] ??
                                detail.carePlan}
                        </DetailField>
                        <DetailField label="14. Tatalaksana Lanjutan DPJP">
                            {detail.dpjpName && (
                                <span className="font-medium text-foreground">
                                    DPJP: {detail.dpjpName}
                                    {detail.dpjpFollowUpTreatment ? ' — ' : ''}
                                </span>
                            )}
                            <span className="whitespace-pre-line text-muted-foreground">
                                {detail.dpjpFollowUpTreatment ||
                                    (detail.dpjpName ? '' : '—')}
                            </span>
                        </DetailField>
                    </dl>

                    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pt-4 sm:grid-cols-2">
                        <DetailField label="15. Anti Venom (SABU)">
                            {detail.antivenomGiven ? (
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge
                                            variant="outline"
                                            className="border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[11px] font-medium text-[var(--pill-positive-ink)]"
                                        >
                                            Diberikan ·{' '}
                                            {detail.antivenomTotalVials ??
                                                detail.antivenomVialCount ??
                                                '?'}{' '}
                                            vial
                                        </Badge>
                                        {detail.antivenomAdverseReaction && (
                                            <Badge
                                                variant="outline"
                                                className="border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[11px] font-medium text-[var(--pill-negative-ink)]"
                                            >
                                                KIPI:{' '}
                                                {detail.antivenomAdverseNotes ??
                                                    'Ya'}
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="text-[12px] text-muted-foreground tabular-nums">
                                        {detail.antivenomType
                                            ? (PAGHBTB_ANTIVENOM_LABEL[
                                                  detail.antivenomType
                                              ] ?? detail.antivenomType)
                                            : 'SABU'}
                                        {detail.antivenomRoute
                                            ? ` · ${detail.antivenomRoute.replace('_', ' ')}`
                                            : ''}
                                        {detail.antivenomBatch
                                            ? ` · Batch ${detail.antivenomBatch}`
                                            : ''}
                                        {detail.antivenomAdministeredAt
                                            ? ` · ${fmtDate(detail.antivenomAdministeredAt, true)} WIB`
                                            : ''}
                                    </p>
                                </div>
                            ) : (
                                <span className="text-muted-foreground">
                                    Tidak diberikan
                                </span>
                            )}
                        </DetailField>
                        <DetailField label="Kondisi Akhir / Outcome Pasien">
                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                <Activity
                                    className="size-3.5 text-[var(--accent)]"
                                    aria-hidden
                                />
                                {PAGHBTB_OUTCOME_LABEL[detail.patientOutcome] ??
                                    detail.patientOutcome}
                            </span>
                            {detail.dischargeDate && (
                                <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
                                    Tgl Pulang: {fmtDate(detail.dischargeDate)}
                                </p>
                            )}
                            {detail.outcomeNotes && (
                                <p className="mt-0.5 text-[12px] text-muted-foreground">
                                    {detail.outcomeNotes}
                                </p>
                            )}
                        </DetailField>
                    </dl>
                </div>
            </Panel>
        </div>
    );
}
