import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertCircle, ArrowLeft, FileDown } from 'lucide-react';
import { and, asc, desc, eq } from 'drizzle-orm';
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
import { listActiveRabiesCenters } from '@/lib/domain/master';
import { listPuskesmasWaOfficers } from '@/lib/domain/notify';
import { maskPhone } from '@/lib/security';
import { getOrCreateShortPath } from '@/lib/short-links';
import { actorHasPermission, requireProgram } from '@/lib/session';
import {
    extractWaErrorSummary,
    getWhatsAppGatewaySummary,
} from '@/lib/whatsapp';
import { GhprAnimalMonitoringDialog } from '@/components/ghpr/ghpr-animal-monitoring-dialog';
import { GhprCrudToolbar } from '@/components/ghpr/ghpr-crud-toolbar';
import { GhprManualNotifyButton } from '@/components/ghpr/ghpr-manual-notify-button';
import { isDkpppOnlyActor } from '@/lib/permissions';
import { WaDispatchLog } from '@/components/reports/wa-dispatch-log';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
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
    const canUpdateGhpr = actorHasPermission(actor, 'ghpr:update');
    const canDeleteGhpr = actorHasPermission(actor, 'ghpr:delete');
    const canVerifyGhpr =
        canUpdateGhpr && canVerifyGhprReport(actor.role);

    const [
        detail,
        actorRows,
        actorInstRows,
        puskesmasOptions,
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
        canVerifyGhpr
            ? getDb()
                  .select({ id: institutions.id, name: institutions.name })
                  .from(institutions)
                  .where(
                      and(
                          eq(institutions.type, 'PUSKESMAS'),
                          eq(institutions.isActive, true),
                      ),
                  )
                  .orderBy(asc(institutions.name))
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
        ((actor.role === 'PUSKESMAS' &&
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

    const canManageAnimalMonitoring =
        detail.status !== 'DRAFT' &&
        (canManageObservation ||
            (actorHasPermission(actor, 'ghpr_hewan:update') &&
                (actor.role === 'ADMIN' ||
                    actor.role === 'DINKES' ||
                    (actor.role === 'PUSKESMAS' &&
                        (actor.institutionId === detail.assignedPuskesmasId ||
                            actor.institutionId ===
                                detail.rabiesCenterInstitutionId)))));

    const [waGateway, puskesmasOfficersMap, rawWaRows] = await Promise.all([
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
    ]);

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
    });

    const animalInfo = `${GHPR_ANIMAL_LABEL[detail.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[detail.animalOwnership]})`;
    const exposureCategoryLabel = GHPR_EXPOSURE_LABEL[detail.exposureCategory];
    const varSummary = detail.varGiven
        ? `Ya (${detail.varActionType ?? 'VAR'} · ${detail.varRegimen})`
        : 'Tidak / Ditunda';
    const ghprShortPath = await getOrCreateShortPath(`/ghpr/${detail.id}`);
    const locationLabel = [
        detail.incidentKelurahan ?? detail.kelurahan
            ? `Kel. ${detail.incidentKelurahan ?? detail.kelurahan}`
            : null,
        detail.incidentKecamatan ?? detail.kecamatan
            ? `Kec. ${detail.incidentKecamatan ?? detail.kecamatan}`
            : null,
        detail.crossBorderTargetCity ?? detail.incidentKota ?? detail.kota,
    ]
        .filter(Boolean)
        .join(', ') || '-';

    return (
        <PageBody>
            <PageHeader
                title={`${detail.patientName} · ${detail.reportNumber}`}
                context={`No. ${detail.reportNumber} · Pelapor: ${detail.sourceFacilityName ?? detail.institutionName ?? '-'} · Puskesmas: ${detail.assignedPuskesmasName ?? 'Belum dipetakan'} · Kejadian: ${formatDate(detail.incidentAt)}`}
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <StatusText tone={GHPR_STATUS_TONE[detail.status]}>
                            {GHPR_STATUS_LABEL[detail.status]}
                        </StatusText>
                        {canManageAnimalMonitoring && (
                            <GhprAnimalMonitoringDialog
                                reportId={detail.id}
                                reportNumber={detail.reportNumber}
                                incidentAt={detail.incidentAt}
                                locationLabel={locationLabel}
                                animalSummary={animalInfo}
                                observationTargetEndDate={
                                    detail.observationTargetEndDate
                                }
                                currentResult={detail.observationResult}
                                currentNotes={detail.observationNotes}
                                currentOfficerName={detail.disnakOfficerName}
                                currentLabTested={detail.labSpecimenTested}
                                currentLabResult={detail.labSpecimenResult}
                                defaultOfficerName={actorName}
                                triggerVariant="header"
                            />
                        )}
                        {canUpdateGhpr &&
                            detail.status !== 'DRAFT' &&
                            notifyTargets.length > 0 && (
                                <GhprManualNotifyButton
                                    reportId={detail.id}
                                    reportNumber={detail.reportNumber}
                                    patientName={detail.patientName}
                                    patientPhonePrimary={detail.phonePrimary}
                                    patientPhoneSecondary={detail.phoneSecondary}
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
                                    puskesmasOfficers={puskesmasOfficers}
                                    targets={notifyTargets}
                                    gatewayEnabled={waGateway.enabled}
                                />
                            )}
                        <GhprCrudToolbar
                            reportId={detail.id}
                            reportNumber={detail.reportNumber}
                            canManage={canEditOrDelete}
                            isDraft={detail.status === 'DRAFT'}
                        />
                        <Button asChild variant="outline" size="sm">
                            <a
                                href={`/api/pdf/ghpr/${detail.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <FileDown className="size-3.5" aria-hidden />
                                Cetak PDF
                            </a>
                        </Button>
                        <Button asChild variant="ghost" size="sm">
                            <Link href={isDkpppMode ? '/ghpr/pemantauan' : '/ghpr'}>
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Kembali
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent className="space-y-5">
                {detail.status === 'DRAFT' && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-900 dark:text-amber-200"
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
                    rabiesCenters={rabiesCenters}
                    varStockSources={varStockSources}
                    canAcceptOrReject={canAcceptOrReject}
                    canRecordDose={canRecordDose}
                    canReferRabiesCenter={canReferRabiesCenter}
                    canManageObservation={canManageObservation}
                    canManageAnimalMonitoring={canManageAnimalMonitoring}
                    isDkpppMode={isDkpppMode}
                    canVerify={canVerifyGhpr}
                />

                <Panel
                    title="Riwayat Pengiriman WhatsApp"
                    subtitle="Log notifikasi otomatis dan push manual ke petugas, pasien, atau nomor WA tujuan."
                    padded
                >
                    <WaDispatchLog
                        reportId={detail.id}
                        entries={waRows}
                        gatewayEnabled={waGateway.enabled}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
