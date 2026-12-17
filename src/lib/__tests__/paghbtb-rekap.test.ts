import { describe, expect, it } from 'vitest';
import {
    classifyPaghbtbStratification,
    computePaghbtbComplianceScore,
    createEmptyPaghbtbMetrics,
} from '../domain/paghbtb-rekap-types';

describe('PAGHBTB 6-tab surveillance recap helpers', () => {
    it('initializes all PAGHBTB metric counters at zero', () => {
        const m = createEmptyPaghbtbMetrics();
        expect(m.totalCases).toBe(0);
        expect(m.snakeCount).toBe(0);
        expect(m.plantMushroomCount).toBe(0);
        expect(m.antivenomGivenCount).toBe(0);
        expect(m.totalSabuVials).toBe(0);
        expect(m.diedCount).toBe(0);
    });

    it('classifies 3-year PAGHBTB risk stratification correctly', () => {
        expect(
            classifyPaghbtbStratification({
                yearCounts: [0, 0, 0],
                severeOrDeathCount: 0,
            }),
        ).toBe('BEBAS');

        expect(
            classifyPaghbtbStratification({
                yearCounts: [0, 0, 2],
                severeOrDeathCount: 0,
            }),
        ).toBe('SPORADIS');

        expect(
            classifyPaghbtbStratification({
                yearCounts: [1, 0, 1],
                severeOrDeathCount: 0,
            }),
        ).toBe('RAWAN_BERULANG');

        expect(
            classifyPaghbtbStratification({
                yearCounts: [0, 0, 1],
                severeOrDeathCount: 1,
            }),
        ).toBe('SIAGA_PAGHBTB');
    });

    it('computes 4-pillar PAGHBTB compliance score accurately', () => {
        expect(
            computePaghbtbComplianceScore({
                totalCases: 0,
                twoPhonesCount: 0,
                sabuIndicatedCount: 0,
                sabuIndicatedGivenCount: 0,
                outcomeRecordedCount: 0,
                verifiedOrClosedCount: 0,
            }),
        ).toBeNull();

        expect(
            computePaghbtbComplianceScore({
                totalCases: 10,
                twoPhonesCount: 10,
                sabuIndicatedCount: 4,
                sabuIndicatedGivenCount: 4,
                outcomeRecordedCount: 10,
                verifiedOrClosedCount: 10,
            }),
        ).toBe(100);

        expect(
            computePaghbtbComplianceScore({
                totalCases: 10,
                twoPhonesCount: 10,
                sabuIndicatedCount: 4,
                sabuIndicatedGivenCount: 2,
                outcomeRecordedCount: 5,
                verifiedOrClosedCount: 5,
            }),
        ).toBe(62.5);
    });
});
