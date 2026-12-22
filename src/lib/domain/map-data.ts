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
    paghbtbReports,
    reportsRS,
} from '@/db/schema';
import {
    type BoundaryGeoJson,
    computeBoundaryBounds,
} from '@/lib/geo/boundary-schema';
import { type Actor, scopeToInstitution } from '@/lib/session';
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
};

/**
 * Zero-PII kelurahan choropleth boundaries with aggregate DBD, GHPR & PAGHBTB
 * counts for the public landing page map.
 */
export async function publicKelurahanZones(): Promise<PublicKelurahanZone[]> {
    const db = getDb();
    try {
        const [kelRows, countRows, ghprCountRows, paghbtbCountRows] =
            await Promise.all([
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
                    .orderBy(
                        kelurahan.kota,
                        kelurahan.kecamatan,
                        kelurahan.name,
                    ),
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
 * without patient identifiers. Uses kelurahan polygon centroid coarsened to
 * ~330 m + deterministic opaque jitter.
 */
export async function publicPaghbtbPoints(
    zones: PublicKelurahanZone[] = [],
): Promise<PublicPaghbtbGeoPoint[]> {
    try {
        const kelCentroidMap = new Map<string, [number, number]>();
        for (const z of zones) {
            const b = computeBoundaryBounds(z.boundaryGeojson);
            if (b) {
                kelCentroidMap.set(z.name.trim().toLowerCase(), [
                    (b[0][0] + b[1][0]) / 2,
                    (b[0][1] + b[1][1]) / 2,
                ]);
            }
        }

        const rows = await getDb()
            .select({
                id: paghbtbReports.id,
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
                sql`${paghbtbReports.status} not in ('DRAFT', 'REJECTED', 'ARCHIVED_CROSS_BORDER')`,
            )
            .orderBy(desc(paghbtbReports.incidentAt))
            .limit(300);

        const GRID = 0.003;
        const points: PublicPaghbtbGeoPoint[] = [];

        for (const r of rows) {
            const kelName = r.incidentKelurahan ?? r.kelurahan;
            const kelKey = kelName?.trim().toLowerCase();
            const centroid = kelKey ? kelCentroidMap.get(kelKey) : undefined;
            if (!centroid) continue;

            const [baseLat, baseLng] = centroid;
            if (!Number.isFinite(baseLat) || !Number.isFinite(baseLng)) {
                continue;
            }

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
 * NIK, or exact home coordinates. Uses recorded coordinates or falls back to
 * the patient's kelurahan polygon centroid, coarsened to ~330 m + opaque jitter.
 */
export async function publicGhprPoints(
    zones: PublicKelurahanZone[] = [],
): Promise<PublicGhprGeoPoint[]> {
    try {
        const kelCentroidMap = new Map<string, [number, number]>();
        for (const z of zones) {
            const b = computeBoundaryBounds(z.boundaryGeojson);
            if (b) {
                kelCentroidMap.set(z.name.trim().toLowerCase(), [
                    (b[0][0] + b[1][0]) / 2,
                    (b[0][1] + b[1][1]) / 2,
                ]);
            }
        }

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
            let baseLat =
                r.lat !== null && r.lng !== null
                    ? Number(r.lat)
                    : r.incLat !== null && r.incLng !== null
                      ? Number(r.incLat)
                      : null;
            let baseLng =
                r.lat !== null && r.lng !== null
                    ? Number(r.lng)
                    : r.incLat !== null && r.incLng !== null
                      ? Number(r.incLng)
                      : null;

            if (baseLat === null || baseLng === null) {
                const kelKey = r.kelurahan?.trim().toLowerCase();
                const centroid = kelKey
                    ? kelCentroidMap.get(kelKey)
                    : undefined;
                if (centroid) {
                    baseLat = centroid[0];
                    baseLng = centroid[1];
                }
            }

            if (
                baseLat === null ||
                baseLng === null ||
                !Number.isFinite(baseLat) ||
                !Number.isFinite(baseLng)
            ) {
                continue;
            }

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
