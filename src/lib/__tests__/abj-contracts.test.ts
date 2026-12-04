import { describe, expect, it } from 'vitest';
import { abjSurveyInputSchema, abjVerifySchema } from '../domain/abj-contracts';
import {
    ABJ_SUBTYPES_BY_CATEGORY,
    formatAbjLocationDetail,
    isNonResidentialCategory,
} from '../domain/abj-labels';

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('ABJ SILANTOR Zod contracts', () => {
    it('accepts valid REKAP survey and normalizes RT/RW', () => {
        const parsed = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            rw: '3',
            rt: '7',
            surveyDate: '2026-11-15',
            category: 'PJB_RUTIN',
            inputMode: 'REKAP',
            officerName: 'Budi Santoso',
            jumantikCount: 4,
            housesInspected: 50,
            housesPositive: 2,
            containersInsideInspected: 100,
            containersInsidePositive: 2,
            containersOutsideInspected: 20,
            containersOutsidePositive: 1,
        });
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(parsed.data.rw).toBe('003');
            expect(parsed.data.rt).toBe('007');
        }
    });

    it('rejects REKAP survey when housesPositive exceeds housesInspected', () => {
        const parsed = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            inputMode: 'REKAP',
            officerName: 'Siti Aminah',
            housesInspected: 10,
            housesPositive: 12,
        });
        expect(parsed.success).toBe(false);
    });

    it('rejects future survey dates', () => {
        const parsed = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2099-01-01',
            inputMode: 'REKAP',
            officerName: 'Siti Aminah',
            housesInspected: 10,
            housesPositive: 0,
        });
        expect(parsed.success).toBe(false);
    });

    it('requires at least one premise row in DETAIL mode', () => {
        const emptyDetail = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            inputMode: 'DETAIL',
            officerName: 'Petugas Lapangan',
            premises: [],
        });
        expect(emptyDetail.success).toBe(false);

        const validDetail = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            inputMode: 'DETAIL',
            officerName: 'Petugas Lapangan',
            premises: [
                {
                    buildingType: 'SEKOLAH',
                    ownerOrPlaceName: 'SDN 01 Kejaksan',
                    insideContainersInspected: 4,
                    insideContainersPositive: 0,
                    outsideContainersInspected: 2,
                    outsideContainersPositive: 1,
                },
            ],
        });
        expect(validDetail.success).toBe(true);
    });

    it('enforces mandatory revision notes when Dinkes rejects an ABJ survey', () => {
        expect(
            abjVerifySchema.safeParse({ decision: 'VERIFIED', notes: '' })
                .success,
        ).toBe(true);
        expect(
            abjVerifySchema.safeParse({ decision: 'REJECTED', notes: 'ok' })
                .success,
        ).toBe(false);
        expect(
            abjVerifySchema.safeParse({
                decision: 'REJECTED',
                notes: 'Jumlah kontainer tidak sesuai lampiran',
            }).success,
        ).toBe(true);
    });

    it('requires locationName for non-residential REKAP (TTU, PT, TPP) and allows multi-location DETAIL', () => {
        expect(isNonResidentialCategory('TTU')).toBe(true);
        expect(isNonResidentialCategory('PT')).toBe(true);
        expect(isNonResidentialCategory('TPP')).toBe(true);
        expect(isNonResidentialCategory('PJB_RUTIN')).toBe(false);
        expect(isNonResidentialCategory('G1R1J')).toBe(false);

        expect(ABJ_SUBTYPES_BY_CATEGORY.PT).toContain('PERUSAHAAN_PT');
        expect(ABJ_SUBTYPES_BY_CATEGORY.TPP).toContain('RESTORAN_RM');

        // REKAP PT without locationName must fail
        const missingName = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            category: 'PT',
            inputMode: 'REKAP',
            officerName: 'Petugas Kesling',
            housesInspected: 1,
            housesPositive: 0,
        });
        expect(missingName.success).toBe(false);

        // REKAP PT with locationName succeeds
        const validPt = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            category: 'PT',
            locationName: 'PT Indofood Cirebon',
            locationSubtype: 'PERUSAHAAN_PT',
            inputMode: 'REKAP',
            officerName: 'Petugas Kesling',
            housesInspected: 2,
            housesPositive: 0,
        });
        expect(validPt.success).toBe(true);

        // DETAIL TPP with empty header locationName succeeds when premises exist
        const validTppDetail = abjSurveyInputSchema.safeParse({
            kelurahanId: VALID_UUID,
            surveyDate: '2026-11-15',
            category: 'TPP',
            inputMode: 'DETAIL',
            officerName: 'Petugas Kesling',
            premises: [
                {
                    buildingType: 'RESTORAN_RM',
                    ownerOrPlaceName: 'RM Empal Gentong',
                    insideContainersInspected: 3,
                    insideContainersPositive: 0,
                    outsideContainersInspected: 1,
                    outsideContainersPositive: 0,
                },
            ],
        });
        expect(validTppDetail.success).toBe(true);

        // Non-residential location formatter omits RW/RT
        expect(
            formatAbjLocationDetail({
                category: 'PT',
                locationName: 'PT Maju Jaya',
                locationSubtype: 'PERUSAHAAN_PT',
                rw: '001',
                rt: '002',
            }),
        ).toBe('PT Maju Jaya (Perusahaan Swasta / PT)');
    });
});
