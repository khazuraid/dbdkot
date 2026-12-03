import { describe, expect, it } from 'vitest';
import { abjSurveyInputSchema, abjVerifySchema } from '../domain/abj-contracts';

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
});
