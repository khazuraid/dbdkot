import {
    and,
    asc,
    count,
    desc,
    eq,
    inArray,
    notInArray,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, type DB } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    auditLogs,
    entityHistory,
    institutions,
    leptoPeInvestigations,
    leptospirosisReports,
    users,
    waDispatches,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { encryptPii, hashPii } from '@/lib/crypto';
import { escapeLike, isValidUuid, maskPhone } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { extractWaErrorSummary } from '@/lib/whatsapp';
import { buildLeptoHandlingHistory } from './case-history';
import { triggerAutoCrossBorderReferral } from './cross-border-referral';
import { findPuskesmasByKelurahan } from './assignment';
import {
    calculateAgeFromBirthDate,
    normalizeRtRw,
    parseWibDateOnly,
} from './form-contracts';
import { resolveRevisedDomicileMutation } from './revised-domicile';
import {
    appendReasonWithRevision,
    type RevisedDomicileInput,
} from './revised-domicile-contracts';
import type { CreateLeptoReportInput } from './lepto-contracts';
import {
    canEditOrDeleteLeptoReport,
    canVerifyLeptoReport,
    LEPTO_NEED_ACTION_STATUSES,
    type LeptoCaseClass,
    type LeptoOutcome,
    type LeptoReportStatus,
    leptoStatusLabel,
} from './lepto-labels';
import {
    decryptOrDash,
    dispatchLeptoSubmissionSideEffects,
    isUniqueViolation,
    type LeptoListFilters,
    type LeptoListRow,
    type LeptoMutationResult,
    type LeptoReportDetail,
    leptoTenantScopeSql,
    leptoWaIdentity,
    loadLeptoRow,
    mapPeRow,
} from './lepto-shared';
import { ensureDinkesInstitution } from './master';
import { enqueueWaSafe, insertNotifications } from './notify';
import { isCityCrossBorder } from './report-create';
import { buildWaLeptoMessage } from './wa-templates';

export {
    type LeptoListFilters,
    type LeptoListRow,
    type LeptoMutationResult,
    type LeptoPeRecord,
    type LeptoReportDetail,
    leptoTenantScopeSql,
} from './lepto-shared';
export {
    getLeptoPeSummary,
    type LeptoPeListRow,
    type LeptoPeMutationResult,
    type LeptoPeSummary,
    type LeptoPeTaskRow,
    type LeptoPendingVerificationRow,
    listLeptoPeRecords,
    listLeptoPeTasks,
    listLeptoPendingVerifications,
    saveLeptoPe,
} from './lepto-pe';
export {
    getLeptoWeeklyMonitoringById,
    type LeptoWeeklyDetail,
    type LeptoWeeklyRow,
    listLeptoWeeklyMonitorings,
    saveLeptoWeeklyMonitoring,
    verifyLeptoWeeklyMonitoring,
} from './lepto-weekly';

const LEPTO_NUMBER_ATTEMPTS = 5;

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

export async function getLeptoReportDetail(
    actor: Actor,
    id: string,
    options: { includeHistory?: boolean } = {},
): Promise<LeptoReportDetail | null> {
    if (!isValidUuid(id)) return null;
    await ensureDatabaseSchema();
    const db = getDb();
    const includeHistory = options.includeHistory !== false;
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
    const [peRows, historyRows, auditRows, waRows] = await Promise.all([
        db
            .select()
            .from(leptoPeInvestigations)
            .where(eq(leptoPeInvestigations.reportId, id))
            .limit(1),
        includeHistory
            ? db
                  .select({
                      id: entityHistory.id,
                      eventType: entityHistory.eventType,
                      description: entityHistory.description,
                      performedByName: users.name,
                      actorRole: users.role,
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
                  .limit(40)
            : Promise.resolve([]),
        includeHistory
            ? db
                  .select({
                      id: auditLogs.id,
                      action: auditLogs.action,
                      entityType: auditLogs.entityType,
                      actorName: users.name,
                      actorRole: users.role,
                      changes: auditLogs.changes,
                      createdAt: auditLogs.createdAt,
                  })
                  .from(auditLogs)
                  .leftJoin(users, eq(users.id, auditLogs.userId))
                  .where(
                      and(
                          eq(auditLogs.entityType, 'LEPTO_REPORT'),
                          eq(auditLogs.entityId, id),
                      ),
                  )
                  .orderBy(desc(auditLogs.createdAt))
                  .limit(50)
            : Promise.resolve([]),
        includeHistory
            ? db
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
                  .where(eq(waDispatches.leptoReportId, id))
                  .orderBy(desc(waDispatches.createdAt))
                  .limit(30)
            : Promise.resolve([]),
    ]);

    const handlingHistory = buildLeptoHandlingHistory({
        auditRows,
        entityHistoryRows: historyRows.map((h) => ({
            id: h.id,
            eventType: h.eventType,
            description: h.description,
            actorName: h.performedByName,
            actorRole: h.actorRole,
            createdAt: h.createdAt,
        })),
        fallback: {
            reportNumber: r.reportNumber,
            createdAt: r.createdAt,
            acceptedAt: r.acceptedAt,
            peDate: peRows[0]?.peDate ?? null,
            verifiedAt: r.verifiedAt,
        },
    });

    const mappedWaDispatches = waRows.map((w) => ({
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

    return {
        id: r.id,
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptOrDash(r.patientNameEncrypted) || '-',
        patientNik: r.patientNikEncrypted
            ? decryptOrDash(r.patientNikEncrypted) || null
            : null,
        patientBirthDate: r.patientBirthDate,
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
        handlingHistory,
        waDispatches: mappedWaDispatches,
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

async function resolveAssignedZoonosisOfficerId(
    puskesmasId: string,
): Promise<string | null> {
    const [officer] = await getDb()
        .select({ id: users.id })
        .from(users)
        .where(
            and(
                eq(users.institutionId, puskesmasId),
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
    return officer?.id ?? null;
}

function resolveLeptoAge(
    birthDate: Date | null,
    fallbackAge?: number,
    fallbackMonths?: number | null,
): { patientAge: number; patientAgeMonths: number | null } {
    if (birthDate) {
        const { years, months } = calculateAgeFromBirthDate(birthDate);
        const ageMonths =
            years === 0 ? months : years < 5 && months > 0 ? months : null;
        return { patientAge: years, patientAgeMonths: ageMonths };
    }
    return {
        patientAge: fallbackAge ?? 0,
        patientAgeMonths: fallbackMonths ?? null,
    };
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
            assignedToId = await resolveAssignedZoonosisOfficerId(
                matchedPuskesmas.id,
            );
        }
    }

    const patientBirthDate = parseWibDateOnly(input.patientBirthDate);
    const { patientAge, patientAgeMonths } = resolveLeptoAge(
        patientBirthDate,
        input.patientAge,
        input.patientAgeMonths,
    );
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
        patientBirthDate,
        patientAge,
        patientAgeMonths,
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

    const onsetDate =
        parseWibDateOnly(input.onsetDate) ?? new Date(input.onsetDate);
    if (Number.isNaN(onsetDate.getTime())) {
        return { ok: false, error: 'Tanggal mulai sakit tidak valid.' };
    }

    // Preserve fields omitted (`undefined`) by callers that don't expose them.
    const nextMedicalRecordNumber =
        input.medicalRecordNumber !== undefined
            ? (input.medicalRecordNumber ?? null)
            : row.medicalRecordNumber;
    const nextRt =
        input.rt !== undefined ? (normalizeRtRw(input.rt) ?? null) : row.rt;
    const nextRw =
        input.rw !== undefined ? (normalizeRtRw(input.rw) ?? null) : row.rw;
    const nextLatitude =
        input.latitude !== undefined ? (input.latitude ?? null) : row.latitude;
    const nextLongitude =
        input.longitude !== undefined
            ? (input.longitude ?? null)
            : row.longitude;

    const parsedBirthDate = parseWibDateOnly(input.patientBirthDate);
    const nextBirthDate =
        input.patientBirthDate !== undefined
            ? parsedBirthDate
            : row.patientBirthDate;
    const { patientAge: nextAge, patientAgeMonths: nextAgeMonths } =
        resolveLeptoAge(
            nextBirthDate,
            input.patientAge ?? row.patientAge,
            input.patientAgeMonths !== undefined
                ? input.patientAgeMonths
                : row.patientAgeMonths,
        );

    await db.transaction(async (tx) => {
        await tx
            .update(leptospirosisReports)
            .set({
                medicalRecordNumber: nextMedicalRecordNumber,
                patientNameEncrypted: encryptPii(input.patientName),
                patientNikEncrypted: input.patientNik
                    ? encryptPii(input.patientNik)
                    : null,
                patientNikHash: input.patientNik
                    ? hashPii(input.patientNik)
                    : null,
                patientBirthDate: nextBirthDate,
                patientAge: nextAge,
                patientAgeMonths: nextAgeMonths,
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
                rt: nextRt,
                rw: nextRw,
                latitude: nextLatitude,
                longitude: nextLongitude,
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
    const isPuskesmasSelf =
        actor.role === 'PUSKESMAS' &&
        (!matchedPuskesmas || matchedPuskesmas.id === row.institutionId);

    let nextStatus: LeptoReportStatus = 'SUBMITTED';
    let assignedPuskesmasId = row.assignedPuskesmasId;
    let assignedToId = row.assignedToId;
    if (crossBorder) {
        nextStatus = 'CROSS_BORDER_PENDING';
    } else if (isPuskesmasSelf) {
        assignedPuskesmasId = row.institutionId;
        assignedToId = actor.userId;
        nextStatus = 'ACCEPTED';
    } else if (matchedPuskesmas) {
        assignedPuskesmasId = matchedPuskesmas.id;
        nextStatus = 'ASSIGNED';
        assignedToId = await resolveAssignedZoonosisOfficerId(
            matchedPuskesmas.id,
        );
    }

    const now = new Date();
    const submitted = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: nextStatus,
                assignedPuskesmasId,
                assignedToId,
                assignedAt: assignedPuskesmasId ? now : row.assignedAt,
                acceptedAt: nextStatus === 'ACCEPTED' ? now : null,
                crossBorderTargetCity: crossBorder ? row.kota : null,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, reportId),
                    eq(leptospirosisReports.status, 'DRAFT'),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Draf laporan ${row.reportNumber} dikirim.`,
            performedById: actor.userId,
            previousValue: 'DRAFT',
            newValue: nextStatus,
            category: 'STATUS',
        });

        return true;
    });

    if (!submitted) {
        return {
            ok: false,
            error: 'Draf sudah dikirim atau diubah petugas lain. Muat ulang halaman.',
        };
    }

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
    revisedDomicile?: RevisedDomicileInput,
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

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptOrDash(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        revisedResolution = res;
    }

    const isCrossBorderRevision = revisedResolution?.scope === 'LUAR_WILAYAH';
    const nextStatus: LeptoReportStatus = isCrossBorderRevision
        ? 'CROSS_BORDER_PENDING'
        : 'PUSKESMAS_REJECTED';
    const effectiveReason = revisedResolution
        ? appendReasonWithRevision(
              reason.trim(),
              revisedResolution.summaryNote,
              500,
          )
        : reason.trim();

    const rejected = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: nextStatus,
                puskesmasReviewedAt: new Date(),
                rejectionReason: effectiveReason,
                rejectionCategory: category,
                rejectedBy: actor.userId,
                updatedById: actor.userId,
                ...(revisedResolution
                    ? {
                          ...revisedResolution.domicileColumns,
                          ...(isCrossBorderRevision
                              ? {
                                    assignedPuskesmasId: null,
                                    assignedToId: null,
                                }
                              : {}),
                      }
                    : {}),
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
            eventType: revisedResolution ? 'CORRECTION' : 'STATUS_CHANGE',
            description: revisedResolution
                ? `${revisedResolution.summaryNote} · Alasan: ${reason.trim()}`
                : `Kasus Leptospirosis dikembalikan Puskesmas: ${reason.trim()}`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: nextStatus,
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

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        changes: {
            status: { from: row.status, to: nextStatus },
            rejectionCategory: { from: row.rejectionCategory, to: category },
            rejectionReason: {
                from: row.rejectionReason,
                to: effectiveReason,
            },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    const updatedRow = revisedResolution
        ? {
              ...row,
              kelurahan: revisedResolution.nextDomicile.kelurahan,
              kecamatan: revisedResolution.nextDomicile.kecamatan,
              kota: revisedResolution.nextDomicile.kota,
              rt: revisedResolution.nextDomicile.rt,
              rw: revisedResolution.nextDomicile.rw,
          }
        : row;

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'LEPTO' },
        {
            title: isCrossBorderRevision
                ? 'Kasus Leptospirosis Dialihkan ke Lintas Wilayah'
                : 'Kasus Leptospirosis Dikembalikan Puskesmas',
            message: `${row.reportNumber} dikembalikan: ${effectiveReason}`,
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
            ...leptoWaIdentity(updatedRow),
            note: effectiveReason,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function reassignLeptoReport(
    actor: Actor,
    reportId: string,
    puskesmasId: string,
    revisedDomicile?: RevisedDomicileInput,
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

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptOrDash(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.scope !== 'DALAM_KOTA') {
            return {
                ok: false,
                error: 'Alamat revisian untuk disposisi Puskesmas harus bertipe Dalam Kota.',
            };
        }
        revisedResolution = res;
    }

    await db.transaction(async (tx) => {
        await tx
            .update(leptospirosisReports)
            .set({
                ...(revisedResolution ? revisedResolution.domicileColumns : {}),
                assignedPuskesmasId: pkm.id,
                status: 'ASSIGNED',
                assignedAt: new Date(),
                puskesmasReviewedAt: null,
                rejectionReason: null,
                rejectionCategory: null,
                updatedById: actor.userId,
            })
            .where(eq(leptospirosisReports.id, reportId));

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: revisedResolution ? 'CORRECTION' : 'ASSIGNMENT',
            description: revisedResolution
                ? `${revisedResolution.summaryNote} · Didisposisikan ulang ke ${pkm.name}.`
                : `Didisposisikan ulang ke ${pkm.name}.`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: 'ASSIGNED',
            category: 'ADMINISTRATION',
        });
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        changes: {
            assignedPuskesmasId: { from: row.assignedPuskesmasId, to: pkm.id },
            status: { from: row.status, to: 'ASSIGNED' },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    const updatedRow = revisedResolution
        ? {
              ...row,
              kelurahan: revisedResolution.nextDomicile.kelurahan,
              kecamatan: revisedResolution.nextDomicile.kecamatan,
              kota: revisedResolution.nextDomicile.kota,
              rt: revisedResolution.nextDomicile.rt,
              rw: revisedResolution.nextDomicile.rw,
          }
        : row;

    await insertNotifications(
        { kind: 'INSTITUTION', institutionId: pkm.id, program: 'LEPTO' },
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
            ...leptoWaIdentity(updatedRow),
            sourceFacilityName: row.sourceFacilityName,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

const LEPTO_CROSS_BORDER_DISPOSABLE_STATUSES: LeptoReportStatus[] = [
    'CROSS_BORDER_PENDING',
    'PUSKESMAS_REJECTED',
    'SUBMITTED',
];

export async function disposeCrossBorderLepto(
    actor: Actor,
    reportId: string,
    notes: string,
    targetCity?: string,
    revisedDomicile?: RevisedDomicileInput,
): Promise<LeptoMutationResult> {
    if (!canVerifyLeptoReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const row = await loadLeptoRow(reportId);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };
    if (!LEPTO_CROSS_BORDER_DISPOSABLE_STATUSES.includes(row.status)) {
        return {
            ok: false,
            error: 'Laporan tidak dapat diteruskan sebagai lintas wilayah pada status ini.',
        };
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptOrDash(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.scope !== 'LUAR_WILAYAH') {
            return {
                ok: false,
                error: 'Alamat revisian disposisi lintas wilayah harus bertipe Luar Wilayah.',
            };
        }
        revisedResolution = res;
    }

    const effectiveCity =
        revisedResolution?.nextDomicile.kota ||
        targetCity?.trim() ||
        row.crossBorderTargetCity ||
        row.kota;
    const effectiveNotes = revisedResolution
        ? appendReasonWithRevision(
              notes.trim(),
              revisedResolution.summaryNote,
              500,
          )
        : notes.trim();

    const disposed = await getDb().transaction(async (tx) => {
        const updated = await tx
            .update(leptospirosisReports)
            .set({
                status: 'ARCHIVED_CROSS_BORDER',
                assignedPuskesmasId: null,
                assignedToId: null,
                ...(revisedResolution ? revisedResolution.domicileColumns : {}),
                crossBorderNotes: effectiveNotes,
                crossBorderTargetCity: effectiveCity,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(leptospirosisReports.id, reportId),
                    inArray(
                        leptospirosisReports.status,
                        LEPTO_CROSS_BORDER_DISPOSABLE_STATUSES,
                    ),
                ),
            )
            .returning({ id: leptospirosisReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'LEPTO_REPORT',
            entityId: reportId,
            eventType: revisedResolution ? 'CORRECTION' : 'STATUS_CHANGE',
            description: revisedResolution
                ? `${revisedResolution.summaryNote} · Diteruskan resmi ke Dinkes daerah (${effectiveCity || '-'}). Catatan: ${notes.trim()}`
                : `Diteruskan resmi ke Dinkes daerah (${effectiveCity || '-'}). Catatan: ${notes.trim()}`,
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

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'LEPTO_REPORT',
        entityId: reportId,
        changes: {
            status: { from: row.status, to: 'ARCHIVED_CROSS_BORDER' },
            crossBorderTargetCity: {
                from: row.crossBorderTargetCity,
                to: effectiveCity,
            },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    let crossBorderReferral = null;
    try {
        crossBorderReferral = await triggerAutoCrossBorderReferral(actor, {
            program: 'LEPTO',
            reportId,
            reportNumber: row.reportNumber,
            targetCity: effectiveCity,
            dispositionNotes: effectiveNotes,
        });
    } catch (err) {
        console.error(
            '[disposeCrossBorderLepto] auto referral dispatch failed:',
            err,
        );
    }

    return {
        ok: true,
        id: reportId,
        reportNumber: row.reportNumber,
        crossBorderReferral,
    };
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
    const targetInstitutionId = row.assignedPuskesmasId ?? row.institutionId;
    let targetWaRole: 'PUSKESMAS' | 'RUMAH_SAKIT' | null =
        row.assignedPuskesmasId ? 'PUSKESMAS' : null;
    if (!targetWaRole && targetInstitutionId) {
        const [inst] = await getDb()
            .select({ type: institutions.type })
            .from(institutions)
            .where(eq(institutions.id, targetInstitutionId))
            .limit(1);
        if (inst?.type !== 'DINAS_KESEHATAN') {
            targetWaRole =
                inst?.type === 'PUSKESMAS' ? 'PUSKESMAS' : 'RUMAH_SAKIT';
        }
    }
    if (targetWaRole && targetInstitutionId) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: targetInstitutionId,
                program: 'LEPTO',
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
            recipientRole: targetWaRole,
            institutionId: targetInstitutionId,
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

export type LeptoRegisterRow = {
    id: string;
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
    sourceInstitutionId?: string | null;
    sourceFacilityName: string | null;
    assignedPuskesmasId?: string | null;
    assignedPuskesmasName: string | null;
    latitude?: number | null;
    longitude?: number | null;
    status: LeptoReportStatus;
    hasPe: boolean;
    peCompletedAt?: Date | null;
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

export async function listAvailableLeptoYears(actor: Actor): Promise<number[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [
        notInArray(leptospirosisReports.status, ['DRAFT', 'REJECTED']),
    ];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);

    const yearExpr = sql<number>`extract(year from (${leptospirosisReports.onsetDate} at time zone 'Asia/Jakarta'))::int`;
    const rows = await db
        .selectDistinct({ year: yearExpr })
        .from(leptospirosisReports)
        .where(and(...conditions))
        .orderBy(desc(yearExpr));

    return rows
        .map((r) => Number(r.year))
        .filter((y) => Number.isInteger(y) && y > 0);
}

export async function listLeptoRegisterRows(
    actor: Actor,
    options:
        | number
        | { year?: number; includeDrafts?: boolean; limit?: number } = 2000,
): Promise<LeptoRegisterRow[]> {
    await ensureDatabaseSchema();
    const db = getDb();
    const opts = typeof options === 'number' ? { limit: options } : options;
    const limit = Math.min(5000, Math.max(1, opts.limit ?? 2000));

    const conditions: SQL[] = [];
    const scope = leptoTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    if (!opts.includeDrafts) {
        conditions.push(
            notInArray(leptospirosisReports.status, ['DRAFT', 'REJECTED']),
        );
    }
    if (opts.year && Number.isInteger(opts.year)) {
        conditions.push(
            sql`extract(year from (${leptospirosisReports.onsetDate} at time zone 'Asia/Jakarta'))::int = ${opts.year}`,
        );
    }

    const assignedInst = alias(institutions, 'lepto_reg_pkm');

    const rows = await db
        .select({
            r: leptospirosisReports,
            pkmName: assignedInst.name,
            hasPe: sql<boolean>`exists (select 1 from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id})`,
            peCompletedAt: sql<Date | null>`(select max(pe.created_at) from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id})`,
        })
        .from(leptospirosisReports)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, leptospirosisReports.assignedPuskesmasId),
        )
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(leptospirosisReports.onsetDate))
        .limit(limit);

    return rows.map(({ r, pkmName, hasPe, peCompletedAt }) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptOrDash(r.patientNameEncrypted) || '-',
        patientNik: r.patientNikEncrypted
            ? decryptOrDash(r.patientNikEncrypted) || null
            : null,
        patientBirthDate: r.patientBirthDate,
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
        sourceInstitutionId: r.institutionId,
        sourceFacilityName: r.sourceFacilityName,
        assignedPuskesmasId: r.assignedPuskesmasId,
        assignedPuskesmasName: pkmName ?? null,
        latitude: r.latitude !== null ? Number(r.latitude) : null,
        longitude: r.longitude !== null ? Number(r.longitude) : null,
        status: r.status,
        hasPe: Boolean(hasPe),
        peCompletedAt: peCompletedAt ? new Date(peCompletedAt) : null,
        createdAt: r.createdAt,
    }));
}

export type PublicLeptoSummary = {
    totalThisMonth: number;
    suspekCount: number;
    probableConfirmedCount: number;
    peCompletedCount: number;
    klbAlertCount: number;
    topKecamatan: { kecamatan: string; count: number }[];
};

/**
 * Zero-PII public Leptospirosis summary for `/`.
 * Returns aggregate counts and top kecamatan only — never patient PII.
 */
export async function getPublicLeptoSummary(): Promise<PublicLeptoSummary> {
    try {
        await ensureDatabaseSchema();
        const db = getDb();
        const [totals] = await db
            .select({
                totalThisMonth: sql<number>`count(*) filter (where ${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and (${leptospirosisReports.onsetDate} at time zone 'Asia/Jakarta') >= date_trunc('month', now() at time zone 'Asia/Jakarta'))`,
                suspekCount: sql<number>`count(*) filter (where ${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and ${leptospirosisReports.caseClass} = 'SUSPEK')`,
                probableConfirmedCount: sql<number>`count(*) filter (where ${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and ${leptospirosisReports.caseClass} in ('PROBABLE', 'KONFIRMASI'))`,
                peCompletedCount: sql<number>`count(*) filter (where ${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and exists (select 1 from ${leptoPeInvestigations} pe where pe.report_id = ${leptospirosisReports.id}))`,
                klbAlertCount: sql<number>`count(*) filter (where ${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and ${leptospirosisReports.isKlbAlert} = true)`,
            })
            .from(leptospirosisReports);

        const topKecamatan = await db
            .select({
                kecamatan: leptospirosisReports.kecamatan,
                count: sql<number>`count(*)`,
            })
            .from(leptospirosisReports)
            .where(
                sql`${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER') and ${leptospirosisReports.kecamatan} is not null and btrim(${leptospirosisReports.kecamatan}) <> ''`,
            )
            .groupBy(leptospirosisReports.kecamatan)
            .orderBy(sql`count(*) desc`)
            .limit(5);

        return {
            totalThisMonth: Number(totals?.totalThisMonth ?? 0),
            suspekCount: Number(totals?.suspekCount ?? 0),
            probableConfirmedCount: Number(totals?.probableConfirmedCount ?? 0),
            peCompletedCount: Number(totals?.peCompletedCount ?? 0),
            klbAlertCount: Number(totals?.klbAlertCount ?? 0),
            topKecamatan: topKecamatan.map((r) => ({
                kecamatan: r.kecamatan ?? 'Lainnya',
                count: Number(r.count),
            })),
        };
    } catch {
        return {
            totalThisMonth: 0,
            suspekCount: 0,
            probableConfirmedCount: 0,
            peCompletedCount: 0,
            klbAlertCount: 0,
            topKecamatan: [],
        };
    }
}
