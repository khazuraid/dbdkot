import { describe, expect, it } from 'vitest';
import { suggestAutoRouting } from '../ai/auto-routing';
import {
    analyzeContainerBreeding,
    detectSecurityAnomalies,
} from '../ai/extra-detectors';
import { evaluatePeDecision } from '../ai/pe-decision-assistant';
import {
    buildEndemicChannel,
    forecastHoltTrend,
} from '../ai/trend-forecast';
import { analyzeVectorLogistics } from '../ai/vector-logistics-forecast';

describe('AI Forecast, Vector Logistics, Auto-Routing, PE Assistant & Security Guard', () => {
    it('computes Endemic Channel P50/P75/P90 and Holt 2-4 week trend forecast', () => {
        const channel = buildEndemicChannel(
            [
                { year: 2023, epiWeek: 10, count: 2 },
                { year: 2024, epiWeek: 10, count: 4 },
                { year: 2025, epiWeek: 10, count: 8 },
                { year: 2026, epiWeek: 10, count: 6 },
            ],
            2026,
            12,
        );
        const w10 = channel.find((w) => w.epiWeek === 10)!;
        expect(w10.p50).toBe(4);
        expect(w10.p75).toBe(6);
        expect(w10.p90).toBeCloseTo(7.2, 1);
        expect(w10.currentYearCount).toBe(6);

        const forecast = forecastHoltTrend([1, 2, 3, 4, 5, 6, 7], 4);
        expect(forecast.forecastWeeks).toHaveLength(4);
        expect(forecast.direction).toBe('NAIK');
        expect(forecast.projectedTotal30d).toBeGreaterThan(20);
    });

    it('forecasts vector logistics DoS and 2-cycle fogging budget', () => {
        const res = analyzeVectorLogistics(
            [
                {
                    id: 'a-1',
                    name: 'Abate 1SG',
                    category: 'LARVASIDA',
                    unit: 'kg',
                    currentStock: 1,
                    minimumStock: 5,
                    institutionId: 'pkm-1',
                    institutionName: 'Puskesmas Kejaksan',
                    isActive: true,
                },
                {
                    id: 'a-2',
                    name: 'Mesin Fogger Swingfog',
                    category: 'FOGGER',
                    unit: 'unit',
                    currentStock: 2,
                    minimumStock: 1,
                    institutionId: 'pkm-1',
                    institutionName: 'Puskesmas Kejaksan',
                    isActive: true,
                },
            ],
            [
                {
                    institutionId: 'pkm-1',
                    status: 'DONE',
                    executedAt: new Date('2026-12-01T00:00:00Z'),
                    abateUsedKg: 9,
                    insecticideUsedLiter: 18,
                    totalBudget: 1_200_000,
                    cycleNumber: 1,
                },
            ],
            12,
        );
        expect(res.lowItemsCount).toBe(1);
        expect(res.foggerReadyCount).toBe(2);
        expect(res.estimatedNextMonthBudgetIdr).toBeGreaterThan(0);
    });

    it('suggests Auto-Routing via Reverse Point-in-Polygon and address tokens', () => {
        const suggestion = suggestAutoRouting({
            latitude: -6.71,
            longitude: 108.56,
            addressHint: 'Jl. Kartini Kejaksan',
            kelurahanEntries: [
                {
                    name: 'Kejaksan',
                    kecamatan: 'Kejaksan',
                    boundaryGeojson: {
                        type: 'Polygon',
                        coordinates: [
                            [
                                [108.55, -6.72],
                                [108.57, -6.72],
                                [108.57, -6.70],
                                [108.55, -6.70],
                                [108.55, -6.72],
                            ],
                        ],
                    },
                    puskesmasId: 'pkm-kjk',
                    puskesmasName: 'Puskesmas Kejaksan',
                },
            ],
        });
        expect(suggestion?.kelurahan).toBe('Kejaksan');
        expect(suggestion?.puskesmasId).toBe('pkm-kjk');
        expect(suggestion?.confidencePercent).toBeGreaterThanOrEqual(90);
    });

    it('analyzes dominant container breeding sites and drafts PE decision advice', () => {
        const intel = analyzeContainerBreeding([
            {
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                institutionId: 'pkm-ksb',
                containerBreakdown: {
                    bak_mandi: { positive: 10 },
                    ember: { positive: 5 },
                    ban_bekas: { positive: 3 },
                },
            },
        ]);
        expect(intel[0].topContainers[0].label).toBe('Bak Mandi');

        const fogging = evaluatePeDecision({
            abj: 80,
            houseIndex: 20,
            containerIndex: 15,
            breteauIndex: 60,
            otherFeverCasesCount: 3,
            housesInspected: 20,
            kelurahan: 'Kesambi',
        });
        expect(fogging.decision).toBe('FOGGING_FOKUS_2_SIKLUS');
        expect(fogging.conclusionDraft).toContain('Kesambi');

        const psn = evaluatePeDecision({
            abj: 98,
            houseIndex: 2,
            containerIndex: 1,
            breteauIndex: 2,
            otherFeverCasesCount: 0,
            housesInspected: 20,
            kelurahan: 'Kejaksan',
        });
        expect(psn.decision).toBe('PSN_3M_PLUS_ABATISASI');
    });

    it('detects security anomalies (bulk off-hours PII & cross-border PIN spikes)', () => {
        const sec = detectSecurityAnomalies({
            offHoursPiiAccessByUser: [
                { userId: 'usr-12345678', count: 65, windowLabel: '24 jam' },
            ],
            crossBorderPinFailures: [
                { referralId: 'ref-12345678', reportNumber: 'RS-1', failedPinAttempts: 7 },
            ],
        });
        expect(sec).toHaveLength(2);
        expect(sec.some((s) => s.kind === 'OFF_HOURS_BULK_PII' && s.severity === 'CRITICAL')).toBe(true);
        expect(sec.some((s) => s.kind === 'CROSS_BORDER_PIN_SPIKE')).toBe(true);
    });
});
