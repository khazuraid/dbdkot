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
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    entityHistory,
    institutions,
    leptoPeInvestigations,
    leptospirosisReports,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { encryptPii } from '@/lib/crypto';
import { escapeLike, isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { parseWibDateOnly } from './form-contracts';
import type { LeptoPeInput } from './lepto-contracts';
import {
    canManageLeptoPe,
    type LeptoCaseClass,
    type LeptoOutcome,
    type LeptoReportStatus,
} from './lepto-labels';
import {
    decryptOrDash,
    leptoTenantScopeSql,
    leptoWaIdentity,
    loadLeptoRow,
} from './lepto-shared';
import { enqueueWaSafe, insertNotifications } from './notify';
import { buildWaLeptoMessage } from './wa-templates';

export type LeptoPeMutationResult =
    | { ok: true; id: string }
    | { ok: false; error: string };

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
        readyFoodStorage: rowOrNull(input.readyFoodStorage),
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

function rowOrNull<T>(v: T | undefined): T | null {
    return v ?? null;
}

/**
 * Atomic upsert of PE Leptospirosis + report status promotion + history row.
 * Uses `onConflictDoUpdate` on `report_id` so double-clicks cannot trigger 23505.
 */
export async function saveLeptoPe(
    actor: Actor,
    input: LeptoPeInput,
): Promise<LeptoPeMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(input.reportId);
    if (!row) {
        return { ok: false, error: 'Laporan Leptospirosis tidak ditemukan.' };
    }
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
    const updateFields = { ...values };
    delete (updateFields as { reportId?: string }).reportId;

    const { peId, isNew } = await db.transaction(async (tx) => {
        const [saved] = await tx
            .insert(leptoPeInvestigations)
            .values(values)
            .onConflictDoUpdate({
                target: leptoPeInvestigations.reportId,
                set: {
                    ...updateFields,
                    version: sql`${leptoPeInvestigations.version} + 1`,
                    updatedAt: new Date(),
                },
            })
            .returning({
                id: leptoPeInvestigations.id,
                version: leptoPeInvestigations.version,
            });

        const newlyCreated = saved.version === 1;

        if (['ASSIGNED', 'ACCEPTED', 'IN_FOLLOW_UP'].includes(row.status)) {
            await tx
                .update(leptospirosisReports)
                .set({
                    status: 'FOLLOW_UP_COMPLETED',
                    updatedById: actor.userId,
                })
                .where(
                    and(
                        eq(leptospirosisReports.id, input.reportId),
                        inArray(leptospirosisReports.status, [
                            'ASSIGNED',
                            'ACCEPTED',
                            'IN_FOLLOW_UP',
                        ]),
                    ),
                );
        }

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: input.reportId,
            eventType: 'FINDINGS_RECORDED',
            description: newlyCreated
                ? `Form PE Leptospirosis disimpan (${input.officerName}).`
                : `Form PE Leptospirosis diperbarui (${input.officerName}).`,
            performedById: actor.userId,
            category: 'INVESTIGATION',
        });

        return { peId: saved.id, isNew: newlyCreated };
    });

    await audit({
        actor,
        action: isNew ? 'CREATE' : 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: input.reportId,
        changes: { pe: { from: isNew ? null : 'exists', to: 'saved' } },
    });

    if (isNew) {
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

export type LeptoPeSummary = {
    totalPe: number;
    verifiedCount: number;
    pendingVerificationCount: number;
    activeTasksCount: number;
};

export async function getLeptoPeSummary(actor: Actor): Promise<LeptoPeSummary> {
    await ensureDatabaseSchema();
    const db = getDb();
    const scope = leptoTenantScopeSql(actor);

    const [peStats] = await db
        .select({
            totalPe: count(),
            verifiedCount:
                sql<number>`count(*) filter (where ${leptospirosisReports.status} in ('VERIFIED', 'CLOSED'))`.mapWith(
                    Number,
                ),
        })
        .from(leptoPeInvestigations)
        .innerJoin(
            leptospirosisReports,
            eq(leptospirosisReports.id, leptoPeInvestigations.reportId),
        )
        .where(scope ?? undefined);

    const pendingWhere = scope
        ? and(scope, eq(leptospirosisReports.status, 'FOLLOW_UP_COMPLETED'))
        : eq(leptospirosisReports.status, 'FOLLOW_UP_COMPLETED');

    const taskWhere = buildPeTaskWhere(actor);

    const [[pendingRow], [taskRow]] = await Promise.all([
        db
            .select({ total: count() })
            .from(leptospirosisReports)
            .where(pendingWhere),
        db
            .select({ total: count() })
            .from(leptospirosisReports)
            .where(taskWhere),
    ]);

    return {
        totalPe: Number(peStats?.totalPe ?? 0),
        verifiedCount: Number(peStats?.verifiedCount ?? 0),
        pendingVerificationCount: Number(pendingRow?.total ?? 0),
        activeTasksCount: Number(taskRow?.total ?? 0),
    };
}

function buildPeTaskWhere(actor: Actor): SQL {
    const statusClause = inArray(leptospirosisReports.status, [
        'ASSIGNED',
        'ACCEPTED',
        'IN_FOLLOW_UP',
    ]);
    const institutionId = scopeToInstitution(actor);
    if (!institutionId || actor.role === 'ADMIN' || actor.role === 'DINKES') {
        return statusClause;
    }
    if (actor.role === 'PUSKESMAS') {
        return and(
            statusClause,
            or(
                eq(leptospirosisReports.assignedPuskesmasId, institutionId),
                and(
                    sql`${leptospirosisReports.assignedPuskesmasId} is null`,
                    eq(leptospirosisReports.institutionId, institutionId),
                ),
            ),
        )!;
    }
    const scope = leptoTenantScopeSql(actor);
    return scope ? and(statusClause, scope)! : statusClause;
}

export type LeptoPeListRow = {
    id: string;
    reportId: string;
    reportNumber: string;
    patientName: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    kelurahan: string | null;
    kecamatan: string | null;
    onsetDate: Date;
    peDate: Date;
    officerName: string;
    noEpid: string | null;
    floodTwoWeeks: string | null;
    ratsAtHome: string | null;
    specimensCount: number;
    caseClass: LeptoCaseClass;
    isKlbAlert: boolean;
    reportStatus: LeptoReportStatus;
    institutionId: string;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    updatedAt: Date;
};

export async function listLeptoPeRecords(
    actor: Actor,
    filters: {
        q?: string;
        status?: string;
        page?: number;
        perPage?: number;
    } = {},
): Promise<{
    rows: LeptoPeListRow[];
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
    if (filters.status) {
        conditions.push(
            eq(
                leptospirosisReports.status,
                filters.status as LeptoReportStatus,
            ),
        );
    }
    if (filters.q?.trim()) {
        const q = `%${escapeLike(filters.q.trim())}%`;
        conditions.push(
            sql`(${leptospirosisReports.reportNumber} ilike ${q}
                or ${leptospirosisReports.kelurahan} ilike ${q}
                or ${leptospirosisReports.kecamatan} ilike ${q}
                or ${leptoPeInvestigations.officerName} ilike ${q}
                or ${leptoPeInvestigations.noEpid} ilike ${q})`,
        );
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const assignedInst = alias(institutions, 'lepto_pe_list_pkm');

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                id: leptoPeInvestigations.id,
                reportId: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                patientNameEncrypted: leptospirosisReports.patientNameEncrypted,
                patientAge: leptospirosisReports.patientAge,
                patientGender: leptospirosisReports.patientGender,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                onsetDate: leptospirosisReports.onsetDate,
                peDate: leptoPeInvestigations.peDate,
                officerName: leptoPeInvestigations.officerName,
                noEpid: leptoPeInvestigations.noEpid,
                floodTwoWeeks: leptoPeInvestigations.floodTwoWeeks,
                ratsAtHome: leptoPeInvestigations.ratsAtHome,
                specimens: leptoPeInvestigations.specimens,
                caseClass: leptospirosisReports.caseClass,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                reportStatus: leptospirosisReports.status,
                institutionId: leptospirosisReports.institutionId,
                assignedPuskesmasId: leptospirosisReports.assignedPuskesmasId,
                assignedPuskesmasName: assignedInst.name,
                updatedAt: leptoPeInvestigations.updatedAt,
            })
            .from(leptoPeInvestigations)
            .innerJoin(
                leptospirosisReports,
                eq(leptospirosisReports.id, leptoPeInvestigations.reportId),
            )
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
            )
            .where(whereClause)
            .orderBy(desc(leptoPeInvestigations.updatedAt))
            .limit(perPage)
            .offset((page - 1) * perPage),
        db
            .select({ total: count() })
            .from(leptoPeInvestigations)
            .innerJoin(
                leptospirosisReports,
                eq(leptospirosisReports.id, leptoPeInvestigations.reportId),
            )
            .where(whereClause),
    ]);

    return {
        rows: rawRows.map((r) => ({
            id: r.id,
            reportId: r.reportId,
            reportNumber: r.reportNumber,
            patientName: decryptOrDash(r.patientNameEncrypted) || '-',
            patientAge: r.patientAge,
            patientGender: r.patientGender,
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            onsetDate: r.onsetDate,
            peDate: r.peDate,
            officerName: r.officerName,
            noEpid: r.noEpid,
            floodTwoWeeks: r.floodTwoWeeks,
            ratsAtHome: r.ratsAtHome,
            specimensCount: Array.isArray(r.specimens) ? r.specimens.length : 0,
            caseClass: r.caseClass,
            isKlbAlert: r.isKlbAlert,
            reportStatus: r.reportStatus,
            institutionId: r.institutionId,
            assignedPuskesmasId: r.assignedPuskesmasId,
            assignedPuskesmasName: r.assignedPuskesmasName ?? null,
            updatedAt: r.updatedAt,
        })),
        total: Number(totalRow?.total ?? 0),
        page,
        perPage,
    };
}

export type LeptoPeTaskRow = {
    id: string;
    reportNumber: string;
    patientName: string;
    kelurahan: string | null;
    kecamatan: string | null;
    onsetDate: Date;
    assignedAt: Date | null;
    caseClass: LeptoCaseClass;
    outcome: LeptoOutcome;
    isKlbAlert: boolean;
    status: LeptoReportStatus;
    assignedPuskesmasName: string | null;
    hasPe: boolean;
};

export async function listLeptoPeTasks(
    actor: Actor,
    page = 1,
    perPage = 25,
): Promise<{
    rows: LeptoPeTaskRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    await ensureDatabaseSchema();
    const db = getDb();
    const safePage = Math.max(1, page);
    const safePerPage = Math.min(100, Math.max(1, perPage));
    const whereClause = buildPeTaskWhere(actor);
    const assignedInst = alias(institutions, 'lepto_task_pkm');

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                id: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                patientNameEncrypted: leptospirosisReports.patientNameEncrypted,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                onsetDate: leptospirosisReports.onsetDate,
                assignedAt: leptospirosisReports.assignedAt,
                caseClass: leptospirosisReports.caseClass,
                outcome: leptospirosisReports.outcome,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                status: leptospirosisReports.status,
                assignedPuskesmasName: assignedInst.name,
                hasPe: sql<boolean>`exists (select 1 from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id})`,
            })
            .from(leptospirosisReports)
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
            )
            .where(whereClause)
            .orderBy(
                desc(leptospirosisReports.isKlbAlert),
                asc(leptospirosisReports.onsetDate),
            )
            .limit(safePerPage)
            .offset((safePage - 1) * safePerPage),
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
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            onsetDate: r.onsetDate,
            assignedAt: r.assignedAt,
            caseClass: r.caseClass,
            outcome: r.outcome,
            isKlbAlert: r.isKlbAlert,
            status: r.status,
            assignedPuskesmasName: r.assignedPuskesmasName ?? null,
            hasPe: Boolean(r.hasPe),
        })),
        total: Number(totalRow?.total ?? 0),
        page: safePage,
        perPage: safePerPage,
    };
}

export type LeptoPendingVerificationRow = {
    id: string;
    reportNumber: string;
    patientName: string;
    kelurahan: string | null;
    kecamatan: string | null;
    caseClass: LeptoCaseClass;
    isKlbAlert: boolean;
    puskesmasName: string | null;
    peId: string | null;
    peDate: Date | null;
    officerName: string | null;
    floodTwoWeeks: string | null;
    ratsAtHome: string | null;
    specimensCount: number;
    conclusion: string | null;
    updatedAt: Date;
};

export async function listLeptoPendingVerifications(
    actor: Actor,
    page = 1,
    perPage = 25,
): Promise<{
    rows: LeptoPendingVerificationRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    await ensureDatabaseSchema();
    const db = getDb();
    const safePage = Math.max(1, page);
    const safePerPage = Math.min(100, Math.max(1, perPage));
    const scope = leptoTenantScopeSql(actor);
    const whereClause = scope
        ? and(scope, eq(leptospirosisReports.status, 'FOLLOW_UP_COMPLETED'))
        : eq(leptospirosisReports.status, 'FOLLOW_UP_COMPLETED');
    const assignedInst = alias(institutions, 'lepto_ver_pkm');

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                id: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                patientNameEncrypted: leptospirosisReports.patientNameEncrypted,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                caseClass: leptospirosisReports.caseClass,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                puskesmasName: assignedInst.name,
                peId: leptoPeInvestigations.id,
                peDate: leptoPeInvestigations.peDate,
                officerName: leptoPeInvestigations.officerName,
                floodTwoWeeks: leptoPeInvestigations.floodTwoWeeks,
                ratsAtHome: leptoPeInvestigations.ratsAtHome,
                specimens: leptoPeInvestigations.specimens,
                conclusion: leptoPeInvestigations.conclusion,
                updatedAt: leptospirosisReports.updatedAt,
            })
            .from(leptospirosisReports)
            .leftJoin(
                leptoPeInvestigations,
                eq(leptoPeInvestigations.reportId, leptospirosisReports.id),
            )
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
            )
            .where(whereClause)
            .orderBy(desc(leptospirosisReports.updatedAt))
            .limit(safePerPage)
            .offset((safePage - 1) * safePerPage),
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
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            caseClass: r.caseClass,
            isKlbAlert: r.isKlbAlert,
            puskesmasName: r.puskesmasName ?? null,
            peId: r.peId ?? null,
            peDate: r.peDate ?? null,
            officerName: r.officerName ?? null,
            floodTwoWeeks: r.floodTwoWeeks ?? null,
            ratsAtHome: r.ratsAtHome ?? null,
            specimensCount: Array.isArray(r.specimens) ? r.specimens.length : 0,
            conclusion: r.conclusion ?? null,
            updatedAt: r.updatedAt,
        })),
        total: Number(totalRow?.total ?? 0),
        page: safePage,
        perPage: safePerPage,
    };
}
