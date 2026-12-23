import { describe, expect, it } from 'vitest';
import {
    detectCrossBorderSurges,
    detectFieldDataQualityAnomalies,
    detectFoggingRebounds,
    detectMultiHazardZones,
    detectSilentFacilities,
    predictSlaRisks,
    predictVarDropouts,
} from '../ai/extra-detectors';
import { analyzeSerumStockForecasts } from '../ai/stock-forecast';

describe('AI Stock Forecast & Extra Detectors', () => {
    const now = new Date('2026-12-23T12:00:00Z');

    it('forecasts VAR DoS and suggests surplus-to-critical reallocation', () => {
        const { forecasts, reallocations } = analyzeSerumStockForecasts(
            [
                {
                    id: 'st-crit',
                    institutionId: 'inst-a',
                    institutionName: 'Puskesmas A',
                    productType: 'VAR',
                    currentStock: 2,
                    minimumStock: 5,
                    expiryDate: new Date('2027-06-01T00:00:00Z'),
                    isActive: true,
                },
                {
                    id: 'st-surp',
                    institutionId: 'inst-b',
                    institutionName: 'RSUD B',
                    productType: 'VAR',
                    currentStock: 80,
                    minimumStock: 10,
                    expiryDate: new Date('2027-06-01T00:00:00Z'),
                    isActive: true,
                },
            ],
            [
                {
                    stockId: 'st-crit',
                    movementType: 'OUT',
                    quantity: 10,
                    createdAt: new Date(now.getTime() - 2 * 86_400_000),
                },
                {
                    stockId: 'st-surp',
                    movementType: 'OUT',
                    quantity: 2,
                    createdAt: new Date(now.getTime() - 5 * 86_400_000),
                },
            ],
            now,
        );
        expect(forecasts[0].institutionId).toBe('inst-a');
        expect(forecasts[0].riskLevel).toBe('CRITICAL');
        expect(reallocations).toHaveLength(1);
        expect(reallocations[0].fromInstitutionId).toBe('inst-b');
        expect(reallocations[0].toInstitutionId).toBe('inst-a');
    });

    it('detects silent facility, SLA risk, multi-hazard, rebound, VAR dropout, cross-border, and quality anomalies', () => {
        expect(
            detectSilentFacilities([
                {
                    institutionId: 'rs-1',
                    institutionName: 'RS Sunyaragi',
                    institutionType: 'RUMAH_SAKIT',
                    program: 'DBD',
                    total90d: 30,
                    recent14d: 0,
                    surroundingCases14d: 6,
                },
            ]),
        ).toHaveLength(1);

        expect(
            predictSlaRisks(
                [
                    {
                        entityType: 'REPORT_RS',
                        entityId: 'r-1',
                        reportNumber: 'RS-001',
                        program: 'DBD',
                        institutionId: 'pkm-1',
                        institutionName: 'PKM 1',
                        kelurahan: 'Kejaksan',
                        stage: 'ACCEPT_24H',
                        startedAt: new Date(now.getTime() - 20 * 3_600_000),
                        activeQueueCount: 5,
                        medianResponseHours30d: 18,
                    },
                ],
                now,
            ),
        ).toHaveLength(1);

        expect(
            detectMultiHazardZones([
                {
                    kelurahan: 'Harjamukti',
                    kecamatan: 'Harjamukti',
                    institutionId: 'pkm-h',
                    latestAbj: 82,
                    dbdCases30d: 5,
                    dbdCasesPrev30d: 2,
                    leptoCases30d: 2,
                },
            ]),
        ).toHaveLength(1);

        expect(
            detectFoggingRebounds(
                [
                    {
                        foggingCycleId: 'fg-1',
                        reportRSId: 'r-base',
                        kelurahan: 'Kesambi',
                        institutionId: 'pkm-1',
                        executedAt: new Date(now.getTime() - 25 * 86_400_000),
                        latitude: -6.71,
                        longitude: 108.56,
                        latestAbj: 84,
                    },
                ],
                [
                    {
                        id: 'r-new',
                        kelurahan: 'Kesambi',
                        createdAt: new Date(now.getTime() - 5 * 86_400_000),
                        latitude: -6.7105,
                        longitude: 108.56,
                    },
                ],
                now,
            ),
        ).toHaveLength(1);

        expect(
            predictVarDropouts(
                [
                    {
                        ghprReportId: 'g-1',
                        reportNumber: 'GHPR-001',
                        institutionId: 'pkm-1',
                        kelurahan: 'Kejaksan',
                        exposureCategory: 'KATEGORI_3',
                        isHighRiskWound: true,
                        doseLabel: 'H7',
                        scheduledDate: new Date(now.getTime() - 2 * 86_400_000),
                        previousDoseLateDays: 2,
                        hasH1Confirmation: false,
                        isCrossBorder: true,
                    },
                ],
                now,
            ),
        ).toHaveLength(1);

        expect(
            detectCrossBorderSurges([
                { originCity: 'Kab. Cirebon', program: 'DBD', kelurahan: 'Kejaksan' },
                { originCity: 'Kab. Cirebon', program: 'DBD', kelurahan: 'Kejaksan' },
                { originCity: 'Kab. Cirebon', program: 'DBD', kelurahan: 'Kesambi' },
            ]),
        ).toHaveLength(1);

        const dq = detectFieldDataQualityAnomalies({
            abjSurveys30d: [
                { id: 'abj-1', kelurahan: 'Kejaksan', institutionId: 'pkm-1', abj: 100 },
            ],
            highRiskKelurahanNames: new Set(['kejaksan']),
            geolocatedRecords: [1, 2, 3, 4].map((i) => ({
                entityType: 'REPORT_RS' as const,
                entityId: `r-${i}`,
                kelurahan: 'Kejaksan',
                institutionId: 'pkm-1',
                latitude: -6.71234,
                longitude: 108.56789,
            })),
        });
        expect(dq.some((d) => d.kind === 'ABJ_CONTRADICTION')).toBe(true);
        expect(dq.some((d) => d.kind === 'DUPLICATE_GPS')).toBe(true);
    });
});
