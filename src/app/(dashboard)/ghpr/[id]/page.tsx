import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AlertCircle, ArrowLeft, FileDown, PawPrint } from 'lucide-react';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions, users, waDispatches } from '@/db/schema';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import { listVarStockSummaryByInstitution } from '@/lib/domain/ghpr-serum';
import {
    buildGhprManualNotifyTargets,
    canEditOrDeleteGhprReport,
    canRecordGhprDose,
    canReferGhprRabiesCenter,
    canVerifyGhprReport,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
} from '@/lib/domain/ghpr-labels';
import {
    listActivePuskesmasWithCoverageOptions,
    listActiveRabiesCenters,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { listPuskesmasWaOfficers } from '@/lib/domain/notify';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { maskPhone } from '@/lib/security';
import { getOrCreateShortPath } from '@/lib/short-links';
import {
    actorHasPermission,
    canSendManualWa,
    requireProgram,
} from '@/lib/session';
import {
    extractWaErrorSummary,
    getWhatsAppGatewaySummary,
} from '@/lib/whatsapp';
import { GhprCrudToolbar } from '@/components/ghpr/ghpr-crud-toolbar';
import { GhprManualNotifyButton } from '@/components/ghpr/ghpr-manual-notify-button';
import {
    canViewGhprAnimalMonitoring,
    getModuleMatrixTargets,
    isDkpppOnlyActor,
    isPuskesmasZoonosisProfile,
} from '@/lib/permissions';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GhprDetailClient } from './ghpr-detail-client';
import { formatDate } from '@/lib/format';

export const instant = false;

export default async function GhprDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('GHPR');
    const { id } = await params;
    if (isDkpppOnlyActor(actor)) {
        redirect(`/ghpr/pemantauan/${id}`);
    }
    const canUpdateGhpr = actorHasPermission(actor, 'ghpr:update');
    const canDeleteGhpr = actorHasPermission(actor, 'ghpr:delete');
    const canVerifyGhpr =
        canUpdateGhpr && canVerifyGhprReport(actor.role);

    const [
        detail,
        actorRows,
        actorInstRows,
        puskesmasOptions,
        kelurahanOptions,
        rabiesCenters,
        varStockSources,
    ] = await Promise.all([
        getGhprReportDetail(actor, id),
        getDb()
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
        actor.institutionId
            ? getDb()
                  .select({ name: institutions.name })
                  .from(institutions)
                  .where(eq(institutions.id, actor.institutionId))
                  .limit(1)
            : Promise.resolve([]),
        canVerifyGhpr || canUpdateGhpr
            ? listActivePuskesmasWithCoverageOptions()
            : Promise.resolve([]),
        canVerifyGhpr || canUpdateGhpr
            ? listKelurahanOptions()
            : Promise.resolve([]),
        listActiveRabiesCenters(),
        listVarStockSummaryByInstitution(),
    ]);
    const actorName = actorRows[0]?.name ?? actor.email;
    const actorInstitutionName = actorInstRows[0]?.name ?? null;

    if (!detail) {
        notFound();
    }

    const canRecordDose =
        canUpdateGhpr &&
        canRecordGhprDose({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
            rabiesCenterInstitutionId: detail.rabiesCenterInstitutionId,
        });

    const canReferRabiesCenter =
        canUpdateGhpr &&
        canReferGhprRabiesCenter({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
            rabiesCenterInstitutionId: detail.rabiesCenterInstitutionId,
            status: detail.status,
        });

    const canAcceptOrReject =
        canUpdateGhpr &&
        (((actor.role === 'PUSKESMAS' ||
            isPuskesmasZoonosisProfile(
                actor.roleProfiles,
                actor.roleProfile,
            )) &&
            actor.institutionId === detail.assignedPuskesmasId) ||
            actor.role === 'ADMIN');

    const isDkpppMode = isDkpppOnlyActor(actor);
    const canManageObservation =
        canUpdateGhpr &&
        (actor.role === 'ADMIN' ||
            actor.role === 'DINKES' ||
            (actor.role === 'PUSKESMAS' &&
                (actor.institutionId === detail.assignedPuskesmasId ||
                    actor.institutionId ===
                        detail.rabiesCenterInstitutionId)));

    const canViewAnimalMonitoring = canViewGhprAnimalMonitoring(actor);

    const [waGateway, puskesmasOfficersMap, rawWaRows, rolePermissionsMap] =
        await Promise.all([
            getWhatsAppGatewaySummary(),
            listPuskesmasWaOfficers(
                detail.assignedPuskesmasId ? [detail.assignedPuskesmasId] : [],
                'GHPR',
            ),
            getDb()
                .select({
                    id: waDispatches.id,
                    eventKind: waDispatches.eventKind,
                    recipientPhone: waDispatches.recipientPhone,
                    recipientRole: waDispatches.recipientRole,
                    providerMode: waDispatches.providerMode,
                    status: waDispatches.deliveryStatus,
                    message: waDispatches.message,
                    responseMeta: waDispatches.responseMeta,
                    createdAt: waDispatches.createdAt,
                })
                .from(waDispatches)
                .where(eq(waDispatches.ghprReportId, detail.id))
                .orderBy(desc(waDispatches.createdAt))
                .limit(20),
            getRolePermissionsMap(),
        ]);
    const ghprMatrix = getModuleMatrixTargets('GHPR', rolePermissionsMap);
    const ghprMatrixSummary = ghprMatrix.summaryText;

    const waRows = rawWaRows.map((w) => ({
        id: w.id,
        eventKind: w.eventKind,
        recipientPhone:
            actor.role === 'ADMIN' || actor.role === 'DINKES'
                ? w.recipientPhone
                : maskPhone(w.recipientPhone),
        recipientRole: w.recipientRole,
        providerMode: w.providerMode,
        status: w.status,
        message: w.message,
        errorSummary: extractWaErrorSummary(w.responseMeta),
        createdAt: w.createdAt,
    }));

    const puskesmasOfficers = detail.assignedPuskesmasId
        ? (puskesmasOfficersMap[detail.assignedPuskesmasId] ?? [])
        : [];

    const canEditOrDelete =
        (canUpdateGhpr || canDeleteGhpr) &&
        canEditOrDeleteGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            status: detail.status,
        });

    const notifyTargets = buildGhprManualNotifyTargets({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: detail.institutionId,
        sourceFacilityName: detail.sourceFacilityName ?? detail.institutionName,
        puskesmasId: detail.assignedPuskesmasId,
        puskesmasName: detail.assignedPuskesmasName,
        rabiesCenterId: detail.rabiesCenterInstitutionId,
        rabiesCenterName: detail.rabiesCenterName,
        hasPatientPhone: Boolean(detail.phonePrimary || detail.phoneSecondary),
        matrixActiveRoles: ghprMatrix.activeRoles,
    });

    const animalInfo = `${GHPR_ANIMAL_LABEL[detail.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[detail.animalOwnership]})`;
    const exposureCategoryLabel = GHPR_EXPOSURE_LABEL[detail.exposureCategory];
    const varSummary = detail.varGiven
        ? `Ya (${detail.varActionType ?? 'VAR'} · ${detail.varRegimen})`
        : 'Tidak / Ditunda';
    const ghprShortPath = await getOrCreateShortPath(`/ghpr/${detail.id}`);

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
                        <StatusText tone={GHPR_STATUS_TONE[detail.status]}>
                            {GHPR_STATUS_LABEL[detail.status]}
                        </StatusText>
                        {Boolean(detail.crossBorderTargetCity?.trim()) && (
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
                                {detail.sourceFacilityName ??
                                    detail.institutionName ??
                                    '-'}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span>
                            Puskesmas:{' '}
                            <strong className="font-medium text-foreground">
                                {detail.assignedPuskesmasName ??
                                    'Belum dipetakan'}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">
                            Kejadian: {formatDate(detail.incidentAt)}
                        </span>
                    </span>
                }
            />

            <PageContent className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="active:scale-[0.97]"
                    >
                        <Link href={isDkpppMode ? '/ghpr/pemantauan' : '/ghpr'}>
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Daftar
                        </Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                        {canViewAnimalMonitoring && !isDkpppMode && (
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="active:scale-[0.97]"
                            >
                                <Link href={`/ghpr/pemantauan/${detail.id}`}>
                                    <PawPrint
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Pemantauan Hewan
                                </Link>
                            </Button>
                        )}
                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="active:scale-[0.97]"
                        >
                            <a
                                href={`/api/pdf/ghpr/${detail.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <FileDown className="size-3.5" aria-hidden />
                                Cetak PDF
                            </a>
                        </Button>
                        {canSendManualWa(actor, 'ghpr:update') &&
                            detail.status !== 'DRAFT' &&
                            notifyTargets.length > 0 && (
                                <GhprManualNotifyButton
                                    reportId={detail.id}
                                    reportNumber={detail.reportNumber}
                                    patientName={detail.patientName}
                                    patientPhonePrimary={detail.phonePrimary}
                                    patientPhoneSecondary={
                                        detail.phoneSecondary
                                    }
                                    kelurahan={detail.kelurahan}
                                    kecamatan={detail.kecamatan}
                                    kota={detail.kota}
                                    animalInfo={animalInfo}
                                    exposureCategoryLabel={
                                        exposureCategoryLabel
                                    }
                                    varSummary={varSummary}
                                    treatmentDate={detail.treatmentDate}
                                    incidentAt={detail.incidentAt}
                                    shortPath={ghprShortPath}
                                    sourceFacilityName={
                                        detail.sourceFacilityName ??
                                        detail.institutionName
                                    }
                                    puskesmasName={detail.assignedPuskesmasName}
                                    rabiesCenterName={detail.rabiesCenterName}
                                    puskesmasOfficers={puskesmasOfficers}
                                    targets={notifyTargets}
                                    matrixSummary={ghprMatrixSummary}
                                    gatewayEnabled={waGateway.enabled}
                                />
                            )}
                        <GhprCrudToolbar
                            reportId={detail.id}
                            reportNumber={detail.reportNumber}
                            canManage={canEditOrDelete}
                            isDraft={detail.status === 'DRAFT'}
                        />
                    </div>
                </div>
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
                                Data belum dikirim ke Puskesmas wilayah, Rabies
                                Center, maupun Dinas Kesehatan. Klik{' '}
                                <strong>Ubah Data</strong> untuk melengkapi atau{' '}
                                <strong>Kirim Laporan</strong> untuk meneruskan
                                kasus beserta notifikasi WhatsApp otomatis.
                            </p>
                        </div>
                    </div>
                )}

                <GhprDetailClient
                    detail={detail}
                    actorName={actorName}
                    actorInstitutionId={actor.institutionId}
                    actorInstitutionName={actorInstitutionName}
                    puskesmasOptions={puskesmasOptions}
                    kelurahanOptions={kelurahanOptions}
                    rabiesCenters={rabiesCenters}
                    varStockSources={varStockSources}
                    waRows={waRows}
                    gatewayEnabled={waGateway.enabled}
                    canAcceptOrReject={canAcceptOrReject}
                    canRecordDose={canRecordDose}
                    canReferRabiesCenter={canReferRabiesCenter}
                    canManageObservation={canManageObservation}
                    canViewAnimalMonitoring={canViewAnimalMonitoring}
                    canUploadAttachments={canUpdateGhpr && !isDkpppMode}
                    isDkpppMode={isDkpppMode}
                    canVerify={canVerifyGhpr}
                />
            </PageContent>
        </PageBody>
    );
}
