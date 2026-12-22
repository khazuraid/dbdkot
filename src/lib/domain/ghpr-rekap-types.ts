/**
 * Pure types and deterministic helpers for `/ghpr/rekap`.
 * Zero DB imports so both server modules, client UI, and unit tests can share
 * the exact same data contracts.
 */

import type { GhprAnimalType, GhprExposureCategory } from './ghpr-labels';
import type { PeriodSpec } from './report-period';
import type {
    BreadcrumbItem,
    DrillKey,
    DrillLevel,
    FaskesCategory,
    WilayahScope,
} from './surveillance-types';

export type GhprRekapTab =
    'rekap' | 'faskes' | 'epiweek' | 'daily' | 'stratification' | 'compliance';

export type GhprGroupBy = 'wilayah' | 'puskesmas' | 'kelurahan';

export type GhprAgeGroupFilter = 'under15' | '15plus';

export type GhprStratificationStatus =
    'SIAGA_RABIES' | 'RAWAN_BERULANG' | 'SPORADIS' | 'BEBAS';

export type GhprOfficialAgeCounts = {
    u5: number;
    a5_9: number;
    a10_14: number;
    a15_19: number;
    a20_45: number;
    a46_64: number;
    over64: number;
};

export type GhprOfficialAgeBucket = keyof GhprOfficialAgeCounts;

export function createEmptyGhprOfficialAgeCounts(): GhprOfficialAgeCounts {
    return {
        u5: 0,
        a5_9: 0,
        a10_14: 0,
        a15_19: 0,
        a20_45: 0,
        a46_64: 0,
        over64: 0,
    };
}

export function classifyGhprOfficialAgeBucket(
    age: number,
): GhprOfficialAgeBucket {
    if (age < 5) return 'u5';
    if (age <= 9) return 'a5_9';
    if (age <= 14) return 'a10_14';
    if (age <= 19) return 'a15_19';
    if (age <= 45) return 'a20_45';
    if (age <= 64) return 'a46_64';
    return 'over64';
}

export function extractGhprOfficialMetricsCells(m: GhprMetricsBlock): number[] {
    return [
        m.maleAge.u5,
        m.maleAge.a5_9,
        m.maleAge.a10_14,
        m.maleAge.a15_19,
        m.maleAge.a20_45,
        m.maleAge.a46_64,
        m.maleAge.over64,
        m.femaleAge.u5,
        m.femaleAge.a5_9,
        m.femaleAge.a10_14,
        m.femaleAge.a15_19,
        m.femaleAge.a20_45,
        m.femaleAge.a46_64,
        m.femaleAge.over64,
        m.totalCases,
        m.kat1Count,
        m.kat2Count,
        m.kat3HighRiskCount,
        m.kat3NonHighRiskCount,
        m.woundWashedLe12hCount,
        m.woundWashedGt12hCount,
        m.var1Dose1Count,
        m.var1Dose2Count,
        m.var2Count,
        m.var3Count,
        m.sarCount,
        m.lyssaOrDiedCount,
        m.dogCount,
        m.catCount,
        m.monkeyCount,
        m.otherAnimalCount,
        m.specimenTestedCount,
        m.specimenPositiveCount,
    ];
}

export type GhprOfficialTableId = 'tabel1' | 'tabel2' | 'tabel3';

export type GhprMetricsBlock = {
    totalCases: number;
    maleCount: number;
    femaleCount: number;
    under15Count: number;
    age15PlusCount: number;
    ageUnder1: number;
    age1_4: number;
    age5_14: number;
    age15_44: number;
    ageOver44: number;
    maleAge: GhprOfficialAgeCounts;
    femaleAge: GhprOfficialAgeCounts;
    dogCount: number;
    catCount: number;
    monkeyCount: number;
    otherAnimalCount: number;
    kat1Count: number;
    kat2Count: number;
    kat3Count: number;
    kat3HighRiskCount: number;
    kat3NonHighRiskCount: number;
    woundWashedCount: number;
    woundWashedLe12hCount: number;
    woundWashedGt12hCount: number;
    varH0Count: number;
    var1Dose1Count: number;
    var1Dose2Count: number;
    var2Count: number;
    var3Count: number;
    varCompletedCount: number;
    varStoppedHealthyCount: number;
    sarCount: number;
    obsHealthy14dCount: number;
    specimenTestedCount: number;
    specimenPositiveCount: number;
    lyssaOrDiedCount: number;
};

export type GhprSurveillanceRow = GhprMetricsBlock & {
    id: string;
    no: number;
    name: string;
    dateIso?: string;
    kecamatan?: string;
    kelurahan?: string;
    kelurahanId?: string;
    rw?: string;
    rt?: string;
    isOutsideWilayah?: boolean;
    originRegion?: string;
    drillKey?: DrillKey;
};

export type GhprFaskesRow = GhprMetricsBlock & {
    id: string;
    no: number;
    faskesName: string;
    category: FaskesCategory;
    categoryLabel: string;
    sharePct: number;
};

export type GhprFaskesGroupSummary = {
    category: FaskesCategory;
    label: string;
    facilityCount: number;
    totalCases: number;
    kat3Count: number;
    varH0Count: number;
    sarCount: number;
    lyssaOrDiedCount: number;
    sharePct: number;
};

export type GhprEpiweekRow = {
    id: string;
    no: number;
    name: string;
    weeks: number[];
    total: number;
};

export type GhprDailyRow = {
    id: string;
    no: number;
    name: string;
    days: number[];
    total: number;
};

export type GhprDailySummaryMatrix = {
    daysInMonth: number;
    weekendDays: number[];
    rows: GhprDailyRow[];
    dayTotals: number[];
    grandTotal: number;
    byCategory: Array<{
        key: GhprExposureCategory;
        label: string;
        days: number[];
        total: number;
    }>;
    byAnimal: Array<{
        key: 'ANJING' | 'KUCING' | 'MONYET' | 'LAINNYA';
        label: string;
        days: number[];
        total: number;
    }>;
};

export type GhprStratificationRow = {
    id: string;
    no: number;
    kelurahanName: string;
    kecamatan: string;
    yearCounts: [number, number, number];
    total3Yr: number;
    kat3Count: number;
    lyssaOrPositiveCount: number;
    status: GhprStratificationStatus;
};

export type GhprStratificationSummary = {
    siagaRabies: number;
    rawanBerulang: number;
    sporadis: number;
    bebas: number;
    totalKelurahan: number;
};

export type GhprComplianceRow = {
    id: string;
    no: number;
    facilityName: string;
    totalCases: number;
    washLe12hCount: number;
    washLe12hPct: number | null;
    varH0Count: number;
    varH0Pct: number | null;
    varDoneCount: number;
    varDonePct: number | null;
    obs14dDoneCount: number;
    obs14dDonePct: number | null;
    complianceScore: number | null;
};

export type GhprSurveillanceFilters = {
    exposureCategory?: GhprExposureCategory;
    animalType?: GhprAnimalType;
    gender?: 'L' | 'P';
    ageGroup?: GhprAgeGroupFilter;
};

export type GhprOfficialTableData = {
    id: GhprOfficialTableId;
    title: string;
    shortTitle: string;
    description: string;
    column2Header: string;
    rows: GhprSurveillanceRow[];
    totals: GhprMetricsBlock;
    inRegionTotals: GhprMetricsBlock;
    outsideRegionTotals: GhprMetricsBlock;
};

export type GhprSurveillanceRekapResult = {
    periodSpec: PeriodSpec;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    referenceMonth: number;
    referenceYear: number;
    locationName: string;
    level: DrillLevel;
    groupBy: GhprGroupBy;
    scope: WilayahScope;
    filters: GhprSurveillanceFilters;
    breadcrumbs: BreadcrumbItem[];
    rekap: {
        rows: GhprSurveillanceRow[];
        totals: GhprMetricsBlock;
        tables: Record<GhprOfficialTableId, GhprOfficialTableData>;
    };
    faskes: {
        groups: {
            rumahSakit: GhprFaskesGroupSummary;
            puskesmas: GhprFaskesGroupSummary;
            lainnya: GhprFaskesGroupSummary;
        };
        rows: GhprFaskesRow[];
        totals: GhprMetricsBlock;
    };
    epiweek: {
        year: number;
        weekCount: number;
        rows: GhprEpiweekRow[];
        totalWeeks: number[];
        grandTotal: number;
    };
    daily: {
        year: number;
        month: number;
        monthLabel: string;
        matrix: GhprDailySummaryMatrix;
    };
    stratification: {
        years: [number, number, number];
        rows: GhprStratificationRow[];
        summary: GhprStratificationSummary;
    };
    compliance: {
        rows: GhprComplianceRow[];
        totals: {
            totalCases: number;
            washLe12hCount: number;
            varH0Count: number;
            varDoneCount: number;
            obs14dDoneCount: number;
            complianceScore: number | null;
        };
    };
};

export function createEmptyGhprMetrics(): GhprMetricsBlock {
    return {
        totalCases: 0,
        maleCount: 0,
        femaleCount: 0,
        under15Count: 0,
        age15PlusCount: 0,
        ageUnder1: 0,
        age1_4: 0,
        age5_14: 0,
        age15_44: 0,
        ageOver44: 0,
        maleAge: createEmptyGhprOfficialAgeCounts(),
        femaleAge: createEmptyGhprOfficialAgeCounts(),
        dogCount: 0,
        catCount: 0,
        monkeyCount: 0,
        otherAnimalCount: 0,
        kat1Count: 0,
        kat2Count: 0,
        kat3Count: 0,
        kat3HighRiskCount: 0,
        kat3NonHighRiskCount: 0,
        woundWashedCount: 0,
        woundWashedLe12hCount: 0,
        woundWashedGt12hCount: 0,
        varH0Count: 0,
        var1Dose1Count: 0,
        var1Dose2Count: 0,
        var2Count: 0,
        var3Count: 0,
        varCompletedCount: 0,
        varStoppedHealthyCount: 0,
        sarCount: 0,
        obsHealthy14dCount: 0,
        specimenTestedCount: 0,
        specimenPositiveCount: 0,
        lyssaOrDiedCount: 0,
    };
}

export function sumGhprMetricsBlocks(
    blocks: readonly GhprMetricsBlock[],
): GhprMetricsBlock {
    const acc = createEmptyGhprMetrics();
    for (const m of blocks) {
        acc.totalCases += m.totalCases;
        acc.maleCount += m.maleCount;
        acc.femaleCount += m.femaleCount;
        acc.under15Count += m.under15Count;
        acc.age15PlusCount += m.age15PlusCount;
        acc.ageUnder1 += m.ageUnder1;
        acc.age1_4 += m.age1_4;
        acc.age5_14 += m.age5_14;
        acc.age15_44 += m.age15_44;
        acc.ageOver44 += m.ageOver44;
        acc.maleAge.u5 += m.maleAge.u5;
        acc.maleAge.a5_9 += m.maleAge.a5_9;
        acc.maleAge.a10_14 += m.maleAge.a10_14;
        acc.maleAge.a15_19 += m.maleAge.a15_19;
        acc.maleAge.a20_45 += m.maleAge.a20_45;
        acc.maleAge.a46_64 += m.maleAge.a46_64;
        acc.maleAge.over64 += m.maleAge.over64;
        acc.femaleAge.u5 += m.femaleAge.u5;
        acc.femaleAge.a5_9 += m.femaleAge.a5_9;
        acc.femaleAge.a10_14 += m.femaleAge.a10_14;
        acc.femaleAge.a15_19 += m.femaleAge.a15_19;
        acc.femaleAge.a20_45 += m.femaleAge.a20_45;
        acc.femaleAge.a46_64 += m.femaleAge.a46_64;
        acc.femaleAge.over64 += m.femaleAge.over64;
        acc.dogCount += m.dogCount;
        acc.catCount += m.catCount;
        acc.monkeyCount += m.monkeyCount;
        acc.otherAnimalCount += m.otherAnimalCount;
        acc.kat1Count += m.kat1Count;
        acc.kat2Count += m.kat2Count;
        acc.kat3Count += m.kat3Count;
        acc.kat3HighRiskCount += m.kat3HighRiskCount;
        acc.kat3NonHighRiskCount += m.kat3NonHighRiskCount;
        acc.woundWashedCount += m.woundWashedCount;
        acc.woundWashedLe12hCount += m.woundWashedLe12hCount;
        acc.woundWashedGt12hCount += m.woundWashedGt12hCount;
        acc.varH0Count += m.varH0Count;
        acc.var1Dose1Count += m.var1Dose1Count;
        acc.var1Dose2Count += m.var1Dose2Count;
        acc.var2Count += m.var2Count;
        acc.var3Count += m.var3Count;
        acc.varCompletedCount += m.varCompletedCount;
        acc.varStoppedHealthyCount += m.varStoppedHealthyCount;
        acc.sarCount += m.sarCount;
        acc.obsHealthy14dCount += m.obsHealthy14dCount;
        acc.specimenTestedCount += m.specimenTestedCount;
        acc.specimenPositiveCount += m.specimenPositiveCount;
        acc.lyssaOrDiedCount += m.lyssaOrDiedCount;
    }
    return acc;
}

export type GhprVarDoseSummary = {
    h0Done: boolean;
    allDone: boolean;
    stoppedHealthy: boolean;
    var1Dose1: boolean;
    var1Dose2: boolean;
    var2: boolean;
    var3: boolean;
    hasFollowUpCompleted: boolean;
    followUpInstitutionIds: string[];
};

export function summarizeGhprVarDoses(
    doses: Array<{
        dayLabel: string;
        dayNumber: number;
        doseCount: number;
        status: string;
        administeredInstitutionId: string | null;
    }>,
    fallback: { varGiven: boolean; varRegimen: string },
): GhprVarDoseSummary {
    const active = doses.filter((d) => d.status !== 'NOT_REQUIRED');
    const h0Dose = doses.find((d) => d.dayLabel === 'H0');
    const h0Completed = h0Dose?.status === 'COMPLETED';
    const stoppedHealthy = doses.some(
        (d) => d.status === 'STOPPED_HEALTHY_HPR',
    );
    const allDone =
        active.length > 0 && active.every((d) => d.status === 'COMPLETED');

    const isTwoDoseDay0Regimen =
        fallback.varRegimen === 'ZAGREB_211' ||
        fallback.varRegimen === 'INTRADERMAL_222';
    const var1Dose1 =
        h0Completed && (h0Dose?.doseCount ?? 1) >= 1
            ? true
            : doses.length === 0 && fallback.varGiven;
    const var1Dose2 =
        h0Completed && (h0Dose?.doseCount ?? 1) >= 2
            ? true
            : doses.length === 0 && fallback.varGiven && isTwoDoseDay0Regimen;

    const completedLabels = new Set(
        doses.filter((d) => d.status === 'COMPLETED').map((d) => d.dayLabel),
    );
    const var2 =
        fallback.varRegimen === 'ZAGREB_211'
            ? completedLabels.has('H7')
            : fallback.varRegimen === 'INTRADERMAL_222'
              ? completedLabels.has('H3')
              : completedLabels.has('H3') || completedLabels.has('H7');
    const var3 =
        fallback.varRegimen === 'ZAGREB_211'
            ? completedLabels.has('H21_28')
            : fallback.varRegimen === 'INTRADERMAL_222'
              ? completedLabels.has('H7')
              : completedLabels.has('H14') || completedLabels.has('H21_28');

    const followUpDoses = doses.filter(
        (d) => d.dayNumber > 0 && d.status === 'COMPLETED',
    );
    const hasFollowUpCompleted = followUpDoses.length > 0;
    const followUpInstitutionIds = Array.from(
        new Set(
            followUpDoses
                .map((d) => d.administeredInstitutionId)
                .filter((id): id is string => Boolean(id)),
        ),
    );

    return {
        h0Done: h0Completed,
        allDone,
        stoppedHealthy,
        var1Dose1,
        var1Dose2,
        var2,
        var3,
        hasFollowUpCompleted,
        followUpInstitutionIds,
    };
}

export function classifyGhprOfficialTableMembership(params: {
    actorRole: string;
    actorInstitutionId: string | null;
    scopePuskesmasId?: string;
    sourceInstitutionId: string | null;
    institutionId: string;
    assignedPuskesmasId: string | null;
    rabiesCenterInstitutionId: string | null;
    hasFollowUpCompleted: boolean;
    stoppedHealthy: boolean;
    followUpInstitutionIds: string[];
}): { tabel1: boolean; tabel2: boolean; tabel3: boolean } {
    const firstCareId = params.sourceInstitutionId ?? params.institutionId;
    // Tabel 2 is "Tatalaksana Lanjutan", so a case belongs there only once
    // follow-up care actually happened: a dose beyond day 0 was administered, or
    // observation was stopped because the animal stayed healthy.
    //
    // `rabiesCenterInstitutionId` alone must NOT qualify a case — it records
    // where a referral points and is filled as soon as a facility is chosen, so
    // counting it swept cases that had only received dose 1 at the finding
    // facility into the follow-up table. A second dose on day 0 (Zagreb 2-1-1)
    // does not count either: it is still the same first-care visit. The field
    // remains in `matchesFollowUpInst` to decide *which* facility owns the row.
    const hasFollowUpCare =
        params.hasFollowUpCompleted || params.stoppedHealthy;
    const matchesFollowUpInst = (instId: string) =>
        params.followUpInstitutionIds.includes(instId) ||
        params.rabiesCenterInstitutionId === instId ||
        (params.followUpInstitutionIds.length === 0 &&
            (params.hasFollowUpCompleted || params.stoppedHealthy) &&
            (params.assignedPuskesmasId === instId || firstCareId === instId));

    if (params.actorRole === 'DINKES' || params.actorRole === 'ADMIN') {
        const tabel1 = params.scopePuskesmasId
            ? firstCareId === params.scopePuskesmasId
            : true;
        const tabel2 =
            hasFollowUpCare &&
            (params.scopePuskesmasId
                ? matchesFollowUpInst(params.scopePuskesmasId)
                : true);
        const tabel3 =
            params.assignedPuskesmasId !== null &&
            (params.scopePuskesmasId
                ? params.assignedPuskesmasId === params.scopePuskesmasId
                : true);
        return { tabel1, tabel2, tabel3 };
    }

    if (params.actorRole === 'PUSKESMAS') {
        if (!params.actorInstitutionId) {
            return { tabel1: false, tabel2: false, tabel3: false };
        }
        return {
            tabel1: firstCareId === params.actorInstitutionId,
            tabel2:
                hasFollowUpCare &&
                matchesFollowUpInst(params.actorInstitutionId),
            tabel3: params.assignedPuskesmasId === params.actorInstitutionId,
        };
    }

    if (params.actorRole === 'RUMAH_SAKIT') {
        if (!params.actorInstitutionId) {
            return { tabel1: false, tabel2: false, tabel3: false };
        }
        return {
            tabel1: firstCareId === params.actorInstitutionId,
            tabel2:
                hasFollowUpCare &&
                matchesFollowUpInst(params.actorInstitutionId),
            tabel3: params.assignedPuskesmasId !== null,
        };
    }

    return { tabel1: false, tabel2: false, tabel3: false };
}

/**
 * Classifies 3-year GHPR risk stratification per Kelurahan:
 * - SIAGA_RABIES: >= 1 Lyssa/positive rabies case or specimen in the 3-year window
 * - RAWAN_BERULANG: cases occurred in >= 2 years of the 3-year window (or >= 3 total cases)
 * - SPORADIS: cases occurred in 1 year (< 3 total cases)
 * - BEBAS: 0 cases in 3 years
 */
export function classifyGhprStratification(input: {
    yearCounts: [number, number, number];
    lyssaOrPositiveCount: number;
}): GhprStratificationStatus {
    if (input.lyssaOrPositiveCount > 0) {
        return 'SIAGA_RABIES';
    }
    const yearsWithCases = input.yearCounts.filter((c) => c > 0).length;
    const total =
        input.yearCounts[0] + input.yearCounts[1] + input.yearCounts[2];
    if (total === 0) return 'BEBAS';
    if (yearsWithCases >= 2 || total >= 3) return 'RAWAN_BERULANG';
    return 'SPORADIS';
}

/**
 * Computes weighted clinical compliance rate (0-100%) across 4 Kemenkes pillars:
 * 1. Cuci luka <= 12 jam (25%)
 * 2. Pemberian VAR H-0 (25%)
 * 3. VAR lengkap / dihentikan krn HPR sehat 14 hari (25%)
 * 4. Observasi HPR 14 hari tuntas (sehat / gejala / mati / spesimen) (25%)
 */
export function computeGhprComplianceScore(input: {
    totalCases: number;
    washLe12h: number;
    varH0: number;
    varCompleteOrStopped: number;
    obsHealthyOrDone14d: number;
}): number | null {
    if (input.totalCases <= 0) return null;
    const total = input.totalCases;
    const score =
        ((Math.min(input.washLe12h, total) +
            Math.min(input.varH0, total) +
            Math.min(input.varCompleteOrStopped, total) +
            Math.min(input.obsHealthyOrDone14d, total)) /
            (4 * total)) *
        100;
    return Math.round(score * 10) / 10;
}

export const GHPR_STRATIFICATION_LABEL: Record<
    GhprStratificationStatus,
    string
> = {
    SIAGA_RABIES: 'Siaga Rabies / Lyssa',
    RAWAN_BERULANG: 'Rawan Berulang',
    SPORADIS: 'Sporadis',
    BEBAS: 'Bebas Kasus',
};
