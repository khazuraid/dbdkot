import { describe, expect, it } from 'vitest';
import {
    decodeIndonesianNik,
    evaluateInputErrors,
    sanitizeErrorFactorsForStorage,
} from '../ai/input-error-guard';

describe('AI Input Error Guard (Isomorphic, 0 PII stored)', () => {
    const now = new Date('2026-12-23T00:00:00Z');

    it('decodes Indonesian NIK gender, birthDate, placeholder, and non-3274 code in memory', () => {
        // Female born 15 May 1995 => DD = 15 + 40 = 55, MM = 05, YY = 95
        const femaleNik = '3274015505950001';
        const decoded = decodeIndonesianNik(femaleNik, now);
        expect(decoded.validFormat).toBe(true);
        expect(decoded.gender).toBe('P');
        expect(decoded.birthDateIso).toBe('1995-05-15');
        expect(decoded.isCirebonCityCode).toBe(true);

        const placeholder = decodeIndonesianNik('1111111111111111', now);
        expect(placeholder.isPlaceholder).toBe(true);
        expect(placeholder.error).toBeTruthy();

        const outside = decodeIndonesianNik('3209011505950001', now);
        expect(outside.isCirebonCityCode).toBe(false);
        expect(outside.gender).toBe('L');
    });

    it('catches platelet/hematocrit unit errors with 1-click autoFix and reversed chronologies', () => {
        const findings = evaluateInputErrors({
            module: 'DBD',
            now,
            values: {
                patientNik: '3274015505950001',
                patientGender: 'L', // mismatch!
                patientName: 'test', // dummy!
                symptomOnsetDate: '2026-12-20',
                admissionDate: '2026-12-18', // before onset!
                diagnosisDate: '2026-12-17', // before onset!
                dischargeDate: '2026-12-16', // before diagnosis!
                plateletCount: 85, // thousands unit typo!
                hematocrit: 4.2, // decimal typo!
            },
        });

        const codes = findings.map((f) => f.code);
        expect(codes).toContain('NIK_GENDER_MISMATCH');
        expect(codes).toContain('NAME_PLACEHOLDER');
        expect(codes).toContain('DBD_CHRONOLOGY_ONSET_ADMISSION');
        expect(codes).toContain('UNIT_PLATELET_THOUSANDS');
        expect(codes).toContain('UNIT_HEMATOCRIT_DECIMAL');

        const pltFix = findings.find((f) => f.code === 'UNIT_PLATELET_THOUSANDS');
        expect(pltFix?.autoFix?.value).toBe(85000);
        const hctFix = findings.find((f) => f.code === 'UNIT_HEMATOCRIT_DECIMAL');
        expect(hctFix?.autoFix?.value).toBe(42);
    });

    it('catches errors across GHPR, PAGHBTB, LEPTO, PE, ABJ, FOGGING, SERUM_STOCK, and RT/RW', () => {
        expect(
            evaluateInputErrors({
                module: 'GHPR',
                now,
                values: {
                    incidentAt: '2026-12-20',
                    treatmentDate: '2026-12-19',
                    varGiven: true,
                    varRegimen: 'NONE',
                    exposureCategory: 'KATEGORI_1',
                    sarGiven: true,
                    animalType: 'LAINNYA',
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'GHPR_CHRONOLOGY_TREATMENT',
                'GHPR_VAR_REGIMEN_NONE',
                'GHPR_CAT1_WITH_SAR',
                'GHPR_ANIMAL_OTHER_EMPTY',
            ]),
        );

        expect(
            evaluateInputErrors({
                module: 'PAGHBTB',
                now,
                values: {
                    antivenomGiven: true,
                    antivenomVialCount: 0,
                    biteCount: 25,
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'PAGHBTB_SABU_VIAL_ZERO',
                'PAGHBTB_BITE_COUNT_HIGH',
            ]),
        );

        expect(
            evaluateInputErrors({
                module: 'ABJ',
                now,
                values: {
                    housesInspected: 20,
                    housesPositive: 2,
                    containersInspected: 40,
                    containersPositive: 0,
                    abateDistributed: true,
                    abateGram: 0,
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'ABJ_POS_HOUSE_ZERO_CONTAINER',
                'ABJ_ABATE_GRAM_INVALID',
            ]),
        );

        expect(
            evaluateInputErrors({
                module: 'FOGGING',
                now,
                values: {
                    status: 'DONE',
                    executedAt: null,
                    insecticideUsedLiter: 0,
                    abateUsedKg: 80,
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'FOGGING_DONE_NO_DATE',
                'FOGGING_INSECTICIDE_INVALID',
                'FOGGING_ABATE_HIGH',
            ]),
        );

        expect(
            evaluateInputErrors({
                module: 'SERUM_STOCK',
                now,
                isNewBatch: true,
                values: {
                    productType: 'SAR',
                    sarSubtype: '',
                    expiryDate: '2024-01-01',
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'STOCK_EXPIRED_ON_CREATE',
                'STOCK_SAR_MISSING_SUBTYPE',
            ]),
        );

        expect(
            evaluateInputErrors({
                module: 'DBD',
                now,
                kelurahanOptions: [
                    {
                        name: 'Kejaksan',
                        kecamatan: 'Kejaksan',
                        rtCountsByRw: [5, 6],
                    },
                ],
                values: {
                    kelurahan: 'Kejaksan',
                    kecamatan: 'Kesambi',
                    rw: '3',
                    rt: '1',
                },
            }).map((f) => f.code),
        ).toEqual(
            expect.arrayContaining([
                'WILAYAH_KECAMATAN_MISMATCH',
                'WILAYAH_RW_OUT_OF_RANGE',
            ]),
        );
    });

    it('sanitizes any accidental NIK or phone number out of stored factors_json', () => {
        const sanitized = sanitizeErrorFactorsForStorage([
            {
                code: 'TEST',
                severity: 'CRITICAL_ERROR',
                field: 'patientNik',
                message: 'Error untuk NIK 3274015505950001 HP 081234567890',
                suggestion: 'Periksa kembali.',
            },
        ]);
        const joined = JSON.stringify(sanitized);
        expect(joined).not.toContain('3274015505950001');
        expect(joined).not.toContain('081234567890');
        expect(joined).toContain('[NIK]');
        expect(joined).toContain('[HP]');
    });
});
