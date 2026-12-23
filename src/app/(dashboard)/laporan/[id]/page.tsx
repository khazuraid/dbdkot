import {
    Activity,
    AlertCircle,
    ArrowLeft,
    Building2,
    Clock,
    FileDown,
    FileEdit,
    FileSpreadsheet,
    FileText,
    Flame,
    MapPin,
    MessageSquare,
    Paperclip,
    ShieldCheck,
    Stethoscope,
    User,
} from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReassignControl } from '@/app/(dashboard)/admin/koreksi-wilayah/reassign-control';
import { PeActionToolbar } from '@/app/(dashboard)/pe/pe-actions';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { CaseHandlingTimeline } from '@/components/reports/case-handling-timeline';
import { ManualNotifyButton } from '@/components/reports/manual-notify-button';
import { PatientMapPanel } from '@/components/reports/patient-map-panel';
import { SlaCountdown } from '@/components/reports/sla-countdown';
import { StatusStepper } from '@/components/reports/status-stepper';
import { WaDispatchLog } from '@/components/reports/wa-dispatch-log';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { findPuskesmasByKelurahan } from '@/lib/domain/assignment';
import {
    canEditPeDocumentMeta,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import {
    listActivePuskesmasWithCoverageOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { listPuskesmasWaOfficers } from '@/lib/domain/notify';
import { getPuskesmasPeDefaults } from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    buildManualNotifyTargets,
    CASE_TYPE_LABEL,
    canManageFacilityReport,
    canManagePeRow,
    formatEpisodeLabel,
    STATUS_LABEL,
    STATUS_TONE,
} from '@/lib/domain/report-labels';
import { formatDate, formatNumber } from '@/lib/format';
import {
    getModuleMatrixTargets,
    isPuskesmasArbovirosisProfile,
} from '@/lib/permissions';
import {
    actorHasPermission,
    canSendManualWa,
    requireProgram,
} from '@/lib/session';
import { getOrCreateShortPath } from '@/lib/short-links';
import { getWhatsAppGatewaySummary } from '@/lib/whatsapp';
import { DraftActionToolbar } from './draft-actions';
import { Field } from './field';
import { ReportAction } from './report-action';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

export default async function LaporanDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const actor = await requireProgram('DBD');
    const report = await getReport(actor, id);

    if (!report) notFound();

    const isPuskesmasSource =
        report.sourceType === 'PUSKESMAS_POLI' ||
        report.sourceType === 'PUSKESMAS';
    const isDinkesSource = report.sourceType === 'DINKES';
    const sourceLabel = isPuskesmasSource
        ? 'Puskesmas'
        : isDinkesSource
          ? 'Dinas Kesehatan'
          : 'Rumah Sakit';
    const primarySourceFacility =
        report.sourceFacilityName ?? report.institutionName ?? '-';
    const recordedByOtherFacility =
        report.sourceFacilityName &&
        report.institutionName &&
        report.sourceFacilityName.trim().toLowerCase() !==
            report.institutionName.trim().toLowerCase()
            ? report.institutionName
            : null;

    const canUpdateDbd = actorHasPermission(actor, 'dbd:update');
    const canCreatePe = actorHasPermission(actor, 'pe:create');
    const canUpdatePe = actorHasPermission(actor, 'pe:update');
    const isPuskesmasActor =
        actor.role === 'PUSKESMAS' ||
        (isPuskesmasArbovirosisProfile(actor.roleProfiles, actor.roleProfile) &&
            Boolean(actor.institutionId));

    const canReview =
        canUpdateDbd &&
        report.status === 'ASSIGNED' &&
        Boolean(report.assignedPuskesmasId) &&
        (actor.role === 'ADMIN' ||
            (isPuskesmasActor &&
                report.assignedPuskesmasId === actor.institutionId));
    const canStartPe =
        canCreatePe &&
        report.status === 'ASSIGNED_ACCEPTED' &&
        (actor.role === 'ADMIN' ||
            (isPuskesmasActor &&
                report.assignedPuskesmasId === actor.institutionId));
    const canRevertToAssigned =
        canUpdateDbd &&
        actor.role === 'ADMIN' &&
        (report.status === 'ASSIGNED_ACCEPTED' ||
            report.status === 'PE_IN_PROGRESS') &&
        Boolean(report.assignedPuskesmasId);
    const canVerify =
        canUpdatePe &&
        (actor.role === 'ADMIN' || actor.role === 'DINKES') &&
        report.status === 'PE_COMPLETED';
    const canClose =
        canUpdateDbd &&
        (report.status === 'VERIFIED' || report.status === 'SIKLUS_2_DONE') &&
        (actor.role === 'ADMIN' ||
            actor.role === 'DINKES' ||
            (isPuskesmasActor &&
                report.assignedPuskesmasId === actor.institutionId));
    const canReassign =
        canUpdateDbd &&
        (actor.role === 'DINKES' || actor.role === 'ADMIN') &&
        (report.status === 'SUBMITTED' ||
            report.status === 'PUSKESMAS_REJECTED' ||
            report.status === 'CROSS_BORDER_PENDING' ||
            (report.status === 'ASSIGNED' && !report.assignedPuskesmasId));

    const [puskesmasOptions, kelurahanOptions] =
        canReassign || canReview
            ? await Promise.all([
                  listActivePuskesmasWithCoverageOptions(),
                  listKelurahanOptions(),
              ])
            : [[], []];
    const currentDomicile = {
        patientAddress: report.patient.address,
        kelurahan: report.kelurahan,
        kecamatan: report.kecamatan,
        kota: report.kota,
        provinsi: report.provinsi,
        rt: report.rt,
        rw: report.rw,
    };

    const isDraft = report.status === 'DRAFT';
    const canManageReport =
        canUpdateDbd &&
        canManageFacilityReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            reportStatus: report.status,
        });

    const fallbackPuskesmas = report.assignedPuskesmasId
        ? null
        : await findPuskesmasByKelurahan(report.kelurahan);
    const resolvedPuskesmasId =
        report.assignedPuskesmasId ?? fallbackPuskesmas?.id ?? null;
    const resolvedPuskesmasName =
        report.assignedPuskesmasName ?? fallbackPuskesmas?.name ?? null;
    const [officersByPkm, waGateway, puskesmasDefaults, rolePermissionsMap] =
        await Promise.all([
            resolvedPuskesmasId
                ? listPuskesmasWaOfficers([resolvedPuskesmasId], 'DBD')
                : Promise.resolve(
                      {} as Record<
                          string,
                          { id: string; name: string; phone: string }[]
                      >,
                  ),
            getWhatsAppGatewaySummary(),
            report.pe
                ? getPuskesmasPeDefaults(
                      report.pe.institutionId ?? resolvedPuskesmasId,
                  )
                : Promise.resolve(null),
            getRolePermissionsMap(),
        ]);
    const dbdMatrix = getModuleMatrixTargets('DBD', rolePermissionsMap);
    const dbdMatrixSummary = dbdMatrix.summaryText;
    const resolvedPeMeta = report.pe
        ? resolvePeDocumentMeta({
              formData: report.pe.formData,
              officerName: report.pe.officerName,
              officerNip: report.pe.officerNip,
              headOfPuskesmasName: report.pe.headOfPuskesmasName,
              headOfPuskesmasNip: report.pe.headOfPuskesmasNip,
              defaults: puskesmasDefaults,
              kota: report.kota,
              puskesmasName: resolvedPuskesmasName,
          })
        : null;
    const canEditPeMeta =
        canUpdatePe && report.pe
            ? canEditPeDocumentMeta({
                  actorRole: actor.role,
                  actorInstitutionId: actor.institutionId,
                  peInstitutionId: report.pe.institutionId,
                  assignedPuskesmasId: report.assignedPuskesmasId,
              })
            : false;
    const puskesmasOfficers = resolvedPuskesmasId
        ? (officersByPkm[resolvedPuskesmasId] ?? [])
        : [];
    const locationUnconfirmed =
        report.latitude === null || report.longitude === null;
    const canSendWa = canSendManualWa(actor, 'dbd:update');
    const manualNotifyTargets = buildManualNotifyTargets({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: report.institutionId,
        reportInstitutionName: report.institutionName,
        puskesmasId: resolvedPuskesmasId,
        puskesmasName: resolvedPuskesmasName,
        matrixActiveRoles: dbdMatrix.activeRoles,
    });
    const [reportShortPath, foggingShortPath] = await Promise.all([
        getOrCreateShortPath(`/laporan/${id}`),
        getOrCreateShortPath('/tindak-lanjut'),
    ]);

    return (
        <PageBody>
            <PageHeader
                title={report.reportNumber}
                context={
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[13px]">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold text-foreground">
                            {isPuskesmasSource ? (
                                <Activity
                                    className="size-3.5 text-emerald-600 dark:text-emerald-400"
                                    aria-hidden
                                />
                            ) : (
                                <Building2
                                    className="size-3.5 text-sky-600 dark:text-sky-400"
                                    aria-hidden
                                />
                            )}
                            Sumber: {sourceLabel}
                        </span>
                        <StatusText
                            tone={STATUS_TONE[report.status] ?? 'neutral'}
                        >
                            {STATUS_LABEL[report.status] ?? report.status}
                        </StatusText>
                        <span className="rounded bg-[var(--accent)]/10 px-2 py-0.5 font-semibold text-[var(--accent)]">
                            {CASE_TYPE_LABEL[report.caseType] ??
                                report.caseType}
                        </span>
                        {report.episodeNumber !== null &&
                            report.episodeNumber >= 2 && (
                                <span className="rounded-full border border-violet-500/35 bg-violet-500/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-violet-700 dark:text-violet-300">
                                    {formatEpisodeLabel(report.episodeNumber)}
                                </span>
                            )}
                        {report.episodeNumber === 1 &&
                            report.totalEpisodes > 1 && (
                                <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                                    Episode ke-1 ({report.totalEpisodes}{' '}
                                    riwayat)
                                </span>
                            )}
                        <span className="text-muted-foreground">·</span>
                        <span className="flex items-center gap-1 text-muted-foreground">
                            <Clock className="size-3.5" aria-hidden />
                            Dibuat: {formatDate(report.createdAt)}
                        </span>
                        <SlaCountdown
                            status={report.status}
                            assignedAt={report.assignedAt}
                            acceptedAt={report.acceptedAt}
                            createdAt={report.createdAt}
                        />
                    </div>
                }
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        {canSendWa && (
                            <ManualNotifyButton
                                reportId={id}
                                reportNumber={report.reportNumber}
                                patientNik={report.patient.nik}
                                patientName={report.patient.name}
                                patientAddress={report.patient.address}
                                patientPhone={report.patient.phone}
                                caseType={report.caseType}
                                admissionDate={report.admissionDate}
                                shortPath={reportShortPath}
                                kelurahan={report.kelurahan}
                                kecamatan={report.kecamatan}
                                kota={report.kota}
                                rt={report.rt}
                                rw={report.rw}
                                sourceFacilityName={primarySourceFacility}
                                context="REPORT"
                                targets={manualNotifyTargets}
                                puskesmasName={resolvedPuskesmasName}
                                puskesmasOfficers={puskesmasOfficers}
                                locationUnconfirmed={locationUnconfirmed}
                                includeReplyInstructions={
                                    report.status === 'ASSIGNED'
                                }
                                matrixSummary={dbdMatrixSummary}
                                gatewayEnabled={waGateway.enabled}
                            />
                        )}
                        {canManageReport && (
                            <DraftActionToolbar
                                reportId={id}
                                reportNumber={report.reportNumber}
                                canManage={canManageReport}
                                isDraft={isDraft}
                            />
                        )}
                        <Button asChild variant="outline" size="sm">
                            <Link
                                href="/laporan"
                                className="inline-flex items-center gap-1.5"
                            >
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Daftar Laporan
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent className="space-y-6">
                {/* Draft Alert Banner */}
                {isDraft && (
                    <div className="rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/10 p-4 shadow-xs">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-3">
                                <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                                <div className="space-y-0.5">
                                    <p className="text-[13.5px] font-semibold text-foreground">
                                        Laporan Berstatus Draf (Belum Dikirim ke
                                        Surveilans)
                                    </p>
                                    <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                                        Berkas kasus ini disimpan sebagai draf
                                        lokal faskes. Laporan belum didisposisi
                                        ke Puskesmas wilayah dan belum memicu
                                        SLA investigasi lapangan (24/72 jam).
                                        Anda dapat memeriksa data, mengedit
                                        rincian, menghapus draf ini, atau
                                        langsung mengirimkannya.
                                    </p>
                                </div>
                            </div>
                            <div className="shrink-0 pt-1 sm:pt-0">
                                <DraftActionToolbar
                                    reportId={id}
                                    reportNumber={report.reportNumber}
                                    canManage={canManageReport}
                                    isDraft={isDraft}
                                />
                            </div>
                        </div>
                    </div>
                )}

                {/* Clinical KPI Summary Bar */}
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-5">
                    {/* Trombosit */}
                    <div className="space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                        <span className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            <span>Trombosit</span>
                            <Activity className="size-3 text-[var(--accent)]" />
                        </span>
                        <div className="flex items-baseline gap-1.5 pt-0.5">
                            <span
                                className={`font-mono text-base font-bold ${
                                    (report.plateletCount ?? 999999) < 50000
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : (report.plateletCount ?? 999999) <
                                            100000
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-foreground'
                                }`}
                            >
                                {report.plateletCount
                                    ? formatNumber(report.plateletCount)
                                    : '—'}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                                sel/µL
                            </span>
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">
                            {report.plateletCount
                                ? report.plateletCount < 50000
                                    ? 'Trombositopenia Berat (Kritis)'
                                    : report.plateletCount < 100000
                                      ? 'Trombositopenia Sedang'
                                      : 'Trombosit Cukup'
                                : 'Tidak ada data lab'}
                        </p>
                    </div>

                    {/* Hematokrit */}
                    <div className="space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Hematokrit (Ht)
                        </span>
                        <div className="flex items-baseline gap-1 pt-0.5">
                            <span className="font-mono text-base font-bold text-foreground">
                                {report.hematocrit
                                    ? `${report.hematocrit}%`
                                    : '—'}
                            </span>
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">
                            {report.hematocrit &&
                            Number(report.hematocrit) >= 45
                                ? 'Hemokonsentrasi Tinggi'
                                : 'Dalam batas fisiologis'}
                        </p>
                    </div>

                    {/* Serologi NS1 / Rapid */}
                    <div className="space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            NS1 Rapid Test
                        </span>
                        <div className="pt-0.5">
                            <span
                                className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    report.dengueBlot === 'POSITIF'
                                        ? 'border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                                        : report.dengueBlot === 'NEGATIF'
                                          ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                          : 'border border-[var(--border)] bg-[var(--raised)] text-muted-foreground'
                                }`}
                            >
                                {report.dengueBlot ?? 'TIDAK DIPERIKSA'}
                            </span>
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">
                            Antigen Dengue Akut
                        </p>
                    </div>

                    {/* Serologi IgM / IgG */}
                    <div className="space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            IgM / IgG Dengue
                        </span>
                        <div className="flex items-center gap-1.5 pt-0.5">
                            <span className="font-mono text-[11px] font-medium text-foreground">
                                IgM:{' '}
                                <span
                                    className={
                                        report.igm === 'POSITIF'
                                            ? 'font-bold text-rose-600 dark:text-rose-400'
                                            : 'text-muted-foreground'
                                    }
                                >
                                    {report.igm ?? '-'}
                                </span>
                            </span>
                            <span>·</span>
                            <span className="font-mono text-[11px] font-medium text-foreground">
                                IgG:{' '}
                                <span
                                    className={
                                        report.igg === 'POSITIF'
                                            ? 'font-bold text-amber-600 dark:text-amber-400'
                                            : 'text-muted-foreground'
                                    }
                                >
                                    {report.igg ?? '-'}
                                </span>
                            </span>
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">
                            Antibodi Fase Lanjut
                        </p>
                    </div>

                    {/* Usia & Kategori Pasien */}
                    <div className="col-span-2 space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:col-span-4 lg:col-span-1">
                        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Kategori Pasien
                        </span>
                        <div className="flex items-center gap-1.5 pt-0.5">
                            <span className="font-mono text-base font-bold text-foreground">
                                {report.patient.age} Th
                            </span>
                            <span className="text-xs text-muted-foreground">
                                (
                                {report.patient.gender === 'L'
                                    ? 'Laki-laki'
                                    : 'Perempuan'}
                                )
                            </span>
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">
                            {report.patient.age < 5
                                ? 'Balita (Kelompok Rentan)'
                                : report.patient.age < 15
                                  ? 'Anak (Kelompok Rentan)'
                                  : report.patient.age >= 60
                                    ? 'Lansia (Kelompok Rentan)'
                                    : 'Dewasa Produktif'}
                        </p>
                    </div>
                </div>
                {/* Decision Action Bar if pending actor action */}
                {(canReview ||
                    canStartPe ||
                    canRevertToAssigned ||
                    canVerify ||
                    canClose ||
                    canReassign) && (
                    <div className="rounded-[var(--radius-card)] border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4 shadow-xs">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <p className="text-[13.5px] font-semibold text-foreground">
                                    Keputusan Tindak Lanjut Surveilans
                                </p>
                                <p className="text-[12px] text-muted-foreground">
                                    Tindakan yang perlu diambil oleh faskes Anda
                                    pada tahap kasus saat ini.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {canReview && (
                                    <>
                                        <ReportAction
                                            id={id}
                                            transition="ACCEPT"
                                            label="Terima Tugas PE (SLA 72j)"
                                            primary
                                        />
                                        <ReportAction
                                            id={id}
                                            transition="REJECT"
                                            label="Tolak Tugas"
                                            currentDomicile={currentDomicile}
                                            kelurahanOptions={kelurahanOptions}
                                            puskesmasOptions={puskesmasOptions}
                                        />
                                    </>
                                )}
                                {canStartPe && (
                                    <>
                                        <ReportAction
                                            id={id}
                                            transition="START_PE"
                                            label="Mulai PE Lapangan"
                                        />
                                        <Button asChild size="sm">
                                            <Link
                                                href={`/pe/baru?reportId=${id}`}
                                            >
                                                Isi Formulir PE Sekarang
                                            </Link>
                                        </Button>
                                    </>
                                )}
                                {canRevertToAssigned && (
                                    <ReportAction
                                        id={id}
                                        transition="REVERT_TO_ASSIGNED"
                                        label="Ubah ke Belum Diterima"
                                    />
                                )}
                                {canVerify && (
                                    <>
                                        <ReportAction
                                            id={id}
                                            transition="VERIFY"
                                            label={
                                                report.pe?.foggingRecommended
                                                    ? 'Verifikasi & Wajib Fogging Fokus'
                                                    : 'Verifikasi Hasil PE'
                                            }
                                            primary
                                        />
                                        <ReportAction
                                            id={id}
                                            transition="REJECT_BY_DINKES"
                                            label="Kembalikan Berkas PE"
                                        />
                                    </>
                                )}
                                {canClose && (
                                    <ReportAction
                                        id={id}
                                        transition="MARK_CLOSED"
                                        label="Tutup Kasus (Selesai)"
                                        primary
                                    />
                                )}
                                {canReassign && (
                                    <ReassignControl
                                        reportId={id}
                                        reportNumber={report.reportNumber}
                                        status={report.status}
                                        kelurahan={report.kelurahan}
                                        kota={report.kota}
                                        currentDomicile={currentDomicile}
                                        kelurahanOptions={kelurahanOptions}
                                        options={puskesmasOptions}
                                    />
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Status Stepper */}
                <Panel padded title="Alur Kasus & Kepatuhan SLA">
                    <StatusStepper status={report.status} />
                </Panel>

                {/* Cross border or rejection alerts */}
                {report.status === 'CROSS_BORDER_PENDING' && (
                    <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--warning)]/30 bg-[var(--pill-warning-bg)] p-4 text-[13px] text-[var(--warning)]">
                        <AlertCircle className="size-5 shrink-0" aria-hidden />
                        <div>
                            <p className="font-semibold text-foreground">
                                Kasus Lintas Wilayah Domisili
                            </p>
                            <p className="mt-0.5 text-muted-foreground">
                                Domisili pasien berada di luar cakupan faskes
                                lokal (
                                {report.crossBorderTargetCity ??
                                    report.kota ??
                                    '-'}
                                ).{' '}
                                {(actor.role === 'DINKES' ||
                                    actor.role === 'ADMIN') && (
                                    <Link
                                        href="/admin/koreksi-wilayah?tab=cross_border"
                                        className="font-medium text-[var(--accent)] underline underline-offset-4"
                                    >
                                        Buka panel Koreksi &amp; Lintas Wilayah
                                        →
                                    </Link>
                                )}
                            </p>
                        </div>
                    </div>
                )}

                {report.rejectionReason && (
                    <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--negative)]/30 bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--negative)]">
                        <AlertCircle className="size-5 shrink-0" aria-hidden />
                        <div>
                            <p className="font-semibold">
                                Laporan Ditolak / Dikembalikan
                            </p>
                            <p className="mt-0.5">{report.rejectionReason}</p>
                        </div>
                    </div>
                )}

                {/* Klaster Spasial 100m Alert */}
                {report.clusterId && (
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2 text-[#e11d48]">
                                <MapPin className="size-4" aria-hidden />
                                Klaster Spasial &le; 100 Meter (
                                {report.clusterId})
                            </span>
                        }
                        subtitle="Kasus lain dalam radius 100 meter dan rentang waktu 14 hari."
                    >
                        {report.clusterSiblings.length === 0 ? (
                            <p className="text-[13px] text-muted-foreground">
                                Kasus ini teridentifikasi dalam radius klaster{' '}
                                {report.clusterId}.
                            </p>
                        ) : (
                            <ul className="flex flex-wrap gap-2.5">
                                {report.clusterSiblings.map((sib) => (
                                    <li key={sib.id}>
                                        <Link
                                            href={`/laporan/${sib.id}`}
                                            className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12.5px] font-medium shadow-2xs transition-colors hover:bg-[var(--raised)]"
                                        >
                                            <MapPin
                                                className="size-3.5 text-[#e11d48]"
                                                aria-hidden
                                            />
                                            <span className="font-mono">
                                                {sib.reportNumber}
                                            </span>
                                            <span className="text-muted-foreground">
                                                Kel. {sib.kelurahan ?? '-'}
                                            </span>
                                            <StatusText
                                                tone={
                                                    STATUS_TONE[sib.status] ??
                                                    'neutral'
                                                }
                                            >
                                                {STATUS_LABEL[sib.status] ??
                                                    sib.status}
                                            </StatusText>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                )}

                {/* Riwayat Episode DBD Pasien */}
                {(report.patientHistory.length > 1 ||
                    (report.episodeNumber !== null &&
                        report.episodeNumber >= 2)) && (
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <Activity
                                    className="size-4 text-violet-600 dark:text-violet-400"
                                    aria-hidden
                                />
                                <span>
                                    Riwayat Episode DBD Pasien (
                                    {report.totalEpisodes} Kali Tercatat)
                                </span>
                            </span>
                        }
                        subtitle="Urutan kronologis kasus DBD berdasarkan NIK pasien yang sama (minimal jarak 14 hari antar episode)."
                    >
                        <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-control)] border border-[var(--border)]">
                            {report.patientHistory.map((ep) => (
                                <div
                                    key={ep.id}
                                    className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px] ${
                                        ep.isCurrent
                                            ? 'bg-violet-500/8'
                                            : 'bg-[var(--surface)]'
                                    }`}
                                >
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span
                                            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                                ep.episodeNumber >= 2
                                                    ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                                    : 'bg-[var(--raised)] text-foreground'
                                            }`}
                                        >
                                            {formatEpisodeLabel(
                                                ep.episodeNumber,
                                            )}
                                        </span>
                                        {ep.canOpenDetail && !ep.isCurrent ? (
                                            <Link
                                                href={`/laporan/${ep.id}`}
                                                className="font-mono font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                            >
                                                {ep.reportNumber}
                                            </Link>
                                        ) : (
                                            <span className="font-mono font-semibold text-foreground">
                                                {ep.reportNumber}
                                            </span>
                                        )}
                                        {ep.isCurrent && (
                                            <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]">
                                                Laporan ini
                                            </span>
                                        )}
                                        <span className="rounded bg-[var(--raised)] px-1.5 py-0.5 text-[11px] font-medium">
                                            {CASE_TYPE_LABEL[ep.caseType] ??
                                                ep.caseType}
                                        </span>
                                        {ep.daysSincePrevious !== null && (
                                            <span className="font-mono text-[11px] text-muted-foreground">
                                                +{ep.daysSincePrevious} hari
                                                dari episode sebelumnya
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                                        <span>
                                            Rawat:{' '}
                                            <strong className="font-mono text-foreground">
                                                {formatDate(ep.admissionDate)}
                                            </strong>
                                        </span>
                                        <span>
                                            {ep.facilityName ??
                                                (ep.canOpenDetail
                                                    ? '-'
                                                    : 'Faskes lain')}
                                        </span>
                                        <StatusText
                                            tone={
                                                STATUS_TONE[ep.status] ??
                                                'neutral'
                                            }
                                        >
                                            {STATUS_LABEL[ep.status] ??
                                                ep.status}
                                        </StatusText>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Panel>
                )}

                {/* 2-Column Grid: Patient & Clinical Info + Facility & Spatial Location */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    {/* Patient Card */}
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <User
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                Identitas Pasien
                            </span>
                        }
                        subtitle="Data pasien terlindungi enkripsi AES-256"
                        aside={
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="size-3.5" aria-hidden />
                                Terverifikasi
                            </span>
                        }
                    >
                        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                            <Field
                                label="Nama Pasien"
                                value={report.patient.name}
                            />
                            <Field
                                label="NIK"
                                value={report.patient.nik || '—'}
                                numeric
                            />
                            <Field
                                label="Tanggal Lahir"
                                value={
                                    report.patient.birthDate
                                        ? formatDate(report.patient.birthDate)
                                        : '—'
                                }
                                numeric
                            />
                            <Field
                                label="Umur"
                                value={`${report.patient.age} tahun`}
                                numeric
                            />
                            <Field
                                label="Jenis Kelamin"
                                value={
                                    report.patient.gender === 'L'
                                        ? 'Laki-laki (L)'
                                        : 'Perempuan (P)'
                                }
                            />
                            <Field
                                label="Nomor Telepon"
                                value={report.patient.phone || '-'}
                                numeric
                            />
                            <Field
                                label="Alamat Domisili"
                                value={report.patient.address}
                                wide
                            />
                        </dl>
                    </Panel>

                    {/* Facility & Routing Card */}
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <Building2
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                Sumber Lapor & Rujukan Faskes
                            </span>
                        }
                        subtitle="Asal faskes pelapor dan penugasan puskesmas"
                    >
                        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                            <div>
                                <dt className="text-[12px] text-muted-foreground">
                                    Fasilitas Pelapor (Sumber)
                                </dt>
                                <dd className="mt-1 space-y-0.5 text-[13.5px] font-medium text-foreground">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                                isPuskesmasSource
                                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                    : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                            }`}
                                        >
                                            {sourceLabel}
                                        </span>
                                        <span>{primarySourceFacility}</span>
                                    </div>
                                    {recordedByOtherFacility && (
                                        <p className="text-[11.5px] font-normal text-muted-foreground">
                                            Dicatat oleh{' '}
                                            {recordedByOtherFacility}
                                        </p>
                                    )}
                                </dd>
                            </div>
                            <Field
                                label="Puskesmas Wilayah Kerja"
                                value={
                                    report.assignedPuskesmasName ??
                                    'Belum ditugaskan'
                                }
                            />
                            <Field
                                label="Kelurahan"
                                value={report.kelurahan ?? '-'}
                            />
                            <Field
                                label="RW / RT"
                                value={
                                    report.rw || report.rt
                                        ? `RW ${report.rw ?? '-'} / RT ${report.rt ?? '-'}`
                                        : 'Belum diisi'
                                }
                                numeric
                            />
                            <Field
                                label="Kecamatan"
                                value={report.kecamatan ?? '-'}
                            />
                            <Field
                                label="Kota / Kabupaten"
                                value={report.kota ?? '-'}
                            />
                            <Field
                                label="Titik Koordinat GPS"
                                value={
                                    report.latitude !== null &&
                                    report.longitude !== null
                                        ? `${report.latitude.toFixed(6)}, ${report.longitude.toFixed(6)}`
                                        : 'Belum diisi'
                                }
                                numeric
                            />
                        </dl>

                        {locationUnconfirmed && (
                            <div className="mt-4 flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-amber-500/40 bg-amber-500/10 p-3 text-[12.5px] text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:text-amber-100">
                                <p className="leading-relaxed">
                                    Koordinat lokasi pasien belum dikonfirmasi.
                                    Anda tetap dapat mengirim notifikasi
                                    WhatsApp &amp; in-app ke Dinas Kesehatan
                                    atau Puskesmas wilayah untuk verifikasi
                                    lapangan.
                                </p>
                                {canSendWa && (
                                    <ManualNotifyButton
                                        reportId={id}
                                        reportNumber={report.reportNumber}
                                        patientNik={report.patient.nik}
                                        patientName={report.patient.name}
                                        patientAddress={report.patient.address}
                                        patientPhone={report.patient.phone}
                                        caseType={report.caseType}
                                        admissionDate={report.admissionDate}
                                        shortPath={reportShortPath}
                                        kelurahan={report.kelurahan}
                                        kecamatan={report.kecamatan}
                                        kota={report.kota}
                                        rt={report.rt}
                                        rw={report.rw}
                                        sourceFacilityName={
                                            primarySourceFacility
                                        }
                                        context="REPORT"
                                        targets={manualNotifyTargets}
                                        puskesmasName={resolvedPuskesmasName}
                                        puskesmasOfficers={puskesmasOfficers}
                                        locationUnconfirmed={true}
                                        includeReplyInstructions={
                                            report.status === 'ASSIGNED'
                                        }
                                        gatewayEnabled={waGateway.enabled}
                                        label="Kirim WA & Notif"
                                        size="xs"
                                        className="shrink-0"
                                    />
                                )}
                            </div>
                        )}

                        {/* Interactive mini-map showing investigation radius 100m */}
                        {report.latitude !== null &&
                            report.longitude !== null && (
                                <div className="mt-4 space-y-2 border-t border-[var(--rule)] pt-3.5">
                                    <div className="flex items-center justify-between text-[12px]">
                                        <span className="flex items-center gap-1.5 font-semibold text-foreground">
                                            <MapPin
                                                className="size-3.5 text-[#e11d48]"
                                                aria-hidden
                                            />
                                            Peta Lokasi Domisili (Radius
                                            Penyelidikan 100m)
                                        </span>
                                        <span className="font-mono text-muted-foreground tabular-nums">
                                            {report.latitude.toFixed(6)},{' '}
                                            {report.longitude.toFixed(6)}
                                        </span>
                                    </div>
                                    <PatientMapPanel
                                        lat={report.latitude}
                                        lng={report.longitude}
                                        interactive={false}
                                        height="220px"
                                    />
                                </div>
                            )}
                    </Panel>
                </div>

                {/* Clinical & Lab Panel */}
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <Stethoscope
                                className="size-4 text-[var(--accent)]"
                                aria-hidden
                            />
                            Data Klinis & Hasil Laboratorium
                        </span>
                    }
                    subtitle="Pemeriksaan darah, onset gejala, dan diagnosis Kemenkes"
                >
                    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Field
                            label="Tanggal Mulai Sakit"
                            value={
                                report.symptomOnsetDate
                                    ? formatDate(report.symptomOnsetDate)
                                    : '-'
                            }
                            numeric
                        />
                        <Field
                            label="Tanggal Masuk RS"
                            value={formatDate(report.admissionDate)}
                            numeric
                        />
                        <Field
                            label="Tanggal Tegak Diagnosa"
                            value={
                                report.diagnosisDate
                                    ? formatDate(report.diagnosisDate)
                                    : '-'
                            }
                            numeric
                        />
                        <Field
                            label="Tanggal Keluar RS"
                            value={
                                report.dischargeDate
                                    ? formatDate(report.dischargeDate)
                                    : '-'
                            }
                            numeric
                        />
                        <div>
                            <dt className="text-[12px] text-muted-foreground">
                                Trombosit
                            </dt>
                            <dd className="mt-1 flex items-center gap-2 font-mono text-[14px] font-semibold text-foreground tabular-nums">
                                {report.plateletCount
                                    ? formatNumber(report.plateletCount)
                                    : '-'}
                                {report.plateletCount &&
                                    report.plateletCount < 100000 && (
                                        <span className="py-0.2 rounded bg-[var(--pill-negative-bg)] px-1.5 text-[10.5px] font-semibold text-[var(--negative)]">
                                            &lt; 100.000 / &micro;L
                                        </span>
                                    )}
                            </dd>
                        </div>
                        <Field
                            label="Hematokrit (Ht)"
                            value={
                                report.hematocrit
                                    ? `${report.hematocrit}%`
                                    : '-'
                            }
                            numeric
                        />
                        <div>
                            <dt className="text-[12px] text-muted-foreground">
                                NS1 / IgM / IgG Blot
                            </dt>
                            <dd className="mt-1 flex items-center gap-1.5 font-mono text-[12.5px] font-medium">
                                <span className="rounded border bg-[var(--surface)] px-1.5 py-0.5">
                                    NS1: {report.dengueBlot ?? '-'}
                                </span>
                                <span className="rounded border bg-[var(--surface)] px-1.5 py-0.5">
                                    IgM: {report.igm ?? '-'}
                                </span>
                                <span className="rounded border bg-[var(--surface)] px-1.5 py-0.5">
                                    IgG: {report.igg ?? '-'}
                                </span>
                            </dd>
                        </div>
                        <Field
                            label="Diagnosis Klinis"
                            value={report.diagnosis ?? '-'}
                            wide
                        />
                    </dl>
                </Panel>

                {/* PE Result Panel */}
                {report.pe && (
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <Activity
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                Hasil Penyelidikan Epidemiologi (PE)
                            </span>
                        }
                        subtitle={`Petugas: ${resolvedPeMeta?.officerName ?? report.pe.officerName} ${resolvedPeMeta?.officerNip ? `(NIP: ${resolvedPeMeta.officerNip})` : ''} · Tanggal: ${formatDate(report.pe.peDate)}`}
                        aside={
                            <div className="flex flex-wrap items-center gap-2">
                                <StatusText
                                    tone={
                                        report.pe.transmissionRisk ===
                                        'POSITIF_PENULARAN'
                                            ? 'bad'
                                            : 'good'
                                    }
                                >
                                    {report.pe.transmissionRisk ===
                                    'POSITIF_PENULARAN'
                                        ? 'Positif Penularan (Wajib Fogging)'
                                        : 'Negatif Penularan'}
                                </StatusText>
                                {(actor.role === 'ADMIN' ||
                                    actor.role === 'DINKES' ||
                                    actor.institutionId ===
                                        report.assignedPuskesmasId) && (
                                    <PeActionToolbar
                                        peId={report.pe.id}
                                        reportNumber={report.reportNumber}
                                        showDetail={true}
                                        canManage={
                                            canUpdatePe &&
                                            canManagePeRow({
                                                actorRole: actor.role,
                                                actorInstitutionId:
                                                    actor.institutionId,
                                                peInstitutionId:
                                                    report.assignedPuskesmasId,
                                                peStatus: report.pe.status,
                                                reportStatus: report.status,
                                            })
                                        }
                                    />
                                )}
                                {canSendWa && (
                                    <ManualNotifyButton
                                        reportId={id}
                                        reportNumber={report.reportNumber}
                                        patientNik={report.patient.nik}
                                        patientName={report.patient.name}
                                        patientAddress={report.patient.address}
                                        patientPhone={report.patient.phone}
                                        caseType={report.caseType}
                                        admissionDate={report.admissionDate}
                                        shortPath={reportShortPath}
                                        kelurahan={report.kelurahan}
                                        kecamatan={report.kecamatan}
                                        kota={report.kota}
                                        rt={report.rt}
                                        rw={report.rw}
                                        sourceFacilityName={
                                            primarySourceFacility
                                        }
                                        context="PE"
                                        targets={manualNotifyTargets}
                                        puskesmasName={resolvedPuskesmasName}
                                        puskesmasOfficers={puskesmasOfficers}
                                        matrixSummary={dbdMatrixSummary}
                                        gatewayEnabled={waGateway.enabled}
                                        label="Kirim Notif PE"
                                        size="xs"
                                    />
                                )}
                            </div>
                        }
                    >
                        {/* Entomology Metrics Grid */}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <p className="text-[11px] font-medium text-muted-foreground">
                                    Angka Bebas Jentik (ABJ)
                                </p>
                                <p
                                    data-numeric
                                    className={`font-mono text-2xl font-bold tabular-nums ${
                                        Number(report.pe.abj ?? 0) < 95
                                            ? 'text-[var(--negative)]'
                                            : 'text-[var(--positive)]'
                                    }`}
                                >
                                    {report.pe.abj ?? '-'}%
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                    Target Nasional &ge; 95%
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <p className="text-[11px] font-medium text-muted-foreground">
                                    House Index (HI)
                                </p>
                                <p
                                    data-numeric
                                    className="font-mono text-2xl font-bold text-foreground tabular-nums"
                                >
                                    {report.pe.houseIndex ?? '-'}%
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                    {report.pe.housesPositive} dari{' '}
                                    {report.pe.housesInspected} rumah (+)
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <p className="text-[11px] font-medium text-muted-foreground">
                                    Container Index (CI)
                                </p>
                                <p
                                    data-numeric
                                    className="font-mono text-2xl font-bold text-foreground tabular-nums"
                                >
                                    {report.pe.containerIndex ?? '-'}%
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                    {report.pe.containersPositive} dari{' '}
                                    {report.pe.containersInspected} kontainer
                                    (+)
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <p className="text-[11px] font-medium text-muted-foreground">
                                    Breteau Index (BI)
                                </p>
                                <p
                                    data-numeric
                                    className="font-mono text-2xl font-bold text-foreground tabular-nums"
                                >
                                    {report.pe.breteauIndex ?? '-'}%
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                    Kontainer (+) per 100 rumah
                                </p>
                            </div>
                        </div>

                        <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--raised)]/40 p-3 text-[13px]">
                            <p className="font-semibold text-foreground">
                                Rekomendasi Tindak Lanjut:
                            </p>
                            <p className="mt-0.5 text-muted-foreground">
                                {report.pe.recommendation ||
                                    'Pemberantasan Sarang Nyamuk (PSN) 3M Plus dan penyuluhan lingkungan.'}
                            </p>
                        </div>

                        {resolvedPeMeta && (
                            <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--surface)] p-3 text-[12.5px]">
                                <div className="space-y-1">
                                    <p className="font-medium text-foreground">
                                        {resolvedPeMeta.kopLine1} ·{' '}
                                        {resolvedPeMeta.kopLine2} ·{' '}
                                        {resolvedPeMeta.kopLine3}
                                    </p>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        {resolvedPeMeta.kopSub}
                                    </p>
                                    <p className="pt-0.5 text-[12px] text-muted-foreground">
                                        Kepala Puskesmas:{' '}
                                        <span className="font-medium text-foreground">
                                            {resolvedPeMeta.headOfPuskesmasName ||
                                                'Belum diisi'}
                                        </span>
                                        {resolvedPeMeta.headOfPuskesmasNip
                                            ? ` (NIP: ${resolvedPeMeta.headOfPuskesmasNip})`
                                            : ''}
                                    </p>
                                </div>
                                {canEditPeMeta && (
                                    <Button asChild variant="outline" size="sm">
                                        <Link
                                            href={`/pe/${report.pe.id}/surat`}
                                        >
                                            <FileEdit
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            Custom Surat &amp; TTD
                                        </Link>
                                    </Button>
                                )}
                            </div>
                        )}

                        {/* Export Action Bar */}
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-4">
                            <Button asChild size="sm">
                                <a
                                    href={`/api/pdf/pe-lengkap/${report.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileDown className="size-4" aria-hidden />
                                    Export Semua Dokumen PDF (Lengkap)
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/${report.id}/excel`}
                                    download
                                >
                                    <FileSpreadsheet
                                        className="size-4 text-emerald-600"
                                        aria-hidden
                                    />
                                    Export Excel (.xlsx)
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/pe-lampiran/${report.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-4" aria-hidden />
                                    PDF Formulir &amp; Lampiran 1
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-kadinkes/${report.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-4" aria-hidden />
                                    PDF Surat Kadinkes
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-camat-lurah/${report.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-4" aria-hidden />
                                    PDF Surat Camat &amp; Lurah
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-srikandi/${report.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText
                                        className="size-4 text-sky-600"
                                        aria-hidden
                                    />
                                    PDF SRIKANDI TTE
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/${report.id}/docx?kind=surat-srikandi`}
                                    download
                                >
                                    <FileDown
                                        className="size-4 text-sky-600"
                                        aria-hidden
                                    />
                                    DOCX SRIKANDI TTE (.docx)
                                </a>
                            </Button>
                        </div>
                    </Panel>
                )}

                {/* Fogging Cycles Panel */}
                {report.foggingCycles.length > 0 && (
                    <Panel
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <Flame
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                Jadwal &amp; Pelaksanaan Fogging Fokus (2
                                Siklus)
                            </span>
                        }
                        aside={
                            <div className="flex flex-wrap items-center gap-2">
                                {canSendWa && (
                                    <ManualNotifyButton
                                        reportId={id}
                                        reportNumber={report.reportNumber}
                                        patientNik={report.patient.nik}
                                        patientName={report.patient.name}
                                        patientAddress={report.patient.address}
                                        patientPhone={report.patient.phone}
                                        caseType={report.caseType}
                                        admissionDate={report.admissionDate}
                                        shortPath={foggingShortPath}
                                        kelurahan={report.kelurahan}
                                        kecamatan={report.kecamatan}
                                        kota={report.kota}
                                        rt={report.rt}
                                        rw={report.rw}
                                        sourceFacilityName={
                                            primarySourceFacility
                                        }
                                        context="FOGGING"
                                        targets={manualNotifyTargets}
                                        puskesmasName={resolvedPuskesmasName}
                                        puskesmasOfficers={puskesmasOfficers}
                                        matrixSummary={dbdMatrixSummary}
                                        gatewayEnabled={waGateway.enabled}
                                        label="Kirim Notif Fogging"
                                        size="xs"
                                    />
                                )}
                                <Link
                                    href="/tindak-lanjut"
                                    className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
                                >
                                    Kelola Tindak Lanjut →
                                </Link>
                            </div>
                        }
                    >
                        <div className="grid gap-3 sm:grid-cols-2">
                            {report.foggingCycles.map((c) => (
                                <div
                                    key={c.id}
                                    className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-[13px]"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="font-semibold text-foreground">
                                            Siklus {c.cycleNumber} (H
                                            {c.cycleNumber === 1 ? '0' : '+7'})
                                        </span>
                                        <StatusText
                                            tone={
                                                c.status === 'DONE'
                                                    ? 'good'
                                                    : 'warn'
                                            }
                                        >
                                            {c.status === 'DONE'
                                                ? 'Selesai'
                                                : 'Terjadwal'}
                                        </StatusText>
                                    </div>
                                    <p className="mt-1 text-[12px] text-muted-foreground">
                                        Jadwal: {formatDate(c.scheduledDate)}
                                        {c.executedAt
                                            ? ` · Selesai: ${formatDate(c.executedAt)}`
                                            : ''}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </Panel>
                )}

                {/* Case Handling Timeline */}
                <CaseHandlingTimeline
                    entries={report.handlingHistory}
                    subtitle="Kronologi pelaporan, penerimaan Puskesmas, penyelidikan epidemiologi (PE), fogging, dan verifikasi kasus DBD"
                />

                {/* WhatsApp Dispatch Logs */}
                {(report.waDispatches.length > 0 ||
                    manualNotifyTargets.length > 0) && (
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
                        subtitle="Pemberitahuan otomatis sesuai wilayah & pengiriman manual ke petugas"
                        aside={
                            canSendWa ? (
                                <ManualNotifyButton
                                    reportId={id}
                                    reportNumber={report.reportNumber}
                                    patientNik={report.patient.nik}
                                    patientName={report.patient.name}
                                    patientAddress={report.patient.address}
                                    patientPhone={report.patient.phone}
                                    caseType={report.caseType}
                                    admissionDate={report.admissionDate}
                                    shortPath={reportShortPath}
                                    kelurahan={report.kelurahan}
                                    kecamatan={report.kecamatan}
                                    kota={report.kota}
                                    rt={report.rt}
                                    rw={report.rw}
                                    sourceFacilityName={primarySourceFacility}
                                    context="REPORT"
                                    targets={manualNotifyTargets}
                                    puskesmasName={resolvedPuskesmasName}
                                    puskesmasOfficers={puskesmasOfficers}
                                    locationUnconfirmed={locationUnconfirmed}
                                    includeReplyInstructions={
                                        report.status === 'ASSIGNED'
                                    }
                                    gatewayEnabled={waGateway.enabled}
                                    size="xs"
                                />
                            ) : undefined
                        }
                    >
                        <WaDispatchLog
                            reportId={id}
                            entries={report.waDispatches}
                            gatewayEnabled={waGateway.enabled}
                        />
                    </Panel>
                )}

                {/* Attachments Section */}
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <Paperclip
                                className="size-4 text-[var(--accent)]"
                                aria-hidden
                            />
                            Lampiran &amp; Berkas Pendukung Kasus
                        </span>
                    }
                    subtitle="Hasil laboratorium, surat rujukan faskes, atau dokumentasi penyelidikan"
                >
                    <AttachmentDropzone reportRSId={report.id} />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
