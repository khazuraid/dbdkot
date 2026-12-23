import { describe, expect, it } from 'vitest';
import { answerLocalQa } from '../ai/local-qa';
import { generateExecutiveSummary } from '../ai/nlg-summary';
import { buildAllRolePriorities } from '../ai/priority-actions';
import { computeEndemicChannelSeries } from '../ai/trend-forecast';
import type { AiRadarSnapshot } from '../ai/types';

function makeSampleSnapshot(): AiRadarSnapshot {
    const now = new Date('2026-12-23T00:00:00Z');
    const ch = computeEndemicChannelSeries({
        program: 'DBD',
        historyRows: [],
        recentWeeklyCounts: [1, 2, 2, 3, 4, 5],
        now,
    });
    const base: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'> = {
        version: 1,
        generatedAt: now.toISOString(),
        sweepDurationMs: 18,
        cityStatus: 'SIAGA',
        activeAlertCount: 3,
        criticalAlertCount: 1,
        kelurahanRisks: [
            {
                kelurahan: 'Harjamukti',
                kecamatan: 'Harjamukti',
                puskesmasId: 'pkm-h',
                program: 'DBD',
                score: 82,
                category: 'CRITICAL',
                cases14d: 7,
                latestAbj: 81,
                activeClusterCount: 1,
                severeCases14d: 1,
                overdueSlaCount: 1,
                ears: {
                    current: 5,
                    baselineMean: 1.5,
                    baselineStdDev: 0.6,
                    c1Threshold: 3,
                    c2Threshold: 3,
                    c3Value: 2.5,
                    c3Threshold: 2,
                    zScore: 5.8,
                    level: 'KLB_CANDIDATE',
                    triggeredBy: ['C1', 'C2', 'C3'],
                },
                factors: [],
            },
        ],
        endemicChannels: { DBD: ch, GHPR: ch, PAGHBTB: ch, LEPTO: ch },
        clusters: [
            {
                clusterId: 'AI-GHPR-1',
                program: 'GHPR',
                radiusMeters: 500,
                windowDays: 30,
                caseCount: 3,
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                institutionId: 'pkm-k',
                centerLat: -6.71,
                centerLng: 108.56,
                severity: 'CRITICAL',
                firstCaseAt: now.toISOString(),
                lastCaseAt: now.toISOString(),
                reportIds: ['1', '2', '3'],
            },
        ],
        stockForecasts: [
            {
                institutionId: 'pkm-h',
                institutionName: 'Puskesmas Harjamukti',
                productType: 'VAR',
                currentStock: 3,
                minimumStock: 5,
                dailyBurnRate: 1,
                daysOfSupply: 3,
                riskLevel: 'CRITICAL',
                expiringSoonCount: 0,
                expiringSoonQty: 0,
                nearestExpiryDate: null,
            },
        ],
        stockReallocations: [],
        vectorLogistics: {
            items: [],
            lowItemsCount: 1,
            foggerReadyCount: 2,
            estimatedMonthlyAbateKg: 4,
            estimatedMonthlyInsecticideLiter: 10,
            estimatedNextMonthBudgetIdr: 3_000_000,
            projectedDbdCases30d: 18,
            summary: '1 item logistik vektor perlu pengadaan segera.',
        },
        silentFacilities: [],
        slaRisks: [],
        multiHazards: [],
        foggingRebounds: [],
        varDropouts: [],
        crossBorderSurges: [],
        containerIntel: [
            {
                kelurahan: 'Harjamukti',
                kecamatan: 'Harjamukti',
                institutionId: 'pkm-h',
                surveyCount: 2,
                topContainers: [
                    {
                        type: 'bak_mandi',
                        label: 'Bak Mandi',
                        positiveCount: 8,
                        location: 'INDOOR',
                        sharePercent: 60,
                    },
                ],
                psnAdvice: 'Kuras bak mandi minimal seminggu sekali.',
            },
        ],
        dataQualityFindings: [],
        inputErrorFindings: [
            {
                entityType: 'REPORT_RS',
                entityId: 'err-1',
                reportNumber: 'RS-20261220-0010',
                program: 'DBD',
                institutionId: 'rs-1',
                kelurahan: 'Harjamukti',
                severity: 'HIGH',
                errorCodes: ['UNIT_PLATELET_THOUSANDS'],
                fields: ['plateletCount'],
                summary: 'Trombosit tampak dalam ribuan.',
                createdAt: now.toISOString(),
                editPath: '/laporan/err-1/edit',
            },
        ],
        facilityQualityScores: [
            {
                institutionId: 'rs-1',
                institutionName: 'RS Umum',
                totalReports90d: 10,
                errorCount: 3,
                wrongDataRejections: 1,
                score: 52,
            },
        ],
        autoRoutingSuggestions: [],
        securityAnomalies: [
            {
                id: 'SEC-1',
                kind: 'OFF_HOURS_BULK_PII',
                severity: 'CRITICAL',
                title: 'Akses PII massal',
                detail: '65 akses luar jam kerja.',
                count: 65,
                detectedAt: now.toISOString(),
            },
        ],
        webhookHealth: {
            healthy: true,
            sessionStatus: 'ready',
            lastEventAt: null,
            lastAckAt: null,
            warnings: [],
        },
    };
    const executiveSummary = generateExecutiveSummary(base);
    const withSummary = { ...base, executiveSummary };
    return {
        ...withSummary,
        rolePriorities: buildAllRolePriorities(withSummary),
    };
}

describe('AI NLG Summary, Local QA & Role Priority Actions', () => {
    it('generates formal zero-PII Indonesian executive briefing', () => {
        const snap = makeSampleSnapshot();
        expect(snap.executiveSummary.cityStatus).toBe('KLB / KRITIS');
        expect(snap.executiveSummary.waBriefingText).toContain('Harjamukti');
        expect(snap.executiveSummary.waBriefingText).toContain('0 PII');
    });

    it('routes Indonesian questions accurately and enforces Super Admin isolation on security anomalies', () => {
        const snap = makeSampleSnapshot();
        expect(answerLocalQa('Kelurahan mana paling rawan DBD?', snap).intent).toBe('TOP_RISK');
        expect(answerLocalQa('Bagaimana proyeksi tren DBD minggu depan?', snap).intent).toBe('TREND_FORECAST');
        expect(answerLocalQa('Stok VAR atau abate mana mau habis?', snap).intent).toBe('STOCK_AND_LOGISTICS');
        expect(answerLocalQa('Sarang jentik di Harjamukti apa?', snap).intent).toBe('CONTAINER_BREEDING');
        expect(answerLocalQa('Ada laporan yang salah input?', snap).intent).toBe('INPUT_ERROR');
        expect(answerLocalQa('Faskes mana paling banyak salah input?', snap).intent).toBe('FACILITY_QUALITY');
        expect(answerLocalQa('Ada klaster rabies bulan ini?', snap).intent).toBe('CLUSTERS');

        // Security anomaly blocked for non-Super Admin
        expect(
            answerLocalQa('Ada anomali akses PII atau keamanan?', snap, {
                isSuperAdmin: false,
            }).intent,
        ).toBe('SECURITY_RESTRICTED');
        expect(
            answerLocalQa('Ada anomali akses PII atau keamanan?', snap, {
                isSuperAdmin: true,
            }).intent,
        ).toBe('SECURITY_ANOMALY');
    });

    it('isolates SECURITY_ANOMALY priority action exclusively to SUPER_ADMIN', () => {
        const snap = makeSampleSnapshot();
        expect(
            snap.rolePriorities.SUPER_ADMIN.some(
                (p) => p.category === 'SECURITY_ANOMALY',
            ),
        ).toBe(true);
        expect(
            snap.rolePriorities.DINKES.some(
                (p) => p.category === 'SECURITY_ANOMALY',
            ),
        ).toBe(false);
        expect(
            snap.rolePriorities.PUSKESMAS.some(
                (p) => p.category === 'SECURITY_ANOMALY',
            ),
        ).toBe(false);
        expect(
            snap.rolePriorities.DKPPP.some((p) => p.program === 'GHPR'),
        ).toBe(true);
    });
});
