import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft, FileDown } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PaghbtbCrudToolbar } from '@/components/paghbtb/paghbtb-crud-toolbar';
import { PaghbtbManualNotifyButton } from '@/components/paghbtb/paghbtb-manual-notify-button';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    buildPaghbtbManualNotifyTargets,
    getPaghbtbAgentLabel,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
} from '@/lib/domain/paghbtb-labels';
import { actorHasPermission, requireProgram } from '@/lib/session';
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
    const [detail, gwSummary, puskesmasOptions] = await Promise.all([
        getPaghbtbReportDetail(actor, id),
        getWhatsAppGatewaySummary(),
        isCity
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
    ]);

    if (!detail) {
        notFound();
    }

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
    });

    const agentInfo = detail.agentDetail
        ? `${getPaghbtbAgentLabel(detail.agentType)} (${detail.agentDetail})`
        : getPaghbtbAgentLabel(detail.agentType);
    const antivenomSummary = detail.antivenomGiven
        ? `Ya (${detail.antivenomType ? PAGHBTB_ANTIVENOM_LABEL[detail.antivenomType] : 'SABU'} · ${detail.antivenomTotalVials ?? detail.antivenomVialCount ?? '?'} vial)`
        : 'Tidak diberikan';
    const paghbtbShortPath = await getOrCreateShortPath(
        `/paghbtb/${detail.id}`,
    );

    return (
        <PageBody>
            <PageHeader
                title={`Detail PAGHBTB · ${detail.reportNumber}`}
                context={
                    <span className="inline-flex flex-wrap items-center gap-2">
                        <StatusText tone={PAGHBTB_STATUS_TONE[detail.status]}>
                            {PAGHBTB_STATUS_LABEL[detail.status]}
                        </StatusText>
                        <span>
                            Pasien: {detail.patientName} · {agentInfo}
                        </span>
                    </span>
                }
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href="/paghbtb">
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Daftar
                            </Link>
                        </Button>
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
                        {actorHasPermission(actor, 'wa:view') && (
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
                                    ]
                                }
                                antivenomSummary={antivenomSummary}
                                treatmentDate={detail.treatmentDate}
                                incidentAt={detail.incidentAt}
                                shortPath={paghbtbShortPath}
                                sourceFacilityName={detail.sourceFacilityName}
                                puskesmasName={detail.assignedPuskesmasName}
                                puskesmasOfficers={detail.puskesmasOfficers}
                                targets={manualTargets}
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
                }
            >
                <PaghbtbModuleNav
                    active="kasus"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>

            <PageContent>
                <PaghbtbDetailClient
                    detail={detail}
                    puskesmasOptions={puskesmasOptions}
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
