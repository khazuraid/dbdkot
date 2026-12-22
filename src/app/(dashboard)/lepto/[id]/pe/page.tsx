import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import { canManageLeptoPe } from '@/lib/domain/lepto-labels';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { LeptoPeForm, type LeptoPeInitial } from './lepto-pe-form';

export const instant = false;

function dateInput(value: Date | null | undefined): string | null {
    if (!value) return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(value);
}

export default async function LeptoPePage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('LEPTO');
    const { id } = await params;
    const detail = await getLeptoReportDetail(actor, id);
    if (!detail) notFound();

    const canPe =
        actorHasPermission(actor, 'lepto:update') &&
        canManageLeptoPe({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
            reportInstitutionId: detail.institutionId,
        });
    if (!canPe) {
        redirect(`/lepto/${id}?error=pe-locked`);
    }

    const pe = detail.pe;
    const initialPe: LeptoPeInitial | null = pe
        ? {
              peDate: dateInput(pe.peDate) ?? '',
              investigationDate: dateInput(pe.investigationDate) ?? '',
              investigatorName: pe.investigatorName ?? '',
              officerName: pe.officerName,
              officerNip: pe.officerNip ?? '',
              repName: pe.repName ?? '',
              repOfficeJabatan: pe.repOfficeJabatan ?? '',
              repKabKota: pe.repKabKota ?? '',
              repProvinsi: pe.repProvinsi ?? '',
              noEpid: pe.noEpid ?? '',
              peKelurahan: pe.peKelurahan ?? '',
              peKecamatan: pe.peKecamatan ?? '',
              peKabKota: pe.peKabKota ?? '',
              peProvinsi: pe.peProvinsi ?? '',
              pePhone: pe.pePhone ?? '',
              symptomValues: pe.symptomValues,
              diseaseTimeline: pe.diseaseTimeline ?? '',
              peOutcome: pe.peOutcome ?? '',
              peOutcomeDate: dateInput(pe.peOutcomeDate) ?? '',
              peMedicationDate: dateInput(pe.peMedicationDate) ?? '',
              treatedAt: pe.treatedAt.map((t) => ({
                  name: t.name ?? '',
                  address: t.address ?? '',
                  admissionDate: t.admissionDate ?? '',
              })),
              neighborsSimilarIllness: pe.neighborsSimilarIllness ?? '',
              neighborsIllnessWhen: pe.neighborsIllnessWhen ?? '',
              floodTwoWeeks: pe.floodTwoWeeks ?? '',
              floodDurationText: pe.floodDurationText ?? '',
              drainCondition: pe.drainCondition ?? '',
              ratsAtHome: pe.ratsAtHome ?? '',
              livestockAtHome: pe.livestockAtHome ?? '',
              visitedForestField: pe.visitedForestField ?? '',
              floodContactCommute: pe.floodContactCommute ?? '',
              ratsAtWork: pe.ratsAtWork ?? '',
              animalsAtWork: pe.animalsAtWork ?? '',
              actCleanDrainApd: pe.actCleanDrainApd ?? '',
              actIrrigationApd: pe.actIrrigationApd ?? '',
              actFloodContactApd: pe.actFloodContactApd ?? '',
              actWashRiver: pe.actWashRiver ?? '',
              actBatheRiver: pe.actBatheRiver ?? '',
              actMineFishRiver: pe.actMineFishRiver ?? '',
              contactRatApd: pe.contactRatApd ?? '',
              contactLivestockApd: pe.contactLivestockApd ?? '',
              hygieneWashFrequency: pe.hygieneWashFrequency ?? '',
              hygieneSoapDisinfectant: pe.hygieneSoapDisinfectant ?? '',
              hasSkinWound: pe.hasSkinWound ?? '',
              woundCare: pe.woundCare ?? '',
              rawFoodStock: pe.rawFoodStock ?? '',
              rawFoodStorage: pe.rawFoodStorage ?? '',
              readyFoodStorage: pe.readyFoodStorage ?? '',
              ratControlDone: pe.ratControlDone ?? '',
              ratControlAction: pe.ratControlAction ?? '',
              similarCases: pe.similarCases.map((row) => ({
                  nameKK: String(row.nameKK ?? ''),
                  ageL: row.ageL != null ? String(row.ageL) : '',
                  ageP: row.ageP != null ? String(row.ageP) : '',
                  occupation: String(row.occupation ?? ''),
                  address: String(row.address ?? ''),
                  specimenDate: String(row.specimenDate ?? ''),
                  note: String(row.note ?? ''),
              })),
              specimens: pe.specimens.map((row) => ({
                  type: String(row.type ?? ''),
                  number: String(row.number ?? ''),
                  collectLab: String(row.collectLab ?? ''),
                  collectDate: String(row.collectDate ?? ''),
                  testLab: String(row.testLab ?? ''),
                  testDate: String(row.testDate ?? ''),
                  result: String(row.result ?? ''),
              })),
              contactOfficers: pe.contactOfficers.map((row) => ({
                  name: String(row.name ?? ''),
                  position: String(row.position ?? ''),
                  phone: String(row.phone ?? ''),
              })),
              investigationTeam: pe.investigationTeam.map((row) => ({
                  name: String(row.name ?? ''),
                  office: String(row.office ?? ''),
                  phone: String(row.phone ?? ''),
              })),
              klbPopulationAtRisk:
                  pe.klbPopulationAtRisk != null
                      ? String(pe.klbPopulationAtRisk)
                      : '',
              klbRodentContacts:
                  pe.klbRodentContacts != null
                      ? String(pe.klbRodentContacts)
                      : '',
              klbFloodMonitored:
                  pe.klbFloodMonitored != null
                      ? String(pe.klbFloodMonitored)
                      : '',
              klbFloodFever:
                  pe.klbFloodFever != null ? String(pe.klbFloodFever) : '',
              klbFloodBloodRoutine:
                  pe.klbFloodBloodRoutine != null
                      ? String(pe.klbFloodBloodRoutine)
                      : '',
              klbFloodLeukocytosis:
                  pe.klbFloodLeukocytosis != null
                      ? String(pe.klbFloodLeukocytosis)
                      : '',
              klbFloodSerumTaken:
                  pe.klbFloodSerumTaken != null
                      ? String(pe.klbFloodSerumTaken)
                      : '',
              klbFloodRdtPositive:
                  pe.klbFloodRdtPositive != null
                      ? String(pe.klbFloodRdtPositive)
                      : '',
              klbFloodRdtNegative:
                  pe.klbFloodRdtNegative != null
                      ? String(pe.klbFloodRdtNegative)
                      : '',
              conclusion: pe.conclusion ?? '',
              recommendation: pe.recommendation ?? '',
          }
        : null;

    return (
        <PageBody>
            <PageHeader
                sticky={false}
                title={`Form PE Leptospirosis — ${detail.patientName}`}
                context={`${detail.reportNumber} · Kel. ${detail.kelurahan ?? '—'} · Onset ${dateInput(detail.onsetDate) ?? '—'}`}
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
                <LeptoPeForm
                    reportId={detail.id}
                    report={{
                        reportNumber: detail.reportNumber,
                        patientName: detail.patientName,
                        patientNik: detail.patientNik,
                        patientAge: detail.patientAge,
                        patientAgeMonths: detail.patientAgeMonths,
                        patientGender: detail.patientGender,
                        isKlbAlert: detail.isKlbAlert,
                        parentOrKKName: detail.parentOrKKName,
                        phone: detail.phone,
                        patientAddress: detail.patientAddress,
                        kelurahan: detail.kelurahan,
                        kecamatan: detail.kecamatan,
                        kota: detail.kota,
                        provinsi: detail.provinsi,
                        rt: detail.rt,
                        rw: detail.rw,
                        onsetDate: dateInput(detail.onsetDate) ?? '',
                        admissionDate: dateInput(detail.admissionDate),
                        outcome: detail.outcome,
                        symFever: detail.symFever,
                        symHeadache: detail.symHeadache,
                        symMyalgia: detail.symMyalgia,
                        symMalaise: detail.symMalaise,
                        symConjunctivalSuffusion:
                            detail.symConjunctivalSuffusion,
                        symCalfPain: detail.symCalfPain,
                        symJaundice: detail.symJaundice,
                        symCoughBlood: detail.symCoughBlood,
                        symHemorrhage: detail.symHemorrhage,
                        symAnuriaAlogoria: detail.symAnuriaAlogoria,
                        symArrhythmia: detail.symArrhythmia,
                        symRenalFailure: detail.symRenalFailure,
                        labLeukocyte: detail.labLeukocyte,
                        labPlateletMin: detail.labPlateletMin,
                        labBilirubin: detail.labBilirubin,
                        labSgotSgptMax: detail.labSgotSgptMax,
                        labChestXray: detail.labChestXray,
                        labCreatinine: detail.labCreatinine,
                    }}
                    initialPe={initialPe}
                />
            </PageContent>
        </PageBody>
    );
}
