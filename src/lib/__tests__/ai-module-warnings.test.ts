import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({
    getDb: () => ({}),
}));

import { answerLocalQa } from '@/lib/ai/local-qa';
import { buildModuleAiWarnings } from '@/lib/ai/module-warnings';
import type { AiRadarSnapshot } from '@/lib/ai/types';
import { filterSnapshotForActor } from '@/lib/domain/ai-radar';

const RS_A = '11111111-1111-1111-1111-111111111111';
const RS_B = '22222222-2222-2222-2222-222222222222';
const PKM_X = '33333333-3333-3333-3333-333333333333';
const PKM_Y = '44444444-4444-4444-4444-444444444444';

function makeEmptyChannel(program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO') {
    return {
        program,
        currentEpiWeek: 50,
        currentCount: 0,
        endemicZone: 'NORMAL' as const,
        direction: 'STABIL' as const,
        weeks: [],
        forecastWeeks: [],
        projectedTotal30d: 0,
    };
}

function makeTestSnapshot(): AiRadarSnapshot {
    return {
        version: 1,
        generatedAt: '2026-12-23T12:00:00.000Z',
        sweepDurationMs: 12,
        cityStatus: 'SIAGA',
        activeAlertCount: 5,
        criticalAlertCount: 1,
        puskesmasKelurahanMap: {
            [PKM_X]: ['sukapura'],
            [PKM_Y]: ['kesambi'],
        },
        kelurahanRisks: [
            {
                kelurahan: 'Sukapura',
                kecamatan: 'Kejaksan',
                puskesmasId: PKM_X,
                program: 'DBD',
                score: 82,
                category: 'HIGH',
                cases14d: 5,
                latestAbj: 88,
                activeClusterCount: 1,
                severeCases14d: 1,
                overdueSlaCount: 1,
                ears: {
                    current: 5,
                    baselineMean: 2,
                    baselineStdDev: 1,
                    c1Threshold: 4,
                    c2Threshold: 4,
                    c3Value: 5,
                    c3Threshold: 4,
                    zScore: 2.1,
                    level: 'ALERT',
                    triggeredBy: ['C1', 'C2'],
                },
                factors: [],
            },
            {
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                puskesmasId: PKM_Y,
                program: 'DBD',
                score: 65,
                category: 'MEDIUM',
                cases14d: 2,
                latestAbj: 92,
                activeClusterCount: 0,
                severeCases14d: 0,
                overdueSlaCount: 0,
                ears: {
                    current: 2,
                    baselineMean: 1.5,
                    baselineStdDev: 0.5,
                    c1Threshold: 3,
                    c2Threshold: 3,
                    c3Value: 2,
                    c3Threshold: 3,
                    zScore: 0.4,
                    level: 'NORMAL',
                    triggeredBy: [],
                },
                factors: [],
            },
        ],
        endemicChannels: {
            DBD: makeEmptyChannel('DBD'),
            GHPR: makeEmptyChannel('GHPR'),
            PAGHBTB: makeEmptyChannel('PAGHBTB'),
            LEPTO: makeEmptyChannel('LEPTO'),
        },
        clusters: [
            {
                clusterId: 'cl-x',
                program: 'DBD',
                radiusMeters: 100,
                windowDays: 14,
                caseCount: 3,
                kelurahan: 'Sukapura',
                kecamatan: 'Kejaksan',
                institutionId: PKM_X,
                centerLat: -6.71,
                centerLng: 108.55,
                severity: 'CRITICAL',
                firstCaseAt: '2026-12-10T00:00:00.000Z',
                lastCaseAt: '2026-12-20T00:00:00.000Z',
                reportIds: ['dbd-rs-a-sukapura', 'dbd-rs-b-sukapura'],
            },
            {
                clusterId: 'cl-y',
                program: 'GHPR',
                radiusMeters: 250,
                windowDays: 30,
                caseCount: 2,
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                institutionId: PKM_Y,
                centerLat: -6.72,
                centerLng: 108.56,
                severity: 'HIGH',
                firstCaseAt: '2026-12-10T00:00:00.000Z',
                lastCaseAt: '2026-12-20T00:00:00.000Z',
                reportIds: ['ghpr-pkm-y'],
            },
        ],
        stockForecasts: [],
        stockReallocations: [],
        vectorLogistics: {
            items: [],
            lowItemsCount: 0,
            foggerReadyCount: 0,
            estimatedMonthlyAbateKg: 0,
            estimatedMonthlyInsecticideLiter: 0,
            estimatedNextMonthBudgetIdr: 0,
            projectedDbdCases30d: 0,
            summary: 'Aman',
        },
        silentFacilities: [],
        slaRisks: [
            {
                entityType: 'REPORT_RS',
                entityId: 'dbd-rs-a-sukapura',
                reportNumber: 'RS-A-001',
                program: 'DBD',
                institutionId: PKM_X,
                reporterInstitutionId: RS_A,
                institutionName: 'Puskesmas Jalan Kembang',
                kelurahan: 'Sukapura',
                stage: 'ACCEPT_24H',
                elapsedHours: 20,
                limitHours: 24,
                predictedTotalHours: 26,
                remainingHours: 4,
                severity: 'HIGH',
                reason: 'Sisa 4 jam',
            },
            {
                entityType: 'REPORT_RS',
                entityId: 'dbd-rs-b-outside',
                reportNumber: 'RS-B-002',
                program: 'DBD',
                institutionId: PKM_X,
                reporterInstitutionId: RS_B,
                institutionName: 'Puskesmas Jalan Kembang',
                kelurahan: 'Kesambi',
                stage: 'ACCEPT_24H',
                elapsedHours: 21,
                limitHours: 24,
                predictedTotalHours: 27,
                remainingHours: 3,
                severity: 'HIGH',
                reason: 'Sisa 3 jam (luar wilayah PKM_X)',
            },
        ],
        multiHazards: [],
        foggingRebounds: [],
        varDropouts: [
            {
                ghprReportId: 'ghpr-rs-a',
                reportNumber: 'GHPR-A-001',
                institutionId: PKM_X,
                reporterInstitutionId: RS_A,
                assignedPuskesmasId: PKM_X,
                kelurahan: 'Sukapura',
                exposureCategory: 'KATEGORI_3',
                nextDoseLabel: 'H7',
                scheduledDate: '2026-12-20T00:00:00.000Z',
                riskScore: 75,
                severity: 'HIGH',
                reasons: ['Terlambat 3 hari'],
            },
            {
                ghprReportId: 'ghpr-pkm-y',
                reportNumber: 'GHPR-Y-002',
                institutionId: PKM_Y,
                reporterInstitutionId: PKM_Y,
                assignedPuskesmasId: PKM_Y,
                kelurahan: 'Kesambi',
                exposureCategory: 'KATEGORI_2',
                nextDoseLabel: 'H21',
                scheduledDate: '2026-12-20T00:00:00.000Z',
                riskScore: 60,
                severity: 'MEDIUM',
                reasons: ['Belum konfirmasi'],
            },
        ],
        crossBorderSurges: [],
        containerIntel: [],
        dataQualityFindings: [],
        inputErrorFindings: [
            {
                entityType: 'REPORT_RS',
                entityId: 'dbd-rs-a-sukapura',
                reportNumber: 'RS-A-001',
                program: 'DBD',
                institutionId: RS_A,
                assignedPuskesmasId: PKM_X,
                kelurahan: 'Sukapura',
                severity: 'HIGH',
                errorCodes: ['DBD_PLATELET_THOUSANDS'],
                fields: ['plateletCount'],
                summary: 'Trombosit tampak satuan ribuan.',
                createdAt: '2026-12-22T00:00:00.000Z',
                editPath: '/laporan/dbd-rs-a-sukapura/edit',
            },
            {
                entityType: 'REPORT_RS',
                entityId: 'dbd-rs-b-kesambi',
                reportNumber: 'RS-B-003',
                program: 'DBD',
                institutionId: RS_B,
                assignedPuskesmasId: PKM_Y,
                kelurahan: 'Kesambi',
                severity: 'HIGH',
                errorCodes: ['DBD_CHRONOLOGY'],
                fields: ['admissionDate'],
                summary: 'Kronologi terbalik.',
                createdAt: '2026-12-22T00:00:00.000Z',
                editPath: '/laporan/dbd-rs-b-kesambi/edit',
            },
            {
                entityType: 'REPORT_RS',
                entityId: 'dbd-rs-b-outside',
                reportNumber: 'RS-B-002',
                program: 'DBD',
                institutionId: RS_B,
                assignedPuskesmasId: PKM_X,
                kelurahan: 'Kesambi',
                severity: 'MEDIUM',
                errorCodes: ['DBD_RT_INVALID'],
                fields: ['rt'],
                summary: 'RT tidak sesuai master (luar wilayah PKM_X).',
                createdAt: '2026-12-22T00:00:00.000Z',
                editPath: '/laporan/dbd-rs-b-outside/edit',
            },
            {
                entityType: 'GHPR_REPORT',
                entityId: 'ghpr-rs-a',
                reportNumber: 'GHPR-A-001',
                program: 'GHPR',
                institutionId: RS_A,
                assignedPuskesmasId: PKM_X,
                kelurahan: 'Sukapura',
                severity: 'HIGH',
                errorCodes: ['GHPR_SAR_DOSE'],
                fields: ['sarDose'],
                summary: 'Dosis SAR kosong.',
                createdAt: '2026-12-22T00:00:00.000Z',
                editPath: '/ghpr/ghpr-rs-a/edit',
            },
        ],
        facilityQualityScores: [],
        autoRoutingSuggestions: [
            {
                reportId: 'dbd-rs-b-kesambi',
                reportNumber: 'RS-B-003',
                program: 'DBD',
                currentKelurahan: 'Kesambi',
                currentPuskesmasId: null,
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                puskesmasId: PKM_Y,
                puskesmasName: 'Puskesmas Kesambi',
                confidencePercent: 95,
                reasons: ['Reverse Polygon'],
            },
        ],
        securityAnomalies: [
            {
                id: 'sec-1',
                kind: 'OFF_HOURS_BULK_PII',
                severity: 'CRITICAL',
                title: 'Akses PII di luar jam kerja',
                detail: '50 akses',
                count: 50,
                detectedAt: '2026-12-23T01:00:00.000Z',
            },
        ],
        webhookHealth: {
            healthy: true,
            sessionStatus: 'CONNECTED',
            lastEventAt: null,
            lastAckAt: null,
            warnings: [],
        },
        executiveSummary: {
            cityStatus: 'SIAGA',
            headline: 'Siaga',
            paragraphs: [],
            recommendations24to72h: [],
            waBriefingText: 'Siaga',
        },
        rolePriorities: {
            SUPER_ADMIN: [],
            DINKES: [],
            DINKES_LINSEK: [],
            DKPPP: [],
            PUSKESMAS: [],
            RUMAH_SAKIT: [],
        },
    };
}

describe('filterSnapshotForActor strict tenant/wilayah/reporter isolation', () => {
    it('isolates RUMAH_SAKIT strictly to its own reported cases with zero wilayah/cluster leaks', () => {
        const snap = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'RUMAH_SAKIT',
            roleProfile: undefined,
            roleProfiles: undefined,
            institutionId: RS_A,
        });

        expect(snap.inputErrorFindings.map((e) => e.reportNumber)).toEqual([
            'RS-A-001',
            'GHPR-A-001',
        ]);
        expect(snap.slaRisks.map((s) => s.reportNumber)).toEqual(['RS-A-001']);
        expect(snap.varDropouts.map((v) => v.reportNumber)).toEqual([
            'GHPR-A-001',
        ]);
        expect(snap.kelurahanRisks).toEqual([]);
        expect(snap.clusters).toEqual([]);
        expect(snap.autoRoutingSuggestions).toEqual([]);
        expect(snap.securityAnomalies).toEqual([]);
    });

    it('isolates PUSKESMAS by institution AND kelurahan coverage list', () => {
        const snap = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'PUSKESMAS',
            roleProfile: undefined,
            roleProfiles: undefined,
            institutionId: PKM_X,
        });

        // Sukapura is in PKM_X coverage; Kesambi is NOT even though assignedPuskesmasId === PKM_X
        expect(snap.inputErrorFindings.map((e) => e.reportNumber)).toEqual([
            'RS-A-001',
            'GHPR-A-001',
        ]);
        expect(snap.slaRisks.map((s) => s.reportNumber)).toEqual(['RS-A-001']);
        expect(snap.kelurahanRisks.map((k) => k.kelurahan)).toEqual([
            'Sukapura',
        ]);
        expect(snap.clusters.map((c) => c.clusterId)).toEqual(['cl-x']);
        expect(snap.varDropouts.map((v) => v.reportNumber)).toEqual([
            'GHPR-A-001',
        ]);
        expect(snap.autoRoutingSuggestions).toEqual([]);
        expect(snap.securityAnomalies).toEqual([]);
    });

    it('hides security anomalies from DINKES but shows them to SUPER_ADMIN', () => {
        const dinkes = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'DINKES',
            roleProfile: 'DINKES',
            roleProfiles: ['DINKES'],
            institutionId: null,
        });
        expect(dinkes.securityAnomalies).toEqual([]);
        expect(dinkes.inputErrorFindings.length).toBe(4);

        const superAdmin = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'ADMIN',
            roleProfile: 'SUPER_ADMIN',
            roleProfiles: ['SUPER_ADMIN'],
            institutionId: null,
        });
        expect(superAdmin.securityAnomalies.length).toBe(1);
    });

    it('gates program findings by actor permissions', () => {
        const dbdOnly = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'DINKES',
            roleProfile: 'DINKES',
            roleProfiles: ['DINKES'],
            institutionId: null,
            permissions: ['dbd:view'],
        });
        expect(
            dbdOnly.inputErrorFindings.every((e) => e.program === 'DBD'),
        ).toBe(true);
        expect(dbdOnly.varDropouts).toEqual([]);
        expect(dbdOnly.clusters.every((c) => c.program === 'DBD')).toBe(true);
    });
});

describe('buildModuleAiWarnings double-lock & link safety', () => {
    it('only attaches warnings to IDs in visibleRowIds and respects canEdit', () => {
        const snap = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'PUSKESMAS',
            roleProfile: undefined,
            roleProfiles: undefined,
            institutionId: PKM_X,
        });

        const readOnly = buildModuleAiWarnings({
            snapshot: snap,
            program: 'DBD',
            visibleRowIds: ['dbd-rs-a-sukapura'],
            canEdit: false,
        });
        expect(Object.keys(readOnly.warningsById)).toEqual([
            'dbd-rs-a-sukapura',
        ]);
        expect(
            readOnly.warningsById['dbd-rs-a-sukapura']?.find(
                (w) => w.kind === 'INPUT_ERROR',
            )?.href,
        ).toBe('/laporan/dbd-rs-a-sukapura');
        expect(readOnly.warningsById['dbd-rs-b-sukapura']).toBeUndefined();

        const editable = buildModuleAiWarnings({
            snapshot: snap,
            program: 'DBD',
            visibleRowIds: ['dbd-rs-a-sukapura'],
            canEdit: true,
        });
        expect(
            editable.warningsById['dbd-rs-a-sukapura']?.find(
                (w) => w.kind === 'INPUT_ERROR',
            )?.href,
        ).toBe('/laporan/dbd-rs-a-sukapura/edit');
    });
});

describe('answerLocalQa clickable items', () => {
    it('returns clickable items with edit/detail href respecting canEditPrograms', () => {
        const snap = filterSnapshotForActor(makeTestSnapshot(), {
            role: 'PUSKESMAS',
            roleProfile: undefined,
            roleProfiles: undefined,
            institutionId: PKM_X,
        });

        const errRes = answerLocalQa(
            'Ada laporan salah input?',
            snap,
            { canEditPrograms: { DBD: true, GHPR: false } },
        );
        expect(errRes.items?.length).toBe(2);
        expect(errRes.items?.[0]?.href).toBe(
            '/laporan/dbd-rs-a-sukapura/edit',
        );
        expect(errRes.items?.[0]?.actionLabel).toBe('Perbaiki');
        expect(errRes.items?.[1]?.href).toBe('/ghpr/ghpr-rs-a');
        expect(errRes.items?.[1]?.actionLabel).toBe('Buka');

        const slaRes = answerLocalQa('Laporan mana risiko telat SLA?', snap);
        expect(slaRes.items?.[0]?.href).toBe('/laporan/dbd-rs-a-sukapura');

        const riskRes = answerLocalQa('Kelurahan mana paling rawan DBD?', snap);
        expect(riskRes.items?.[0]?.href).toBe('/laporan?search=Sukapura');
    });
});
