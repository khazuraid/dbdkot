/**
 * Pure types and deterministic helpers for `/paghbtb/rekap`.
 * Zero DB imports so both server modules, client UI, and unit tests can share
 * the exact same data contracts.
 */

import type {
    PaghbtbAgentCategory,
    PaghbtbAgentType,
    PaghbtbEnvenomationGrade,
} from './paghbtb-labels';
import type { PaghbtbSpecialReportRow } from './paghbtb-special-report';
import type { PeriodSpec } from './report-period';
import type {
    BreadcrumbItem,
    DrillKey,
    DrillLevel,
    FaskesCategory,
    WilayahScope,
} from './surveillance-types';

export type PaghbtbRekapTab =
    | 'rekap'
    | 'faskes'
    | 'epiweek'
    | 'daily'
    | 'laporan-khusus'
    | 'stratification'
    | 'compliance';

export type PaghbtbGroupBy = 'wilayah' | 'puskesmas' | 'kelurahan';

export type PaghbtbAgeGroupFilter = 'under15' | '15plus';

export type PaghbtbStratificationStatus =
    'SIAGA_PAGHBTB' | 'RAWAN_BERULANG' | 'SPORADIS' | 'BEBAS';

export type PaghbtbMetricsBlock = {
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
    snakeCount: number;
    otherVenomousCount: number;
    plantMushroomCount: number;
    dryBiteCount: number;
    localCount: number;
    systemicCount: number;
    plantPoisonCount: number;
    severeAlertCount: number;
    inpatientCount: number;
    antivenomGivenCount: number;
    totalSabuVials: number;
    adverseReactionCount: number;
    sabuIndicatedCount: number;
    sabuIndicatedGivenCount: number;
    recoveredCount: number;
    underCareCount: number;
    referredOrApsCount: number;
    diedCount: number;
};

export type PaghbtbSurveillanceRow = PaghbtbMetricsBlock & {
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

export type PaghbtbFaskesRow = PaghbtbMetricsBlock & {
    id: string;
    no: number;
    faskesName: string;
    category: FaskesCategory;
    categoryLabel: string;
    sharePct: number;
};

export type PaghbtbFaskesGroupSummary = {
    category: FaskesCategory;
    label: string;
    facilityCount: number;
    totalCases: number;
    severeAlertCount: number;
    antivenomGivenCount: number;
    totalSabuVials: number;
    diedCount: number;
    sharePct: number;
};

export type PaghbtbEpiweekRow = {
    id: string;
    no: number;
    name: string;
    weeks: number[];
    total: number;
};

export type PaghbtbDailyRow = {
    id: string;
    no: number;
    name: string;
    days: number[];
    total: number;
};

export type PaghbtbDailySummaryMatrix = {
    daysInMonth: number;
    weekendDays: number[];
    rows: PaghbtbDailyRow[];
    dayTotals: number[];
    grandTotal: number;
    byCategory: Array<{
        key: PaghbtbAgentCategory;
        label: string;
        days: number[];
        total: number;
    }>;
    byAgentGroup: Array<{
        key: 'ULAR' | 'HEWAN_LAIN' | 'TUMBUHAN_JAMUR';
        label: string;
        days: number[];
        total: number;
    }>;
};

export type PaghbtbStratificationRow = {
    id: string;
    no: number;
    kelurahanName: string;
    kecamatan: string;
    yearCounts: [number, number, number];
    total3Yr: number;
    severeOrDeathCount: number;
    antivenomGivenCount: number;
    status: PaghbtbStratificationStatus;
};

export type PaghbtbStratificationSummary = {
    siagaPaghbtb: number;
    rawanBerulang: number;
    sporadis: number;
    bebas: number;
    totalKelurahan: number;
};

export type PaghbtbComplianceRow = {
    id: string;
    no: number;
    facilityName: string;
    totalCases: number;
    twoPhonesCount: number;
    twoPhonesPct: number | null;
    sabuIndicatedCount: number;
    sabuIndicatedGivenCount: number;
    sabuCompliancePct: number | null;
    outcomeRecordedCount: number;
    outcomeRecordedPct: number | null;
    verifiedOrClosedCount: number;
    verifiedOrClosedPct: number | null;
    complianceScore: number | null;
};

export type PaghbtbSurveillanceFilters = {
    agentCategory?: PaghbtbAgentCategory;
    agentType?: PaghbtbAgentType;
    envenomationGrade?: PaghbtbEnvenomationGrade;
    gender?: 'L' | 'P';
    ageGroup?: PaghbtbAgeGroupFilter;
};

export type PaghbtbSurveillanceRekapResult = {
    periodSpec: PeriodSpec;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    referenceMonth: number;
    referenceYear: number;
    locationName: string;
    level: DrillLevel;
    groupBy: PaghbtbGroupBy;
    scope: WilayahScope;
    filters: PaghbtbSurveillanceFilters;
    breadcrumbs: BreadcrumbItem[];
    rekap: {
        rows: PaghbtbSurveillanceRow[];
        totals: PaghbtbMetricsBlock;
    };
    faskes: {
        groups: {
            rumahSakit: PaghbtbFaskesGroupSummary;
            puskesmas: PaghbtbFaskesGroupSummary;
            lainnya: PaghbtbFaskesGroupSummary;
        };
        rows: PaghbtbFaskesRow[];
        totals: PaghbtbMetricsBlock;
    };
    epiweek: {
        year: number;
        weekCount: number;
        rows: PaghbtbEpiweekRow[];
        totalWeeks: number[];
        grandTotal: number;
    };
    daily: {
        year: number;
        month: number;
        monthLabel: string;
        matrix: PaghbtbDailySummaryMatrix;
    };
    stratification: {
        years: [number, number, number];
        rows: PaghbtbStratificationRow[];
        summary: PaghbtbStratificationSummary;
    };
    compliance: {
        rows: PaghbtbComplianceRow[];
        totals: {
            totalCases: number;
            twoPhonesCount: number;
            sabuIndicatedCount: number;
            sabuIndicatedGivenCount: number;
            outcomeRecordedCount: number;
            verifiedOrClosedCount: number;
            complianceScore: number | null;
        };
    };
    /** Only populated when the page requests `includeSpecial` (Laporan Khusus). */
    laporanKhusus: {
        rows: PaghbtbSpecialReportRow[];
    };
};

export function createEmptyPaghbtbMetrics(): PaghbtbMetricsBlock {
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
        snakeCount: 0,
        otherVenomousCount: 0,
        plantMushroomCount: 0,
        dryBiteCount: 0,
        localCount: 0,
        systemicCount: 0,
        plantPoisonCount: 0,
        severeAlertCount: 0,
        inpatientCount: 0,
        antivenomGivenCount: 0,
        totalSabuVials: 0,
        adverseReactionCount: 0,
        sabuIndicatedCount: 0,
        sabuIndicatedGivenCount: 0,
        recoveredCount: 0,
        underCareCount: 0,
        referredOrApsCount: 0,
        diedCount: 0,
    };
}

/**
 * Classifies 3-year PAGHBTB risk stratification per Kelurahan:
 * - SIAGA_PAGHBTB: >= 1 severe envenomation/poisoning or death in the 3-year window
 * - RAWAN_BERULANG: cases occurred in >= 2 years (or >= 3 total cases)
 * - SPORADIS: cases occurred in 1 year (< 3 total cases)
 * - BEBAS: 0 cases in 3 years
 */
export function classifyPaghbtbStratification(input: {
    yearCounts: [number, number, number];
    severeOrDeathCount: number;
}): PaghbtbStratificationStatus {
    if (input.severeOrDeathCount > 0) {
        return 'SIAGA_PAGHBTB';
    }
    const yearsWithCases = input.yearCounts.filter((c) => c > 0).length;
    const total =
        input.yearCounts[0] + input.yearCounts[1] + input.yearCounts[2];
    if (total === 0) return 'BEBAS';
    if (yearsWithCases >= 2 || total >= 3) return 'RAWAN_BERULANG';
    return 'SPORADIS';
}

/**
 * Computes weighted clinical & reporting compliance rate (0-100%) across 4 Kemenkes pillars:
 * 1. Kelengkapan minimal 2 nomor HP pasien/keluarga
 * 2. Ketepatan pemberian Anti Venom / SABU pada kasus berindikasi (100% jika tidak ada kasus berindikasi)
 * 3. Pencatatan kondisi akhir / outcome pasien selain MASIH_DIRAWAT
 * 4. Tindak lanjut / verifikasi tuntas (FOLLOW_UP_COMPLETED / VERIFIED / CLOSED)
 */
export function computePaghbtbComplianceScore(input: {
    totalCases: number;
    twoPhonesCount: number;
    sabuIndicatedCount: number;
    sabuIndicatedGivenCount: number;
    outcomeRecordedCount: number;
    verifiedOrClosedCount: number;
}): number | null {
    if (input.totalCases <= 0) return null;
    const total = input.totalCases;
    const phoneRatio = Math.min(input.twoPhonesCount, total) / total;
    const sabuRatio =
        input.sabuIndicatedCount > 0
            ? Math.min(
                  input.sabuIndicatedGivenCount,
                  input.sabuIndicatedCount,
              ) / input.sabuIndicatedCount
            : 1;
    const outcomeRatio = Math.min(input.outcomeRecordedCount, total) / total;
    const verifiedRatio = Math.min(input.verifiedOrClosedCount, total) / total;

    const score =
        ((phoneRatio + sabuRatio + outcomeRatio + verifiedRatio) / 4) * 100;
    return Math.round(score * 10) / 10;
}

export const PAGHBTB_STRATIFICATION_LABEL: Record<
    PaghbtbStratificationStatus,
    string
> = {
    SIAGA_PAGHBTB: 'Siaga Envenomasi Berat / Fatal',
    RAWAN_BERULANG: 'Rawan Berulang',
    SPORADIS: 'Sporadis',
    BEBAS: 'Bebas Kasus',
};
