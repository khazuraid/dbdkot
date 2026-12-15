/**
 * Pure types and deterministic helpers for `/ghpr/rekap`.
 * Zero DB imports so both server modules, client UI, and unit tests can share
 * the exact same data contracts.
 */

import type { PeriodSpec } from './report-period';
import type {
    BreadcrumbItem,
    DrillKey,
    DrillLevel,
    FaskesCategory,
    WilayahScope,
} from './surveillance-types';
import type { GhprAnimalType, GhprExposureCategory } from './ghpr-labels';

export type GhprRekapTab =
    | 'rekap'
    | 'faskes'
    | 'epiweek'
    | 'daily'
    | 'stratification'
    | 'compliance';

export type GhprGroupBy = 'wilayah' | 'puskesmas' | 'kelurahan';

export type GhprAgeGroupFilter = 'under15' | '15plus';

export type GhprStratificationStatus =
    | 'SIAGA_RABIES'
    | 'RAWAN_BERULANG'
    | 'SPORADIS'
    | 'BEBAS';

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
    dogCount: number;
    catCount: number;
    monkeyCount: number;
    otherAnimalCount: number;
    kat1Count: number;
    kat2Count: number;
    kat3Count: number;
    woundWashedCount: number;
    woundWashedLe12hCount: number;
    varH0Count: number;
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
        dogCount: 0,
        catCount: 0,
        monkeyCount: 0,
        otherAnimalCount: 0,
        kat1Count: 0,
        kat2Count: 0,
        kat3Count: 0,
        woundWashedCount: 0,
        woundWashedLe12hCount: 0,
        varH0Count: 0,
        varCompletedCount: 0,
        varStoppedHealthyCount: 0,
        sarCount: 0,
        obsHealthy14dCount: 0,
        specimenTestedCount: 0,
        specimenPositiveCount: 0,
        lyssaOrDiedCount: 0,
    };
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
    const total = input.yearCounts[0] + input.yearCounts[1] + input.yearCounts[2];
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
