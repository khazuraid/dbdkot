'use client';

import {
    AlertTriangle,
    CalendarClock,
    CheckCircle2,
    Clock,
    ExternalLink,
    FlaskConical,
    History,
    Loader2,
    MapPin,
    PawPrint,
    Phone,
    ShieldCheck,
    Skull,
    User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { completeAnimalMonitoringAction } from '@/app/(dashboard)/ghpr/actions';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { PatientMapPanel } from '@/components/reports/patient-map-panel';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    formatGhprExposureLabel,
    GHPR_ANATOMY_TAGS,
    GHPR_ANIMAL_CONDITION_LABEL,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_RESULTS,
    GHPR_OBSERVATION_TONE,
    type GhprAnimalCondition,
    type GhprObservationResult,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const DKPPP_EDITABLE_RESULTS = GHPR_OBSERVATION_RESULTS.filter(
    (o): o is Exclude<GhprObservationResult, 'NOT_STARTED'> =>
        o !== 'NOT_STARTED',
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
        desc: 'Menunjukkan gejala klinis rabies (Alert KLB)',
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
        desc: 'HPR kabur / hilang / tidak ditemukan',
    },
};

const ANATOMY_LABEL_MAP = new Map<string, string>(
    GHPR_ANATOMY_TAGS.map((t) => [t.key, t.label]),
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

function getObservationProgress(
    incidentAt: Date,
    targetEndDate: Date | null,
    nowMs: number,
) {
    const startMs = incidentAt.getTime();
    const endMs = targetEndDate
        ? targetEndDate.getTime()
        : startMs + 14 * 24 * 60 * 60 * 1000;
    const totalMs = Math.max(1, endMs - startMs);
    const elapsedDays = Math.max(
        0,
        Math.min(14, Math.floor((nowMs - startMs) / (1000 * 60 * 60 * 24))),
    );
    const remainingDays = Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24));
    const pct = Math.max(
        0,
        Math.min(100, Math.round(((nowMs - startMs) / totalMs) * 100)),
    );
    return { elapsedDays, remainingDays, pct };
}

function formatVaccineStatus(value: string): {
    label: string;
    cls: string;
} {
    if (value === 'YA') {
        return {
            label: 'Sudah Vaksin (< 1 th)',
            cls: 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
        };
    }
    if (value === 'TIDAK') {
        return {
            label: 'Belum Vaksin',
            cls: 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
        };
    }
    return {
        label: 'Status Vaksin Tidak Diketahui',
        cls: 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
    };
}

export function DkpppMonitoringDetailClient({
    detail,
    defaultOfficerName,
    canManageAnimalMonitoring,
    nowMs,
}: {
    detail: GhprReportDetail;
    defaultOfficerName: string;
    canManageAnimalMonitoring: boolean;
    nowMs: number;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();

    const animalCompleted = isGhprAnimalMonitoringCompleted(
        detail.observationResult,
    );
    const [obsResult, setObsResult] = useState<
        Exclude<GhprObservationResult, 'NOT_STARTED'>
    >(
        detail.observationResult === 'NOT_STARTED'
            ? 'HEALTHY_14D'
            : detail.observationResult,
    );
    const [officerName, setOfficerName] = useState(
        detail.disnakOfficerName?.trim() || defaultOfficerName,
    );
    const [labTested, setLabTested] = useState(detail.labSpecimenTested);
    const [labResult, setLabResult] = useState<
        'PENDING' | 'NEGATIVE' | 'POSITIVE'
    >(
        detail.labSpecimenResult === 'POSITIVE' ||
            detail.labSpecimenResult === 'NEGATIVE'
            ? detail.labSpecimenResult
            : 'PENDING',
    );
    const [obsNotes, setObsNotes] = useState(detail.observationNotes ?? '');
    const [notesError, setNotesError] = useState<string | null>(null);

    const { elapsedDays, remainingDays, pct } = getObservationProgress(
        detail.incidentAt,
        detail.observationTargetEndDate,
        nowMs,
    );

    const vaccineBadge = formatVaccineStatus(detail.animalVaccinatedLastYear);
    const conditionLabel = detail.animalConditionAtIncident
        ? (GHPR_ANIMAL_CONDITION_LABEL[
              detail.animalConditionAtIncident as GhprAnimalCondition
          ] ?? detail.animalConditionAtIncident)
        : 'Tidak tercatat';

    const animalLabel =
        detail.animalType === 'LAINNYA' && detail.animalTypeOther?.trim()
            ? `${GHPR_ANIMAL_LABEL[detail.animalType]} (${detail.animalTypeOther.trim()})`
            : GHPR_ANIMAL_LABEL[detail.animalType];

    const locKel = detail.incidentKelurahan ?? detail.kelurahan;
    const locKec = detail.incidentKecamatan ?? detail.kecamatan;
    const locCity =
        detail.crossBorderTargetCity ?? detail.incidentKota ?? detail.kota;
    const incidentRegionText = [
        locKel ? `Kel. ${locKel}` : null,
        locKec ? `Kec. ${locKec}` : null,
        locCity,
    ]
        .filter(Boolean)
        .join(', ');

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

    const woundAreasText = detail.woundBodyAreas
        .map((code) => ANATOMY_LABEL_MAP.get(code) ?? code)
        .join(', ');

    const labStatus = !detail.labSpecimenTested
        ? {
              label: 'Tidak Diambil',
              sub: 'Belum ada pengiriman spesimen otak',
              cls: 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
          }
        : detail.labSpecimenResult === 'POSITIVE'
          ? {
                label: 'Positif Rabies (+)',
                sub: 'Alert KLB Lyssa — tindak lanjut darurat',
                cls: 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
            }
          : detail.labSpecimenResult === 'NEGATIVE'
            ? {
                  label: 'Negatif Rabies (-)',
                  sub: 'Hasil laboratorium tidak terdeteksi rabies',
                  cls: 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
              }
            : {
                  label: 'Menunggu Hasil Lab',
                  sub: 'Spesimen telah dikirim ke Lab Veteriner',
                  cls: 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
              };

    const highConcernSelected =
        obsResult === 'DIED' || obsResult === 'RABIES_SYMPTOMS';

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setNotesError(null);
        const trimmedNotes = obsNotes.trim();
        if (trimmedNotes.length < 5) {
            setNotesError(
                'Catat keterangan tindak lanjut pemantauan hewan minimal 5 karakter.',
            );
            return;
        }

        startTransition(async () => {
            try {
                const res = await completeAnimalMonitoringAction({
                    reportId: detail.id,
                    observationResult: obsResult,
                    observationNotes: trimmedNotes,
                    disnakOfficerName: officerName.trim() || undefined,
                    labSpecimenTested: labTested,
                    labSpecimenResult: labTested ? labResult : undefined,
                });
                if (!res.ok) {
                    toast.error(
                        res.error ?? 'Gagal menyimpan hasil pemantauan hewan.',
                    );
                    return;
                }
                toast.success(
                    'Hasil pemantauan hewan (DKPPP) berhasil disimpan.',
                );
                router.refresh();
            } catch (err) {
                console.error('completeAnimalMonitoringAction error:', err);
                toast.error('Terjadi kendala saat menyimpan hasil pemantauan.');
            }
        });
    }

    return (
        <div className="space-y-5">
            {detail.isKlbAlert && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden
                    />
                    <div className="space-y-0.5">
                        <p className="font-semibold">
                            Alert KLB Lyssa / Indikasi Rabies Aktif
                        </p>
                        <p className="text-[12px] opacity-90">
                            Hewan menunjukkan gejala rabies atau hasil
                            laboratorium veteriner positif. Lakukan koordinasi
                            cepat lintas sektor DKPPP, Dinkes, dan Puskesmas
                            wilayah untuk penelusuran kontak hewan &amp;
                            vaksinasi darurat.
                        </p>
                    </div>
                </div>
            )}

            {/* Unified 4-Column Veterinary Snapshot Strip */}
            <dl className="surface grid grid-cols-1 divide-y divide-[var(--rule)] overflow-hidden rounded-[var(--radius-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                {/* Cell 1: Hewan Penular */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <PawPrint className="size-3.5" aria-hidden />
                        <span>Hewan Penular (HPR)</span>
                    </dt>
                    <dd className="space-y-1.5">
                        <p className="text-[14px] font-semibold text-foreground">
                            {animalLabel}{' '}
                            <span className="font-normal text-muted-foreground">
                                ·{' '}
                                {
                                    GHPR_ANIMAL_OWNERSHIP_LABEL[
                                        detail.animalOwnership
                                    ]
                                }
                            </span>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                                variant="outline"
                                className={cn('text-[11px]', vaccineBadge.cls)}
                            >
                                {vaccineBadge.label}
                            </Badge>
                        </div>
                        <p className="truncate text-[12px] text-muted-foreground">
                            Saat kejadian: {conditionLabel}
                        </p>
                    </dd>
                </div>

                {/* Cell 2: Countdown Observasi H-14 */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <span className="flex items-center gap-1.5">
                            <CalendarClock className="size-3.5" aria-hidden />
                            <span>Observasi H-14</span>
                        </span>
                        <span className="font-mono text-[11px] text-foreground tabular-nums">
                            {animalCompleted ? '14/14' : `${elapsedDays}/14`}
                        </span>
                    </dt>
                    <dd className="space-y-2">
                        <StatusText
                            tone={
                                GHPR_OBSERVATION_TONE[detail.observationResult]
                            }
                        >
                            {GHPR_OBSERVATION_LABEL[detail.observationResult]}
                        </StatusText>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                            <div
                                className={cn(
                                    'h-full rounded-full transition-[width] duration-200 ease-[var(--ease-out)]',
                                    detail.observationResult ===
                                        'HEALTHY_14D'
                                        ? 'bg-[var(--positive)]'
                                        : detail.observationResult ===
                                                'RABIES_SYMPTOMS' ||
                                            detail.observationResult === 'DIED'
                                          ? 'bg-[var(--negative)]'
                                          : 'bg-[var(--warning)]',
                                )}
                                style={{
                                    width: `${animalCompleted ? 100 : pct}%`,
                                }}
                            />
                        </div>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                            {animalCompleted &&
                            detail.animalMonitoringCompletedAt
                                ? `Selesai: ${formatDate(detail.animalMonitoringCompletedAt)}`
                                : detail.observationTargetEndDate
                                  ? remainingDays < 0
                                      ? `Lewat ${Math.abs(remainingDays)} hari (${formatDate(detail.observationTargetEndDate)})`
                                      : remainingDays === 0
                                        ? `Jatuh tempo hari ini (${formatDate(detail.observationTargetEndDate)})`
                                        : `Sisa ${remainingDays} hari · ${formatDate(detail.observationTargetEndDate)}`
                                  : `Mulai: ${formatDate(detail.incidentAt)}`}
                        </p>
                    </dd>
                </div>

                {/* Cell 3: Spesimen Lab Veteriner */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <FlaskConical className="size-3.5" aria-hidden />
                        <span>Lab Veteriner</span>
                    </dt>
                    <dd className="space-y-1.5">
                        <Badge
                            variant="outline"
                            className={cn(
                                'text-[11px] font-medium',
                                labStatus.cls,
                            )}
                        >
                            {labStatus.label}
                        </Badge>
                        <p className="text-[12px] text-muted-foreground">
                            {detail.disnakOfficerName
                                ? `Petugas: ${detail.disnakOfficerName}`
                                : labStatus.sub}
                        </p>
                    </dd>
                </div>

                {/* Cell 4: Lokasi Lapangan & Kontak */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <MapPin className="size-3.5" aria-hidden />
                        <span>Lokasi &amp; Kontak</span>
                    </dt>
                    <dd className="space-y-1.5">
                        <p
                            className="truncate text-[13.5px] font-semibold text-foreground"
                            title={incidentRegionText || 'Belum tercatat'}
                        >
                            {incidentRegionText || 'Wilayah belum tercatat'}
                        </p>
                        <p className="truncate text-[12px] text-muted-foreground">
                            PKM:{' '}
                            {detail.assignedPuskesmasName ?? 'Belum dipetakan'}
                        </p>
                        {detail.phonePrimary && (
                            <a
                                href={`tel:${detail.phonePrimary}`}
                                className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-[var(--accent)] tabular-nums underline-offset-4 hover:underline"
                            >
                                <Phone className="size-3" aria-hidden />
                                {detail.phonePrimary}
                            </a>
                        )}
                    </dd>
                </div>
            </dl>

            {/* Main 2-Column Veterinary Workspace */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                {/* Left Column: Primary Veterinary Workspace */}
                <div className="min-w-0 space-y-5">
                    {/* Panel 1: Inline DKPPP Monitoring Form */}
                    <Panel
                        id="tindak-lanjut-dkppp"
                        className="scroll-mt-6"
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <ShieldCheck
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                <span>
                                    Pemantauan Hewan 14 Hari (Tindak Lanjut
                                    DKPPP)
                                </span>
                            </span>
                        }
                        subtitle={
                            detail.observationTargetEndDate
                                ? `Batas observasi H-14: ${formatDate(detail.observationTargetEndDate)} · Terpisah dari tata laksana medis/VAR pasien.`
                                : 'Pencatatan khusus petugas kesehatan hewan / Puskeswan.'
                        }
                        aside={
                            <StatusText
                                tone={
                                    GHPR_OBSERVATION_TONE[
                                        detail.observationResult
                                    ]
                                }
                            >
                                {animalCompleted
                                    ? 'Tercatat Selesai'
                                    : 'Belum Selesai'}
                            </StatusText>
                        }
                    >
                        <div className="mb-5 space-y-3 border-b border-[var(--rule)] pb-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline">
                                    <PawPrint
                                        className="mr-1 size-3 text-[var(--positive)]"
                                        aria-hidden
                                    />
                                    {animalLabel} ·{' '}
                                    {
                                        GHPR_ANIMAL_OWNERSHIP_LABEL[
                                            detail.animalOwnership
                                        ]
                                    }
                                </Badge>
                                <Badge variant="outline">
                                    <MapPin
                                        className="mr-1 size-3 text-[var(--info)]"
                                        aria-hidden
                                    />
                                    {incidentRegionText ||
                                        'Wilayah belum tercatat'}
                                </Badge>
                                {detail.phonePrimary && (
                                    <a
                                        href={`tel:${detail.phonePrimary}`}
                                        className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11.5px] font-medium text-foreground tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-[0.97]"
                                    >
                                        <Phone
                                            className="size-3 text-[var(--accent)]"
                                            aria-hidden
                                        />
                                        {detail.phonePrimary}
                                    </a>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                                        <CalendarClock
                                            className="size-3.5 text-[var(--warning)]"
                                            aria-hidden
                                        />
                                        Rentang Observasi H0 (
                                        {formatDate(detail.incidentAt)}) – H14
                                        {detail.observationTargetEndDate
                                            ? ` (${formatDate(detail.observationTargetEndDate)})`
                                            : ''}
                                    </span>
                                    <span className="font-mono font-semibold text-muted-foreground tabular-nums">
                                        {animalCompleted
                                            ? 'Selesai (14 dari 14 hari)'
                                            : `Hari ke-${elapsedDays} dari 14 hari`}
                                    </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    <div
                                        className={cn(
                                            'h-full rounded-full transition-[width] duration-200 ease-[var(--ease-out)]',
                                            detail.observationResult ===
                                                'HEALTHY_14D'
                                                ? 'bg-[var(--positive)]'
                                                : detail.observationResult ===
                                                        'RABIES_SYMPTOMS' ||
                                                    detail.observationResult ===
                                                        'DIED'
                                                  ? 'bg-[var(--negative)]'
                                                  : 'bg-[var(--warning)]',
                                        )}
                                        style={{
                                            width: `${animalCompleted ? 100 : pct}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        </div>

                        {canManageAnimalMonitoring ? (
                            <form onSubmit={handleSubmit} className="space-y-5">
                                {animalCompleted &&
                                    detail.animalMonitoringCompletedAt && (
                                        <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-3 py-2 text-[12px] text-[var(--pill-positive-ink)]">
                                            <CheckCircle2
                                                className="size-4 shrink-0"
                                                aria-hidden
                                            />
                                            <span>
                                                Pemantauan terakhir disimpan
                                                pada{' '}
                                                <strong className="tabular-nums">
                                                    {formatDate(
                                                        detail.animalMonitoringCompletedAt,
                                                    )}
                                                </strong>
                                                {detail.disnakOfficerName
                                                    ? ` oleh ${detail.disnakOfficerName}`
                                                    : ''}
                                                . Anda dapat memperbarui hasil
                                                di bawah ini bila ada
                                                perkembangan baru.
                                            </span>
                                        </div>
                                    )}

                                <fieldset className="space-y-2.5">
                                    <legend className="text-[12px] font-medium text-foreground">
                                        Status Akhir / Progres Pemantauan HPR{' '}
                                        <span className="text-[var(--negative)]">
                                            *
                                        </span>
                                    </legend>
                                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                        {DKPPP_EDITABLE_RESULTS.map((opt) => {
                                            const cfg = RESULT_CARD_STYLE[opt];
                                            const Icon = cfg.icon;
                                            const selected = obsResult === opt;
                                            return (
                                                <label
                                                    key={opt}
                                                    className={cn(
                                                        'flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-[border-color,background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.99]',
                                                        selected
                                                            ? cfg.activeCls
                                                            : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                                        pending &&
                                                            'pointer-events-none opacity-60',
                                                    )}
                                                >
                                                    <input
                                                        type="radio"
                                                        name="dkppp-observation-result"
                                                        value={opt}
                                                        checked={selected}
                                                        disabled={pending}
                                                        onChange={() =>
                                                            setObsResult(opt)
                                                        }
                                                        className="sr-only"
                                                    />
                                                    <Icon
                                                        className="mt-0.5 size-4 shrink-0"
                                                        aria-hidden
                                                    />
                                                    <div className="min-w-0 space-y-0.5">
                                                        <p className="text-[12.5px] leading-snug font-semibold">
                                                            {
                                                                GHPR_OBSERVATION_LABEL[
                                                                    opt
                                                                ]
                                                            }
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

                                <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="dkppp-detail-officer"
                                            className="block text-[12px] font-medium text-foreground"
                                        >
                                            Petugas DKPPP / Medik Veteriner
                                        </label>
                                        <Input
                                            id="dkppp-detail-officer"
                                            value={officerName}
                                            disabled={pending}
                                            onChange={(e) =>
                                                setOfficerName(e.target.value)
                                            }
                                            placeholder="Nama petugas kesehatan hewan / Puskeswan"
                                            className="h-9"
                                        />
                                    </div>

                                    <div className="flex min-h-9 items-center">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-foreground">
                                            <input
                                                type="checkbox"
                                                checked={labTested}
                                                disabled={pending}
                                                onChange={(e) =>
                                                    setLabTested(
                                                        e.target.checked,
                                                    )
                                                }
                                                className="size-4 accent-[var(--accent)]"
                                            />
                                            <span>
                                                Kirim Spesimen Otak HPR ke Lab
                                                Veteriner
                                            </span>
                                        </label>
                                    </div>
                                </div>

                                {highConcernSelected && (
                                    <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-3 py-2 text-[12px] text-[var(--pill-warning-ink)]">
                                        <AlertTriangle
                                            className="mt-0.5 size-4 shrink-0"
                                            aria-hidden
                                        />
                                        <span>
                                            HPR mati atau menunjukkan gejala
                                            rabies dianjurkan pengiriman
                                            spesimen otak ke Laboratorium
                                            Veteriner untuk konfirmasi KLB.
                                        </span>
                                    </div>
                                )}

                                {labTested && (
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="dkppp-detail-lab-select"
                                            className="block text-[12px] font-medium text-foreground"
                                        >
                                            Hasil Laboratorium Veteriner
                                        </label>
                                        <select
                                            id="dkppp-detail-lab-select"
                                            value={labResult}
                                            disabled={pending}
                                            onChange={(e) =>
                                                setLabResult(
                                                    e.target.value as
                                                        | 'PENDING'
                                                        | 'NEGATIVE'
                                                        | 'POSITIVE',
                                                )
                                            }
                                            className="h-9 w-full max-w-sm rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20"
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
                                        htmlFor="dkppp-detail-notes"
                                        className="block text-[12px] font-medium text-foreground"
                                    >
                                        Catatan &amp; Keterangan Lapangan{' '}
                                        <span className="text-[var(--negative)]">
                                            *
                                        </span>
                                    </label>
                                    <Textarea
                                        id="dkppp-detail-notes"
                                        rows={4}
                                        value={obsNotes}
                                        disabled={pending}
                                        onChange={(e) => {
                                            setObsNotes(e.target.value);
                                            if (notesError) setNotesError(null);
                                        }}
                                        placeholder="Catat kondisi fisik hewan, pengandangan/isolasi, pemilik hewan, edukasi warga, atau hasil koordinasi Puskeswan…"
                                        aria-invalid={Boolean(notesError)}
                                    />
                                    {notesError && (
                                        <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                            {notesError}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--rule)] pt-4">
                                    <Button
                                        type="submit"
                                        disabled={pending}
                                        className="active:scale-[0.97]"
                                    >
                                        {pending ? (
                                            <>
                                                <Loader2
                                                    className="size-4 animate-spin"
                                                    aria-hidden
                                                />
                                                Menyimpan…
                                            </>
                                        ) : isGhprAnimalMonitoringCompleted(
                                              obsResult,
                                          ) ? (
                                            <>
                                                <CheckCircle2
                                                    className="size-4"
                                                    aria-hidden
                                                />
                                                Selesai Pemantauan Hewan
                                            </>
                                        ) : (
                                            <>
                                                <ShieldCheck
                                                    className="size-4"
                                                    aria-hidden
                                                />
                                                Simpan Catatan Pemantauan
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                    {DKPPP_EDITABLE_RESULTS.map((opt) => {
                                        const cfg = RESULT_CARD_STYLE[opt];
                                        const Icon = cfg.icon;
                                        const selected =
                                            detail.observationResult === opt;
                                        return (
                                            <div
                                                key={opt}
                                                aria-current={
                                                    selected
                                                        ? 'true'
                                                        : undefined
                                                }
                                                className={cn(
                                                    'flex items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left',
                                                    selected
                                                        ? cfg.activeCls
                                                        : 'border-[var(--border)] bg-[var(--ground)]/40 text-muted-foreground opacity-70',
                                                )}
                                            >
                                                <Icon
                                                    className="mt-0.5 size-4 shrink-0"
                                                    aria-hidden
                                                />
                                                <div className="min-w-0 space-y-0.5">
                                                    <p className="text-[12.5px] leading-snug font-semibold">
                                                        {
                                                            GHPR_OBSERVATION_LABEL[
                                                                opt
                                                            ]
                                                        }
                                                    </p>
                                                    <p className="text-[11px] leading-snug opacity-80">
                                                        {cfg.desc}
                                                    </p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
                                    <DetailField label="Status Pemantauan HPR">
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
                                    </DetailField>
                                    <DetailField label="Petugas DKPPP / Medik Veteriner">
                                        {detail.disnakOfficerName ||
                                            detail.animalMonitoringCompletedByName ||
                                            '—'}
                                    </DetailField>
                                    <DetailField label="Tanggal Selesai Pemantauan">
                                        <span className="tabular-nums">
                                            {detail.animalMonitoringCompletedAt
                                                ? formatDate(
                                                      detail.animalMonitoringCompletedAt,
                                                  )
                                                : '—'}
                                        </span>
                                    </DetailField>
                                    <DetailField label="Spesimen Lab Veteriner">
                                        <Badge
                                            variant="outline"
                                            className={cn(
                                                'text-[11px]',
                                                labStatus.cls,
                                            )}
                                        >
                                            {labStatus.label}
                                        </Badge>
                                    </DetailField>
                                    <DetailField
                                        label="Catatan Lapangan DKPPP"
                                        fullWidth
                                    >
                                        <p className="whitespace-pre-line text-muted-foreground">
                                            {detail.observationNotes ||
                                                'Belum ada catatan tindak lanjut dari petugas DKPPP.'}
                                        </p>
                                    </DetailField>
                                </dl>
                                <p className="border-t border-[var(--rule)] pt-3 text-[12px] text-muted-foreground">
                                    Mode baca-saja. Pengisian dan pembaruan
                                    hasil pemantauan hewan dilakukan oleh Admin,
                                    Dinas Kesehatan, atau petugas DKPPP.
                                </p>
                            </div>
                        )}
                    </Panel>

                    {/* Panel 2: Lokasi Kejadian, Domisili & Peta Lapangan */}
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <MapPin
                                    className="size-4 text-muted-foreground"
                                    aria-hidden
                                />
                                <span>
                                    Lokasi Kejadian, Kronologi &amp; Peta
                                    Lapangan
                                </span>
                            </span>
                        }
                        subtitle="Titik koordinat dan alamat untuk memandu kunjungan lapangan petugas DKPPP."
                    >
                        <div className="divide-y divide-[var(--rule)]">
                            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                                <DetailField label="Lokasi Kejadian">
                                    <span className="[overflow-wrap:anywhere]">
                                        {detail.incidentSameAsDomicile
                                            ? 'Sama dengan alamat domisili korban'
                                            : detail.incidentAddress || '—'}
                                    </span>
                                </DetailField>
                                <DetailField label="Wilayah Kejadian">
                                    {incidentRegionText || '—'}
                                </DetailField>
                                <DetailField
                                    label="Alamat Domisili Korban"
                                    fullWidth
                                >
                                    <span className="[overflow-wrap:anywhere]">
                                        {fullDomicileText || '—'}
                                    </span>
                                </DetailField>
                            </dl>

                            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 py-4 sm:grid-cols-2">
                                <DetailField label="Waktu Gigitan / Pajanan">
                                    <span className="font-medium tabular-nums">
                                        {detail.incidentAt.toLocaleString(
                                            'id-ID',
                                            {
                                                timeZone: 'Asia/Jakarta',
                                                dateStyle: 'medium',
                                                timeStyle: 'short',
                                            },
                                        )}{' '}
                                        WIB
                                    </span>
                                </DetailField>
                                <DetailField label="Provokasi Hewan">
                                    <Badge
                                        variant="outline"
                                        className="border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[11px] text-[var(--pill-neutral-ink)]"
                                    >
                                        {detail.hasProvocation
                                            ? 'Ada provokasi'
                                            : 'Tanpa provokasi'}
                                    </Badge>
                                </DetailField>
                                <DetailField
                                    label="Kronologi Kejadian"
                                    fullWidth
                                >
                                    <p className="max-w-[72ch] whitespace-pre-line text-muted-foreground">
                                        {detail.chronology ||
                                            'Tidak ada catatan kronologi kejadian.'}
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
                                                <span>Buka Google Maps</span>
                                                <ExternalLink
                                                    className="size-3"
                                                    aria-hidden
                                                />
                                            </a>
                                        </div>
                                    ) : (
                                        <span className="text-[12px] text-muted-foreground">
                                            Koordinat belum diisi
                                        </span>
                                    )}
                                </div>
                                {hasCoordinates && (
                                    <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)]">
                                        <PatientMapPanel
                                            lat={detail.latitude}
                                            lng={detail.longitude}
                                            interactive={false}
                                            height="240px"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    </Panel>

                    {/* Panel 3: Attachments (DKPPP upload enabled when permitted) */}
                    <Panel
                        padded
                        title="Dokumentasi & Lampiran Pemantauan Hewan"
                        subtitle={
                            canManageAnimalMonitoring
                                ? 'Unggah foto observasi hewan 14 hari, berita acara DKPPP, atau hasil lab veteriner, serta lihat berkas dari faskes pelapor (PDF/JPG/PNG/WEBP).'
                                : 'Foto hewan, lokasi gigitan, atau bukti pendukung pemantauan (baca-saja).'
                        }
                    >
                        <AttachmentDropzone
                            ghprReportId={detail.id}
                            readOnly={!canManageAnimalMonitoring}
                            title="Unggah dokumentasi pemantauan hewan 14 hari"
                            subtitle="Foto HPR, hasil lab veteriner, atau dokumen tindak lanjut DKPPP (PDF/JPG/PNG/WEBP, maks. 10 MB)"
                        />
                    </Panel>
                </div>

                {/* Right Column: Veterinary Reference Sidebar */}
                <aside className="space-y-5 lg:self-start">
                    {/* Panel A: Minimal Victim & Field Contact */}
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <User
                                    className="size-4 text-muted-foreground"
                                    aria-hidden
                                />
                                <span>Ringkasan Korban &amp; Kontak</span>
                            </span>
                        }
                        subtitle="Informasi minimal untuk koordinasi lapangan DKPPP."
                    >
                        <dl className="divide-y divide-[var(--rule)]">
                            <div className="pb-3">
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Nama Korban
                                </dt>
                                <dd className="mt-1 text-[14px] font-semibold text-foreground">
                                    {detail.patientName}
                                </dd>
                                <dd className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
                                    {detail.patientGender === 'L'
                                        ? 'Laki-laki'
                                        : 'Perempuan'}{' '}
                                    · {detail.patientAge} tahun
                                </dd>
                            </div>

                            <div className="py-3">
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Kategori Pajanan &amp; Area Luka
                                </dt>
                                <dd className="mt-1.5 space-y-1.5">
                                    <Badge
                                        variant="outline"
                                        className={cn(
                                            'text-[11px] font-semibold',
                                            detail.exposureCategory ===
                                                'KATEGORI_3' ||
                                                detail.isHighRiskWound
                                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                : detail.exposureCategory ===
                                                    'KATEGORI_2'
                                                  ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                  : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                                        )}
                                    >
                                        {formatGhprExposureLabel(
                                            detail.exposureCategory,
                                            detail.isHighRiskWound,
                                        )}
                                    </Badge>
                                    <p className="text-[12px] text-muted-foreground">
                                        {woundAreasText || 'Area tidak dirinci'}
                                        {detail.woundAreaSpecific
                                            ? ` (${detail.woundAreaSpecific})`
                                            : ''}
                                    </p>
                                </dd>
                            </div>

                            <div className="space-y-2 py-3">
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Kontak Lapangan (Korban / Keluarga)
                                </dt>
                                <dd className="flex flex-col gap-2">
                                    {detail.phonePrimary ? (
                                        <a
                                            href={`tel:${detail.phonePrimary}`}
                                            className="inline-flex h-9 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[12px] font-medium text-foreground tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-[0.97]"
                                        >
                                            <span className="flex items-center gap-2">
                                                <Phone
                                                    className="size-3.5 text-[var(--accent)]"
                                                    aria-hidden
                                                />
                                                {detail.phonePrimary}
                                            </span>
                                            <span className="font-sans text-[11px] text-muted-foreground">
                                                Utama
                                            </span>
                                        </a>
                                    ) : (
                                        <span className="text-[12px] text-muted-foreground">
                                            Nomor utama belum tercatat
                                        </span>
                                    )}
                                    {detail.phoneSecondary && (
                                        <a
                                            href={`tel:${detail.phoneSecondary}`}
                                            className="inline-flex h-9 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[12px] text-muted-foreground tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[var(--accent)] hover:text-foreground active:scale-[0.97]"
                                        >
                                            <span className="flex items-center gap-2">
                                                <Phone
                                                    className="size-3.5"
                                                    aria-hidden
                                                />
                                                {detail.phoneSecondary}
                                            </span>
                                            <span className="font-sans text-[11px]">
                                                Cadangan
                                            </span>
                                        </a>
                                    )}
                                </dd>
                            </div>

                            <div className="pt-3">
                                <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                    Fasilitas Pelapor &amp; Puskesmas
                                </dt>
                                <dd className="mt-1 space-y-0.5 text-[12.5px] text-foreground">
                                    <p className="font-medium">
                                        {detail.sourceFacilityName ??
                                            detail.institutionName ??
                                            '—'}
                                    </p>
                                    <p className="text-[12px] text-muted-foreground">
                                        Puskesmas:{' '}
                                        {detail.assignedPuskesmasName ??
                                            'Belum dipetakan'}
                                    </p>
                                </dd>
                            </div>
                        </dl>
                    </Panel>

                    {/* Panel B: Monitoring & Audit Timeline */}
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <History
                                    className="size-4 text-muted-foreground"
                                    aria-hidden
                                />
                                <span>Riwayat Pemantauan &amp; Audit</span>
                            </span>
                        }
                    >
                        {detail.history.length === 0 ? (
                            <p className="text-[12px] text-muted-foreground">
                                Belum ada riwayat tercatat pada kasus ini.
                            </p>
                        ) : (
                            <ol className="relative space-y-4 border-l border-[var(--rule)] pl-4">
                                {detail.history.map((item) => (
                                    <li key={item.id} className="relative">
                                        <span
                                            aria-hidden
                                            className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-[var(--surface)] bg-[var(--accent)]"
                                        />
                                        <p className="text-[12.5px] leading-snug text-foreground">
                                            {item.description}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                            {item.performedByName ?? 'Sistem'} ·{' '}
                                            {item.createdAt.toLocaleString(
                                                'id-ID',
                                                {
                                                    timeZone: 'Asia/Jakarta',
                                                    dateStyle: 'medium',
                                                    timeStyle: 'short',
                                                },
                                            )}{' '}
                                            WIB
                                        </p>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </Panel>
                </aside>
            </div>
        </div>
    );
}
