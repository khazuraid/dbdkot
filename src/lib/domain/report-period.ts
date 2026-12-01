/**
 * WIB (Asia/Jakarta, UTC+7) period engine for surveillance reporting.
 *
 * Pure TypeScript with zero DB imports so both Server Components, Route
 * Handlers, and Client Components can share the exact same date math.
 *
 * Every resolved period uses a half-open interval `[start, end)` anchored at
 * 00:00:00.000+07:00, eliminating UTC drift and browser timezone discrepancies.
 */

export const PERIOD_TYPES = [
    'harian',
    'mingguan',
    'bulanan',
    'triwulan',
    'semester',
    'tahunan',
] as const;

export type PeriodType = (typeof PERIOD_TYPES)[number];

export const PERIOD_LABEL: Record<PeriodType, string> = {
    harian: 'Harian',
    mingguan: 'Mingguan',
    bulanan: 'Bulanan',
    triwulan: 'Triwulan',
    semester: 'Semester',
    tahunan: 'Tahunan',
};

export type PeriodSpec = {
    type: PeriodType;
    year: number;
    /** ISO week 1–53, month 1–12, quarter 1–4, or semester 1–2. */
    value?: number;
    /** `YYYY-MM-DD` in WIB when `type === 'harian'`. */
    date?: string;
};

export type ResolvedPeriod = {
    spec: PeriodSpec;
    /** Inclusive start instant (00:00:00.000 WIB). */
    start: Date;
    /** Exclusive end instant (next day 00:00:00.000 WIB). */
    end: Date;
    /** Display label in uppercase Indonesian (for report headings & Excel). */
    label: string;
    /** Compact sentence-case label (for UI chips & subtitles). */
    shortLabel: string;
    /** Safe filename slug (e.g. `2026-11`, `2026-W48`, `2026-TW4`). */
    fileSlug: string;
    /** Reference calendar month (1–12) in WIB for monthly matrices like Tab Harian. */
    referenceMonth: number;
    /** Reference calendar year in WIB. */
    referenceYear: number;
};

export const MONTH_NAMES_ID = [
    '',
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
] as const;

export const MONTH_NAMES_UPPER = [
    '',
    'JANUARI',
    'FEBRUARI',
    'MARET',
    'APRIL',
    'MEI',
    'JUNI',
    'JULI',
    'AGUSTUS',
    'SEPTEMBER',
    'OKTOBER',
    'NOVEMBER',
    'DESEMBER',
] as const;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Creates a Date for midnight (00:00:00.000) WIB on calendar `(year, month, day)`. */
export function wibMidnight(year: number, month: number, day: number): Date {
    return new Date(Date.UTC(year, month - 1, day) - WIB_OFFSET_MS);
}

/** Extracts calendar `{ year, month (1-12), day (1-31) }` in WIB from any Date. */
export function toWibParts(date: Date): {
    year: number;
    month: number;
    day: number;
    isoDate: string;
} {
    const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { year, month, day, isoDate };
}

/** Days in a calendar month (handles leap years accurately). */
export function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** ISO 8601 week number (Monday–Sunday) computed in WIB (`Asia/Jakarta`). */
export function getIsoWeekJakarta(date: Date): {
    isoYear: number;
    week: number;
} {
    const { year, month, day } = toWibParts(date);
    const d = new Date(Date.UTC(year, month - 1, day));
    // ISO weekday: Mon=1 .. Sun=7
    const isoDow = d.getUTCDay() || 7;
    // Shift to Thursday of the same ISO week to determine the ISO week-year.
    d.setUTCDate(d.getUTCDate() + 4 - isoDow);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil(
        ((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7,
    );
    return { isoYear, week };
}

/** Returns 53 for ISO long years (e.g., 2020, 2026), otherwise 52. */
export function getIsoWeeksInYear(year: number): 52 | 53 {
    // Dec 28 is always in the last ISO week of its year.
    const dec28 = wibMidnight(year, 12, 28);
    return getIsoWeekJakarta(dec28).week === 53 ? 53 : 52;
}

/** Returns the Monday (WIB midnight) of ISO `(isoYear, week)`. */
export function isoWeekStartWib(isoYear: number, week: number): Date {
    // Jan 4 is always in ISO week 1.
    const jan4Utc = new Date(Date.UTC(isoYear, 0, 4));
    const jan4Dow = jan4Utc.getUTCDay() || 7; // Mon=1..Sun=7
    const week1MondayUtc = Date.UTC(isoYear, 0, 4 - (jan4Dow - 1));
    const targetMondayUtc = week1MondayUtc + (week - 1) * 7 * DAY_MS;
    return new Date(targetMondayUtc - WIB_OFFSET_MS);
}

/** Current date & ISO week in WIB. */
export function todayJakartaParts(now: Date = new Date()) {
    const parts = toWibParts(now);
    const { isoYear, week } = getIsoWeekJakarta(now);
    return {
        ...parts,
        isoYear,
        isoWeek: week,
        quarter: Math.ceil(parts.month / 3),
        semester: parts.month <= 6 ? 1 : 2,
    };
}

function clampYear(y: number | undefined, fallback: number): number {
    if (y !== undefined && Number.isInteger(y) && y >= 2000 && y <= 2100) {
        return y;
    }
    return fallback;
}

function parseIsoDateStrict(
    raw: string | undefined,
): { year: number; month: number; day: number } | null {
    if (!raw) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
    const maxDay = daysInMonth(year, month);
    if (day < 1 || day > maxDay) return null;
    return { year, month, day };
}

function formatDateIdShort(year: number, month: number, day: number): string {
    return `${day} ${MONTH_NAMES_ID[month]} ${year}`;
}

/** Resolves any `PeriodSpec` into exact half-open `[start, end)` WIB instants & labels. */
export function resolvePeriod(
    rawSpec: Partial<PeriodSpec>,
    now: Date = new Date(),
): ResolvedPeriod {
    const today = todayJakartaParts(now);
    const type: PeriodType =
        rawSpec.type && (PERIOD_TYPES as readonly string[]).includes(rawSpec.type)
            ? rawSpec.type
            : 'bulanan';

    if (type === 'harian') {
        const parsed = parseIsoDateStrict(rawSpec.date) ?? {
            year: today.year,
            month: today.month,
            day: today.day,
        };
        const iso = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
        const start = wibMidnight(parsed.year, parsed.month, parsed.day);
        const end = new Date(start.getTime() + DAY_MS);
        const label = `TANGGAL ${parsed.day} ${MONTH_NAMES_UPPER[parsed.month]} ${parsed.year}`;
        const shortLabel = formatDateIdShort(
            parsed.year,
            parsed.month,
            parsed.day,
        );
        return {
            spec: { type: 'harian', year: parsed.year, date: iso },
            start,
            end,
            label,
            shortLabel,
            fileSlug: iso,
            referenceMonth: parsed.month,
            referenceYear: parsed.year,
        };
    }

    const year = clampYear(rawSpec.year, today.year);

    if (type === 'mingguan') {
        const maxWeek = getIsoWeeksInYear(year);
        const defaultWeek = year === today.isoYear ? today.isoWeek : 1;
        const rawVal =
            rawSpec.value !== undefined && Number.isInteger(rawSpec.value)
                ? rawSpec.value
                : defaultWeek;
        const week = Math.min(maxWeek, Math.max(1, rawVal));
        const start = isoWeekStartWib(year, week);
        const end = new Date(start.getTime() + 7 * DAY_MS);
        const startParts = toWibParts(start);
        const endInclusiveParts = toWibParts(new Date(end.getTime() - DAY_MS));
        const rangeText = `${startParts.day} ${MONTH_NAMES_ID[startParts.month]} – ${endInclusiveParts.day} ${MONTH_NAMES_ID[endInclusiveParts.month]} ${endInclusiveParts.year}`;
        return {
            spec: { type: 'mingguan', year, value: week },
            start,
            end,
            label: `MINGGU KE-${week} TAHUN ${year} (${rangeText.toUpperCase()})`,
            shortLabel: `W${week} ${year} (${rangeText})`,
            fileSlug: `${year}-W${String(week).padStart(2, '0')}`,
            referenceMonth: startParts.month,
            referenceYear: startParts.year,
        };
    }

    if (type === 'triwulan') {
        const defaultTw = year === today.year ? today.quarter : 1;
        const rawVal =
            rawSpec.value !== undefined && Number.isInteger(rawSpec.value)
                ? rawSpec.value
                : defaultTw;
        const tw = Math.min(4, Math.max(1, rawVal));
        const startMonth = (tw - 1) * 3 + 1;
        const endMonth = startMonth + 2;
        const start = wibMidnight(year, startMonth, 1);
        const end =
            endMonth === 12
                ? wibMidnight(year + 1, 1, 1)
                : wibMidnight(year, endMonth + 1, 1);
        return {
            spec: { type: 'triwulan', year, value: tw },
            start,
            end,
            label: `TRIWULAN ${tw} (${MONTH_NAMES_UPPER[startMonth]}–${MONTH_NAMES_UPPER[endMonth]}) TAHUN ${year}`,
            shortLabel: `TW ${tw} ${year} (${MONTH_NAMES_ID[startMonth]}–${MONTH_NAMES_ID[endMonth]})`,
            fileSlug: `${year}-TW${tw}`,
            referenceMonth:
                year === today.year &&
                today.month >= startMonth &&
                today.month <= endMonth
                    ? today.month
                    : endMonth,
            referenceYear: year,
        };
    }

    if (type === 'semester') {
        const defaultSem = year === today.year ? today.semester : 1;
        const rawVal =
            rawSpec.value !== undefined && Number.isInteger(rawSpec.value)
                ? rawSpec.value
                : defaultSem;
        const sem = rawVal === 2 ? 2 : 1;
        const startMonth = sem === 1 ? 1 : 7;
        const endMonth = sem === 1 ? 6 : 12;
        const start = wibMidnight(year, startMonth, 1);
        const end =
            sem === 1
                ? wibMidnight(year, 7, 1)
                : wibMidnight(year + 1, 1, 1);
        return {
            spec: { type: 'semester', year, value: sem },
            start,
            end,
            label: `SEMESTER ${sem} (${MONTH_NAMES_UPPER[startMonth]}–${MONTH_NAMES_UPPER[endMonth]}) TAHUN ${year}`,
            shortLabel: `Semester ${sem} ${year} (${MONTH_NAMES_ID[startMonth]}–${MONTH_NAMES_ID[endMonth]})`,
            fileSlug: `${year}-S${sem}`,
            referenceMonth:
                year === today.year &&
                today.month >= startMonth &&
                today.month <= endMonth
                    ? today.month
                    : endMonth,
            referenceYear: year,
        };
    }

    if (type === 'tahunan') {
        const start = wibMidnight(year, 1, 1);
        const end = wibMidnight(year + 1, 1, 1);
        return {
            spec: { type: 'tahunan', year },
            start,
            end,
            label: `TAHUN ${year}`,
            shortLabel: `Tahun ${year}`,
            fileSlug: `${year}`,
            referenceMonth: year === today.year ? today.month : 12,
            referenceYear: year,
        };
    }

    // Default: 'bulanan'
    const defaultMonth = year === today.year ? today.month : 1;
    const rawVal =
        rawSpec.value !== undefined && Number.isInteger(rawSpec.value)
            ? rawSpec.value
            : defaultMonth;
    const month = Math.min(12, Math.max(1, rawVal));
    const start = wibMidnight(year, month, 1);
    const end =
        month === 12
            ? wibMidnight(year + 1, 1, 1)
            : wibMidnight(year, month + 1, 1);
    return {
        spec: { type: 'bulanan', year, value: month },
        start,
        end,
        label: `BULAN ${MONTH_NAMES_UPPER[month]} TAHUN ${year}`,
        shortLabel: `${MONTH_NAMES_ID[month]} ${year}`,
        fileSlug: `${year}-${String(month).padStart(2, '0')}`,
        referenceMonth: month,
        referenceYear: year,
    };
}

/**
 * Parses URL search parameters into a `ResolvedPeriod`.
 * Supports new params (`p`, `y`, `v`, `d`) and legacy params (`m`, `month`, `year`).
 */
export function parsePeriodParams(
    params: {
        p?: string | null;
        y?: string | null;
        v?: string | null;
        d?: string | null;
        m?: string | null;
        month?: string | null;
        year?: string | null;
    },
    now: Date = new Date(),
): ResolvedPeriod {
    const rawType = (params.p ?? '').trim().toLowerCase();
    const type: PeriodType = (PERIOD_TYPES as readonly string[]).includes(
        rawType,
    )
        ? (rawType as PeriodType)
        : 'bulanan';

    const rawYearStr = params.y || params.year || '';
    const parsedYear = rawYearStr ? parseInt(rawYearStr, 10) : NaN;
    const year = Number.isInteger(parsedYear) ? parsedYear : undefined;

    const rawValStr =
        params.v || (type === 'bulanan' ? params.m || params.month || '' : '');
    const parsedVal = rawValStr ? parseInt(rawValStr, 10) : NaN;
    const value = Number.isInteger(parsedVal) ? parsedVal : undefined;

    return resolvePeriod(
        {
            type,
            year,
            value,
            date: params.d ?? undefined,
        },
        now,
    );
}

/** Helper to check if a WIB day-of-week for `(year, month, day)` is Saturday/Sunday. */
export function isWeekendWib(year: number, month: number, day: number): boolean {
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return dow === 0 || dow === 6;
}
