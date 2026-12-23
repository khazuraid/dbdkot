import {
    Activity,
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    Building2,
    CheckCircle2,
    ClipboardCheck,
    ExternalLink,
    FileDown,
    FilePenLine,
    MapPin,
    MessageSquare,
    Phone,
    ShieldAlert,
    User,
    Users,
} from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LeptoCrudToolbar } from '@/components/lepto/lepto-crud-toolbar';
import { LeptoManualNotifyButton } from '@/components/lepto/lepto-manual-notify-button';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { CaseHandlingTimeline } from '@/components/reports/case-handling-timeline';
import { PatientMapPanel } from '@/components/reports/patient-map-panel';
import { WaDispatchLog } from '@/components/reports/wa-dispatch-log';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import {
    buildLeptoManualNotifyTargets,
    canEditOrDeleteLeptoReport,
    canManageLeptoPe,
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    LEPTO_SYMPTOM_KEY_LABEL,
    leptoOccupationLabel,
} from '@/lib/domain/lepto-labels';
import {
    listActivePuskesmasWithCoverageOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { listPuskesmasWaOfficers } from '@/lib/domain/notify';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { formatDate } from '@/lib/format';
import { getModuleMatrixTargets } from '@/lib/permissions';
import {
    actorHasPermission,
    canSendManualWa,
    requireProgram,
} from '@/lib/session';
import { getOrCreateShortPath } from '@/lib/short-links';
import { cn } from '@/lib/utils';
import {
    getWhatsAppGatewaySummary,
    normalizeIndonesianPhone,
} from '@/lib/whatsapp';

export const instant = false;

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'PS';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function caseClassBadgeStyle(caseClass: string): string {
    if (caseClass === 'KONFIRMASI') {
        return 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]';
    }
    if (caseClass === 'PROBABLE') {
        return 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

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

export default async function LeptoDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams?: Promise<{ error?: string }>;
}) {
    const actor = await requireProgram('LEPTO');
    const { id } = await params;
    const sp = searchParams ? await searchParams : {};
    const detail = await getLeptoReportDetail(actor, id);
    if (!detail) notFound();

    const canUpdate = actorHasPermission(actor, 'lepto:update');
    const canDelete = actorHasPermission(actor, 'lepto:delete');
    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');
    const canVerify =
        actor.role === 'ADMIN' || actor.role === 'DINKES' ? canUpdate : false;
    const canEditCase =
        canUpdate &&
        canEditOrDeleteLeptoReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            reportSourceInstitutionId: detail.sourceInstitutionId,
            status: detail.status,
        });
    const canPe =
        canUpdate &&
        canManageLeptoPe({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
            reportInstitutionId: detail.institutionId,
        });
    const canAccept =
        canUpdate &&
        (actor.role === 'ADMIN' ||
            actor.role === 'DINKES' ||
            (actor.role === 'PUSKESMAS' &&
                actor.institutionId === detail.assignedPuskesmasId));
    const canReject =
        canUpdate &&
        (actor.role === 'ADMIN' ||
            (actor.role === 'PUSKESMAS' &&
                actor.institutionId === detail.assignedPuskesmasId));
    const canSubmitDraft = canEditCase && detail.status === 'DRAFT';
    // Family contact details are the most sensitive fields on the case. The
    // reporting facility and the Puskesmas that owns follow-up already hold
    // them in their own registers, so they keep access; any other facility that
    // can merely open the case does not.
    const canSeeFamilyContact =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.institutionId !== null &&
            (actor.institutionId === detail.assignedPuskesmasId ||
                actor.institutionId === detail.sourceInstitutionId));

    const [
        puskesmasOptions,
        kelurahanOptions,
        waGateway,
        rolePermissionsMap,
        puskesmasOfficersMap,
        leptoShortPath,
    ] = await Promise.all([
        canVerify || canReject
            ? listActivePuskesmasWithCoverageOptions()
            : Promise.resolve([]),
        canVerify || canReject ? listKelurahanOptions() : Promise.resolve([]),
        getWhatsAppGatewaySummary(),
        getRolePermissionsMap(),
        listPuskesmasWaOfficers(
            detail.assignedPuskesmasId ? [detail.assignedPuskesmasId] : [],
            'LEPTO',
        ),
        getOrCreateShortPath(`/lepto/${detail.id}`),
    ]);
    const leptoMatrix = getModuleMatrixTargets('LEPTO', rolePermissionsMap);
    const leptoMatrixSummary = leptoMatrix.summaryText;
    const puskesmasOfficers = detail.assignedPuskesmasId
        ? (puskesmasOfficersMap[detail.assignedPuskesmasId] ?? [])
        : [];
    const hasPatientPhone = Boolean(
        normalizeIndonesianPhone(detail.phone ?? '') ||
        (canSeeFamilyContact &&
            normalizeIndonesianPhone(detail.relativePhone ?? '')),
    );
    const manualTargets = buildLeptoManualNotifyTargets({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: detail.institutionId,
        sourceFacilityName: detail.sourceFacilityName ?? detail.institutionName,
        puskesmasId: detail.assignedPuskesmasId,
        puskesmasName: detail.assignedPuskesmasName,
        hasPatientPhone,
        matrixActiveRoles: leptoMatrix.activeRoles,
    });
    const canSendLeptoWa =
        canSendManualWa(actor, 'lepto:update') &&
        detail.status !== 'DRAFT' &&
        manualTargets.length > 0;

    const symptomEntries = (
        Object.entries(LEPTO_SYMPTOM_KEY_LABEL) as Array<[string, string]>
    )
        .map(([key, label]) => {
            const value =
                key === 'fever'
                    ? detail.symFever
                    : key === 'headache'
                      ? detail.symHeadache
                      : key === 'myalgia'
                        ? detail.symMyalgia
                        : key === 'malaise'
                          ? detail.symMalaise
                          : key === 'conjunctivalSuffusion'
                            ? detail.symConjunctivalSuffusion
                            : key === 'calfPain'
                              ? detail.symCalfPain
                              : key === 'jaundice'
                                ? detail.symJaundice
                                : key === 'coughBlood'
                                  ? detail.symCoughBlood
                                  : key === 'hemorrhage'
                                    ? detail.symHemorrhage
                                    : key === 'anuriaAlogoria'
                                      ? detail.symAnuriaAlogoria
                                      : key === 'arrhythmia'
                                        ? detail.symArrhythmia
                                        : key === 'renalFailure'
                                          ? detail.symRenalFailure
                                          : null;
            if (value === null || value === undefined) return null;
            return { key, label, value };
        })
        .filter((item): item is { key: string; label: string; value: boolean } =>
            Boolean(item),
        );

    const positiveSymptoms = symptomEntries.filter((s) => s.value);
    const negativeSymptoms = symptomEntries.filter((s) => !s.value);

    const labEntries: Array<[string, string | null]> = [
        ['Leukosit', detail.labLeukocyte],
        ['Trombosit Terendah', detail.labPlateletMin],
        ['Bilirubin', detail.labBilirubin],
        ['SGOT/SGPT Tertinggi', detail.labSgotSgptMax],
        ['Foto Paru', detail.labChestXray],
        ['Creatinin', detail.labCreatinine],
    ];

    const rtRwText =
        detail.rt || detail.rw
            ? `RT ${detail.rt ?? '-'}/RW ${detail.rw ?? '-'}`
            : null;
    const addressHasRtRw = Boolean(
        detail.patientAddress && /\bRT\b/i.test(detail.patientAddress),
    );
    const fullDomicileText = [
        detail.patientAddress && detail.patientAddress !== '-'
            ? detail.patientAddress
            : null,
        addressHasRtRw ? null : rtRwText,
        detail.kelurahan ? `Kel. ${detail.kelurahan}` : null,
        detail.kecamatan ? `Kec. ${detail.kecamatan}` : null,
        detail.kota,
        detail.provinsi,
    ]
        .filter(Boolean)
        .join(', ');

    const isOutOfRegion = Boolean(detail.crossBorderTargetCity?.trim());
    const hasCoordinates =
        typeof detail.latitude === 'number' &&
        Number.isFinite(detail.latitude) &&
        typeof detail.longitude === 'number' &&
        Number.isFinite(detail.longitude);

    const sourceLabel =
        detail.sourceFacilityName ?? detail.institutionName ?? '—';

    return (
        <PageBody>
            <PageHeader
                sticky={false}
                title={detail.patientName}
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[12px] font-medium text-muted-foreground tabular-nums">
                            {detail.reportNumber}
                        </span>
                        <StatusText tone={LEPTO_STATUS_TONE[detail.status]}>
                            {LEPTO_STATUS_LABEL[detail.status]}
                        </StatusText>
                        <Badge
                            variant="outline"
                            className={cn(
                                'text-[11px] font-medium',
                                caseClassBadgeStyle(detail.caseClass),
                            )}
                        >
                            {LEPTO_CASE_CLASS_LABEL[detail.caseClass]}
                        </Badge>
                        {detail.isKlbAlert && (
                            <Badge
                                variant="outline"
                                className="border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[11px] font-semibold text-[var(--pill-negative-ink)]"
                            >
                                KLB / Bencana
                            </Badge>
                        )}
                        {isOutOfRegion && (
                            <Badge
                                variant="outline"
                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[11px] font-medium text-[var(--pill-warning-ink)]"
                            >
                                Luar Wilayah
                            </Badge>
                        )}
                    </div>
                }
                context={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                            Pelapor:{' '}
                            <strong className="font-medium text-foreground">
                                {sourceLabel}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span>
                            Puskesmas:{' '}
                            <strong className="font-medium text-foreground">
                                {detail.assignedPuskesmasName ??
                                    'Belum ditetapkan'}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">
                            Onset: {formatDate(detail.onsetDate)}
                        </span>
                    </span>
                }
            />

            <PageContent className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button asChild variant="ghost" size="sm">
                        <Link href="/lepto">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Daftar Kasus
                        </Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                        {canEditCase && (
                            <Button asChild variant="outline" size="sm">
                                <Link href={`/lepto/${detail.id}/edit`}>
                                    <FilePenLine
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Ubah Kasus
                                </Link>
                            </Button>
                        )}
                        {canExport && (
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/lepto/${detail.id}?kind=surat`}
                                >
                                    <FileDown className="size-3.5" aria-hidden />
                                    Surat Notifikasi
                                </a>
                            </Button>
                        )}
                        {canExport && Boolean(detail.pe) && (
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/lepto/${detail.id}?kind=pe`}
                                >
                                    <FileDown className="size-3.5" aria-hidden />
                                    Cetak PE
                                </a>
                            </Button>
                        )}
                        {canSendLeptoWa && (
                            <LeptoManualNotifyButton
                                reportId={detail.id}
                                reportNumber={detail.reportNumber}
                                patientNik={detail.patientNik}
                                patientName={detail.patientName}
                                patientAddress={detail.patientAddress}
                                patientPhonePrimary={detail.phone}
                                patientPhoneSecondary={
                                    canSeeFamilyContact
                                        ? detail.relativePhone
                                        : null
                                }
                                kelurahan={detail.kelurahan}
                                kecamatan={detail.kecamatan}
                                kota={detail.kota}
                                rt={detail.rt}
                                rw={detail.rw}
                                onsetDate={detail.onsetDate}
                                caseClassLabel={
                                    LEPTO_CASE_CLASS_LABEL[detail.caseClass]
                                }
                                outcomeLabel={
                                    LEPTO_OUTCOME_LABEL[detail.outcome]
                                }
                                isKlbAlert={detail.isKlbAlert}
                                shortPath={leptoShortPath}
                                sourceFacilityName={
                                    detail.sourceFacilityName ??
                                    detail.institutionName
                                }
                                puskesmasName={detail.assignedPuskesmasName}
                                puskesmasOfficers={puskesmasOfficers}
                                targets={manualTargets}
                                matrixSummary={leptoMatrixSummary}
                                includeReplyInstructions={
                                    detail.status === 'ASSIGNED'
                                }
                                gatewayEnabled={waGateway.enabled}
                            />
                        )}
                    </div>
                </div>

                {detail.isKlbAlert && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                    >
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden
                        />
                        <div>
                            <p className="font-semibold">
                                Peringatan KLB / Bencana Aktif
                            </p>
                            <p className="text-[12px] opacity-90">
                                Kasus ini ditandai sebagai potensi KLB atau
                                terkait bencana. Prioritaskan verifikasi Dinkes
                                dan pelaksanaan Penyelidikan Epidemiologi (PE).
                            </p>
                        </div>
                    </div>
                )}

                {detail.status === 'DRAFT' && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-3 text-[13px] text-[var(--pill-warning-ink)]"
                    >
                        <AlertCircle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden
                        />
                        <div>
                            <p className="font-semibold">
                                Laporan masih berstatus Draf
                            </p>
                            <p className="text-[12px] opacity-90">
                                Data belum dikirim ke Puskesmas wilayah maupun
                                Dinas Kesehatan. Lengkapi informasi lalu kirim
                                laporan untuk memulai alur tindak lanjut.
                            </p>
                        </div>
                    </div>
                )}

                <AccessDeniedBanner code={sp.error} />
                <LeptoCrudToolbar
                    reportId={detail.id}
                    status={detail.status}
                    assignedPuskesmasId={detail.assignedPuskesmasId}
                    canAccept={canAccept}
                    canReject={canReject}
                    canSubmitDraft={canSubmitDraft}
                    canDelete={canDelete}
                    canVerify={canVerify}
                    canEditCase={canEditCase}
                    currentDomicile={{
                        patientAddress: detail.patientAddress,
                        kelurahan: detail.kelurahan,
                        kecamatan: detail.kecamatan,
                        kota: detail.kota,
                        provinsi: detail.provinsi,
                        rt: detail.rt,
                        rw: detail.rw,
                    }}
                    kelurahanOptions={kelurahanOptions}
                    puskesmasOptions={puskesmasOptions}
                />

                {/* Unified 4-Column Clinical Vitals Snapshot Strip */}
                <div className="grid grid-cols-1 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                    <div className="flex flex-col justify-between gap-2 p-4">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                Klasifikasi &amp; Gejala
                            </span>
                            <ShieldAlert
                                className="size-3.5 text-muted-foreground"
                                aria-hidden
                            />
                        </div>
                        <div className="space-y-1">
                            <p className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                                {LEPTO_CASE_CLASS_LABEL[detail.caseClass]}
                            </p>
                            <p className="text-[12px] text-muted-foreground tabular-nums">
                                {positiveSymptoms.length} dari{' '}
                                {symptomEntries.length} gejala tercatat positif
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col justify-between gap-2 p-4 sm:border-l sm:border-[var(--border)] lg:border-l-0">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                Perjalanan Sakit &amp; Outcome
                            </span>
                            <Activity
                                className="size-3.5 text-muted-foreground"
                                aria-hidden
                            />
                        </div>
                        <div className="space-y-1">
                            <div>
                                <StatusText
                                    tone={LEPTO_OUTCOME_TONE[detail.outcome]}
                                >
                                    {LEPTO_OUTCOME_LABEL[detail.outcome]}
                                </StatusText>
                            </div>
                            <p className="text-[12px] text-muted-foreground tabular-nums">
                                Onset {formatDate(detail.onsetDate)}
                                {detail.admissionDate
                                    ? ` · Rawat ${formatDate(detail.admissionDate)}`
                                    : ''}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col justify-between gap-2 border-t border-[var(--border)] p-4 lg:border-t-0">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                Penyelidikan Epidemiologi
                            </span>
                            <ClipboardCheck
                                className="size-3.5 text-muted-foreground"
                                aria-hidden
                            />
                        </div>
                        <div className="space-y-1">
                            <div>
                                {detail.pe ? (
                                    <StatusText tone="good">
                                        PE Selesai
                                    </StatusText>
                                ) : (
                                    <StatusText tone="warn">
                                        Belum PE
                                    </StatusText>
                                )}
                            </div>
                            <p className="truncate text-[12px] text-muted-foreground tabular-nums">
                                {detail.pe
                                    ? `${formatDate(detail.pe.peDate)} · ${detail.pe.officerName}`
                                    : 'Menunggu input formulir PE'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col justify-between gap-2 border-t border-[var(--border)] p-4 sm:border-l lg:border-t-0 lg:border-l-0">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                Wilayah &amp; Penanggung Jawab
                            </span>
                            <Building2
                                className="size-3.5 text-muted-foreground"
                                aria-hidden
                            />
                        </div>
                        <div className="space-y-1">
                            <p className="truncate text-[14px] font-semibold text-foreground">
                                {detail.assignedPuskesmasName ??
                                    'Belum ditetapkan'}
                            </p>
                            <p className="truncate text-[12px] text-muted-foreground">
                                {isOutOfRegion
                                    ? `Luar wilayah · ${detail.crossBorderTargetCity}`
                                    : [
                                          detail.kelurahan
                                              ? `Kel. ${detail.kelurahan}`
                                              : null,
                                          detail.kecamatan
                                              ? `Kec. ${detail.kecamatan}`
                                              : null,
                                      ]
                                          .filter(Boolean)
                                          .join(', ') || 'Wilayah belum lengkap'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Main 2-Column Ledger Grid */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="min-w-0 space-y-5">
                        {/* Panel 1: Identitas & Kontak Pasien */}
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
                            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div
                                        aria-hidden
                                        className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[13px] font-semibold text-[var(--accent)]"
                                    >
                                        {getInitials(detail.patientName)}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="truncate text-[15px] font-semibold text-foreground">
                                            {detail.patientName}
                                        </p>
                                        <p className="text-[12.5px] text-muted-foreground tabular-nums">
                                            {detail.patientGender === 'L'
                                                ? 'Laki-laki'
                                                : 'Perempuan'}{' '}
                                            · {detail.patientAge} th
                                            {detail.patientAgeMonths
                                                ? ` ${detail.patientAgeMonths} bl`
                                                : ''}
                                            {detail.occupation
                                                ? ` · ${leptoOccupationLabel(
                                                      detail.occupation ===
                                                          'LAINNYA' &&
                                                          detail.occupationOther
                                                          ? detail.occupationOther
                                                          : detail.occupation,
                                                  )}`
                                                : ''}
                                        </p>
                                    </div>
                                </div>
                                {detail.phone && detail.phone !== '-' && (
                                    <a
                                        href={`tel:${detail.phone.replace(/[^\d+]/g, '')}`}
                                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-2.5 py-1.5 font-mono text-[12px] font-medium text-foreground tabular-nums transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                    >
                                        <Phone
                                            className="size-3.5 text-muted-foreground"
                                            aria-hidden
                                        />
                                        {detail.phone}
                                    </a>
                                )}
                            </div>

                            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pt-4 sm:grid-cols-3">
                                <DetailField label="NIK">
                                    <span className="font-mono text-[13px] tabular-nums">
                                        {detail.patientNik || '—'}
                                    </span>
                                </DetailField>
                                <DetailField label="Tanggal Lahir">
                                    <span className="tabular-nums">
                                        {detail.patientBirthDate
                                            ? formatDate(
                                                  detail.patientBirthDate,
                                              )
                                            : '—'}
                                    </span>
                                </DetailField>
                                <DetailField label="Nomor RM (Arsip)">
                                    <span className="font-mono tabular-nums">
                                        {detail.medicalRecordNumber || '—'}
                                    </span>
                                </DetailField>
                                <DetailField label="Orang Tua / KK">
                                    {detail.parentOrKKName || '—'}
                                </DetailField>
                                <DetailField label="Pekerjaan">
                                    {detail.occupation
                                        ? leptoOccupationLabel(
                                              detail.occupation === 'LAINNYA' &&
                                                  detail.occupationOther
                                                  ? detail.occupationOther
                                                  : detail.occupation,
                                          )
                                        : '—'}
                                </DetailField>
                                <DetailField label="Alamat Kerja">
                                    {detail.workAddress || '—'}
                                </DetailField>
                            </dl>
                        </Panel>

                        {/* Panel 2: Domisili & Koordinat Geospasial */}
                        <Panel
                            padded
                            title={
                                <span className="flex items-center gap-2">
                                    <MapPin
                                        className="size-4 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <span>
                                        Domisili &amp; Koordinat Geospasial
                                    </span>
                                </span>
                            }
                            aside={
                                isOutOfRegion ? (
                                    <Badge
                                        variant="outline"
                                        className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[11px] font-medium text-[var(--pill-warning-ink)]"
                                    >
                                        Luar Wilayah ·{' '}
                                        {detail.crossBorderTargetCity}
                                    </Badge>
                                ) : undefined
                            }
                        >
                            <div className="divide-y divide-[var(--rule)]">
                                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                                    <DetailField
                                        label="Alamat Domisili Lengkap"
                                        fullWidth
                                    >
                                        <span className="[overflow-wrap:anywhere]">
                                            {fullDomicileText || '—'}
                                        </span>
                                    </DetailField>
                                    <DetailField label="Kelurahan / Kecamatan">
                                        {detail.kelurahan || '—'} /{' '}
                                        {detail.kecamatan || '—'}
                                    </DetailField>
                                    <DetailField label="Kota / Provinsi">
                                        {detail.kota || '—'}
                                        {detail.provinsi
                                            ? `, ${detail.provinsi}`
                                            : ''}
                                    </DetailField>
                                </dl>

                                {canSeeFamilyContact && (
                                    <div className="py-4">
                                        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                                            <Users
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            <span>
                                                Kontak Keluarga / Saudara
                                            </span>
                                        </div>
                                        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                                            <DetailField label="Nama Keluarga">
                                                {detail.relativeName || '—'}
                                            </DetailField>
                                            <DetailField label="Telp/HP Keluarga">
                                                {detail.relativePhone &&
                                                detail.relativePhone !== '-' ? (
                                                    <a
                                                        href={`tel:${detail.relativePhone.replace(/[^\d+]/g, '')}`}
                                                        className="inline-flex items-center gap-1 font-mono font-medium text-[var(--accent)] tabular-nums underline-offset-4 hover:underline"
                                                    >
                                                        <Phone
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        {detail.relativePhone}
                                                    </a>
                                                ) : (
                                                    '—'
                                                )}
                                            </DetailField>
                                            <DetailField
                                                label="Alamat Keluarga"
                                                fullWidth
                                            >
                                                {detail.relativeAddress || '—'}
                                            </DetailField>
                                        </dl>
                                    </div>
                                )}

                                <div className="space-y-3 pt-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                            Koordinat Geospasial Domisili
                                        </p>
                                        {hasCoordinates ? (
                                            <div className="flex flex-wrap items-center gap-3">
                                                <span className="font-mono text-[12px] text-foreground tabular-nums">
                                                    {detail.latitude!.toFixed(
                                                        6,
                                                    )}
                                                    ,{' '}
                                                    {detail.longitude!.toFixed(
                                                        6,
                                                    )}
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
                                                height="220px"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </Panel>

                        {/* Panel 3: Riwayat Klinis, Gejala & Pemeriksaan Lab */}
                        <Panel
                            padded
                            title={
                                <span className="flex items-center gap-2">
                                    <Activity
                                        className="size-4 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <span>
                                        Riwayat Klinis, Gejala &amp; Pemeriksaan
                                        Lab
                                    </span>
                                </span>
                            }
                        >
                            <div className="divide-y divide-[var(--rule)]">
                                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                                    <DetailField label="Mulai Sakit (Demam)">
                                        <span className="font-medium tabular-nums">
                                            {formatDate(detail.onsetDate)}
                                        </span>
                                    </DetailField>
                                    <DetailField label="Masuk RS / Klinik">
                                        <span className="tabular-nums">
                                            {detail.admissionDate
                                                ? formatDate(
                                                      detail.admissionDate,
                                                  )
                                                : '—'}
                                        </span>
                                        {detail.wardName && (
                                            <span className="text-muted-foreground">
                                                {' '}
                                                · {detail.wardName}
                                            </span>
                                        )}
                                    </DetailField>
                                    <DetailField label="Keadaan Penderita">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <StatusText
                                                tone={
                                                    LEPTO_OUTCOME_TONE[
                                                        detail.outcome
                                                    ]
                                                }
                                            >
                                                {
                                                    LEPTO_OUTCOME_LABEL[
                                                        detail.outcome
                                                    ]
                                                }
                                            </StatusText>
                                            {detail.outcomeDate && (
                                                <span className="text-[12px] text-muted-foreground tabular-nums">
                                                    ·{' '}
                                                    {formatDate(
                                                        detail.outcomeDate,
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    </DetailField>
                                    <DetailField label="Pemberian Obat">
                                        <span className="tabular-nums">
                                            {detail.medicationDate
                                                ? formatDate(
                                                      detail.medicationDate,
                                                  )
                                                : '—'}
                                        </span>
                                    </DetailField>
                                </dl>

                                <div className="space-y-3 py-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                            Gejala Klinis
                                        </p>
                                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                            {positiveSymptoms.length} positif ·{' '}
                                            {negativeSymptoms.length} tidak
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {positiveSymptoms.map((s) => (
                                            <Badge
                                                key={s.key}
                                                variant="outline"
                                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[11.5px] font-medium text-[var(--pill-warning-ink)]"
                                            >
                                                {s.label}
                                            </Badge>
                                        ))}
                                        {positiveSymptoms.length === 0 && (
                                            <span className="text-[12.5px] text-muted-foreground">
                                                Tidak ada gejala positif yang
                                                dicatat.
                                            </span>
                                        )}
                                    </div>
                                    {negativeSymptoms.length > 0 && (
                                        <p className="text-[12px] leading-relaxed text-muted-foreground">
                                            Tidak ditemukan:{' '}
                                            {negativeSymptoms
                                                .map((s) => s.label)
                                                .join(', ')}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-3 py-4">
                                    <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                        Hasil Laboratorium &amp; Penunjang
                                    </p>
                                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                                        {labEntries.map(([label, value]) => (
                                            <div key={label}>
                                                <dt className="text-[11.5px] text-muted-foreground">
                                                    {label}
                                                </dt>
                                                <dd className="mt-0.5 font-mono text-[13px] font-medium text-foreground tabular-nums">
                                                    {value || '—'}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>

                                {detail.hospitalHistory.length > 0 && (
                                    <div className="space-y-2.5 py-4">
                                        <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                            Riwayat Klinik / RS yang Merawat
                                        </p>
                                        <ul className="divide-y divide-[var(--rule)] text-[13px]">
                                            {detail.hospitalHistory.map(
                                                (h, i) => (
                                                    <li
                                                        key={i}
                                                        className="flex flex-wrap items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                                    >
                                                        <div>
                                                            <span className="font-medium text-foreground">
                                                                {h.name || '—'}
                                                            </span>
                                                            {h.address && (
                                                                <span className="text-muted-foreground">
                                                                    {' '}
                                                                    —{' '}
                                                                    {h.address}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {h.admissionDate && (
                                                            <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                                                Masuk:{' '}
                                                                {
                                                                    h.admissionDate
                                                                }
                                                            </span>
                                                        )}
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    </div>
                                )}

                                {detail.clinicalNotes && (
                                    <div className="pt-4">
                                        <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                            Catatan Klinis
                                        </p>
                                        <p className="mt-1.5 max-w-[72ch] text-[13px] leading-relaxed whitespace-pre-line text-muted-foreground">
                                            {detail.clinicalNotes}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </Panel>

                        {/* Panel 4: Penyelidikan Epidemiologi (PE) */}
                        <Panel
                            padded
                            title={
                                <span className="flex items-center gap-2">
                                    <ClipboardCheck
                                        className="size-4 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <span>
                                        Penyelidikan Epidemiologi (PE)
                                    </span>
                                </span>
                            }
                            aside={
                                detail.pe ? (
                                    <StatusText tone="good">
                                        PE terisi
                                    </StatusText>
                                ) : (
                                    <StatusText tone="warn">
                                        Belum diisi
                                    </StatusText>
                                )
                            }
                        >
                            {detail.pe ? (
                                <LeptoPeSummary pe={detail.pe} />
                            ) : (
                                <p className="text-[13px] leading-relaxed text-muted-foreground">
                                    {canPe
                                        ? 'Belum ada data Penyelidikan Epidemiologi. Klik tombol di bawah untuk mengisi formulir PE 7 bagian bagi kasus ini.'
                                        : 'Formulir PE hanya dapat diisi oleh Puskesmas wilayah yang ditugaskan (petugas zoonosis) atau Administrator.'}
                                </p>
                            )}
                            {canPe && (
                                <div className="mt-4">
                                    <Button asChild size="sm">
                                        <Link href={`/lepto/${detail.id}/pe`}>
                                            <FilePenLine
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            {detail.pe
                                                ? 'Perbarui Form PE'
                                                : 'Isi Form PE'}
                                        </Link>
                                    </Button>
                                </div>
                            )}
                        </Panel>

                        {/* Panel 5: Lampiran Berkas */}
                        <Panel
                            title="Lampiran Berkas"
                            subtitle="Hasil lab/RDT, foto rontgen paru, surat rujukan, atau dokumentasi PE (PDF/JPG/PNG/WEBP)."
                            padded
                        >
                            <AttachmentDropzone
                                leptoReportId={detail.id}
                                readOnly={!canUpdate}
                                title="Unggah lampiran kasus Leptospirosis"
                                subtitle="Hasil lab/RDT, foto rontgen paru, surat rujukan, atau dokumentasi PE"
                            />
                        </Panel>

                        {/* Panel 6: Riwayat Penanganan Kasus */}
                        <CaseHandlingTimeline
                            entries={detail.handlingHistory}
                            subtitle="Kronologi pelaporan, penerimaan Puskesmas, penyelidikan epidemiologi (PE), koreksi wilayah, dan verifikasi kasus Leptospirosis"
                        />

                        {/* Panel 7: Riwayat Log Notifikasi WhatsApp */}
                        <Panel
                            padded
                            title={
                                <span className="flex items-center gap-2">
                                    <MessageSquare
                                        className="size-4 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    Riwayat Log Notifikasi WhatsApp
                                </span>
                            }
                            subtitle="Pemberitahuan otomatis sesuai wilayah, rujukan lintas wilayah & pengiriman ulang ke petugas"
                            aside={
                                canSendLeptoWa ? (
                                    <LeptoManualNotifyButton
                                        reportId={detail.id}
                                        reportNumber={detail.reportNumber}
                                        patientNik={detail.patientNik}
                                        patientName={detail.patientName}
                                        patientAddress={detail.patientAddress}
                                        patientPhonePrimary={detail.phone}
                                        patientPhoneSecondary={
                                            canSeeFamilyContact
                                                ? detail.relativePhone
                                                : null
                                        }
                                        kelurahan={detail.kelurahan}
                                        kecamatan={detail.kecamatan}
                                        kota={detail.kota}
                                        rt={detail.rt}
                                        rw={detail.rw}
                                        onsetDate={detail.onsetDate}
                                        caseClassLabel={
                                            LEPTO_CASE_CLASS_LABEL[
                                                detail.caseClass
                                            ]
                                        }
                                        outcomeLabel={
                                            LEPTO_OUTCOME_LABEL[detail.outcome]
                                        }
                                        isKlbAlert={detail.isKlbAlert}
                                        shortPath={leptoShortPath}
                                        sourceFacilityName={
                                            detail.sourceFacilityName ??
                                            detail.institutionName
                                        }
                                        puskesmasName={
                                            detail.assignedPuskesmasName
                                        }
                                        puskesmasOfficers={puskesmasOfficers}
                                        targets={manualTargets}
                                        matrixSummary={leptoMatrixSummary}
                                        includeReplyInstructions={
                                            detail.status === 'ASSIGNED'
                                        }
                                        gatewayEnabled={waGateway.enabled}
                                        size="xs"
                                    />
                                ) : undefined
                            }
                        >
                            <WaDispatchLog
                                reportId={detail.id}
                                entries={detail.waDispatches}
                                gatewayEnabled={waGateway.enabled}
                            />
                        </Panel>
                    </div>

                    {/* Right Sidebar (NOT sticky so nothing clips under header) */}
                    <aside className="space-y-5 lg:self-start">
                        <Panel
                            padded
                            title={
                                <span className="flex items-center gap-2">
                                    <Building2
                                        className="size-4 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <span>Alur &amp; Disposisi Wilayah</span>
                                </span>
                            }
                        >
                            <ol className="relative space-y-4 border-l border-[var(--border)] pl-5">
                                <li className="relative">
                                    <span
                                        aria-hidden
                                        className="absolute top-1 -left-[25px] size-2.5 rounded-full border-2 border-[var(--surface)] bg-[var(--accent)]"
                                    />
                                    <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                        1. Fasilitas Pelapor
                                    </p>
                                    <p className="mt-0.5 text-[13px] font-medium text-foreground">
                                        {sourceLabel}
                                    </p>
                                    {detail.institutionCity && (
                                        <p className="text-[12px] text-muted-foreground">
                                            {detail.institutionCity}
                                        </p>
                                    )}
                                </li>

                                <li className="relative">
                                    <span
                                        aria-hidden
                                        className={cn(
                                            'absolute top-1 -left-[25px] size-2.5 rounded-full border-2 border-[var(--surface)]',
                                            detail.assignedPuskesmasName
                                                ? 'bg-[var(--accent)]'
                                                : 'bg-[var(--border)]',
                                        )}
                                    />
                                    <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                                        2. Puskesmas Domisili
                                    </p>
                                    <p className="mt-0.5 text-[13px] font-medium text-foreground">
                                        {detail.assignedPuskesmasName ??
                                            'Belum ditetapkan'}
                                    </p>
                                    {isOutOfRegion && (
                                        <p className="mt-1 inline-flex items-center rounded-full border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pill-warning-ink)]">
                                            Luar wilayah:{' '}
                                            {detail.crossBorderTargetCity}
                                        </p>
                                    )}
                                    {detail.crossBorderNotes && (
                                        <p className="mt-1 text-[12px] text-muted-foreground">
                                            {detail.crossBorderNotes}
                                        </p>
                                    )}
                                </li>
                            </ol>

                            <dl className="mt-4 space-y-2.5 border-t border-[var(--rule)] pt-4 text-[12.5px]">
                                <div className="flex items-center justify-between gap-2">
                                    <dt className="text-muted-foreground">
                                        Status Laporan
                                    </dt>
                                    <dd>
                                        <StatusText
                                            tone={
                                                LEPTO_STATUS_TONE[detail.status]
                                            }
                                        >
                                            {LEPTO_STATUS_LABEL[detail.status]}
                                        </StatusText>
                                    </dd>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <dt className="text-muted-foreground">
                                        Klasifikasi
                                    </dt>
                                    <dd>
                                        <Badge
                                            variant="outline"
                                            className={cn(
                                                'text-[10.5px] font-medium',
                                                caseClassBadgeStyle(
                                                    detail.caseClass,
                                                ),
                                            )}
                                        >
                                            {
                                                LEPTO_CASE_CLASS_LABEL[
                                                    detail.caseClass
                                                ]
                                            }
                                        </Badge>
                                    </dd>
                                </div>
                                {detail.verifiedAt && (
                                    <div className="flex items-center justify-between gap-2">
                                        <dt className="text-muted-foreground">
                                            Diverifikasi
                                        </dt>
                                        <dd className="inline-flex items-center gap-1 font-mono text-[11.5px] text-foreground tabular-nums">
                                            <CheckCircle2
                                                className="size-3 text-[var(--positive)]"
                                                aria-hidden
                                            />
                                            {formatDate(detail.verifiedAt)}
                                        </dd>
                                    </div>
                                )}
                            </dl>

                            {detail.rejectionReason && (
                                <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3 py-2.5 text-[12px] text-[var(--pill-negative-ink)]">
                                    <p className="font-semibold">
                                        Alasan Penolakan / Pengembalian
                                    </p>
                                    <p className="mt-0.5 leading-relaxed">
                                        {detail.rejectionReason}
                                    </p>
                                </div>
                            )}
                        </Panel>
                    </aside>
                </div>
            </PageContent>
        </PageBody>
    );
}

function LeptoPeSummary({
    pe,
}: {
    pe: NonNullable<Awaited<ReturnType<typeof getLeptoReportDetail>>>['pe'];
}) {
    if (!pe) return null;
    return (
        <div className="divide-y divide-[var(--rule)] text-[13px]">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 pb-4 sm:grid-cols-2">
                <DetailField label="Tanggal PE">
                    <span className="font-medium tabular-nums">
                        {formatDate(pe.peDate)}
                    </span>
                </DetailField>
                <DetailField label="Petugas PE">
                    <span className="font-medium">{pe.officerName}</span>
                    {pe.officerNip && (
                        <span className="block font-mono text-[11.5px] text-muted-foreground tabular-nums">
                            NIP {pe.officerNip}
                        </span>
                    )}
                </DetailField>
                <DetailField label="No. Epid">
                    <span className="font-mono tabular-nums">
                        {pe.noEpid ?? '—'}
                    </span>
                </DetailField>
                <DetailField label="Kondisi Lingkungan">
                    Banjir 2 minggu:{' '}
                    <span className="font-medium">
                        {pe.floodTwoWeeks === 'YA' ? 'Ya' : 'Tidak'}
                    </span>
                    {pe.floodTwoWeeks === 'YA' && pe.floodDurationText
                        ? ` (${pe.floodDurationText})`
                        : ''}
                </DetailField>
                <DetailField label="Penderita Serupa Sekitar">
                    {pe.neighborsSimilarIllness === 'YA'
                        ? `Ya${pe.neighborsIllnessWhen ? ` (${pe.neighborsIllnessWhen})` : ''}`
                        : 'Tidak'}
                </DetailField>
                <DetailField label="Kontak Spesimen / Serum">
                    <span className="tabular-nums">
                        {pe.specimens.length > 0
                            ? `${pe.specimens.length} spesimen tercatat`
                            : '—'}
                    </span>
                </DetailField>
            </dl>
            {pe.conclusion && (
                <div className="pt-4">
                    <p className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Kesimpulan PE
                    </p>
                    <p className="mt-1 max-w-[72ch] leading-relaxed text-muted-foreground">
                        {pe.conclusion}
                    </p>
                </div>
            )}
        </div>
    );
}
