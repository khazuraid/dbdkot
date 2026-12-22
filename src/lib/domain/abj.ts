import { randomBytes } from 'node:crypto';
import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    ilike,
    inArray,
    lt,
    notInArray,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    abjSurveyPremises,
    abjSurveys,
    institutions,
    kelurahan,
    reportsPE,
    reportsRS,
    users,
} from '@/db/schema';
import {
    type AbjZone,
    type AbjZoneOrEmpty,
    aggregateAbjRecords,
    type ContainerBreakdownMap,
    type ContainerTypeKey,
    calculateAbjIndices,
    mergeContainerBreakdowns,
    type PremiseContainerDetail,
    rollupPremisesToSummary,
} from '@/lib/abj-calculator';
import { audit } from '@/lib/audit';
import type { BoundaryGeoJson } from '@/lib/geo/boundary-schema';
import { hasPermission } from '@/lib/permissions';
import { escapeLike, isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import {
    type AbjSurveyInput,
    abjSurveyInputSchema,
    abjVerifySchema,
} from './abj-contracts';
import {
    type AbjBuildingType,
    type AbjInputMode,
    type AbjSurveyCategory,
    type AbjSurveyStatus,
    canAccessAbjModule,
    canCreateAbjSurvey,
    canManageAbjSurveyRow,
    canSubmitAbjSurveyRow,
    canVerifyAbjSurvey,
    isNonResidentialCategory,
} from './abj-labels';
import { insertNotifications } from './notify';
import {
    getIsoWeekJakarta,
    MONTH_NAMES_ID,
    type ResolvedPeriod,
    resolvePeriod,
    todayJakartaParts,
    toWibParts,
    wibMidnight,
} from './report-period';

export type AbjWriteResult =
    | { ok: true; id: string; surveyNumber?: string }
    | { ok: false; error: string };

export type AbjListFilters = {
    period?: ResolvedPeriod;
    kecamatan?: string;
    kelurahanId?: string;
    puskesmasId?: string;
    category?: AbjSurveyCategory;
    status?: AbjSurveyStatus;
    zone?: AbjZone;
    verifiedOnly?: boolean;
    q?: string;
    page?: number;
    perPage?: number;
};

export type AbjSurveyListRow = {
    id: string;
    surveyNumber: string;
    institutionId: string;
    institutionName: string;
    kelurahanId: string | null;
    kelurahanName: string;
    kecamatan: string;
    rw: string | null;
    rt: string | null;
    locationName: string | null;
    locationSubtype: string | null;
    surveyDate: Date;
    category: AbjSurveyCategory;
    inputMode: AbjInputMode;
    officerName: string;
    housesInspected: number;
    housesPositive: number;
    housesFree: number;
    containersInspected: number;
    containersPositive: number;
    abj: number;
    houseIndex: number;
    containerIndex: number;
    breteauIndex: number;
    abjZone: AbjZone;
    status: AbjSurveyStatus;
    verificationNotes: string | null;
    createdAt: Date;
};

export type AbjPremiseDetailRow = {
    id: string;
    sequenceNumber: number;
    buildingType: AbjBuildingType;
    ownerOrPlaceName: string;
    addressDetail: string | null;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    insideContainersInspected: number;
    insideContainersPositive: number;
    outsideContainersInspected: number;
    outsideContainersPositive: number;
    isPositive: boolean;
    containerDetails: PremiseContainerDetail[];
    abateGiven: boolean;
    notes: string | null;
};

export type AbjSurveyDetail = AbjSurveyListRow & {
    kota: string | null;
    provinsi: string | null;
    periodYear: number;
    periodMonth: number;
    periodWeek: number;
    officerId: string;
    jumantikCount: number;
    containersInsideInspected: number;
    containersInsidePositive: number;
    containersOutsideInspected: number;
    containersOutsidePositive: number;
    containerBreakdown: ContainerBreakdownMap | null;
    abateDistributed: boolean;
    abateGram: number;
    psnDone: boolean;
    notes: string | null;
    submittedAt: Date | null;
    verifiedAt: Date | null;
    verifiedByName: string | null;
    premises: AbjPremiseDetailRow[];
};

export type AbjLocationSuggestion = {
    kelurahanId: string | null;
    kelurahanName: string;
    category: AbjSurveyCategory;
    locationName: string;
    locationSubtype: string | null;
    surveyCount: number;
    lastAbj: number | null;
};

export type AbjFormOptions = {
    kelurahanList: Array<{
        id: string;
        name: string;
        kecamatan: string;
        kota: string;
        provinsi: string;
        rtCountsByRw: number[] | null;
    }>;
    puskesmasList: Array<{
        id: string;
        name: string;
        type: string;
        kelurahanList: string[];
    }>;
    locationSuggestions: AbjLocationSuggestion[];
    defaultOfficerName: string;
    defaultInstitutionId: string | null;
    isPuskesmasUncovered: boolean;
};

export type AbjMapZone = {
    kelurahanId: string;
    kelurahanName: string;
    kecamatan: string;
    kota: string;
    puskesmasName: string | null;
    boundaryGeojson: BoundaryGeoJson | null;
    surveyCount: number;
    housesInspected: number;
    housesPositive: number;
    housesFree: number;
    containersInspected: number;
    containersPositive: number;
    abj: number | null;
    hi: number | null;
    ci: number | null;
    bi: number | null;
    zone: AbjZoneOrEmpty;
    dbdCaseCount: number;
    verifiedCount: number;
    submittedCount: number;
};

export type AbjKelurahanRankingRow = {
    kelurahanId: string | null;
    kelurahanName: string;
    kecamatan: string;
    puskesmasName: string | null;
    surveyCount: number;
    verifiedCount: number;
    submittedCount: number;
    housesInspected: number;
    housesPositive: number;
    housesFree: number;
    containersInspected: number;
    containersPositive: number;
    abj: number;
    hi: number;
    ci: number;
    bi: number;
    zone: AbjZone;
};

export type AbjPuskesmasComplianceRow = {
    institutionId: string;
    institutionName: string;
    totalKelurahan: number;
    reportedKelurahan: number;
    verifiedKelurahan: number;
    unreportedKelurahanNames: string[];
    compliancePercent: number;
    surveyCount: number;
    housesInspected: number;
    housesPositive: number;
    abj: number | null;
    hi: number | null;
    ci: number | null;
    bi: number | null;
    zone: AbjZoneOrEmpty;
};

export type AbjPeComparisonRow = {
    kelurahanName: string;
    kecamatan: string;
    abjRutin: number | null;
    rutinHouses: number;
    rutinSurveys: number;
    abjPe: number | null;
    peHouses: number;
    peCount: number;
    delta: number | null;
    hasAnomaly: boolean;
};

export type AbjAnalyticsData = {
    periodLabel: string;
    periodShortLabel: string;
    summary: {
        abj: number | null;
        hi: number | null;
        ci: number | null;
        bi: number | null;
        zone: AbjZoneOrEmpty;
        meetsTarget: boolean;
        housesInspected: number;
        housesPositive: number;
        housesFree: number;
        containersInspected: number;
        containersPositive: number;
        totalSurveys: number;
        verifiedCount: number;
        submittedCount: number;
        draftCount: number;
        rejectedCount: number;
        kelurahanReported: number;
        kelurahanTotal: number;
        kelurahanMeetingTarget: number;
        compliancePercent: number;
    };
    monthlyTrend: Array<{
        month: number;
        label: string;
        abjRutin: number | null;
        housesInspected: number;
        surveyCount: number;
        abjPe: number | null;
        peCount: number;
    }>;
    kelurahanRanking: AbjKelurahanRankingRow[];
    puskesmasCompliance: AbjPuskesmasComplianceRow[];
    unreportedKelurahan: Array<{
        kelurahanId: string;
        kelurahanName: string;
        kecamatan: string;
        puskesmasName: string | null;
    }>;
    containerAnalysis: Array<{
        key: ContainerTypeKey;
        label: string;
        inspected: number;
        positive: number;
        positivityRate: number;
    }>;
    peComparison: AbjPeComparisonRow[];
    nonResidentialLocations: Array<{
        kelurahanName: string;
        kecamatan: string;
        category: AbjSurveyCategory;
        locationName: string;
        locationSubtype: string | null;
        surveyCount: number;
        housesInspected: number;
        housesPositive: number;
        abj: number;
        zone: AbjZone;
    }>;
};

export type DashboardAbjSummary = {
    periodLabel: string;
    abjPercent: number | null;
    zone: AbjZoneOrEmpty;
    housesInspected: number;
    kelurahanReported: number;
    kelurahanTotal: number;
    pendingVerification: number;
    surveyCount: number;
};

export type PublicAbjSummary = {
    abjPercent: number | null;
    zone: AbjZoneOrEmpty;
    kelurahanReported: number;
    kelurahanTotal: number;
    housesInspected: number;
    periodLabel: string;
};

function normName(v: string | null | undefined): string {
    return (v ?? '').trim().toLowerCase();
}

function generateSurveyNumber(year: number, month: number): string {
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `ABJ-${year}${String(month).padStart(2, '0')}-${suffix}`;
}

function activeStatusesForStats(verifiedOnly?: boolean): AbjSurveyStatus[] {
    return verifiedOnly ? ['VERIFIED'] : ['VERIFIED', 'SUBMITTED'];
}

function buildPuskesmasKelurahanLookup(
    puskesmasRows: Array<{ id: string; name: string; kelurahanList: string[] }>,
) {
    const kelToPkm = new Map<string, { id: string; name: string }>();
    for (const p of puskesmasRows) {
        for (const k of p.kelurahanList ?? []) {
            const key = normName(k);
            if (key && !kelToPkm.has(key)) {
                kelToPkm.set(key, { id: p.id, name: p.name });
            }
        }
    }
    return kelToPkm;
}

/** Form dropdown options filtered strictly to the actor's allowed scope. */
export async function getAbjFormOptions(actor: Actor): Promise<AbjFormOptions> {
    await ensureDatabaseSchema();
    if (!canAccessAbjModule(actor.role)) {
        return {
            kelurahanList: [],
            puskesmasList: [],
            locationSuggestions: [],
            defaultOfficerName: '',
            defaultInstitutionId: null,
            isPuskesmasUncovered: false,
        };
    }

    const db = getDb();
    const scopedInstId = scopeToInstitution(actor);
    const suggestionWhere = scopedInstId
        ? and(
              eq(abjSurveys.institutionId, scopedInstId),
              sql`${abjSurveys.locationName} is not null and btrim(${abjSurveys.locationName}) <> ''`,
          )
        : sql`${abjSurveys.locationName} is not null and btrim(${abjSurveys.locationName}) <> ''`;

    const [[userRow], allKelurahan, allInstitutions, rawSuggestions] =
        await Promise.all([
            db
                .select({ name: users.name })
                .from(users)
                .where(eq(users.id, actor.userId))
                .limit(1),
            db
                .select({
                    id: kelurahan.id,
                    name: kelurahan.name,
                    kecamatan: kelurahan.kecamatan,
                    kota: kelurahan.kota,
                    provinsi: kelurahan.provinsi,
                    rtCountsByRw: kelurahan.rtCountsByRw,
                })
                .from(kelurahan)
                .orderBy(asc(kelurahan.kecamatan), asc(kelurahan.name)),
            db
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    type: institutions.type,
                    kelurahanList: institutions.kelurahanList,
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.isActive, true),
                        inArray(institutions.type, [
                            'PUSKESMAS',
                            'DINAS_KESEHATAN',
                        ]),
                    ),
                )
                .orderBy(asc(institutions.name)),
            db
                .select({
                    kelurahanId: abjSurveys.kelurahanId,
                    kelurahanName: abjSurveys.kelurahanName,
                    category: abjSurveys.category,
                    locationName: abjSurveys.locationName,
                    locationSubtype: abjSurveys.locationSubtype,
                    abj: abjSurveys.abj,
                    surveyDate: abjSurveys.surveyDate,
                })
                .from(abjSurveys)
                .where(suggestionWhere)
                .orderBy(desc(abjSurveys.surveyDate))
                .limit(400),
        ]);

    const suggestionMap = new Map<string, AbjLocationSuggestion>();
    for (const r of rawSuggestions) {
        const cleanName = (r.locationName ?? '').trim();
        if (!cleanName) continue;
        const key = `${r.kelurahanId ?? normName(r.kelurahanName)}::${r.category}::${normName(cleanName)}`;
        const existing = suggestionMap.get(key);
        if (existing) {
            existing.surveyCount += 1;
        } else {
            suggestionMap.set(key, {
                kelurahanId: r.kelurahanId,
                kelurahanName: r.kelurahanName,
                category: r.category,
                locationName: cleanName,
                locationSubtype: r.locationSubtype,
                surveyCount: 1,
                lastAbj: Number(r.abj),
            });
        }
    }
    const locationSuggestions = Array.from(suggestionMap.values());

    if (actor.role === 'PUSKESMAS') {
        const myInst = allInstitutions.find(
            (i) => i.id === actor.institutionId,
        );
        const allowedNames = new Set(
            (myInst?.kelurahanList ?? [])
                .map((n) => normName(n))
                .filter(Boolean),
        );
        const filteredKel = allKelurahan.filter((k) =>
            allowedNames.has(normName(k.name)),
        );
        return {
            kelurahanList: filteredKel,
            puskesmasList: myInst ? [myInst] : [],
            locationSuggestions,
            defaultOfficerName: userRow?.name ?? '',
            defaultInstitutionId: actor.institutionId,
            isPuskesmasUncovered: allowedNames.size === 0,
        };
    }

    return {
        kelurahanList: allKelurahan,
        puskesmasList: allInstitutions,
        locationSuggestions,
        defaultOfficerName: userRow?.name ?? '',
        defaultInstitutionId:
            actor.institutionId ?? allInstitutions[0]?.id ?? null,
        isPuskesmasUncovered: false,
    };
}

/** Computes server-authoritative summary fields from validated input. */
function computeServerSurveyMetrics(parsed: AbjSurveyInput) {
    if (parsed.inputMode === 'DETAIL') {
        const rollup = rollupPremisesToSummary(
            (parsed.premises ?? []).map((p) => ({
                insideContainersInspected: p.insideContainersInspected,
                insideContainersPositive: p.insideContainersPositive,
                outsideContainersInspected: p.outsideContainersInspected,
                outsideContainersPositive: p.outsideContainersPositive,
                containerDetails: p.containerDetails,
            })),
        );
        return {
            housesInspected: rollup.housesInspected,
            housesPositive: rollup.housesPositive,
            housesFree: rollup.housesFree,
            containersInspected: rollup.containersInspected,
            containersPositive: rollup.containersPositive,
            containersInsideInspected: rollup.containersInsideInspected,
            containersInsidePositive: rollup.containersInsidePositive,
            containersOutsideInspected: rollup.containersOutsideInspected,
            containersOutsidePositive: rollup.containersOutsidePositive,
            containerBreakdown:
                Object.keys(rollup.containerBreakdown).length > 0
                    ? rollup.containerBreakdown
                    : null,
            abj: rollup.abj,
            hi: rollup.hi,
            ci: rollup.ci,
            bi: rollup.bi,
            abjZone: rollup.zone,
            premisePositivity: rollup.premisePositivity,
        };
    }

    const totalContainersInspected =
        parsed.containersInsideInspected + parsed.containersOutsideInspected;
    const totalContainersPositive =
        parsed.containersInsidePositive + parsed.containersOutsidePositive;

    const indices = calculateAbjIndices({
        housesInspected: parsed.housesInspected,
        housesPositive: parsed.housesPositive,
        containersInspected: totalContainersInspected,
        containersPositive: totalContainersPositive,
    });

    const cleanBreakdown: ContainerBreakdownMap = {};
    if (parsed.containerBreakdown) {
        for (const [k, v] of Object.entries(parsed.containerBreakdown)) {
            if (v && (v.inspected > 0 || v.positive > 0)) {
                cleanBreakdown[k as ContainerTypeKey] = {
                    inspected: v.inspected,
                    positive: Math.min(v.inspected, v.positive),
                };
            }
        }
    }

    return {
        housesInspected: indices.housesInspected,
        housesPositive: indices.housesPositive,
        housesFree: indices.housesFree,
        containersInspected: indices.containersInspected,
        containersPositive: indices.containersPositive,
        containersInsideInspected: parsed.containersInsideInspected,
        containersInsidePositive: Math.min(
            parsed.containersInsideInspected,
            parsed.containersInsidePositive,
        ),
        containersOutsideInspected: parsed.containersOutsideInspected,
        containersOutsidePositive: Math.min(
            parsed.containersOutsideInspected,
            parsed.containersOutsidePositive,
        ),
        containerBreakdown:
            Object.keys(cleanBreakdown).length > 0 ? cleanBreakdown : null,
        abj: indices.abj,
        hi: indices.hi,
        ci: indices.ci,
        bi: indices.bi,
        abjZone: indices.zone,
        premisePositivity: [] as boolean[],
    };
}

/** Resolves and enforces target institution + kelurahan ownership. */
async function resolveTargetInstitutionAndKelurahan(
    actor: Actor,
    kelurahanId: string,
    requestedInstitutionId?: string,
): Promise<
    | {
          ok: true;
          institutionId: string;
          kelRow: {
              id: string;
              name: string;
              kecamatan: string;
              kota: string;
              provinsi: string;
          };
      }
    | { ok: false; error: string }
> {
    const db = getDb();
    const [kelRow] = await db
        .select({
            id: kelurahan.id,
            name: kelurahan.name,
            kecamatan: kelurahan.kecamatan,
            kota: kelurahan.kota,
            provinsi: kelurahan.provinsi,
        })
        .from(kelurahan)
        .where(eq(kelurahan.id, kelurahanId))
        .limit(1);

    if (!kelRow) {
        return { ok: false, error: 'Kelurahan yang dipilih tidak ditemukan.' };
    }

    if (actor.role === 'PUSKESMAS') {
        if (!actor.institutionId) {
            return {
                ok: false,
                error: 'Akun Puskesmas belum terhubung ke institusi.',
            };
        }
        const [inst] = await db
            .select({
                id: institutions.id,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(eq(institutions.id, actor.institutionId))
            .limit(1);

        if (!inst) {
            return { ok: false, error: 'Institusi Puskesmas tidak ditemukan.' };
        }

        const allowed = new Set(
            (inst.kelurahanList ?? []).map((k) => normName(k)).filter(Boolean),
        );
        if (!allowed.has(normName(kelRow.name))) {
            return {
                ok: false,
                error: `Kelurahan ${kelRow.name} bukan bagian dari wilayah kerja Puskesmas Anda.`,
            };
        }

        return { ok: true, institutionId: inst.id, kelRow };
    }

    // DINKES / ADMIN: prefer explicit institutionId, else Puskesmas covering the kelurahan, else actor's institutionId.
    let targetInstId =
        requestedInstitutionId && isValidUuid(requestedInstitutionId)
            ? requestedInstitutionId
            : null;

    if (!targetInstId) {
        const pkmRows = await db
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
            );
        const match = pkmRows.find((p) =>
            (p.kelurahanList ?? []).some(
                (k) => normName(k) === normName(kelRow.name),
            ),
        );
        targetInstId = match?.id ?? actor.institutionId;
    }

    if (!targetInstId) {
        const [fallbackInst] = await db
            .select({ id: institutions.id })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .limit(1);
        targetInstId = fallbackInst?.id ?? null;
    }

    if (!targetInstId) {
        return {
            ok: false,
            error: 'Institusi pelapor wajib dipilih (belum ada institusi aktif).',
        };
    }

    return { ok: true, institutionId: targetInstId, kelRow };
}

function resolveLocationMeta(input: AbjSurveyInput): {
    rw: string | null;
    rt: string | null;
    locationName: string | null;
    locationSubtype: string | null;
} {
    const nonRes = isNonResidentialCategory(input.category);
    let locName = (input.locationName ?? '').trim() || null;
    if (
        nonRes &&
        !locName &&
        input.inputMode === 'DETAIL' &&
        input.premises.length > 0
    ) {
        const first = input.premises[0]?.ownerOrPlaceName?.trim() ?? '';
        if (first) {
            locName =
                input.premises.length > 1
                    ? `${first} (+${input.premises.length - 1} lokasi)`
                    : first;
        }
    }
    const locSub =
        (input.locationSubtype ?? '').trim() ||
        (nonRes && input.inputMode === 'DETAIL'
            ? (input.premises[0]?.buildingType ?? null)
            : null);

    return {
        rw: nonRes ? null : (input.rw ?? null),
        rt: nonRes ? null : (input.rt ?? null),
        locationName: locName,
        locationSubtype: locSub,
    };
}

export async function createAbjSurvey(
    actor: Actor,
    rawInput: unknown,
): Promise<AbjWriteResult> {
    await ensureDatabaseSchema();
    if (
        !canCreateAbjSurvey(actor.role) &&
        !hasPermission(actor.permissions, 'abj:create')
    ) {
        return {
            ok: false,
            error: 'Peran Anda tidak memiliki izin untuk menginput survei ABJ.',
        };
    }

    const parsed = abjSurveyInputSchema.safeParse(rawInput);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Data formulir survei ABJ tidak valid.',
        };
    }

    const input = parsed.data;
    const resolved = await resolveTargetInstitutionAndKelurahan(
        actor,
        input.kelurahanId,
        input.institutionId,
    );
    if (!resolved.ok) return resolved;

    const metrics = computeServerSurveyMetrics(input);
    const locMeta = resolveLocationMeta(input);
    const nonRes = isNonResidentialCategory(input.category);
    const wib = toWibParts(input.surveyDate);
    const { week: periodWeek } = getIsoWeekJakarta(input.surveyDate);
    const surveyNumber = generateSurveyNumber(wib.year, wib.month);
    const initialStatus: AbjSurveyStatus = input.submitImmediately
        ? 'SUBMITTED'
        : 'DRAFT';
    const now = new Date();

    const db = getDb();
    const createdId = await db.transaction(async (tx) => {
        const [inserted] = await tx
            .insert(abjSurveys)
            .values({
                surveyNumber,
                institutionId: resolved.institutionId,
                kelurahanId: resolved.kelRow.id,
                kelurahanName: resolved.kelRow.name,
                kecamatan: resolved.kelRow.kecamatan,
                kota: resolved.kelRow.kota,
                provinsi: resolved.kelRow.provinsi,
                rw: locMeta.rw,
                rt: locMeta.rt,
                locationName: locMeta.locationName,
                locationSubtype: locMeta.locationSubtype,
                surveyDate: input.surveyDate,
                periodYear: wib.year,
                periodMonth: wib.month,
                periodWeek,
                category: input.category,
                inputMode: input.inputMode,
                officerName: input.officerName,
                officerId: actor.userId,
                jumantikCount: input.jumantikCount,
                housesInspected: metrics.housesInspected,
                housesPositive: metrics.housesPositive,
                housesFree: metrics.housesFree,
                containersInspected: metrics.containersInspected,
                containersPositive: metrics.containersPositive,
                containersInsideInspected: metrics.containersInsideInspected,
                containersInsidePositive: metrics.containersInsidePositive,
                containersOutsideInspected: metrics.containersOutsideInspected,
                containersOutsidePositive: metrics.containersOutsidePositive,
                containerBreakdown: metrics.containerBreakdown,
                abj: metrics.abj.toFixed(2),
                houseIndex: metrics.hi.toFixed(2),
                containerIndex: metrics.ci.toFixed(2),
                breteauIndex: metrics.bi.toFixed(2),
                abjZone: metrics.abjZone,
                abateDistributed: input.abateDistributed,
                abateGram: Number(input.abateGram ?? 0).toFixed(2),
                psnDone: input.psnDone,
                notes: input.notes || null,
                status: initialStatus,
                submittedAt: initialStatus === 'SUBMITTED' ? now : null,
                createdById: actor.userId,
                updatedById: actor.userId,
            })
            .returning({ id: abjSurveys.id });

        if (input.inputMode === 'DETAIL' && input.premises.length > 0) {
            await tx.insert(abjSurveyPremises).values(
                input.premises.map((p, idx) => ({
                    surveyId: inserted.id,
                    sequenceNumber: idx + 1,
                    buildingType: p.buildingType,
                    ownerOrPlaceName: p.ownerOrPlaceName,
                    addressDetail: p.addressDetail || null,
                    rt: nonRes ? null : (p.rt ?? input.rt ?? null),
                    rw: nonRes ? null : (p.rw ?? input.rw ?? null),
                    latitude: p.latitude ?? null,
                    longitude: p.longitude ?? null,
                    insideContainersInspected: p.insideContainersInspected,
                    insideContainersPositive: Math.min(
                        p.insideContainersInspected,
                        p.insideContainersPositive,
                    ),
                    outsideContainersInspected: p.outsideContainersInspected,
                    outsideContainersPositive: Math.min(
                        p.outsideContainersInspected,
                        p.outsideContainersPositive,
                    ),
                    isPositive: metrics.premisePositivity[idx] ?? false,
                    containerDetails:
                        p.containerDetails && p.containerDetails.length > 0
                            ? p.containerDetails
                            : null,
                    abateGiven: p.abateGiven,
                    notes: p.notes || null,
                })),
            );
        }

        return inserted.id;
    });

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'ABJ_SURVEY',
        entityId: createdId,
        changes: {
            surveyNumber: { from: null, to: surveyNumber },
            kelurahan: { from: null, to: resolved.kelRow.name },
            abj: { from: null, to: metrics.abj },
            status: { from: null, to: initialStatus },
        },
    });

    if (initialStatus === 'SUBMITTED') {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: `Laporan ABJ Baru: ${resolved.kelRow.name}`,
                message: `Survei ${surveyNumber} mencatat ABJ ${metrics.abj.toFixed(1)}% (${metrics.housesInspected} rumah diperiksa) dan menunggu verifikasi Dinkes.`,
                type: 'ABJ_SUBMITTED',
                entityType: 'ABJ_SURVEY',
                entityId: createdId,
            },
        );
    }

    return { ok: true, id: createdId, surveyNumber };
}

export async function updateAbjSurvey(
    actor: Actor,
    id: string,
    rawInput: unknown,
): Promise<AbjWriteResult> {
    await ensureDatabaseSchema();
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID survei tidak valid.' };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: abjSurveys.id,
            surveyNumber: abjSurveys.surveyNumber,
            institutionId: abjSurveys.institutionId,
            status: abjSurveys.status,
            abj: abjSurveys.abj,
        })
        .from(abjSurveys)
        .where(eq(abjSurveys.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Survei ABJ tidak ditemukan.' };
    }

    if (
        !canManageAbjSurveyRow({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            surveyInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengubah survei ABJ ini (atau status sudah terkunci).',
        };
    }

    const parsed = abjSurveyInputSchema.safeParse(rawInput);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Data pembaruan survei ABJ tidak valid.',
        };
    }

    const input = parsed.data;
    const resolved = await resolveTargetInstitutionAndKelurahan(
        actor,
        input.kelurahanId,
        input.institutionId ?? existing.institutionId,
    );
    if (!resolved.ok) return resolved;

    const metrics = computeServerSurveyMetrics(input);
    const locMeta = resolveLocationMeta(input);
    const nonRes = isNonResidentialCategory(input.category);
    const wib = toWibParts(input.surveyDate);
    const { week: periodWeek } = getIsoWeekJakarta(input.surveyDate);

    let nextStatus: AbjSurveyStatus = existing.status;
    let submittedAt: Date | null | undefined;
    if (input.submitImmediately) {
        nextStatus = 'SUBMITTED';
        submittedAt = new Date();
    } else if (existing.status === 'REJECTED') {
        nextStatus = 'DRAFT';
    }

    await db.transaction(async (tx) => {
        await tx
            .update(abjSurveys)
            .set({
                institutionId: resolved.institutionId,
                kelurahanId: resolved.kelRow.id,
                kelurahanName: resolved.kelRow.name,
                kecamatan: resolved.kelRow.kecamatan,
                kota: resolved.kelRow.kota,
                provinsi: resolved.kelRow.provinsi,
                rw: locMeta.rw,
                rt: locMeta.rt,
                locationName: locMeta.locationName,
                locationSubtype: locMeta.locationSubtype,
                surveyDate: input.surveyDate,
                periodYear: wib.year,
                periodMonth: wib.month,
                periodWeek,
                category: input.category,
                inputMode: input.inputMode,
                officerName: input.officerName,
                jumantikCount: input.jumantikCount,
                housesInspected: metrics.housesInspected,
                housesPositive: metrics.housesPositive,
                housesFree: metrics.housesFree,
                containersInspected: metrics.containersInspected,
                containersPositive: metrics.containersPositive,
                containersInsideInspected: metrics.containersInsideInspected,
                containersInsidePositive: metrics.containersInsidePositive,
                containersOutsideInspected: metrics.containersOutsideInspected,
                containersOutsidePositive: metrics.containersOutsidePositive,
                containerBreakdown: metrics.containerBreakdown,
                abj: metrics.abj.toFixed(2),
                houseIndex: metrics.hi.toFixed(2),
                containerIndex: metrics.ci.toFixed(2),
                breteauIndex: metrics.bi.toFixed(2),
                abjZone: metrics.abjZone,
                abateDistributed: input.abateDistributed,
                abateGram: Number(input.abateGram ?? 0).toFixed(2),
                psnDone: input.psnDone,
                notes: input.notes || null,
                status: nextStatus,
                ...(submittedAt !== undefined ? { submittedAt } : {}),
                updatedById: actor.userId,
            })
            .where(eq(abjSurveys.id, id));

        await tx
            .delete(abjSurveyPremises)
            .where(eq(abjSurveyPremises.surveyId, id));

        if (input.inputMode === 'DETAIL' && input.premises.length > 0) {
            await tx.insert(abjSurveyPremises).values(
                input.premises.map((p, idx) => ({
                    surveyId: id,
                    sequenceNumber: idx + 1,
                    buildingType: p.buildingType,
                    ownerOrPlaceName: p.ownerOrPlaceName,
                    addressDetail: p.addressDetail || null,
                    rt: nonRes ? null : (p.rt ?? input.rt ?? null),
                    rw: nonRes ? null : (p.rw ?? input.rw ?? null),
                    latitude: p.latitude ?? null,
                    longitude: p.longitude ?? null,
                    insideContainersInspected: p.insideContainersInspected,
                    insideContainersPositive: Math.min(
                        p.insideContainersInspected,
                        p.insideContainersPositive,
                    ),
                    outsideContainersInspected: p.outsideContainersInspected,
                    outsideContainersPositive: Math.min(
                        p.outsideContainersInspected,
                        p.outsideContainersPositive,
                    ),
                    isPositive: metrics.premisePositivity[idx] ?? false,
                    containerDetails:
                        p.containerDetails && p.containerDetails.length > 0
                            ? p.containerDetails
                            : null,
                    abateGiven: p.abateGiven,
                    notes: p.notes || null,
                })),
            );
        }
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ABJ_SURVEY',
        entityId: id,
        changes: {
            abj: { from: Number(existing.abj), to: metrics.abj },
            status: { from: existing.status, to: nextStatus },
        },
    });

    if (nextStatus === 'SUBMITTED' && existing.status !== 'SUBMITTED') {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: `Laporan ABJ Dikirim: ${resolved.kelRow.name}`,
                message: `Survei ${existing.surveyNumber} mencatat ABJ ${metrics.abj.toFixed(1)}% dan menunggu verifikasi Dinkes.`,
                type: 'ABJ_SUBMITTED',
                entityType: 'ABJ_SURVEY',
                entityId: id,
            },
        );
    }

    return { ok: true, id, surveyNumber: existing.surveyNumber };
}

export async function submitAbjSurvey(
    actor: Actor,
    id: string,
): Promise<AbjWriteResult> {
    await ensureDatabaseSchema();
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID survei tidak valid.' };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: abjSurveys.id,
            surveyNumber: abjSurveys.surveyNumber,
            kelurahanName: abjSurveys.kelurahanName,
            abj: abjSurveys.abj,
            housesInspected: abjSurveys.housesInspected,
            institutionId: abjSurveys.institutionId,
            status: abjSurveys.status,
        })
        .from(abjSurveys)
        .where(eq(abjSurveys.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Survei ABJ tidak ditemukan.' };
    }

    if (
        !canSubmitAbjSurveyRow({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            surveyInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        return {
            ok: false,
            error: 'Survei ini tidak dapat dikirim dalam status saat ini.',
        };
    }

    await db
        .update(abjSurveys)
        .set({
            status: 'SUBMITTED',
            submittedAt: new Date(),
            updatedById: actor.userId,
        })
        .where(eq(abjSurveys.id, id));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ABJ_SURVEY',
        entityId: id,
        changes: { status: { from: existing.status, to: 'SUBMITTED' } },
    });

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
        {
            title: `Verifikasi ABJ Diperlukan: ${existing.kelurahanName}`,
            message: `Survei ${existing.surveyNumber} (ABJ ${Number(existing.abj).toFixed(1)}%, ${existing.housesInspected} rumah) menunggu verifikasi.`,
            type: 'ABJ_SUBMITTED',
            entityType: 'ABJ_SURVEY',
            entityId: id,
        },
    );

    return { ok: true, id, surveyNumber: existing.surveyNumber };
}

export async function verifyAbjSurvey(
    actor: Actor,
    id: string,
    rawDecision: unknown,
): Promise<AbjWriteResult> {
    await ensureDatabaseSchema();
    if (!canVerifyAbjSurvey(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan dan Admin yang dapat memverifikasi laporan ABJ.',
        };
    }
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID survei tidak valid.' };
    }

    const parsed = abjVerifySchema.safeParse(rawDecision);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Keputusan verifikasi tidak valid.',
        };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: abjSurveys.id,
            surveyNumber: abjSurveys.surveyNumber,
            kelurahanName: abjSurveys.kelurahanName,
            institutionId: abjSurveys.institutionId,
            status: abjSurveys.status,
        })
        .from(abjSurveys)
        .where(eq(abjSurveys.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Survei ABJ tidak ditemukan.' };
    }

    const { decision, notes } = parsed.data;
    await db
        .update(abjSurveys)
        .set({
            status: decision,
            verifiedAt: new Date(),
            verifiedById: actor.userId,
            verificationNotes: notes || null,
            updatedById: actor.userId,
        })
        .where(eq(abjSurveys.id, id));

    await audit({
        actor,
        action: 'VERIFY',
        entityType: 'ABJ_SURVEY',
        entityId: id,
        changes: {
            status: { from: existing.status, to: decision },
            verificationNotes: { from: null, to: notes || null },
        },
    });

    await insertNotifications(
        { kind: 'INSTITUTION', institutionId: existing.institutionId, program: 'DBD' },
        {
            title:
                decision === 'VERIFIED'
                    ? `Laporan ABJ Disetujui: ${existing.kelurahanName}`
                    : `Laporan ABJ Perlu Revisi: ${existing.kelurahanName}`,
            message:
                decision === 'VERIFIED'
                    ? `Survei ${existing.surveyNumber} telah diverifikasi Dinas Kesehatan.`
                    : `Survei ${existing.surveyNumber} dikembalikan oleh Dinas Kesehatan. Catatan: ${notes}`,
            type: decision === 'VERIFIED' ? 'ABJ_VERIFIED' : 'ABJ_REJECTED',
            entityType: 'ABJ_SURVEY',
            entityId: id,
        },
    );

    return { ok: true, id, surveyNumber: existing.surveyNumber };
}

export async function deleteAbjSurvey(
    actor: Actor,
    id: string,
): Promise<AbjWriteResult> {
    await ensureDatabaseSchema();
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID survei tidak valid.' };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: abjSurveys.id,
            surveyNumber: abjSurveys.surveyNumber,
            institutionId: abjSurveys.institutionId,
            status: abjSurveys.status,
        })
        .from(abjSurveys)
        .where(eq(abjSurveys.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, error: 'Survei ABJ tidak ditemukan.' };
    }

    if (
        !canManageAbjSurveyRow({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            surveyInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin menghapus survei ABJ ini.',
        };
    }

    await db.delete(abjSurveys).where(eq(abjSurveys.id, id));

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'ABJ_SURVEY',
        entityId: id,
        changes: {
            surveyNumber: { from: existing.surveyNumber, to: null },
        },
    });

    return { ok: true, id, surveyNumber: existing.surveyNumber };
}

function buildAbjConditions(actor: Actor, filters: AbjListFilters): SQL[] {
    const conditions: SQL[] = [];
    const scopedInstId = scopeToInstitution(actor);
    if (scopedInstId) {
        conditions.push(eq(abjSurveys.institutionId, scopedInstId));
    } else if (filters.puskesmasId && isValidUuid(filters.puskesmasId)) {
        conditions.push(eq(abjSurveys.institutionId, filters.puskesmasId));
    }

    if (filters.period) {
        conditions.push(
            gte(abjSurveys.surveyDate, filters.period.start),
            lt(abjSurveys.surveyDate, filters.period.end),
        );
    }

    if (filters.kecamatan?.trim()) {
        const kec = filters.kecamatan.trim().toLowerCase();
        conditions.push(sql`lower(btrim(${abjSurveys.kecamatan})) = ${kec}`);
    }

    if (filters.kelurahanId && isValidUuid(filters.kelurahanId)) {
        conditions.push(eq(abjSurveys.kelurahanId, filters.kelurahanId));
    }

    if (filters.category) {
        conditions.push(eq(abjSurveys.category, filters.category));
    }

    if (filters.status) {
        conditions.push(eq(abjSurveys.status, filters.status));
    } else if (filters.verifiedOnly) {
        conditions.push(eq(abjSurveys.status, 'VERIFIED'));
    }

    if (filters.zone) {
        conditions.push(eq(abjSurveys.abjZone, filters.zone));
    }

    if (filters.q?.trim()) {
        const pattern = `%${escapeLike(filters.q.trim())}%`;
        const searchCond = or(
            ilike(abjSurveys.surveyNumber, pattern),
            ilike(abjSurveys.kelurahanName, pattern),
            ilike(abjSurveys.kecamatan, pattern),
            ilike(abjSurveys.officerName, pattern),
            ilike(abjSurveys.locationName, pattern),
        );
        if (searchCond) conditions.push(searchCond);
    }

    return conditions;
}

export async function listAbjSurveys(
    actor: Actor,
    filters: AbjListFilters = {},
): Promise<{
    rows: AbjSurveyListRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    await ensureDatabaseSchema();
    if (!canAccessAbjModule(actor.role)) {
        return { rows: [], total: 0, page: 1, perPage: 25 };
    }

    const db = getDb();
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const offset = (page - 1) * perPage;

    const conditions = buildAbjConditions(actor, filters);
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rawRows, [totals]] = await Promise.all([
        db
            .select({
                id: abjSurveys.id,
                surveyNumber: abjSurveys.surveyNumber,
                institutionId: abjSurveys.institutionId,
                institutionName: institutions.name,
                kelurahanId: abjSurveys.kelurahanId,
                kelurahanName: abjSurveys.kelurahanName,
                kecamatan: abjSurveys.kecamatan,
                rw: abjSurveys.rw,
                rt: abjSurveys.rt,
                locationName: abjSurveys.locationName,
                locationSubtype: abjSurveys.locationSubtype,
                surveyDate: abjSurveys.surveyDate,
                category: abjSurveys.category,
                inputMode: abjSurveys.inputMode,
                officerName: abjSurveys.officerName,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                housesFree: abjSurveys.housesFree,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
                abj: abjSurveys.abj,
                houseIndex: abjSurveys.houseIndex,
                containerIndex: abjSurveys.containerIndex,
                breteauIndex: abjSurveys.breteauIndex,
                abjZone: abjSurveys.abjZone,
                status: abjSurveys.status,
                verificationNotes: abjSurveys.verificationNotes,
                createdAt: abjSurveys.createdAt,
            })
            .from(abjSurveys)
            .innerJoin(
                institutions,
                eq(abjSurveys.institutionId, institutions.id),
            )
            .where(where)
            .orderBy(desc(abjSurveys.surveyDate), desc(abjSurveys.createdAt))
            .limit(perPage)
            .offset(offset),
        db.select({ n: count() }).from(abjSurveys).where(where),
    ]);

    return {
        rows: rawRows.map((r) => ({
            ...r,
            abj: Number(r.abj),
            houseIndex: Number(r.houseIndex),
            containerIndex: Number(r.containerIndex),
            breteauIndex: Number(r.breteauIndex),
            abjZone: r.abjZone as AbjZone,
        })),
        total: Number(totals?.n ?? 0),
        page,
        perPage,
    };
}

export async function getAbjSurveyDetail(
    actor: Actor,
    id: string,
): Promise<AbjSurveyDetail | null> {
    await ensureDatabaseSchema();
    if (!canAccessAbjModule(actor.role) || !isValidUuid(id)) {
        return null;
    }

    const db = getDb();
    const scopedInstId = scopeToInstitution(actor);
    const conditions: SQL[] = [eq(abjSurveys.id, id)];
    if (scopedInstId) {
        conditions.push(eq(abjSurveys.institutionId, scopedInstId));
    }

    const [row] = await db
        .select({
            id: abjSurveys.id,
            surveyNumber: abjSurveys.surveyNumber,
            institutionId: abjSurveys.institutionId,
            institutionName: institutions.name,
            kelurahanId: abjSurveys.kelurahanId,
            kelurahanName: abjSurveys.kelurahanName,
            kecamatan: abjSurveys.kecamatan,
            kota: abjSurveys.kota,
            provinsi: abjSurveys.provinsi,
            rw: abjSurveys.rw,
            rt: abjSurveys.rt,
            locationName: abjSurveys.locationName,
            locationSubtype: abjSurveys.locationSubtype,
            surveyDate: abjSurveys.surveyDate,
            periodYear: abjSurveys.periodYear,
            periodMonth: abjSurveys.periodMonth,
            periodWeek: abjSurveys.periodWeek,
            category: abjSurveys.category,
            inputMode: abjSurveys.inputMode,
            officerName: abjSurveys.officerName,
            officerId: abjSurveys.officerId,
            jumantikCount: abjSurveys.jumantikCount,
            housesInspected: abjSurveys.housesInspected,
            housesPositive: abjSurveys.housesPositive,
            housesFree: abjSurveys.housesFree,
            containersInspected: abjSurveys.containersInspected,
            containersPositive: abjSurveys.containersPositive,
            containersInsideInspected: abjSurveys.containersInsideInspected,
            containersInsidePositive: abjSurveys.containersInsidePositive,
            containersOutsideInspected: abjSurveys.containersOutsideInspected,
            containersOutsidePositive: abjSurveys.containersOutsidePositive,
            containerBreakdown: abjSurveys.containerBreakdown,
            abj: abjSurveys.abj,
            houseIndex: abjSurveys.houseIndex,
            containerIndex: abjSurveys.containerIndex,
            breteauIndex: abjSurveys.breteauIndex,
            abjZone: abjSurveys.abjZone,
            abateDistributed: abjSurveys.abateDistributed,
            abateGram: abjSurveys.abateGram,
            psnDone: abjSurveys.psnDone,
            notes: abjSurveys.notes,
            status: abjSurveys.status,
            submittedAt: abjSurveys.submittedAt,
            verifiedAt: abjSurveys.verifiedAt,
            verifiedById: abjSurveys.verifiedById,
            verificationNotes: abjSurveys.verificationNotes,
            createdAt: abjSurveys.createdAt,
        })
        .from(abjSurveys)
        .innerJoin(institutions, eq(abjSurveys.institutionId, institutions.id))
        .where(and(...conditions))
        .limit(1);

    if (!row) return null;

    const [premiseRows, verifierRow] = await Promise.all([
        db
            .select({
                id: abjSurveyPremises.id,
                sequenceNumber: abjSurveyPremises.sequenceNumber,
                buildingType: abjSurveyPremises.buildingType,
                ownerOrPlaceName: abjSurveyPremises.ownerOrPlaceName,
                addressDetail: abjSurveyPremises.addressDetail,
                rt: abjSurveyPremises.rt,
                rw: abjSurveyPremises.rw,
                latitude: abjSurveyPremises.latitude,
                longitude: abjSurveyPremises.longitude,
                insideContainersInspected:
                    abjSurveyPremises.insideContainersInspected,
                insideContainersPositive:
                    abjSurveyPremises.insideContainersPositive,
                outsideContainersInspected:
                    abjSurveyPremises.outsideContainersInspected,
                outsideContainersPositive:
                    abjSurveyPremises.outsideContainersPositive,
                isPositive: abjSurveyPremises.isPositive,
                containerDetails: abjSurveyPremises.containerDetails,
                abateGiven: abjSurveyPremises.abateGiven,
                notes: abjSurveyPremises.notes,
            })
            .from(abjSurveyPremises)
            .where(eq(abjSurveyPremises.surveyId, id))
            .orderBy(asc(abjSurveyPremises.sequenceNumber)),
        row.verifiedById
            ? db
                  .select({ name: users.name })
                  .from(users)
                  .where(eq(users.id, row.verifiedById))
                  .limit(1)
            : Promise.resolve([]),
    ]);

    return {
        ...row,
        abj: Number(row.abj),
        houseIndex: Number(row.houseIndex),
        containerIndex: Number(row.containerIndex),
        breteauIndex: Number(row.breteauIndex),
        abjZone: row.abjZone as AbjZone,
        abateGram: Number(row.abateGram),
        verifiedByName: verifierRow[0]?.name ?? null,
        premises: premiseRows.map((p) => ({
            ...p,
            containerDetails: p.containerDetails ?? [],
        })),
    };
}

/**
 * Full ABJ analytics package: KPIs, 12-month trend vs 95% target,
 * kelurahan & puskesmas rankings, reporting compliance (unreported list),
 * TPA container positivity analysis, and Routine ABJ vs PE ABJ comparison.
 */
export async function getAbjAnalytics(
    actor: Actor,
    period: ResolvedPeriod,
    filters: Omit<AbjListFilters, 'period' | 'page' | 'perPage'> = {},
): Promise<AbjAnalyticsData> {
    await ensureDatabaseSchema();
    const db = getDb();
    const scopedInstId = scopeToInstitution(actor);
    const activeStatuses = activeStatusesForStats(filters.verifiedOnly);

    const periodConditions = buildAbjConditions(actor, {
        ...filters,
        period,
        status: undefined,
        verifiedOnly: false,
    });
    const periodWhere =
        periodConditions.length > 0 ? and(...periodConditions) : undefined;

    const yearStart = wibMidnight(period.referenceYear, 1, 1);
    const yearEnd = wibMidnight(period.referenceYear + 1, 1, 1);

    const yearSurveyConds: SQL[] = [
        gte(abjSurveys.surveyDate, yearStart),
        lt(abjSurveys.surveyDate, yearEnd),
        inArray(abjSurveys.status, activeStatuses),
    ];
    if (scopedInstId) {
        yearSurveyConds.push(eq(abjSurveys.institutionId, scopedInstId));
    } else if (filters.puskesmasId && isValidUuid(filters.puskesmasId)) {
        yearSurveyConds.push(eq(abjSurveys.institutionId, filters.puskesmasId));
    }
    if (filters.kecamatan?.trim()) {
        yearSurveyConds.push(
            sql`lower(btrim(${abjSurveys.kecamatan})) = ${filters.kecamatan.trim().toLowerCase()}`,
        );
    }

    const pePeriodConds: SQL[] = [
        gte(reportsPE.peDate, period.start),
        lt(reportsPE.peDate, period.end),
        inArray(reportsPE.status, ['SUBMITTED', 'VERIFIED']),
    ];
    const peYearConds: SQL[] = [
        gte(reportsPE.peDate, yearStart),
        lt(reportsPE.peDate, yearEnd),
        inArray(reportsPE.status, ['SUBMITTED', 'VERIFIED']),
    ];
    if (scopedInstId) {
        pePeriodConds.push(eq(reportsPE.institutionId, scopedInstId));
        peYearConds.push(eq(reportsPE.institutionId, scopedInstId));
    } else if (filters.puskesmasId && isValidUuid(filters.puskesmasId)) {
        pePeriodConds.push(eq(reportsPE.institutionId, filters.puskesmasId));
        peYearConds.push(eq(reportsPE.institutionId, filters.puskesmasId));
    }

    const [
        periodRows,
        yearRows,
        allKelurahan,
        activePuskesmas,
        pePeriodRows,
        peYearRows,
    ] = await Promise.all([
        db
            .select({
                id: abjSurveys.id,
                institutionId: abjSurveys.institutionId,
                kelurahanId: abjSurveys.kelurahanId,
                kelurahanName: abjSurveys.kelurahanName,
                kecamatan: abjSurveys.kecamatan,
                category: abjSurveys.category,
                locationName: abjSurveys.locationName,
                locationSubtype: abjSurveys.locationSubtype,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
                containerBreakdown: abjSurveys.containerBreakdown,
                status: abjSurveys.status,
            })
            .from(abjSurveys)
            .where(periodWhere),
        db
            .select({
                periodMonth: abjSurveys.periodMonth,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
            })
            .from(abjSurveys)
            .where(and(...yearSurveyConds)),
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
            })
            .from(kelurahan)
            .orderBy(asc(kelurahan.kecamatan), asc(kelurahan.name)),
        db
            .select({
                id: institutions.id,
                name: institutions.name,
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
        db
            .select({
                kelurahanName: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                housesInspected: reportsPE.housesInspected,
                housesPositive: reportsPE.housesPositive,
                containersInspected: reportsPE.containersInspected,
                containersPositive: reportsPE.containersPositive,
            })
            .from(reportsPE)
            .innerJoin(reportsRS, eq(reportsPE.reportRSId, reportsRS.id))
            .where(and(...pePeriodConds)),
        db
            .select({
                peDate: reportsPE.peDate,
                housesInspected: reportsPE.housesInspected,
                housesPositive: reportsPE.housesPositive,
                containersInspected: reportsPE.containersInspected,
                containersPositive: reportsPE.containersPositive,
            })
            .from(reportsPE)
            .where(and(...peYearConds)),
    ]);

    // Filter master kelurahan & puskesmas to actor's scope
    const visiblePuskesmas = scopedInstId
        ? activePuskesmas.filter((p) => p.id === scopedInstId)
        : filters.puskesmasId && isValidUuid(filters.puskesmasId)
          ? activePuskesmas.filter((p) => p.id === filters.puskesmasId)
          : activePuskesmas;

    const kelToPkm = buildPuskesmasKelurahanLookup(activePuskesmas);

    let scopedKelurahan = allKelurahan;
    if (
        scopedInstId ||
        (filters.puskesmasId && isValidUuid(filters.puskesmasId))
    ) {
        const allowedNames = new Set(
            visiblePuskesmas.flatMap((p) =>
                (p.kelurahanList ?? []).map((k) => normName(k)),
            ),
        );
        scopedKelurahan = allKelurahan.filter((k) =>
            allowedNames.has(normName(k.name)),
        );
    }
    if (filters.kecamatan?.trim()) {
        const kec = filters.kecamatan.trim().toLowerCase();
        scopedKelurahan = scopedKelurahan.filter(
            (k) => normName(k.kecamatan) === kec,
        );
    }

    // Status tallies across periodRows
    let verifiedCount = 0;
    let submittedCount = 0;
    let draftCount = 0;
    let rejectedCount = 0;
    for (const r of periodRows) {
        if (r.status === 'VERIFIED') verifiedCount++;
        else if (r.status === 'SUBMITTED') submittedCount++;
        else if (r.status === 'DRAFT') draftCount++;
        else if (r.status === 'REJECTED') rejectedCount++;
    }

    const activeStatusSet = new Set<AbjSurveyStatus>(activeStatuses);
    const activePeriodRows = periodRows.filter((r) =>
        activeStatusSet.has(r.status),
    );

    const overallAgg = aggregateAbjRecords(activePeriodRows);

    // Group active period rows by kelurahan
    const byKel = new Map<
        string,
        {
            kelurahanId: string | null;
            kelurahanName: string;
            kecamatan: string;
            rows: typeof activePeriodRows;
            verifiedCount: number;
            submittedCount: number;
        }
    >();

    for (const r of activePeriodRows) {
        const key = normName(r.kelurahanName);
        const cur = byKel.get(key) ?? {
            kelurahanId: r.kelurahanId,
            kelurahanName: r.kelurahanName,
            kecamatan: r.kecamatan,
            rows: [],
            verifiedCount: 0,
            submittedCount: 0,
        };
        cur.rows.push(r);
        if (r.status === 'VERIFIED') cur.verifiedCount++;
        else if (r.status === 'SUBMITTED') cur.submittedCount++;
        byKel.set(key, cur);
    }

    const kelurahanRanking: AbjKelurahanRankingRow[] = Array.from(
        byKel.values(),
    )
        .map((g) => {
            const agg = aggregateAbjRecords(g.rows);
            const pkm = kelToPkm.get(normName(g.kelurahanName));
            return {
                kelurahanId: g.kelurahanId,
                kelurahanName: g.kelurahanName,
                kecamatan: g.kecamatan,
                puskesmasName: pkm?.name ?? null,
                surveyCount: g.rows.length,
                verifiedCount: g.verifiedCount,
                submittedCount: g.submittedCount,
                housesInspected: agg.housesInspected,
                housesPositive: agg.housesPositive,
                housesFree: agg.housesFree,
                containersInspected: agg.containersInspected,
                containersPositive: agg.containersPositive,
                abj: agg.abj,
                hi: agg.hi,
                ci: agg.ci,
                bi: agg.bi,
                zone: agg.zone,
            };
        })
        .sort((a, b) => a.abj - b.abj || b.housesInspected - a.housesInspected);

    const kelurahanMeetingTarget = kelurahanRanking.filter(
        (k) => k.abj >= 95,
    ).length;

    const unreportedKelurahan = scopedKelurahan
        .filter((k) => !byKel.has(normName(k.name)))
        .map((k) => ({
            kelurahanId: k.id,
            kelurahanName: k.name,
            kecamatan: k.kecamatan,
            puskesmasName: kelToPkm.get(normName(k.name))?.name ?? null,
        }));

    const kelurahanTotal = scopedKelurahan.length;
    const kelurahanReported = scopedKelurahan.filter((k) =>
        byKel.has(normName(k.name)),
    ).length;
    const compliancePercent =
        kelurahanTotal > 0
            ? Number(((kelurahanReported / kelurahanTotal) * 100).toFixed(1))
            : 0;

    // Puskesmas compliance
    const puskesmasCompliance: AbjPuskesmasComplianceRow[] =
        visiblePuskesmas.map((p) => {
            const kelList = (p.kelurahanList ?? [])
                .map((k) => k.trim())
                .filter(Boolean);
            const reportedNames: string[] = [];
            const unreportedNames: string[] = [];
            let verifiedKelCount = 0;

            for (const kelName of kelList) {
                const entry = byKel.get(normName(kelName));
                if (entry) {
                    reportedNames.push(kelName);
                    if (entry.verifiedCount > 0) verifiedKelCount++;
                } else {
                    unreportedNames.push(kelName);
                }
            }

            const pkmSurveys = activePeriodRows.filter(
                (r) => r.institutionId === p.id,
            );
            const agg = aggregateAbjRecords(pkmSurveys);

            return {
                institutionId: p.id,
                institutionName: p.name,
                totalKelurahan: kelList.length,
                reportedKelurahan: reportedNames.length,
                verifiedKelurahan: verifiedKelCount,
                unreportedKelurahanNames: unreportedNames,
                compliancePercent:
                    kelList.length > 0
                        ? Number(
                              (
                                  (reportedNames.length / kelList.length) *
                                  100
                              ).toFixed(1),
                          )
                        : 0,
                surveyCount: pkmSurveys.length,
                housesInspected: agg.housesInspected,
                housesPositive: agg.housesPositive,
                abj: agg.housesInspected > 0 ? agg.abj : null,
                hi: agg.housesInspected > 0 ? agg.hi : null,
                ci: agg.housesInspected > 0 ? agg.ci : null,
                bi: agg.housesInspected > 0 ? agg.bi : null,
                zone: agg.zoneOrEmpty,
            };
        });

    // 12-month trend (Jan-Dec)
    const monthlyTrend = Array.from({ length: 12 }, (_, idx) => {
        const month = idx + 1;
        const mSurveys = yearRows.filter((r) => r.periodMonth === month);
        const mPe = peYearRows.filter(
            (p) => toWibParts(p.peDate).month === month,
        );
        const aggRutin = aggregateAbjRecords(mSurveys);
        const aggPe = aggregateAbjRecords(mPe);
        return {
            month,
            label: MONTH_NAMES_ID[month].slice(0, 3),
            abjRutin: aggRutin.housesInspected > 0 ? aggRutin.abj : null,
            housesInspected: aggRutin.housesInspected,
            surveyCount: mSurveys.length,
            abjPe: aggPe.housesInspected > 0 ? aggPe.abj : null,
            peCount: mPe.length,
        };
    });

    // Container / TPA analysis
    const containerAnalysis = mergeContainerBreakdowns(
        activePeriodRows.map((r) => r.containerBreakdown),
    );

    // Routine ABJ vs PE ABJ comparison per kelurahan
    const peByKel = new Map<
        string,
        {
            kelurahanName: string;
            kecamatan: string;
            rows: typeof pePeriodRows;
        }
    >();
    for (const p of pePeriodRows) {
        if (!p.kelurahanName?.trim()) continue;
        const key = normName(p.kelurahanName);
        if (
            filters.kecamatan?.trim() &&
            normName(p.kecamatan) !== normName(filters.kecamatan)
        ) {
            continue;
        }
        const cur = peByKel.get(key) ?? {
            kelurahanName: p.kelurahanName.trim(),
            kecamatan: (p.kecamatan ?? '—').trim(),
            rows: [],
        };
        cur.rows.push(p);
        peByKel.set(key, cur);
    }

    const allCompareKeys = new Set<string>([
        ...byKel.keys(),
        ...peByKel.keys(),
    ]);
    const peComparison: AbjPeComparisonRow[] = Array.from(allCompareKeys)
        .map((key) => {
            const rGroup = byKel.get(key);
            const pGroup = peByKel.get(key);
            const rAgg = rGroup ? aggregateAbjRecords(rGroup.rows) : null;
            const pAgg = pGroup ? aggregateAbjRecords(pGroup.rows) : null;
            const abjRutin = rAgg && rAgg.housesInspected > 0 ? rAgg.abj : null;
            const abjPe = pAgg && pAgg.housesInspected > 0 ? pAgg.abj : null;
            const delta =
                abjRutin !== null && abjPe !== null
                    ? Number((abjRutin - abjPe).toFixed(2))
                    : null;
            const hasAnomaly =
                abjRutin !== null &&
                abjPe !== null &&
                abjRutin >= 95 &&
                abjPe < 95;
            return {
                kelurahanName:
                    rGroup?.kelurahanName ?? pGroup?.kelurahanName ?? key,
                kecamatan: rGroup?.kecamatan ?? pGroup?.kecamatan ?? '—',
                abjRutin,
                rutinHouses: rAgg?.housesInspected ?? 0,
                rutinSurveys: rGroup?.rows.length ?? 0,
                abjPe,
                peHouses: pAgg?.housesInspected ?? 0,
                peCount: pGroup?.rows.length ?? 0,
                delta,
                hasAnomaly,
            };
        })
        .sort(
            (a, b) =>
                Number(b.hasAnomaly) - Number(a.hasAnomaly) ||
                (a.abjPe ?? 999) - (b.abjPe ?? 999),
        );

    // Non-residential location summary (TTU / PT / TPP)
    const locGroupMap = new Map<
        string,
        {
            kelurahanName: string;
            kecamatan: string;
            category: AbjSurveyCategory;
            locationName: string;
            locationSubtype: string | null;
            rows: typeof activePeriodRows;
        }
    >();
    for (const r of activePeriodRows) {
        if (!isNonResidentialCategory(r.category)) continue;
        const cleanName = (r.locationName ?? '').trim();
        if (!cleanName) continue;
        const key = `${normName(r.kelurahanName)}::${r.category}::${normName(cleanName)}`;
        const cur = locGroupMap.get(key) ?? {
            kelurahanName: r.kelurahanName,
            kecamatan: r.kecamatan,
            category: r.category,
            locationName: cleanName,
            locationSubtype: r.locationSubtype,
            rows: [],
        };
        cur.rows.push(r);
        locGroupMap.set(key, cur);
    }

    const nonResidentialLocations = Array.from(locGroupMap.values())
        .map((g) => {
            const agg = aggregateAbjRecords(g.rows);
            return {
                kelurahanName: g.kelurahanName,
                kecamatan: g.kecamatan,
                category: g.category,
                locationName: g.locationName,
                locationSubtype: g.locationSubtype,
                surveyCount: g.rows.length,
                housesInspected: agg.housesInspected,
                housesPositive: agg.housesPositive,
                abj: agg.abj,
                zone: agg.zone,
            };
        })
        .sort((a, b) => a.abj - b.abj || b.surveyCount - a.surveyCount);

    return {
        periodLabel: period.label,
        periodShortLabel: period.shortLabel,
        summary: {
            abj: overallAgg.housesInspected > 0 ? overallAgg.abj : null,
            hi: overallAgg.housesInspected > 0 ? overallAgg.hi : null,
            ci: overallAgg.housesInspected > 0 ? overallAgg.ci : null,
            bi: overallAgg.housesInspected > 0 ? overallAgg.bi : null,
            zone: overallAgg.zoneOrEmpty,
            meetsTarget: overallAgg.meetsTarget,
            housesInspected: overallAgg.housesInspected,
            housesPositive: overallAgg.housesPositive,
            housesFree: overallAgg.housesFree,
            containersInspected: overallAgg.containersInspected,
            containersPositive: overallAgg.containersPositive,
            totalSurveys: periodRows.length,
            verifiedCount,
            submittedCount,
            draftCount,
            rejectedCount,
            kelurahanReported,
            kelurahanTotal,
            kelurahanMeetingTarget,
            compliancePercent,
        },
        monthlyTrend,
        kelurahanRanking,
        puskesmasCompliance,
        unreportedKelurahan,
        containerAnalysis,
        peComparison,
        nonResidentialLocations,
    };
}

/**
 * Kelurahan polygons joined with weighted ABJ indices and DBD case counts
 * for the SILANTOR ABJ choropleth map.
 */
export async function getAbjMapZones(
    actor: Actor,
    period: ResolvedPeriod,
    filters: Omit<AbjListFilters, 'period' | 'page' | 'perPage'> = {},
): Promise<AbjMapZone[]> {
    await ensureDatabaseSchema();
    if (!canAccessAbjModule(actor.role)) return [];

    const db = getDb();
    const scopedInstId = scopeToInstitution(actor);
    const activeStatuses = activeStatusesForStats(filters.verifiedOnly);

    const surveyConds = buildAbjConditions(actor, {
        ...filters,
        period,
        status: undefined,
        verifiedOnly: false,
    });
    surveyConds.push(inArray(abjSurveys.status, activeStatuses));

    const caseConds: SQL[] = [
        gte(reportsRS.admissionDate, period.start),
        lt(reportsRS.admissionDate, period.end),
        notInArray(reportsRS.status, ['DRAFT', 'ARCHIVED_CROSS_BORDER']),
    ];
    if (scopedInstId) {
        caseConds.push(eq(reportsRS.assignedPuskesmasId, scopedInstId));
    }

    const [allKel, pkmRows, surveyRows, caseRows] = await Promise.all([
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                boundaryGeojson: kelurahan.boundaryGeojson,
            })
            .from(kelurahan)
            .orderBy(asc(kelurahan.kecamatan), asc(kelurahan.name)),
        db
            .select({
                id: institutions.id,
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
        db
            .select({
                kelurahanName: abjSurveys.kelurahanName,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
                status: abjSurveys.status,
            })
            .from(abjSurveys)
            .where(and(...surveyConds)),
        db
            .select({
                kelurahanName: reportsRS.kelurahan,
                n: count(),
            })
            .from(reportsRS)
            .where(and(...caseConds))
            .groupBy(reportsRS.kelurahan),
    ]);

    const kelToPkm = buildPuskesmasKelurahanLookup(pkmRows);

    const surveysByKel = new Map<string, typeof surveyRows>();
    for (const s of surveyRows) {
        const key = normName(s.kelurahanName);
        const list = surveysByKel.get(key) ?? [];
        list.push(s);
        surveysByKel.set(key, list);
    }

    const casesByKel = new Map<string, number>();
    for (const c of caseRows) {
        const key = normName(c.kelurahanName);
        if (key) casesByKel.set(key, (casesByKel.get(key) ?? 0) + Number(c.n));
    }

    let visibleKel = allKel;
    if (scopedInstId) {
        const myPkm = pkmRows.find((p) => p.id === scopedInstId);
        const allowed = new Set(
            (myPkm?.kelurahanList ?? []).map((k) => normName(k)),
        );
        visibleKel = allKel.filter((k) => allowed.has(normName(k.name)));
    } else if (filters.puskesmasId && isValidUuid(filters.puskesmasId)) {
        const targetPkm = pkmRows.find((p) => p.id === filters.puskesmasId);
        const allowed = new Set(
            (targetPkm?.kelurahanList ?? []).map((k) => normName(k)),
        );
        visibleKel = allKel.filter((k) => allowed.has(normName(k.name)));
    }

    if (filters.kecamatan?.trim()) {
        const kec = filters.kecamatan.trim().toLowerCase();
        visibleKel = visibleKel.filter((k) => normName(k.kecamatan) === kec);
    }

    return visibleKel.map((k) => {
        const key = normName(k.name);
        const list = surveysByKel.get(key) ?? [];
        const agg = aggregateAbjRecords(list);
        const verifiedCount = list.filter(
            (x) => x.status === 'VERIFIED',
        ).length;
        const submittedCount = list.filter(
            (x) => x.status === 'SUBMITTED',
        ).length;

        return {
            kelurahanId: k.id,
            kelurahanName: k.name,
            kecamatan: k.kecamatan,
            kota: k.kota,
            puskesmasName: kelToPkm.get(key)?.name ?? null,
            boundaryGeojson: k.boundaryGeojson,
            surveyCount: list.length,
            housesInspected: agg.housesInspected,
            housesPositive: agg.housesPositive,
            housesFree: agg.housesFree,
            containersInspected: agg.containersInspected,
            containersPositive: agg.containersPositive,
            abj: agg.housesInspected > 0 ? agg.abj : null,
            hi: agg.housesInspected > 0 ? agg.hi : null,
            ci: agg.housesInspected > 0 ? agg.ci : null,
            bi: agg.housesInspected > 0 ? agg.bi : null,
            zone: agg.zoneOrEmpty,
            dbdCaseCount: casesByKel.get(key) ?? 0,
            verifiedCount,
            submittedCount,
        };
    });
}

/** Lightweight ABJ summary for the main authenticated Dashboard (`/dasbor`). */
export async function getDashboardAbjSummary(
    actor: Actor,
): Promise<DashboardAbjSummary | null> {
    if (!canAccessAbjModule(actor.role)) return null;

    const today = todayJakartaParts();
    const currentMonth = resolvePeriod({
        type: 'bulanan',
        year: today.year,
        value: today.month,
    });

    try {
        await ensureDatabaseSchema();
        const db = getDb();
        const scopedInstId = scopeToInstitution(actor);

        const conds: SQL[] = [
            gte(abjSurveys.surveyDate, currentMonth.start),
            lt(abjSurveys.surveyDate, currentMonth.end),
            inArray(abjSurveys.status, ['SUBMITTED', 'VERIFIED']),
        ];
        if (scopedInstId) {
            conds.push(eq(abjSurveys.institutionId, scopedInstId));
        }

        const [rows, kelRows, myInstRows] = await Promise.all([
            db
                .select({
                    kelurahanName: abjSurveys.kelurahanName,
                    housesInspected: abjSurveys.housesInspected,
                    housesPositive: abjSurveys.housesPositive,
                    containersInspected: abjSurveys.containersInspected,
                    containersPositive: abjSurveys.containersPositive,
                    status: abjSurveys.status,
                })
                .from(abjSurveys)
                .where(and(...conds)),
            db.select({ name: kelurahan.name }).from(kelurahan),
            scopedInstId
                ? db
                      .select({ kelurahanList: institutions.kelurahanList })
                      .from(institutions)
                      .where(eq(institutions.id, scopedInstId))
                      .limit(1)
                : Promise.resolve([]),
        ]);

        const agg = aggregateAbjRecords(rows);
        const reportedSet = new Set(rows.map((r) => normName(r.kelurahanName)));

        const totalKel = scopedInstId
            ? new Set(
                  (myInstRows[0]?.kelurahanList ?? [])
                      .map((k) => normName(k))
                      .filter(Boolean),
              ).size
            : kelRows.length;

        const pendingVerification = rows.filter(
            (r) => r.status === 'SUBMITTED',
        ).length;

        return {
            periodLabel: currentMonth.shortLabel,
            abjPercent: agg.housesInspected > 0 ? agg.abj : null,
            zone: agg.zoneOrEmpty,
            housesInspected: agg.housesInspected,
            kelurahanReported: reportedSet.size,
            kelurahanTotal: totalKel,
            pendingVerification,
            surveyCount: rows.length,
        };
    } catch (err) {
        console.error(
            JSON.stringify({
                level: 'warn',
                event: 'dashboard_abj_summary_fallback',
                message: err instanceof Error ? err.message : String(err),
            }),
        );
        return {
            periodLabel: currentMonth.shortLabel,
            abjPercent: null,
            zone: 'NO_DATA',
            housesInspected: 0,
            kelurahanReported: 0,
            kelurahanTotal: 0,
            pendingVerification: 0,
            surveyCount: 0,
        };
    }
}

/**
 * Public verified-only ABJ aggregate for Landing Page (`/`).
 * Never exposes officer names, house owners, or non-verified drafts.
 * Degrades gracefully to NO_DATA if the ABJ table is still migrating.
 */
export async function getPublicAbjSummary(): Promise<PublicAbjSummary> {
    const today = todayJakartaParts();
    const currentMonth = resolvePeriod({
        type: 'bulanan',
        year: today.year,
        value: today.month,
    });
    const currentYear = resolvePeriod({
        type: 'tahunan',
        year: today.year,
    });

    try {
        await ensureDatabaseSchema();
        const db = getDb();
        const [monthRows, [kelTotalRow]] = await Promise.all([
            db
                .select({
                    kelurahanName: abjSurveys.kelurahanName,
                    housesInspected: abjSurveys.housesInspected,
                    housesPositive: abjSurveys.housesPositive,
                    containersInspected: abjSurveys.containersInspected,
                    containersPositive: abjSurveys.containersPositive,
                })
                .from(abjSurveys)
                .where(
                    and(
                        eq(abjSurveys.status, 'VERIFIED'),
                        gte(abjSurveys.surveyDate, currentMonth.start),
                        lt(abjSurveys.surveyDate, currentMonth.end),
                    ),
                ),
            db.select({ n: count() }).from(kelurahan),
        ]);

        const kelurahanTotal = Number(kelTotalRow?.n ?? 0);

        if (monthRows.length > 0) {
            const agg = aggregateAbjRecords(monthRows);
            const reported = new Set(
                monthRows.map((r) => normName(r.kelurahanName)),
            );
            return {
                abjPercent: agg.housesInspected > 0 ? agg.abj : null,
                zone: agg.zoneOrEmpty,
                kelurahanReported: reported.size,
                kelurahanTotal,
                housesInspected: agg.housesInspected,
                periodLabel: currentMonth.shortLabel,
            };
        }

        // Fallback to year-to-date verified data if current month has no verified surveys yet
        const yearRows = await db
            .select({
                kelurahanName: abjSurveys.kelurahanName,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
            })
            .from(abjSurveys)
            .where(
                and(
                    eq(abjSurveys.status, 'VERIFIED'),
                    gte(abjSurveys.surveyDate, currentYear.start),
                    lt(abjSurveys.surveyDate, currentYear.end),
                ),
            );

        const agg = aggregateAbjRecords(yearRows);
        const reported = new Set(
            yearRows.map((r) => normName(r.kelurahanName)),
        );

        return {
            abjPercent: agg.housesInspected > 0 ? agg.abj : null,
            zone: agg.zoneOrEmpty,
            kelurahanReported: reported.size,
            kelurahanTotal,
            housesInspected: agg.housesInspected,
            periodLabel:
                yearRows.length > 0
                    ? currentYear.shortLabel
                    : currentMonth.shortLabel,
        };
    } catch (err) {
        console.error(
            JSON.stringify({
                level: 'warn',
                event: 'public_abj_summary_fallback',
                message: err instanceof Error ? err.message : String(err),
            }),
        );
        return {
            abjPercent: null,
            zone: 'NO_DATA',
            kelurahanReported: 0,
            kelurahanTotal: 0,
            housesInspected: 0,
            periodLabel: currentMonth.shortLabel,
        };
    }
}
