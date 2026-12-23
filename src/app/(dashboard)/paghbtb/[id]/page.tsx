import { AlertCircle, ArrowLeft, FileDown } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PaghbtbCrudToolbar } from '@/components/paghbtb/paghbtb-crud-toolbar';
import { PaghbtbManualNotifyButton } from '@/components/paghbtb/paghbtb-manual-notify-button';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    listActivePuskesmasWithCoverageOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { getPaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    buildPaghbtbManualNotifyTargets,
    getPaghbtbAgentLabel,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
} from '@/lib/domain/paghbtb-labels';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { formatDate } from '@/lib/format';
import { getModuleMatrixTargets } from '@/lib/permissions';
import {
    actorHasPermission,
    canSendManualWa,
    requireProgram,
} from '@/lib/session';
import { getOrCreateShortPath } from '@/lib/short-links';
import {
    getWhatsAppGatewaySummary,
    normalizeIndonesianPhone,
} from '@/lib/whatsapp';
import { PaghbtbDetailClient } from './paghbtb-detail-client';

export const instant = false;

export default async function PaghbtbDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('PAGHBTB');
    const { id } = await params;

    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const [detail, gwSummary, rolePermissionsMap] = await Promise.all([
        getPaghbtbReportDetail(actor, id),
        getWhatsAppGatewaySummary(),
        getRolePermissionsMap(),
    ]);
    const paghbtbMatrix = getModuleMatrixTargets('PAGHBTB', rolePermissionsMap);
    const paghbtbMatrixSummary = paghbtbMatrix.summaryText;

    if (!detail) {
        notFound();
    }

    const [puskesmasOptions, kelurahanOptions] =
        isCity || detail.permissions.canReject
            ? await Promise.all([
                  listActivePuskesmasWithCoverageOptions(),
                  listKelurahanOptions(),
              ])
            : [[], []];

    const hasPatientPhone = Boolean(
        normalizeIndonesianPhone(detail.phonePrimary ?? '') ||
        normalizeIndonesianPhone(detail.phoneSecondary ?? ''),
    );

    const manualTargets = buildPaghbtbManualNotifyTargets({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: detail.institutionId,
        sourceFacilityName: detail.sourceFacilityName,
        puskesmasId: detail.assignedPuskesmasId,
        puskesmasName: detail.assignedPuskesmasName,
        hasPatientPhone,
        matrixActiveRoles: paghbtbMatrix.activeRoles,
    });

    const agentInfo = detail.agentDetail
        ? `${getPaghbtbAgentLabel(detail.agentType)} (${detail.agentDetail})`
        : getPaghbtbAgentLabel(detail.agentType);
    const antivenomSummary = detail.antivenomGiven
        ? `Ya (${detail.antivenomType ? (PAGHBTB_ANTIVENOM_LABEL[detail.antivenomType] ?? detail.antivenomType) : 'SABU'} · ${detail.antivenomTotalVials ?? detail.antivenomVialCount ?? '?'} vial)`
        : 'Tidak diberikan';
    const paghbtbShortPath = await getOrCreateShortPath(
        `/paghbtb/${detail.id}`,
    );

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
                        <StatusText
                            tone={
                                PAGHBTB_STATUS_TONE[detail.status] ?? 'neutral'
                            }
                        >
                            {PAGHBTB_STATUS_LABEL[detail.status] ??
                                detail.status}
                        </StatusText>
                        {detail.isSevereAlert && (
                            <Badge
                                variant="outline"
                                className="border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[11px] font-semibold text-[var(--pill-negative-ink)]"
                            >
                                BERAT
                            </Badge>
                        )}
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
                    <Button asChild variant="ghost" size="sm">
                        <Link href="/paghbtb">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Daftar
                        </Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <a
                                href={`/api/pdf/paghbtb/${detail.id}`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                <FileDown className="size-3.5" aria-hidden />
                                Cetak PDF Kemenkes
                            </a>
                        </Button>
                        {canSendManualWa(actor, 'paghbtb:update') && (
                            <PaghbtbManualNotifyButton
                                reportId={detail.id}
                                reportNumber={detail.reportNumber}
                                patientName={detail.patientName}
                                patientPhonePrimary={detail.phonePrimary}
                                patientPhoneSecondary={detail.phoneSecondary}
                                kelurahan={detail.kelurahan}
                                kecamatan={detail.kecamatan}
                                kota={detail.kota}
                                agentInfo={agentInfo}
                                envenomationLabel={
                                    PAGHBTB_ENVENOMATION_LABEL[
                                        detail.envenomationGrade
                                    ] ?? detail.envenomationGrade
                                }
                                antivenomSummary={antivenomSummary}
                                treatmentDate={detail.treatmentDate}
                                incidentAt={detail.incidentAt}
                                shortPath={paghbtbShortPath}
                                sourceFacilityName={detail.sourceFacilityName}
                                puskesmasName={detail.assignedPuskesmasName}
                                puskesmasOfficers={detail.puskesmasOfficers}
                                targets={manualTargets}
                                matrixSummary={paghbtbMatrixSummary}
                                gatewayEnabled={gwSummary.enabled}
                            />
                        )}
                        <PaghbtbCrudToolbar
                            reportId={detail.id}
                            reportNumber={detail.reportNumber}
                            canManage={detail.permissions.canEditOrDelete}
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
                                Data belum dikirim ke Puskesmas wilayah maupun
                                Dinas Kesehatan. Klik{' '}
                                <strong>Lanjutkan Draf / Ubah</strong> untuk
                                melengkapi atau <strong>Kirim Laporan</strong>{' '}
                                untuk meneruskan kasus beserta notifikasi
                                WhatsApp otomatis.
                            </p>
                        </div>
                    </div>
                )}

                <PaghbtbDetailClient
                    detail={detail}
                    puskesmasOptions={puskesmasOptions}
                    kelurahanOptions={kelurahanOptions}
                    gatewayEnabled={gwSummary.enabled}
                    canUploadAttachments={actorHasPermission(
                        actor,
                        'paghbtb:update',
                    )}
                />
            </PageContent>
        </PageBody>
    );
}
