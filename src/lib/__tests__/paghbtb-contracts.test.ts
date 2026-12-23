import { describe, expect, it } from 'vitest';
import {
    createPaghbtbReportSchema,
    rejectPaghbtbSchema,
    updatePaghbtbClinicalSchema,
} from '../domain/paghbtb-contracts';
import {
    buildPaghbtbManualNotifyTargets,
    canEditOrDeletePaghbtbReport,
    canManagePaghbtbReport,
    evaluatePaghbtbClinicalGuidance,
} from '../domain/paghbtb-labels';

function baseSubmitPayload(
    overrides: Record<string, unknown> = {},
): Record<string, unknown> {
    return {
        submitMode: 'SUBMIT',
        patientName: 'Ahmad Suryadi',
        patientNik: '3274011205950001',
        patientBirthPlace: 'Cirebon',
        patientBirthDate: '1995-05-12',
        patientAge: 31,
        patientGender: 'L',
        phonePrimary: '081234567890',
        phoneSecondary: '081987654321',
        patientAddress: 'Jl. Tuparev No. 45 RT 001/RW 002',
        provinsi: 'Jawa Barat',
        kota: 'Kota Cirebon',
        kecamatan: 'Kejaksan',
        kelurahan: 'Sukapura',
        incidentAt: '2026-12-16T08:30',
        incidentSameAsDomicile: true,
        agentCategory: 'HEWAN_BERBISA',
        agentType: 'ULAR_KOBRA',
        exposureMechanism: 'GIGITAN',
        biteCount: 1,
        affectedBodyAreas: ['KAKI_TUNGKAI'],
        envenomationGrade: 'SISTEMIK_NEUROTOKSIK',
        symptomTags: ['PTOSIS_OFTALMOPLEGI'],
        firstAidTags: ['IMOBILISASI_BIDAI'],
        carePlan: 'RAWAT_INAP',
        antivenomGiven: true,
        antivenomType: 'SABU_POLIVALEN',
        antivenomVialCount: 2,
        patientOutcome: 'MASIH_DIRAWAT',
        ...overrides,
    };
}

describe('PAGHBTB contracts & Kemenkes clinical guidance', () => {
    it('accepts valid SUBMIT payload with 2 distinct phone numbers & SABU', () => {
        const res = createPaghbtbReportSchema.safeParse(baseSubmitPayload());
        expect(res.success).toBe(true);
    });

    it('rejects SUBMIT when phoneSecondary is missing or identical to phonePrimary', () => {
        const missingSecond = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({ phoneSecondary: '' }),
        );
        expect(missingSecond.success).toBe(false);

        const sameNormalized = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({
                phonePrimary: '081234567890',
                phoneSecondary: '+6281234567890',
            }),
        );
        expect(sameNormalized.success).toBe(false);
    });

    it('allows DRAFT with minimal identity fields without requiring 2 phones', () => {
        const res = createPaghbtbReportSchema.safeParse({
            submitMode: 'DRAFT',
            patientName: 'Siti Aminah',
            patientGender: 'P',
            incidentAt: '2026-12-16T09:00',
            agentType: 'ULAR_VIPER_HIJAU',
        });
        expect(res.success).toBe(true);
    });

    it('rejects future incidentAt, dischargeDate before incidentAt, and inconsistent SABU fields', () => {
        const futureIncident = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({ incidentAt: '2099-01-01T10:00' }),
        );
        expect(futureIncident.success).toBe(false);

        const earlyDischarge = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({
                incidentAt: '2026-12-10T08:30',
                dischargeDate: '2026-12-09',
            }),
        );
        expect(earlyDischarge.success).toBe(false);

        const missingVials = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({ antivenomVialCount: undefined }),
        );
        expect(missingVials.success).toBe(false);

        const lessTotalVials = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({
                antivenomVialCount: 4,
                antivenomTotalVials: 2,
            }),
        );
        expect(lessTotalVials.success).toBe(false);

        const missingKipiNote = createPaghbtbReportSchema.safeParse(
            baseSubmitPayload({
                antivenomAdverseReaction: true,
                antivenomAdverseNotes: '',
            }),
        );
        expect(missingKipiNote.success).toBe(false);
    });

    it('requires antivenomType when antivenomGiven is true', () => {
        const res = updatePaghbtbClinicalSchema.safeParse({
            reportId: '11111111-1111-4111-8111-111111111111',
            envenomationGrade: 'SISTEMIK_HEMATOTOKSIK',
            symptomTags: ['PERDARAHAN_SPONTAN'],
            carePlan: 'RAWAT_INAP',
            antivenomGiven: true,
            patientOutcome: 'MASIH_DIRAWAT',
        });
        expect(res.success).toBe(false);
    });

    it('evaluates SABU clinical guidance accurately across categories', () => {
        const snakeSystemic = evaluatePaghbtbClinicalGuidance({
            agentCategory: 'HEWAN_BERBISA',
            agentType: 'ULAR_KOBRA',
            envenomationGrade: 'SISTEMIK_NEUROTOKSIK',
            symptomTags: ['PTOSIS_OFTALMOPLEGI'],
        });
        expect(snakeSystemic.sabuIndicated).toBe(true);
        expect(snakeSystemic.isSevere).toBe(true);

        const dryBite = evaluatePaghbtbClinicalGuidance({
            agentCategory: 'HEWAN_BERBISA',
            agentType: 'ULAR_TANAH',
            envenomationGrade: 'TANPA_ENVENOMASI',
            symptomTags: [],
        });
        expect(dryBite.sabuIndicated).toBe(false);
        expect(dryBite.isSevere).toBe(false);

        const mushroom = evaluatePaghbtbClinicalGuidance({
            agentCategory: 'TUMBUHAN_JAMUR_BERACUN',
            agentType: 'JAMUR_BERACUN',
            envenomationGrade: 'KERACUNAN_TUMBUHAN_JAMUR',
            symptomTags: ['NEURO_KERACUNAN'],
        });
        expect(mushroom.sabuIndicated).toBe(false);
        expect(mushroom.isSevere).toBe(true);
    });

    it('validates Puskesmas address rejection category & RBAC helpers', () => {
        const rejected = rejectPaghbtbSchema.safeParse({
            id: '11111111-1111-4111-8111-111111111111',
            category: 'OUT_OF_AREA',
            reason: 'Pasien sebenarnya berdomisili di wilayah Puskesmas Kesambi.',
        });
        expect(rejected.success).toBe(true);

        expect(
            canManagePaghbtbReport({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                reportInstitutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-1',
            }),
        ).toBe(true);

        expect(
            canManagePaghbtbReport({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-2',
                reportInstitutionId: 'rs-1',
                assignedPuskesmasId: 'pkm-1',
            }),
        ).toBe(false);

        expect(
            canEditOrDeletePaghbtbReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                status: 'PUSKESMAS_REJECTED',
            }),
        ).toBe(true);

        expect(
            canEditOrDeletePaghbtbReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                status: 'VERIFIED',
            }),
        ).toBe(false);

        const targets = buildPaghbtbManualNotifyTargets({
            actorRole: 'RUMAH_SAKIT',
            actorInstitutionId: 'rs-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-1',
            puskesmasName: 'Puskesmas Kejaksan',
            hasPatientPhone: true,
        });
        expect(targets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'DINKES',
            'DINKES_LINSEK',
            'PUSKESMAS_AND_DINKES',
            'PATIENT',
            'CUSTOM_PHONE',
        ]);
    });
});
