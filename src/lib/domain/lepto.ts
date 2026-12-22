import {
    and,
    asc,
    count,
    desc,
    eq,
    inArray,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, type DB } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    entityHistory,
    institutions,
    leptoPeInvestigations,
    leptospirosisReports,
    leptoWeeklyMonitorings,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, encryptPii, hashPii } from '@/lib/crypto';
import type { Role } from '@/lib/roles';
import { escapeLike, isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { findPuskesmasByKelurahan } from './assignment';
import { normalizeRtRw, parseWibDateOnly } from './form-contracts';
import type {
    CreateLeptoReportInput,
    LeptoPeInput,
    LeptoWeeklyMonitoringInput,
} from './lepto-contracts';
import {
    canEditOrDeleteLeptoReport,
    canManageLeptoPe,
    canVerifyLeptoReport,
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_NEED_ACTION_STATUSES,
    LEPTO_OUTCOME_LABEL,
    type LeptoCaseClass,
    type LeptoOutcome,
    type LeptoReportStatus,
    leptoStatusLabel,
} from './lepto-labels';
import { ensureDinkesInstitution } from './master';
import { enqueueWaSafe, insertNotifications } from './notify';
import { isCityCrossBorder } from './report-create';
import { resolveNewCaseWaTargets } from './wa-routing';
import { buildWaLeptoMessage } from './wa-templates';

function decryptOrDash(value: string | null | undefined): string {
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

async function nextLeptoReportNumber(
    prefix: 'RS' | 'PKM' | 'DK' = 'RS',
    runner: Pick<DB, 'select'> = getDb(),
): Promise<string> {
    const stamp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    })
        .format(new Date())
        .replace(/-/g, '');
    const fullPrefix = `LEPTO-${prefix}-${stamp}-`;
    const [row] = await runner
        .select({
            last: sql<string | null>`max(${leptospirosisReports.reportNumber})`,
        })
        .from(leptospirosisReports)
        .where(
            sql`${leptospirosisReports.reportNumber} like ${`${fullPrefix}%`}`,
        );
    const tail = row?.last?.split('-').pop();
    const lastSeq = tail && /^\d+$/.test(tail) ? Number(tail) : 0;
    return `${fullPrefix}${String(lastSeq + 1).padStart(4, '0')}`;
}

/**
 * postgres.js surfaces SQLSTATE 23505 either directly or on `cause`.
 *
 * `report_number` is UNIQUE while the value comes from `max(report_number) + 1`,
 * so two facilities submitting inside the same millisecond compute the same
 * candidate and the loser must retry instead of returning an opaque 500.
 */
function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const err = error as { code?: unknown; cause?: { code?: unknown } };
    return err.code === '23505' || err.cause?.code === '23505';
}

const LEPTO_NUMBER_ATTEMPTS = 5;

export type LeptoMutationResult =
    | { ok: true; id: string; reportNumber: string }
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

export async function listLeptoReports(
    actor: Actor,
    filters: LeptoListFilters = {},
): Promise<{
    rows: LeptoListRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    await ensureDatabaseSchema();
    const db = getDb();
    const page = Math.max(1, filters.page ?? 1);
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));

    const conditions: SQL[] = [];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    if (filters.excludeDrafts) {
        conditions.push(sql`${leptospirosisReports.status} <> 'DRAFT'`);
    }
    if (filters.tab === 'tindakan') {
        const statuses = LEPTO_NEED_ACTION_STATUSES[actor.role] ?? [
            'ASSIGNED',
            'SUBMITTED',
        ];
        conditions.push(inArray(leptospirosisReports.status, [...statuses]));
    } else if (filters.tab === 'lintas_wilayah') {
        conditions.push(
            inArray(leptospirosisReports.status, [
                'CROSS_BORDER_PENDING',
                'PUSKESMAS_REJECTED',
                'SUBMITTED',
            ]),
        );
    } else if (filters.tab === 'klb') {
        conditions.push(eq(leptospirosisReports.isKlbAlert, true));
    }
    if (filters.status) {
        conditions.push(
            eq(
                leptospirosisReports.status,
                filters.status as LeptoReportStatus,
            ),
        );
    }
    if (filters.caseClass) {
        conditions.push(
            eq(
                leptospirosisReports.caseClass,
                filters.caseClass as LeptoCaseClass,
            ),
        );
    }
    if (filters.search?.trim()) {
        const q = `%${escapeLike(filters.search.trim())}%`;
        conditions.push(
            sql`(${leptospirosisReports.reportNumber} ilike ${q}
                or ${leptospirosisReports.medicalRecordNumber} ilike ${q}
                or ${leptospirosisReports.kelurahan} ilike ${q}
                or ${leptospirosisReports.kecamatan} ilike ${q})`,
        );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const assignedInst = alias(institutions, 'lepto_assigned_inst');
    const reporterInst = alias(institutions, 'lepto_reporter_inst');

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                id: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                patientNameEncrypted: leptospirosisReports.patientNameEncrypted,
                patientAge: leptospirosisReports.patientAge,
                patientAgeMonths: leptospirosisReports.patientAgeMonths,
                patientGender: leptospirosisReports.patientGender,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                kota: leptospirosisReports.kota,
                onsetDate: leptospirosisReports.onsetDate,
                admissionDate: leptospirosisReports.admissionDate,
                caseClass: leptospirosisReports.caseClass,
                outcome: leptospirosisReports.outcome,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                status: leptospirosisReports.status,
                sourceType: leptospirosisReports.sourceType,
                sourceFacilityName: leptospirosisReports.sourceFacilityName,
                assignedPuskesmasId: leptospirosisReports.assignedPuskesmasId,
                assignedPuskesmasName: assignedInst.name,
                institutionId: leptospirosisReports.institutionId,
                institutionName: reporterInst.name,
                crossBorderTargetCity:
                    leptospirosisReports.crossBorderTargetCity,
                createdAt: leptospirosisReports.createdAt,
                hasPe: sql<boolean>`exists (select 1 from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id})`,
            })
            .from(leptospirosisReports)
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
            )
            .leftJoin(
                reporterInst,
                eq(reporterInst.id, leptospirosisReports.institutionId),
            )
            .where(whereClause)
            .orderBy(desc(leptospirosisReports.createdAt))
            .limit(perPage)
            .offset((page - 1) * perPage),
        db
            .select({ total: count() })
            .from(leptospirosisReports)
            .where(whereClause),
    ]);

    return {
        rows: rawRows.map((r) => ({
            id: r.id,
            reportNumber: r.reportNumber,
            patientName: decryptOrDash(r.patientNameEncrypted) || '-',
            patientAge: r.patientAge,
            patientAgeMonths: r.patientAgeMonths,
            patientGender: r.patientGender,
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            onsetDate: r.onsetDate,
            admissionDate: r.admissionDate,
            caseClass: r.caseClass,
            outcome: r.outcome,
            isKlbAlert: r.isKlbAlert,
            status: r.status,
            sourceType: r.sourceType,
            sourceFacilityName: r.sourceFacilityName,
            assignedPuskesmasId: r.assignedPuskesmasId,
            assignedPuskesmasName: r.assignedPuskesmasName ?? null,
            institutionId: r.institutionId,
            institutionName: r.institutionName ?? null,
            crossBorderTargetCity: r.crossBorderTargetCity,
            createdAt: r.createdAt,
            hasPe: Boolean(r.hasPe),
        })),
        total: Number(totalRow?.total ?? 0),
        page,
        perPage,
    };
}

export async function getLeptoStats(actor: Actor) {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const actionStatuses = LEPTO_NEED_ACTION_STATUSES[actor.role] ?? [
        'ASSIGNED',
        'SUBMITTED',
    ];

    const [row] = await db
        .select({
            total: count(),
            needAction:
                sql<number>`count(*) filter (where ${leptospirosisReports.status} in (${sql.join(
                    actionStatuses.map((s) => sql`${s}`),
                    sql`, `,
                )}))`.mapWith(Number),
            suspect:
                sql<number>`count(*) filter (where ${leptospirosisReports.caseClass} = 'SUSPEK')`.mapWith(
                    Number,
                ),
            probable:
                sql<number>`count(*) filter (where ${leptospirosisReports.caseClass} = 'PROBABLE')`.mapWith(
                    Number,
                ),
            confirmed:
                sql<number>`count(*) filter (where ${leptospirosisReports.caseClass} = 'KONFIRMASI')`.mapWith(
                    Number,
                ),
            died: sql<number>`count(*) filter (where ${leptospirosisReports.outcome} = 'MENINGGAL')`.mapWith(
                Number,
            ),
            klb: sql<number>`count(*) filter (where ${leptospirosisReports.isKlbAlert} = true)`.mapWith(
                Number,
            ),
            crossBorder:
                sql<number>`count(*) filter (where ${leptospirosisReports.status} in ('CROSS_BORDER_PENDING', 'PUSKESMAS_REJECTED'))`.mapWith(
                    Number,
                ),
            active: sql<number>`count(*) filter (where ${leptospirosisReports.status} in ('SUBMITTED', 'ASSIGNED', 'ACCEPTED', 'IN_FOLLOW_UP'))`.mapWith(
                Number,
            ),
        })
        .from(leptospirosisReports)
        .where(whereClause);

    return {
        total: Number(row?.total ?? 0),
        needAction: Number(row?.needAction ?? 0),
        suspect: Number(row?.suspect ?? 0),
        probable: Number(row?.probable ?? 0),
        confirmed: Number(row?.confirmed ?? 0),
        died: Number(row?.died ?? 0),
        klb: Number(row?.klb ?? 0),
        crossBorder: Number(row?.crossBorder ?? 0),
        active: Number(row?.active ?? 0),
    };
}

export type LeptoReportDetail = {
    id: string;
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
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

function mapPeRow(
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

export async function getLeptoReportDetail(
    actor: Actor,
    id: string,
): Promise<LeptoReportDetail | null> {
    if (!isValidUuid(id)) return null;
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [eq(leptospirosisReports.id, id)];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);

    const reporterInst = alias(institutions, 'lepto_det_inst');
    const assignedInst = alias(institutions, 'lepto_det_pkm');

    const [row] = await db
        .select({
            r: leptospirosisReports,
            instName: reporterInst.name,
            instCity: reporterInst.city,
            instAddress: reporterInst.address,
            instPhone: reporterInst.phoneNumber,
            pkmName: assignedInst.name,
        })
        .from(leptospirosisReports)
        .leftJoin(
            reporterInst,
            eq(reporterInst.id, leptospirosisReports.institutionId),
        )
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
        )
        .where(and(...conditions))
        .limit(1);

    if (!row) return null;

    const r = row.r;
    const [peRows, historyRows] = await Promise.all([
        db
            .select()
            .from(leptoPeInvestigations)
            .where(eq(leptoPeInvestigations.reportId, id))
            .limit(1),
        db
            .select({
                id: entityHistory.id,
                eventType: entityHistory.eventType,
                description: entityHistory.description,
                performedByName: users.name,
                createdAt: entityHistory.createdAt,
            })
            .from(entityHistory)
            .leftJoin(users, eq(users.id, entityHistory.performedById))
            .where(
                and(
                    eq(entityHistory.entityType, 'LEPTO_REPORT'),
                    eq(entityHistory.entityId, id),
                ),
            )
            .orderBy(desc(entityHistory.createdAt))
            .limit(40),
    ]);

    return {
        id: r.id,
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptOrDash(r.patientNameEncrypted) || '-',
        patientNik: r.patientNikEncrypted
            ? decryptOrDash(r.patientNikEncrypted) || null
            : null,
        patientAge: r.patientAge,
        patientAgeMonths: r.patientAgeMonths,
        patientGender: r.patientGender,
        parentOrKKName: r.parentOrKKName,
        phone: decryptOrDash(r.phoneEncrypted),
        patientAddress: decryptOrDash(r.patientAddressEncrypted) || '-',
        occupation: r.occupation,
        occupationOther: r.occupationOther,
        workAddress: r.workAddress,
        relativeName: r.relativeName,
        relativeAddress: r.relativeAddress,
        relativePhone: decryptOrDash(r.relativePhoneEncrypted) || null,
        provinsi: r.provinsi,
        kota: r.kota,
        kecamatan: r.kecamatan,
        kelurahan: r.kelurahan,
        rt: r.rt,
        rw: r.rw,
        latitude: r.latitude,
        longitude: r.longitude,
        onsetDate: r.onsetDate,
        admissionDate: r.admissionDate,
        wardName: r.wardName,
        hospitalHistory: Array.isArray(r.hospitalHistory)
            ? (r.hospitalHistory as LeptoReportDetail['hospitalHistory'])
            : [],
        outcome: r.outcome,
        outcomeDate: r.outcomeDate,
        medicationDate: r.medicationDate,
        symFever: r.symFever,
        symHeadache: r.symHeadache,
        symMyalgia: r.symMyalgia,
        symMalaise: r.symMalaise,
        symConjunctivalSuffusion: r.symConjunctivalSuffusion,
        symCalfPain: r.symCalfPain,
        symJaundice: r.symJaundice,
        symCoughBlood: r.symCoughBlood,
        symHemorrhage: r.symHemorrhage,
        symAnuriaAlogoria: r.symAnuriaAlogoria,
        symArrhythmia: r.symArrhythmia,
        symRenalFailure: r.symRenalFailure,
        labLeukocyte: r.labLeukocyte,
        labPlateletMin: r.labPlateletMin,
        labBilirubin: r.labBilirubin,
        labSgotSgptMax: r.labSgotSgptMax,
        labChestXray: r.labChestXray,
        labCreatinine: r.labCreatinine,
        caseClass: r.caseClass,
        isKlbAlert: r.isKlbAlert,
        clinicalNotes: r.clinicalNotes,
        sourceType: r.sourceType,
        sourceInstitutionId: r.sourceInstitutionId,
        sourceFacilityName: r.sourceFacilityName,
        institutionId: r.institutionId,
        institutionName: row.instName ?? null,
        institutionCity: row.instCity ?? null,
        institutionAddress: row.instAddress ?? null,
        institutionPhone: row.instPhone ?? null,
        assignedPuskesmasId: r.assignedPuskesmasId,
        assignedPuskesmasName: row.pkmName ?? null,
        crossBorderTargetCity: r.crossBorderTargetCity,
        crossBorderNotes: r.crossBorderNotes,
        status: r.status,
        assignedAt: r.assignedAt,
        acceptedAt: r.acceptedAt,
        puskesmasReviewedAt: r.puskesmasReviewedAt,
        rejectionReason: r.rejectionReason,
        rejectionCategory: r.rejectionCategory,
        verifiedAt: r.verifiedAt,
        createdById: r.createdById,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        pe: peRows[0] ? mapPeRow(peRows[0]) : null,
        history: historyRows,
    };
}

async function resolveLeptoSource(
    actor: Actor,
    inst: { id: string; name: string; type: string },
    input: CreateLeptoReportInput,
): Promise<
    | {
          ok: true;
          sourceType: 'RS' | 'PUSKESMAS' | 'MANUAL';
          sourceInstitutionId: string | null;
          sourceFacilityName: string | null;
      }
    | { ok: false; error: string }
> {
    const db = getDb();
    if (actor.role === 'RUMAH_SAKIT') {
        return {
            ok: true,
            sourceType: 'RS',
            sourceInstitutionId: inst.id,
            sourceFacilityName: inst.name,
        };
    }
    if (actor.role === 'PUSKESMAS') {
        // Petugas zoonosis puskesmas: laporan poli sendiri atau catatan rujukan RS manual
        const srcType = input.sourceType === 'RS' ? 'RS' : 'PUSKESMAS';
        if (
            srcType === 'RS' &&
            input.sourceInstitutionId &&
            isValidUuid(input.sourceInstitutionId)
        ) {
            const [rs] = await db
                .select({ id: institutions.id, name: institutions.name })
                .from(institutions)
                .where(eq(institutions.id, input.sourceInstitutionId))
                .limit(1);
            if (rs) {
                return {
                    ok: true,
                    sourceType: 'RS',
                    sourceInstitutionId: rs.id,
                    sourceFacilityName: rs.name,
                };
            }
        }
        return {
            ok: true,
            sourceType: srcType,
            sourceInstitutionId: srcType === 'RS' ? null : inst.id,
            sourceFacilityName:
                srcType === 'RS'
                    ? (input.sourceFacilityName ?? null)
                    : inst.name,
        };
    }
    // DINKES / ADMIN: boleh input atas nama faskes mana pun
    const srcType: 'RS' | 'PUSKESMAS' | 'MANUAL' =
        input.sourceType === 'RS' || input.sourceType === 'PUSKESMAS'
            ? input.sourceType
            : 'MANUAL';
    let sourceInstitutionId: string | null = null;
    let sourceFacilityName: string | null = input.sourceFacilityName ?? null;
    if (input.sourceInstitutionId && isValidUuid(input.sourceInstitutionId)) {
        const [faskes] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, input.sourceInstitutionId))
            .limit(1);
        if (faskes) {
            sourceInstitutionId = faskes.id;
            sourceFacilityName = faskes.name;
        }
    }
    return {
        ok: true,
        sourceType: srcType,
        sourceInstitutionId,
        sourceFacilityName,
    };
}

function leptoWaIdentity(row: {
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

async function dispatchLeptoSubmissionSideEffects(params: {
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

    // Notifikasi kasus baru ke Dinkes (role DINKES mencakup Dinkes + Dinkes Linsek)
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

export async function createLeptoReport(
    actor: Actor,
    input: CreateLeptoReportInput,
): Promise<LeptoMutationResult> {
    if (!['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES', 'ADMIN'].includes(actor.role)) {
        return {
            ok: false,
            error: 'Anda tidak berwenang melaporkan kasus Leptospirosis.',
        };
    }
    await ensureDatabaseSchema();
    const db = getDb();
    const isCityActor = actor.role === 'DINKES' || actor.role === 'ADMIN';
    let institutionId = scopeToInstitution(actor) ?? actor.institutionId;
    if (!institutionId && isCityActor) {
        const dinkesInst = await ensureDinkesInstitution();
        institutionId = dinkesInst.id;
    }
    if (!institutionId) {
        return {
            ok: false,
            error: 'Akun Anda belum terhubung ke fasilitas kesehatan.',
        };
    }
    const [inst] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
        })
        .from(institutions)
        .where(eq(institutions.id, institutionId))
        .limit(1);
    if (!inst) {
        return { ok: false, error: 'Instansi pelapor tidak ditemukan.' };
    }
    const resolvedSource = await resolveLeptoSource(actor, inst, input);
    if (!resolvedSource.ok) return resolvedSource;

    const isDraft = input.submitMode === 'DRAFT';
    const crossBorder = !isDraft && (await isCityCrossBorder(input.kota));

    const isPuskesmasActor =
        actor.role === 'PUSKESMAS' && inst.type === 'PUSKESMAS';
    const matchedPuskesmas =
        !crossBorder && input.kelurahan
            ? await findPuskesmasByKelurahan(input.kelurahan)
            : null;
    const selfAccept =
        !isDraft &&
        isPuskesmasActor &&
        (!matchedPuskesmas || matchedPuskesmas.id === inst.id);

    let assignedPuskesmasId: string | null = null;
    let assignedToId: string | null = null;
    let status: LeptoReportStatus = isDraft ? 'DRAFT' : 'SUBMITTED';

    if (!isDraft) {
        if (crossBorder) {
            status = 'CROSS_BORDER_PENDING';
        } else if (selfAccept) {
            assignedPuskesmasId = inst.id;
            assignedToId = actor.userId;
            status = 'ACCEPTED';
        } else if (matchedPuskesmas) {
            assignedPuskesmasId = matchedPuskesmas.id;
            status = 'ASSIGNED';
            const [officer] = await db
                .select({ id: users.id })
                .from(users)
                .where(
                    and(
                        eq(users.institutionId, matchedPuskesmas.id),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                        or(
                            eq(users.roleProfile, 'ZOONOSIS'),
                            sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['ZOONOSIS', 'PAGHBTB']::text[]`,
                        ),
                    ),
                )
                .orderBy(asc(users.id))
                .limit(1);
            assignedToId = officer?.id ?? null;
        }
    }

    const onsetDate =
        parseWibDateOnly(input.onsetDate) ?? new Date(input.onsetDate);
    if (Number.isNaN(onsetDate.getTime())) {
        return { ok: false, error: 'Tanggal mulai sakit tidak valid.' };
    }
    const admissionDate = parseWibDateOnly(input.admissionDate);
    const outcomeDate = parseWibDateOnly(input.outcomeDate);
    const medicationDate = parseWibDateOnly(input.medicationDate);

    const prefix: 'RS' | 'PKM' | 'DK' =
        actor.role === 'RUMAH_SAKIT'
            ? 'RS'
            : actor.role === 'PUSKESMAS'
              ? 'PKM'
              : 'DK';

    const now = new Date();

    const baseValues = {
            medicalRecordNumber: input.medicalRecordNumber ?? null,
            patientNameEncrypted: encryptPii(input.patientName),
            patientNikEncrypted: input.patientNik
                ? encryptPii(input.patientNik)
                : null,
            patientNikHash: input.patientNik ? hashPii(input.patientNik) : null,
            patientAge: input.patientAge,
            patientAgeMonths: input.patientAgeMonths ?? null,
            patientGender: input.patientGender,
            parentOrKKName: input.parentOrKKName ?? null,
            phoneEncrypted: input.phone ? encryptPii(input.phone) : null,
            patientAddressEncrypted: encryptPii(input.patientAddress),
            occupation: input.occupation ?? null,
            occupationOther: input.occupationOther ?? null,
            workAddress: input.workAddress ?? null,
            relativeName: input.relativeName ?? null,
            relativeAddress: input.relativeAddress ?? null,
            relativePhoneEncrypted: input.relativePhone
                ? encryptPii(input.relativePhone)
                : null,
            provinsi: input.provinsi ?? null,
            kota: input.kota ?? null,
            kecamatan: input.kecamatan ?? null,
            kelurahan: input.kelurahan ?? null,
            rt: normalizeRtRw(input.rt) ?? null,
            rw: normalizeRtRw(input.rw) ?? null,
            latitude: input.latitude ?? null,
            longitude: input.longitude ?? null,
            onsetDate,
            admissionDate,
            wardName: input.wardName ?? null,
            hospitalHistory: input.hospitalHistory ?? [],
            outcome: input.outcome,
            outcomeDate,
            medicationDate,
            symFever: input.symFever,
            symHeadache: input.symHeadache,
            symMyalgia: input.symMyalgia,
            symMalaise: input.symMalaise,
            symConjunctivalSuffusion: input.symConjunctivalSuffusion,
            symCalfPain: input.symCalfPain,
            symJaundice: input.symJaundice,
            symCoughBlood: input.symCoughBlood,
            symHemorrhage: input.symHemorrhage,
            symAnuriaAlogoria: input.symAnuriaAlogoria,
            symArrhythmia: input.symArrhythmia,
            symRenalFailure: input.symRenalFailure,
            labLeukocyte: input.labLeukocyte ?? null,
            labPlateletMin: input.labPlateletMin ?? null,
            labBilirubin: input.labBilirubin ?? null,
            labSgotSgptMax: input.labSgotSgptMax ?? null,
            labChestXray: input.labChestXray ?? null,
            labCreatinine: input.labCreatinine ?? null,
            caseClass: input.caseClass,
            isKlbAlert: input.isKlbAlert,
            clinicalNotes: input.clinicalNotes ?? null,
            sourceType: resolvedSource.sourceType,
            sourceInstitutionId: resolvedSource.sourceInstitutionId,
            sourceFacilityName: resolvedSource.sourceFacilityName,
            institutionId: inst.id,
            assignedPuskesmasId,
            assignedToId,
            crossBorderTargetCity: crossBorder ? (input.kota ?? null) : null,
            status,
            assignedAt: assignedPuskesmasId ? now : null,
            acceptedAt: status === 'ACCEPTED' ? now : null,
            createdById: actor.userId,
            updatedById: actor.userId,
    };

    let created: { id: string; reportNumber: string } | null = null;

    for (let attempt = 0; attempt < LEPTO_NUMBER_ATTEMPTS; attempt++) {
        try {
            created = await db.transaction(async (tx) => {
                const reportNumber = await nextLeptoReportNumber(prefix, tx);
                const [row] = await tx
                    .insert(leptospirosisReports)
                    .values({ ...baseValues, reportNumber })
                    .returning({
                        id: leptospirosisReports.id,
                        reportNumber: leptospirosisReports.reportNumber,
                    });

                await tx.insert(entityHistory).values({
                    entityType: 'LEPTO_REPORT',
                    entityId: row.id,
                    eventType: 'REPORT_CREATED',
                    description: isDraft
                        ? `Draf laporan Leptospirosis ${row.reportNumber} dibuat.`
                        : `Laporan Leptospirosis ${row.reportNumber} dikirim oleh ${resolvedSource.sourceFacilityName ?? inst.name}.`,
                    performedById: actor.userId,
                    newValue: status,
                    category: 'STATUS',
                });

                return row;
            });
            break;
        } catch (error) {
            if (
                !isUniqueViolation(error) ||
                attempt === LEPTO_NUMBER_ATTEMPTS - 1
            ) {
                throw error;
            }
        }
    }

    if (!created) {
        return {
            ok: false,
            error: 'Laporan gagal disimpan. Silakan coba lagi.',
        };
    }

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'LEPTO_REPORT',
        entityId: created.id,
        changes: {
            reportNumber: { from: null, to: created.reportNumber },
            status: { from: null, to: status },
            caseClass: { from: null, to: input.caseClass },
        },
    });

    if (!isDraft) {
        await dispatchLeptoSubmissionSideEffects({
            reportId: created.id,
            reportNumber: created.reportNumber,
            reporterRole: actor.role,
            status,
            assignedPuskesmasId,
            kelurahan: input.kelurahan ?? null,
            kecamatan: input.kecamatan ?? null,
            kota: input.kota ?? null,
            patientName: input.patientName,
            patientNik: input.patientNik ?? null,
            patientAddress: input.patientAddress,
            patientPhone: input.phone ?? null,
            onsetDate,
            caseClass: input.caseClass,
            outcome: input.outcome,
            isKlbAlert: input.isKlbAlert,
            sourceFacilityName: resolvedSource.sourceFacilityName,
        });
    }

    return { ok: true, id: created.id, reportNumber: created.reportNumber };
}

export async function updateLeptoReport(
    actor: Actor,
    reportId: string,
    input: CreateLeptoReportInput,
): Promise<LeptoMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };

    if (
        !canEditOrDeleteLeptoReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            reportSourceInstitutionId: row.sourceInstitutionId,
            status: row.status,
        })
    ) {
        return {
            ok: false,
            error: 'Laporan ini tidak dapat diubah lagi pada status saat ini.',
        };
    }

    const institutionId = scopeToInstitution(actor) ?? actor.institutionId;
    if (!institutionId) {
        return {
            ok: false,
            error: 'Akun Anda belum terhubung ke fasilitas kesehatan.',
        };
    }
    const [inst] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
        })
        .from(institutions)
        .where(eq(institutions.id, institutionId))
        .limit(1);
    if (!inst) {
        return { ok: false, error: 'Instansi pelapor tidak ditemukan.' };
    }

    const resolvedSource = await resolveLeptoSource(actor, inst, input);
    if (!resolvedSource.ok) return resolvedSource;

    const onsetDate =
        parseWibDateOnly(input.onsetDate) ?? new Date(input.onsetDate);
    if (Number.isNaN(onsetDate.getTime())) {
        return { ok: false, error: 'Tanggal mulai sakit tidak valid.' };
    }

    await db.transaction(async (tx) => {
        await tx
        .update(leptospirosisReports)
        .set({
            medicalRecordNumber: input.medicalRecordNumber ?? null,
            patientNameEncrypted: encryptPii(input.patientName),
            patientNikEncrypted: input.patientNik
                ? encryptPii(input.patientNik)
                : null,
            patientNikHash: input.patientNik ? hashPii(input.patientNik) : null,
            patientAge: input.patientAge,
            patientAgeMonths: input.patientAgeMonths ?? null,
            patientGender: input.patientGender,
            parentOrKKName: input.parentOrKKName ?? null,
            phoneEncrypted: input.phone ? encryptPii(input.phone) : null,
            patientAddressEncrypted: encryptPii(input.patientAddress),
            occupation: input.occupation ?? null,
            occupationOther: input.occupationOther ?? null,
            workAddress: input.workAddress ?? null,
            relativeName: input.relativeName ?? null,
            relativeAddress: input.relativeAddress ?? null,
            relativePhoneEncrypted: input.relativePhone
                ? encryptPii(input.relativePhone)
                : null,
            provinsi: input.provinsi ?? null,
            kota: input.kota ?? null,
            kecamatan: input.kecamatan ?? null,
            kelurahan: input.kelurahan ?? null,
            rt: normalizeRtRw(input.rt) ?? null,
            rw: normalizeRtRw(input.rw) ?? null,
            latitude: input.latitude ?? null,
            longitude: input.longitude ?? null,
            onsetDate,
            admissionDate: parseWibDateOnly(input.admissionDate),
            wardName: input.wardName ?? null,
            hospitalHistory: input.hospitalHistory ?? [],
            outcome: input.outcome,
            outcomeDate: parseWibDateOnly(input.outcomeDate),
            medicationDate: parseWibDateOnly(input.medicationDate),
            symFever: input.symFever,
            symHeadache: input.symHeadache,
            symMyalgia: input.symMyalgia,
            symMalaise: input.symMalaise,
            symConjunctivalSuffusion: input.symConjunctivalSuffusion,
            symCalfPain: input.symCalfPain,
            symJaundice: input.symJaundice,
            symCoughBlood: input.symCoughBlood,
            symHemorrhage: input.symHemorrhage,
            symAnuriaAlogoria: input.symAnuriaAlogoria,
            symArrhythmia: input.symArrhythmia,
            symRenalFailure: input.symRenalFailure,
            labLeukocyte: input.labLeukocyte ?? null,
            labPlateletMin: input.labPlateletMin ?? null,
            labBilirubin: input.labBilirubin ?? null,
            labSgotSgptMax: input.labSgotSgptMax ?? null,
            labChestXray: input.labChestXray ?? null,
            labCreatinine: input.labCreatinine ?? null,
            caseClass: input.caseClass,
            isKlbAlert: input.isKlbAlert,
            clinicalNotes: input.clinicalNotes ?? null,
            sourceType: resolvedSource.sourceType,
            sourceInstitutionId: resolvedSource.sourceInstitutionId,
            sourceFacilityName: resolvedSource.sourceFacilityName,
            updatedById: actor.userId,
        })
        .where(eq(leptospirosisReports.id, reportId));

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'REPORT_UPDATED',
            description: `Data kasus Leptospirosis ${row.reportNumber} diperbarui oleh ${actor.email}.`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: row.status,
            category: 'STATUS',
        });
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        changes: {
            caseClass: { from: row.caseClass, to: input.caseClass },
            outcome: { from: row.outcome, to: input.outcome },
        },
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

async function loadLeptoRow(reportId: string) {
    const [row] = await getDb()
        .select()
        .from(leptospirosisReports)
        .where(eq(leptospirosisReports.id, reportId))
        .limit(1);
    return row ?? null;
}

export async function submitDraftLeptoReport(
    actor: Actor,
    reportId: string,
): Promise<LeptoMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    if (row.status !== 'DRAFT') {
        return { ok: false, error: 'Laporan bukan draf.' };
    }
    if (
        actor.role !== 'ADMIN' &&
        actor.role !== 'DINKES' &&
        actor.institutionId !== row.institutionId
    ) {
        return { ok: false, error: 'Tidak berwenang mengirim draf ini.' };
    }

    const crossBorder = await isCityCrossBorder(row.kota);
    const matchedPuskesmas = crossBorder
        ? null
        : row.kelurahan
          ? await findPuskesmasByKelurahan(row.kelurahan)
          : null;

    let nextStatus: LeptoReportStatus = 'SUBMITTED';
    let assignedPuskesmasId = row.assignedPuskesmasId;
    let assignedToId = row.assignedToId;
    if (crossBorder) {
        nextStatus = 'CROSS_BORDER_PENDING';
    } else if (matchedPuskesmas) {
        assignedPuskesmasId = matchedPuskesmas.id;
        nextStatus = 'ASSIGNED';
        const [officer] = await getDb()
            .select({ id: users.id })
            .from(users)
            .where(
                and(
                    eq(users.institutionId, matchedPuskesmas.id),
                    eq(users.isActive, true),
                    eq(users.status, 'APPROVED'),
                    or(
                        eq(users.roleProfile, 'ZOONOSIS'),
                        sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['ZOONOSIS', 'PAGHBTB']::text[]`,
                    ),
                ),
            )
            .orderBy(asc(users.id))
            .limit(1);
        assignedToId = officer?.id ?? null;
    } else if (actor.role === 'PUSKESMAS') {
        assignedPuskesmasId = row.institutionId;
        assignedToId = actor.userId;
        nextStatus = 'ACCEPTED';
    }

    await getDb()
        .update(leptospirosisReports)
        .set({
            status: nextStatus,
            assignedPuskesmasId,
            assignedToId,
            assignedAt: assignedPuskesmasId ? new Date() : row.assignedAt,
            acceptedAt: nextStatus === 'ACCEPTED' ? new Date() : null,
            crossBorderTargetCity: crossBorder ? row.kota : null,
            updatedById: actor.userId,
        })
        .where(eq(leptospirosisReports.id, reportId));

    await getDb()
        .insert(entityHistory)
        .values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Draf laporan ${row.reportNumber} dikirim.`,
            performedById: actor.userId,
            previousValue: 'DRAFT',
            newValue: nextStatus,
            category: 'STATUS',
        });

    await dispatchLeptoSubmissionSideEffects({
        reportId,
        reportNumber: row.reportNumber,
        reporterRole: actor.role,
        status: nextStatus,
        assignedPuskesmasId,
        kelurahan: row.kelurahan,
        kecamatan: row.kecamatan,
        kota: row.kota,
        patientName: decryptOrDash(row.patientNameEncrypted) || '-',
        patientNik: row.patientNikEncrypted
            ? decryptOrDash(row.patientNikEncrypted) || null
            : null,
        patientAddress: decryptOrDash(row.patientAddressEncrypted) || '-',
        patientPhone: decryptOrDash(row.phoneEncrypted) || null,
        onsetDate: row.onsetDate,
        caseClass: row.caseClass,
        outcome: row.outcome,
        isKlbAlert: row.isKlbAlert,
        sourceFacilityName: row.sourceFacilityName,
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function acceptLeptoReport(
    actor: Actor,
    reportId: string,
): Promise<LeptoMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    const allowed =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.assignedPuskesmasId);
    if (!allowed) {
        return {
            ok: false,
            error: 'Anda tidak berwenang menerima penugasan ini.',
        };
    }
    if (row.status !== 'ASSIGNED') {
        return {
            ok: false,
            error: 'Laporan tidak pada status Menunggu Respon Puskesmas.',
        };
    }

    const accepted = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: 'ACCEPTED',
                acceptedAt: new Date(),
                puskesmasReviewedAt: new Date(),
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, reportId),
                    eq(leptospirosisReports.status, 'ASSIGNED'),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Kasus Leptospirosis ${row.reportNumber} diterima Puskesmas.`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: 'ACCEPTED',
            category: 'STATUS',
        });

        return true;
    });

    if (!accepted) {
        return {
            ok: false,
            error: 'Kasus ini baru saja ditindaklanjuti petugas lain. Muat ulang halaman.',
        };
    }

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function rejectLeptoReport(
    actor: Actor,
    reportId: string,
    reason: string,
    category: 'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER' = 'OUT_OF_AREA',
): Promise<LeptoMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    const allowed =
        actor.role === 'ADMIN' ||
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.assignedPuskesmasId);
    if (!allowed)
        return { ok: false, error: 'Tidak berwenang menolak penugasan ini.' };
    if (row.status !== 'ASSIGNED' && row.status !== 'ACCEPTED') {
        return { ok: false, error: 'Status laporan tidak dapat ditolak lagi.' };
    }

    const rejected = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: 'PUSKESMAS_REJECTED',
                puskesmasReviewedAt: new Date(),
                rejectionReason: reason.trim(),
                rejectionCategory: category,
                rejectedBy: actor.userId,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, reportId),
                    inArray(leptospirosisReports.status, [
                        'ASSIGNED',
                        'ACCEPTED',
                    ]),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Kasus Leptospirosis dikembalikan Puskesmas: ${reason.trim()}`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: 'PUSKESMAS_REJECTED',
            category: 'STATUS',
        });

        return true;
    });

    if (!rejected) {
        return {
            ok: false,
            error: 'Kasus ini baru saja ditindaklanjuti petugas lain. Muat ulang halaman.',
        };
    }

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'LEPTO' },
        {
            title: 'Kasus Leptospirosis Dikembalikan Puskesmas',
            message: `${row.reportNumber} dikembalikan: ${reason.trim()}`,
            type: 'LEPTO_REJECTED',
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
        },
    );
    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'DINKES',
        leptoReportId: reportId,
        eventKind: 'LEPTO_REJECTED',
        message: buildWaLeptoMessage({
            eventKind: 'LEPTO_REJECTED',
            ...leptoWaIdentity(row),
            note: reason.trim(),
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function reassignLeptoReport(
    actor: Actor,
    reportId: string,
    puskesmasId: string,
): Promise<LeptoMutationResult> {
    if (!canVerifyLeptoReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId) || !isValidUuid(puskesmasId)) {
        return { ok: false, error: 'ID tidak valid.' };
    }
    await ensureDatabaseSchema();
    const db = getDb();
    const [[row], [pkm]] = await Promise.all([
        db
            .select()
            .from(leptospirosisReports)
            .where(eq(leptospirosisReports.id, reportId))
            .limit(1),
        db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, puskesmasId),
                    eq(institutions.type, 'PUSKESMAS'),
                ),
            )
            .limit(1),
    ]);
    if (!row || !pkm) {
        return {
            ok: false,
            error: 'Laporan atau Puskesmas tujuan tidak ditemukan.',
        };
    }

    await db
        .update(leptospirosisReports)
        .set({
            assignedPuskesmasId: pkm.id,
            status: 'ASSIGNED',
            assignedAt: new Date(),
            puskesmasReviewedAt: null,
            rejectionReason: null,
            rejectionCategory: null,
            updatedById: actor.userId,
        })
        .where(eq(leptospirosisReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        eventType: 'ASSIGNMENT',
        description: `Didisposisikan ulang ke ${pkm.name}.`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ASSIGNED',
        category: 'ADMINISTRATION',
    });

    await insertNotifications(
        { kind: 'INSTITUTION', institutionId: pkm.id },
        {
            title: 'Disposisi Kasus Leptospirosis',
            message: `Kasus ${row.reportNumber} ditugaskan ke ${pkm.name}.`,
            type: 'LEPTO_ASSIGNMENT',
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
        },
    );
    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'PUSKESMAS',
        institutionId: pkm.id,
        leptoReportId: reportId,
        eventKind: 'LEPTO_ASSIGNMENT',
        message: buildWaLeptoMessage({
            eventKind: 'LEPTO_ASSIGNMENT',
            ...leptoWaIdentity(row),
            sourceFacilityName: row.sourceFacilityName,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function disposeCrossBorderLepto(
    actor: Actor,
    reportId: string,
    notes: string,
    targetCity?: string,
): Promise<LeptoMutationResult> {
    if (!canVerifyLeptoReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    if (row.status !== 'CROSS_BORDER_PENDING') {
        return {
            ok: false,
            error: 'Laporan tidak menunggu disposisi lintas wilayah.',
        };
    }

    const disposed = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: 'ARCHIVED_CROSS_BORDER',
                crossBorderNotes: notes.trim(),
                crossBorderTargetCity:
                    targetCity?.trim() || row.crossBorderTargetCity,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, reportId),
                    eq(leptospirosisReports.status, 'CROSS_BORDER_PENDING'),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Diteruskan resmi ke Dinkes daerah (${targetCity?.trim() || row.crossBorderTargetCity || row.kota || '-'}). Catatan: ${notes.trim()}`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: 'ARCHIVED_CROSS_BORDER',
            category: 'ADMINISTRATION',
        });

        return true;
    });

    if (!disposed) {
        return {
            ok: false,
            error: 'Kasus ini baru saja didisposisi petugas lain. Muat ulang halaman.',
        };
    }

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function verifyLeptoReport(
    actor: Actor,
    input: {
        id: string;
        decision: 'VERIFY' | 'CLOSE' | 'REJECT';
        notes?: string;
    },
): Promise<LeptoMutationResult> {
    if (!canVerifyLeptoReport(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Admin yang berwenang memverifikasi.',
        };
    }
    if (!isValidUuid(input.id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(input.id);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };

    const nextStatus: LeptoReportStatus =
        input.decision === 'VERIFY'
            ? 'VERIFIED'
            : input.decision === 'CLOSE'
              ? 'CLOSED'
              : 'IN_FOLLOW_UP';

    const verified = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: nextStatus,
                verifiedById:
                    input.decision === 'REJECT'
                        ? row.verifiedById
                        : actor.userId,
                verifiedAt:
                    input.decision === 'REJECT' ? row.verifiedAt : new Date(),
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, input.id),
                    eq(leptospirosisReports.status, row.status),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: input.id,
            eventType: 'VERIFICATION',
            description:
                input.decision === 'VERIFY'
                    ? `Hasil PE Leptospirosis terverifikasi Dinkes.${input.notes ? ` Catatan: ${input.notes}` : ''}`
                    : input.decision === 'CLOSE'
                      ? `Kasus Leptospirosis dinyatakan tuntas & ditutup.${input.notes ? ` Catatan: ${input.notes}` : ''}`
                      : `Dikembalikan ke Puskesmas untuk dilengkapi: ${input.notes ?? '-'}`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: nextStatus,
            category: 'VERIFICATION',
        });

        return true;
    });

    if (!verified) {
        return {
            ok: false,
            error: 'Kasus ini baru saja ditindaklanjuti petugas lain. Muat ulang halaman.',
        };
    }

    const waEvent: 'LEPTO_PE_VERIFIED' | 'LEPTO_PE_REJECTED' =
        input.decision === 'REJECT' ? 'LEPTO_PE_REJECTED' : 'LEPTO_PE_VERIFIED';
    if (row.assignedPuskesmasId || row.institutionId) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: row.assignedPuskesmasId ?? row.institutionId,
            },
            {
                title:
                    input.decision === 'REJECT'
                        ? 'Hasil PE Leptospirosis Dikembalikan Dinkes'
                        : 'PE Leptospirosis Terverifikasi Dinkes',
                message: `${row.reportNumber} — ${leptoStatusLabel(nextStatus)}.`,
                type: waEvent,
                entityType: 'LEPTO_REPORT',
                entityId: input.id,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: row.assignedPuskesmasId ?? row.institutionId,
            leptoReportId: input.id,
            eventKind: waEvent,
            message: buildWaLeptoMessage({
                eventKind: waEvent,
                ...leptoWaIdentity(row),
                note: input.notes ?? null,
            }),
        });
    }

    return { ok: true, id: input.id, reportNumber: row.reportNumber };
}

export async function deleteLeptoReport(
    actor: Actor,
    reportId: string,
): Promise<LeptoMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    // Reuse the same predicate as the edit path. Deleting used to check only
    // ownership, so a facility could permanently remove a case that had already
    // been verified or closed by Dinkes — an irreversible loss of a finalized
    // surveillance record that the edit path would have refused to touch.
    if (
        !canEditOrDeleteLeptoReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            reportSourceInstitutionId: row.sourceInstitutionId,
            status: row.status,
        })
    ) {
        return {
            ok: false,
            error: 'Laporan ini tidak dapat dihapus lagi pada status saat ini.',
        };
    }

    await getDb()
        .delete(leptospirosisReports)
        .where(eq(leptospirosisReports.id, reportId));

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        changes: { reportNumber: { from: row.reportNumber, to: null } },
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export type LeptoPeMutationResult =
    { ok: true; id: string } | { ok: false; error: string };

function peValuesFromInput(
    actor: Actor,
    input: LeptoPeInput,
): typeof leptoPeInvestigations.$inferInsert {
    return {
        reportId: input.reportId,
        peDate: parseWibDateOnly(input.peDate) ?? new Date(),
        investigationDate: parseWibDateOnly(input.investigationDate),
        investigatorName: input.investigatorName ?? null,
        officerName: input.officerName,
        officerId: actor.userId,
        officerNip: input.officerNip ?? null,
        repName: input.repName ?? null,
        repOfficeJabatan: input.repOfficeJabatan ?? null,
        repKabKota: input.repKabKota ?? null,
        repProvinsi: input.repProvinsi ?? null,
        noEpid: input.noEpid ?? null,
        peKelurahan: input.peKelurahan ?? null,
        peKecamatan: input.peKecamatan ?? null,
        peKabKota: input.peKabKota ?? null,
        peProvinsi: input.peProvinsi ?? null,
        pePhoneEncrypted: input.pePhone ? encryptPii(input.pePhone) : null,
        symptomValues: input.symptomValues,
        diseaseTimeline: input.diseaseTimeline ?? null,
        peOutcome: input.peOutcome ?? null,
        peOutcomeDate: parseWibDateOnly(input.peOutcomeDate),
        peMedicationDate: parseWibDateOnly(input.peMedicationDate),
        treatedAt: input.treatedAt,
        neighborsSimilarIllness: input.neighborsSimilarIllness ?? null,
        neighborsIllnessWhen: input.neighborsIllnessWhen ?? null,
        floodTwoWeeks: input.floodTwoWeeks ?? null,
        floodDurationText: input.floodDurationText ?? null,
        drainCondition: input.drainCondition ?? null,
        ratsAtHome: input.ratsAtHome ?? null,
        livestockAtHome: input.livestockAtHome ?? null,
        visitedForestField: input.visitedForestField ?? null,
        floodContactCommute: input.floodContactCommute ?? null,
        ratsAtWork: input.ratsAtWork ?? null,
        animalsAtWork: input.animalsAtWork ?? null,
        actCleanDrainApd: input.actCleanDrainApd ?? null,
        actIrrigationApd: input.actIrrigationApd ?? null,
        actFloodContactApd: input.actFloodContactApd ?? null,
        actWashRiver: input.actWashRiver ?? null,
        actBatheRiver: input.actBatheRiver ?? null,
        actMineFishRiver: input.actMineFishRiver ?? null,
        contactRatApd: input.contactRatApd ?? null,
        contactLivestockApd: input.contactLivestockApd ?? null,
        hygieneWashFrequency: input.hygieneWashFrequency ?? null,
        hygieneSoapDisinfectant: input.hygieneSoapDisinfectant ?? null,
        hasSkinWound: input.hasSkinWound ?? null,
        woundCare: input.woundCare ?? null,
        rawFoodStock: input.rawFoodStock ?? null,
        rawFoodStorage: input.rawFoodStorage ?? null,
        readyFoodStorage: input.readyFoodStorage ?? null,
        ratControlDone: input.ratControlDone ?? null,
        ratControlAction: input.ratControlAction ?? null,
        similarCases: input.similarCases,
        specimens: input.specimens,
        contactOfficers: input.contactOfficers,
        investigationTeam: input.investigationTeam,
        klbPopulationAtRisk: input.klbPopulationAtRisk ?? null,
        klbRodentContacts: input.klbRodentContacts ?? null,
        klbFloodMonitored: input.klbFloodMonitored ?? null,
        klbFloodFever: input.klbFloodFever ?? null,
        klbFloodBloodRoutine: input.klbFloodBloodRoutine ?? null,
        klbFloodLeukocytosis: input.klbFloodLeukocytosis ?? null,
        klbFloodSerumTaken: input.klbFloodSerumTaken ?? null,
        klbFloodRdtPositive: input.klbFloodRdtPositive ?? null,
        klbFloodRdtNegative: input.klbFloodRdtNegative ?? null,
        conclusion: input.conclusion ?? null,
        recommendation: input.recommendation ?? null,
    };
}

export async function saveLeptoPe(
    actor: Actor,
    input: LeptoPeInput,
): Promise<LeptoPeMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(input.reportId);
    if (!row)
        return { ok: false, error: 'Laporan Leptospirosis tidak ditemukan.' };
    if (
        !canManageLeptoPe({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            assignedPuskesmasId: row.assignedPuskesmasId,
            reportInstitutionId: row.institutionId,
        })
    ) {
        return {
            ok: false,
            error: 'PE hanya dapat diisi Puskesmas yang ditugaskan.',
        };
    }

    const db = getDb();
    const values = peValuesFromInput(actor, input);
    const [existing] = await db
        .select({ id: leptoPeInvestigations.id })
        .from(leptoPeInvestigations)
        .where(eq(leptoPeInvestigations.reportId, input.reportId))
        .limit(1);

    let peId: string;
    if (existing) {
        const [updated] = await db
            .update(leptoPeInvestigations)
            .set({
                ...values,
                version: sql`${leptoPeInvestigations.version} + 1`,
                updatedAt: new Date(),
            })
            .where(eq(leptoPeInvestigations.id, existing.id))
            .returning({ id: leptoPeInvestigations.id });
        peId = updated.id;
    } else {
        const [created] = await db
            .insert(leptoPeInvestigations)
            .values(values)
            .returning({ id: leptoPeInvestigations.id });
        peId = created.id;
    }

    // Kasus berstatus ASSIGNED/ACCEPTED/IN_FOLLOW_UP naik ke FOLLOW_UP_COMPLETED
    if (['ASSIGNED', 'ACCEPTED', 'IN_FOLLOW_UP'].includes(row.status)) {
        await db
            .update(leptospirosisReports)
            .set({ status: 'FOLLOW_UP_COMPLETED', updatedById: actor.userId })
            .where(eq(leptospirosisReports.id, input.reportId));
    }

    await db.insert(entityHistory).values({
        entityType: 'LEPTO_REPORT',
        entityId: input.reportId,
        eventType: 'FINDINGS_RECORDED',
        description: existing
            ? `Form PE Lampiran 4B diperbarui (${input.officerName}).`
            : `Form PE Lampiran 4B disimpan (${input.officerName}).`,
        performedById: actor.userId,
        category: 'INVESTIGATION',
    });

    await audit({
        actor,
        action: existing ? 'UPDATE' : 'CREATE',
        entityType: 'LEPTO_REPORT',
        entityId: input.reportId,
        changes: { pe: { from: existing ? 'exists' : null, to: 'saved' } },
    });

    if (!existing) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'LEPTO' },
            {
                title: 'PE Leptospirosis selesai dilaporkan',
                message: `PE ${row.reportNumber} (Kel. ${row.kelurahan ?? '-'}) telah disubmit dan menunggu verifikasi Dinkes.`,
                type: 'LEPTO_PE_COMPLETED',
                entityType: 'LEPTO_REPORT',
                entityId: input.reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            leptoReportId: input.reportId,
            eventKind: 'LEPTO_PE_COMPLETED',
            message: buildWaLeptoMessage({
                eventKind: 'LEPTO_PE_COMPLETED',
                ...leptoWaIdentity(row),
                includeReplyInstructions: false,
                statusOrSla: 'Hasil PE selesai — menunggu verifikasi Dinkes',
            }),
        });
    }

    return { ok: true, id: peId };
}

export type LeptoWeeklyRow = {
    id: string;
    institutionId: string;
    institutionName: string | null;
    year: number;
    weekNumber: number;
    reportDate: Date | null;
    entries: Array<Record<string, unknown>>;
    isNil: boolean;
    riskNote: string | null;
    status: string;
    officerName: string | null;
    verifiedAt: Date | null;
    rejectionReason: string | null;
    createdAt: Date;
};

export async function listLeptoWeeklyMonitorings(
    actor: Actor,
    filters: { year?: number; page?: number; perPage?: number } = {},
): Promise<{ rows: LeptoWeeklyRow[]; total: number }> {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const institutionId = scopeToInstitution(actor);
    if (institutionId) {
        conditions.push(
            eq(leptoWeeklyMonitorings.institutionId, institutionId),
        );
    }
    if (filters.year) {
        conditions.push(eq(leptoWeeklyMonitorings.year, filters.year));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const inst = alias(institutions, 'lepto_weekly_inst');
    const page = Math.max(1, filters.page ?? 1);
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                w: leptoWeeklyMonitorings,
                instName: inst.name,
            })
            .from(leptoWeeklyMonitorings)
            .leftJoin(inst, eq(inst.id, leptoWeeklyMonitorings.institutionId))
            .where(whereClause)
            .orderBy(
                desc(leptoWeeklyMonitorings.year),
                desc(leptoWeeklyMonitorings.weekNumber),
            )
            .limit(perPage)
            .offset((page - 1) * perPage),
        db
            .select({ total: count() })
            .from(leptoWeeklyMonitorings)
            .where(whereClause),
    ]);

    return {
        rows: rawRows.map(({ w, instName }) => ({
            id: w.id,
            institutionId: w.institutionId,
            institutionName: instName ?? null,
            year: w.year,
            weekNumber: w.weekNumber,
            reportDate: w.reportDate,
            entries: Array.isArray(w.entries)
                ? (w.entries as Array<Record<string, unknown>>)
                : [],
            isNil: w.isNil,
            riskNote: w.riskNote,
            status: w.status,
            officerName: w.officerName,
            verifiedAt: w.verifiedAt,
            rejectionReason: w.rejectionReason,
            createdAt: w.createdAt,
        })),
        total: Number(totalRow?.total ?? 0),
    };
}

export type LeptoWeeklyDetail = LeptoWeeklyRow & {
    institutionCity: string | null;
    institutionAddress: string | null;
};

export async function getLeptoWeeklyMonitoringById(
    actor: Actor,
    id: string,
): Promise<LeptoWeeklyDetail | null> {
    if (!isValidUuid(id)) return null;
    await ensureDatabaseSchema();
    const db = getDb();
    const [row] = await db
        .select({
            w: leptoWeeklyMonitorings,
            instName: institutions.name,
            instCity: institutions.city,
            instAddress: institutions.address,
        })
        .from(leptoWeeklyMonitorings)
        .leftJoin(
            institutions,
            eq(institutions.id, leptoWeeklyMonitorings.institutionId),
        )
        .where(eq(leptoWeeklyMonitorings.id, id))
        .limit(1);
    if (!row) return null;
    const scopedInstitutionId = scopeToInstitution(actor);
    if (scopedInstitutionId && row.w.institutionId !== scopedInstitutionId) {
        return null;
    }
    return {
        id: row.w.id,
        institutionId: row.w.institutionId,
        institutionName: row.instName ?? null,
        year: row.w.year,
        weekNumber: row.w.weekNumber,
        reportDate: row.w.reportDate,
        entries: Array.isArray(row.w.entries)
            ? (row.w.entries as Array<Record<string, unknown>>)
            : [],
        isNil: row.w.isNil,
        riskNote: row.w.riskNote,
        status: row.w.status,
        officerName: row.w.officerName,
        verifiedAt: row.w.verifiedAt,
        rejectionReason: row.w.rejectionReason,
        createdAt: row.w.createdAt,
        institutionCity: row.instCity ?? null,
        institutionAddress: row.instAddress ?? null,
    };
}

function currentIsoWeek(date = new Date()): {
    year: number;
    weekNumber: number;
} {
    const d = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNumber = Math.ceil(
        ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
    );
    return { year: d.getUTCFullYear(), weekNumber };
}

export async function saveLeptoWeeklyMonitoring(
    actor: Actor,
    input: LeptoWeeklyMonitoringInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    await ensureDatabaseSchema();
    const db = getDb();
    const isCityActor = actor.role === 'DINKES' || actor.role === 'ADMIN';
    let institutionId = scopeToInstitution(actor) ?? actor.institutionId;
    if (!institutionId && isCityActor) {
        institutionId = input.institutionId ?? null;
    }
    if (!institutionId || !isValidUuid(institutionId)) {
        return { ok: false, error: 'Akun belum terhubung ke Puskesmas.' };
    }

    const fallback = currentIsoWeek();
    const year = input.year ?? fallback.year;
    const weekNumber = input.weekNumber ?? fallback.weekNumber;
    const reportDate = parseWibDateOnly(input.reportDate);
    const status =
        input.submitMode === 'DRAFT'
            ? ('DRAFT' as const)
            : ('SUBMITTED' as const);

    const [actorRow] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actor.userId))
        .limit(1);

    const values = {
        institutionId,
        year,
        weekNumber,
        reportDate,
        entries: input.isNil ? [] : input.entries,
        isNil: input.isNil,
        riskNote: input.riskNote ?? null,
        status,
        officerId: actor.userId,
        officerName: actorRow?.name ?? null,
        updatedById: actor.userId,
    };

    const [existing] = await db
        .select({ id: leptoWeeklyMonitorings.id })
        .from(leptoWeeklyMonitorings)
        .where(
            and(
                eq(leptoWeeklyMonitorings.institutionId, institutionId),
                eq(leptoWeeklyMonitorings.year, year),
                eq(leptoWeeklyMonitorings.weekNumber, weekNumber),
            ),
        )
        .limit(1);

    let weeklyId: string;
    if (existing) {
        if (existing.id && actor.role !== 'DINKES' && actor.role !== 'ADMIN') {
            const [cur] = await db
                .select({ status: leptoWeeklyMonitorings.status })
                .from(leptoWeeklyMonitorings)
                .where(eq(leptoWeeklyMonitorings.id, existing.id))
                .limit(1);
            if (cur?.status === 'VERIFIED') {
                return {
                    ok: false,
                    error: 'Laporan minggu ini sudah terverifikasi.',
                };
            }
        }
        const [updated] = await db
            .update(leptoWeeklyMonitorings)
            .set({ ...values, updatedAt: new Date() })
            .where(eq(leptoWeeklyMonitorings.id, existing.id))
            .returning({ id: leptoWeeklyMonitorings.id });
        weeklyId = updated.id;
    } else {
        const [created] = await db
            .insert(leptoWeeklyMonitorings)
            .values({ ...values, createdById: actor.userId })
            .returning({ id: leptoWeeklyMonitorings.id });
        weeklyId = created.id;
    }

    await audit({
        actor,
        action: existing ? 'UPDATE' : 'CREATE',
        entityType: 'LEPTO_REPORT',
        entityId: weeklyId,
        changes: {
            weekly: {
                from: null,
                to: `${year}-W${String(weekNumber).padStart(2, '0')}${input.isNil ? ' (NIHIL)' : ''}`,
            },
        },
    });

    return { ok: true, id: weeklyId };
}

export async function verifyLeptoWeeklyMonitoring(
    actor: Actor,
    input: { id: string; decision: 'VERIFY' | 'REJECT'; notes?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!canVerifyLeptoReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(input.id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();
    const [row] = await db
        .select()
        .from(leptoWeeklyMonitorings)
        .where(eq(leptoWeeklyMonitorings.id, input.id))
        .limit(1);
    if (!row) return { ok: false, error: 'Laporan mingguan tidak ditemukan.' };
    if (row.status === 'VERIFIED') {
        return { ok: false, error: 'Laporan sudah terverifikasi.' };
    }

    await db
        .update(leptoWeeklyMonitorings)
        .set({
            status: input.decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED',
            verifiedById: input.decision === 'VERIFY' ? actor.userId : null,
            verifiedAt: input.decision === 'VERIFY' ? new Date() : null,
            rejectionReason:
                input.decision === 'REJECT' ? (input.notes ?? null) : null,
            updatedById: actor.userId,
        })
        .where(eq(leptoWeeklyMonitorings.id, input.id));

    await audit({
        actor,
        action: 'VERIFY',
        entityType: 'LEPTO_REPORT',
        entityId: input.id,
        changes: {
            weeklyStatus: {
                from: row.status,
                to: input.decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED',
            },
        },
    });

    return { ok: true };
}

export type LeptoRegisterRow = {
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientAge: number;
    patientAgeMonths: number | null;
    patientGender: 'L' | 'P';
    parentOrKKName: string | null;
    occupation: string | null;
    occupationOther: string | null;
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    onsetDate: Date;
    admissionDate: Date | null;
    wardName: string | null;
    outcome: LeptoOutcome;
    outcomeDate: Date | null;
    symptoms: string[];
    labLeukocyte: string | null;
    labPlateletMin: string | null;
    labBilirubin: string | null;
    labSgotSgptMax: string | null;
    labChestXray: string | null;
    labCreatinine: string | null;
    caseClass: LeptoCaseClass;
    isKlbAlert: boolean;
    sourceType: string;
    sourceFacilityName: string | null;
    assignedPuskesmasName: string | null;
    status: LeptoReportStatus;
    hasPe: boolean;
    createdAt: Date;
};

const SYMPTOM_FIELDS: Array<{
    key: keyof typeof leptospirosisReports.$inferSelect;
    label: string;
}> = [
    { key: 'symFever', label: 'Demam Akut' },
    { key: 'symHeadache', label: 'Nyeri Kepala' },
    { key: 'symMyalgia', label: 'Myalgia' },
    { key: 'symMalaise', label: 'Malaise' },
    { key: 'symConjunctivalSuffusion', label: 'Conjunctival Suffusion' },
    { key: 'symCalfPain', label: 'Nyeri Betis' },
    { key: 'symJaundice', label: 'Ikterik' },
    { key: 'symCoughBlood', label: 'Batuk ± Darah' },
    { key: 'symHemorrhage', label: 'Manifestasi Pendarahan' },
    { key: 'symAnuriaAlogoria', label: 'Anuria-Alogoria' },
    { key: 'symArrhythmia', label: 'Aritmia Jantung' },
    { key: 'symRenalFailure', label: 'Gagal Ginjal' },
];

export async function listLeptoRegisterRows(
    actor: Actor,
    limit = 2000,
): Promise<LeptoRegisterRow[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    const assignedInst = alias(institutions, 'lepto_reg_pkm');

    const rows = await db
        .select({
            r: leptospirosisReports,
            pkmName: assignedInst.name,
            hasPe: sql<boolean>`exists (select 1 from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id})`,
        })
        .from(leptospirosisReports)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
        )
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(leptospirosisReports.onsetDate))
        .limit(Math.min(5000, Math.max(1, limit)));

    return rows.map(({ r, pkmName, hasPe }) => ({
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptOrDash(r.patientNameEncrypted) || '-',
        patientNik: r.patientNikEncrypted
            ? decryptOrDash(r.patientNikEncrypted) || null
            : null,
        patientAge: r.patientAge,
        patientAgeMonths: r.patientAgeMonths,
        patientGender: r.patientGender,
        parentOrKKName: r.parentOrKKName,
        occupation: r.occupation,
        occupationOther: r.occupationOther,
        patientAddress: decryptOrDash(r.patientAddressEncrypted) || '-',
        kelurahan: r.kelurahan,
        kecamatan: r.kecamatan,
        kota: r.kota,
        provinsi: r.provinsi,
        onsetDate: r.onsetDate,
        admissionDate: r.admissionDate,
        wardName: r.wardName,
        outcome: r.outcome,
        outcomeDate: r.outcomeDate,
        symptoms: SYMPTOM_FIELDS.filter((f) => Boolean(r[f.key])).map(
            (f) => f.label,
        ),
        labLeukocyte: r.labLeukocyte,
        labPlateletMin: r.labPlateletMin,
        labBilirubin: r.labBilirubin,
        labSgotSgptMax: r.labSgotSgptMax,
        labChestXray: r.labChestXray,
        labCreatinine: r.labCreatinine,
        caseClass: r.caseClass,
        isKlbAlert: r.isKlbAlert,
        sourceType: r.sourceType,
        sourceFacilityName: r.sourceFacilityName,
        assignedPuskesmasName: pkmName ?? null,
        status: r.status,
        hasPe: Boolean(hasPe),
        createdAt: r.createdAt,
    }));
}
