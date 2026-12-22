import { createHash } from 'node:crypto';
import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    lt,
    ne,
    notExists,
    notInArray,
    type SQL,
    sql,
} from 'drizzle-orm';
import { getDb } from '@/db';
import {
    ghprReports,
    institutions,
    kelurahan,
    leptospirosisReports,
    paghbtbReports,
    reportsRS,
} from '@/db/schema';
import { type BoundaryGeoJson } from '@/lib/geo/boundary-schema';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { ghprTenantScopeSql } from './ghpr';
import { leptoTenantScopeSql } from './lepto-shared';
import { paghbtbTenantScopeSql } from './paghbtb';
import type { ReportStatus } from './report-labels';
import { resolvePeriod, todayJakartaParts } from './report-period';
import { reportTenantScopeSql } from './reports';

const EXCLUDED_MAP_STATUSES: ReportStatus[] = [
    'DRAFT',
    'ARCHIVED_CROSS_BORDER',
];

const ACTIVE_CASE_EXCLUDED_STATUSES: ReportStatus[] = [
    'DRAFT',
    'ARCHIVED_CROSS_BORDER',
    'CLOSED',
    'REJECTED',
];

const FOGGING_STATUSES: ReportStatus[] = [
    'FOGGING_REQUIRED',
    'SIKLUS_1_DONE',
    'SIKLUS_2_SCHEDULED',
    'SIKLUS_2_DONE',
];

const VALID_CASE_TYPES = new Set(['DENGUE', 'DHF', 'DSS', 'SUSPECTED_DENGUE']);

export type MapIndicator = 'all' | 'active' | 'clustered' | 'fogging';
export type MapPeriodType =
    'all' | 'bulanan' | 'triwulan' | 'semester' | 'tahunan';

export type MapFilterParams = {
    caseType?: string;
    indicator?: MapIndicator;
    kecamatan?: string;
    kelurahan?: string;
    periodType?: MapPeriodType;
    year?: number;
    periodValue?: number;
};

export type MapFilterOptions = {
    kecamatanList: string[];
    kelurahanList: Array<{
        name: string;
        kecamatan: string;
        hasBoundary: boolean;
    }>;
    years: number[];
    totalKelurahanCount: number;
    mappedKelurahanCount: number;
};

function buildMapReportConditions(
    actor: Actor,
    filters?: MapFilterParams,
): SQL[] {
    const conditions: SQL[] = [
        notInArray(reportsRS.status, EXCLUDED_MAP_STATUSES),
    ];

    const tenantCond = reportTenantScopeSql(actor);
    if (tenantCond) {
        conditions.push(tenantCond);
    }

    if (filters?.caseType && VALID_CASE_TYPES.has(filters.caseType)) {
        if (filters.caseType === 'DENGUE' || filters.caseType === 'DHF') {
            conditions.push(inArray(reportsRS.caseType, ['DENGUE', 'DHF']));
        } else {
            conditions.push(
                eq(
                    reportsRS.caseType,
                    filters.caseType as 'DSS' | 'SUSPECTED_DENGUE',
                ),
            );
        }
    }

    if (filters?.indicator === 'active') {
        conditions.push(
            notInArray(reportsRS.status, ACTIVE_CASE_EXCLUDED_STATUSES),
        );
    } else if (filters?.indicator === 'clustered') {
        conditions.push(isNotNull(reportsRS.clusterId));
    } else if (filters?.indicator === 'fogging') {
        conditions.push(inArray(reportsRS.status, FOGGING_STATUSES));
    }

    if (filters?.kecamatan?.trim()) {
        const kecLower = filters.kecamatan.trim().toLowerCase();
        conditions.push(
            sql`lower(btrim(coalesce(${reportsRS.kecamatan}, ''))) = ${kecLower}`,
        );
    }

    if (filters?.kelurahan?.trim()) {
        const kelLower = filters.kelurahan.trim().toLowerCase();
        conditions.push(
            sql`lower(btrim(coalesce(${reportsRS.kelurahan}, ''))) = ${kelLower}`,
        );
    }

    const periodType = filters?.periodType;
    const year = filters?.year;
    if (
        periodType &&
        periodType !== 'all' &&
        year &&
        Number.isInteger(year) &&
        year >= 2000 &&
        year <= 2100
    ) {
        const resolved = resolvePeriod({
            type: periodType,
            year,
            value: filters?.periodValue,
        });
        conditions.push(
            gte(reportsRS.admissionDate, resolved.start),
            lt(reportsRS.admissionDate, resolved.end),
        );
    } else if (
        (!periodType || periodType === 'all') &&
        year &&
        Number.isInteger(year) &&
        year >= 2000 &&
        year <= 2100
    ) {
        const resolved = resolvePeriod({ type: 'tahunan', year });
        conditions.push(
            gte(reportsRS.admissionDate, resolved.start),
            lt(reportsRS.admissionDate, resolved.end),
        );
    }

    return conditions;
}

export type FacilityPoint = {
    id: string;
    name: string;
    type: string;
    lat: number;
    lng: number;
    /** Reports that name this facility as the origin. */
    n: number;
};

/**
 * Facilities with a coordinate, for the map. Aggregates and institution names
 * only — no patient row is read, so the map cannot leak what the ledger hides.
 */
export async function facilityPoints(actor: Actor): Promise<FacilityPoint[]> {
    const institutionId = scopeToInstitution(actor);

    const conditions: SQL[] = [
        isNotNull(institutions.latitude),
        isNotNull(institutions.longitude),
        eq(institutions.isActive, true),
    ];
    if (institutionId) conditions.push(eq(institutions.id, institutionId));

    const rows = await getDb()
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
            lat: institutions.latitude,
            lng: institutions.longitude,
            n: count(reportsRS.id),
        })
        .from(institutions)
        .leftJoin(reportsRS, eq(reportsRS.institutionId, institutions.id))
        .where(and(...conditions))
        .groupBy(
            institutions.id,
            institutions.name,
            institutions.type,
            institutions.latitude,
            institutions.longitude,
        )
        .orderBy(sql`count(${reportsRS.id}) desc`, institutions.name);

    return rows.map((r) => ({
        ...r,
        lat: Number(r.lat),
        lng: Number(r.lng),
        n: Number(r.n),
    }));
}

export type KelurahanStat = { kelurahan: string; kecamatan: string; n: number };

/**
 * Kelurahan that appear in reports but sit in no active facility's coverage
 * list, so a gap is visible rather than hidden behind a blank map. Reads no
 * PII column, and is scoped like every other report aggregate.
 */
export async function uncoveredKelurahan(
    actor: Actor,
    limit = 25,
): Promise<{ rows: KelurahanStat[]; total: number }> {
    const tenantCond = reportTenantScopeSql(actor);

    const conditions: SQL[] = [
        notInArray(reportsRS.status, EXCLUDED_MAP_STATUSES),
        sql`${reportsRS.kelurahan} is not null and btrim(${reportsRS.kelurahan}) <> ''`,
        notExists(
            getDb()
                .select({ one: sql`1` })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                        // Mirror assignment.ts exactly: case- and whitespace-insensitive
                        // match against active PUSKESMAS coverage only.
                        sql`exists (
                            select 1 from unnest(${institutions.kelurahanList}) as k
                            where lower(btrim(k)) = lower(btrim(${reportsRS.kelurahan}))
                        )`,
                    ),
                ),
        ),
    ];
    if (tenantCond) {
        conditions.push(tenantCond);
    }

    const [rows, [totals]] = await Promise.all([
        getDb()
            .select({
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                n: count(),
            })
            .from(reportsRS)
            .where(and(...conditions))
            .groupBy(reportsRS.kelurahan, reportsRS.kecamatan)
            .orderBy(sql`count(*) desc`)
            .limit(limit),
        // count over distinct groups, not rows: one kelurahan is one gap.
        getDb()
            .select({ n: sql<number>`count(*)` })
            .from(
                getDb()
                    .select({
                        kelurahan: reportsRS.kelurahan,
                        kecamatan: reportsRS.kecamatan,
                    })
                    .from(reportsRS)
                    .where(and(...conditions))
                    .groupBy(reportsRS.kelurahan, reportsRS.kecamatan)
                    .as('gaps'),
            ),
    ]);

    return {
        rows: rows.map((r) => ({
            kelurahan: r.kelurahan ?? '—',
            kecamatan: r.kecamatan ?? '—',
            n: Number(r.n),
        })),
        total: Number(totals?.n ?? 0),
    };
}

export type KelurahanZone = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    boundaryGeojson: BoundaryGeoJson;
    puskesmasNames: string[];
    reportCount: number;
    byCaseType: Record<string, number>;
    byProgram?: {
        dbd: number;
        ghpr: number;
        paghbtb: number;
        lepto: number;
    };
};

/**
 * Saved kelurahan polygon boundaries for the analytics choropleth map.
 * Respects tenant scoping: a PUSKESMAS actor only sees its own coverage
 * kelurahan, while DINKES/ADMIN see all saved zones. Aggregates report counts
 * and classification breakdowns without PII.
 */
export async function kelurahanZones(
    actor: Actor,
    filters?: MapFilterParams,
): Promise<KelurahanZone[]> {
    const db = getDb();
    const institutionId = scopeToInstitution(actor);

    const puskesmasWhere =
        actor.role === 'PUSKESMAS' && institutionId
            ? and(
                  eq(institutions.type, 'PUSKESMAS'),
                  eq(institutions.id, institutionId),
              )
            : and(
                  eq(institutions.type, 'PUSKESMAS'),
                  eq(institutions.isActive, true),
              );

    const reportConditions: SQL[] = [
        sql`${reportsRS.kelurahan} is not null and btrim(${reportsRS.kelurahan}) <> ''`,
        ...buildMapReportConditions(actor, filters),
    ];

    const [kelRows, puskesmasRows, reportCountsByKelType] = await Promise.all([
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                boundaryGeojson: kelurahan.boundaryGeojson,
            })
            .from(kelurahan)
            .where(isNotNull(kelurahan.boundaryGeojson))
            .orderBy(kelurahan.kota, kelurahan.kecamatan, kelurahan.name),
        db
            .select({
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(puskesmasWhere),
        db
            .select({
                key: sql<string>`lower(btrim(${reportsRS.kelurahan}))`,
                caseType: reportsRS.caseType,
                n: count(),
            })
            .from(reportsRS)
            .where(and(...reportConditions))
            .groupBy(
                sql`lower(btrim(${reportsRS.kelurahan}))`,
                reportsRS.caseType,
            ),
    ]);

    const coverageMap = new Map<string, string[]>();
    for (const p of puskesmasRows) {
        for (const k of p.kelurahanList ?? []) {
            const norm = String(k ?? '')
                .trim()
                .toLowerCase();
            if (!norm) continue;
            const list = coverageMap.get(norm) ?? [];
            list.push(p.name);
            coverageMap.set(norm, list);
        }
    }

    const reportCountMap = new Map<string, number>();
    const caseTypeMap = new Map<string, Record<string, number>>();
    for (const r of reportCountsByKelType) {
        if (!r.key) continue;
        const n = Number(r.n);
        reportCountMap.set(r.key, (reportCountMap.get(r.key) ?? 0) + n);
        const normType = r.caseType === 'DHF' ? 'DENGUE' : r.caseType;
        const byType = caseTypeMap.get(r.key) ?? {};
        byType[normType] = (byType[normType] ?? 0) + n;
        caseTypeMap.set(r.key, byType);
    }

    const filterKecLower = filters?.kecamatan?.trim().toLowerCase() || null;
    const filterKelLower = filters?.kelurahan?.trim().toLowerCase() || null;

    return kelRows
        .filter((k) => {
            if (!k.boundaryGeojson) return false;
            const normName = k.name.trim().toLowerCase();
            const normKec = k.kecamatan.trim().toLowerCase();
            if (actor.role === 'PUSKESMAS' && !coverageMap.has(normName)) {
                return false;
            }
            if (filterKecLower && normKec !== filterKecLower) {
                return false;
            }
            if (filterKelLower && normName !== filterKelLower) {
                return false;
            }
            return true;
        })
        .map((k) => {
            const norm = k.name.trim().toLowerCase();
            return {
                id: k.id,
                name: k.name,
                kecamatan: k.kecamatan,
                kota: k.kota,
                boundaryGeojson: k.boundaryGeojson as BoundaryGeoJson,
                puskesmasNames: coverageMap.get(norm) ?? [],
                reportCount: reportCountMap.get(norm) ?? 0,
                byCaseType: caseTypeMap.get(norm) ?? {},
            };
        });
}

/**
 * Populates searchable Kecamatan, Kelurahan, and dynamic Year options for the
 * top Choropleth filter bar, plus boundary coverage counts.
 */
export async function getMapFilterOptions(
    actor: Actor,
): Promise<MapFilterOptions> {
    const db = getDb();
    const institutionId = scopeToInstitution(actor);
    const todayYear = todayJakartaParts().year;
    const tenantCond = reportTenantScopeSql(actor);

    const [kelRows, pkmRows, [yearRow]] = await Promise.all([
        db
            .select({
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                hasBoundary: sql<boolean>`${kelurahan.boundaryGeojson} is not null`,
            })
            .from(kelurahan)
            .orderBy(asc(kelurahan.kecamatan), asc(kelurahan.name)),
        actor.role === 'PUSKESMAS' && institutionId
            ? db
                  .select({ kelurahanList: institutions.kelurahanList })
                  .from(institutions)
                  .where(eq(institutions.id, institutionId))
                  .limit(1)
            : Promise.resolve([]),
        db
            .select({
                minYear: sql<
                    number | null
                >`extract(year from min(${reportsRS.admissionDate} at time zone 'Asia/Jakarta'))::int`,
                maxYear: sql<
                    number | null
                >`extract(year from max(${reportsRS.admissionDate} at time zone 'Asia/Jakarta'))::int`,
            })
            .from(reportsRS)
            .where(
                and(
                    notInArray(reportsRS.status, EXCLUDED_MAP_STATUSES),
                    tenantCond ?? sql`true`,
                ),
            ),
    ]);

    const covSet =
        actor.role === 'PUSKESMAS' && pkmRows[0]
            ? new Set(
                  (pkmRows[0].kelurahanList ?? [])
                      .map((k) =>
                          String(k ?? '')
                              .trim()
                              .toLowerCase(),
                      )
                      .filter(Boolean),
              )
            : null;

    const scopedKel = kelRows
        .map((k) => ({
            name: k.name.trim(),
            kecamatan: k.kecamatan.trim(),
            hasBoundary: Boolean(k.hasBoundary),
        }))
        .filter((k) =>
            covSet && covSet.size > 0 ? covSet.has(k.name.toLowerCase()) : true,
        );

    const kecamatanList = Array.from(
        new Set(scopedKel.map((k) => k.kecamatan).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b, 'id'));

    const minY = Math.min(todayYear - 1, yearRow?.minYear ?? todayYear);
    const maxY = Math.max(todayYear, yearRow?.maxYear ?? todayYear);
    const years: number[] = [];
    for (let y = maxY; y >= minY; y--) {
        years.push(y);
    }

    return {
        kecamatanList,
        kelurahanList: scopedKel,
        years,
        totalKelurahanCount: scopedKel.length,
        mappedKelurahanCount: scopedKel.filter((k) => k.hasBoundary).length,
    };
}

export type CaseProgram = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';

export type CaseGeoPoint = {
    id: string;
    reportNumber: string;
    lat: number;
    lng: number;
    status: string;
    caseType?: string;
    admissionDate?: Date | null;
    kelurahan: string | null;
    kecamatan?: string | null;
    clusterId: string | null;
    sourceType?: string | null;
    institutionName?: string | null;
    institutionType?: string | null;
    program?: CaseProgram;
    detailHref?: string;
    subtitle?: string | null;
};

/**
 * Non-PII geo coordinates of reported cases for Leaflet MarkerCluster & 100m
 * cluster radius ring visualization. Respects tenant scoping and map filters.
 */
export async function caseGeoPoints(
    actor: Actor,
    filters?: MapFilterParams,
): Promise<CaseGeoPoint[]> {
    const conditions: SQL[] = [
        isNotNull(reportsRS.latitude),
        isNotNull(reportsRS.longitude),
        ...buildMapReportConditions(actor, filters),
    ];

    const rows = await getDb()
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            lat: reportsRS.latitude,
            lng: reportsRS.longitude,
            status: reportsRS.status,
            caseType: reportsRS.caseType,
            admissionDate: reportsRS.admissionDate,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            clusterId: reportsRS.clusterId,
            sourceType: reportsRS.sourceType,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(and(...conditions))
        .orderBy(desc(reportsRS.admissionDate))
        .limit(500);

    return rows.map((r) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        lat: Number(r.lat),
        lng: Number(r.lng),
        status: r.status,
        caseType: r.caseType,
        admissionDate: r.admissionDate,
        kelurahan: r.kelurahan,
        kecamatan: r.kecamatan,
        clusterId: r.clusterId,
        sourceType: r.sourceType,
        institutionName: r.institutionName,
        institutionType: r.institutionType,
    }));
}

export type PublicKelurahanZone = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    boundaryGeojson: BoundaryGeoJson;
    reportCount: number;
    ghprCount: number;
    paghbtbCount: number;
    leptoCount: number;
};

/**
 * Zero-PII kelurahan choropleth boundaries with aggregate DBD, GHPR, PAGHBTB
 * & Leptospirosis counts for the public landing page map.
 */
export async function publicKelurahanZones(): Promise<PublicKelurahanZone[]> {
    const db = getDb();
    try {
        const [
            kelRows,
            countRows,
            ghprCountRows,
            paghbtbCountRows,
            leptoCountRows,
        ] = await Promise.all([
            db
                .select({
                    id: kelurahan.id,
                    name: kelurahan.name,
                    kecamatan: kelurahan.kecamatan,
                    kota: kelurahan.kota,
                    boundaryGeojson: kelurahan.boundaryGeojson,
                })
                .from(kelurahan)
                .where(isNotNull(kelurahan.boundaryGeojson))
                .orderBy(kelurahan.kota, kelurahan.kecamatan, kelurahan.name),
            db
                .select({
                    key: sql<string>`lower(btrim(${reportsRS.kelurahan}))`,
                    n: count(),
                })
                .from(reportsRS)
                .where(
                    and(
                        notInArray(reportsRS.status, EXCLUDED_MAP_STATUSES),
                        ne(reportsRS.status, 'REJECTED'),
                        sql`${reportsRS.kelurahan} is not null and btrim(${reportsRS.kelurahan}) <> ''`,
                    ),
                )
                .groupBy(sql`lower(btrim(${reportsRS.kelurahan}))`),
            db
                .select({
                    key: sql<string>`lower(btrim(${ghprReports.kelurahan}))`,
                    n: count(),
                })
                .from(ghprReports)
                .where(
                    and(
                        sql`${ghprReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                        sql`${ghprReports.kelurahan} is not null and btrim(${ghprReports.kelurahan}) <> ''`,
                    ),
                )
                .groupBy(sql`lower(btrim(${ghprReports.kelurahan}))`),
            db
                .select({
                    key: sql<string>`lower(btrim(coalesce(${paghbtbReports.incidentKelurahan}, ${paghbtbReports.kelurahan})))`,
                    n: count(),
                })
                .from(paghbtbReports)
                .where(
                    and(
                        sql`${paghbtbReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                        sql`coalesce(${paghbtbReports.incidentKelurahan}, ${paghbtbReports.kelurahan}) is not null and btrim(coalesce(${paghbtbReports.incidentKelurahan}, ${paghbtbReports.kelurahan})) <> ''`,
                    ),
                )
                .groupBy(
                    sql`lower(btrim(coalesce(${paghbtbReports.incidentKelurahan}, ${paghbtbReports.kelurahan})))`,
                ),
            db
                .select({
                    key: sql<string>`lower(btrim(${leptospirosisReports.kelurahan}))`,
                    n: count(),
                })
                .from(leptospirosisReports)
                .where(
                    and(
                        sql`${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                        sql`${leptospirosisReports.kelurahan} is not null and btrim(${leptospirosisReports.kelurahan}) <> ''`,
                    ),
                )
                .groupBy(sql`lower(btrim(${leptospirosisReports.kelurahan}))`),
        ]);

        const countMap = new Map<string, number>();
        for (const r of countRows) {
            if (r.key) countMap.set(r.key, Number(r.n));
        }
        const ghprCountMap = new Map<string, number>();
        for (const r of ghprCountRows) {
            if (r.key) ghprCountMap.set(r.key, Number(r.n));
        }
        const paghbtbCountMap = new Map<string, number>();
        for (const r of paghbtbCountRows) {
            if (r.key) paghbtbCountMap.set(r.key, Number(r.n));
        }
        const leptoCountMap = new Map<string, number>();
        for (const r of leptoCountRows) {
            if (r.key) leptoCountMap.set(r.key, Number(r.n));
        }

        return kelRows
            .filter((k) => Boolean(k.boundaryGeojson))
            .map((k) => {
                const key = k.name.trim().toLowerCase();
                return {
                    id: k.id,
                    name: k.name,
                    kecamatan: k.kecamatan,
                    kota: k.kota,
                    boundaryGeojson: k.boundaryGeojson as BoundaryGeoJson,
                    reportCount: countMap.get(key) ?? 0,
                    ghprCount: ghprCountMap.get(key) ?? 0,
                    paghbtbCount: paghbtbCountMap.get(key) ?? 0,
                    leptoCount: leptoCountMap.get(key) ?? 0,
                };
            });
    } catch {
        return [];
    }
}

export type PublicPaghbtbGeoPoint = {
    id: string;
    lat: number;
    lng: number;
    agentCategory: string;
    agentType: string;
    envenomationGrade: string;
    antivenomGiven: boolean;
    kelurahan: string | null;
    kecamatan: string | null;
    createdAt: Date;
};

/**
 * Public-safe PAGHBTB (Hewan Berbisa & Tumbuhan Beracun) distribution
 * without patient identifiers. Only plots cases WITH valid recorded GPS
 * coordinates (coarsened to ~330 m + deterministic opaque jitter). Cases
 * without GPS are counted into kelurahan choropleth zones only.
 */
export async function publicPaghbtbPoints(): Promise<PublicPaghbtbGeoPoint[]> {
    try {
        const rows = await getDb()
            .select({
                id: paghbtbReports.id,
                lat: paghbtbReports.latitude,
                lng: paghbtbReports.longitude,
                agentCategory: paghbtbReports.agentCategory,
                agentType: paghbtbReports.agentType,
                envenomationGrade: paghbtbReports.envenomationGrade,
                antivenomGiven: paghbtbReports.antivenomGiven,
                kelurahan: paghbtbReports.kelurahan,
                incidentKelurahan: paghbtbReports.incidentKelurahan,
                kecamatan: paghbtbReports.kecamatan,
                incidentKecamatan: paghbtbReports.incidentKecamatan,
                incidentAt: paghbtbReports.incidentAt,
            })
            .from(paghbtbReports)
            .where(
                and(
                    isNotNull(paghbtbReports.latitude),
                    isNotNull(paghbtbReports.longitude),
                    sql`${paghbtbReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                ),
            )
            .orderBy(desc(paghbtbReports.incidentAt))
            .limit(300);

        const GRID = 0.003;
        const points: PublicPaghbtbGeoPoint[] = [];

        for (const r of rows) {
            if (!isFiniteCoord(r.lat, r.lng)) continue;

            const baseLat = Number(r.lat);
            const baseLng = Number(r.lng);
            const kelName = r.incidentKelurahan ?? r.kelurahan;

            const digest = createHash('sha256')
                .update(`public-paghbtb-map:${r.id}`)
                .digest();
            const jLat = (digest.readUInt16BE(0) / 0xffff - 0.5) * 0.002;
            const jLng = (digest.readUInt16BE(2) / 0xffff - 0.5) * 0.002;
            const coarsenedLat = Math.round(baseLat / GRID) * GRID + jLat;
            const coarsenedLng = Math.round(baseLng / GRID) * GRID + jLng;
            const dayOnly = new Date(
                Date.UTC(
                    r.incidentAt.getUTCFullYear(),
                    r.incidentAt.getUTCMonth(),
                    r.incidentAt.getUTCDate(),
                ),
            );

            points.push({
                id: `pub-paghbtb-${digest.subarray(4, 12).toString('hex')}`,
                lat: Number(coarsenedLat.toFixed(4)),
                lng: Number(coarsenedLng.toFixed(4)),
                agentCategory: r.agentCategory,
                agentType: r.agentType,
                envenomationGrade: r.envenomationGrade,
                antivenomGiven: r.antivenomGiven,
                kelurahan: kelName ?? null,
                kecamatan: r.incidentKecamatan ?? r.kecamatan ?? null,
                createdAt: dayOnly,
            });
        }

        return points;
    } catch {
        return [];
    }
}

export type PublicLeptoGeoPoint = {
    id: string;
    lat: number;
    lng: number;
    caseClass: string;
    isKlbAlert: boolean;
    kelurahan: string | null;
    kecamatan: string | null;
    createdAt: Date;
};

/**
 * Public-safe Leptospirosis distribution without patient identifiers. Only
 * plots cases WITH valid recorded GPS coordinates (coarsened to ~330 m +
 * deterministic opaque jitter). Cases without GPS are counted into kelurahan
 * choropleth zones only.
 */
export async function publicLeptoPoints(): Promise<PublicLeptoGeoPoint[]> {
    try {
        const rows = await getDb()
            .select({
                id: leptospirosisReports.id,
                lat: leptospirosisReports.latitude,
                lng: leptospirosisReports.longitude,
                caseClass: leptospirosisReports.caseClass,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                onsetDate: leptospirosisReports.onsetDate,
            })
            .from(leptospirosisReports)
            .where(
                and(
                    isNotNull(leptospirosisReports.latitude),
                    isNotNull(leptospirosisReports.longitude),
                    sql`${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                ),
            )
            .orderBy(desc(leptospirosisReports.onsetDate))
            .limit(300);

        const GRID = 0.003;
        const points: PublicLeptoGeoPoint[] = [];

        for (const r of rows) {
            if (!isFiniteCoord(r.lat, r.lng)) continue;

            const baseLat = Number(r.lat);
            const baseLng = Number(r.lng);
            const digest = createHash('sha256')
                .update(`public-lepto-map:${r.id}`)
                .digest();
            const jLat = (digest.readUInt16BE(0) / 0xffff - 0.5) * 0.002;
            const jLng = (digest.readUInt16BE(2) / 0xffff - 0.5) * 0.002;
            const coarsenedLat = Math.round(baseLat / GRID) * GRID + jLat;
            const coarsenedLng = Math.round(baseLng / GRID) * GRID + jLng;
            const dayOnly = new Date(
                Date.UTC(
                    r.onsetDate.getUTCFullYear(),
                    r.onsetDate.getUTCMonth(),
                    r.onsetDate.getUTCDate(),
                ),
            );

            points.push({
                id: `pub-lepto-${digest.subarray(4, 12).toString('hex')}`,
                lat: Number(coarsenedLat.toFixed(4)),
                lng: Number(coarsenedLng.toFixed(4)),
                caseClass: r.caseClass,
                isKlbAlert: r.isKlbAlert,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                createdAt: dayOnly,
            });
        }

        return points;
    } catch {
        return [];
    }
}

export type PublicGhprGeoPoint = {
    id: string;
    lat: number;
    lng: number;
    exposureCategory: string;
    animalType: string;
    kelurahan: string | null;
    kecamatan: string | null;
    createdAt: Date;
};

export type PublicRabiesCenterPin = {
    id: string;
    name: string;
    type: string;
    lat: number;
    lng: number;
    address: string | null;
    phoneNumber: string | null;
};

/**
 * Public-safe GHPR (Rabies) case distribution without patient identifiers,
 * NIK, or exact home coordinates. Only plots cases WITH valid recorded GPS
 * coordinates (domicile or incident), coarsened to ~330 m + opaque jitter.
 * Cases without GPS are counted into kelurahan choropleth zones only.
 */
export async function publicGhprPoints(): Promise<PublicGhprGeoPoint[]> {
    try {
        const rows = await getDb()
            .select({
                id: ghprReports.id,
                lat: ghprReports.latitude,
                lng: ghprReports.longitude,
                incLat: ghprReports.incidentLatitude,
                incLng: ghprReports.incidentLongitude,
                exposureCategory: ghprReports.exposureCategory,
                animalType: ghprReports.animalType,
                kelurahan: ghprReports.kelurahan,
                kecamatan: ghprReports.kecamatan,
                incidentAt: ghprReports.incidentAt,
            })
            .from(ghprReports)
            .where(
                sql`${ghprReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
            )
            .orderBy(desc(ghprReports.incidentAt))
            .limit(300);

        const GRID = 0.003;
        const points: PublicGhprGeoPoint[] = [];

        for (const r of rows) {
            const hasDomicile = isFiniteCoord(r.lat, r.lng);
            const hasIncident = isFiniteCoord(r.incLat, r.incLng);
            if (!hasDomicile && !hasIncident) continue;

            const baseLat = Number(hasDomicile ? r.lat : r.incLat);
            const baseLng = Number(hasDomicile ? r.lng : r.incLng);

            const digest = createHash('sha256')
                .update(`public-ghpr-map:${r.id}`)
                .digest();
            const jLat = (digest.readUInt16BE(0) / 0xffff - 0.5) * 0.002;
            const jLng = (digest.readUInt16BE(2) / 0xffff - 0.5) * 0.002;
            const coarsenedLat = Math.round(baseLat / GRID) * GRID + jLat;
            const coarsenedLng = Math.round(baseLng / GRID) * GRID + jLng;
            const dayOnly = new Date(
                Date.UTC(
                    r.incidentAt.getUTCFullYear(),
                    r.incidentAt.getUTCMonth(),
                    r.incidentAt.getUTCDate(),
                ),
            );

            points.push({
                id: `pub-ghpr-${digest.subarray(4, 12).toString('hex')}`,
                lat: Number(coarsenedLat.toFixed(4)),
                lng: Number(coarsenedLng.toFixed(4)),
                exposureCategory: r.exposureCategory,
                animalType: r.animalType,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                createdAt: dayOnly,
            });
        }

        return points;
    } catch {
        return [];
    }
}

/**
 * Public directory pins for active Rabies Center facilities with coordinates.
 */
export async function publicRabiesCenterPins(): Promise<
    PublicRabiesCenterPin[]
> {
    try {
        const rows = await getDb()
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                lat: institutions.latitude,
                lng: institutions.longitude,
                address: institutions.address,
                phoneNumber: institutions.phoneNumber,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.isActive, true),
                    eq(institutions.isRabiesCenter, true),
                    isNotNull(institutions.latitude),
                    isNotNull(institutions.longitude),
                ),
            )
            .orderBy(asc(institutions.name))
            .limit(24);

        return rows.map((r) => ({
            id: r.id,
            name: r.name,
            type: r.type,
            lat: Number(r.lat),
            lng: Number(r.lng),
            address: r.address,
            phoneNumber: r.phoneNumber,
        }));
    } catch {
        return [];
    }
}

export type PublicCaseGeoPoint = {
    id: string;
    lat: number;
    lng: number;
    caseType: string;
    kelurahan: string | null;
    clusterId: string | null;
    createdAt: Date;
};

/**
 * Public-safe case distribution without patient identifiers, names, NIK, exact
 * home coordinates, or real database IDs. Coordinates are snapped to a ~350 m
 * grid with a deterministic per-case offset so home addresses cannot be
 * reverse-geocoded from the public landing page.
 */
export async function publicCasePoints(): Promise<PublicCaseGeoPoint[]> {
    const rows = await getDb()
        .select({
            id: reportsRS.id,
            lat: reportsRS.latitude,
            lng: reportsRS.longitude,
            caseType: reportsRS.caseType,
            kelurahan: reportsRS.kelurahan,
            clusterId: reportsRS.clusterId,
            createdAt: reportsRS.createdAt,
        })
        .from(reportsRS)
        .where(
            and(
                isNotNull(reportsRS.latitude),
                isNotNull(reportsRS.longitude),
                ne(reportsRS.status, 'DRAFT'),
                ne(reportsRS.status, 'REJECTED'),
            ),
        )
        .orderBy(desc(reportsRS.createdAt))
        .limit(300);

    // ~330m grid step (0.003 deg) + deterministic ±110m jitter from opaque hash
    const GRID = 0.003;
    return rows.map((r) => {
        const digest = createHash('sha256')
            .update(`public-map:${r.id}`)
            .digest();
        const jLat = (digest.readUInt16BE(0) / 0xffff - 0.5) * 0.002;
        const jLng = (digest.readUInt16BE(2) / 0xffff - 0.5) * 0.002;
        const coarsenedLat = Math.round(Number(r.lat) / GRID) * GRID + jLat;
        const coarsenedLng = Math.round(Number(r.lng) / GRID) * GRID + jLng;
        const dayOnly = new Date(
            Date.UTC(
                r.createdAt.getUTCFullYear(),
                r.createdAt.getUTCMonth(),
                r.createdAt.getUTCDate(),
            ),
        );
        return {
            id: `pub-${digest.subarray(4, 12).toString('hex')}`,
            lat: Number(coarsenedLat.toFixed(4)),
            lng: Number(coarsenedLng.toFixed(4)),
            caseType: r.caseType,
            kelurahan: r.kelurahan,
            clusterId: r.clusterId
                ? `cl-${createHash('sha256').update(r.clusterId).digest('hex').slice(0, 8)}`
                : null,
            createdAt: dayOnly,
        };
    });
}

export type DashboardMultiProgramMapData = {
    points: FacilityPoint[];
    zones: KelurahanZone[];
    cases: CaseGeoPoint[];
    stats: {
        totalCases: number;
        gpsCases: number;
        zoneOnlyCases: number;
        byProgram: {
            dbd: number;
            ghpr: number;
            paghbtb: number;
            lepto: number;
        };
    };
};

function isFiniteCoord(
    lat: number | null | undefined,
    lng: number | null | undefined,
): lat is number {
    return (
        lat !== null &&
        lat !== undefined &&
        lng !== null &&
        lng !== undefined &&
        Number.isFinite(Number(lat)) &&
        Number.isFinite(Number(lng)) &&
        !(Number(lat) === 0 && Number(lng) === 0)
    );
}

/**
 * Multi-program dashboard map loader.
 * - Cases WITH valid GPS coordinates are plotted as exact map pins (with
 *   program color coding and direct links to their module detail page).
 * - Cases WITHOUT GPS coordinates are NOT plotted as guessed pins; instead
 *   they are counted into their kelurahan choropleth zone only.
 * - Strictly respects per-module RBAC & tenant scoping.
 */
export async function dashboardMultiProgramMapData(
    actor: Actor,
    opts: {
        dbd: boolean;
        ghpr: boolean;
        paghbtb: boolean;
        lepto: boolean;
        dkpppOnly?: boolean;
    },
): Promise<DashboardMultiProgramMapData> {
    const db = getDb();
    const institutionId = scopeToInstitution(actor);

    const dbdPromise = opts.dbd
        ? (() => {
              const conds: SQL[] = [
                  notInArray(reportsRS.status, EXCLUDED_MAP_STATUSES),
                  ne(reportsRS.status, 'REJECTED'),
              ];
              const scope = reportTenantScopeSql(actor);
              if (scope) conds.push(scope);
              return db
                  .select({
                      id: reportsRS.id,
                      reportNumber: reportsRS.reportNumber,
                      lat: reportsRS.latitude,
                      lng: reportsRS.longitude,
                      status: reportsRS.status,
                      caseType: reportsRS.caseType,
                      admissionDate: reportsRS.admissionDate,
                      kelurahan: reportsRS.kelurahan,
                      kecamatan: reportsRS.kecamatan,
                      clusterId: reportsRS.clusterId,
                      sourceType: reportsRS.sourceType,
                      institutionName: institutions.name,
                      institutionType: institutions.type,
                  })
                  .from(reportsRS)
                  .leftJoin(
                      institutions,
                      eq(institutions.id, reportsRS.institutionId),
                  )
                  .where(and(...conds))
                  .orderBy(desc(reportsRS.admissionDate))
                  .limit(500);
          })()
        : Promise.resolve([]);

    const ghprPromise =
        opts.ghpr || opts.dkpppOnly
            ? (() => {
                  const conds: SQL[] = [
                      sql`${ghprReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
                  ];
                  const scope = ghprTenantScopeSql(actor);
                  if (scope) conds.push(scope);
                  return db
                      .select({
                          id: ghprReports.id,
                          reportNumber: ghprReports.reportNumber,
                          lat: ghprReports.latitude,
                          lng: ghprReports.longitude,
                          incLat: ghprReports.incidentLatitude,
                          incLng: ghprReports.incidentLongitude,
                          status: ghprReports.status,
                          exposureCategory: ghprReports.exposureCategory,
                          animalType: ghprReports.animalType,
                          incidentAt: ghprReports.incidentAt,
                          kelurahan: ghprReports.kelurahan,
                          kecamatan: ghprReports.kecamatan,
                          sourceType: ghprReports.sourceType,
                          institutionName: institutions.name,
                          institutionType: institutions.type,
                      })
                      .from(ghprReports)
                      .leftJoin(
                          institutions,
                          eq(institutions.id, ghprReports.institutionId),
                      )
                      .where(and(...conds))
                      .orderBy(desc(ghprReports.incidentAt))
                      .limit(500);
              })()
            : Promise.resolve([]);

    const paghbtbPromise = opts.paghbtb
        ? (() => {
              const conds: SQL[] = [
                  sql`${paghbtbReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
              ];
              const scope = paghbtbTenantScopeSql(actor);
              if (scope) conds.push(scope);
              return db
                  .select({
                      id: paghbtbReports.id,
                      reportNumber: paghbtbReports.reportNumber,
                      lat: paghbtbReports.latitude,
                      lng: paghbtbReports.longitude,
                      status: paghbtbReports.status,
                      agentType: paghbtbReports.agentType,
                      envenomationGrade: paghbtbReports.envenomationGrade,
                      incidentAt: paghbtbReports.incidentAt,
                      kelurahan: paghbtbReports.kelurahan,
                      incidentKelurahan: paghbtbReports.incidentKelurahan,
                      kecamatan: paghbtbReports.kecamatan,
                      incidentKecamatan: paghbtbReports.incidentKecamatan,
                      sourceType: paghbtbReports.sourceType,
                      institutionName: institutions.name,
                      institutionType: institutions.type,
                  })
                  .from(paghbtbReports)
                  .leftJoin(
                      institutions,
                      eq(institutions.id, paghbtbReports.institutionId),
                  )
                  .where(and(...conds))
                  .orderBy(desc(paghbtbReports.incidentAt))
                  .limit(500);
          })()
        : Promise.resolve([]);

    const leptoPromise = opts.lepto
        ? (() => {
              const conds: SQL[] = [
                  sql`${leptospirosisReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
              ];
              const scope = leptoTenantScopeSql(actor);
              if (scope) conds.push(scope);
              return db
                  .select({
                      id: leptospirosisReports.id,
                      reportNumber: leptospirosisReports.reportNumber,
                      lat: leptospirosisReports.latitude,
                      lng: leptospirosisReports.longitude,
                      status: leptospirosisReports.status,
                      caseClass: leptospirosisReports.caseClass,
                      onsetDate: leptospirosisReports.onsetDate,
                      kelurahan: leptospirosisReports.kelurahan,
                      kecamatan: leptospirosisReports.kecamatan,
                      sourceType: leptospirosisReports.sourceType,
                      institutionName: institutions.name,
                      institutionType: institutions.type,
                  })
                  .from(leptospirosisReports)
                  .leftJoin(
                      institutions,
                      eq(institutions.id, leptospirosisReports.institutionId),
                  )
                  .where(and(...conds))
                  .orderBy(desc(leptospirosisReports.onsetDate))
                  .limit(500);
          })()
        : Promise.resolve([]);

    const [
        points,
        kelRows,
        pkmRows,
        dbdRows,
        ghprRows,
        paghbtbRows,
        leptoRows,
    ] = await Promise.all([
        facilityPoints(actor),
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                boundaryGeojson: kelurahan.boundaryGeojson,
            })
            .from(kelurahan)
            .where(isNotNull(kelurahan.boundaryGeojson))
            .orderBy(kelurahan.kota, kelurahan.kecamatan, kelurahan.name),
        db
            .select({
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            ),
        dbdPromise,
        ghprPromise,
        paghbtbPromise,
        leptoPromise,
    ]);

    const cases: CaseGeoPoint[] = [];
    let zoneOnlyCases = 0;
    const byProgramTotal = { dbd: 0, ghpr: 0, paghbtb: 0, lepto: 0 };

    const zoneProgMap = new Map<
        string,
        { dbd: number; ghpr: number; paghbtb: number; lepto: number }
    >();
    const zoneCaseTypeMap = new Map<string, Record<string, number>>();
    const touchedKelKeys = new Set<string>();

    const bumpZone = (
        kelName: string | null | undefined,
        prog: 'dbd' | 'ghpr' | 'paghbtb' | 'lepto',
        caseTypeKey?: string,
    ) => {
        const k = kelName?.trim().toLowerCase();
        if (!k) return;
        touchedKelKeys.add(k);
        const cur = zoneProgMap.get(k) ?? {
            dbd: 0,
            ghpr: 0,
            paghbtb: 0,
            lepto: 0,
        };
        cur[prog] += 1;
        zoneProgMap.set(k, cur);
        if (caseTypeKey) {
            const types = zoneCaseTypeMap.get(k) ?? {};
            types[caseTypeKey] = (types[caseTypeKey] ?? 0) + 1;
            zoneCaseTypeMap.set(k, types);
        }
    };

    for (const r of dbdRows) {
        byProgramTotal.dbd += 1;
        bumpZone(r.kelurahan, 'dbd', r.caseType);
        if (isFiniteCoord(r.lat, r.lng)) {
            cases.push({
                id: r.id,
                reportNumber: r.reportNumber,
                lat: Number(r.lat),
                lng: Number(r.lng),
                status: r.status,
                caseType: r.caseType,
                admissionDate: r.admissionDate,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                clusterId: r.clusterId,
                sourceType: r.sourceType,
                institutionName: r.institutionName,
                institutionType: r.institutionType,
                program: 'DBD',
                detailHref: `/laporan/${r.id}`,
                subtitle: r.caseType,
            });
        } else {
            zoneOnlyCases += 1;
        }
    }

    for (const r of ghprRows) {
        byProgramTotal.ghpr += 1;
        bumpZone(r.kelurahan, 'ghpr');
        const hasDomicile = isFiniteCoord(r.lat, r.lng);
        const hasIncident = isFiniteCoord(r.incLat, r.incLng);
        if (hasDomicile || hasIncident) {
            cases.push({
                id: r.id,
                reportNumber: r.reportNumber,
                lat: Number(hasDomicile ? r.lat : r.incLat),
                lng: Number(hasDomicile ? r.lng : r.incLng),
                status: r.status,
                caseType: r.exposureCategory,
                admissionDate: r.incidentAt,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                clusterId: null,
                sourceType: r.sourceType,
                institutionName: r.institutionName,
                institutionType: r.institutionType,
                program: 'GHPR',
                detailHref: opts.dkpppOnly
                    ? `/ghpr/pemantauan/${r.id}`
                    : `/ghpr/${r.id}`,
                subtitle: `${r.animalType} · ${r.exposureCategory}`,
            });
        } else {
            zoneOnlyCases += 1;
        }
    }

    for (const r of paghbtbRows) {
        byProgramTotal.paghbtb += 1;
        const kelName = r.incidentKelurahan ?? r.kelurahan;
        bumpZone(kelName, 'paghbtb');
        if (isFiniteCoord(r.lat, r.lng)) {
            cases.push({
                id: r.id,
                reportNumber: r.reportNumber,
                lat: Number(r.lat),
                lng: Number(r.lng),
                status: r.status,
                caseType: r.envenomationGrade,
                admissionDate: r.incidentAt,
                kelurahan: kelName,
                kecamatan: r.incidentKecamatan ?? r.kecamatan,
                clusterId: null,
                sourceType: r.sourceType,
                institutionName: r.institutionName,
                institutionType: r.institutionType,
                program: 'PAGHBTB',
                detailHref: `/paghbtb/${r.id}`,
                subtitle: `${r.agentType} · ${r.envenomationGrade}`,
            });
        } else {
            zoneOnlyCases += 1;
        }
    }

    for (const r of leptoRows) {
        byProgramTotal.lepto += 1;
        bumpZone(r.kelurahan, 'lepto');
        if (isFiniteCoord(r.lat, r.lng)) {
            cases.push({
                id: r.id,
                reportNumber: r.reportNumber,
                lat: Number(r.lat),
                lng: Number(r.lng),
                status: r.status,
                caseType: r.caseClass,
                admissionDate: r.onsetDate,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                clusterId: null,
                sourceType: r.sourceType,
                institutionName: r.institutionName,
                institutionType: r.institutionType,
                program: 'LEPTO',
                detailHref: `/lepto/${r.id}`,
                subtitle: r.caseClass,
            });
        } else {
            zoneOnlyCases += 1;
        }
    }

    // Build puskesmas coverage map for tooltips + tenant filtering
    const kelToPkm = new Map<string, string[]>();
    const pkmCoverage = new Set<string>();
    for (const p of pkmRows) {
        for (const rawKel of p.kelurahanList ?? []) {
            const k = rawKel.trim().toLowerCase();
            if (!k) continue;
            const list = kelToPkm.get(k) ?? [];
            list.push(p.name);
            kelToPkm.set(k, list);
        }
    }
    if (actor.role === 'PUSKESMAS' && institutionId) {
        const [selfInst] = await db
            .select({ kelurahanList: institutions.kelurahanList })
            .from(institutions)
            .where(eq(institutions.id, institutionId))
            .limit(1);
        for (const rawKel of selfInst?.kelurahanList ?? []) {
            const k = rawKel.trim().toLowerCase();
            if (k) pkmCoverage.add(k);
        }
    }

    const zones: KelurahanZone[] = kelRows
        .filter((k) => {
            if (!k.boundaryGeojson) return false;
            const key = k.name.trim().toLowerCase();
            if (actor.role === 'PUSKESMAS') {
                return pkmCoverage.has(key) || touchedKelKeys.has(key);
            }
            if (actor.role === 'RUMAH_SAKIT') {
                return touchedKelKeys.has(key);
            }
            return true;
        })
        .map((k) => {
            const key = k.name.trim().toLowerCase();
            const prog = zoneProgMap.get(key) ?? {
                dbd: 0,
                ghpr: 0,
                paghbtb: 0,
                lepto: 0,
            };
            const reportCount =
                prog.dbd + prog.ghpr + prog.paghbtb + prog.lepto;
            return {
                id: k.id,
                name: k.name,
                kecamatan: k.kecamatan,
                kota: k.kota,
                boundaryGeojson: k.boundaryGeojson as BoundaryGeoJson,
                puskesmasNames: kelToPkm.get(key) ?? [],
                reportCount,
                byCaseType: zoneCaseTypeMap.get(key) ?? {},
                byProgram: prog,
            };
        });

    const totalCases =
        byProgramTotal.dbd +
        byProgramTotal.ghpr +
        byProgramTotal.paghbtb +
        byProgramTotal.lepto;

    return {
        points,
        zones,
        cases,
        stats: {
            totalCases,
            gpsCases: cases.length,
            zoneOnlyCases,
            byProgram: byProgramTotal,
        },
    };
}
