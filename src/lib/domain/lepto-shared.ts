import { eq, type SQL, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { leptoPeInvestigations, leptospirosisReports } from '@/db/schema';
import { decryptPii } from '@/lib/crypto';
import type { Role } from '@/lib/roles';
import { type Actor, scopeToInstitution } from '@/lib/session';
import type { CaseHandlingHistoryItem } from './case-history';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_OUTCOME_LABEL,
    type LeptoCaseClass,
    type LeptoOutcome,
    type LeptoReportStatus,
} from './lepto-labels';
import { enqueueWaSafe, insertNotifications } from './notify';
import { resolveNewCaseWaTargets } from './wa-routing';
import { buildWaLeptoMessage } from './wa-templates';

export function decryptOrDash(value: string | null | undefined): string {
    if (!value) return '';
    try {
        return decryptPii(value) || '';
    } catch {
        return '';
    }
}

export function leptoTenantScopeSql(actor: Actor): SQL | null {
    const institutionId = scopeToInstitution(actor);
    if (!institutionId) return null;
    return sql`(${leptospirosisReports.institutionId} = ${institutionId}
        or ${leptospirosisReports.assignedPuskesmasId} = ${institutionId}
        or (${leptospirosisReports.sourceInstitutionId} = ${institutionId} and ${leptospirosisReports.status} <> 'DRAFT'))`;
}

/**
 * postgres.js surfaces SQLSTATE 23505 either directly or on `cause`.
 *
 * `report_number` is UNIQUE while the value comes from `max(report_number) + 1`,
 * so two facilities submitting inside the same millisecond compute the same
 * candidate and the loser must retry instead of returning an opaque 500.
 */
export function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const err = error as { code?: unknown; cause?: { code?: unknown } };
    return err.code === '23505' || err.cause?.code === '23505';
}

export async function loadLeptoRow(reportId: string) {
    const [row] = await getDb()
        .select()
        .from(leptospirosisReports)
        .where(eq(leptospirosisReports.id, reportId))
        .limit(1);
    return row ?? null;
}

export function leptoWaIdentity(row: {
    id: string;
    reportNumber: string;
    patientNameEncrypted: string;
    patientNikEncrypted: string | null;
    patientAddressEncrypted: string;
    phoneEncrypted: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    rt: string | null;
    rw: string | null;
    onsetDate: Date;
    caseClass: LeptoCaseClass;
    outcome: LeptoOutcome;
    isKlbAlert: boolean;
    sourceFacilityName: string | null;
}) {
    return {
        leptoReportId: row.id,
        reportNumber: row.reportNumber,
        patientNik: decryptOrDash(row.patientNikEncrypted) || null,
        patientName: decryptOrDash(row.patientNameEncrypted) || null,
        patientAddress: decryptOrDash(row.patientAddressEncrypted) || null,
        patientPhone: decryptOrDash(row.phoneEncrypted) || null,
        kelurahan: row.kelurahan,
        kecamatan: row.kecamatan,
        kota: row.kota,
        rt: row.rt,
        rw: row.rw,
        onsetDate: row.onsetDate,
        caseClassLabel: LEPTO_CASE_CLASS_LABEL[row.caseClass],
        outcomeLabel: LEPTO_OUTCOME_LABEL[row.outcome],
        isKlbAlert: row.isKlbAlert,
        sourceFacilityName: row.sourceFacilityName,
    };
}

export async function dispatchLeptoSubmissionSideEffects(params: {
    reportId: string;
    reportNumber: string;
    reporterRole: Role;
    status: LeptoReportStatus;
    assignedPuskesmasId: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    patientName: string;
    patientNik: string | null;
    patientAddress: string;
    patientPhone: string | null;
    onsetDate: Date;
    caseClass: LeptoCaseClass;
    outcome: LeptoOutcome;
    isKlbAlert: boolean;
    sourceFacilityName: string | null;
}): Promise<void> {
    const waIdentity = {
        leptoReportId: params.reportId,
        reportNumber: params.reportNumber,
        patientNik: params.patientNik,
        patientName: params.patientName,
        patientAddress: params.patientAddress,
        patientPhone: params.patientPhone,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        kota: params.kota,
        onsetDate: params.onsetDate,
        caseClassLabel: LEPTO_CASE_CLASS_LABEL[params.caseClass],
        outcomeLabel: LEPTO_OUTCOME_LABEL[params.outcome],
        isKlbAlert: params.isKlbAlert,
        sourceFacilityName: params.sourceFacilityName,
    };

    const isCrossBorder = params.status === 'CROSS_BORDER_PENDING';
    const waTargets = resolveNewCaseWaTargets(params.reporterRole, {
        hasAssignedPuskesmas: Boolean(params.assignedPuskesmasId),
        isCrossBorder,
    });

    if (isCrossBorder) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'LEPTO' },
            {
                title: 'Kasus Leptospirosis Luar Wilayah',
                message: `Laporan ${params.reportNumber} berdomisili luar wilayah (${params.kota ?? '-'}) menunggu disposisi.`,
                type: 'LEPTO_CROSS_BORDER',
                entityType: 'LEPTO_REPORT',
                entityId: params.reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            leptoReportId: params.reportId,
            eventKind: 'LEPTO_CROSS_BORDER',
            message: buildWaLeptoMessage({
                eventKind: 'LEPTO_CROSS_BORDER',
                ...waIdentity,
            }),
        });
        return;
    }

    if (params.assignedPuskesmasId) {
        if (params.reporterRole !== 'PUSKESMAS') {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: params.assignedPuskesmasId,
                    program: 'LEPTO',
                },
                {
                    title: 'Kasus Leptospirosis Baru Ditugaskan',
                    message: `Laporan ${params.reportNumber} (Kel. ${params.kelurahan ?? '-'}) menunggu penerimaan & PE Puskesmas.`,
                    type: 'LEPTO_ASSIGNMENT',
                    entityType: 'LEPTO_REPORT',
                    entityId: params.reportId,
                },
            );
        }
        if (waTargets.notifyPuskesmasWa) {
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: params.assignedPuskesmasId,
                leptoReportId: params.reportId,
                eventKind: 'LEPTO_ASSIGNMENT',
                message: buildWaLeptoMessage({
                    eventKind: 'LEPTO_ASSIGNMENT',
                    ...waIdentity,
                }),
            });
        }
    }

    const notifyDinkes =
        waTargets.notifyDinkesWa ||
        params.reporterRole === 'PUSKESMAS' ||
        !params.assignedPuskesmasId;
    if (notifyDinkes) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'LEPTO' },
            {
                title: 'Laporan Kasus Leptospirosis Baru',
                message: `Laporan ${params.reportNumber} dari ${params.sourceFacilityName ?? 'Faskes'} (Kel. ${params.kelurahan ?? '-'}).`,
                type: 'LEPTO_NEW_REPORT',
                entityType: 'LEPTO_REPORT',
                entityId: params.reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            leptoReportId: params.reportId,
            eventKind: 'LEPTO_NEW_REPORT',
            message: buildWaLeptoMessage({
                eventKind: 'LEPTO_NEW_REPORT',
                ...waIdentity,
                includeReplyInstructions: false,
                statusOrSla: params.assignedPuskesmasId
                    ? `Ditugaskan ke Puskesmas wilayah (${params.kelurahan ?? '-'}) — menunggu PE`
                    : 'Belum terpetakan ke Puskesmas — perlu disposisi manual Dinkes',
                pathOverride: params.assignedPuskesmasId ? null : '/lepto',
            }),
        });
    }

    if (params.isKlbAlert) {
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            leptoReportId: params.reportId,
            eventKind: 'LEPTO_KLB_ALERT',
            bypassCooldown: true,
            message: buildWaLeptoMessage({
                eventKind: 'LEPTO_KLB_ALERT',
                ...waIdentity,
                includeReplyInstructions: false,
                statusOrSla:
                    'ALERT KLB 24 JAM — kasus Leptospirosis ditandai KLB/Bencana',
            }),
        });
    }
}

export type LeptoMutationResult =
    | {
          ok: true;
          id: string;
          reportNumber: string;
          crossBorderReferral?: {
              referralId: string;
              targetCity?: string;
              waStatus: string;
              matchedContacts: number;
              sentCount: number;
              pdfSentCount: number;
              publicUrl: string;
              pin: string;
              expiresAt: Date;
          } | null;
      }
    | { ok: false; error: string };

export type LeptoListRow = {
    id: string;
    reportNumber: string;
    patientName: string;
    patientAge: number;
    patientAgeMonths: number | null;
    patientGender: 'L' | 'P';
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    onsetDate: Date;
    admissionDate: Date | null;
    caseClass: LeptoCaseClass;
    outcome: LeptoOutcome;
    isKlbAlert: boolean;
    status: LeptoReportStatus;
    sourceType: string;
    sourceFacilityName: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    institutionId: string;
    institutionName: string | null;
    crossBorderTargetCity: string | null;
    createdAt: Date;
    hasPe: boolean;
};

export type LeptoListFilters = {
    page?: number;
    perPage?: number;
    tab?: string;
    status?: string;
    search?: string;
    caseClass?: string;
    isKlb?: string;
    excludeDrafts?: boolean;
};

export type LeptoPeRecord = {
    id: string;
    reportId: string;
    peDate: Date;
    investigationDate: Date | null;
    investigatorName: string | null;
    officerName: string;
    officerNip: string | null;
    repName: string | null;
    repOfficeJabatan: string | null;
    repKabKota: string | null;
    repProvinsi: string | null;
    noEpid: string | null;
    peKelurahan: string | null;
    peKecamatan: string | null;
    peKabKota: string | null;
    peProvinsi: string | null;
    pePhone: string | null;
    symptomValues: Array<{ key: string; label: string; value?: string }>;
    diseaseTimeline: string | null;
    peOutcome: LeptoOutcome | null;
    peOutcomeDate: Date | null;
    peMedicationDate: Date | null;
    treatedAt: Array<{
        name?: string;
        address?: string;
        admissionDate?: string;
    }>;
    neighborsSimilarIllness: string | null;
    neighborsIllnessWhen: string | null;
    floodTwoWeeks: string | null;
    floodDurationText: string | null;
    drainCondition: string | null;
    ratsAtHome: string | null;
    livestockAtHome: string | null;
    visitedForestField: string | null;
    floodContactCommute: string | null;
    ratsAtWork: string | null;
    animalsAtWork: string | null;
    actCleanDrainApd: string | null;
    actIrrigationApd: string | null;
    actFloodContactApd: string | null;
    actWashRiver: string | null;
    actBatheRiver: string | null;
    actMineFishRiver: string | null;
    contactRatApd: string | null;
    contactLivestockApd: string | null;
    hygieneWashFrequency: string | null;
    hygieneSoapDisinfectant: string | null;
    hasSkinWound: string | null;
    woundCare: string | null;
    rawFoodStock: string | null;
    rawFoodStorage: string | null;
    readyFoodStorage: string | null;
    ratControlDone: string | null;
    ratControlAction: string | null;
    similarCases: Array<Record<string, unknown>>;
    specimens: Array<Record<string, unknown>>;
    contactOfficers: Array<Record<string, unknown>>;
    investigationTeam: Array<Record<string, unknown>>;
    klbPopulationAtRisk: number | null;
    klbRodentContacts: number | null;
    klbFloodMonitored: number | null;
    klbFloodFever: number | null;
    klbFloodBloodRoutine: number | null;
    klbFloodLeukocytosis: number | null;
    klbFloodSerumTaken: number | null;
    klbFloodRdtPositive: number | null;
    klbFloodRdtNegative: number | null;
    conclusion: string | null;
    recommendation: string | null;
    status: string;
    createdAt: Date;
    updatedAt: Date;
};

export type LeptoReportDetail = {
    id: string;
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientBirthDate: Date | null;
    patientAge: number;
    patientAgeMonths: number | null;
    patientGender: 'L' | 'P';
    parentOrKKName: string | null;
    phone: string;
    patientAddress: string;
    occupation: string | null;
    occupationOther: string | null;
    workAddress: string | null;
    relativeName: string | null;
    relativeAddress: string | null;
    relativePhone: string | null;
    provinsi: string | null;
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    onsetDate: Date;
    admissionDate: Date | null;
    wardName: string | null;
    hospitalHistory: Array<{
        name?: string;
        address?: string;
        admissionDate?: string;
    }>;
    outcome: LeptoOutcome;
    outcomeDate: Date | null;
    medicationDate: Date | null;
    symFever: boolean;
    symHeadache: boolean;
    symMyalgia: boolean;
    symMalaise: boolean;
    symConjunctivalSuffusion: boolean;
    symCalfPain: boolean;
    symJaundice: boolean;
    symCoughBlood: boolean;
    symHemorrhage: boolean;
    symAnuriaAlogoria: boolean;
    symArrhythmia: boolean;
    symRenalFailure: boolean;
    labLeukocyte: string | null;
    labPlateletMin: string | null;
    labBilirubin: string | null;
    labSgotSgptMax: string | null;
    labChestXray: string | null;
    labCreatinine: string | null;
    caseClass: LeptoCaseClass;
    isKlbAlert: boolean;
    clinicalNotes: string | null;
    sourceType: string;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
    institutionId: string;
    institutionName: string | null;
    institutionCity: string | null;
    institutionAddress: string | null;
    institutionPhone: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    status: LeptoReportStatus;
    assignedAt: Date | null;
    acceptedAt: Date | null;
    puskesmasReviewedAt: Date | null;
    rejectionReason: string | null;
    rejectionCategory: string | null;
    verifiedAt: Date | null;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
    pe: LeptoPeRecord | null;
    history: Array<{
        id: string;
        eventType: string;
        description: string;
        performedByName: string | null;
        createdAt: Date;
    }>;
    handlingHistory: CaseHandlingHistoryItem[];
    waDispatches: Array<{
        id: string;
        eventKind: string;
        recipientPhone: string;
        recipientRole: string | null;
        providerMode: string;
        status: string;
        message: string;
        errorSummary: string | null;
        createdAt: Date;
    }>;
};

export function mapPeRow(
    row: typeof leptoPeInvestigations.$inferSelect,
): LeptoPeRecord {
    return {
        id: row.id,
        reportId: row.reportId,
        peDate: row.peDate,
        investigationDate: row.investigationDate,
        investigatorName: row.investigatorName,
        officerName: row.officerName,
        officerNip: row.officerNip,
        repName: row.repName,
        repOfficeJabatan: row.repOfficeJabatan,
        repKabKota: row.repKabKota,
        repProvinsi: row.repProvinsi,
        noEpid: row.noEpid,
        peKelurahan: row.peKelurahan,
        peKecamatan: row.peKecamatan,
        peKabKota: row.peKabKota,
        peProvinsi: row.peProvinsi,
        pePhone: decryptOrDash(row.pePhoneEncrypted) || null,
        symptomValues: Array.isArray(row.symptomValues)
            ? (row.symptomValues as LeptoPeRecord['symptomValues'])
            : [],
        diseaseTimeline:
            typeof row.diseaseTimeline === 'string'
                ? row.diseaseTimeline
                : null,
        peOutcome: row.peOutcome,
        peOutcomeDate: row.peOutcomeDate,
        peMedicationDate: row.peMedicationDate,
        treatedAt: Array.isArray(row.treatedAt)
            ? (row.treatedAt as LeptoPeRecord['treatedAt'])
            : [],
        neighborsSimilarIllness: row.neighborsSimilarIllness,
        neighborsIllnessWhen: row.neighborsIllnessWhen,
        floodTwoWeeks: row.floodTwoWeeks,
        floodDurationText: row.floodDurationText,
        drainCondition: row.drainCondition,
        ratsAtHome: row.ratsAtHome,
        livestockAtHome: row.livestockAtHome,
        visitedForestField: row.visitedForestField,
        floodContactCommute: row.floodContactCommute,
        ratsAtWork: row.ratsAtWork,
        animalsAtWork: row.animalsAtWork,
        actCleanDrainApd: row.actCleanDrainApd,
        actIrrigationApd: row.actIrrigationApd,
        actFloodContactApd: row.actFloodContactApd,
        actWashRiver: row.actWashRiver,
        actBatheRiver: row.actBatheRiver,
        actMineFishRiver: row.actMineFishRiver,
        contactRatApd: row.contactRatApd,
        contactLivestockApd: row.contactLivestockApd,
        hygieneWashFrequency: row.hygieneWashFrequency,
        hygieneSoapDisinfectant: row.hygieneSoapDisinfectant,
        hasSkinWound: row.hasSkinWound,
        woundCare: row.woundCare,
        rawFoodStock: row.rawFoodStock,
        rawFoodStorage: row.rawFoodStorage,
        readyFoodStorage: row.readyFoodStorage,
        ratControlDone: row.ratControlDone,
        ratControlAction: row.ratControlAction,
        similarCases: Array.isArray(row.similarCases)
            ? (row.similarCases as Array<Record<string, unknown>>)
            : [],
        specimens: Array.isArray(row.specimens)
            ? (row.specimens as Array<Record<string, unknown>>)
            : [],
        contactOfficers: Array.isArray(row.contactOfficers)
            ? (row.contactOfficers as Array<Record<string, unknown>>)
            : [],
        investigationTeam: Array.isArray(row.investigationTeam)
            ? (row.investigationTeam as Array<Record<string, unknown>>)
            : [],
        klbPopulationAtRisk: row.klbPopulationAtRisk,
        klbRodentContacts: row.klbRodentContacts,
        klbFloodMonitored: row.klbFloodMonitored,
        klbFloodFever: row.klbFloodFever,
        klbFloodBloodRoutine: row.klbFloodBloodRoutine,
        klbFloodLeukocytosis: row.klbFloodLeukocytosis,
        klbFloodSerumTaken: row.klbFloodSerumTaken,
        klbFloodRdtPositive: row.klbFloodRdtPositive,
        klbFloodRdtNegative: row.klbFloodRdtNegative,
        conclusion: row.conclusion,
        recommendation: row.recommendation,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}
