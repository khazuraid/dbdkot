import {
    and,
    asc,
    desc,
    eq,
    exists,
    gte,
    inArray,
    lt,
    notInArray,
    type SQL,
    sql,
} from 'drizzle-orm';
import { andAll, orAny } from '@/db/sql-helpers';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import {
    foggingCycles,
    institutions,
    kelurahan as kelurahanTable,
    reportsPE,
    reportsRS,
} from '@/db/schema';
import { decryptPii } from '@/lib/crypto';
import { isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import type { ReportStatus } from './report-labels';
import {
    getIsoWeekJakarta,
    getIsoWeeksInYear,
    type PeriodSpec,
    resolvePeriod,
    todayJakartaParts,
    toWibParts,
    wibMidnight,
} from './report-period';
import {
    type AgeBracketKey,
    type AgeGroupBy,
    type BreadcrumbItem,
    buildAgeReportFromRecords,
    buildDailyCaseReportsFromRecords,
    buildFaskesDiscoveryReportFromRecords,
    buildSkeletonEntries,
    classifyPeComplianceBucket,
    computePeResponseHours,
    type DailyCaseReportsResult,
    type DiagnosisKey,
    type DrillLevel,
    diagnosisLabel,
    type EndemicityResult,
    type EndemicityRow,
    type EndemicityStatus,
    type EpiWeekReportResult,
    type EpiWeekRow,
    extractRtRw,
    type FaskesCategory,
    type FaskesDiscoveryResult,
    formatRtRwLabel,
    type NormalizedSurveillanceRecord,
    type PeComplianceResult,
    type PeComplianceRow,
    parseRtRwNumber,
    resolveFaskesPenemu,
    resolveRecordGroupKey,
    type SkeletonEntry,
    type SurveillanceReportResult,
    sortGroupKeysForLevel,
    type WilayahKelurahanOption,
    type WilayahScope,
} from './surveillance-types';

export * from './surveillance-excel';
export * from './surveillance-types';

const EXCLUDED_REPORT_STATUSES: ReportStatus[] = [
    'DRAFT',
    'ARCHIVED_CROSS_BORDER',
];

const VALID_PE_STATUSES = ['SUBMITTED', 'VERIFIED'] as const;

export function getEpiWeek(d: Date): number {
    return getIsoWeekJakarta(d).week;
}

function validUuid(v?: string | null): string | undefined {
    return v && isValidUuid(v) ? v : undefined;
}

function isValidRtCounts(arr: unknown): arr is number[] {
    return (
        Array.isArray(arr) &&
        arr.length >= 1 &&
        arr.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 1)
    );
}

function safeTrim(v: unknown): string {
    return typeof v === 'string' ? v.trim() : '';
}

function toValidDateOrNull(v: unknown): Date | null {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d;
}

async function attachObservedRtRw(
    actor: Actor,
    kelList: WilayahKelurahanOption[],
): Promise<WilayahKelurahanOption[]> {
    if (kelList.length === 0 || actor.role === 'RUMAH_SAKIT') return kelList;

    const db = getDb();
    const scopedInst = validUuid(scopeToInstitution(actor));
    const conditions: SQL[] = [
        notInArray(reportsRS.status, EXCLUDED_REPORT_STATUSES),
        sql`coalesce(btrim(${reportsRS.kelurahan}), '') <> ''`,
    ];
    if (actor.role === 'PUSKESMAS' && scopedInst) {
        conditions.push(
            orAny(
                eq(reportsRS.assignedPuskesmasId, scopedInst),
                eq(reportsRS.institutionId, scopedInst),
                eq(reportsRS.sourceInstitutionId, scopedInst),
            ),
        );
    }

    const rows = await db
        .select({
            kelurahan: reportsRS.kelurahan,
            rsRw: reportsRS.rw,
            rsRt: reportsRS.rt,
            peRw: reportsPE.rw,
            peRt: reportsPE.rt,
        })
        .from(reportsRS)
        .leftJoin(
            reportsPE,
            and(
                eq(reportsPE.reportRSId, reportsRS.id),
                inArray(reportsPE.status, [...VALID_PE_STATUSES]),
            ),
        )
        .where(and(...conditions));

    const mapByKel = new Map<string, Map<number, Set<number>>>();
    for (const r of rows) {
        const kelKey = safeTrim(r.kelurahan).toLowerCase();
        if (!kelKey) continue;
        const rwNum = parseRtRwNumber(r.peRw || r.rsRw);
        if (!rwNum) continue;
        const rtNum = parseRtRwNumber(r.peRt || r.rsRt);

        let rwMap = mapByKel.get(kelKey);
        if (!rwMap) {
            rwMap = new Map<number, Set<number>>();
            mapByKel.set(kelKey, rwMap);
        }
        let rtSet = rwMap.get(rwNum);
        if (!rtSet) {
            rtSet = new Set<number>();
            rwMap.set(rwNum, rtSet);
        }
        if (rtNum) {
            rtSet.add(rtNum);
        }
    }

    return kelList.map((k) => {
        const rwMap = mapByKel.get(k.name.toLowerCase());
        if (!rwMap || rwMap.size === 0) return k;
        const observedRtByRw: Record<string, number[]> = {};
        for (const [rwNum, rtSet] of Array.from(rwMap.entries()).sort(
            (a, b) => a[0] - b[0],
        )) {
            observedRtByRw[String(rwNum)] = Array.from(rtSet).sort(
                (a, b) => a - b,
            );
        }
        return { ...k, observedRtByRw };
    });
}

/* ── Shared Master / Wilayah Queries ───────────────────────────────────── */

export async function getAvailableReportYears(actor: Actor): Promise<number[]> {
    const db = getDb();
    const todayYear = todayJakartaParts().year;
    const scopedInst = validUuid(scopeToInstitution(actor));
    const conditions: SQL[] = [
        notInArray(reportsRS.status, EXCLUDED_REPORT_STATUSES),
    ];

    if (actor.role === 'RUMAH_SAKIT' && scopedInst) {
        conditions.push(
            orAny(
                eq(reportsRS.institutionId, scopedInst),
                eq(reportsRS.sourceInstitutionId, scopedInst),
            ),
        );
    } else if (actor.role === 'PUSKESMAS' && scopedInst) {
        conditions.push(
            orAny(
                eq(reportsRS.assignedPuskesmasId, scopedInst),
                eq(reportsRS.institutionId, scopedInst),
                eq(reportsRS.sourceInstitutionId, scopedInst),
            ),
        );
    }

    const [row] = await db
        .select({
            minYear: sql<
                number | null
            >`extract(year from min(${reportsRS.admissionDate} at time zone 'Asia/Jakarta'))::int`,
            maxYear: sql<
                number | null
            >`extract(year from max(${reportsRS.admissionDate} at time zone 'Asia/Jakarta'))::int`,
        })
        .from(reportsRS)
        .where(and(...conditions));

    const minY = Math.min(todayYear - 1, row?.minYear ?? todayYear);
    const maxY = Math.max(todayYear, row?.maxYear ?? todayYear);
    const years: number[] = [];
    for (let y = maxY; y >= minY; y--) {
        years.push(y);
    }
    return years;
}

export async function getWilayahHierarchy(actor: Actor): Promise<{
    kelurahanList: WilayahKelurahanOption[];
    actorInstitutionName: string | null;
    puskesmasCoverageKelurahanNames: string[];
}> {
    const db = getDb();
    const instId = validUuid(actor.institutionId);

    const [allKelRows, instRow] = await Promise.all([
        db
            .select({
                id: kelurahanTable.id,
                name: kelurahanTable.name,
                kecamatan: kelurahanTable.kecamatan,
                rtCountsByRw: kelurahanTable.rtCountsByRw,
            })
            .from(kelurahanTable)
            .orderBy(asc(kelurahanTable.kecamatan), asc(kelurahanTable.name)),
        instId
            ? db
                  .select({
                      name: institutions.name,
                      kelurahanList: institutions.kelurahanList,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, instId))
                  .limit(1)
            : Promise.resolve([]),
    ]);

    const inst = instRow[0];
    const actorInstitutionName = inst?.name ?? null;
    const coverageNames = (inst?.kelurahanList ?? [])
        .map((k) => safeTrim(k))
        .filter(Boolean);

    if (actor.role === 'RUMAH_SAKIT') {
        return {
            kelurahanList: [],
            actorInstitutionName,
            puskesmasCoverageKelurahanNames: [],
        };
    }

    const normalizedAll: WilayahKelurahanOption[] = allKelRows.map((k) => ({
        id: k.id,
        name: safeTrim(k.name),
        kecamatan: safeTrim(k.kecamatan),
        rtCountsByRw: isValidRtCounts(k.rtCountsByRw) ? k.rtCountsByRw : null,
    }));

    if (actor.role === 'PUSKESMAS' && coverageNames.length > 0) {
        const covSet = new Set(coverageNames.map((n) => n.toLowerCase()));
        const filtered = normalizedAll.filter((k) =>
            covSet.has(k.name.toLowerCase()),
        );
        return {
            kelurahanList: await attachObservedRtRw(actor, filtered),
            actorInstitutionName,
            puskesmasCoverageKelurahanNames: coverageNames,
        };
    }

    return {
        kelurahanList: await attachObservedRtRw(actor, normalizedAll),
        actorInstitutionName,
        puskesmasCoverageKelurahanNames: [],
    };
}

/* ── Scope Resolution & Deduplicated Report Fetching ───────────────────── */

type FetchScopeContext = {
    actor: Actor;
    isRs: boolean;
    isPuskesmas: boolean;
    scopedInstitutionId?: string;
    effectivePuskesmasId?: string;
    puskesmasName?: string;
    rsName?: string;
    allowedKelurahan: WilayahKelurahanOption[];
    resolvedScope: WilayahScope;
    selectedKelurahan: WilayahKelurahanOption | null;
    selectedRwNum: number | null;
    selectedRtNum: number | null;
    level: DrillLevel;
    breadcrumbs: BreadcrumbItem[];
    locationName: string;
    rtRwUnconfigured: boolean;
    institutionLookup: Map<string, { name: string; type: string }>;
    allActiveInstitutions: Array<{ id: string; name: string; type: string }>;
    puskesmasOptions: Array<{ id: string; name: string }>;
    puskesmasIdByLowerKelName: Map<string, string>;
};

async function resolveScopeContext(
    actor: Actor,
    rawScope: WilayahScope = {},
    options?: { groupBy?: AgeGroupBy },
): Promise<FetchScopeContext> {
    const db = getDb();
    const isRs = actor.role === 'RUMAH_SAKIT';
    const isPuskesmas = actor.role === 'PUSKESMAS';
    const scopedInstId = validUuid(scopeToInstitution(actor));

    const [allKelRows, allInstRows] = await Promise.all([
        db
            .select({
                id: kelurahanTable.id,
                name: kelurahanTable.name,
                kecamatan: kelurahanTable.kecamatan,
                rtCountsByRw: kelurahanTable.rtCountsByRw,
            })
            .from(kelurahanTable)
            .orderBy(asc(kelurahanTable.kecamatan), asc(kelurahanTable.name)),
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                isActive: institutions.isActive,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .orderBy(asc(institutions.name)),
    ]);

    const institutionLookup = new Map<string, { name: string; type: string }>();
    const instById = new Map<
        string,
        {
            id: string;
            name: string;
            type: string;
            isActive: boolean;
            kelurahanList: string[];
        }
    >();
    for (const inst of allInstRows) {
        const cleanName = safeTrim(inst.name);
        instById.set(inst.id, inst);
        if (cleanName) {
            institutionLookup.set(cleanName.toLowerCase(), {
                name: cleanName,
                type: inst.type,
            });
        }
    }
    const allActiveInstitutions = allInstRows
        .filter((i) => i.isActive)
        .map((i) => ({ id: i.id, name: safeTrim(i.name), type: i.type }))
        .filter((i) => Boolean(i.name));

    const puskesmasOptions = allInstRows
        .filter(
            (i) =>
                i.isActive &&
                i.type === 'PUSKESMAS' &&
                Boolean(safeTrim(i.name)),
        )
        .map((i) => ({ id: i.id, name: safeTrim(i.name) }));

    const puskesmasIdByLowerKelName = new Map<string, string>();
    for (const inst of allInstRows) {
        if (!inst.isActive || inst.type !== 'PUSKESMAS') continue;
        for (const kel of inst.kelurahanList ?? []) {
            const cleanKel = safeTrim(kel).toLowerCase();
            if (cleanKel && !puskesmasIdByLowerKelName.has(cleanKel)) {
                puskesmasIdByLowerKelName.set(cleanKel, inst.id);
            }
        }
    }

    const allKel: WilayahKelurahanOption[] = allKelRows.map((k) => ({
        id: k.id,
        name: safeTrim(k.name),
        kecamatan: safeTrim(k.kecamatan),
        rtCountsByRw: isValidRtCounts(k.rtCountsByRw) ? k.rtCountsByRw : null,
    }));

    if (isRs) {
        const rsInst = scopedInstId ? instById.get(scopedInstId) : undefined;
        const rsName = rsInst?.name?.trim() || 'Rumah Sakit';
        return {
            actor,
            isRs: true,
            isPuskesmas: false,
            scopedInstitutionId: scopedInstId,
            rsName,
            allowedKelurahan: [],
            resolvedScope: {},
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
            level: 'rs_daily',
            breadcrumbs: [{ label: rsName, scope: {} }],
            locationName: rsName.toUpperCase(),
            rtRwUnconfigured: false,
            institutionLookup,
            allActiveInstitutions,
            puskesmasOptions,
            puskesmasIdByLowerKelName,
        };
    }

    const effectivePuskesmasId = isPuskesmas
        ? scopedInstId
        : validUuid(rawScope.puskesmasId);
    const pkmInst = effectivePuskesmasId
        ? instById.get(effectivePuskesmasId)
        : undefined;
    const puskesmasName = pkmInst?.name?.trim();

    let allowedKelurahan = allKel;
    if (pkmInst && pkmInst.type === 'PUSKESMAS') {
        const covSet = new Set(
            (pkmInst.kelurahanList ?? [])
                .map((k) => safeTrim(k).toLowerCase())
                .filter(Boolean),
        );
        if (covSet.size > 0) {
            allowedKelurahan = allKel.filter((k) =>
                covSet.has(k.name.toLowerCase()),
            );
        } else if (isPuskesmas) {
            allowedKelurahan = [];
        }
    }

    allowedKelurahan = await attachObservedRtRw(actor, allowedKelurahan);

    let selectedKelurahan: WilayahKelurahanOption | null = null;
    if (rawScope.kelurahanId?.trim()) {
        const rawKel = rawScope.kelurahanId.trim();
        selectedKelurahan =
            allowedKelurahan.find(
                (k) =>
                    k.id === rawKel ||
                    k.name.toLowerCase() === rawKel.toLowerCase(),
            ) ?? null;
    }

    let selectedKecamatan: string | undefined;
    if (selectedKelurahan) {
        selectedKecamatan = selectedKelurahan.kecamatan;
    } else if (rawScope.kecamatan?.trim()) {
        const normKec = rawScope.kecamatan.trim().toLowerCase();
        const found = allowedKelurahan.find(
            (k) => k.kecamatan.toLowerCase() === normKec,
        );
        if (found) selectedKecamatan = found.kecamatan;
    }

    const selectedRwNum = selectedKelurahan
        ? parseRtRwNumber(rawScope.rw)
        : null;
    const selectedRtNum =
        selectedKelurahan && selectedRwNum
            ? parseRtRwNumber(rawScope.rt)
            : null;

    let level: DrillLevel;
    if (selectedKelurahan && selectedRwNum && selectedRtNum) {
        level = 'rt_cases';
    } else if (selectedKelurahan && selectedRwNum) {
        level = 'rt';
    } else if (selectedKelurahan) {
        level = 'rw';
    } else if (
        selectedKecamatan ||
        isPuskesmas ||
        effectivePuskesmasId ||
        options?.groupBy === 'kelurahan'
    ) {
        level = 'kelurahan';
    } else if (options?.groupBy === 'puskesmas') {
        level = 'puskesmas';
    } else {
        level = 'kecamatan';
    }

    const rootLabel =
        isPuskesmas || effectivePuskesmasId
            ? puskesmasName || 'Puskesmas'
            : 'Kota Cirebon';

    const breadcrumbs: BreadcrumbItem[] = [{ label: rootLabel, scope: {} }];
    if (selectedKecamatan && !isPuskesmas && !effectivePuskesmasId) {
        breadcrumbs.push({
            label: `Kec. ${selectedKecamatan}`,
            scope: { kec: selectedKecamatan },
        });
    }
    if (selectedKelurahan) {
        breadcrumbs.push({
            label: `Kel. ${selectedKelurahan.name}`,
            scope: {
                kec: selectedKelurahan.kecamatan,
                kel: selectedKelurahan.id,
            },
        });
    }
    if (selectedKelurahan && selectedRwNum) {
        breadcrumbs.push({
            label: formatRtRwLabel('RW', selectedRwNum),
            scope: {
                kec: selectedKelurahan.kecamatan,
                kel: selectedKelurahan.id,
                rw: String(selectedRwNum),
            },
        });
    }
    if (selectedKelurahan && selectedRwNum && selectedRtNum) {
        breadcrumbs.push({
            label: formatRtRwLabel('RT', selectedRtNum),
            scope: {
                kec: selectedKelurahan.kecamatan,
                kel: selectedKelurahan.id,
                rw: String(selectedRwNum),
                rt: String(selectedRtNum),
            },
        });
    }

    const locationName =
        breadcrumbs[breadcrumbs.length - 1]?.label.toUpperCase() ||
        'KOTA CIREBON';

    return {
        actor,
        isRs: false,
        isPuskesmas,
        scopedInstitutionId: scopedInstId,
        effectivePuskesmasId,
        puskesmasName,
        allowedKelurahan,
        resolvedScope: {
            kecamatan: selectedKecamatan,
            kelurahanId: selectedKelurahan?.id,
            rw: selectedRwNum ? String(selectedRwNum) : undefined,
            rt: selectedRtNum ? String(selectedRtNum) : undefined,
            puskesmasId: effectivePuskesmasId,
        },
        selectedKelurahan,
        selectedRwNum,
        selectedRtNum,
        level,
        breadcrumbs,
        locationName,
        rtRwUnconfigured: Boolean(
            selectedKelurahan && !selectedKelurahan.rtCountsByRw,
        ),
        institutionLookup,
        allActiveInstitutions,
        puskesmasOptions,
        puskesmasIdByLowerKelName,
    };
}

function buildReportScopeConditions(ctx: FetchScopeContext): SQL[] {
    const conditions: SQL[] = [
        notInArray(reportsRS.status, EXCLUDED_REPORT_STATUSES),
    ];

    if (ctx.isRs && ctx.scopedInstitutionId) {
        const rsNameLower = ctx.rsName?.trim().toLowerCase();
        conditions.push(
            rsNameLower
                ? orAny(
                      eq(reportsRS.institutionId, ctx.scopedInstitutionId),
                      eq(
                          reportsRS.sourceInstitutionId,
                          ctx.scopedInstitutionId,
                      ),
                      and(
                          sql`${reportsRS.sourceInstitutionId} is null`,
                          sql`lower(btrim(coalesce(${reportsRS.sourceFacilityName}, ''))) = ${rsNameLower}`,
                      ),
                  )
                : orAny(
                      eq(reportsRS.institutionId, ctx.scopedInstitutionId),
                      eq(
                          reportsRS.sourceInstitutionId,
                          ctx.scopedInstitutionId,
                      ),
                  ),
        );
        return conditions;
    }

    if (ctx.isPuskesmas && ctx.scopedInstitutionId) {
        conditions.push(
            orAny(
                eq(reportsRS.assignedPuskesmasId, ctx.scopedInstitutionId),
                eq(reportsRS.institutionId, ctx.scopedInstitutionId),
                eq(reportsRS.sourceInstitutionId, ctx.scopedInstitutionId),
            ),
        );
    } else if (ctx.effectivePuskesmasId) {
        conditions.push(
            orAny(
                eq(reportsRS.assignedPuskesmasId, ctx.effectivePuskesmasId),
                eq(reportsRS.institutionId, ctx.effectivePuskesmasId),
                eq(reportsRS.sourceInstitutionId, ctx.effectivePuskesmasId),
            ),
        );
    }

    if (ctx.selectedKelurahan) {
        conditions.push(
            sql`lower(btrim(coalesce(${reportsRS.kelurahan}, ''))) = ${ctx.selectedKelurahan.name.toLowerCase()}`,
        );
    } else if (ctx.resolvedScope.kecamatan) {
        const kecKels = ctx.allowedKelurahan
            .filter(
                (k) =>
                    k.kecamatan.toLowerCase() ===
                    ctx.resolvedScope.kecamatan!.toLowerCase(),
            )
            .map((k) => k.name.toLowerCase());
        const kecLower = ctx.resolvedScope.kecamatan.toLowerCase();
        if (kecKels.length > 0) {
            conditions.push(
                sql`(lower(btrim(coalesce(${reportsRS.kecamatan}, ''))) = ${kecLower} or lower(btrim(coalesce(${reportsRS.kelurahan}, ''))) in (${sql.join(
                    kecKels.map((n) => sql`${n}`),
                    sql`, `,
                )}))`,
            );
        } else {
            conditions.push(
                sql`lower(btrim(coalesce(${reportsRS.kecamatan}, ''))) = ${kecLower}`,
            );
        }
    }

    return conditions;
}

function withDiagnosisSuffix(
    baseSubtitle: string,
    diagnosis?: DiagnosisKey,
): string {
    return diagnosis
        ? `${baseSubtitle} · Diagnosa: ${diagnosisLabel(diagnosis)}`
        : baseSubtitle;
}

async function fetchNormalizedReports(
    ctx: FetchScopeContext,
    dateCondition: SQL,
    options?: { decryptAddressFallback?: boolean; diagnosis?: DiagnosisKey },
): Promise<NormalizedSurveillanceRecord[]> {
    const db = getDb();
    const reporterInst = alias(institutions, 'reporter_inst');
    const sourceInst = alias(institutions, 'source_inst');
    const conditions = [...buildReportScopeConditions(ctx), dateCondition];
    if (options?.diagnosis) {
        if (options.diagnosis === 'DENGUE') {
            conditions.push(inArray(reportsRS.caseType, ['DENGUE', 'DHF']));
        } else {
            conditions.push(eq(reportsRS.caseType, options.diagnosis));
        }
    }

    const rawReports = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            patientAge: reportsRS.patientAge,
            patientGender: reportsRS.patientGender,
            caseType: reportsRS.caseType,
            status: reportsRS.status,
            dischargeStatus: reportsRS.dischargeStatus,
            admissionDate: reportsRS.admissionDate,
            symptomOnsetDate: reportsRS.symptomOnsetDate,
            diagnosisDate: reportsRS.diagnosisDate,
            dischargeDate: reportsRS.dischargeDate,
            kecamatan: reportsRS.kecamatan,
            kelurahan: reportsRS.kelurahan,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            assignedAt: reportsRS.assignedAt,
            acceptedAt: reportsRS.acceptedAt,
            puskesmasReviewedAt: reportsRS.puskesmasReviewedAt,
            reportCreatedAt: reportsRS.createdAt,
            sourceType: reportsRS.sourceType,
            sourceFacilityName: reportsRS.sourceFacilityName,
            sourceInstName: sourceInst.name,
            sourceInstType: sourceInst.type,
            reporterInstName: reporterInst.name,
            reporterInstType: reporterInst.type,
        })
        .from(reportsRS)
        .leftJoin(reporterInst, eq(reporterInst.id, reportsRS.institutionId))
        .leftJoin(sourceInst, eq(sourceInst.id, reportsRS.sourceInstitutionId))
        .where(and(...conditions))
        .orderBy(desc(reportsRS.admissionDate));

    if (rawReports.length === 0) return [];

    const reportIds = rawReports.map((r) => r.id);

    const [peRows, fogRows] = await Promise.all([
        db
            .select({
                reportRSId: reportsPE.reportRSId,
                peDate: reportsPE.peDate,
                createdAt: reportsPE.createdAt,
                status: reportsPE.status,
                abj: reportsPE.abj,
                rt: reportsPE.rt,
                rw: reportsPE.rw,
                updatedAt: reportsPE.updatedAt,
            })
            .from(reportsPE)
            .where(
                and(
                    inArray(reportsPE.reportRSId, reportIds),
                    inArray(reportsPE.status, [...VALID_PE_STATUSES]),
                ),
            )
            .orderBy(desc(reportsPE.updatedAt)),
        db
            .select({
                reportRSId: foggingCycles.reportRSId,
                status: foggingCycles.status,
                abateUsedKg: foggingCycles.abateUsedKg,
            })
            .from(foggingCycles)
            .where(inArray(foggingCycles.reportRSId, reportIds)),
    ]);

    const peByReport = new Map<string, (typeof peRows)[number]>();
    for (const p of peRows) {
        if (!peByReport.has(p.reportRSId)) {
            peByReport.set(p.reportRSId, p);
        }
    }

    const fogByReport = new Map<
        string,
        { hasDoneFogging: boolean; hasLarvasidasi: boolean }
    >();
    for (const f of fogRows) {
        const cur = fogByReport.get(f.reportRSId) ?? {
            hasDoneFogging: false,
            hasLarvasidasi: false,
        };
        if (f.status === 'DONE') cur.hasDoneFogging = true;
        if (f.abateUsedKg && parseFloat(String(f.abateUsedKg)) > 0) {
            cur.hasLarvasidasi = true;
        }
        fogByReport.set(f.reportRSId, cur);
    }

    const kelToKec = new Map<string, string>();
    for (const k of ctx.allowedKelurahan) {
        kelToKec.set(k.name.toLowerCase(), k.kecamatan);
    }

    const needRtRw =
        options?.decryptAddressFallback ??
        (ctx.level === 'rw' || ctx.level === 'rt' || ctx.level === 'rt_cases');

    const result: NormalizedSurveillanceRecord[] = [];
    for (const r of rawReports) {
        const pe = peByReport.get(r.id);
        const fog = fogByReport.get(r.id);

        let rwNum = parseRtRwNumber(pe?.rw || r.rw);
        let rtNum = parseRtRwNumber(pe?.rt || r.rt);

        if (needRtRw && (!rwNum || !rtNum) && r.patientAddressEncrypted) {
            try {
                const decrypted = decryptPii(r.patientAddressEncrypted);
                const parsed = extractRtRw(decrypted);
                if (!rwNum) rwNum = parseRtRwNumber(parsed.rw);
                if (!rtNum) rtNum = parseRtRwNumber(parsed.rt);
            } catch {
                // ignore decryption error for optional RT/RW fallback
            }
        }

        if (ctx.selectedRwNum !== null && rwNum !== ctx.selectedRwNum) continue;
        if (ctx.selectedRtNum !== null && rtNum !== ctx.selectedRtNum) continue;

        const kelClean = r.kelurahan?.trim() || null;
        const kecClean =
            (kelClean ? kelToKec.get(kelClean.toLowerCase()) : undefined) ??
            r.kecamatan?.trim() ??
            null;

        const faskes = resolveFaskesPenemu({
            sourceType: r.sourceType,
            sourceInstName: r.sourceInstName,
            sourceInstType: r.sourceInstType,
            sourceFacilityName: r.sourceFacilityName,
            reporterInstName: r.reporterInstName,
            reporterInstType: r.reporterInstType,
            institutionLookupByLowerName: ctx.institutionLookup,
        });

        const parsedAbj =
            pe?.abj !== null && pe?.abj !== undefined
                ? parseFloat(String(pe.abj))
                : NaN;

        const hasDoneFogging = resolveHasDoneFogging(
            r.status,
            Boolean(fog?.hasDoneFogging),
        );

        const validAdmission = toValidDateOrNull(r.admissionDate);
        if (!validAdmission) continue;

        result.push({
            id: r.id,
            reportNumber: r.reportNumber,
            patientAge: r.patientAge ?? 0,
            patientGender: r.patientGender === 'P' ? 'P' : 'L',
            caseType: r.caseType,
            status: r.status,
            dischargeStatus: r.dischargeStatus,
            admissionDate: validAdmission,
            symptomOnsetDate: toValidDateOrNull(r.symptomOnsetDate),
            diagnosisDate: toValidDateOrNull(r.diagnosisDate),
            dischargeDate: toValidDateOrNull(r.dischargeDate),
            kecamatan: kecClean,
            kelurahan: kelClean,
            rwNum,
            rtNum,
            assignedPuskesmasId: r.assignedPuskesmasId,
            assignedAt: toValidDateOrNull(r.assignedAt),
            acceptedAt: toValidDateOrNull(r.acceptedAt),
            puskesmasReviewedAt: toValidDateOrNull(r.puskesmasReviewedAt),
            reportCreatedAt: toValidDateOrNull(r.reportCreatedAt),
            faskesName: faskes.name,
            faskesCategory: faskes.category,
            peDate: toValidDateOrNull(pe?.peDate),
            peCreatedAt: toValidDateOrNull(pe?.createdAt),
            peValid: Boolean(pe),
            abj: Number.isFinite(parsedAbj) ? parsedAbj : null,
            hasLarvasidasi: Boolean(fog?.hasLarvasidasi),
            hasDoneFogging,
        });
    }

    return result;
}

export function resolveHasDoneFogging(
    status: string,
    hasDoneCycle: boolean,
): boolean {
    return (
        hasDoneCycle ||
        ['SIKLUS_1_DONE', 'SIKLUS_2_SCHEDULED', 'SIKLUS_2_DONE'].includes(
            status,
        )
    );
}

/* ── 1. Golongan Umur × L/P (Main Drill-down / RS Daily) ───────────────── */

export async function getSurveillanceReportData(
    actor: Actor,
    params: {
        period?: Partial<PeriodSpec>;
        year?: number;
        month?: number;
        scope?: WilayahScope;
        puskesmasId?: string;
        diagnosis?: DiagnosisKey;
        groupBy?: AgeGroupBy;
    } = {},
): Promise<SurveillanceReportResult> {
    const resolved = resolvePeriod(
        params.period ?? {
            type: 'bulanan',
            year: params.year,
            value: params.month,
        },
    );
    const scope: WilayahScope = {
        ...params.scope,
        puskesmasId: params.scope?.puskesmasId ?? params.puskesmasId,
    };

    const ctx = await resolveScopeContext(actor, scope, {
        groupBy: params.groupBy,
    });
    const dateCond = andAll(
        gte(reportsRS.admissionDate, resolved.start),
        lt(reportsRS.admissionDate, resolved.end),
    );
    const records = await fetchNormalizedReports(ctx, dateCond, {
        diagnosis: params.diagnosis,
    });

    const skeleton = buildSkeletonEntries({
        level: ctx.level,
        allowedKelurahan: ctx.allowedKelurahan,
        puskesmasOptions: ctx.puskesmasOptions,
        selectedKecamatan: ctx.resolvedScope.kecamatan,
        selectedKelurahan: ctx.selectedKelurahan,
        selectedRwNum: ctx.selectedRwNum,
        selectedRtNum: ctx.selectedRtNum,
    });

    const { rows, faskesPenemu, rtCases, totals } = buildAgeReportFromRecords({
        records,
        level: ctx.level,
        skeleton,
        allowedKelurahan: ctx.allowedKelurahan,
        puskesmasOptions: ctx.puskesmasOptions,
        puskesmasIdByLowerKelName: ctx.puskesmasIdByLowerKelName,
        selectedKelurahan: ctx.selectedKelurahan,
        selectedRwNum: ctx.selectedRwNum,
    });

    return {
        title: ctx.isRs
            ? `REKAPITULASI KASUS DBD HARIAN — ${(ctx.rsName ?? 'RUMAH SAKIT').toUpperCase()}`
            : 'LAPORAN PENDERITA DBD MENURUT GOLONGAN UMUR',
        subtitle: withDiagnosisSuffix(
            `${ctx.locationName} — ${resolved.label}`,
            params.diagnosis,
        ),
        locationName: ctx.locationName,
        periodLabel: resolved.label,
        periodShortLabel: resolved.shortLabel,
        periodFileSlug: resolved.fileSlug,
        periodSpec: resolved.spec,
        month: resolved.referenceMonth,
        year: resolved.referenceYear,
        level: ctx.level,
        groupBy:
            ctx.level === 'puskesmas'
                ? 'puskesmas'
                : params.groupBy === 'kelurahan' && ctx.level === 'kelurahan'
                  ? 'kelurahan'
                  : 'wilayah',
        scope: ctx.resolvedScope,
        diagnosisFilter: params.diagnosis,
        breadcrumbs: ctx.breadcrumbs,
        puskesmasName: ctx.puskesmasName,
        rtRwUnconfigured: ctx.rtRwUnconfigured,
        faskesPenemu,
        rows,
        rtCases,
        totals,
    };
}

/* ── 2. Epiweek SKDR (W1–W52/53 Dinamis, WIB admissionDate) ────────────── */

export async function getEpiWeekReportData(
    actor: Actor,
    params: {
        year?: number;
        scope?: WilayahScope;
        puskesmasId?: string;
        diagnosis?: DiagnosisKey;
    } = {},
): Promise<EpiWeekReportResult> {
    const todayYear = todayJakartaParts().year;
    const year =
        params.year &&
        Number.isInteger(params.year) &&
        params.year >= 2000 &&
        params.year <= 2100
            ? params.year
            : todayYear;

    const weekCount = getIsoWeeksInYear(year);
    const start = wibMidnight(year, 1, 1);
    const end = wibMidnight(year + 1, 1, 1);

    const scope: WilayahScope = {
        ...params.scope,
        puskesmasId: params.scope?.puskesmasId ?? params.puskesmasId,
    };
    const ctx = await resolveScopeContext(actor, scope);
    const records = await fetchNormalizedReports(
        ctx,
        andAll(
            gte(reportsRS.admissionDate, start),
            lt(reportsRS.admissionDate, end),
        ),
        { diagnosis: params.diagnosis },
    );

    const skeleton = buildSkeletonEntries({
        level: ctx.level,
        allowedKelurahan: ctx.allowedKelurahan,
        selectedKecamatan: ctx.resolvedScope.kecamatan,
        selectedKelurahan: ctx.selectedKelurahan,
        selectedRwNum: ctx.selectedRwNum,
        selectedRtNum: ctx.selectedRtNum,
    });

    const kelIdByLowerName = new Map<string, string>();
    for (const k of ctx.allowedKelurahan) {
        kelIdByLowerName.set(k.name.toLowerCase(), k.id);
    }

    type EpiAcc = SkeletonEntry & {
        rsPenemuSet: Set<string>;
        weeks: number[];
        total: number;
    };

    const groupMap = new Map<string, EpiAcc>();
    const order: string[] = [];
    for (const s of skeleton) {
        groupMap.set(s.id, {
            ...s,
            rsPenemuSet: new Set(),
            weeks: new Array<number>(weekCount).fill(0),
            total: 0,
        });
        order.push(s.id);
    }

    if (ctx.isRs) {
        const rsKey = `rs:${ctx.scopedInstitutionId ?? 'self'}`;
        groupMap.set(rsKey, {
            id: rsKey,
            name: ctx.rsName ?? 'Rumah Sakit',
            rsPenemuSet: new Set([ctx.rsName ?? 'Rumah Sakit']),
            weeks: new Array<number>(weekCount).fill(0),
            total: 0,
        });
        order.push(rsKey);
    }

    const faskesMap = new Map<
        string,
        { name: string; category: FaskesCategory; count: number }
    >();
    const extraKeys: string[] = [];

    for (const r of records) {
        const fKey = `${r.faskesCategory}:${r.faskesName.toLowerCase()}`;
        const fCur = faskesMap.get(fKey) ?? {
            name: r.faskesName,
            category: r.faskesCategory,
            count: 0,
        };
        fCur.count += 1;
        faskesMap.set(fKey, fCur);

        let key: string;
        let fallbackEntry: SkeletonEntry;
        if (ctx.isRs) {
            key = `rs:${ctx.scopedInstitutionId ?? 'self'}`;
            fallbackEntry = { id: key, name: ctx.rsName ?? 'Rumah Sakit' };
        } else {
            const resolved = resolveRecordGroupKey(
                r,
                ctx.level,
                kelIdByLowerName,
                {
                    selectedKelurahan: ctx.selectedKelurahan,
                    selectedRwNum: ctx.selectedRwNum,
                },
            );
            key = resolved.key;
            fallbackEntry = resolved.fallbackEntry;
        }

        let acc = groupMap.get(key);
        if (!acc) {
            acc = {
                ...fallbackEntry,
                rsPenemuSet: new Set(),
                weeks: new Array<number>(weekCount).fill(0),
                total: 0,
            };
            groupMap.set(key, acc);
            extraKeys.push(key);
        }

        const { isoYear, week } = getIsoWeekJakarta(r.admissionDate);
        const clampedWeek =
            isoYear < year
                ? 1
                : isoYear > year
                  ? weekCount
                  : Math.min(weekCount, Math.max(1, week));
        acc.weeks[clampedWeek - 1] += 1;
        acc.total += 1;
        acc.rsPenemuSet.add(r.faskesName);
    }

    const sortedEpiKeys = sortGroupKeysForLevel(
        [...order, ...extraKeys],
        ctx.level,
    );
    // Keys come from the skeleton plus every accumulator we created, so a miss
    // means the ordering helper returned something unknown; skipping keeps the
    // report renderable instead of throwing on one bad key.
    const rows: EpiWeekRow[] = sortedEpiKeys.flatMap((k, idx) => {
        const g = groupMap.get(k);
        if (!g) return [];
        return [{
            id: g.id,
            no: idx + 1,
            name: g.name,
            kecamatan: g.kecamatan,
            kelurahan: g.kelurahan,
            rw: g.rw,
            rt: g.rt,
            drillKey: g.drillKey,
            rtRwUnconfigured: g.rtRwUnconfigured,
            rsPenemu: Array.from(g.rsPenemuSet).join(', ') || '-',
            weeks: g.weeks,
            total: g.total,
        }];
    });

    const totalWeeks = new Array<number>(weekCount).fill(0);
    let grandTotal = 0;
    for (const row of rows) {
        for (let w = 0; w < weekCount; w++) {
            totalWeeks[w] += row.weeks[w] ?? 0;
        }
        grandTotal += row.total;
    }

    return {
        title: `LAPORAN MINGGUAN EPIDEMIOLOGI SKDR (W1 - W${weekCount})`,
        subtitle: withDiagnosisSuffix(
            `${ctx.locationName} — TAHUN ${year}`,
            params.diagnosis,
        ),
        year,
        weekCount,
        level: ctx.level,
        diagnosisFilter: params.diagnosis,
        puskesmasName: ctx.puskesmasName,
        faskesPenemu: Array.from(faskesMap.values()).sort(
            (a, b) => b.count - a.count,
        ),
        rows,
        totalWeeks,
        grandTotal,
    };
}

/* ── 3. 5 Tabel Laporan Harian ─────────────────────────────────────────── */

export async function getDailyCaseReports(
    actor: Actor,
    params: {
        year: number;
        month: number;
        scope?: WilayahScope;
        diagnosis?: DiagnosisKey;
        gender?: 'L' | 'P';
        ageBracket?: AgeBracketKey;
    },
): Promise<DailyCaseReportsResult> {
    const today = todayJakartaParts();
    const year =
        Number.isInteger(params.year) &&
        params.year >= 2000 &&
        params.year <= 2100
            ? params.year
            : today.year;
    const month =
        Number.isInteger(params.month) &&
        params.month >= 1 &&
        params.month <= 12
            ? params.month
            : today.month;

    const monthStart = wibMidnight(year, month, 1);
    const monthEnd =
        month === 12
            ? wibMidnight(year + 1, 1, 1)
            : wibMidnight(year, month + 1, 1);

    const db = getDb();
    const ctx = await resolveScopeContext(actor, params.scope);

    const dateCond = orAny(
        and(
            gte(reportsRS.admissionDate, monthStart),
            lt(reportsRS.admissionDate, monthEnd),
        ),
        and(
            gte(reportsRS.diagnosisDate, monthStart),
            lt(reportsRS.diagnosisDate, monthEnd),
        ),
        and(
            gte(reportsRS.dischargeDate, monthStart),
            lt(reportsRS.dischargeDate, monthEnd),
        ),
        exists(
            db
                .select({ one: sql`1` })
                .from(reportsPE)
                .where(
                    and(
                        eq(reportsPE.reportRSId, reportsRS.id),
                        inArray(reportsPE.status, [...VALID_PE_STATUSES]),
                        gte(reportsPE.peDate, monthStart),
                        lt(reportsPE.peDate, monthEnd),
                    ),
                ),
        ),
    );

    const records = await fetchNormalizedReports(ctx, dateCond, {
        decryptAddressFallback: Boolean(ctx.selectedRwNum || ctx.selectedRtNum),
        diagnosis: params.diagnosis,
    });

    const seedHospitals = ctx.isRs
        ? [ctx.rsName ?? 'Rumah Sakit']
        : ctx.allActiveInstitutions
              .filter((i) => i.type === 'RUMAH_SAKIT')
              .map((i) => i.name);

    const seedPuskesmas = ctx.isRs
        ? []
        : ctx.effectivePuskesmasId && ctx.puskesmasName
          ? [ctx.puskesmasName]
          : ctx.allActiveInstitutions
                .filter((i) => i.type === 'PUSKESMAS')
                .map((i) => i.name);

    const titlePrefix = ctx.isRs
        ? (ctx.rsName ?? 'RUMAH SAKIT').toUpperCase()
        : ctx.puskesmasName
          ? `PUSKESMAS ${ctx.puskesmasName.toUpperCase()}`
          : 'KOTA CIREBON';

    return buildDailyCaseReportsFromRecords({
        records,
        year,
        month,
        locationName: ctx.locationName,
        titlePrefix,
        isRs: ctx.isRs,
        rsName: ctx.rsName,
        seedHospitals,
        seedPuskesmas,
        diagnosisFilter: params.diagnosis,
        genderFilter: params.gender,
        ageBracketFilter: params.ageBracket,
    });
}

/* ── 4. Stratifikasi Endemisitas 3-Tahun (Termasuk 0 Kasus = Bebas) ────── */

export async function getEndemicityStratification(
    actor: Actor,
    currentYear: number = todayJakartaParts().year,
    scope: WilayahScope = {},
    diagnosis?: DiagnosisKey,
): Promise<EndemicityResult> {
    const todayYear = todayJakartaParts().year;
    const safeYear =
        Number.isInteger(currentYear) &&
        currentYear >= 2000 &&
        currentYear <= 2100
            ? currentYear
            : todayYear;
    const y0 = safeYear;
    const y1 = safeYear - 1;
    const y2 = safeYear - 2;

    const start3Years = wibMidnight(y2, 1, 1);
    const end3Years = wibMidnight(y0 + 1, 1, 1);

    const ctx = await resolveScopeContext(actor, scope);
    const reports = await fetchNormalizedReports(
        ctx,
        andAll(
            gte(reportsRS.admissionDate, start3Years),
            lt(reportsRS.admissionDate, end3Years),
        ),
        { decryptAddressFallback: false, diagnosis },
    );

    const kelMap = new Map<
        string,
        {
            kelurahanId?: string;
            kelurahan: string;
            kecamatan: string;
            n2: number;
            n1: number;
            n0: number;
            abjSum: number;
            abjCount: number;
        }
    >();

    const seededKel = ctx.selectedKelurahan
        ? [ctx.selectedKelurahan]
        : ctx.resolvedScope.kecamatan
          ? ctx.allowedKelurahan.filter(
                (k) =>
                    k.kecamatan.toLowerCase() ===
                    ctx.resolvedScope.kecamatan!.toLowerCase(),
            )
          : ctx.allowedKelurahan;

    for (const k of seededKel) {
        kelMap.set(k.name.toLowerCase(), {
            kelurahanId: k.id,
            kelurahan: k.name,
            kecamatan: k.kecamatan,
            n2: 0,
            n1: 0,
            n0: 0,
            abjSum: 0,
            abjCount: 0,
        });
    }

    for (const r of reports) {
        const kelName = r.kelurahan?.trim() || 'Wilayah Lain';
        const key = kelName.toLowerCase();
        let item = kelMap.get(key);
        if (!item) {
            item = {
                kelurahan: kelName,
                kecamatan: r.kecamatan?.trim() || '-',
                n2: 0,
                n1: 0,
                n0: 0,
                abjSum: 0,
                abjCount: 0,
            };
            kelMap.set(key, item);
        }

        const repYear = toWibParts(r.admissionDate).year;
        if (repYear === y2) item.n2 += 1;
        else if (repYear === y1) item.n1 += 1;
        else if (repYear === y0) item.n0 += 1;

        if (r.peValid && r.abj !== null) {
            item.abjSum += r.abj;
            item.abjCount += 1;
        }
    }

    const summary = {
        endemis: 0,
        sporadis: 0,
        potensial: 0,
        bebas: 0,
        totalKelurahan: kelMap.size,
    };

    const sorted = Array.from(kelMap.values())
        .map((k) => {
            const total3Years = k.n2 + k.n1 + k.n0;
            const avgAbj =
                k.abjCount > 0
                    ? Math.round((k.abjSum / k.abjCount) * 10) / 10
                    : null;

            let status: EndemicityStatus;
            let statusLabel: string;

            if (k.n2 > 0 && k.n1 > 0 && k.n0 > 0) {
                status = 'ENDEMIS';
                statusLabel = 'Endemis (Kasus Tiap Tahun)';
                summary.endemis++;
            } else if (total3Years > 0) {
                status = 'SPORADIS';
                statusLabel = 'Sporadis (Kasus Tidak Berturut)';
                summary.sporadis++;
            } else if (avgAbj !== null && avgAbj < 95) {
                status = 'POTENSIAL';
                statusLabel = 'Potensial (0 Kasus, ABJ < 95%)';
                summary.potensial++;
            } else {
                status = 'BEBAS';
                statusLabel = 'Bebas DBD (0 Kasus)';
                summary.bebas++;
            }

            return {
                kelurahanId: k.kelurahanId,
                kelurahan: k.kelurahan,
                kecamatan: k.kecamatan,
                casesN2: k.n2,
                casesN1: k.n1,
                casesN0: k.n0,
                total3Years,
                avgAbj,
                status,
                statusLabel,
            };
        })
        .sort(
            (a, b) =>
                b.total3Years - a.total3Years ||
                a.kecamatan.localeCompare(b.kecamatan, 'id') ||
                a.kelurahan.localeCompare(b.kelurahan, 'id'),
        );

    const rows: EndemicityRow[] = sorted.map((r, idx) => ({
        no: idx + 1,
        ...r,
    }));

    return {
        title: 'STRATIFIKASI ENDEMISITAS DBD TINGKAT KELURAHAN (ANALISIS 3 TAHUN)',
        subtitle: withDiagnosisSuffix(
            `${ctx.locationName} — Evaluasi Tren Kasus DBD ${y2}, ${y1}, dan ${y0}`,
            diagnosis,
        ),
        currentYear: y0,
        years: [y2, y1, y0],
        diagnosisFilter: diagnosis,
        rows,
        summary,
    };
}

/* ── 5. Kepatuhan Waktu Respon PE ──────────────────────────────────────── */

export async function getPeComplianceReport(
    actor: Actor,
    params: {
        period?: Partial<PeriodSpec>;
        year?: number;
        month?: number;
        scope?: WilayahScope;
        diagnosis?: DiagnosisKey;
    } = {},
): Promise<PeComplianceResult> {
    const db = getDb();
    const resolved = resolvePeriod(
        params.period ?? {
            type: params.month ? 'bulanan' : 'tahunan',
            year: params.year,
            value: params.month,
        },
    );

    const ctx = await resolveScopeContext(actor, params.scope);
    const reports = await fetchNormalizedReports(
        ctx,
        andAll(
            gte(reportsRS.admissionDate, resolved.start),
            lt(reportsRS.admissionDate, resolved.end),
        ),
        { decryptAddressFallback: false, diagnosis: params.diagnosis },
    );

    const puskesmasList = await db
        .select({ id: institutions.id, name: institutions.name })
        .from(institutions)
        .where(
            ctx.effectivePuskesmasId
                ? and(
                      eq(institutions.type, 'PUSKESMAS'),
                      eq(institutions.id, ctx.effectivePuskesmasId),
                  )
                : and(
                      eq(institutions.type, 'PUSKESMAS'),
                      eq(institutions.isActive, true),
                  ),
        )
        .orderBy(asc(institutions.name));

    const pkmMap = new Map<
        string,
        {
            id: string;
            name: string;
            total: number;
            investigated: number;
            under24: number;
            h24to72: number;
            over72: number;
            notInv: number;
        }
    >();

    for (const p of puskesmasList) {
        pkmMap.set(p.id, {
            id: p.id,
            name: p.name,
            total: 0,
            investigated: 0,
            under24: 0,
            h24to72: 0,
            over72: 0,
            notInv: 0,
        });
    }

    for (const r of reports) {
        const key = r.assignedPuskesmasId ?? 'UNASSIGNED';
        if (!pkmMap.has(key)) {
            const instName = r.assignedPuskesmasId
                ? ctx.allActiveInstitutions.find(
                      (i) => i.id === r.assignedPuskesmasId,
                  )?.name
                : undefined;
            pkmMap.set(key, {
                id: key,
                name: instName || 'Luar Wilayah / Belum Ditugaskan',
                total: 0,
                investigated: 0,
                under24: 0,
                h24to72: 0,
                over72: 0,
                notInv: 0,
            });
        }

        const item = pkmMap.get(key);
        if (!item) continue;
        item.total += 1;

        if (r.peValid && r.peDate) {
            item.investigated += 1;
            const diffHours = computePeResponseHours({
                acceptedAt: r.acceptedAt,
                puskesmasReviewedAt: r.puskesmasReviewedAt,
                assignedAt: r.assignedAt,
                reportCreatedAt: r.reportCreatedAt,
                admissionDate: r.admissionDate,
                peDate: r.peDate,
                peCreatedAt: r.peCreatedAt,
            });
            const bucket = classifyPeComplianceBucket(diffHours);
            if (bucket === 'under24h') {
                item.under24 += 1;
            } else if (bucket === 'hours24to72') {
                item.h24to72 += 1;
            } else {
                item.over72 += 1;
            }
        } else {
            item.notInv += 1;
        }
    }

    const rows: PeComplianceRow[] = Array.from(pkmMap.values()).map(
        (p, idx) => {
            const compliantCount = p.under24 + p.h24to72;
            const rate =
                p.total > 0
                    ? Math.round((compliantCount / p.total) * 1000) / 10
                    : null;
            return {
                no: idx + 1,
                puskesmasId: p.id,
                puskesmasName: p.name,
                totalCases: p.total,
                investigatedCount: p.investigated,
                under24h: p.under24,
                hours24to72: p.h24to72,
                over72h: p.over72,
                notInvestigated: p.notInv,
                complianceRate: rate,
            };
        },
    );

    const totals = {
        totalCases: 0,
        investigatedCount: 0,
        under24h: 0,
        hours24to72: 0,
        over72h: 0,
        notInvestigated: 0,
        avgComplianceRate: null as number | null,
    };

    for (const r of rows) {
        totals.totalCases += r.totalCases;
        totals.investigatedCount += r.investigatedCount;
        totals.under24h += r.under24h;
        totals.hours24to72 += r.hours24to72;
        totals.over72h += r.over72h;
        totals.notInvestigated += r.notInvestigated;
    }

    const totalCompliant = totals.under24h + totals.hours24to72;
    totals.avgComplianceRate =
        totals.totalCases > 0
            ? Math.round((totalCompliant / totals.totalCases) * 1000) / 10
            : null;

    return {
        title: 'LAPORAN REKAPITULASI KEPATUHAN WAKTU RESPON PE PUSKESMAS',
        subtitle: withDiagnosisSuffix(
            `Standar Kemenkes RI: Maksimal 72 Jam sejak Konfirmasi / Penugasan Puskesmas (${resolved.shortLabel})`,
            params.diagnosis,
        ),
        periodLabel: resolved.shortLabel,
        periodFileSlug: resolved.fileSlug,
        year: resolved.referenceYear,
        month: resolved.referenceMonth,
        diagnosisFilter: params.diagnosis,
        rows,
        totals,
    };
}

/* ── 6. Total Penemuan Kasus RS & Puskesmas ────────────────────────────── */

export async function getFaskesDiscoveryReport(
    actor: Actor,
    params: {
        period?: Partial<PeriodSpec>;
        year?: number;
        month?: number;
        scope?: WilayahScope;
        puskesmasId?: string;
        diagnosis?: DiagnosisKey;
    } = {},
): Promise<FaskesDiscoveryResult> {
    const resolved = resolvePeriod(
        params.period ?? {
            type: 'bulanan',
            year: params.year,
            value: params.month,
        },
    );
    const scope: WilayahScope = {
        ...params.scope,
        puskesmasId: params.scope?.puskesmasId ?? params.puskesmasId,
    };

    const ctx = await resolveScopeContext(actor, scope);
    const dateCond = andAll(
        gte(reportsRS.admissionDate, resolved.start),
        lt(reportsRS.admissionDate, resolved.end),
    );
    const records = await fetchNormalizedReports(ctx, dateCond, {
        decryptAddressFallback: Boolean(ctx.selectedRwNum || ctx.selectedRtNum),
        diagnosis: params.diagnosis,
    });

    const seedHospitals = ctx.isRs
        ? [ctx.rsName ?? 'Rumah Sakit']
        : ctx.allActiveInstitutions
              .filter((i) => i.type === 'RUMAH_SAKIT')
              .map((i) => i.name);

    const seedPuskesmas = ctx.isRs
        ? []
        : ctx.effectivePuskesmasId && ctx.puskesmasName
          ? [ctx.puskesmasName]
          : ctx.allActiveInstitutions
                .filter((i) => i.type === 'PUSKESMAS')
                .map((i) => i.name);

    const result = buildFaskesDiscoveryReportFromRecords({
        records,
        locationName: ctx.locationName,
        periodLabel: resolved.label,
        periodShortLabel: resolved.shortLabel,
        periodFileSlug: resolved.fileSlug,
        diagnosisFilter: params.diagnosis,
        seedHospitals,
        seedPuskesmas,
        isRs: ctx.isRs,
        rsName: ctx.rsName,
    });

    return {
        ...result,
        subtitle: withDiagnosisSuffix(
            `${ctx.locationName} — ${resolved.label}`,
            params.diagnosis,
        ),
    };
}
