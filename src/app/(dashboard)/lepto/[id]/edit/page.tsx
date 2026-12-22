import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import { canEditOrDeleteLeptoReport } from '@/lib/domain/lepto-labels';
import {
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { LeptoForm, type LeptoFormInitial } from '../../baru/lepto-form';

export const instant = false;

/** Date column → `<input type="date">` value (WIB calendar day). */
function dateInput(value: Date | null | undefined): string {
    if (!value) return '';
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(value);
}

export default async function LeptoEditPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('LEPTO');
    if (!actorHasPermission(actor, 'lepto:update')) {
        redirect('/lepto?error=unauthorized');
    }
    const { id } = await params;
    const detail = await getLeptoReportDetail(actor, id);
    if (!detail) notFound();

    if (
        !canEditOrDeleteLeptoReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            reportSourceInstitutionId: detail.sourceInstitutionId,
            status: detail.status,
        })
    ) {
        // The detail page renders a banner for this code, so a blocked edit
        // explains itself instead of silently bouncing back.
        redirect(`/lepto/${id}?error=locked`);
    }

    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const [kelurahanOptions, hospitalOptions, puskesmasOptions, instRows] =
        await Promise.all([
            listKelurahanOptions(),
            isCity || actor.role === 'PUSKESMAS'
                ? listHospitalOptions()
                : Promise.resolve([]),
            getDb()
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    city: institutions.city,
                    kelurahanList: institutions.kelurahanList,
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                )
                .orderBy(asc(institutions.name)),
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
                : Promise.resolve([]),
        ]);
    const actorInst = instRows[0] ?? null;

    const symptoms: Record<string, boolean> = {
        symFever: detail.symFever,
        symHeadache: detail.symHeadache,
        symMyalgia: detail.symMyalgia,
        symMalaise: detail.symMalaise,
        symConjunctivalSuffusion: detail.symConjunctivalSuffusion,
        symCalfPain: detail.symCalfPain,
        symJaundice: detail.symJaundice,
        symCoughBlood: detail.symCoughBlood,
        symHemorrhage: detail.symHemorrhage,
        symAnuriaAlogoria: detail.symAnuriaAlogoria,
        symArrhythmia: detail.symArrhythmia,
        symRenalFailure: detail.symRenalFailure,
    };

    const initial: LeptoFormInitial = {
        sourceType:
            detail.sourceType === 'RS' || detail.sourceType === 'PUSKESMAS'
                ? detail.sourceType
                : 'MANUAL',
        sourceInstitutionId: detail.sourceInstitutionId ?? '',
        sourceFacilityName: detail.sourceFacilityName ?? '',
        medicalRecordNumber: detail.medicalRecordNumber ?? '',
        patientName: detail.patientName,
        patientNik: detail.patientNik ?? '',
        patientBirthDate: dateInput(detail.patientBirthDate),
        patientAge: String(detail.patientAge),
        patientAgeMonths:
            detail.patientAgeMonths === null
                ? ''
                : String(detail.patientAgeMonths),
        patientGender: detail.patientGender,
        parentOrKKName: detail.parentOrKKName ?? '',
        phone: detail.phone ?? '',
        patientAddress: detail.patientAddress,
        rt: detail.rt ?? '',
        rw: detail.rw ?? '',
        occupation: detail.occupation ?? 'PETANI',
        occupationOther: detail.occupationOther ?? '',
        workAddress: detail.workAddress ?? '',
        relativeName: detail.relativeName ?? '',
        relativeAddress: detail.relativeAddress ?? '',
        relativePhone: detail.relativePhone ?? '',
        provinsi: detail.provinsi ?? undefined,
        kota: detail.kota ?? undefined,
        kecamatan: detail.kecamatan ?? undefined,
        kelurahan: detail.kelurahan ?? undefined,
        latitude: detail.latitude != null ? String(detail.latitude) : '',
        longitude: detail.longitude != null ? String(detail.longitude) : '',
        onsetDate: dateInput(detail.onsetDate),
        admissionDate: dateInput(detail.admissionDate),
        wardName: detail.wardName ?? '',
        hospitalHistory: (detail.hospitalHistory ?? []).map((h) => ({
            name: h.name ?? '',
            address: h.address ?? '',
            admissionDate: h.admissionDate ?? '',
        })),
        outcome: detail.outcome,
        outcomeDate: dateInput(detail.outcomeDate),
        medicationDate: dateInput(detail.medicationDate),
        symptoms,
        labLeukocyte: detail.labLeukocyte ?? '',
        labPlateletMin: detail.labPlateletMin ?? '',
        labBilirubin: detail.labBilirubin ?? '',
        labSgotSgptMax: detail.labSgotSgptMax ?? '',
        labChestXray: detail.labChestXray ?? '',
        labCreatinine: detail.labCreatinine ?? '',
        caseClass: detail.caseClass,
        isKlbAlert: detail.isKlbAlert,
        clinicalNotes: detail.clinicalNotes ?? '',
    };

    return (
        <PageBody>
            <PageHeader
                title={`Ubah Kasus ${detail.reportNumber}`}
                context="Perbarui data kasus Leptospirosis."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/lepto/${id}`}>
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Detail
                        </Link>
                    </Button>
                }
            />
            <PageContent>
                <LeptoForm
                    kelurahanOptions={kelurahanOptions}
                    hospitalOptions={hospitalOptions}
                    puskesmasOptions={puskesmasOptions}
                    actorRole={actor.role}
                    actorInstitutionId={actor.institutionId ?? null}
                    actorInstitutionName={actorInst?.name ?? null}
                    actorInstitutionCity={actorInst?.city ?? null}
                    reportId={detail.id}
                    initial={initial}
                />
            </PageContent>
        </PageBody>
    );
}
