import { describe, expect, it } from 'vitest';
import {
    daysInMonth,
    getIsoWeekJakarta,
    getIsoWeeksInYear,
    parsePeriodParams,
    resolvePeriod,
    toWibParts,
    wibMidnight,
} from '../domain/report-period';

describe('report-period (WIB / Asia/Jakarta)', () => {
    it('computes exact WIB half-open boundaries for harian', () => {
        const res = resolvePeriod({
            type: 'harian',
            year: 2026,
            date: '2026-11-30',
        });
        // 2026-11-30 00:00:00+07:00 === 2026-11-29T17:00:00.000Z
        expect(res.start.toISOString()).toBe('2026-11-29T17:00:00.000Z');
        expect(res.end.toISOString()).toBe('2026-11-30T17:00:00.000Z');
        expect(res.referenceMonth).toBe(11);
        expect(res.fileSlug).toBe('2026-11-30');
    });

    it('handles leap year February accurately (2024 vs 2026)', () => {
        expect(daysInMonth(2024, 2)).toBe(29);
        expect(daysInMonth(2026, 2)).toBe(28);

        const feb2024 = resolvePeriod({
            type: 'bulanan',
            year: 2024,
            value: 2,
        });
        expect(feb2024.start.toISOString()).toBe('2024-01-31T17:00:00.000Z');
        expect(feb2024.end.toISOString()).toBe('2024-02-29T17:00:00.000Z');
    });

    it('detects 53 ISO weeks for 2026 and 52 ISO weeks for 2025', () => {
        expect(getIsoWeeksInYear(2026)).toBe(53);
        expect(getIsoWeeksInYear(2025)).toBe(52);

        const w53 = resolvePeriod({ type: 'mingguan', year: 2026, value: 53 });
        expect(w53.spec.value).toBe(53);
        expect(toWibParts(w53.start).isoDate).toBe('2026-12-28');
        // End is next Monday exclusive: 2027-01-04 WIB
        expect(toWibParts(w53.end).isoDate).toBe('2027-01-04');

        // Date inside week 53 maps to isoYear 2026, week 53
        const dec31 = wibMidnight(2026, 12, 31);
        expect(getIsoWeekJakarta(dec31)).toEqual({ isoYear: 2026, week: 53 });
    });

    it('resolves triwulan, semester, and tahunan in WIB', () => {
        const tw2 = resolvePeriod({ type: 'triwulan', year: 2026, value: 2 });
        expect(tw2.start.toISOString()).toBe('2026-03-31T17:00:00.000Z');
        expect(tw2.end.toISOString()).toBe('2026-06-30T17:00:00.000Z');
        expect(tw2.fileSlug).toBe('2026-TW2');

        const s2 = resolvePeriod({ type: 'semester', year: 2026, value: 2 });
        expect(s2.start.toISOString()).toBe('2026-06-30T17:00:00.000Z');
        expect(s2.end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
        expect(s2.fileSlug).toBe('2026-S2');

        const yr = resolvePeriod({ type: 'tahunan', year: 2026 });
        expect(yr.start.toISOString()).toBe('2025-12-31T17:00:00.000Z');
        expect(yr.end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
    });

    it('supports legacy m/y URL params alongside new p/y/v/d params', () => {
        const legacy = parsePeriodParams({ m: '8', y: '2025' });
        expect(legacy.spec).toEqual({ type: 'bulanan', year: 2025, value: 8 });

        const modern = parsePeriodParams({ p: 'triwulan', y: '2026', v: '3' });
        expect(modern.spec).toEqual({ type: 'triwulan', year: 2026, value: 3 });
    });
});
