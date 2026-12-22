import {
    and,
    asc,
    count,
    desc,
    eq,
    inArray,
    isNotNull,
    isNull,
    ne,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { andAll } from '@/db/sql-helpers';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import {
    institutions,
    kelurahan as kelurahanTable,
    reportsRS,
    users,
} from '@/db/schema';
import { escapeLike } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { scopeToInstitution } from '@/lib/session';
import { activeApprovedOfficerSql } from './program-officers';
import {
    type CrossBorderCategory,
    clampPage,
    classifyCrossBorderCategory,
    classifyReassignReason,
    needActionStatusesFor,
    REPORT_STAGE_TABS,
    type ReportAgeGroup,
    type ReportListRow,
    type ReportPeriod,
    type ReportStageKey,
    type STATUSES,
    statusesForStage,
} from './report-labels';

export type {
    ActiveReportFilters,
    CrossBorderCategory,
    ReportAgeGroup,
    ReportPeriod,
    ReportStageKey,
} from './report-labels';
export {
    buildLaporanQuery,
    CASE_TYPE_BADGE_CLASS,
    clampPage,
    classifyCrossBorderCategory,
    classifyReassignReason,
    isReportSlaOverdue,
    isReportStageKey,
    REPORT_STAGE_TABS,
    statusesForStage,
} from './report-labels';

export type ReportStatus = (typeof STATUSES)[number];

// Labels and the row shape live in a module with no database import, so a
// client component can render them without a driver in the browser bundle.
export {
    CASE_TYPE_LABEL,
    NEED_ACTION_STATUSES,
    needActionStatusesFor,
    type ReportListRow,
    STATUS_LABEL,
    STATUSES,
} from './report-labels';

export type ReportListFilters = {
    status?: ReportStatus;
    /** Same as `status` but for the queues that span several states. */
    statuses?: ReportStatus[];
    /** High-level workflow stage tab (`kdrs`, `pe`, `fogging`, `closed`). */
    stage?: ReportStageKey;
    search?: string;
    period?: ReportPeriod;
    caseType?: string;
    gender?: 'L' | 'P';
    ageGroup?: ReportAgeGroup;
    sourceType?: 'RS' | 'PUSKESMAS';
    clusterOnly?: boolean;
    slaOverdueOnly?: boolean;
    page?: number;
    perPage?: number;
};

/**
 * Single source of truth for institution-level report visibility across lists,
 * KPI counts, charts, queues, and PE lookups.
 * - ADMIN / DINKES: returns null (city-wide visibility).
 * - RUMAH_SAKIT / PUSKESMAS: own reports, assigned reports, or non-DRAFT
 *   referral reports citing this institution as sourceInstitutionId.
 */
export function reportTenantScopeSql(actor: Actor): SQL | null {
    const institutionId = scopeToInstitution(actor);
    if (!institutionId) return null;
    const institutional = sql`(${reportsRS.institutionId} = ${institutionId} or ${reportsRS.assignedPuskesmasId} = ${institutionId} or (${reportsRS.sourceInstitutionId} = ${institutionId} and ${reportsRS.status} <> 'DRAFT'))`;
    if (actor.role !== 'PUSKESMAS') return institutional;

    // Puskesmas with a coverage list only sees cases whose domicile kelurahan
    // is inside it, even if the case is (wrongly) assigned or originates
    // elsewhere. An empty coverage list keeps the institution-only behaviour.
    return sql`(${institutional} and (
        not exists (select 1 from institutions i where i.id = ${institutionId} and coalesce(array_length(i.kelurahan_list, 1), 0) > 0)
        or exists (
            select 1 from institutions i, unnest(i.kelurahan_list) as k
            where i.id = ${institutionId}
            and regexp_replace(regexp_replace(lower(btrim(k)), '^(kelurahan|kel\\.?|desa|ds\\.?)\\s+', ''), '\\s+', ' ', 'g')
              = regexp_replace(regexp_replace(lower(btrim(coalesce(${reportsRS.kelurahan}, ''))), '^(kelurahan|kel\\.?|desa|ds\\.?)\\s+', ''), '\\s+', ' ', 'g')
        )
    ))`;
}

/**
 * Every list query on reports goes through here and starts with the tenant
 * scope. That is the C6 fix: `findOne(id)` in the prototype had no scoping, so
 * any Puskesmas could read any hospital's patient data.
 */
function baseConditions(actor: Actor, filters: ReportListFilters): SQL[] {
    const conditions: SQL[] = [];
    const tenantScope = reportTenantScopeSql(actor);

    if (tenantScope) {
        conditions.push(tenantScope);
    }

    if (filters.status) {
        conditions.push(eq(reportsRS.status, filters.status));
    }

    if (filters.statuses?.length) {
        conditions.push(inArray(reportsRS.status, filters.statuses));
    }

    const stageStatuses = statusesForStage(filters.stage, actor.role);
    if (stageStatuses && stageStatuses.length > 0) {
        conditions.push(inArray(reportsRS.status, [...stageStatuses]));
    }

    if (filters.period) {
        if (filters.period === 'weekly') {
            conditions.push(
                sql`${reportsRS.createdAt} >= now() - interval '7 days'`,
            );
        } else if (filters.period === 'monthly') {
            conditions.push(
                sql`${reportsRS.createdAt} >= date_trunc('month', now())`,
            );
        } else if (filters.period === 'quarterly') {
            conditions.push(
                sql`${reportsRS.createdAt} >= date_trunc('quarter', now())`,
            );
        } else if (filters.period === 'yearly') {
            conditions.push(
                sql`${reportsRS.createdAt} >= date_trunc('year', now())`,
            );
        }
    }

    if (filters.caseType) {
        if (filters.caseType === 'DENGUE' || filters.caseType === 'DHF') {
            conditions.push(
                sql`${reportsRS.caseType}::text in ('DENGUE', 'DHF')`,
            );
        } else {
            conditions.push(
                sql`${reportsRS.caseType}::text = ${filters.caseType}`,
            );
        }
    }

    if (filters.gender) {
        conditions.push(eq(reportsRS.patientGender, filters.gender));
    }

    if (filters.ageGroup) {
        if (filters.ageGroup === 'under_5') {
            conditions.push(sql`${reportsRS.patientAge} < 5`);
        } else if (filters.ageGroup === '5_14') {
            conditions.push(
                sql`${reportsRS.patientAge} >= 5 and ${reportsRS.patientAge} <= 14`,
            );
        } else if (filters.ageGroup === '15_44') {
            conditions.push(
                sql`${reportsRS.patientAge} >= 15 and ${reportsRS.patientAge} <= 44`,
            );
        } else if (filters.ageGroup === '45_plus') {
            conditions.push(sql`${reportsRS.patientAge} >= 45`);
        }
    }

    if (filters.sourceType) {
        if (filters.sourceType === 'PUSKESMAS') {
            conditions.push(
                sql`(${reportsRS.sourceType} = 'PUSKESMAS_POLI' or ${reportsRS.sourceType} = 'PUSKESMAS')`,
            );
        } else if (filters.sourceType === 'RS') {
            conditions.push(eq(reportsRS.sourceType, 'RS'));
        }
    }

    if (filters.clusterOnly) {
        conditions.push(
            sql`(${reportsRS.clusterId} is not null and ${reportsRS.status} not in ('CLOSED', 'REJECTED', 'ARCHIVED_CROSS_BORDER'))`,
        );
    }

    if (filters.slaOverdueOnly) {
        conditions.push(
            sql`(
                (${reportsRS.status} = 'ASSIGNED' and ${reportsRS.puskesmasReviewedAt} is null and coalesce(${reportsRS.assignedAt}, ${reportsRS.createdAt}) < now() - interval '24 hours')
                or (${reportsRS.status} in ('ASSIGNED_ACCEPTED', 'PE_IN_PROGRESS') and coalesce(${reportsRS.acceptedAt}, ${reportsRS.puskesmasReviewedAt}, ${reportsRS.createdAt}) < now() - interval '72 hours')
            )`,
        );
    }

    if (filters.search) {
        // Only non-PII columns are searchable: NIK and name are ciphertext.
        const q = `%${escapeLike(filters.search.trim())}%`;
        conditions.push(
            sql`(${reportsRS.reportNumber} ilike ${q} or ${reportsRS.kelurahan} ilike ${q} or ${reportsRS.kecamatan} ilike ${q})`,
        );
    }

    return conditions;
}

export async function listReports(
    actor: Actor,
    filters: ReportListFilters = {},
): Promise<{
    rows: ReportListRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    const db = getDb();
    const page = Math.max(1, filters.page ?? 1);
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));
    const where = baseConditions(actor, filters);
    const clause = where.length ? and(...where) : undefined;

    const reporterInst = alias(institutions, 'list_reporter_inst');
    const sourceInst = alias(institutions, 'list_source_inst');
    const assignedInst = alias(institutions, 'list_assigned_inst');

    const [rawRows, [totals]] = await Promise.all([
        db
            .select({
                id: reportsRS.id,
                reportNumber: reportsRS.reportNumber,
                age: reportsRS.patientAge,
                gender: reportsRS.patientGender,
                caseType: reportsRS.caseType,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                latitude: reportsRS.latitude,
                longitude: reportsRS.longitude,
                clusterId: reportsRS.clusterId,
                sourceType: reportsRS.sourceType,
                sourceFacilityName: reportsRS.sourceFacilityName,
                sourceInstName: sourceInst.name,
                reporterInstName: reporterInst.name,
                assignedPuskesmasName: assignedInst.name,
                rejectionReason: reportsRS.rejectionReason,
                assignedAt: reportsRS.assignedAt,
                acceptedAt: reportsRS.acceptedAt,
                status: reportsRS.status,
                createdAt: reportsRS.createdAt,
            })
            .from(reportsRS)
            .leftJoin(
                reporterInst,
                eq(reporterInst.id, reportsRS.institutionId),
            )
            .leftJoin(
                sourceInst,
                eq(sourceInst.id, reportsRS.sourceInstitutionId),
            )
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, reportsRS.assignedPuskesmasId),
            )
            .where(clause)
            .orderBy(desc(reportsRS.createdAt))
            .limit(perPage)
            .offset((page - 1) * perPage),
        db.select({ n: count() }).from(reportsRS).where(clause),
    ]);

    const rows: ReportListRow[] = rawRows.map((r) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        age: r.age,
        gender: r.gender,
        caseType: r.caseType,
        kelurahan: r.kelurahan,
        kecamatan: r.kecamatan,
        kota: r.kota,
        latitude: r.latitude,
        longitude: r.longitude,
        clusterId: r.clusterId,
        sourceType: r.sourceType,
        reporterName:
            r.sourceInstName?.trim() ||
            r.sourceFacilityName?.trim() ||
            r.reporterInstName?.trim() ||
            null,
        assignedPuskesmasName: r.assignedPuskesmasName?.trim() || null,
        rejectionReason: r.rejectionReason?.trim() || null,
        assignedAt: r.assignedAt,
        acceptedAt: r.acceptedAt,
        status: r.status,
        createdAt: r.createdAt,
    }));

    return { rows, total: totals?.n ?? 0, page, perPage };
}

/**
 * Counts reports across all 5 workflow stages for the current filter set
 * (excluding `stage` itself) in a single SQL aggregate query.
 */
export async function listReportStageCounts(
    actor: Actor,
    filters: Omit<ReportListFilters, 'stage' | 'page' | 'perPage'> = {},
): Promise<Record<ReportStageKey, number>> {
    const db = getDb();
    const where = baseConditions(actor, { ...filters, stage: undefined });
    const clause = where.length ? and(...where) : undefined;

    const grouped = await db
        .select({
            status: reportsRS.status,
            n: count(),
        })
        .from(reportsRS)
        .where(clause)
        .groupBy(reportsRS.status);

    const counts: Record<ReportStageKey, number> = {
        all: 0,
        action: 0,
        kdrs: 0,
        pe: 0,
        fogging: 0,
        closed: 0,
    };

    const actionStatuses = needActionStatusesFor(actor.role);

    for (const row of grouped) {
        const n = Number(row.n ?? 0);
        counts.all += n;
        if (actionStatuses.includes(row.status)) {
            counts.action += n;
        }
        for (const tab of REPORT_STAGE_TABS) {
            if (tab.statuses?.includes(row.status)) {
                counts[tab.key] += n;
                break;
            }
        }
    }

    return counts;
}

export async function getReportsForExport(
    actor: Actor,
    filters: ReportListFilters = {},
) {
    const db = getDb();
    const where = baseConditions(actor, filters);
    const clause = where.length ? and(...where) : undefined;

    return db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            sourceType: reportsRS.sourceType,
            caseType: reportsRS.caseType,
            age: reportsRS.patientAge,
            gender: reportsRS.patientGender,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            latitude: reportsRS.latitude,
            longitude: reportsRS.longitude,
            status: reportsRS.status,
            symptomOnsetDate: reportsRS.symptomOnsetDate,
            admissionDate: reportsRS.admissionDate,
            diagnosisDate: reportsRS.diagnosisDate,
            dischargeDate: reportsRS.dischargeDate,
            createdAt: reportsRS.createdAt,
        })
        .from(reportsRS)
        .where(clause)
        .orderBy(desc(reportsRS.createdAt))
        .limit(10000);
}

export type ReportCounts = {
    total: number;
    needAction: number;
    verifiedThisMonth: number;
    slaOverdue: number;
};

/**
 * The four numbers the dashboard leads with. Computed in SQL, not by loading
 * rows into memory — the prototype pulled 180 days of cases to count them.
 */
export async function reportCounts(actor: Actor): Promise<ReportCounts> {
    const db = getDb();
    const tenantScope = reportTenantScopeSql(actor);
    const scope = tenantScope ? sql`and ${tenantScope}` : sql``;
    const actionStatuses = needActionStatusesFor(actor.role);
    const actionList = sql.join(
        actionStatuses.map((s) => sql`${s}`),
        sql`, `,
    );

    const [row] = await db
        .select({
            total: count(),
            needAction: sql<number>`count(*) filter (where ${reportsRS.status} in (${actionList}))`,
            verifiedThisMonth: sql<number>`count(*) filter (where ${reportsRS.status} in ('VERIFIED', 'FOGGING_REQUIRED', 'SIKLUS_1_DONE', 'SIKLUS_2_SCHEDULED', 'SIKLUS_2_DONE', 'CLOSED') and (${reportsRS.updatedAt} at time zone 'Asia/Jakarta') >= date_trunc('month', now() at time zone 'Asia/Jakarta'))`,
            slaOverdue: sql<number>`count(*) filter (where (
                (${reportsRS.status} = 'ASSIGNED' and ${reportsRS.puskesmasReviewedAt} is null and coalesce(${reportsRS.assignedAt}, ${reportsRS.createdAt}) < now() - interval '24 hours')
                or (${reportsRS.status} in ('ASSIGNED_ACCEPTED', 'PE_IN_PROGRESS') and coalesce(${reportsRS.acceptedAt}, ${reportsRS.puskesmasReviewedAt}, ${reportsRS.createdAt}) < now() - interval '72 hours')
            ))`,
        })
        .from(reportsRS)
        .where(sql`true ${scope}`);

    return {
        total: Number(row?.total ?? 0),
        needAction: Number(row?.needAction ?? 0),
        verifiedThisMonth: Number(row?.verifiedThisMonth ?? 0),
        slaOverdue: Number(row?.slaOverdue ?? 0),
    };
}

/**
 * Case types by count, grouped in SQL. Analytics reads this instead of loading
 * a capped page of rows and tallying in memory, which silently dropped every
 * case beyond the cap.
 */
export async function caseCounts(
    actor: Actor,
): Promise<{ caseType: string; n: number }[]> {
    const tenantScope = reportTenantScopeSql(actor);
    const scope = tenantScope ? sql`and ${tenantScope}` : sql``;

    const rows = await getDb()
        .select({ caseType: reportsRS.caseType, n: sql<number>`count(*)` })
        .from(reportsRS)
        .where(sql`true ${scope}`)
        .groupBy(reportsRS.caseType)
        .orderBy(sql`count(*) desc`);

    const merged = new Map<string, number>();
    for (const r of rows) {
        const key = r.caseType === 'DHF' ? 'DENGUE' : r.caseType;
        merged.set(key, (merged.get(key) ?? 0) + Number(r.n));
    }

    return Array.from(merged.entries())
        .map(([caseType, n]) => ({ caseType, n }))
        .sort((a, b) => b.n - a.n);
}

/** Daily submissions for the last 14 days (WIB / Asia/Jakarta); gaps filled with zero, not omitted. */
export async function dailySeries(
    actor: Actor,
): Promise<{ day: string; n: number }[]> {
    const tenantScope = reportTenantScopeSql(actor);
    const scope = tenantScope ? sql`and ${tenantScope}` : sql``;

    const rows = await getDb()
        .select({
            day: sql<string>`to_char(d.day, 'YYYY-MM-DD')`,
            n: sql<number>`count(${reportsRS.id})`,
        })
        .from(
            sql`generate_series(date_trunc('day', now() at time zone 'Asia/Jakarta') - interval '13 days', date_trunc('day', now() at time zone 'Asia/Jakarta'), interval '1 day') as d(day)`,
        )
        .leftJoin(
            reportsRS,
            sql`date_trunc('day', ${reportsRS.createdAt} at time zone 'Asia/Jakarta') = d.day ${scope}`,
        )
        .groupBy(sql`d.day`)
        .orderBy(sql`d.day`);

    return rows.map((r) => ({ day: r.day, n: Number(r.n) }));
}

export type CrossBorderQueueItem = {
    id: string;
    reportNumber: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    rejectionReason: string | null;
    rejectionCategory: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    reporterName: string | null;
    caseType: string;
    status: ReportStatus;
    category: CrossBorderCategory;
    createdAt: Date;
};

export async function listCrossBorderReports(
    actor: Actor,
): Promise<CrossBorderQueueItem[]> {
    if (actor.role !== 'DINKES' && actor.role !== 'ADMIN') {
        return [];
    }

    const db = getDb();
    const localCityRows = await db
        .selectDistinct({ kota: kelurahanTable.kota })
        .from(kelurahanTable);
    const localCities = localCityRows
        .map((r) => (r.kota ?? '').trim().toLowerCase())
        .filter(Boolean);
    const localCitiesLower = new Set(localCities);

    const assignedInst = alias(institutions, 'cb_assigned_inst');
    const reporterInst = alias(institutions, 'cb_reporter_inst');
    const sourceInst = alias(institutions, 'cb_source_inst');

    const candidateConditions: SQL[] = [
        inArray(reportsRS.status, [
            'CROSS_BORDER_PENDING',
            'ARCHIVED_CROSS_BORDER',
            'PUSKESMAS_REJECTED',
        ]),
        andAll(
            inArray(reportsRS.status, ['SUBMITTED', 'ASSIGNED']),
            isNull(reportsRS.assignedPuskesmasId),
        ),
        andAll(
            ne(reportsRS.status, 'DRAFT'),
            isNotNull(reportsRS.crossBorderTargetCity),
            sql`btrim(${reportsRS.crossBorderTargetCity}) <> ''`,
        ),
    ];

    if (localCities.length > 0) {
        candidateConditions.push(
            andAll(
                ne(reportsRS.status, 'DRAFT'),
                isNotNull(reportsRS.kota),
                sql`btrim(${reportsRS.kota}) <> ''`,
                sql`lower(btrim(${reportsRS.kota})) not in (${sql.join(
                    localCities.map((c) => sql`${c}`),
                    sql`, `,
                )})`,
            ),
        );
    }

    const rawRows = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            provinsi: reportsRS.provinsi,
            crossBorderTargetCity: reportsRS.crossBorderTargetCity,
            crossBorderNotes: reportsRS.crossBorderNotes,
            rejectionReason: reportsRS.rejectionReason,
            rejectionCategory: reportsRS.rejectionCategory,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            assignedPuskesmasName: assignedInst.name,
            sourceFacilityName: reportsRS.sourceFacilityName,
            sourceInstName: sourceInst.name,
            reporterInstName: reporterInst.name,
            caseType: reportsRS.caseType,
            status: reportsRS.status,
            createdAt: reportsRS.createdAt,
        })
        .from(reportsRS)
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, reportsRS.assignedPuskesmasId),
        )
        .leftJoin(reporterInst, eq(reporterInst.id, reportsRS.institutionId))
        .leftJoin(sourceInst, eq(sourceInst.id, reportsRS.sourceInstitutionId))
        .where(or(...candidateConditions))
        .orderBy(desc(reportsRS.createdAt))
        .limit(150);

    const results: CrossBorderQueueItem[] = [];
    for (const r of rawRows) {
        const category = classifyCrossBorderCategory({
            status: r.status,
            kota: r.kota,
            crossBorderTargetCity: r.crossBorderTargetCity,
            assignedPuskesmasId: r.assignedPuskesmasId,
            localCitiesLower,
        });
        if (!category) continue;
        results.push({
            id: r.id,
            reportNumber: r.reportNumber,
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            provinsi: r.provinsi,
            crossBorderTargetCity: r.crossBorderTargetCity,
            crossBorderNotes: r.crossBorderNotes,
            rejectionReason: r.rejectionReason,
            rejectionCategory: r.rejectionCategory,
            assignedPuskesmasId: r.assignedPuskesmasId,
            assignedPuskesmasName: r.assignedPuskesmasName ?? null,
            reporterName:
                r.sourceInstName?.trim() ||
                r.sourceFacilityName?.trim() ||
                r.reporterInstName?.trim() ||
                null,
            caseType: r.caseType,
            status: r.status,
            category,
            createdAt: r.createdAt,
        });
    }

    return results;
}

/**
 * Zero-PII public epidemiological summary for the unauthenticated `/` landing page.
 * Returns aggregated counts only — never patient names, NIKs, or coordinates.
 */
export async function getPublicSurveillanceSummary() {
    const db = getDb();
    try {
        const [totals] = await db
            .select({
                totalThisMonth: sql<number>`count(*) filter (where (${reportsRS.createdAt} at time zone 'Asia/Jakarta') >= date_trunc('month', now() at time zone 'Asia/Jakarta'))`,
                peCompleted: sql<number>`count(*) filter (where ${reportsRS.status} in ('PE_COMPLETED', 'VERIFIED', 'FOGGING_REQUIRED', 'SIKLUS_1_DONE', 'SIKLUS_2_SCHEDULED', 'SIKLUS_2_DONE', 'CLOSED'))`,
                foggingActive: sql<number>`count(*) filter (where ${reportsRS.status} in ('FOGGING_REQUIRED', 'SIKLUS_1_DONE', 'SIKLUS_2_SCHEDULED'))`,
                closedCases: sql<number>`count(*) filter (where ${reportsRS.status} in ('VERIFIED', 'CLOSED'))`,
            })
            .from(reportsRS);

        const topKecamatan = await db
            .select({
                kecamatan: reportsRS.kecamatan,
                count: sql<number>`count(*)`,
            })
            .from(reportsRS)
            .where(sql`${reportsRS.kecamatan} is not null`)
            .groupBy(reportsRS.kecamatan)
            .orderBy(sql`count(*) desc`)
            .limit(5);

        return {
            totalThisMonth: Number(totals?.totalThisMonth ?? 0),
            peCompleted: Number(totals?.peCompleted ?? 0),
            foggingActive: Number(totals?.foggingActive ?? 0),
            closedCases: Number(totals?.closedCases ?? 0),
            topKecamatan: topKecamatan.map((r) => ({
                kecamatan: r.kecamatan ?? 'Lainnya',
                count: Number(r.count),
            })),
        };
    } catch {
        return {
            totalThisMonth: 0,
            peCompleted: 0,
            foggingActive: 0,
            closedCases: 0,
            topKecamatan: [],
        };
    }
}

/* ── koreksi wilayah (antrean penugasan & lintas batas) ─────────────────── */

export type ReassignQueueTab =
    'all' | 'unmapped' | 'rejected' | 'cross_border' | 'archived';

export type ReassignQueueRow = {
    id: string;
    reportNumber: string;
    status: ReportStatus;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    rt: string | null;
    rw: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    rejectionReason: string | null;
    reporterName: string;
    unmappedReason: string;
    createdAt: Date;
};

export type ReassignQueueStats = {
    total: number;
    unmapped: number;
    rejected: number;
    crossBorder: number;
    archived: number;
    distinctKelurahan: number;
    withoutKelurahan: number;
    activePuskesmas: number;
    uncoveredPuskesmas: number;
};

function reassignTabCondition(tab: ReassignQueueTab): SQL {
    if (tab === 'unmapped') {
        return sql`(${reportsRS.status} = 'SUBMITTED' or (${reportsRS.status} = 'ASSIGNED' and ${reportsRS.assignedPuskesmasId} is null))`;
    }
    if (tab === 'rejected') {
        return eq(reportsRS.status, 'PUSKESMAS_REJECTED');
    }
    if (tab === 'cross_border') {
        return eq(reportsRS.status, 'CROSS_BORDER_PENDING');
    }
    if (tab === 'archived') {
        return eq(reportsRS.status, 'ARCHIVED_CROSS_BORDER');
    }
    return sql`(
        ${reportsRS.status} = 'SUBMITTED'
        or (${reportsRS.status} = 'ASSIGNED' and ${reportsRS.assignedPuskesmasId} is null)
        or ${reportsRS.status} in ('PUSKESMAS_REJECTED', 'CROSS_BORDER_PENDING')
    )`;
}

export async function getReassignQueueStats(): Promise<ReassignQueueStats> {
    const db = getDb();
    const allQueueWhere = reassignTabCondition('all');

    const [[queueRow], [archivedRow], [pkmRow]] = await Promise.all([
        db
            .select({
                total: count(),
                unmapped:
                    sql<number>`count(*) filter (where ${reportsRS.status} = 'SUBMITTED' or (${reportsRS.status} = 'ASSIGNED' and ${reportsRS.assignedPuskesmasId} is null))`.mapWith(
                        Number,
                    ),
                rejected:
                    sql<number>`count(*) filter (where ${reportsRS.status} = 'PUSKESMAS_REJECTED')`.mapWith(
                        Number,
                    ),
                crossBorder:
                    sql<number>`count(*) filter (where ${reportsRS.status} = 'CROSS_BORDER_PENDING')`.mapWith(
                        Number,
                    ),
                distinctKelurahan:
                    sql<number>`count(distinct lower(btrim(${reportsRS.kelurahan}))) filter (where ${reportsRS.kelurahan} is not null and btrim(${reportsRS.kelurahan}) <> '')`.mapWith(
                        Number,
                    ),
                withoutKelurahan:
                    sql<number>`count(*) filter (where ${reportsRS.kelurahan} is null or btrim(${reportsRS.kelurahan}) = '')`.mapWith(
                        Number,
                    ),
            })
            .from(reportsRS)
            .where(allQueueWhere),
        db
            .select({ n: count() })
            .from(reportsRS)
            .where(eq(reportsRS.status, 'ARCHIVED_CROSS_BORDER')),
        db
            .select({
                activePuskesmas:
                    sql<number>`count(*) filter (where ${institutions.type} = 'PUSKESMAS' and ${institutions.isActive} = true)`.mapWith(
                        Number,
                    ),
                uncoveredPuskesmas:
                    sql<number>`count(*) filter (where ${institutions.type} = 'PUSKESMAS' and ${institutions.isActive} = true and coalesce(array_length(${institutions.kelurahanList}, 1), 0) = 0)`.mapWith(
                        Number,
                    ),
            })
            .from(institutions),
    ]);

    return {
        total: Number(queueRow?.total ?? 0),
        unmapped: Number(queueRow?.unmapped ?? 0),
        rejected: Number(queueRow?.rejected ?? 0),
        crossBorder: Number(queueRow?.crossBorder ?? 0),
        archived: Number(archivedRow?.n ?? 0),
        distinctKelurahan: Number(queueRow?.distinctKelurahan ?? 0),
        withoutKelurahan: Number(queueRow?.withoutKelurahan ?? 0),
        activePuskesmas: Number(pkmRow?.activePuskesmas ?? 0),
        uncoveredPuskesmas: Number(pkmRow?.uncoveredPuskesmas ?? 0),
    };
}

export async function listReassignQueue(
    actor: Actor,
    filters: {
        tab?: ReassignQueueTab;
        search?: string;
        page?: number;
        perPage?: number;
    } = {},
): Promise<{
    rows: ReassignQueueRow[];
    total: number;
    page: number;
    perPage: number;
    lastPage: number;
    wasClamped: boolean;
}> {
    if (actor.role !== 'ADMIN' && actor.role !== 'DINKES') {
        return {
            rows: [],
            total: 0,
            page: 1,
            perPage: 25,
            lastPage: 1,
            wasClamped: false,
        };
    }

    const db = getDb();
    const tab = filters.tab ?? 'all';
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));
    const conditions: SQL[] = [reassignTabCondition(tab)];

    const search = filters.search?.trim();
    if (search) {
        const pattern = `%${escapeLike(search)}%`;
        conditions.push(
            sql`(${reportsRS.reportNumber} ilike ${pattern} or ${reportsRS.kelurahan} ilike ${pattern} or ${reportsRS.kota} ilike ${pattern})`,
        );
    }

    const where = and(...conditions);
    const [totals] = await db
        .select({ n: count() })
        .from(reportsRS)
        .where(where);
    const total = Number(totals?.n ?? 0);
    const { page, lastPage, wasClamped } = clampPage(
        filters.page ?? 1,
        total,
        perPage,
    );

    const reporterInst = alias(institutions, 'reporter_inst');
    const sourceInst = alias(institutions, 'source_inst');

    const [rawRows, pkmCoverage, activeOfficerRows] = await Promise.all([
        db
            .select({
                id: reportsRS.id,
                reportNumber: reportsRS.reportNumber,
                status: reportsRS.status,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                provinsi: reportsRS.provinsi,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                crossBorderTargetCity: reportsRS.crossBorderTargetCity,
                crossBorderNotes: reportsRS.crossBorderNotes,
                rejectionReason: reportsRS.rejectionReason,
                sourceFacilityName: reportsRS.sourceFacilityName,
                sourceInstName: sourceInst.name,
                reporterInstName: reporterInst.name,
                createdAt: reportsRS.createdAt,
            })
            .from(reportsRS)
            .leftJoin(
                reporterInst,
                eq(reporterInst.id, reportsRS.institutionId),
            )
            .leftJoin(
                sourceInst,
                eq(sourceInst.id, reportsRS.sourceInstitutionId),
            )
            .where(where)
            .orderBy(asc(reportsRS.createdAt))
            .limit(perPage)
            .offset((page - 1) * perPage),
        db
            .select({
                id: institutions.id,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            ),
        db
            .select({ institutionId: users.institutionId })
            .from(users)
            .where(activeApprovedOfficerSql('DBD'))
            .groupBy(users.institutionId),
    ]);

    const kelToPkmId = new Map<string, string>();
    for (const p of pkmCoverage) {
        for (const k of p.kelurahanList ?? []) {
            const norm = k.trim().toLowerCase();
            if (norm && !kelToPkmId.has(norm)) {
                kelToPkmId.set(norm, p.id);
            }
        }
    }
    const pkmWithOfficer = new Set(
        activeOfficerRows
            .map((r) => r.institutionId)
            .filter((id): id is string => Boolean(id)),
    );

    const rows: ReassignQueueRow[] = rawRows.map((r) => {
        const normKel = r.kelurahan?.trim().toLowerCase() ?? '';
        const matchedPkmId = normKel ? (kelToPkmId.get(normKel) ?? null) : null;
        const reporterName =
            r.sourceInstName ||
            r.sourceFacilityName?.trim() ||
            r.reporterInstName ||
            'Faskes Luar / Mandiri';
        return {
            id: r.id,
            reportNumber: r.reportNumber,
            status: r.status,
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            provinsi: r.provinsi,
            rt: r.rt,
            rw: r.rw,
            crossBorderTargetCity: r.crossBorderTargetCity,
            crossBorderNotes: r.crossBorderNotes,
            rejectionReason: r.rejectionReason,
            reporterName,
            unmappedReason: classifyReassignReason({
                status: r.status,
                kelurahan: r.kelurahan,
                kota: r.kota,
                crossBorderTargetCity: r.crossBorderTargetCity,
                rejectionReason: r.rejectionReason,
                matchedPuskesmasId: matchedPkmId,
                puskesmasHasActiveOfficer: matchedPkmId
                    ? pkmWithOfficer.has(matchedPkmId)
                    : false,
            }),
            createdAt: r.createdAt,
        };
    });

    return { rows, total, page, perPage, lastPage, wasClamped };
}
