import { describe, expect, it } from 'vitest';
import {
    classifyGhprOfficialAgeBucket,
    classifyGhprOfficialTableMembership,
    classifyGhprStratification,
    computeGhprComplianceScore,
    extractGhprOfficialMetricsCells,
    createEmptyGhprMetrics,
    summarizeGhprVarDoses,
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

    it('maps ages accurately into all 7 official Kemenkes age brackets', () => {
        expect(classifyGhprOfficialAgeBucket(0)).toBe('u5');
        expect(classifyGhprOfficialAgeBucket(4)).toBe('u5');
        expect(classifyGhprOfficialAgeBucket(5)).toBe('a5_9');
        expect(classifyGhprOfficialAgeBucket(9)).toBe('a5_9');
        expect(classifyGhprOfficialAgeBucket(10)).toBe('a10_14');
        expect(classifyGhprOfficialAgeBucket(14)).toBe('a10_14');
        expect(classifyGhprOfficialAgeBucket(15)).toBe('a15_19');
        expect(classifyGhprOfficialAgeBucket(19)).toBe('a15_19');
        expect(classifyGhprOfficialAgeBucket(20)).toBe('a20_45');
        expect(classifyGhprOfficialAgeBucket(45)).toBe('a20_45');
        expect(classifyGhprOfficialAgeBucket(46)).toBe('a46_64');
        expect(classifyGhprOfficialAgeBucket(64)).toBe('a46_64');
        expect(classifyGhprOfficialAgeBucket(65)).toBe('over64');
    });

    it('extracts exactly 33 numeric cells for columns 3..35 of the official table', () => {
        const empty = createEmptyGhprMetrics();
        expect(extractGhprOfficialMetricsCells(empty)).toHaveLength(33);
    });

    it('summarizes VAR 1 (2 doses), VAR 2, VAR 3 and follow-up facilities across regimens', () => {
        const zagreb = summarizeGhprVarDoses(
            [
                {
                    dayLabel: 'H0',
                    dayNumber: 0,
                    doseCount: 2,
                    status: 'COMPLETED',
                    administeredInstitutionId: 'pkm-a',
                },
                {
                    dayLabel: 'H7',
                    dayNumber: 7,
                    doseCount: 1,
                    status: 'COMPLETED',
                    administeredInstitutionId: 'pkm-b',
                },
                {
                    dayLabel: 'H21_28',
                    dayNumber: 21,
                    doseCount: 1,
                    status: 'SCHEDULED',
                    administeredInstitutionId: null,
                },
            ],
            { varGiven: true, varRegimen: 'ZAGREB_211' },
        );
        expect(zagreb.var1Dose1).toBe(true);
        expect(zagreb.var1Dose2).toBe(true);
        expect(zagreb.var2).toBe(true);
        expect(zagreb.var3).toBe(false);
        expect(zagreb.hasFollowUpCompleted).toBe(true);
        expect(zagreb.followUpInstitutionIds).toEqual(['pkm-b']);

        const essen = summarizeGhprVarDoses(
            [
                {
                    dayLabel: 'H0',
                    dayNumber: 0,
                    doseCount: 1,
                    status: 'COMPLETED',
                    administeredInstitutionId: 'rs-1',
                },
                {
                    dayLabel: 'H3',
                    dayNumber: 3,
                    doseCount: 1,
                    status: 'COMPLETED',
                    administeredInstitutionId: 'pkm-a',
                },
                {
                    dayLabel: 'H14',
                    dayNumber: 14,
                    doseCount: 1,
                    status: 'COMPLETED',
                    administeredInstitutionId: 'pkm-a',
                },
            ],
            { varGiven: true, varRegimen: 'ESSEN_5' },
        );
        expect(essen.var1Dose1).toBe(true);
        expect(essen.var1Dose2).toBe(false);
        expect(essen.var2).toBe(true);
        expect(essen.var3).toBe(true);

        const fallback = summarizeGhprVarDoses([], {
            varGiven: true,
            varRegimen: 'ZAGREB_211',
        });
        expect(fallback.var1Dose1).toBe(true);
        expect(fallback.var1Dose2).toBe(true);
        expect(fallback.var2).toBe(false);
        expect(fallback.hasFollowUpCompleted).toBe(false);
    });

    it('classifies Tabel 1, Tabel 2, and Tabel 3 membership for Dinkes, Puskesmas, and RS', () => {
        // Case A: Cross-border patient first served at PKM-A, followed up at PKM-A, lives outside city (no assignedPuskesmasId)
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-a',
                sourceInstitutionId: 'pkm-a',
                institutionId: 'pkm-a',
                assignedPuskesmasId: null,
                rabiesCenterInstitutionId: null,
                hasFollowUpCompleted: true,
                stoppedHealthy: false,
                followUpInstitutionIds: ['pkm-a'],
            }),
        ).toEqual({ tabel1: true, tabel2: true, tabel3: false });

        // Case B: Patient lives in PKM-A wilayah kerja, first served at RS-1, followed up at RC-B
        // -> From PKM-A perspective: NOT first served at PKM-A, NOT followed up at PKM-A, YES wilayah kerja PKM-A (Tabel 3 only!)
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-a',
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: 'rc-b',
                hasFollowUpCompleted: true,
                stoppedHealthy: false,
                followUpInstitutionIds: ['rc-b'],
            }),
        ).toEqual({ tabel1: false, tabel2: false, tabel3: true });

        // Same Case B from Dinkes perspective without scope filter: in Tabel 1, Tabel 2, and Tabel 3
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'DINKES',
                actorInstitutionId: null,
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: 'rc-b',
                hasFollowUpCompleted: true,
                stoppedHealthy: false,
                followUpInstitutionIds: ['rc-b'],
            }),
        ).toEqual({ tabel1: true, tabel2: true, tabel3: true });

        // From RS-1 perspective for Case B: first served at RS-1 (Tabel 1), follow-up at RC-B (not Tabel 2), has PKM wilayah kerja (Tabel 3)
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: 'rc-b',
                hasFollowUpCompleted: true,
                stoppedHealthy: false,
                followUpInstitutionIds: ['rc-b'],
            }),
        ).toEqual({ tabel1: true, tabel2: false, tabel3: true });
    });

    it('keeps a case out of Tabel 2 when it was only referred, not yet given follow-up care', () => {
        // Referral destination recorded, but the patient has only received dose 1
        // at the finding facility: no dose beyond H0, observation still running.
        // This used to land in "Tatalaksana Lanjutan" purely because the rabies
        // center field was filled.
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'DINKES',
                actorInstitutionId: null,
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: 'rc-b',
                hasFollowUpCompleted: false,
                stoppedHealthy: false,
                followUpInstitutionIds: [],
            }),
        ).toEqual({ tabel1: true, tabel2: false, tabel3: true });

        // Same case once a dose beyond day 0 is administered, now it belongs there.
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'DINKES',
                actorInstitutionId: null,
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: 'rc-b',
                hasFollowUpCompleted: true,
                stoppedHealthy: false,
                followUpInstitutionIds: ['rc-b'],
            }),
        ).toEqual({ tabel1: true, tabel2: true, tabel3: true });

        // Stopped observation also counts as follow-up care.
        expect(
            classifyGhprOfficialTableMembership({
                actorRole: 'DINKES',
                actorInstitutionId: null,
                sourceInstitutionId: 'rs-1',
                institutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-a',
                rabiesCenterInstitutionId: null,
                hasFollowUpCompleted: false,
                stoppedHealthy: true,
                followUpInstitutionIds: [],
            }),
        ).toEqual({ tabel1: true, tabel2: true, tabel3: true });
    });
});
