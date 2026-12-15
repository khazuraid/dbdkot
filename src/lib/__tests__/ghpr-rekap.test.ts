import { describe, expect, it } from 'vitest';
import {
    classifyGhprStratification,
    computeGhprComplianceScore,
} from '../domain/ghpr-rekap-types';
import { MONTH_NAMES_ID, resolvePeriod } from '../domain/report-period';

describe('GHPR Rekap classification, compliance & period helpers', () => {
    it('classifies 3-year GHPR risk stratification accurately', () => {
        expect(
            classifyGhprStratification({
                yearCounts: [0, 0, 0],
                lyssaOrPositiveCount: 0,
            }),
        ).toBe('BEBAS');

        expect(
            classifyGhprStratification({
                yearCounts: [0, 1, 0],
                lyssaOrPositiveCount: 0,
            }),
        ).toBe('SPORADIS');

        expect(
            classifyGhprStratification({
                yearCounts: [1, 0, 1],
                lyssaOrPositiveCount: 0,
            }),
        ).toBe('RAWAN_BERULANG');

        expect(
            classifyGhprStratification({
                yearCounts: [0, 0, 3],
                lyssaOrPositiveCount: 0,
            }),
        ).toBe('RAWAN_BERULANG');

        expect(
            classifyGhprStratification({
                yearCounts: [0, 0, 1],
                lyssaOrPositiveCount: 1,
            }),
        ).toBe('SIAGA_RABIES');
    });

    it('computes weighted 4-pillar Kemenkes compliance score correctly', () => {
        expect(
            computeGhprComplianceScore({
                totalCases: 0,
                washLe12h: 0,
                varH0: 0,
                varCompleteOrStopped: 0,
                obsHealthyOrDone14d: 0,
            }),
        ).toBeNull();

        expect(
            computeGhprComplianceScore({
                totalCases: 10,
                washLe12h: 10,
                varH0: 10,
                varCompleteOrStopped: 10,
                obsHealthyOrDone14d: 10,
            }),
        ).toBe(100);

        expect(
            computeGhprComplianceScore({
                totalCases: 4,
                washLe12h: 4,
                varH0: 2,
                varCompleteOrStopped: 2,
                obsHealthyOrDone14d: 0,
            }),
        ).toBe(50);

        // Caps each pillar at totalCases even if input exceeds it
        expect(
            computeGhprComplianceScore({
                totalCases: 2,
                washLe12h: 5,
                varH0: 2,
                varCompleteOrStopped: 2,
                obsHealthyOrDone14d: 2,
            }),
        ).toBe(100);
    });

    it('uses 1-indexed MONTH_NAMES_ID without off-by-one errors', () => {
        expect(MONTH_NAMES_ID[1]).toBe('Januari');
        expect(MONTH_NAMES_ID[12]).toBe('Desember');
        const dec = resolvePeriod({ type: 'bulanan', year: 2026, value: 12 });
        expect(dec.shortLabel).toBe('Desember 2026');
        const jan = resolvePeriod({ type: 'bulanan', year: 2026, value: 1 });
        expect(jan.shortLabel).toBe('Januari 2026');
    });
});
