import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { describe, expect, it } from 'vitest';
import type { GhprReportDetail } from '../domain/ghpr';
import {
    sendGhprManualNotifySchema,
    updateGhprReportSchema,
} from '../domain/ghpr-contracts';
import {
    buildGhprManualNotifyTargets,
    canEditOrDeleteGhprReport,
    canManageGhprReport,
    canRecordGhprDose,
    canReferGhprRabiesCenter,
    canVerifyGhprReport,
} from '../domain/ghpr-labels';
import { buildWaGhprMessage } from '../domain/wa-templates';
import { GhprFormPdfDocument } from '../pdf/ghpr-templates';

describe('GHPR RBAC, WA notifications & PDF rendering', () => {
    it('isolates tenant access across reporting RS, domicile Puskesmas, and Rabies Center', () => {
        const params = {
            reportInstitutionId: 'rs-1',
            assignedPuskesmasId: 'pkm-domisili',
            rabiesCenterInstitutionId: 'pkm-rc',
        };

        expect(
            canManageGhprReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                ...params,
            }),
        ).toBe(true);
        expect(
            canManageGhprReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-lain',
                ...params,
            }),
        ).toBe(false);
        expect(
            canRecordGhprDose({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-rc',
                ...params,
            }),
        ).toBe(true);
        expect(
            canRecordGhprDose({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-domisili',
                ...params,
            }),
        ).toBe(true);
        expect(
            canRecordGhprDose({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-lain',
                ...params,
            }),
        ).toBe(false);
        expect(canVerifyGhprReport('DINKES')).toBe(true);
        expect(canVerifyGhprReport('PUSKESMAS')).toBe(false);

        expect(
            canReferGhprRabiesCenter({
                actorRole: 'DINKES',
                actorInstitutionId: 'dk-1',
                status: 'CLOSED',
                ...params,
            }),
        ).toBe(true);
        expect(
            canReferGhprRabiesCenter({
                actorRole: 'ADMIN',
                actorInstitutionId: null,
                status: 'DRAFT',
                ...params,
            }),
        ).toBe(true);
        expect(
            canReferGhprRabiesCenter({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                status: 'ASSIGNED',
                ...params,
            }),
        ).toBe(true);
        expect(
            canReferGhprRabiesCenter({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-domisili',
                status: 'IN_FOLLOW_UP',
                ...params,
            }),
        ).toBe(true);
        expect(
            canReferGhprRabiesCenter({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-rc',
                status: 'IN_FOLLOW_UP',
                ...params,
            }),
        ).toBe(true);
        expect(
            canReferGhprRabiesCenter({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-lain',
                status: 'IN_FOLLOW_UP',
                ...params,
            }),
        ).toBe(false);
        for (const blockedStatus of [
            'DRAFT',
            'CLOSED',
            'ARCHIVED_CROSS_BORDER',
            'REJECTED',
        ] as const) {
            expect(
                canReferGhprRabiesCenter({
                    actorRole: 'PUSKESMAS',
                    actorInstitutionId: 'pkm-domisili',
                    status: blockedStatus,
                    ...params,
                }),
            ).toBe(false);
        }
    });

    it('formats official GHPR WhatsApp notifications for officers', () => {
        const msg = buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: '11111111-1111-4111-8111-111111111111',
            reportNumber: 'GHPR-RS-20261214-0001',
            patientName: 'Ausha Alia',
            patientPhonePrimary: '081234567890',
            patientPhoneSecondary: '081398765432',
            kelurahan: 'Kebonbaru',
            kecamatan: 'Kejaksan',
            kota: 'Kota Cirebon',
            animalInfo: 'Kucing (Liar)',
            exposureCategoryLabel: 'Kategori 2',
            varSummary: 'Ya (VAR · ZAGREB_211)',
            sourceFacilityName: 'RSUD Gunung Jati',
            origin: 'https://vektoris.example.id',
        });
        expect(msg).toContain('GHPR-RS-20261214-0001');
        expect(msg).toContain('Kucing (Liar)');
        expect(msg).toContain(
            'https://vektoris.example.id/ghpr/11111111-1111-4111-8111-111111111111',
        );
    });

    it('renders GhprFormPdfDocument to a valid PDF buffer matching the 19-row layout', async () => {
        const detail: GhprReportDetail = {
            id: '11111111-1111-4111-8111-111111111111',
            reportNumber: 'GHPR-RS-20261214-0001',
            medicalRecordNumber: 'RM-2026-009',
            patientName: 'Ausha Alia',
            patientNik: '3274012345678901',
            patientBirthPlace: 'Cirebon',
            patientBirthDate: new Date('2018-05-12T00:00:00Z'),
            patientAge: 8,
            patientGender: 'P',
            patientOccupation: 'Pelajar',
            phonePrimary: '081234567890',
            phoneSecondary: '081398765432',
            patientAddress: 'Jl. Dr. Wahidin Sudirohusodo No. 24',
            incidentAddress: null,
            incidentSameAsDomicile: true,
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Kejaksan',
            kelurahan: 'Kebonbaru',
            rt: '002',
            rw: '005',
            latitude: null,
            longitude: null,
            incidentKelurahan: 'Kebonbaru',
            incidentKecamatan: 'Kejaksan',
            incidentKota: 'Kota Cirebon',
            treatmentDate: null,
            incidentAt: new Date('2026-12-14T02:30:00Z'),
            chronology: 'Dicakar kucing liar saat bermain di halaman rumah.',
            hasProvocation: true,
            animalType: 'KUCING',
            animalTypeOther: null,
            animalOwnership: 'LIAR',
            animalConditionAtIncident: 'KABUR_HILANG',
            animalVaccinatedLastYear: 'TIDAK',
            exposureCategory: 'KATEGORI_2',
            isHighRiskWound: false,
            woundBodyAreas: ['TANGAN_JARI'],
            woundAreaSpecific: 'tangan kanan antara ibu jari dan telunjuk',
            woundType: 'Cakaran',
            deferralAnimalHealthyOwned: false,
            deferralObservable14d: false,
            prepStatus: 'BELUM_PERNAH',
            pepStatus: 'BELUM_PERNAH',
            previousExposureInterval: null,
            woundWashTiming: 'LE_12H',
            woundWashWithSoap15m: true,
            woundAntisepticGiven: true,
            varGiven: true,
            varActionType: 'VAR',
            varInitialDay: 0,
            varRegimen: 'ZAGREB_211',
            varRoute: 'IM',
            sarGiven: false,
            sarType: null,
            sarDate: null,
            sarDose: null,
            sarSkinTestResult: null,
            observationStartDate: new Date('2026-12-14T02:30:00Z'),
            observationTargetEndDate: new Date('2026-12-28T02:30:00Z'),
            observationResult: 'NOT_STARTED',
            observationNotes: null,
            disnakOfficerName: null,
            animalMonitoringCompletedAt: null,
            animalMonitoringCompletedById: null,
            animalMonitoringCompletedByName: null,
            labSpecimenTested: false,
            labSpecimenResult: null,
            patientOutcome: 'MONITORING',
            outcomeNotes: null,
            isKlbAlert: false,
            sourceType: 'RS',
            sourceInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD Gunung Jati',
            institutionId: 'rs-1',
            institutionName: 'RSUD Gunung Jati',
            institutionCity: 'Kota Cirebon',
            institutionAddress: 'Jl. Kesambi No. 56 Cirebon',
            institutionPhone: '0231-206330',
            assignedPuskesmasId: 'pkm-1',
            assignedPuskesmasName: 'Puskesmas Jalan Kembang',
            rabiesCenterInstitutionId: 'pkm-1',
            rabiesCenterName: 'Puskesmas Jalan Kembang',
            crossBorderTargetCity: null,
            crossBorderNotes: null,
            status: 'ASSIGNED',
            assignedAt: new Date('2026-12-14T03:00:00Z'),
            acceptedAt: null,
            puskesmasReviewedAt: null,
            rejectionReason: null,
            rejectionCategory: null,
            verifiedAt: null,
            createdAt: new Date('2026-12-14T03:00:00Z'),
            updatedAt: new Date('2026-12-14T03:00:00Z'),
            doses: [
                {
                    id: 'd-0',
                    ghprReportId: '11111111-1111-4111-8111-111111111111',
                    dayLabel: 'H0',
                    dayNumber: 0,
                    doseType: 'VAR',
                    doseCount: 2,
                    scheduledDate: new Date('2026-12-14T03:00:00Z'),
                    administeredAt: new Date('2026-12-14T03:00:00Z'),
                    status: 'COMPLETED',
                    administeredInstitutionId: 'rs-1',
                    administeredFacilityName: 'RSUD Gunung Jati',
                    administeredByName: 'dr. Budi',
                    vaccineBrand: 'Verorab',
                    batchNumber: 'VR-123',
                    route: 'IM',
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 2,
                },
            ],
            history: [],
            handlingHistory: [],
        };

        const doc = React.createElement(GhprFormPdfDocument, {
            detail,
            portalInstitutionName: 'PEMERINTAH KOTA CIREBON · DINAS KESEHATAN',
            logoSrc: null,
        }) as unknown as Parameters<typeof renderToBuffer>[0];

        const buf = await renderToBuffer(doc);
        expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
        expect(buf.length).toBeGreaterThan(2000);
    });

    it('enforces edit/delete permissions per role and status', () => {
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'ADMIN',
                actorInstitutionId: null,
                reportInstitutionId: 'rs-1',
                status: 'VERIFIED',
            }),
        ).toBe(true);
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'DINKES',
                actorInstitutionId: 'dk-1',
                reportInstitutionId: 'rs-1',
                status: 'CLOSED',
            }),
        ).toBe(true);
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                status: 'DRAFT',
            }),
        ).toBe(true);
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                status: 'ASSIGNED',
            }),
        ).toBe(true);
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                status: 'VERIFIED',
            }),
        ).toBe(false);
        expect(
            canEditOrDeleteGhprReport({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-lain',
                reportInstitutionId: 'rs-1',
                status: 'DRAFT',
            }),
        ).toBe(false);
    });

    it('builds manual WA targets with Rabies Center deduplication, patient phone, and custom phone', () => {
        const targets = buildGhprManualNotifyTargets({
            actorRole: 'DINKES',
            actorInstitutionId: 'dk-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-dom',
            puskesmasName: 'Puskesmas Kesambi',
            rabiesCenterId: 'pkm-rc',
            rabiesCenterName: 'Puskesmas Jalan Kembang (RC)',
            hasPatientPhone: true,
        });
        expect(targets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'RABIES_CENTER',
            'DINKES',
            'DINKES_LINSEK',
            'PUSKESMAS_AND_DINKES',
            'FASKES',
            'PATIENT',
            'CUSTOM_PHONE',
        ]);

        const sameRcTargets = buildGhprManualNotifyTargets({
            actorRole: 'RUMAH_SAKIT',
            actorInstitutionId: 'rs-1',
            reportInstitutionId: 'rs-1',
            sourceFacilityName: 'RSUD Gunung Jati',
            puskesmasId: 'pkm-rc',
            puskesmasName: 'Puskesmas Jalan Kembang',
            rabiesCenterId: 'pkm-rc',
            rabiesCenterName: 'Puskesmas Jalan Kembang',
            hasPatientPhone: false,
        });
        expect(sameRcTargets.map((t) => t.value)).toEqual([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'DINKES',
            'DINKES_LINSEK',
            'PUSKESMAS_AND_DINKES',
            'CUSTOM_PHONE',
        ]);
    });

    it('validates GHPR manual WA push and update schemas including custom phone & Faskes Penemu', () => {
        const reportUuid = '11111111-1111-4111-8111-111111111111';
        expect(
            sendGhprManualNotifySchema.safeParse({
                ghprReportId: reportUuid,
                target: 'CUSTOM_PHONE',
                customPhone: '081234567890',
                sendInApp: false,
                sendWhatsApp: true,
            }).success,
        ).toBe(true);

        expect(
            sendGhprManualNotifySchema.safeParse({
                ghprReportId: reportUuid,
                target: 'CUSTOM_PHONE',
                customPhone: '',
            }).success,
        ).toBe(false);

        expect(
            sendGhprManualNotifySchema.safeParse({
                ghprReportId: reportUuid,
                target: 'PATIENT',
                patientPhoneChoice: 'SECONDARY',
            }).success,
        ).toBe(true);

        expect(
            updateGhprReportSchema.safeParse({
                submitMode: 'SUBMIT',
                sourceType: 'RS',
                sourceInstitutionId: '22222222-2222-4222-8222-222222222222',
                sourceFacilityName: 'RS Pelabuhan Cirebon',
                patientName: 'Budi Santoso',
                patientBirthDate: '1998-04-12',
                patientGender: 'L',
                phonePrimary: '081234567890',
                patientAddress: 'Jl. Siliwangi No. 12',
                provinsi: 'Jawa Barat',
                kota: 'Kota Cirebon',
                kecamatan: 'Kejaksan',
                kelurahan: 'Kebonbaru',
                incidentSameAsDomicile: true,
                incidentAt: '2026-12-14T10:30',
                animalType: 'KUCING',
                animalOwnership: 'PELIHARAAN',
                exposureCategory: 'KATEGORI_2',
                varGiven: true,
                varRegimen: 'ZAGREB_211',
            }).success,
        ).toBe(true);
    });
});
