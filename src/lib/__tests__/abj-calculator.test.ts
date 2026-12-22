import { describe, expect, it } from 'vitest';
import {
    aggregateAbjRecords,
    calculateAbjIndices,
    classifyAbjZone,
    mergeContainerBreakdowns,
    rollupPremisesToSummary,
} from '../abj-calculator';
import { ABJ_CHOROPLETH_TIERS, getAbjZoneStyle } from '../geo/abj-choropleth';

describe('ABJ SILANTOR entomology calculator', () => {
    it('computes ABJ, HI, CI, and BI accurately including BI > 100%', () => {
        const res = calculateAbjIndices({
            housesInspected: 100,
            housesPositive: 4,
            containersInspected: 250,
            containersPositive: 5,
        });
        expect(res.housesFree).toBe(96);
        expect(res.abj).toBe(96);
        expect(res.hi).toBe(4);
        expect(res.ci).toBe(2);
        expect(res.bi).toBe(5);
        expect(res.zone).toBe('AMAN');
        expect(res.meetsTarget).toBe(true);

        // High Breteau Index (> 100%) when multiple positive containers per house
        const severe = calculateAbjIndices({
            housesInspected: 10,
            housesPositive: 8,
            containersInspected: 40,
            containersPositive: 15,
        });
        expect(severe.abj).toBe(20);
        expect(severe.hi).toBe(80);
        expect(severe.ci).toBe(37.5);
        expect(severe.bi).toBe(150);
        expect(severe.zone).toBe('RAWAN');
        expect(severe.meetsTarget).toBe(false);
    });

    it('classifies ABJ zones strictly at 95% and 85% thresholds', () => {
        expect(classifyAbjZone(100)).toBe('AMAN');
        expect(classifyAbjZone(95)).toBe('AMAN');
        expect(classifyAbjZone(94.99)).toBe('WASPADA');
        expect(classifyAbjZone(85)).toBe('WASPADA');
        expect(classifyAbjZone(84.99)).toBe('RAWAN');
        expect(classifyAbjZone(0)).toBe('RAWAN');
    });

    it('clamps positive counts and prevents divide-by-zero safely', () => {
        const zero = calculateAbjIndices({
            housesInspected: 0,
            housesPositive: 5,
            containersInspected: 0,
            containersPositive: 2,
        });
        expect(zero.abj).toBe(0);
        expect(zero.hi).toBe(0);
        expect(zero.ci).toBe(0);
        expect(zero.bi).toBe(0);
        expect(zero.meetsTarget).toBe(false);

        const clamped = calculateAbjIndices({
            housesInspected: 20,
            housesPositive: 25,
            containersInspected: 10,
            containersPositive: 15,
        });
        expect(clamped.housesPositive).toBe(20);
        expect(clamped.housesFree).toBe(0);
        expect(clamped.containersPositive).toBe(10);
        expect(clamped.ci).toBe(100);
    });

    it('rolls up DETAIL mode premises with TPA container breakdown deterministically', () => {
        const rollup = rollupPremisesToSummary([
            {
                insideContainersInspected: 3,
                insideContainersPositive: 1,
                outsideContainersInspected: 2,
                outsideContainersPositive: 0,
                containerDetails: [
                    {
                        type: 'BAK_MANDI',
                        location: 'IN',
                        inspected: 2,
                        positive: 1,
                    },
                    {
                        type: 'EMBER',
                        location: 'IN',
                        inspected: 1,
                        positive: 0,
                    },
                    {
                        type: 'BARANG_BEKAS',
                        location: 'OUT',
                        inspected: 2,
                        positive: 0,
                    },
                ],
            },
            {
                insideContainersInspected: 2,
                insideContainersPositive: 0,
                outsideContainersInspected: 1,
                outsideContainersPositive: 0,
            },
            {
                insideContainersInspected: 1,
                insideContainersPositive: 0,
                outsideContainersInspected: 2,
                outsideContainersPositive: 2,
                containerDetails: [
                    {
                        type: 'BARANG_BEKAS',
                        location: 'OUT',
                        inspected: 2,
                        positive: 2,
                    },
                    {
                        type: 'BAK_MANDI',
                        location: 'IN',
                        inspected: 1,
                        positive: 0,
                    },
                ],
            },
            {
                insideContainersInspected: 2,
                insideContainersPositive: 0,
                outsideContainersInspected: 0,
                outsideContainersPositive: 0,
            },
        ]);

        expect(rollup.housesInspected).toBe(4);
        expect(rollup.housesPositive).toBe(2);
        expect(rollup.housesFree).toBe(2);
        expect(rollup.abj).toBe(50);
        expect(rollup.hi).toBe(50);
        expect(rollup.containersInsideInspected).toBe(8);
        expect(rollup.containersInsidePositive).toBe(1);
        expect(rollup.containersOutsideInspected).toBe(5);
        expect(rollup.containersOutsidePositive).toBe(2);
        expect(rollup.containersInspected).toBe(13);
        expect(rollup.containersPositive).toBe(3);
        expect(rollup.premisePositivity).toEqual([true, false, true, false]);
        expect(rollup.containerBreakdown.BAK_MANDI).toEqual({
            inspected: 3,
            positive: 1,
        });
        expect(rollup.containerBreakdown.BARANG_BEKAS).toEqual({
            inspected: 4,
            positive: 2,
        });
    });

    it('uses weighted aggregation across surveys rather than naive percentage averaging', () => {
        // Survey A: 100 houses, 0 positive -> 100%
        // Survey B: 10 houses, 5 positive -> 50%
        // Naive mean would be 75%; true weighted ABJ = 105 / 110 = 95.45%
        const agg = aggregateAbjRecords([
            {
                housesInspected: 100,
                housesPositive: 0,
                containersInspected: 200,
                containersPositive: 0,
            },
            {
                housesInspected: 10,
                housesPositive: 5,
                containersInspected: 20,
                containersPositive: 8,
            },
        ]);

        expect(agg.housesInspected).toBe(110);
        expect(agg.housesFree).toBe(105);
        expect(agg.abj).toBe(95.45);
        expect(agg.zoneOrEmpty).toBe('AMAN');
        expect(agg.surveyCount).toBe(2);

        const emptyAgg = aggregateAbjRecords([]);
        expect(emptyAgg.zoneOrEmpty).toBe('NO_DATA');
    });

    it('merges container breakdowns sorted by positive findings descending', () => {
        const merged = mergeContainerBreakdowns([
            {
                BAK_MANDI: { inspected: 10, positive: 2 },
                EMBER: { inspected: 5, positive: 1 },
            },
            {
                BAK_MANDI: { inspected: 8, positive: 1 },
                BARANG_BEKAS: { inspected: 6, positive: 5 },
            },
            null,
        ]);

        expect(merged[0]?.key).toBe('BARANG_BEKAS');
        expect(merged[0]?.positive).toBe(5);
        expect(merged[1]?.key).toBe('BAK_MANDI');
        expect(merged[1]?.inspected).toBe(18);
        expect(merged[1]?.positive).toBe(3);
    });

    it('provides semantic choropleth colors for all 4 ABJ tiers in light and dark mode', () => {
        expect(ABJ_CHOROPLETH_TIERS).toHaveLength(4);
        const amanLight = getAbjZoneStyle('AMAN', false);
        const rawanDark = getAbjZoneStyle('RAWAN', true);
        const noData = getAbjZoneStyle('NO_DATA', false);
        expect(amanLight.fillColor).toBe('#059669');
        expect(rawanDark.fillColor).toBe('#f43f5e');
        expect(noData.fillColor).toBe('#e2e8f0');
    });
});
