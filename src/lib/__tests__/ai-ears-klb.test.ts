import { describe, expect, it } from 'vitest';
import {
    computeEarsMetrics,
    computeKelurahanRiskScore,
} from '../ai/ears-klb';

describe('AI EARS KLB & Risk Score Engine', () => {
    it('classifies stable baseline as NORMAL', () => {
        const res = computeEarsMetrics([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1]);
        expect(res.level).toBe('NORMAL');
        expect(res.triggeredBy).toEqual([]);
        expect(res.zScore).toBeLessThan(1.5);
    });

    it('detects sudden spike with EARS C1/C2/C3 as KLB_CANDIDATE', () => {
        const res = computeEarsMetrics([1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 9]);
        expect(res.level).toBe('KLB_CANDIDATE');
        expect(res.triggeredBy).toContain('C1');
        expect(res.triggeredBy).toContain('C2');
        expect(res.triggeredBy).toContain('C3');
        expect(res.zScore).toBeGreaterThan(3);
    });

    it('computes explainable 0-100 kelurahan risk score with factors', () => {
        const low = computeKelurahanRiskScore({
            kelurahan: 'Kejaksan',
            program: 'DBD',
            weeklyCounts: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
            cases14d: 0,
            latestAbj: 97,
            activeClusterCount: 0,
            severeCases14d: 0,
            overdueSlaCount: 0,
        });
        expect(low.score).toBe(0);
        expect(low.category).toBe('LOW');

        const critical = computeKelurahanRiskScore({
            kelurahan: 'Harjamukti',
            program: 'DBD',
            weeklyCounts: [1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 8],
            cases14d: 11,
            latestAbj: 80,
            activeClusterCount: 2,
            severeCases14d: 2,
            overdueSlaCount: 1,
        });
        expect(critical.score).toBe(100);
        expect(critical.category).toBe('CRITICAL');
        expect(critical.factors.length).toBeGreaterThanOrEqual(4);
    });
});
