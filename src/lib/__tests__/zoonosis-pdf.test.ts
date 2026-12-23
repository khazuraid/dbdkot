import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { describe, expect, it } from 'vitest';
import type { GhprReportDetail } from '../domain/ghpr';
import { GhprFormPdfDocument } from '../pdf/ghpr-templates';
import {
    PaghbtbFormPdfDocument,
    type PaghbtbPdfData,
} from '../pdf/paghbtb-templates';
import { sanitizePdfText } from '../pdf/pdf-text';

describe('GHPR & PAGHBTB PDF generation & WinAnsi text safety', () => {
    it('normalizes non-WinAnsi Unicode glyphs cleanly for built-in Helvetica', () => {
        expect(
            sanitizePdfText(
                '✓ ≤12 jam · ≥15 th · ≠0 → Selesai •\u200B Catatan',
            ),
        ).toBe('X <=12 jam · >=15 th · !=0 -> Selesai - Catatan');
        expect(sanitizePdfText(null)).toBe('');
    });

    it('renders GhprFormPdfDocument into a valid PDF with long Indonesian fields and 5 VAR doses', async () => {
        const now = new Date('2026-12-17T03:00:00Z');
        const detail: GhprReportDetail = {
            id: '00000000-0000-4000-8000-000000000001',
            reportNumber: 'GHPR-RS-20261217-0001',
            medicalRecordNumber: 'RM-2026-00987654-IGD',
            patientName: 'Siti Aminah Nurhaliza binti H. Abdullah',
            patientNik: '3274015506920004',
            patientBirthPlace: 'Kota Cirebon',
            patientBirthDate: new Date('1992-06-15T00:00:00Z'),
            patientAge: 34,
            patientGender: 'P',
            patientOccupation: 'Pedagang Pasar Tradisional',
            phonePrimary: '081234567890',
            phoneSecondary: '085298765432',
            patientAddress:
                'Jl. Raya Kesambi Gang Melati III No. 45 RT 004 RW 008 Kompleks Permata Hijau',
            incidentAddress:
                'Area Parkir Pasar Kanoman Sektor Timur dekat kios buah',
            incidentSameAsDomicile: false,
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Kesambi',
            kelurahan: 'Sunyaragi',
            rt: '004',
            rw: '008',
            latitude: null,
            longitude: null,
            incidentKelurahan: 'Pekalipan',
            incidentKecamatan: 'Pekalipan',
            incidentKota: 'Kota Cirebon',
            treatmentDate: now,
            incidentAt: now,
            chronology:
                'Pasien digigit anjing liar tanpa provokasi saat berjalan menuju pasar pagi hari pada bagian betis kanan dan pergelangan tangan.',
            hasProvocation: false,
            animalType: 'ANJING',
            animalTypeOther: null,
            animalOwnership: 'LIAR',
            animalConditionAtIncident: 'Agresif dan mengeluarkan liur berlebih',
            animalVaccinatedLastYear: 'TIDAK',
            exposureCategory: 'KATEGORI_3',
            isHighRiskWound: true,
            woundBodyAreas: ['TANGAN', 'KAKI'],
            woundAreaSpecific:
                'Betis kanan & pergelangan tangan kanan (luka dalam)',
            woundType: 'Luka robek multipel',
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
            varRegimen: 'ESSEN_5',
            varRoute: 'IM',
            sarGiven: true,
            sarType: 'Equine Rabies Immunoglobulin (ERIG)',
            sarDate: now,
            sarDose: '40 IU/kgBB infiltrasi lokal sekitar luka',
            sarSkinTestResult: 'Negatif',
            observationStartDate: now,
            observationTargetEndDate: new Date('2026-12-31T03:00:00Z'),
            observationResult: 'OBSERVING',
            observationNotes:
                'Tim Dinas Peternakan & Puskeswan sudah turun melakukan pelacakan hewan penular rabies di radius 500m.',
            disnakOfficerName: 'drh. Budi Hartono (DKPPP Kota Cirebon)',
            animalMonitoringCompletedAt: null,
            animalMonitoringCompletedById: null,
            animalMonitoringCompletedByName: null,
            labSpecimenTested: false,
            labSpecimenResult: null,
            patientOutcome: 'MONITORING',
            outcomeNotes:
                'Pasien dijadwalkan kontrol H-3 di Puskesmas Rabies Center terdekat.',
            isKlbAlert: false,
            sourceType: 'RS',
            sourceInstitutionId: '00000000-0000-4000-8000-000000000010',
            sourceFacilityName: 'RSUD Gunung Jati Kota Cirebon',
            institutionId: '00000000-0000-4000-8000-000000000010',
            institutionName: 'RSUD Gunung Jati Kota Cirebon',
            institutionCity: 'Kota Cirebon',
            institutionAddress: 'Jl. Kesambi No. 56, Kota Cirebon, Jawa Barat',
            institutionPhone: '(0231) 206330',
            assignedPuskesmasId: '00000000-0000-4000-8000-000000000020',
            assignedPuskesmasName: 'UPTD Puskesmas Sunyaragi Kota Cirebon',
            rabiesCenterInstitutionId: '00000000-0000-4000-8000-000000000021',
            rabiesCenterName: 'Puskesmas Sitopeng (Rabies Center)',
            crossBorderTargetCity: null,
            crossBorderNotes: null,
            status: 'ACCEPTED',
            assignedAt: now,
            acceptedAt: now,
            puskesmasReviewedAt: now,
            rejectionReason: null,
            rejectionCategory: null,
            verifiedAt: null,
            createdAt: now,
            updatedAt: now,
            doses: [
                {
                    id: 'dose-0',
                    ghprReportId: '00000000-0000-4000-8000-000000000001',
                    dayLabel: 'H0',
                    dayNumber: 0,
                    doseType: 'VAR',
                    doseCount: 1,
                    scheduledDate: now,
                    administeredAt: now,
                    status: 'COMPLETED',
                    administeredInstitutionId:
                        '00000000-0000-4000-8000-000000000010',
                    administeredFacilityName:
                        'IGD RSUD Gunung Jati Kota Cirebon',
                    administeredByName: 'dr. Rina Kartika Sari, Sp.EM',
                    vaccineBrand: 'Verorab Sanofi Pasteur',
                    batchNumber: 'VRB-2026-881A',
                    route: 'IM',
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 0,
                },
                {
                    id: 'dose-3',
                    ghprReportId: '00000000-0000-4000-8000-000000000001',
                    dayLabel: 'H3',
                    dayNumber: 3,
                    doseType: 'VAR',
                    doseCount: 1,
                    scheduledDate: new Date('2026-12-20T03:00:00Z'),
                    administeredAt: new Date('2026-12-20T04:00:00Z'),
                    status: 'COMPLETED',
                    administeredInstitutionId:
                        '00000000-0000-4000-8000-000000000021',
                    administeredFacilityName:
                        'UPTD Puskesmas Sitopeng (Rabies Center)',
                    administeredByName: 'Ns. Dedi Kurniawan, S.Kep',
                    vaccineBrand: 'Chirorab',
                    batchNumber: 'CHR-9942',
                    route: 'IM',
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 0,
                },
                {
                    id: 'dose-7',
                    ghprReportId: '00000000-0000-4000-8000-000000000001',
                    dayLabel: 'H7',
                    dayNumber: 7,
                    doseType: 'VAR',
                    doseCount: 1,
                    scheduledDate: new Date('2026-12-24T03:00:00Z'),
                    administeredAt: null,
                    status: 'SCHEDULED',
                    administeredInstitutionId: null,
                    administeredFacilityName: null,
                    administeredByName: null,
                    vaccineBrand: null,
                    batchNumber: null,
                    route: null,
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 0,
                },
                {
                    id: 'dose-14',
                    ghprReportId: '00000000-0000-4000-8000-000000000001',
                    dayLabel: 'H14',
                    dayNumber: 14,
                    doseType: 'VAR',
                    doseCount: 1,
                    scheduledDate: new Date('2026-12-31T03:00:00Z'),
                    administeredAt: null,
                    status: 'SCHEDULED',
                    administeredInstitutionId: null,
                    administeredFacilityName: null,
                    administeredByName: null,
                    vaccineBrand: null,
                    batchNumber: null,
                    route: null,
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 0,
                },
                {
                    id: 'dose-28',
                    ghprReportId: '00000000-0000-4000-8000-000000000001',
                    dayLabel: 'H21_28',
                    dayNumber: 28,
                    doseType: 'VAR',
                    doseCount: 1,
                    scheduledDate: new Date('2027-01-14T03:00:00Z'),
                    administeredAt: null,
                    status: 'SCHEDULED',
                    administeredInstitutionId: null,
                    administeredFacilityName: null,
                    administeredByName: null,
                    vaccineBrand: null,
                    batchNumber: null,
                    route: null,
                    notes: null,
                    stockSourceInstitutionId: null,
                    stockDeductedQty: 0,
                },
            ],
            history: [],
            handlingHistory: [],
        };

        const doc = React.createElement(GhprFormPdfDocument, {
            detail,
            portalInstitutionName: 'Dinas Kesehatan Kota Cirebon',
        }) as unknown as Parameters<typeof renderToBuffer>[0];

        const buffer = await renderToBuffer(doc);
        expect(buffer.length).toBeGreaterThan(2000);
        expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('renders PaghbtbFormPdfDocument into a valid PDF with complete long clinical data', async () => {
        const now = new Date('2026-12-17T03:00:00Z');
        const data: PaghbtbPdfData = {
            reportNumber: 'PAGHBTB-RS-20261217-0003',
            medicalRecordNumber: 'RM-99887766',
            patientName: 'Ahmad Fauzi Ramadhan Putra',
            patientNik: '3274021208850002',
            patientBirthPlace: 'Kabupaten Cirebon',
            patientBirthDate: new Date('1985-08-12T00:00:00Z'),
            patientAge: 41,
            patientGender: 'L',
            phonePrimary: '081322334455',
            phoneSecondary: '081911223344',
            patientAddress:
                'Dusun Kliwon RT 002 RW 005 Desa Argasunya dekat area persawahan',
            kelurahan: 'Argasunya',
            kecamatan: 'Harjamukti',
            kota: 'Kota Cirebon',
            rt: '002',
            rw: '005',
            incidentAt: now,
            incidentSameAsDomicile: false,
            incidentAddress:
                'Persawahan Blok Kaliwadas sebelah selatan pemukiman',
            incidentKelurahan: 'Argasunya',
            incidentKecamatan: 'Harjamukti',
            incidentKota: 'Kota Cirebon',
            agentCategory: 'HEWAN_BERBISA',
            agentType: 'ULAR_WELANG',
            agentDetail: 'Ular belang hitam putih ukuran ±90 cm',
            chronology:
                'Pasien digigit pada punggung kaki kanan saat membersihkan saluran irigasi sawah pada sore hari menjelang magrib.',
            exposureMechanism: 'GIGITAN',
            biteCount: 2,
            affectedBodyAreas: ['KAKI'],
            affectedBodyDetail:
                'Punggung kaki kanan dekat pergelangan (2 titik taring)',
            envenomationGrade: 'SISTEMIK_NEUROTOKSIK',
            symptomTags: ['NYERI_BENGKAK', 'PTOSIS_NEURO', 'SESAK_NAPAS'],
            firstAidTags: ['IMOBILISASI_BIDAI', 'CUCI_AIR_BERSIH'],
            igdInitialTreatment:
                'Pemasangan bidai ekstremitas bawah kanan, akses IV dua jalur, pemantauan saturasi O2 & pembekuan darah 20WBCT.',
            carePlan: 'RAWAT_INAP',
            dpjpName: 'dr. Hendra Wijaya, Sp.PD',
            dpjpFollowUpTreatment:
                'Observasi ICU 24 jam, serial 20WBCT tiap 6 jam, evaluasi tanda neurotoksik (ptosis & disfagia).',
            antivenomGiven: true,
            antivenomType: 'SABU_POLIVALEN',
            antivenomVialCount: 2,
            antivenomAdministeredAt: now,
            antivenomBrand: 'BioSave BioFarma',
            antivenomBatch: 'BSV-2026-4412',
            antivenomRoute: 'IV_DRIP',
            antivenomRepeatGiven: true,
            antivenomTotalVials: 4,
            antivenomAdverseReaction: true,
            antivenomAdverseNotes:
                'Urtikaria ringan teratasi dengan antihistamin IV',
            patientOutcome: 'SEMBUH',
            dischargeDate: new Date('2026-12-21T03:00:00Z'),
            outcomeNotes:
                'Kondisi stabil, gejala neurotoksik membaik penuh saat pulang.',
            sourceFacilityName: 'RSUD Gunung Jati Kota Cirebon',
            assignedPuskesmasName: 'UPTD Puskesmas Kalijaga Kota Cirebon',
            dinasHeaderName:
                'Dinas Kesehatan Kota Cirebon — Surveilans Zoonosis',
            printedAt: now,
        };

        const doc = React.createElement(PaghbtbFormPdfDocument, {
            data,
        }) as unknown as Parameters<typeof renderToBuffer>[0];

        const buffer = await renderToBuffer(doc);
        expect(buffer.length).toBeGreaterThan(2000);
        expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });
});
