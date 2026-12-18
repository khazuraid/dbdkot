import { describe, expect, it } from 'vitest';
import {
    completeGhprAnimalMonitoringSchema,
    createGhprReportSchema,
    initiateGhprVarScheduleSchema,
    recordGhprDoseSchema,
    rejectGhprSchema,
    updateGhprObservationSchema,
    updateGhprRabiesCenterSchema,
} from '../domain/ghpr-contracts';
import { isGhprAnimalMonitoringCompleted } from '../domain/ghpr-labels';

const BASE_VALID = {
    submitMode: 'SUBMIT' as const,
    medicalRecordNumber: 'RM-00123',
    patientName: 'Ausha Alia',
    patientNik: '3274012345678901',
    patientBirthDate: '2018-05-12',
    patientGender: 'P' as const,
    phonePrimary: '081234567890',
    phoneSecondary: '081398765432',
    patientAddress: 'Jl. Wahidin Sudirohusodo No. 24',
    provinsi: 'Jawa Barat',
    kota: 'Kota Cirebon',
    kecamatan: 'Kejaksan',
    kelurahan: 'Kebonbaru',
    incidentSameAsDomicile: true,
    incidentAt: '2026-12-14T09:30',
    hasProvocation: true,
    animalType: 'KUCING' as const,
    animalOwnership: 'LIAR' as const,
    exposureCategory: 'KATEGORI_2' as const,
    isHighRiskWound: false,
    woundBodyAreas: ['TANGAN_JARI'],
    woundAreaSpecific: 'tangan kanan antara ibu jari dan telunjuk',
    varGiven: true,
    varRegimen: 'ZAGREB_211' as const,
};

describe('GHPR Zod form contracts', () => {
    it('accepts valid complete GHPR submission with 2 distinct phone numbers', () => {
        const res = createGhprReportSchema.safeParse(BASE_VALID);
        expect(res.success).toBe(true);
    });

    it('requires phonePrimary on SUBMIT, treats phoneSecondary as optional, and rejects identical or invalid numbers', () => {
        const onlyPrimary = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            phoneSecondary: '',
        });
        expect(onlyPrimary.success).toBe(true);

        const missingPrimary = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            phonePrimary: '',
        });
        expect(missingPrimary.success).toBe(false);

        const sameNumber = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            phonePrimary: '081234567890',
            phoneSecondary: '6281234567890',
        });
        expect(sameNumber.success).toBe(false);
    });

    it('allows DRAFT without 2 phone numbers or kelurahan', () => {
        const draft = createGhprReportSchema.safeParse({
            submitMode: 'DRAFT',
            patientName: 'Budi Santoso',
            patientGender: 'L',
            incidentAt: '2026-12-14T10:00',
            animalType: 'ANJING',
            animalOwnership: 'PELIHARAAN',
            exposureCategory: 'KATEGORI_2',
            incidentSameAsDomicile: true,
        });
        expect(draft.success).toBe(true);
    });

    it('rejects invalid 16-digit NIK, future birth date, and short rejection notes', () => {
        const badNik = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            patientNik: '12345',
        });
        expect(badNik.success).toBe(false);

        const futureDob = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            patientBirthDate: '2099-01-01',
        });
        expect(futureDob.success).toBe(false);
        if (!futureDob.success) {
            expect(
                futureDob.error.issues.some((i) =>
                    i.path.includes('patientBirthDate'),
                ),
            ).toBe(true);
        }

        const badReject = rejectGhprSchema.safeParse({
            id: '11111111-1111-4111-8111-111111111111',
            reason: 'no',
            category: 'OUT_OF_AREA',
        });
        expect(badReject.success).toBe(false);
    });

    it('accepts manual kecamatan and kelurahan for outside-city cases and requires provinsi/kota/kecamatan/kelurahan on SUBMIT', () => {
        const outsideValid = createGhprReportSchema.safeParse({
            ...BASE_VALID,
            provinsi: 'Jawa Barat',
            kota: 'Kabupaten Cirebon',
            kecamatan: 'Sumber',
            kelurahan: 'Tukmudal',
        });
        expect(outsideValid.success).toBe(true);

        for (const missingField of [
            'provinsi',
            'kota',
            'kecamatan',
            'kelurahan',
        ] as const) {
            const invalid = createGhprReportSchema.safeParse({
                ...BASE_VALID,
                [missingField]: '',
            });
            expect(invalid.success).toBe(false);
            if (!invalid.success) {
                expect(
                    invalid.error.issues.some((i) =>
                        i.path.includes(missingField),
                    ),
                ).toBe(true);
            }
        }
    });

    it('validates VAR dose recording and 14-day observation payloads', () => {
        expect(
            recordGhprDoseSchema.safeParse({
                reportId: '11111111-1111-4111-8111-111111111111',
                doseId: '22222222-2222-4222-8222-222222222222',
                administeredAt: '2026-12-21',
                administeredByName: 'Ns. Siti Aminah',
                route: 'IM',
            }).success,
        ).toBe(true);

        expect(
            updateGhprObservationSchema.safeParse({
                reportId: '11111111-1111-4111-8111-111111111111',
                observationResult: 'HEALTHY_14D',
                labSpecimenTested: false,
                patientOutcome: 'RECOVERED_COMPLETED',
            }).success,
        ).toBe(true);

        expect(
            completeGhprAnimalMonitoringSchema.safeParse({
                reportId: '11111111-1111-4111-8111-111111111111',
                observationResult: 'HEALTHY_14D',
                observationNotes:
                    'HPR dikandangkan 14 hari di pemilik dalam kondisi sehat dan sudah divaksin.',
                disnakOfficerName: 'drh. Budi (DKPPP)',
                labSpecimenTested: false,
            }).success,
        ).toBe(true);

        expect(
            completeGhprAnimalMonitoringSchema.safeParse({
                reportId: '11111111-1111-4111-8111-111111111111',
                observationResult: 'DIED',
                observationNotes: 'HPR mati hari ke-5, sampel otak dikirim.',
                labSpecimenTested: true,
                labSpecimenResult: 'PENDING',
            }).success,
        ).toBe(true);

        const shortNotes = completeGhprAnimalMonitoringSchema.safeParse({
            reportId: '11111111-1111-4111-8111-111111111111',
            observationResult: 'HEALTHY_14D',
            observationNotes: 'ok',
        });
        expect(shortNotes.success).toBe(false);

        expect(isGhprAnimalMonitoringCompleted('NOT_STARTED')).toBe(false);
        expect(isGhprAnimalMonitoringCompleted('OBSERVING')).toBe(false);
        expect(isGhprAnimalMonitoringCompleted('HEALTHY_14D')).toBe(true);
        expect(isGhprAnimalMonitoringCompleted('RABIES_SYMPTOMS')).toBe(true);
        expect(isGhprAnimalMonitoringCompleted('DIED')).toBe(true);
        expect(isGhprAnimalMonitoringCompleted('ESCAPED_LOST')).toBe(true);

        expect(
            updateGhprRabiesCenterSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                rabiesCenterInstitutionId: '22222222-2222-4222-8222-222222222222',
            }).success,
        ).toBe(true);
        expect(
            updateGhprRabiesCenterSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                rabiesCenterInstitutionId: null,
            }).success,
        ).toBe(true);
        expect(
            updateGhprRabiesCenterSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                rabiesCenterInstitutionId: 'bukan-uuid',
            }).success,
        ).toBe(false);

        expect(
            updateGhprRabiesCenterSchema.safeParse({
                id: '11111111-1111-4111-8111-111111111111',
                rabiesCenterInstitutionId: '22222222-2222-4222-8222-222222222222',
                notes: 'Stok vaksin di Puskesmas kosong, dialihkan ke RSUD.',
            }).success,
        ).toBe(true);
    });

    it('validates initiateGhprVarScheduleSchema and recordGhprDoseSchema facility modes', () => {
        const reportUuid = '11111111-1111-4111-8111-111111111111';
        const doseUuid = '22222222-2222-4222-8222-222222222222';
        const instUuid = '33333333-3333-4333-8333-333333333333';

        expect(
            initiateGhprVarScheduleSchema.safeParse({
                reportId: reportUuid,
                varActionType: 'VAR',
                varRegimen: 'ZAGREB_211',
                day0Date: '2026-12-17',
                route: 'IM',
            }).success,
        ).toBe(true);

        expect(
            initiateGhprVarScheduleSchema.safeParse({
                reportId: reportUuid,
                varActionType: 'VAR',
                varRegimen: 'NONE',
                day0Date: '2026-12-17',
                route: 'IM',
            }).success,
        ).toBe(false);

        expect(
            initiateGhprVarScheduleSchema.safeParse({
                reportId: reportUuid,
                varActionType: 'VAR',
                varRegimen: 'ZAGREB_211',
                day0Date: '',
                route: 'IM',
            }).success,
        ).toBe(false);

        expect(
            recordGhprDoseSchema.safeParse({
                reportId: reportUuid,
                doseId: doseUuid,
                administeredAt: '2026-12-21',
                administeredByName: 'Ns. Siti Aminah',
                route: 'IM',
                facilityMode: 'REGISTERED',
                administeredInstitutionId: instUuid,
            }).success,
        ).toBe(true);

        expect(
            recordGhprDoseSchema.safeParse({
                reportId: reportUuid,
                doseId: doseUuid,
                administeredAt: '2026-12-21',
                administeredByName: 'Ns. Siti Aminah',
                route: 'IM',
                facilityMode: 'REGISTERED',
            }).success,
        ).toBe(false);

        expect(
            recordGhprDoseSchema.safeParse({
                reportId: reportUuid,
                doseId: doseUuid,
                administeredAt: '2026-12-21',
                administeredByName: 'dr. Andi',
                route: 'IM',
                facilityMode: 'EXTERNAL',
                administeredFacilityName: 'RSUD Waled',
            }).success,
        ).toBe(true);

        expect(
            recordGhprDoseSchema.safeParse({
                reportId: reportUuid,
                doseId: doseUuid,
                administeredAt: '2026-12-21',
                administeredByName: 'dr. Andi',
                route: 'IM',
                facilityMode: 'EXTERNAL',
                administeredFacilityName: '',
            }).success,
        ).toBe(false);
    });
});
