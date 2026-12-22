import { eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import { institutionChoices } from '@/lib/domain/master';
import { getPaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { canEditOrDeletePaghbtbReport } from '@/lib/domain/paghbtb-labels';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { PaghbtbForm } from '../../baru/paghbtb-form';

export const instant = false;

function toLocalDateTimeInput(d?: Date | null): string {
    if (!d) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default async function PaghbtbEditPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('PAGHBTB');
    const { id } = await params;

    if (!actorHasPermission(actor, 'paghbtb:update')) {
        redirect(`/paghbtb/${id}?error=unauthorized`);
    }

    const detail = await getPaghbtbReportDetail(actor, id);
    if (!detail) {
        notFound();
    }

    if (
        !canEditOrDeletePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            status: detail.status,
        })
    ) {
        redirect(`/paghbtb/${id}?error=locked`);
    }

    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const [facilityOptions, actorInst] = await Promise.all([
        isCity ? institutionChoices() : Promise.resolve([]),
        actor.institutionId
            ? getDb()
                  .select({
                      id: institutions.id,
                      name: institutions.name,
                      city: institutions.city,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, actor.institutionId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : Promise.resolve(null),
    ]);

    return (
        <PageBody>
            <PageHeader
                title={`Ubah Laporan PAGHBTB · ${detail.reportNumber}`}
                context={`Pasien: ${detail.patientName} · Status: ${detail.status}`}
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/paghbtb/${detail.id}`}>
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Detail
                        </Link>
                    </Button>
                }
            >
                <PaghbtbModuleNav
                    active="kasus"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>

            <PageContent>
                <PaghbtbForm
                    mode="edit"
                    actorRole={actor.role}
                    actorInstitutionName={actorInst?.name}
                    defaultCity={actorInst?.city ?? 'Kota Cirebon'}
                    facilityOptions={facilityOptions.map((f) => ({
                        id: f.id,
                        name: f.name,
                    }))}
                    initialData={{
                        id: detail.id,
                        medicalRecordNumber: detail.medicalRecordNumber,
                        patientName: detail.patientName,
                        patientNik: detail.patientNik,
                        patientBirthPlace: detail.patientBirthPlace,
                        patientBirthDate: detail.patientBirthDate
                            ? detail.patientBirthDate.toISOString().slice(0, 10)
                            : '',
                        patientAge: detail.patientAge,
                        patientGender: detail.patientGender,
                        phonePrimary: detail.phonePrimary,
                        phoneSecondary: detail.phoneSecondary,
                        patientAddress: detail.patientAddress,
                        patientOccupation: detail.patientOccupation,
                        provinsi: detail.provinsi,
                        kota: detail.kota,
                        kecamatan: detail.kecamatan,
                        kelurahan: detail.kelurahan,
                        rt: detail.rt,
                        rw: detail.rw,
                        treatmentDate: detail.treatmentDate
                            ? toDateIsoJakarta(detail.treatmentDate)
                            : '',
                        incidentAt: toLocalDateTimeInput(detail.incidentAt),
                        incidentSameAsDomicile: detail.incidentSameAsDomicile,
                        incidentAddress: detail.incidentAddress,
                        incidentKelurahan: detail.incidentKelurahan,
                        incidentKecamatan: detail.incidentKecamatan,
                        incidentKota: detail.incidentKota,
                        agentCategory: detail.agentCategory,
                        agentType: detail.agentType,
                        agentDetail: detail.agentDetail,
                        chronology: detail.chronology,
                        activityAtIncident: detail.activityAtIncident,
                        exposureMechanism: detail.exposureMechanism,
                        biteCount: detail.biteCount,
                        affectedBodyAreas: detail.affectedBodyAreas,
                        affectedBodyDetail: detail.affectedBodyDetail,
                        envenomationGrade: detail.envenomationGrade,
                        symptomTags: detail.symptomTags,
                        firstAidTags: detail.firstAidTags,
                        igdInitialTreatment: detail.igdInitialTreatment,
                        carePlan: detail.carePlan,
                        dpjpName: detail.dpjpName,
                        dpjpFollowUpTreatment: detail.dpjpFollowUpTreatment,
                        antivenomGiven: detail.antivenomGiven,
                        antivenomType: detail.antivenomType,
                        antivenomVialCount: detail.antivenomVialCount,
                        antivenomAdministeredAt: toLocalDateTimeInput(
                            detail.antivenomAdministeredAt,
                        ),
                        antivenomBrand: detail.antivenomBrand,
                        antivenomBatch: detail.antivenomBatch,
                        antivenomRoute: detail.antivenomRoute,
                        antivenomRepeatGiven: detail.antivenomRepeatGiven,
                        antivenomTotalVials: detail.antivenomTotalVials,
                        antivenomAdverseReaction:
                            detail.antivenomAdverseReaction,
                        antivenomAdverseNotes: detail.antivenomAdverseNotes,
                        patientOutcome: detail.patientOutcome,
                        dischargeDate: detail.dischargeDate
                            ? detail.dischargeDate.toISOString().slice(0, 10)
                            : '',
                        outcomeNotes: detail.outcomeNotes,
                        sourceType: detail.sourceType,
                        sourceInstitutionId: detail.institutionId,
                        sourceFacilityName: detail.sourceFacilityName,
                    }}
                />
            </PageContent>
        </PageBody>
    );
}
