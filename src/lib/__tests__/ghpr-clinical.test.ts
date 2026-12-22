import { describe, expect, it } from 'vitest';
import {
    evaluateGhprClinicalGuidance,
    formatGhprExposureLabel,
    GHPR_EXPOSURE_OPTIONS,
    generateVarScheduleSlots,
    getGhprExposureOptionKey,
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

        const zagreb = generateVarScheduleSlots(
            day0,
            'ZAGREB_211',
            true,
            'VAR',
        );
        expect(zagreb).toHaveLength(5);
        expect(zagreb.find((s) => s.dayLabel === 'H0')?.doseCount).toBe(2);
        expect(zagreb.find((s) => s.dayLabel === 'H0')?.status).toBe(
            'SCHEDULED',
        );
        expect(zagreb.find((s) => s.dayLabel === 'H3')?.status).toBe(
            'NOT_REQUIRED',
        );
        expect(zagreb.find((s) => s.dayLabel === 'H7')?.status).toBe(
            'SCHEDULED',
        );
        expect(zagreb.find((s) => s.dayLabel === 'H14')?.status).toBe(
            'NOT_REQUIRED',
        );
        expect(zagreb.find((s) => s.dayLabel === 'H21_28')?.dayNumber).toBe(21);
        expect(zagreb.find((s) => s.dayLabel === 'H21_28')?.status).toBe(
            'SCHEDULED',
        );

        const essen = generateVarScheduleSlots(day0, 'ESSEN_5', true, 'VAR');
        expect(essen.every((s) => s.status === 'SCHEDULED')).toBe(true);
        expect(essen.find((s) => s.dayLabel === 'H21_28')?.dayNumber).toBe(28);
    });

    it('provides 4 explicit exposure options and distinguishes Kategori 3 risk levels', () => {
        expect(GHPR_EXPOSURE_OPTIONS.map((o) => o.label)).toEqual([
            'Kategori 1',
            'Kategori 2',
            'Kategori 3 Tidak Risiko Tinggi',
            'Kategori 3 Risiko Tinggi',
        ]);

        expect(getGhprExposureOptionKey('KATEGORI_1', false)).toBe(
            'KATEGORI_1',
        );
        expect(getGhprExposureOptionKey('KATEGORI_2', false)).toBe(
            'KATEGORI_2',
        );
        expect(getGhprExposureOptionKey('KATEGORI_3', false)).toBe(
            'KATEGORI_3_NON_HIGH_RISK',
        );
        expect(getGhprExposureOptionKey('KATEGORI_3', true)).toBe(
            'KATEGORI_3_HIGH_RISK',
        );

        expect(formatGhprExposureLabel('KATEGORI_1', false)).toBe('Kategori 1');
        expect(formatGhprExposureLabel('KATEGORI_2', false)).toBe('Kategori 2');
        expect(formatGhprExposureLabel('KATEGORI_3', false)).toBe(
            'Kategori 3 Tidak Risiko Tinggi',
        );
        expect(formatGhprExposureLabel('KATEGORI_3', true)).toBe(
            'Kategori 3 Risiko Tinggi',
        );

        const kat3NonHigh = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: false,
            woundBodyAreas: ['LENGAN_BAHU'],
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
        });
        expect(kat3NonHigh.varRecommendation).toBe('FULL_VAR_AND_SAR');
        expect(kat3NonHigh.sarIndicated).toBe(true);
        expect(kat3NonHigh.recommendedHighRisk).toBe(false);
        expect(kat3NonHigh.headline).toContain(
            'Kategori 3 Tidak Risiko Tinggi',
        );

        const kat3High = evaluateGhprClinicalGuidance({
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: true,
            woundBodyAreas: ['KEPALA_MUKA'],
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
        });
        expect(kat3High.varRecommendation).toBe('FULL_VAR_AND_SAR');
        expect(kat3High.sarIndicated).toBe(true);
        expect(kat3High.recommendedHighRisk).toBe(true);
        expect(kat3High.headline).toContain('Kategori 3 Risiko Tinggi');
    });
});
