/**
 * Pure types and deterministic aggregation helpers for `/laporan/rekap`.
 * Zero DB imports so both server domain modules, client UI components, and
 * unit tests can import from here without pulling Postgres into the browser.
 */

import {
    daysInMonth,
    isWeekendWib,
    MONTH_NAMES_ID,
    MONTH_NAMES_UPPER,
    toWibParts,
    wibMidnight,
    type PeriodSpec,
} from './report-period';
import type { ReportStatus } from './report-labels';

export type AgeGroupCounts = {
    l_p: number; // Laki-laki Penderita
    l_m: number; // Laki-laki Meninggal
    p_p: number; // Perempuan Penderita
    p_m: number; // Perempuan Meninggal
};

export const DIAGNOSIS_KEYS = [
    'SUSPECTED_DENGUE',
    'DENGUE',
    'DSS',
] as const;

export type DiagnosisKey = (typeof DIAGNOSIS_KEYS)[number];

export type DiagnosisCounts = {
    dd: number;
    dbd: number;
    dss: number;
    total: number;
};

export const DIAGNOSIS_FILTER_OPTIONS: ReadonlyArray<{
    key: DiagnosisKey;
    shortLabel: string;
    label: string;
}> = [
    { key: 'SUSPECTED_DENGUE', shortLabel: 'DD', label: 'DD' },
    { key: 'DENGUE', shortLabel: 'DBD', label: 'DBD (DHF)' },
    { key: 'DSS', shortLabel: 'DSS', label: 'DSS' },
];

export function normalizeCaseTypeToDiagnosisKey(
    caseType?: string | null,
): DiagnosisKey | null {
    const norm = (caseType ?? '').trim().toUpperCase();
    if (norm === 'SUSPECTED_DENGUE' || norm === 'DD') return 'SUSPECTED_DENGUE';
    if (norm === 'DENGUE' || norm === 'DBD' || norm === 'DHF') return 'DENGUE';
    if (norm === 'DSS') return 'DSS';
    return null;
}

export function parseDiagnosisFilter(
    raw?: string | null,
): DiagnosisKey | undefined {
    const clean = (raw ?? '').trim().toUpperCase();
    if (!clean || clean === 'ALL' || clean === 'TOTAL') return undefined;
    if (
        clean === 'SUSPECTED_DENGUE' ||
        clean === 'DD' ||
        clean === 'SUSPEK' ||
        clean === 'SUSPEK_DBD'
    ) {
        return 'SUSPECTED_DENGUE';
    }
    if (clean === 'DENGUE' || clean === 'DBD' || clean === 'DHF') {
        return 'DENGUE';
    }
    if (clean === 'DSS') return 'DSS';
    return undefined;
}

export function diagnosisLabel(key?: DiagnosisKey | null): string {
    if (!key) return 'Semua Diagnosa (TOTAL)';
    return (
        DIAGNOSIS_FILTER_OPTIONS.find((o) => o.key === key)?.label ?? key
    );
}

export function createEmptyDiagnosisCounts(): DiagnosisCounts {
    return { dd: 0, dbd: 0, dss: 0, total: 0 };
}

export function addDiagnosisCounts(
    target: DiagnosisCounts,
    source: DiagnosisCounts,
): void {
    target.dd += source.dd;
    target.dbd += source.dbd;
    target.dss += source.dss;
    target.total += source.total;
}

export function incrementDiagnosisCounts(
    target: DiagnosisCounts,
    caseType: string,
): void {
    const key = normalizeCaseTypeToDiagnosisKey(caseType);
    if (key === 'SUSPECTED_DENGUE') target.dd += 1;
    else if (key === 'DENGUE') target.dbd += 1;
    else if (key === 'DSS') target.dss += 1;
    target.total += 1;
}

export type AgeBracketKey = 'under1' | 'age1_4' | 'age5_14' | 'age15_44' | 'over44';

export const AGE_BRACKET_LABELS: Record<AgeBracketKey, string> = {
    under1: '< 1 th',
    age1_4: '1–4 th',
    age5_14: '5–14 th',
    age15_44: '15–44 th',
    over44: '> 44 th',
};

export type DrillLevel =
    | 'puskesmas'
    | 'kecamatan'
    | 'kelurahan'
    | 'rw'
    | 'rt'
    | 'rt_cases'
    | 'rs_daily';

export type AgeGroupBy = 'wilayah' | 'kelurahan' | 'puskesmas';

export type WilayahScope = {
    kecamatan?: string;
    kelurahanId?: string;
    rw?: string;
    rt?: string;
    puskesmasId?: string;
};

export type WilayahKelurahanOption = {
    id: string;
    name: string;
    kecamatan: string;
    rtCountsByRw: number[] | null;
    /** Observed positive RT numbers grouped by canonical positive RW key (from submitted reports & PE). */
    observedRtByRw?: Record<string, number[]>;
};

export type DrillKey = {
    pk?: string;
    kec?: string;
    kel?: string;
    rw?: string;
    rt?: string;
};

export type SurveillanceRow = {
    id: string;
    no: number;
    name: string;
    /** Present on `rs_daily` rows (`YYYY-MM-DD`). */
    dateIso?: string;
    kecamatan?: string;
    kelurahan?: string;
    kelurahanId?: string;
    rw?: string;
    rt?: string;
    rsPenemu?: string;
    /** Target scope when clicking this row to drill down. */
    drillKey?: DrillKey;
    /** True if this kelurahan has no `rtCountsByRw` configured yet. */
    rtRwUnconfigured?: boolean;
    /** Status follow-up breakdown used on `rs_daily` view. */
    followUpSummary?: {
        belumPe: number;
        dalamPe: number;
        fogging: number;
        selesai: number;
    };
    under1: AgeGroupCounts;
    age1_4: AgeGroupCounts;
    age5_14: AgeGroupCounts;
    age15_44: AgeGroupCounts;
    over44: AgeGroupCounts;
    totalGender: AgeGroupCounts;
    totalCases: {
        p: number;
        m: number;
        all: number;
    };
    diagnosisCounts: DiagnosisCounts;
    diPe: number;
    larvasidasi: number;
    difogging: number;
    abj: number | null;
    abjSamples: number;
};

export type RtCaseItem = {
    id: string;
    reportNumber: string;
    admissionDateIso: string;
    age: number;
    gender: 'L' | 'P';
    caseType: string;
    status: ReportStatus;
    dischargeStatus: string | null;
    faskesPenemu: string;
};

export type FaskesPenemuItem = {
    name: string;
    category: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA';
    count: number;
};

export type FaskesDiscoveryRow = {
    id: string;
    no: number;
    faskesName: string;
    category: FaskesCategory;
    categoryLabel: string;
    totalCases: number;
    aliveCount: number;
    deceasedCount: number;
    maleCount: number;
    femaleCount: number;
    diagnosisCounts: DiagnosisCounts;
    diPe: number;
    belumPe: number;
    difogging: number;
    sharePct: number;
};

export type FaskesDiscoveryGroupSummary = {
    category: FaskesCategory;
    label: string;
    facilityCount: number;
    activeFacilityCount: number;
    totalCases: number;
    aliveCount: number;
    deceasedCount: number;
    maleCount: number;
    femaleCount: number;
    diagnosisCounts: DiagnosisCounts;
    diPe: number;
    belumPe: number;
    difogging: number;
    sharePct: number;
};

export type FaskesDiscoveryResult = {
    title: string;
    subtitle: string;
    locationName: string;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    diagnosisFilter?: DiagnosisKey;
    rows: FaskesDiscoveryRow[];
    groups: {
        rumahSakit: FaskesDiscoveryGroupSummary;
        puskesmas: FaskesDiscoveryGroupSummary;
        lainnya: FaskesDiscoveryGroupSummary;
    };
    totals: {
        totalCases: number;
        aliveCount: number;
        deceasedCount: number;
        maleCount: number;
        femaleCount: number;
        diagnosisCounts: DiagnosisCounts;
        diPe: number;
        belumPe: number;
        difogging: number;
    };
};

export type BreadcrumbItem = {
    label: string;
    scope: DrillKey;
};

export type SurveillanceReportResult = {
    title: string;
    subtitle: string;
    locationName: string;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    periodSpec: PeriodSpec;
    month: number;
    year: number;
    level: DrillLevel;
    groupBy?: AgeGroupBy;
    scope: WilayahScope;
    diagnosisFilter?: DiagnosisKey;
    breadcrumbs: BreadcrumbItem[];
    puskesmasName?: string;
    rtRwUnconfigured?: boolean;
    faskesPenemu: FaskesPenemuItem[];
    rows: SurveillanceRow[];
    /** Populated when `level === 'rt_cases'` for case-level validation (non-PII). */
    rtCases: RtCaseItem[];
    totals: {
        under1: AgeGroupCounts;
        age1_4: AgeGroupCounts;
        age5_14: AgeGroupCounts;
        age15_44: AgeGroupCounts;
        over44: AgeGroupCounts;
        totalGender: AgeGroupCounts;
        totalCases: {
            p: number;
            m: number;
            all: number;
        };
        diagnosisCounts: DiagnosisCounts;
        diPe: number;
        larvasidasi: number;
        difogging: number;
        avgAbj: number | null;
    };
};

export type EpiWeekRow = {
    id: string;
    no: number;
    name: string;
    kecamatan?: string;
    kelurahan?: string;
    rw?: string;
    rt?: string;
    drillKey?: DrillKey;
    rtRwUnconfigured?: boolean;
    rsPenemu?: string;
    weeks: number[]; // 52 or 53 columns
    total: number;
};

export type EpiWeekReportResult = {
    title: string;
    subtitle: string;
    year: number;
    weekCount: 52 | 53;
    level: DrillLevel;
    diagnosisFilter?: DiagnosisKey;
    puskesmasName?: string;
    faskesPenemu: FaskesPenemuItem[];
    rows: EpiWeekRow[];
    totalWeeks: number[];
    grandTotal: number;
};

export type DailyTableId =
    | 'sovsdg'
    | 'pevsso'
    | 'tindaklanjut'
    | 'kepulangan'
    | 'diagnosa'
    | 'faskes';

export type DailyTableRow = {
    key: string;
    label: string;
    /** Row styling role for grouped tables like Faskes Penemu. */
    kind: 'data' | 'group_subtotal' | 'child';
    /** Length = daysInMonth (28..31), index 0 = day 1. */
    days: number[];
    total: number;
};

export type DailyReportTable = {
    id: DailyTableId;
    shortTitle: string;
    title: string;
    dateBasisNote: string;
    rows: DailyTableRow[];
    dailyTotals: number[];
    grandTotal: number;
};

export type DailyCaseReportsResult = {
    year: number;
    month: number;
    monthLabel: string;
    mmYyLabel: string;
    daysInMonth: number;
    weekendDays: number[]; // 1-based day numbers that are Sat/Sun
    locationName: string;
    signatureDateLabel: string;
    diagnosisFilter?: DiagnosisKey;
    genderFilter?: 'L' | 'P';
    ageBracketFilter?: AgeBracketKey;
    tables: DailyReportTable[];
};

export type EndemicityStatus = 'ENDEMIS' | 'SPORADIS' | 'POTENSIAL' | 'BEBAS';

export type EndemicityRow = {
    no: number;
    kelurahanId?: string;
    kelurahan: string;
    kecamatan: string;
    casesN2: number;
    casesN1: number;
    casesN0: number;
    total3Years: number;
    avgAbj: number | null;
    status: EndemicityStatus;
    statusLabel: string;
};

export type EndemicityResult = {
    title: string;
    subtitle: string;
    currentYear: number;
    years: [number, number, number];
    diagnosisFilter?: DiagnosisKey;
    rows: EndemicityRow[];
    summary: {
        endemis: number;
        sporadis: number;
        potensial: number;
        bebas: number;
        totalKelurahan: number;
    };
};

export type PeComplianceRow = {
    no: number;
    puskesmasId: string;
    puskesmasName: string;
    totalCases: number;
    investigatedCount: number;
    under24h: number;
    hours24to72: number;
    over72h: number;
    notInvestigated: number;
    /** `null` when `totalCases === 0` so UI renders neutral `—` instead of 100%. */
    complianceRate: number | null;
};

export type PeComplianceResult = {
    title: string;
    subtitle: string;
    periodLabel: string;
    periodFileSlug: string;
    year: number;
    month?: number;
    diagnosisFilter?: DiagnosisKey;
    rows: PeComplianceRow[];
    totals: {
        totalCases: number;
        investigatedCount: number;
        under24h: number;
        hours24to72: number;
        over72h: number;
        notInvestigated: number;
        avgComplianceRate: number | null;
    };
};

/* ── Pure helpers (shared & unit-tested) ────────────────────────────────── */

export function createEmptyAgeCounts(): AgeGroupCounts {
    return { l_p: 0, l_m: 0, p_p: 0, p_m: 0 };
}

export function addAgeCounts(target: AgeGroupCounts, source: AgeGroupCounts) {
    target.l_p += source.l_p;
    target.l_m += source.l_m;
    target.p_p += source.p_p;
    target.p_m += source.p_m;
}

export function ageToBracket(age: number): AgeBracketKey {
    if (age < 1) return 'under1';
    if (age <= 4) return 'age1_4';
    if (age <= 14) return 'age5_14';
    if (age <= 44) return 'age15_44';
    return 'over44';
}

/** Parses numeric RT/RW values ("3", "03", "003", "RW 03", "1250") into canonical positive integer with no upper limit. */
export function parseRtRwNumber(raw?: string | null): number | null {
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (!digits) return null;
    const n = parseInt(digits, 10);
    if (!Number.isSafeInteger(n) || n < 1) return null;
    return n;
}

export function formatRtRwLabel(prefix: 'RT' | 'RW', num: number | null): string {
    if (!num) return `${prefix} -`;
    return `${prefix} ${String(num).padStart(2, '0')}`;
}

export function extractRtRw(address: string): { rt: string; rw: string } {
    let rt = '-';
    let rw = '-';
    if (!address) return { rt, rw };

    const rtMatch = address.match(/\bRT[\s.:]*(\d+)\b/i);
    const rwMatch = address.match(/\bRW[\s.:]*(\d+)\b/i);

    if (rtMatch) rt = String(parseInt(rtMatch[1], 10)).padStart(2, '0');
    if (rwMatch) rw = String(parseInt(rwMatch[1], 10)).padStart(2, '0');

    if (rt === '-' && rw === '-') {
        const slashMatch = address.match(
            /\b(?:RT\s*[/]?\s*RW|RT\/RW)\s*[:.]?\s*(\d+)\s*[/]\s*(\d+)\b/i,
        );
        if (slashMatch) {
            rt = String(parseInt(slashMatch[1], 10)).padStart(2, '0');
            rw = String(parseInt(slashMatch[2], 10)).padStart(2, '0');
        }
    }

    return { rt, rw };
}

export type DischargeBucketKey =
    | 'PULANG_SEMBUH'
    | 'MENINGGAL'
    | 'DIRUJUK'
    | 'PULANG_PAKSA'
    | 'MASIH_DIRAWAT'
    | 'TIDAK_DIKETAHUI';

export const DISCHARGE_BUCKET_ROWS: Array<{
    key: DischargeBucketKey;
    label: string;
}> = [
    { key: 'PULANG_SEMBUH', label: 'Pulang / Sembuh' },
    { key: 'MENINGGAL', label: 'Meninggal' },
    { key: 'DIRUJUK', label: 'Dirujuk' },
    { key: 'PULANG_PAKSA', label: 'Pulang Paksa' },
    { key: 'MASIH_DIRAWAT', label: 'Masih Dirawat' },
    { key: 'TIDAK_DIKETAHUI', label: 'Tidak Diketahui' },
];

export function classifyDischargeStatus(
    raw?: string | null,
): DischargeBucketKey {
    if (!raw || !raw.trim()) return 'TIDAK_DIKETAHUI';
    const upper = raw.trim().toUpperCase();
    if (upper === 'PULANG_SEMBUH') return 'PULANG_SEMBUH';
    if (upper === 'MENINGGAL') return 'MENINGGAL';
    if (upper === 'DIRUJUK') return 'DIRUJUK';
    if (upper === 'PULANG_PAKSA') return 'PULANG_PAKSA';
    if (upper === 'MASIH_DIRAWAT') return 'MASIH_DIRAWAT';

    const lower = raw.trim().toLowerCase();
    if (
        lower.includes('meninggal') ||
        lower.includes('dead') ||
        lower.includes('wafat')
    ) {
        return 'MENINGGAL';
    }
    if (lower.includes('rujuk')) return 'DIRUJUK';
    if (lower.includes('paksa') || lower.includes('aps')) return 'PULANG_PAKSA';
    if (lower.includes('dirawat') || lower.includes('rawat')) {
        return 'MASIH_DIRAWAT';
    }
    if (lower.includes('sembuh') || lower.includes('pulang')) {
        return 'PULANG_SEMBUH';
    }
    return 'TIDAK_DIKETAHUI';
}

export function isDeceasedStatus(raw?: string | null): boolean {
    return classifyDischargeStatus(raw) === 'MENINGGAL';
}

export type IntervalBucketKey =
    | 'LT_1W'
    | 'W1_2'
    | 'W2_4'
    | 'GT_4W'
    | 'UNKNOWN';

export const INTERVAL_BUCKET_ROWS: Array<{
    key: IntervalBucketKey;
    label: string;
}> = [
    { key: 'LT_1W', label: 'Kurang dari 1 Minggu' },
    { key: 'W1_2', label: '1 sd 2 Minggu' },
    { key: 'W2_4', label: '2 sd 4 Minggu' },
    { key: 'GT_4W', label: '> 4 Minggu' },
    { key: 'UNKNOWN', label: 'Tidak diketahui' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function wibDayIndex(d: Date): number {
    return Math.floor((d.getTime() + WIB_OFFSET_MS) / DAY_MS);
}

/** Classifies calendar-day interval `(endDate - startDate)` in WIB. Negative or missing -> `UNKNOWN`. */
export function classifyDayInterval(
    startDate: Date | null | undefined,
    endDate: Date | null | undefined,
): IntervalBucketKey {
    if (!startDate || !endDate) return 'UNKNOWN';
    const diffDays = wibDayIndex(endDate) - wibDayIndex(startDate);
    if (diffDays < 0) return 'UNKNOWN';
    if (diffDays < 7) return 'LT_1W';
    if (diffDays <= 14) return 'W1_2';
    if (diffDays <= 28) return 'W2_4';
    return 'GT_4W';
}

export type PeComplianceBucket = 'under24h' | 'hours24to72' | 'over72h';

/**
 * Computes elapsed PE response hours starting from Puskesmas confirmation / assignment
 * (`acceptedAt ?? puskesmasReviewedAt ?? assignedAt ?? reportCreatedAt`), falling back
 * to `admissionDate` only for legacy rows without assignment timestamps.
 */
export function computePeResponseHours(params: {
    acceptedAt?: Date | null;
    puskesmasReviewedAt?: Date | null;
    assignedAt?: Date | null;
    reportCreatedAt?: Date | null;
    admissionDate?: Date | null;
    peDate: Date;
    peCreatedAt?: Date | null;
}): number {
    const startRef =
        params.acceptedAt ??
        params.puskesmasReviewedAt ??
        params.assignedAt ??
        params.reportCreatedAt ??
        params.admissionDate;
    if (!startRef) return 0;

    const sameWibDayAsCreated =
        params.peCreatedAt != null &&
        wibDayIndex(params.peDate) === wibDayIndex(params.peCreatedAt);

    if (sameWibDayAsCreated && params.peCreatedAt) {
        const hours =
            (params.peCreatedAt.getTime() - startRef.getTime()) /
            (1000 * 60 * 60);
        return Math.max(0, hours);
    }

    const diffDays = wibDayIndex(params.peDate) - wibDayIndex(startRef);
    return Math.max(0, diffDays * 24);
}

export function classifyPeComplianceBucket(
    diffHours: number,
): PeComplianceBucket {
    if (diffHours <= 24) return 'under24h';
    if (diffHours <= 72) return 'hours24to72';
    return 'over72h';
}

export type FollowUpBucketKey =
    | 'BELUM_PE'
    | 'PE_BERJALAN'
    | 'PE_SELESAI'
    | 'FOGGING_DIPERLUKAN'
    | 'SIKLUS_1_SELESAI'
    | 'SIKLUS_2_TERJADWAL'
    | 'SIKLUS_2_SELESAI'
    | 'DITUTUP'
    | 'DITOLAK';

export const FOLLOW_UP_BUCKET_ROWS: Array<{
    key: FollowUpBucketKey;
    label: string;
}> = [
    { key: 'BELUM_PE', label: 'Belum PE' },
    { key: 'PE_BERJALAN', label: 'PE Berjalan' },
    { key: 'PE_SELESAI', label: 'PE Selesai / Diverifikasi' },
    { key: 'FOGGING_DIPERLUKAN', label: 'Fogging Diperlukan' },
    { key: 'SIKLUS_1_SELESAI', label: 'Siklus 1 Selesai' },
    { key: 'SIKLUS_2_TERJADWAL', label: 'Siklus 2 Terjadwal' },
    { key: 'SIKLUS_2_SELESAI', label: 'Siklus 2 Selesai' },
    { key: 'DITUTUP', label: 'Ditutup' },
    { key: 'DITOLAK', label: 'Ditolak' },
];

export function classifyFollowUpStatus(status: ReportStatus): FollowUpBucketKey {
    switch (status) {
        case 'PE_IN_PROGRESS':
            return 'PE_BERJALAN';
        case 'PE_COMPLETED':
        case 'VERIFIED':
            return 'PE_SELESAI';
        case 'FOGGING_REQUIRED':
            return 'FOGGING_DIPERLUKAN';
        case 'SIKLUS_1_DONE':
            return 'SIKLUS_1_SELESAI';
        case 'SIKLUS_2_SCHEDULED':
            return 'SIKLUS_2_TERJADWAL';
        case 'SIKLUS_2_DONE':
            return 'SIKLUS_2_SELESAI';
        case 'CLOSED':
            return 'DITUTUP';
        case 'REJECTED':
            return 'DITOLAK';
        default:
            return 'BELUM_PE';
    }
}

export type FaskesCategory = 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA';

/**
 * Resolves canonical Faskes Penemu with strict priority:
 * `sourceInstitution` -> `sourceFacilityName` (matched to known institution if possible)
 * -> `reporterInstitution` -> `'Faskes Luar / Mandiri'`.
 */
export function resolveFaskesPenemu(params: {
    sourceType?: string | null;
    sourceInstName?: string | null;
    sourceInstType?: string | null;
    sourceFacilityName?: string | null;
    reporterInstName?: string | null;
    reporterInstType?: string | null;
    institutionLookupByLowerName?: Map<
        string,
        { name: string; type: string }
    >;
}): { name: string; category: FaskesCategory } {
    const mapType = (t?: string | null): FaskesCategory => {
        if (t === 'RUMAH_SAKIT') return 'RUMAH_SAKIT';
        if (t === 'PUSKESMAS') return 'PUSKESMAS';
        return 'LAINNYA';
    };

    const isPuskesmasSource =
        params.sourceType === 'PUSKESMAS_POLI' ||
        params.sourceType === 'PUSKESMAS';

    if (isPuskesmasSource) {
        if (params.sourceInstName?.trim()) {
            return {
                name: params.sourceInstName.trim(),
                category: 'PUSKESMAS',
            };
        }

        const freeText = params.sourceFacilityName?.trim();
        if (freeText) {
            const matched = params.institutionLookupByLowerName?.get(
                freeText.toLowerCase(),
            );
            if (matched) {
                const cat = mapType(matched.type);
                return {
                    name: matched.name,
                    category: cat === 'LAINNYA' ? 'PUSKESMAS' : cat,
                };
            }
            if (
                params.reporterInstType === 'PUSKESMAS' &&
                params.reporterInstName?.trim()
            ) {
                return {
                    name: params.reporterInstName.trim(),
                    category: 'PUSKESMAS',
                };
            }
            return { name: freeText, category: 'PUSKESMAS' };
        }

        if (params.reporterInstName?.trim()) {
            return {
                name: params.reporterInstName.trim(),
                category: 'PUSKESMAS',
            };
        }

        return { name: 'Puskesmas', category: 'PUSKESMAS' };
    }

    if (params.sourceInstName?.trim()) {
        return {
            name: params.sourceInstName.trim(),
            category: mapType(params.sourceInstType),
        };
    }

    const inferFreeTextCategory = (text: string): FaskesCategory => {
        if (
            params.sourceType === 'RS' ||
            params.sourceType === 'RUMAH_SAKIT' ||
            /^(rs|rsu|rsud|rsia|rsd|rumah\s+sakit)\b/i.test(text)
        ) {
            return 'RUMAH_SAKIT';
        }
        if (/^(uptd\s+)?(puskesmas|pkm)\b/i.test(text)) {
            return 'PUSKESMAS';
        }
        return 'LAINNYA';
    };

    const freeText = params.sourceFacilityName?.trim();
    if (freeText) {
        const matched = params.institutionLookupByLowerName?.get(
            freeText.toLowerCase(),
        );
        if (matched) {
            return {
                name: matched.name,
                category: mapType(matched.type),
            };
        }
        return { name: freeText, category: inferFreeTextCategory(freeText) };
    }

    if (params.reporterInstName?.trim()) {
        return {
            name: params.reporterInstName.trim(),
            category: mapType(params.reporterInstType),
        };
    }

    return { name: 'Faskes Luar / Mandiri', category: 'LAINNYA' };
}

/** Recomputes `totals` for a filtered list of `SurveillanceRow` items. */
export function computeSurveillanceTotals(rows: SurveillanceRow[]) {
    const under1 = createEmptyAgeCounts();
    const age1_4 = createEmptyAgeCounts();
    const age5_14 = createEmptyAgeCounts();
    const age15_44 = createEmptyAgeCounts();
    const over44 = createEmptyAgeCounts();
    const totalGender = createEmptyAgeCounts();
    const diagnosisCounts = createEmptyDiagnosisCounts();
    let p = 0;
    let m = 0;
    let all = 0;
    let diPe = 0;
    let larvasidasi = 0;
    let difogging = 0;
    let weightedAbjSum = 0;
    let abjSamples = 0;

    for (const r of rows) {
        addAgeCounts(under1, r.under1);
        addAgeCounts(age1_4, r.age1_4);
        addAgeCounts(age5_14, r.age5_14);
        addAgeCounts(age15_44, r.age15_44);
        addAgeCounts(over44, r.over44);
        addAgeCounts(totalGender, r.totalGender);
        addDiagnosisCounts(diagnosisCounts, r.diagnosisCounts);
        p += r.totalCases.p;
        m += r.totalCases.m;
        all += r.totalCases.all;
        diPe += r.diPe;
        larvasidasi += r.larvasidasi;
        difogging += r.difogging;
        if (r.abj !== null && r.abjSamples > 0) {
            weightedAbjSum += r.abj * r.abjSamples;
            abjSamples += r.abjSamples;
        }
    }

    return {
        under1,
        age1_4,
        age5_14,
        age15_44,
        over44,
        totalGender,
        totalCases: { p, m, all },
        diagnosisCounts,
        diPe,
        larvasidasi,
        difogging,
        avgAbj:
            abjSamples > 0
                ? Number((weightedAbjSum / abjSamples).toFixed(1))
                : null,
    };
}

export type NormalizedSurveillanceRecord = {
    id: string;
    reportNumber: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    caseType: string;
    status: ReportStatus;
    dischargeStatus: string | null;
    admissionDate: Date;
    symptomOnsetDate: Date | null;
    diagnosisDate: Date | null;
    dischargeDate: Date | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rwNum: number | null;
    rtNum: number | null;
    assignedPuskesmasId: string | null;
    assignedAt?: Date | null;
    acceptedAt?: Date | null;
    puskesmasReviewedAt?: Date | null;
    reportCreatedAt?: Date | null;
    faskesName: string;
    faskesCategory: FaskesCategory;
    peDate: Date | null;
    peCreatedAt?: Date | null;
    peValid: boolean;
    abj: number | null;
    hasLarvasidasi: boolean;
    hasDoneFogging: boolean;
};

export type SkeletonEntry = {
    id: string;
    name: string;
    dateIso?: string;
    kecamatan?: string;
    kelurahan?: string;
    kelurahanId?: string;
    rw?: string;
    rt?: string;
    drillKey?: DrillKey;
    rtRwUnconfigured?: boolean;
};

export function buildSkeletonEntries(params: {
    level: DrillLevel;
    allowedKelurahan: WilayahKelurahanOption[];
    puskesmasOptions?: Array<{ id: string; name: string }>;
    selectedKecamatan?: string;
    selectedKelurahan: WilayahKelurahanOption | null;
    selectedRwNum: number | null;
    selectedRtNum: number | null;
}): SkeletonEntry[] {
    const {
        level,
        allowedKelurahan,
        puskesmasOptions,
        selectedKecamatan,
        selectedKelurahan,
        selectedRwNum,
        selectedRtNum,
    } = params;

    if (level === 'rs_daily') {
        return [];
    }

    if (level === 'puskesmas') {
        return (puskesmasOptions ?? []).map((p) => ({
            id: `pkm:${p.id}`,
            name: p.name,
            drillKey: { pk: p.id },
        }));
    }

    if (level === 'kecamatan') {
        const kecNames = Array.from(
            new Set(allowedKelurahan.map((k) => k.kecamatan)),
        ).sort((a, b) => a.localeCompare(b, 'id'));
        return kecNames.map((kec) => ({
            id: `kec:${kec.toLowerCase()}`,
            name: `Kec. ${kec}`,
            kecamatan: kec,
            drillKey: { kec },
        }));
    }

    if (level === 'kelurahan') {
        const filtered = selectedKecamatan
            ? allowedKelurahan.filter(
                  (k) =>
                      k.kecamatan.toLowerCase() ===
                      selectedKecamatan.toLowerCase(),
              )
            : allowedKelurahan;
        return filtered.map((k) => ({
            id: `kel:${k.id}`,
            name: k.name,
            kecamatan: k.kecamatan,
            kelurahan: k.name,
            kelurahanId: k.id,
            drillKey: { kec: k.kecamatan, kel: k.id },
            rtRwUnconfigured: !k.rtCountsByRw,
        }));
    }

    if (level === 'rw' && selectedKelurahan) {
        const counts = selectedKelurahan.rtCountsByRw ?? [];
        const rwSet = new Set<number>();
        for (let i = 1; i <= counts.length; i++) {
            rwSet.add(i);
        }
        for (const key of Object.keys(selectedKelurahan.observedRtByRw ?? {})) {
            const rwNum = parseRtRwNumber(key);
            if (rwNum) rwSet.add(rwNum);
        }
        return Array.from(rwSet)
            .sort((a, b) => a - b)
            .map((rwNum) => ({
                id: `rw:${rwNum}`,
                name: formatRtRwLabel('RW', rwNum),
                kecamatan: selectedKelurahan.kecamatan,
                kelurahan: selectedKelurahan.name,
                kelurahanId: selectedKelurahan.id,
                rw: formatRtRwLabel('RW', rwNum),
                drillKey: {
                    kec: selectedKelurahan.kecamatan,
                    kel: selectedKelurahan.id,
                    rw: String(rwNum),
                },
            }));
    }

    if (level === 'rt' && selectedKelurahan && selectedRwNum) {
        const counts = selectedKelurahan.rtCountsByRw ?? [];
        const rtCount = counts[selectedRwNum - 1] ?? 0;
        const rtSet = new Set<number>();
        for (let i = 1; i <= rtCount; i++) {
            rtSet.add(i);
        }
        for (const rtNum of selectedKelurahan.observedRtByRw?.[
            String(selectedRwNum)
        ] ?? []) {
            if (Number.isSafeInteger(rtNum) && rtNum >= 1) {
                rtSet.add(rtNum);
            }
        }
        return Array.from(rtSet)
            .sort((a, b) => a - b)
            .map((rtNum) => ({
                id: `rt:${rtNum}`,
                name: formatRtRwLabel('RT', rtNum),
                kecamatan: selectedKelurahan.kecamatan,
                kelurahan: selectedKelurahan.name,
                kelurahanId: selectedKelurahan.id,
                rw: formatRtRwLabel('RW', selectedRwNum),
                rt: formatRtRwLabel('RT', rtNum),
                drillKey: {
                    kec: selectedKelurahan.kecamatan,
                    kel: selectedKelurahan.id,
                    rw: String(selectedRwNum),
                    rt: String(rtNum),
                },
            }));
    }

    if (
        level === 'rt_cases' &&
        selectedKelurahan &&
        selectedRwNum &&
        selectedRtNum
    ) {
        return [
            {
                id: `rt:${selectedRtNum}`,
                name: `${selectedKelurahan.name} · ${formatRtRwLabel('RW', selectedRwNum)} / ${formatRtRwLabel('RT', selectedRtNum)}`,
                kecamatan: selectedKelurahan.kecamatan,
                kelurahan: selectedKelurahan.name,
                kelurahanId: selectedKelurahan.id,
                rw: formatRtRwLabel('RW', selectedRwNum),
                rt: formatRtRwLabel('RT', selectedRtNum),
            },
        ];
    }

    return [];
}

export function sortGroupKeysForLevel(
    keys: string[],
    level: DrillLevel,
): string[] {
    if (level !== 'rw' && level !== 'rt') return keys;
    const prefix = level === 'rw' ? 'rw:' : 'rt:';
    return [...keys].sort((a, b) => {
        const aIsNum = a.startsWith(prefix);
        const bIsNum = b.startsWith(prefix);
        if (aIsNum && bIsNum) {
            return Number(a.slice(prefix.length)) - Number(b.slice(prefix.length));
        }
        if (aIsNum) return -1;
        if (bIsNum) return 1;
        return a.localeCompare(b, 'id');
    });
}

export function resolveRecordGroupKey(
    r: NormalizedSurveillanceRecord,
    level: DrillLevel,
    kelIdByLowerName: Map<string, string>,
    context?: {
        selectedKelurahan?: WilayahKelurahanOption | null;
        selectedRwNum?: number | null;
        puskesmasById?: Map<string, string>;
        puskesmasIdByLowerKelName?: Map<string, string>;
        puskesmasIdByLowerName?: Map<string, string>;
    },
): { key: string; fallbackEntry: SkeletonEntry } {
    if (level === 'puskesmas') {
        const pkmId =
            r.assignedPuskesmasId ??
            (r.kelurahan
                ? context?.puskesmasIdByLowerKelName?.get(
                      r.kelurahan.toLowerCase(),
                  )
                : undefined) ??
            (r.faskesCategory === 'PUSKESMAS'
                ? context?.puskesmasIdByLowerName?.get(
                      r.faskesName.toLowerCase(),
                  )
                : undefined);
        if (pkmId) {
            return {
                key: `pkm:${pkmId}`,
                fallbackEntry: {
                    id: `pkm:${pkmId}`,
                    name: context?.puskesmasById?.get(pkmId) ?? 'Puskesmas',
                    drillKey: { pk: pkmId },
                },
            };
        }
        return {
            key: 'other',
            fallbackEntry: {
                id: 'other',
                name: 'Luar Wilayah / Belum Ditugaskan',
            },
        };
    }

    if (level === 'rs_daily') {
        const parts = toWibParts(r.admissionDate);
        return {
            key: `date:${parts.isoDate}`,
            fallbackEntry: {
                id: `date:${parts.isoDate}`,
                name: `${parts.day} ${MONTH_NAMES_ID[parts.month]} ${parts.year}`,
                dateIso: parts.isoDate,
            },
        };
    }

    if (level === 'kecamatan') {
        if (r.kecamatan) {
            return {
                key: `kec:${r.kecamatan.toLowerCase()}`,
                fallbackEntry: {
                    id: `kec:${r.kecamatan.toLowerCase()}`,
                    name: `Kec. ${r.kecamatan}`,
                    kecamatan: r.kecamatan,
                    drillKey: { kec: r.kecamatan },
                },
            };
        }
        return {
            key: 'other',
            fallbackEntry: { id: 'other', name: 'Lainnya / Tanpa Kecamatan' },
        };
    }

    if (level === 'kelurahan') {
        const kelId = r.kelurahan
            ? kelIdByLowerName.get(r.kelurahan.toLowerCase())
            : undefined;
        if (kelId) {
            return {
                key: `kel:${kelId}`,
                fallbackEntry: {
                    id: `kel:${kelId}`,
                    name: r.kelurahan || 'Lainnya',
                    kelurahan: r.kelurahan ?? undefined,
                    kelurahanId: kelId,
                },
            };
        }
        const rawKel = r.kelurahan?.trim();
        if (rawKel) {
            const otherKey = `other:${rawKel.toLowerCase()}`;
            return {
                key: otherKey,
                fallbackEntry: {
                    id: otherKey,
                    name: `${rawKel} (Luar Wilayah)`,
                    kecamatan: r.kecamatan ?? undefined,
                    kelurahan: rawKel,
                },
            };
        }
        return {
            key: 'other',
            fallbackEntry: {
                id: 'other',
                name: 'Lainnya',
            },
        };
    }

    if (level === 'rw') {
        if (r.rwNum) {
            const kel = context?.selectedKelurahan;
            return {
                key: `rw:${r.rwNum}`,
                fallbackEntry: {
                    id: `rw:${r.rwNum}`,
                    name: formatRtRwLabel('RW', r.rwNum),
                    kecamatan: kel?.kecamatan,
                    kelurahan: kel?.name,
                    kelurahanId: kel?.id,
                    rw: formatRtRwLabel('RW', r.rwNum),
                    drillKey: kel
                        ? {
                              kec: kel.kecamatan,
                              kel: kel.id,
                              rw: String(r.rwNum),
                          }
                        : undefined,
                },
            };
        }
        return {
            key: 'other',
            fallbackEntry: { id: 'other', name: 'Lainnya / Tanpa RW' },
        };
    }

    if (level === 'rt' || level === 'rt_cases') {
        if (r.rtNum) {
            const kel = context?.selectedKelurahan;
            const rwNum = context?.selectedRwNum;
            return {
                key: `rt:${r.rtNum}`,
                fallbackEntry: {
                    id: `rt:${r.rtNum}`,
                    name: formatRtRwLabel('RT', r.rtNum),
                    kecamatan: kel?.kecamatan,
                    kelurahan: kel?.name,
                    kelurahanId: kel?.id,
                    rw: rwNum ? formatRtRwLabel('RW', rwNum) : undefined,
                    rt: formatRtRwLabel('RT', r.rtNum),
                    drillKey:
                        kel && rwNum
                            ? {
                                  kec: kel.kecamatan,
                                  kel: kel.id,
                                  rw: String(rwNum),
                                  rt: String(r.rtNum),
                              }
                            : undefined,
                },
            };
        }
        return {
            key: 'other',
            fallbackEntry: { id: 'other', name: 'Lainnya / Tanpa RT' },
        };
    }

    return {
        key: 'other',
        fallbackEntry: { id: 'other', name: 'Lainnya' },
    };
}

export function buildAgeReportFromRecords(params: {
    records: NormalizedSurveillanceRecord[];
    level: DrillLevel;
    skeleton: SkeletonEntry[];
    allowedKelurahan: WilayahKelurahanOption[];
    puskesmasOptions?: Array<{ id: string; name: string }>;
    puskesmasIdByLowerKelName?: Map<string, string>;
    selectedKelurahan?: WilayahKelurahanOption | null;
    selectedRwNum?: number | null;
}): {
    rows: SurveillanceRow[];
    faskesPenemu: FaskesPenemuItem[];
    rtCases: RtCaseItem[];
    totals: ReturnType<typeof computeSurveillanceTotals>;
} {
    type Accumulator = SkeletonEntry & {
        rsPenemuSet: Set<string>;
        under1: AgeGroupCounts;
        age1_4: AgeGroupCounts;
        age5_14: AgeGroupCounts;
        age15_44: AgeGroupCounts;
        over44: AgeGroupCounts;
        diagnosisCounts: DiagnosisCounts;
        diPeCount: number;
        larvasidasiCount: number;
        difoggingCount: number;
        abjSum: number;
        abjCount: number;
        followUp: {
            belumPe: number;
            dalamPe: number;
            fogging: number;
            selesai: number;
        };
    };

    const makeAcc = (entry: SkeletonEntry): Accumulator => ({
        ...entry,
        rsPenemuSet: new Set(),
        under1: createEmptyAgeCounts(),
        age1_4: createEmptyAgeCounts(),
        age5_14: createEmptyAgeCounts(),
        age15_44: createEmptyAgeCounts(),
        over44: createEmptyAgeCounts(),
        diagnosisCounts: createEmptyDiagnosisCounts(),
        diPeCount: 0,
        larvasidasiCount: 0,
        difoggingCount: 0,
        abjSum: 0,
        abjCount: 0,
        followUp: { belumPe: 0, dalamPe: 0, fogging: 0, selesai: 0 },
    });

    const groupMap = new Map<string, Accumulator>();
    const skeletonOrder: string[] = [];
    for (const s of params.skeleton) {
        groupMap.set(s.id, makeAcc(s));
        skeletonOrder.push(s.id);
    }

    const kelIdByLowerName = new Map<string, string>();
    for (const k of params.allowedKelurahan) {
        kelIdByLowerName.set(k.name.toLowerCase(), k.id);
    }

    const puskesmasById = new Map<string, string>();
    const puskesmasIdByLowerName = new Map<string, string>();
    for (const p of params.puskesmasOptions ?? []) {
        puskesmasById.set(p.id, p.name);
        puskesmasIdByLowerName.set(p.name.toLowerCase(), p.id);
    }

    const faskesMap = new Map<
        string,
        { name: string; category: FaskesCategory; count: number }
    >();
    const extraKeys: string[] = [];

    for (const r of params.records) {
        const fKey = `${r.faskesCategory}:${r.faskesName.toLowerCase()}`;
        const fCur = faskesMap.get(fKey) ?? {
            name: r.faskesName,
            category: r.faskesCategory,
            count: 0,
        };
        fCur.count += 1;
        faskesMap.set(fKey, fCur);

        const { key, fallbackEntry } = resolveRecordGroupKey(
            r,
            params.level,
            kelIdByLowerName,
            {
                selectedKelurahan: params.selectedKelurahan,
                selectedRwNum: params.selectedRwNum,
                puskesmasById,
                puskesmasIdByLowerKelName: params.puskesmasIdByLowerKelName,
                puskesmasIdByLowerName,
            },
        );
        let group = groupMap.get(key);
        if (!group) {
            group = makeAcc(fallbackEntry);
            groupMap.set(key, group);
            extraKeys.push(key);
        }

        group.rsPenemuSet.add(r.faskesName);
        incrementDiagnosisCounts(group.diagnosisCounts, r.caseType);
        const bracket = ageToBracket(r.patientAge);
        const deceased = isDeceasedStatus(r.dischargeStatus);
        const target = group[bracket];
        if (r.patientGender === 'L') {
            if (deceased) target.l_m += 1;
            else target.l_p += 1;
        } else {
            if (deceased) target.p_m += 1;
            else target.p_p += 1;
        }

        if (r.peValid) {
            group.diPeCount += 1;
            if (r.abj !== null) {
                group.abjSum += r.abj;
                group.abjCount += 1;
            }
        }
        if (r.hasLarvasidasi) group.larvasidasiCount += 1;
        if (r.hasDoneFogging) group.difoggingCount += 1;

        const fu = classifyFollowUpStatus(r.status);
        if (fu === 'BELUM_PE' || fu === 'DITOLAK') {
            group.followUp.belumPe += 1;
        } else if (fu === 'PE_BERJALAN' || fu === 'PE_SELESAI') {
            group.followUp.dalamPe += 1;
        } else if (
            fu === 'FOGGING_DIPERLUKAN' ||
            fu === 'SIKLUS_1_SELESAI' ||
            fu === 'SIKLUS_2_TERJADWAL'
        ) {
            group.followUp.fogging += 1;
        } else {
            group.followUp.selesai += 1;
        }
    }

    if (params.level === 'rs_daily') {
        extraKeys.sort((a, b) => b.localeCompare(a));
    }

    const orderedKeys = sortGroupKeysForLevel(
        [...skeletonOrder, ...extraKeys],
        params.level,
    );
    const rows: SurveillanceRow[] = orderedKeys.map((k, idx) => {
        const g = groupMap.get(k)!;
        const totalGender = createEmptyAgeCounts();
        addAgeCounts(totalGender, g.under1);
        addAgeCounts(totalGender, g.age1_4);
        addAgeCounts(totalGender, g.age5_14);
        addAgeCounts(totalGender, g.age15_44);
        addAgeCounts(totalGender, g.over44);

        const totalP = totalGender.l_p + totalGender.p_p;
        const totalM = totalGender.l_m + totalGender.p_m;
        const totalAll = totalP + totalM;

        return {
            id: g.id,
            no: idx + 1,
            name: g.name,
            dateIso: g.dateIso,
            kecamatan: g.kecamatan,
            kelurahan: g.kelurahan,
            kelurahanId: g.kelurahanId,
            rw: g.rw,
            rt: g.rt,
            drillKey: g.drillKey,
            rtRwUnconfigured: g.rtRwUnconfigured,
            followUpSummary:
                params.level === 'rs_daily' ? g.followUp : undefined,
            rsPenemu: Array.from(g.rsPenemuSet).join(', ') || '-',
            under1: g.under1,
            age1_4: g.age1_4,
            age5_14: g.age5_14,
            age15_44: g.age15_44,
            over44: g.over44,
            totalGender,
            totalCases: { p: totalP, m: totalM, all: totalAll },
            diagnosisCounts: g.diagnosisCounts,
            diPe: g.diPeCount,
            larvasidasi: g.larvasidasiCount,
            difogging: g.difoggingCount,
            abj:
                g.abjCount > 0
                    ? Number((g.abjSum / g.abjCount).toFixed(1))
                    : null,
            abjSamples: g.abjCount,
        };
    });

    const faskesPenemu: FaskesPenemuItem[] = Array.from(faskesMap.values()).sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'),
    );

    const rtCases: RtCaseItem[] =
        params.level === 'rt_cases'
            ? params.records.map((r) => ({
                  id: r.id,
                  reportNumber: r.reportNumber,
                  admissionDateIso: toWibParts(r.admissionDate).isoDate,
                  age: r.patientAge,
                  gender: r.patientGender,
                  caseType: r.caseType,
                  status: r.status,
                  dischargeStatus: r.dischargeStatus,
                  faskesPenemu: r.faskesName,
              }))
            : [];

    const totals = computeSurveillanceTotals(rows);

    return { rows, faskesPenemu, rtCases, totals };
}

function finalizeSimpleDailyTable(params: {
    id: DailyReportTable['id'];
    shortTitle: string;
    title: string;
    dateBasisNote: string;
    daysCount: number;
    orderedCategories: ReadonlyArray<{ key: string; label: string }>;
    countsByKey: Map<string, number[]>;
}): DailyReportTable {
    const dailyTotals = new Array<number>(params.daysCount).fill(0);
    let grandTotal = 0;

    const rows: DailyTableRow[] = params.orderedCategories.map((cat) => {
        const days =
            params.countsByKey.get(cat.key) ??
            new Array<number>(params.daysCount).fill(0);
        let total = 0;
        for (let i = 0; i < params.daysCount; i++) {
            const v = days[i] ?? 0;
            total += v;
            dailyTotals[i] += v;
        }
        grandTotal += total;
        return {
            key: cat.key,
            label: cat.label,
            kind: 'data',
            days,
            total,
        };
    });

    return {
        id: params.id,
        shortTitle: params.shortTitle,
        title: params.title,
        dateBasisNote: params.dateBasisNote,
        rows,
        dailyTotals,
        grandTotal,
    };
}

export function buildDailyCaseReportsFromRecords(params: {
    records: NormalizedSurveillanceRecord[];
    year: number;
    month: number;
    locationName: string;
    titlePrefix: string;
    isRs: boolean;
    rsName?: string;
    seedHospitals: string[];
    seedPuskesmas: string[];
    diagnosisFilter?: DiagnosisKey;
    genderFilter?: 'L' | 'P';
    ageBracketFilter?: AgeBracketKey;
}): DailyCaseReportsResult {
    const { year, month } = params;
    const daysCount = daysInMonth(year, month);
    const monthStart = wibMidnight(year, month, 1);
    const monthEnd =
        month === 12
            ? wibMidnight(year + 1, 1, 1)
            : wibMidnight(year, month + 1, 1);

    const inMonthDayIndex = (d: Date | null | undefined): number | null => {
        if (!d) return null;
        if (d < monthStart || d >= monthEnd) return null;
        const day = toWibParts(d).day;
        return day >= 1 && day <= daysCount ? day - 1 : null;
    };

    const filtered = params.records.filter((r) => {
        if (
            params.diagnosisFilter &&
            normalizeCaseTypeToDiagnosisKey(r.caseType) !==
                params.diagnosisFilter
        ) {
            return false;
        }
        if (params.genderFilter && r.patientGender !== params.genderFilter) {
            return false;
        }
        if (
            params.ageBracketFilter &&
            ageToBracket(r.patientAge) !== params.ageBracketFilter
        ) {
            return false;
        }
        return true;
    });

    const initBuckets = (keys: readonly string[]) => {
        const m = new Map<string, number[]>();
        for (const k of keys) m.set(k, new Array<number>(daysCount).fill(0));
        return m;
    };

    const soDgMap = initBuckets(INTERVAL_BUCKET_ROWS.map((b) => b.key));
    const peSoMap = initBuckets(INTERVAL_BUCKET_ROWS.map((b) => b.key));
    const tlMap = initBuckets(FOLLOW_UP_BUCKET_ROWS.map((b) => b.key));
    const kepMap = initBuckets(DISCHARGE_BUCKET_ROWS.map((b) => b.key));
    const dxMap = initBuckets(DIAGNOSIS_KEYS);

    const rsMap = new Map<string, number[]>();
    const pkmMap = new Map<string, number[]>();
    const extMap = new Map<string, number[]>();

    for (const h of params.seedHospitals) {
        rsMap.set(h, new Array<number>(daysCount).fill(0));
    }
    if (!params.isRs) {
        for (const p of params.seedPuskesmas) {
            pkmMap.set(p, new Array<number>(daysCount).fill(0));
        }
    }

    const addDay = (
        map: Map<string, number[]>,
        key: string,
        dayIdx: number,
    ) => {
        let arr = map.get(key);
        if (!arr) {
            arr = new Array<number>(daysCount).fill(0);
            map.set(key, arr);
        }
        arr[dayIdx] += 1;
    };

    for (const r of filtered) {
        const dgDate = r.diagnosisDate ?? r.admissionDate;
        const dgIdx = inMonthDayIndex(dgDate);
        if (dgIdx !== null) {
            const bucket = classifyDayInterval(r.symptomOnsetDate, dgDate);
            addDay(soDgMap, bucket, dgIdx);
        }

        if (r.peValid && r.peDate) {
            const peIdx = inMonthDayIndex(r.peDate);
            if (peIdx !== null) {
                const bucket = classifyDayInterval(
                    r.symptomOnsetDate,
                    r.peDate,
                );
                addDay(peSoMap, bucket, peIdx);
            }
        }

        const admIdx = inMonthDayIndex(r.admissionDate);
        if (admIdx !== null) {
            const tlBucket = classifyFollowUpStatus(r.status);
            addDay(tlMap, tlBucket, admIdx);

            const normCase = normalizeCaseTypeToDiagnosisKey(r.caseType);
            if (normCase && dxMap.has(normCase)) {
                addDay(dxMap, normCase, admIdx);
            }

            if (r.faskesCategory === 'RUMAH_SAKIT') {
                addDay(rsMap, r.faskesName, admIdx);
            } else if (r.faskesCategory === 'PUSKESMAS' && !params.isRs) {
                addDay(pkmMap, r.faskesName, admIdx);
            } else if (params.isRs) {
                addDay(rsMap, params.rsName || r.faskesName, admIdx);
            } else {
                addDay(extMap, r.faskesName, admIdx);
            }
        }

        const disBucket = classifyDischargeStatus(r.dischargeStatus);
        const disDate =
            disBucket === 'MASIH_DIRAWAT'
                ? r.admissionDate
                : (r.dischargeDate ?? r.admissionDate);
        const disIdx = inMonthDayIndex(disDate);
        if (disIdx !== null) {
            addDay(kepMap, disBucket, disIdx);
        }
    }

    const monthUpper = MONTH_NAMES_UPPER[month] || `BULAN ${month}`;
    const monthTitle = MONTH_NAMES_ID[month] || `Bulan ${month}`;
    const mmYyLabel = `${String(month).padStart(2, '0')}/${String(year).slice(-2)}`;

    const faskesRows: DailyTableRow[] = [];
    const faskesDailyTotals = new Array<number>(daysCount).fill(0);
    let faskesGrandTotal = 0;

    const appendGroup = (
        groupKey: string,
        groupLabel: string,
        entriesMap: Map<string, number[]>,
    ) => {
        const items = Array.from(entriesMap.entries())
            .map(([name, days]) => ({
                name,
                days,
                total: days.reduce((a, b) => a + b, 0),
            }))
            .sort(
                (a, b) =>
                    b.total - a.total || a.name.localeCompare(b.name, 'id'),
            );

        const subDays = new Array<number>(daysCount).fill(0);
        let subTotal = 0;
        for (const item of items) {
            for (let i = 0; i < daysCount; i++) {
                subDays[i] += item.days[i] ?? 0;
                faskesDailyTotals[i] += item.days[i] ?? 0;
            }
            subTotal += item.total;
            faskesGrandTotal += item.total;
        }

        faskesRows.push({
            key: `group:${groupKey}`,
            label: groupLabel,
            kind: 'group_subtotal',
            days: subDays,
            total: subTotal,
        });
        for (const item of items) {
            faskesRows.push({
                key: `${groupKey}:${item.name}`,
                label: item.name,
                kind: 'child',
                days: item.days,
                total: item.total,
            });
        }
    };

    appendGroup('rs', 'Rumah Sakit', rsMap);
    if (!params.isRs && pkmMap.size > 0) {
        appendGroup('pkm', 'Puskesmas', pkmMap);
    }
    if (!params.isRs && extMap.size > 0) {
        appendGroup('ext', 'Faskes Luar / Mandiri', extMap);
    }

    const tables: DailyReportTable[] = [
        finalizeSimpleDailyTable({
            id: 'sovsdg',
            shortTitle: 'SO vs DG',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN SO VS DG ${monthUpper} ${year}`,
            dateBasisNote:
                'Tanggal kolom: Tanggal Tegak Diagnosa (fallback Tanggal Masuk RS)',
            daysCount,
            orderedCategories: INTERVAL_BUCKET_ROWS,
            countsByKey: soDgMap,
        }),
        finalizeSimpleDailyTable({
            id: 'pevsso',
            shortTitle: 'PE vs SO',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN PE VS SO ${monthUpper} ${year}`,
            dateBasisNote:
                'Tanggal kolom: Tanggal PE (hanya PE berstatus Terkirim / Terverifikasi)',
            daysCount,
            orderedCategories: INTERVAL_BUCKET_ROWS,
            countsByKey: peSoMap,
        }),
        finalizeSimpleDailyTable({
            id: 'tindaklanjut',
            shortTitle: 'Tindak Lanjut',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN TINDAK LANJUT ${monthUpper} ${year}`,
            dateBasisNote: 'Tanggal kolom: Tanggal Masuk RS',
            daysCount,
            orderedCategories: FOLLOW_UP_BUCKET_ROWS,
            countsByKey: tlMap,
        }),
        finalizeSimpleDailyTable({
            id: 'kepulangan',
            shortTitle: 'Kepulangan',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN KEPULANGAN ${monthUpper} ${year}`,
            dateBasisNote:
                'Tanggal kolom: Tanggal Keluar RS (Masih Dirawat memakai Tanggal Masuk RS)',
            daysCount,
            orderedCategories: DISCHARGE_BUCKET_ROWS,
            countsByKey: kepMap,
        }),
        finalizeSimpleDailyTable({
            id: 'diagnosa',
            shortTitle: 'Diagnosa',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN DIAGNOSA (DD/DBD/DSS) ${monthUpper} ${year}`,
            dateBasisNote:
                'Tanggal kolom: Tanggal Masuk RS (DD, DBD/DHF, DSS)',
            daysCount,
            orderedCategories: DIAGNOSIS_FILTER_OPTIONS.map((o) => ({
                key: o.key,
                label: o.label,
            })),
            countsByKey: dxMap,
        }),
        {
            id: 'faskes',
            shortTitle: 'Faskes Penemu',
            title: `LAPORAN KASUS HARIAN DEMAM BERDARAH ${params.titlePrefix} BERDASARKAN FASKES PENEMU ${monthUpper} ${year}`,
            dateBasisNote:
                'Tanggal kolom: Tanggal Masuk RS (dikelompokkan per jenis faskes)',
            rows: faskesRows,
            dailyTotals: faskesDailyTotals,
            grandTotal: faskesGrandTotal,
        },
    ];

    const weekendDays: number[] = [];
    for (let d = 1; d <= daysCount; d++) {
        if (isWeekendWib(year, month, d)) weekendDays.push(d);
    }

    return {
        year,
        month,
        monthLabel: monthTitle,
        mmYyLabel,
        daysInMonth: daysCount,
        weekendDays,
        locationName: params.locationName,
        signatureDateLabel: `Cirebon, ${daysCount} ${monthTitle} ${year}`,
        diagnosisFilter: params.diagnosisFilter,
        genderFilter: params.genderFilter,
        ageBracketFilter: params.ageBracketFilter,
        tables,
    };
}

const FASKES_CATEGORY_LABEL: Record<FaskesCategory, string> = {
    RUMAH_SAKIT: 'Rumah Sakit',
    PUSKESMAS: 'Puskesmas',
    LAINNYA: 'Faskes Luar / Mandiri',
};

export function buildFaskesDiscoveryReportFromRecords(params: {
    records: NormalizedSurveillanceRecord[];
    locationName: string;
    periodLabel: string;
    periodShortLabel: string;
    periodFileSlug: string;
    diagnosisFilter?: DiagnosisKey;
    seedHospitals: string[];
    seedPuskesmas: string[];
    isRs?: boolean;
    rsName?: string;
}): FaskesDiscoveryResult {
    type FaskesAcc = {
        key: string;
        faskesName: string;
        category: FaskesCategory;
        totalCases: number;
        aliveCount: number;
        deceasedCount: number;
        maleCount: number;
        femaleCount: number;
        diagnosisCounts: DiagnosisCounts;
        diPe: number;
        belumPe: number;
        difogging: number;
    };

    const accMap = new Map<string, FaskesAcc>();

    const ensureEntry = (
        category: FaskesCategory,
        faskesName: string,
    ): FaskesAcc => {
        const cleanName = faskesName.trim() || FASKES_CATEGORY_LABEL[category];
        const key = `${category}:${cleanName.toLowerCase()}`;
        let existing = accMap.get(key);
        if (!existing) {
            existing = {
                key,
                faskesName: cleanName,
                category,
                totalCases: 0,
                aliveCount: 0,
                deceasedCount: 0,
                maleCount: 0,
                femaleCount: 0,
                diagnosisCounts: createEmptyDiagnosisCounts(),
                diPe: 0,
                belumPe: 0,
                difogging: 0,
            };
            accMap.set(key, existing);
        }
        return existing;
    };

    for (const h of params.seedHospitals) {
        ensureEntry('RUMAH_SAKIT', h);
    }
    if (!params.isRs) {
        for (const p of params.seedPuskesmas) {
            ensureEntry('PUSKESMAS', p);
        }
    }

    for (const r of params.records) {
        const category: FaskesCategory = params.isRs
            ? 'RUMAH_SAKIT'
            : r.faskesCategory;
        const name = params.isRs
            ? params.rsName || r.faskesName
            : r.faskesName;
        const entry = ensureEntry(category, name);

        entry.totalCases += 1;
        if (isDeceasedStatus(r.dischargeStatus)) {
            entry.deceasedCount += 1;
        } else {
            entry.aliveCount += 1;
        }
        if (r.patientGender === 'P') {
            entry.femaleCount += 1;
        } else {
            entry.maleCount += 1;
        }
        incrementDiagnosisCounts(entry.diagnosisCounts, r.caseType);
        if (r.peValid) {
            entry.diPe += 1;
        } else {
            entry.belumPe += 1;
        }
        if (r.hasDoneFogging) {
            entry.difogging += 1;
        }
    }

    const allEntries = Array.from(accMap.values());
    const grandTotal = allEntries.reduce((sum, e) => sum + e.totalCases, 0);

    const sortEntries = (items: FaskesAcc[]) =>
        items.sort(
            (a, b) =>
                b.totalCases - a.totalCases ||
                a.faskesName.localeCompare(b.faskesName, 'id'),
        );

    const rsEntries = sortEntries(
        allEntries.filter((e) => e.category === 'RUMAH_SAKIT'),
    );
    const pkmEntries = sortEntries(
        allEntries.filter((e) => e.category === 'PUSKESMAS'),
    );
    const lainnyaEntries = sortEntries(
        allEntries.filter((e) => e.category === 'LAINNYA'),
    );

    const ordered = [...rsEntries, ...pkmEntries, ...lainnyaEntries];
    const rows: FaskesDiscoveryRow[] = ordered.map((e, idx) => ({
        id: e.key,
        no: idx + 1,
        faskesName: e.faskesName,
        category: e.category,
        categoryLabel: FASKES_CATEGORY_LABEL[e.category],
        totalCases: e.totalCases,
        aliveCount: e.aliveCount,
        deceasedCount: e.deceasedCount,
        maleCount: e.maleCount,
        femaleCount: e.femaleCount,
        diagnosisCounts: e.diagnosisCounts,
        diPe: e.diPe,
        belumPe: e.belumPe,
        difogging: e.difogging,
        sharePct:
            grandTotal > 0
                ? Number(((e.totalCases / grandTotal) * 100).toFixed(1))
                : 0,
    }));

    const buildGroupSummary = (
        category: FaskesCategory,
        items: FaskesAcc[],
    ): FaskesDiscoveryGroupSummary => {
        const diagnosisCounts = createEmptyDiagnosisCounts();
        let totalCases = 0;
        let aliveCount = 0;
        let deceasedCount = 0;
        let maleCount = 0;
        let femaleCount = 0;
        let diPe = 0;
        let belumPe = 0;
        let difogging = 0;
        let activeFacilityCount = 0;

        for (const item of items) {
            if (item.totalCases > 0) activeFacilityCount += 1;
            totalCases += item.totalCases;
            aliveCount += item.aliveCount;
            deceasedCount += item.deceasedCount;
            maleCount += item.maleCount;
            femaleCount += item.femaleCount;
            addDiagnosisCounts(diagnosisCounts, item.diagnosisCounts);
            diPe += item.diPe;
            belumPe += item.belumPe;
            difogging += item.difogging;
        }

        return {
            category,
            label: FASKES_CATEGORY_LABEL[category],
            facilityCount: items.length,
            activeFacilityCount,
            totalCases,
            aliveCount,
            deceasedCount,
            maleCount,
            femaleCount,
            diagnosisCounts,
            diPe,
            belumPe,
            difogging,
            sharePct:
                grandTotal > 0
                    ? Number(((totalCases / grandTotal) * 100).toFixed(1))
                    : 0,
        };
    };

    const rumahSakit = buildGroupSummary('RUMAH_SAKIT', rsEntries);
    const puskesmas = buildGroupSummary('PUSKESMAS', pkmEntries);
    const lainnya = buildGroupSummary('LAINNYA', lainnyaEntries);

    const totalDiagnosis = createEmptyDiagnosisCounts();
    addDiagnosisCounts(totalDiagnosis, rumahSakit.diagnosisCounts);
    addDiagnosisCounts(totalDiagnosis, puskesmas.diagnosisCounts);
    addDiagnosisCounts(totalDiagnosis, lainnya.diagnosisCounts);

    return {
        title: 'REKAPITULASI TOTAL PENEMUAN KASUS DBD — RUMAH SAKIT & PUSKESMAS',
        subtitle: `${params.locationName} — ${params.periodLabel}`,
        locationName: params.locationName,
        periodLabel: params.periodLabel,
        periodShortLabel: params.periodShortLabel,
        periodFileSlug: params.periodFileSlug,
        diagnosisFilter: params.diagnosisFilter,
        rows,
        groups: {
            rumahSakit,
            puskesmas,
            lainnya,
        },
        totals: {
            totalCases:
                rumahSakit.totalCases +
                puskesmas.totalCases +
                lainnya.totalCases,
            aliveCount:
                rumahSakit.aliveCount +
                puskesmas.aliveCount +
                lainnya.aliveCount,
            deceasedCount:
                rumahSakit.deceasedCount +
                puskesmas.deceasedCount +
                lainnya.deceasedCount,
            maleCount:
                rumahSakit.maleCount +
                puskesmas.maleCount +
                lainnya.maleCount,
            femaleCount:
                rumahSakit.femaleCount +
                puskesmas.femaleCount +
                lainnya.femaleCount,
            diagnosisCounts: totalDiagnosis,
            diPe: rumahSakit.diPe + puskesmas.diPe + lainnya.diPe,
            belumPe:
                rumahSakit.belumPe + puskesmas.belumPe + lainnya.belumPe,
            difogging:
                rumahSakit.difogging +
                puskesmas.difogging +
                lainnya.difogging,
        },
    };
}
