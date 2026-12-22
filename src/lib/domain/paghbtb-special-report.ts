/**
 * Pure types & deterministic helpers for the PAGHBTB "Laporan Khusus" 20-column
 * register, year/month grouping, and recap aggregations.
 *
 * Zero DB / ExcelJS imports so Server Components, Client Components, the Excel
 * generator, and unit tests can all share the exact same logic.
 */

import {
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_SYMPTOM_TAGS,
    type PaghbtbAgentCategory,
    type PaghbtbOutcome,
} from './paghbtb-labels';
import { MONTH_NAMES_UPPER, toWibParts } from './report-period';

/** tag key -> label maps shared by the server mapping layer. */
export const BODY_AREA_LABEL_MAP = new Map<string, string>(
    PAGHBTB_BODY_AREA_TAGS.map((t) => [t.key, t.label]),
);
export const SYMPTOM_LABEL_MAP = new Map<string, string>(
    PAGHBTB_SYMPTOM_TAGS.map((t) => [t.key, t.label]),
);
export const FIRST_AID_LABEL_MAP = new Map<string, string>(
    PAGHBTB_FIRST_AID_TAGS.map((t) => [t.key, t.label]),
);

export const PAGHBTB_SPECIAL_REPORT_HEADERS = [
    'NO',
    'KAB/KOTA',
    'TANGGAL KEJADIAN',
    'NAMA',
    'USIA',
    'JENIS KELAMIN',
    'PEKERJAAN',
    'ALAMAT',
    'JENIS PAGHTB',
    'KELOMPOK PAGHTB',
    'LOKASI BAGIAN TUBUH TERDAMPAK',
    'TANGGAL KE FASYANKES',
    'GEJALA',
    'AKTIVITAS SAAT KEJADIAN',
    'TINDAKAN YANG SUDAH DILAKUKAN',
    'JENIS ANTIVENOM',
    'PENGGUNAAN ANTIVENOM (JUMLAH VIAL) *ANGKA',
    'KONDISI PASIEN',
    'NAMA RS',
    'NAMA PKM',
] as const;

export const PAGHBTB_SPECIAL_COLUMN_WIDTHS = [
    6, 18, 14, 28, 7, 11, 22, 38, 32, 28, 34, 17, 38, 30, 40, 28, 22, 26, 28,
    28,
] as const;

export const PAGHBTB_SPECIAL_RECAP_HEADERS = [
    'BULAN',
    'TOTAL',
    'L',
    'P',
    '<15 TH',
    '≥15 TH',
    'BERAT',
    'DAPAT SABU',
    'TOTAL VIAL',
    'SEMBUH',
    'MENINGGAL',
] as const;

export const PAGHBTB_SPECIAL_VILLAGE_HEADERS = [
    'NO',
    'KECAMATAN',
    'KELURAHAN',
    'TOTAL',
    'L',
    'P',
    '<15 TH',
    '≥15 TH',
    'BERAT',
    'DAPAT SABU',
    'TOTAL VIAL',
    'SEMBUH',
    'MENINGGAL',
] as const;

/**
 * One mapped PAGHBTB report, ready to be rendered in the 20-column register.
 * `incidentAt` / `treatmentDate` are ISO instant strings (UTC); formatting to
 * WIB happens in the pure display helpers below.
 */
export type PaghbtbSpecialReportRow = {
    id: string;
    kabKota: string;
    kecamatan: string;
    kelurahan: string;
    incidentAt: string;
    patientName: string;
    age: number;
    gender: 'L' | 'P';
    occupation: string;
    address: string;
    agentLabel: string;
    agentCategory: PaghbtbAgentCategory;
    bodyAreas: string;
    treatmentDate: string | null;
    symptoms: string;
    activity: string;
    actions: string;
    antivenomType: string;
    antivenomVials: number;
    outcome: PaghbtbOutcome;
    facilityName: string;
    puskesmasName: string;
    isSevere: boolean;
    sabuGiven: boolean;
};

export type PaghbtbSpecialNumberedRow = PaghbtbSpecialReportRow & {
    no: number;
    year: number;
    month: number;
};

/**
 * Raw report shape read from the DB before decrypting PII / mapping labels.
 * Declared in the pure module so tests and the query layer share one contract.
 */
export type PaghbtbSpecialRawRow = {
    id: string;
    patientNameEncrypted: string;
    patientAddressEncrypted: string;
    patientOccupation: string | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    incidentKota: string | null;
    incidentAt: Date;
    treatmentDate: Date | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    affectedBodyAreas: string[];
    affectedBodyDetail: string | null;
    symptomTags: string[];
    activityAtIncident: string | null;
    firstAidTags: string[];
    igdInitialTreatment: string | null;
    dpjpFollowUpTreatment: string | null;
    antivenomGiven: boolean;
    antivenomType: string | null;
    antivenomVialCount: number | null;
    antivenomTotalVials: number | null;
    patientOutcome: PaghbtbOutcome;
    isSevereAlert: boolean;
    sourceType: string;
    sourceFacilityName: string | null;
    institutionId: string;
    sourceInstName: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
};

export type PaghbtbSpecialMonthBlock = {
    year: number;
    month: number;
    /** e.g. `JANUARI 2026` */
    monthLabel: string;
    rows: PaghbtbSpecialNumberedRow[];
};

export type PaghbtbSpecialYearBlock = {
    year: number;
    label: string;
    totalCases: number;
    months: PaghbtbSpecialMonthBlock[];
};

export type PaghbtbSpecialRecapTotals = {
    total: number;
    male: number;
    female: number;
    under15: number;
    age15Plus: number;
    severe: number;
    sabuGiven: number;
    totalVials: number;
    recovered: number;
    died: number;
};

export type PaghbtbSpecialRecapMonth = {
    month: number;
    monthLabel: string;
    totals: PaghbtbSpecialRecapTotals;
};

export type PaghbtbSpecialRecapYear = {
    year: number;
    months: PaghbtbSpecialRecapMonth[];
    totals: PaghbtbSpecialRecapTotals;
};

export type PaghbtbSpecialVillageRecapRow = {
    no: number;
    kecamatan: string;
    kelurahan: string;
    totals: PaghbtbSpecialRecapTotals;
};

export type PaghbtbSpecialKabKotaGroup = {
    kabKota: string;
    rows: PaghbtbSpecialNumberedRow[];
};

/** Formats an instant/ISO string as `DD/MM/YYYY` in WIB (Asia/Jakarta). */
export function formatPaghbtbSpecialDate(
    value: string | Date | null | undefined,
): string {
    if (!value) return '-';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    const parts = toWibParts(date);
    return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
}

/**
 * Returns the 20 display cells for one row. Text cells are display-ready;
 * `NO` and the antivenom vial count stay numeric so Excel keeps them numeric.
 */
export function getPaghbtbSpecialDisplayCells(
    row: PaghbtbSpecialReportRow,
    no: number,
): Array<string | number> {
    return [
        no,
        row.kabKota?.trim() || '-',
        formatPaghbtbSpecialDate(row.incidentAt),
        row.patientName?.trim() || '-',
        row.age,
        row.gender,
        row.occupation?.trim() || '-',
        row.address?.trim() || '-',
        row.agentLabel?.trim() || '-',
        PAGHBTB_AGENT_CATEGORY_LABEL[row.agentCategory] ?? '-',
        row.bodyAreas?.trim() || '-',
        formatPaghbtbSpecialDate(row.treatmentDate),
        row.symptoms?.trim() || '-',
        row.activity?.trim() || '-',
        row.actions?.trim() || '-',
        row.antivenomType?.trim() || '-',
        Number.isFinite(row.antivenomVials) ? row.antivenomVials : 0,
        PAGHBTB_OUTCOME_LABEL[row.outcome] ?? '-',
        row.facilityName?.trim() || '-',
        row.puskesmasName?.trim() || '-',
    ];
}

function sortSpecialRows(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialReportRow[] {
    return [...rows].sort((a, b) => {
        const ta = Date.parse(a.incidentAt);
        const tb = Date.parse(b.incidentAt);
        const fa = Number.isFinite(ta) ? ta : 0;
        const fb = Number.isFinite(tb) ? tb : 0;
        if (fa !== fb) return fa - fb;
        return a.id.localeCompare(b.id);
    });
}

/**
 * Groups rows by WIB year and month (ascending chronological), numbering `NO`
 * from 1 at the start of each month block.
 */
export function groupPaghbtbSpecialRows(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialYearBlock[] {
    const yearBuckets = new Map<
        number,
        Map<number, PaghbtbSpecialReportRow[]>
    >();

    for (const row of sortSpecialRows(rows)) {
        const date = new Date(row.incidentAt);
        const parts = Number.isNaN(date.getTime())
            ? { year: 1970, month: 1 }
            : toWibParts(date);
        const months =
            yearBuckets.get(parts.year) ??
            new Map<number, PaghbtbSpecialReportRow[]>();
        const bucket = months.get(parts.month) ?? [];
        bucket.push(row);
        months.set(parts.month, bucket);
        yearBuckets.set(parts.year, months);
    }

    return Array.from(yearBuckets.entries())
        .sort(([a], [b]) => a - b)
        .map(([year, monthsMap]) => {
            const months: PaghbtbSpecialMonthBlock[] = Array.from(
                monthsMap.entries(),
            )
                .sort(([a], [b]) => a - b)
                .map(([month, monthRows]) => ({
                    year,
                    month,
                    monthLabel: `${MONTH_NAMES_UPPER[month] ?? `BULAN ${month}`} ${year}`,
                    rows: monthRows.map((row, idx) => ({
                        ...row,
                        no: idx + 1,
                        year,
                        month,
                    })),
                }));
            return {
                year,
                label: `TAHUN ${year}`,
                totalCases: months.reduce((n, m) => n + m.rows.length, 0),
                months,
            };
        });
}

/** Flattens grouped blocks back into numbered rows in display order. */
export function flattenPaghbtbSpecialBlocks(
    blocks: readonly PaghbtbSpecialYearBlock[],
): PaghbtbSpecialNumberedRow[] {
    return blocks.flatMap((yb) => yb.months.flatMap((mb) => mb.rows));
}

export function createEmptyPaghbtbSpecialRecapTotals(): PaghbtbSpecialRecapTotals {
    return {
        total: 0,
        male: 0,
        female: 0,
        under15: 0,
        age15Plus: 0,
        severe: 0,
        sabuGiven: 0,
        totalVials: 0,
        recovered: 0,
        died: 0,
    };
}

export function computePaghbtbSpecialRecapTotals(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialRecapTotals {
    const totals = createEmptyPaghbtbSpecialRecapTotals();
    for (const row of rows) {
        totals.total += 1;
        if (row.gender === 'L') totals.male += 1;
        else totals.female += 1;
        if (row.age < 15) totals.under15 += 1;
        else totals.age15Plus += 1;
        if (row.isSevere) totals.severe += 1;
        if (row.sabuGiven) {
            totals.sabuGiven += 1;
            totals.totalVials += Number.isFinite(row.antivenomVials)
                ? row.antivenomVials
                : 0;
        }
        if (row.outcome === 'SEMBUH') totals.recovered += 1;
        if (row.outcome === 'MENINGGAL') totals.died += 1;
    }
    return totals;
}

function buildYearRecap(
    rows: readonly PaghbtbSpecialReportRow[],
    year: number,
): PaghbtbSpecialRecapYear {
    const buckets: PaghbtbSpecialReportRow[][] = Array.from(
        { length: 12 },
        () => [],
    );
    const yearRows: PaghbtbSpecialReportRow[] = [];
    for (const row of rows) {
        const date = new Date(row.incidentAt);
        if (Number.isNaN(date.getTime())) continue;
        const parts = toWibParts(date);
        if (parts.year !== year) continue;
        buckets[parts.month - 1].push(row);
        yearRows.push(row);
    }
    return {
        year,
        months: buckets.map((bucket, idx) => ({
            month: idx + 1,
            monthLabel: MONTH_NAMES_UPPER[idx + 1],
            totals: computePaghbtbSpecialRecapTotals(bucket),
        })),
        totals: computePaghbtbSpecialRecapTotals(yearRows),
    };
}

/** 12-month recap (Jan–Dec, including zero months) for one calendar year. */
export function buildPaghbtbSpecialYearRecap(
    rows: readonly PaghbtbSpecialReportRow[],
    year: number,
): PaghbtbSpecialRecapYear {
    return buildYearRecap(rows, year);
}

/** 12-month recap for every year present in the filtered dataset. */
export function buildPaghbtbSpecialAllYearsRecap(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialRecapYear[] {
    const years = new Set<number>();
    for (const row of rows) {
        const date = new Date(row.incidentAt);
        if (Number.isNaN(date.getTime())) continue;
        years.add(toWibParts(date).year);
    }
    return Array.from(years)
        .sort((a, b) => a - b)
        .map((year) => buildYearRecap(rows, year));
}

/** Recap per kecamatan/kelurahan from the same filtered dataset. */
export function buildPaghbtbSpecialVillageRecap(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialVillageRecapRow[] {
    const groups = new Map<
        string,
        {
            kecamatan: string;
            kelurahan: string;
            rows: PaghbtbSpecialReportRow[];
        }
    >();
    for (const row of rows) {
        const kecamatan = row.kecamatan?.trim() || 'TIDAK DIKETAHUI';
        const kelurahan = row.kelurahan?.trim() || 'TIDAK DIKETAHUI';
        const key = `${kecamatan.toLowerCase()}|${kelurahan.toLowerCase()}`;
        const existing = groups.get(key) ?? {
            kecamatan,
            kelurahan,
            rows: [],
        };
        existing.rows.push(row);
        groups.set(key, existing);
    }
    return Array.from(groups.values())
        .sort(
            (a, b) =>
                a.kecamatan.localeCompare(b.kecamatan, 'id') ||
                a.kelurahan.localeCompare(b.kelurahan, 'id'),
        )
        .map((group, idx) => ({
            no: idx + 1,
            kecamatan: group.kecamatan,
            kelurahan: group.kelurahan,
            totals: computePaghbtbSpecialRecapTotals(group.rows),
        }));
}

/** Groups rows by the `KAB/KOTA` display value for per-region sheets. */
export function groupPaghbtbSpecialRowsByKabKota(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialKabKotaGroup[] {
    const groups = new Map<
        string,
        { kabKota: string; rows: PaghbtbSpecialReportRow[] }
    >();
    for (const row of rows) {
        const kabKota = row.kabKota?.trim() || '-';
        const key = kabKota.toLowerCase();
        const existing = groups.get(key) ?? { kabKota, rows: [] };
        existing.rows.push(row);
        groups.set(key, existing);
    }
    return Array.from(groups.values())
        .sort((a, b) => a.kabKota.localeCompare(b.kabKota, 'id'))
        .map((group) => ({
            kabKota: group.kabKota,
            rows: flattenPaghbtbSpecialBlocks(
                groupPaghbtbSpecialRows(group.rows),
            ),
        }));
}

export function getPaghbtbSpecialMeninggalRows(
    rows: readonly PaghbtbSpecialReportRow[],
): PaghbtbSpecialReportRow[] {
    return rows.filter((row) => row.outcome === 'MENINGGAL');
}

/**
 * Sanitizes a worksheet name for Excel: strips invalid/control characters,
 * trims to 31 characters, and (when `used` is provided) guarantees a unique
 * case-insensitive name within the workbook.
 */
export function sanitizePaghbtbSheetName(
    raw: string,
    used?: Set<string>,
): string {
    const cleaned = (raw ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/[[\]:*?/\\]/g, ' ')
        .replace(/'/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    let base = cleaned || 'Sheet';
    if (base.length > 31) base = base.slice(0, 31).trimEnd();
    if (!used) return base;

    let candidate = base;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
        const suffix = ` (${n})`;
        const maxBase = Math.max(1, 31 - suffix.length);
        candidate = `${base.slice(0, maxBase).trimEnd()}${suffix}`;
        n += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
}
