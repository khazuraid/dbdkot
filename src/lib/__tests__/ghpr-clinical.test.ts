import { describe, expect, it } from 'vitest';
import {
    evaluateGhprClinicalGuidance,
    generateVarScheduleSlots,
    getKemenkesAgeGroup,
    isAnatomyHighRisk,
} from '../domain/ghpr-labels';

describe('GHPR Kemenkes RI clinical logic & VAR schedule generator', () => {
    it('classifies high-risk anatomy zones and <15 age group per Kemenkes', () => {
        expect(isAnatomyHighRisk(['KEPALA_MUKA'])).toBe(true);
        expect(isAnatomyHighRisk(['TANGAN_JARI'])).toBe(true);
        expect(isAnatomyHighRisk(['BADAN_PUNGGUNG'])).toBe(false);
        expect(getKemenkesAgeGroup(14)).toBe('UNDER_15');
        expect(getKemenkesAgeGroup(15)).toBe('AGE_15_PLUS');
    });

    it('evaluates exposure categories and re-exposure intervals accurately', () => {
        const kat1 = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_1',
            isHighRiskWound: false,
            woundBodyAreas: [],
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
        });
        expect(kat1.varRecommendation).toBe('NONE');
        expect(kat1.sarIndicated).toBe(false);

        const kat3 = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: true,
            woundBodyAreas: ['KEPALA_MUKA'],
            deferralAnimalHealthyOwned: true,
            deferralObservable14d: true,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
        });
        expect(kat3.varRecommendation).toBe('FULL_VAR_AND_SAR');
        expect(kat3.sarIndicated).toBe(true);
        expect(kat3.canConsiderDeferral).toBe(false);

        const kat2Defer = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_2',
            isHighRiskWound: false,
            woundBodyAreas: ['TUNGKAI_PAHA'],
            deferralAnimalHealthyOwned: true,
            deferralObservable14d: true,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
        });
        expect(kat2Defer.canConsiderDeferral).toBe(true);
        expect(kat2Defer.varRecommendation).toBe('FULL_VAR');

        const reExpLt3 = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: true,
            woundBodyAreas: ['TANGAN_JARI'],
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'PERNAH_LENGKAP',
            previousExposureInterval: 'LESS_THAN_3M',
        });
        expect(reExpLt3.varRecommendation).toBe('NONE');

        const reExp3to12 = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: true,
            woundBodyAreas: ['TANGAN_JARI'],
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'PERNAH',
            pepStatus: 'BELUM_PERNAH',
            previousExposureInterval: 'BETWEEN_3M_12M',
        });
        expect(reExp3to12.varRecommendation).toBe('BOOSTER');
        expect(reExp3to12.sarIndicated).toBe(false);
    });

    it('generates Zagreb 2-1-1 default and Essen 5 schedule slots cleanly', () => {
        const day0 = new Date('2026-12-14T08:00:00.000Z');

        const zagreb = generateVarScheduleSlots(day0, 'ZAGREB_211', true, 'VAR');
        expect(zagreb).toHaveLength(5);
        expect(zagreb.find((s) => s.dayLabel === 'H0')?.doseCount).toBe(2);
        expect(zagreb.find((s) => s.dayLabel === 'H0')?.status).toBe('SCHEDULED');
        expect(zagreb.find((s) => s.dayLabel === 'H3')?.status).toBe('NOT_REQUIRED');
        expect(zagreb.find((s) => s.dayLabel === 'H7')?.status).toBe('SCHEDULED');
        expect(zagreb.find((s) => s.dayLabel === 'H14')?.status).toBe('NOT_REQUIRED');
        expect(zagreb.find((s) => s.dayLabel === 'H21_28')?.dayNumber).toBe(21);
        expect(zagreb.find((s) => s.dayLabel === 'H21_28')?.status).toBe('SCHEDULED');

        const essen = generateVarScheduleSlots(day0, 'ESSEN_5', true, 'VAR');
        expect(essen.every((s) => s.status === 'SCHEDULED')).toBe(true);
        expect(essen.find((s) => s.dayLabel === 'H21_28')?.dayNumber).toBe(28);
    });
});
