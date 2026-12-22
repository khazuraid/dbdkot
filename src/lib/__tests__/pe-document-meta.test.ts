import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { describe, expect, it } from 'vitest';
import {
    canEditPeDocumentMeta,
    createPeSchema,
    DEFAULT_CAMAT_DUKUNGAN_BODY,
    DEFAULT_CAMAT_DUKUNGAN_TITLE,
    DEFAULT_CAMAT_KEPADA,
    DEFAULT_CAMAT_LAMPIRAN,
    DEFAULT_CAMAT_NOMOR,
    DEFAULT_CAMAT_PEMBUKA,
    DEFAULT_CAMAT_PENUTUP,
    DEFAULT_CAMAT_PERIHAL,
    DEFAULT_CAMAT_SALAM,
    DEFAULT_CAMAT_SIFAT,
    DEFAULT_KADINKES_KEPADA,
    DEFAULT_KADINKES_LAMPIRAN,
    DEFAULT_KADINKES_NOMOR,
    DEFAULT_KADINKES_PEMBUKA,
    DEFAULT_KADINKES_PENUTUP,
    DEFAULT_KADINKES_PERIHAL,
    DEFAULT_KADINKES_SALAM,
    DEFAULT_KADINKES_SIFAT,
    DEFAULT_KADINKES_TL_TITLE,
    DEFAULT_KEPADA_PREFIX,
    DEFAULT_PE_BLANKO_SUBTITLE,
    DEFAULT_PE_FOOTER_TEXT,
    DEFAULT_PE_FORM_SUBTITLE,
    DEFAULT_PE_FORM_TITLE,
    DEFAULT_PE_HEAD_PREFIX,
    DEFAULT_PE_KOP_LINE2,
    DEFAULT_PE_KOP_SUB,
    DEFAULT_PE_LAMPIRAN_FOOTNOTE,
    DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
    DEFAULT_PE_LAMPIRAN_SUBTITLE,
    DEFAULT_PE_LAMPIRAN_TAG,
    DEFAULT_PE_LAMPIRAN_TITLE,
    DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
    DEFAULT_SRIKANDI_HAL,
    DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
    DEFAULT_SRIKANDI_KEPADA_PREFIX,
    DEFAULT_SRIKANDI_LAMPIRAN,
    DEFAULT_SRIKANDI_NAMA_PENGIRIM,
    DEFAULT_SRIKANDI_NIP_PENGIRIM,
    DEFAULT_SRIKANDI_NOMOR,
    DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
    DEFAULT_SRIKANDI_PEMBUKA,
    DEFAULT_SRIKANDI_PENUTUP,
    DEFAULT_SRIKANDI_SALAM,
    DEFAULT_SRIKANDI_SIFAT,
    DEFAULT_SRIKANDI_TANGGAL,
    DEFAULT_SRIKANDI_TEMBUSAN_TITLE,
    DEFAULT_SRIKANDI_TL_TITLE,
    DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
    DEFAULT_SRIKANDI_TUJUAN,
    DEFAULT_TEMBUSAN_TITLE,
    extractPeHouseholdDetails,
    extractPeLetterhead,
    householdSchema,
    interpolatePeLetterTemplate,
    isValidPeBannerDataUrl,
    isValidPeImageDataUrl,
    mergePeHouseholdsWithDetails,
    normalizeHouseholdSuspects,
    resolvePeDocumentMeta,
    savePuskesmasPeDefaultsSchema,
    summarizePeHouseholdContacts,
    updatePeDocumentMetaSchema,
} from '../domain/form-contracts';
import type { ReportDetail } from '../domain/report-detail';
import {
    buildEntomologySurveyRows,
    calculateEntomologyMetrics,
} from '../entomology-calculator';
import {
    PeBlankoDocument,
    PeLampiranDocument,
    PeLengkapDocument,
    SuratCamatLurahDocument,
    SuratHasilKadinkesDocument,
} from '../pdf/kemenkes-templates';

// 1x1 transparent PNG data URI
const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('PE document meta, TTD, & offline format contracts', () => {
    it('validates PNG/JPEG signature & logo data URLs strictly', () => {
        expect(isValidPeImageDataUrl(SAMPLE_PNG_DATA_URL)).toBe(true);
        expect(
            isValidPeImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
        ).toBe(true);
        expect(
            isValidPeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='),
        ).toBe(false);
        expect(isValidPeImageDataUrl('https://evil.example/sig.png')).toBe(
            false,
        );
        expect(isValidPeImageDataUrl('javascript:alert(1)')).toBe(false);
        expect(isValidPeImageDataUrl('')).toBe(false);
    });

    it('validates updatePeDocumentMetaSchema and savePuskesmasPeDefaultsSchema payloads cleanly', () => {
        const valid = updatePeDocumentMetaSchema.safeParse({
            kopLine1: '  PEMERINTAH KOTA CIREBON  ',
            kopLine2: 'DINAS KESEHATAN',
            kopLine3: 'UPTD PUSKESMAS KEJAKSAN',
            kopSub: 'Jl. Siliwangi No. 12 Telp. (0231) 123456',
            kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
            signatureCity: 'Kota Cirebon',
            headTitle: 'Kepala UPTD Puskesmas Kejaksan',
            officerTitle: 'Petugas Arbovirosis',
            officerName: 'Nadia Pramesti, SKM',
            officerNip: '19880101 201402 2 001',
            headOfPuskesmasName: 'dr. Ahmad Fauzi',
            headOfPuskesmasNip: '19750505 200312 1 002',
            headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            saveAsDefault: true,
        });

        expect(valid.success).toBe(true);
        if (valid.success) {
            expect(valid.data.kopLine1).toBe('PEMERINTAH KOTA CIREBON');
            expect(valid.data.signatureCity).toBe('Kota Cirebon');
            expect(valid.data.kopLogoDataUrl).toBe(SAMPLE_PNG_DATA_URL);
            expect(valid.data.saveAsDefault).toBe(true);
        }

        const rejectedSvg = updatePeDocumentMetaSchema.safeParse({
            officerName: 'Budi',
            headSignatureDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
        });
        expect(rejectedSvg.success).toBe(false);

        const emptyOptionals = updatePeDocumentMetaSchema.safeParse({
            kopLine1: '',
            kopLine2: '',
            kopLine3: '',
            kopSub: '',
            kopLogoDataUrl: '',
            headSignatureDataUrl: '',
            officerSignatureDataUrl: '',
            officerName: 'Budi',
            officerNip: '',
            headOfPuskesmasName: '',
            headOfPuskesmasNip: '',
        });
        expect(emptyOptionals.success).toBe(true);
        if (emptyOptionals.success) {
            expect(emptyOptionals.data.saveAsDefault).toBe(false);
        }

        const invalidShortOfficer = updatePeDocumentMetaSchema.safeParse({
            officerName: 'A',
        });
        expect(invalidShortOfficer.success).toBe(false);

        const defaultsWithoutOfficer = savePuskesmasPeDefaultsSchema.safeParse({
            kopLine1: 'PEMERINTAH KOTA CIREBON',
            kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
            headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            officerName: '',
        });
        expect(defaultsWithoutOfficer.success).toBe(true);
    });

    it('accepts optional kop surat fields in createPeSchema', () => {
        const res = createPeSchema.safeParse({
            reportRSId: '11111111-1111-4111-8111-111111111111',
            peDate: '2026-12-09',
            officerName: 'Petugas Satu',
            kopLine1: 'PEMERINTAH KABUPATEN CIREBON',
            kopLine2: 'DINAS KESEHATAN',
            kopLine3: 'UPTD PUSKESMAS SUMBER',
            kopSub: 'Jl. Sunan Malik Ibrahim No. 1',
            households: [
                {
                    address: 'Rumah #1',
                    houseCount: 1,
                    population: 4,
                    larvaCount: 0,
                },
            ],
        });
        expect(res.success).toBe(true);
    });

    it('resolves fallback, Puskesmas defaults, and per-PE overrides including TTD & clear override', () => {
        const fallback = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kejaksan',
            officerName: 'Sari',
        });
        expect(fallback).toEqual({
            kopMode: 'text',
            kopBannerDataUrl: null,
            kopLine1: 'PEMERINTAH KOTA CIREBON',
            kopLine2: DEFAULT_PE_KOP_LINE2,
            kopLine3: 'UPTD PUSKESMAS KEJAKSAN',
            kopSub: DEFAULT_PE_KOP_SUB,
            kopLogoDataUrl: null,
            kopLogoRightDataUrl: null,
            kopLogoSize: 'md',
            kopLine12Weight: 'bold',
            kopAlign: 'center',
            kopBorderStyle: 'double',
            kopFontScale: 'md',
            docFontFamily: 'Helvetica',
            bodyFontSize: 'md',
            showFooter: true,
            footerText: DEFAULT_PE_FOOTER_TEXT,
            signatureCity: 'Kota Cirebon',
            letterDateText: '',
            headPrefix: DEFAULT_PE_HEAD_PREFIX,
            headTitle: 'Kepala UPTD Puskesmas Kejaksan',
            officerTitle: 'Petugas Arbovirosis',
            lampiranOfficerTitle: DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
            officerName: 'Sari',
            officerNip: '',
            headOfPuskesmasName: '',
            headOfPuskesmasNip: '',
            headSignatureDataUrl: null,
            officerSignatureDataUrl: null,
            headUnitLabel: 'UPTD Puskesmas Kejaksan',
            hasCustomLetterhead: false,
            peFormTitle: DEFAULT_PE_FORM_TITLE,
            peFormSubtitle: DEFAULT_PE_FORM_SUBTITLE,
            peBlankoSubtitle: DEFAULT_PE_BLANKO_SUBTITLE,
            peLampiranTag: DEFAULT_PE_LAMPIRAN_TAG,
            peLampiranTitle: DEFAULT_PE_LAMPIRAN_TITLE,
            peLampiranSubtitle: DEFAULT_PE_LAMPIRAN_SUBTITLE,
            peLampiranFootnote: DEFAULT_PE_LAMPIRAN_FOOTNOTE,
            peCustomNotes: '',
            kadinkesNomor: DEFAULT_KADINKES_NOMOR,
            kadinkesLampiran: DEFAULT_KADINKES_LAMPIRAN,
            kadinkesSifat: DEFAULT_KADINKES_SIFAT,
            kadinkesPerihal: DEFAULT_KADINKES_PERIHAL,
            kadinkesKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            kadinkesKepada: DEFAULT_KADINKES_KEPADA,
            kadinkesSalam: DEFAULT_KADINKES_SALAM,
            kadinkesPembuka: DEFAULT_KADINKES_PEMBUKA,
            kadinkesShowTable: true,
            kadinkesShowTindakLanjutBox: true,
            kadinkesTindakLanjutTitle: DEFAULT_KADINKES_TL_TITLE,
            kadinkesTindakLanjutBody: '',
            kadinkesIsiTambahan: '',
            kadinkesPenutup: DEFAULT_KADINKES_PENUTUP,
            kadinkesTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            kadinkesTembusan: '',
            kadinkesSignerMode: 'head_only',
            camatNomor: DEFAULT_CAMAT_NOMOR,
            camatSifat: DEFAULT_CAMAT_SIFAT,
            camatLampiran: DEFAULT_CAMAT_LAMPIRAN,
            camatPerihal: DEFAULT_CAMAT_PERIHAL,
            camatKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            camatKepada: DEFAULT_CAMAT_KEPADA,
            camatSalam: DEFAULT_CAMAT_SALAM,
            camatPembuka: DEFAULT_CAMAT_PEMBUKA,
            camatShowTable: true,
            camatShowDukunganBox: true,
            camatDukunganTitle: DEFAULT_CAMAT_DUKUNGAN_TITLE,
            camatDukunganBody: DEFAULT_CAMAT_DUKUNGAN_BODY,
            camatIsiTambahan: '',
            camatPenutup: DEFAULT_CAMAT_PENUTUP,
            camatTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            camatTembusan: '',
            camatSignerMode: 'both',
            srikandiTanggalText: DEFAULT_SRIKANDI_TANGGAL,
            srikandiNomor: DEFAULT_SRIKANDI_NOMOR,
            srikandiSifat: DEFAULT_SRIKANDI_SIFAT,
            srikandiLampiran: DEFAULT_SRIKANDI_LAMPIRAN,
            srikandiHal: DEFAULT_SRIKANDI_HAL,
            srikandiKepadaPrefix: DEFAULT_SRIKANDI_KEPADA_PREFIX,
            srikandiTujuan: DEFAULT_SRIKANDI_TUJUAN,
            srikandiTujuanKota: '',
            srikandiSalam: DEFAULT_SRIKANDI_SALAM,
            srikandiPembuka: DEFAULT_SRIKANDI_PEMBUKA,
            srikandiShowCaseDetails: true,
            srikandiFoggingDateText: '',
            srikandiIncludeLampiranJentik: true,
            srikandiShowTable: false,
            srikandiShowTindakLanjutBox: false,
            srikandiTindakLanjutTitle: DEFAULT_SRIKANDI_TL_TITLE,
            srikandiTindakLanjutBody: '',
            srikandiIsiTambahan: '',
            srikandiPenutup: DEFAULT_SRIKANDI_PENUTUP,
            srikandiJabatanPengirim: DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
            srikandiTtdPlaceholder: DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
            srikandiNamaPengirim: DEFAULT_SRIKANDI_NAMA_PENGIRIM,
            srikandiPangkatPengirim: DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
            srikandiNipPengirim: DEFAULT_SRIKANDI_NIP_PENGIRIM,
            srikandiTembusanTitle: DEFAULT_SRIKANDI_TEMBUSAN_TITLE,
            srikandiTembusan: '',
            srikandiShowElectronicFooter: false,
            srikandiElectronicFooterText: DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
        });

        const fromDefaults = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kejaksan',
            officerName: 'Sari',
            defaults: {
                kopLine1: 'PEMERINTAH DAERAH KOTA CIREBON',
                kopLine3: 'UPTD PUSKESMAS KEJAKSAN DTP',
                kopSub: 'Jl. Siliwangi No. 99 Cirebon',
                kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                signatureCity: 'Cirebon',
                headTitle: 'Plt. Kepala UPTD Puskesmas Kejaksan',
                officerTitle: 'Petugas Arbovirosis',
                officerNip: '19890101 201501 2 003',
                headOfPuskesmasName: 'dr. Rina Wijaya',
                headOfPuskesmasNip: '19770202 200604 2 001',
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            },
        });
        expect(fromDefaults.kopLogoDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.signatureCity).toBe('Cirebon');
        expect(fromDefaults.headTitle).toBe(
            'Plt. Kepala UPTD Puskesmas Kejaksan',
        );
        expect(fromDefaults.officerTitle).toBe('Petugas Arbovirosis');
        expect(fromDefaults.headSignatureDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.officerSignatureDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.hasCustomLetterhead).toBe(true);

        // Explicit empty string '' clears default signature, banner, & clearable fields on a single PE
        const explicitClearedSig = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kejaksan',
            formData: {
                letterhead: {
                    kopLine3: 'PUSKESMAS PEMBANTU KEBON BARU',
                    headSignatureDataUrl: '',
                    kopBannerDataUrl: '',
                    kadinkesKepadaPrefix: '',
                    camatSifat: '',
                },
            },
            officerName: 'Rudi Hartono',
            defaults: {
                kopLine1: 'PEMERINTAH DAERAH KOTA CIREBON',
                kopLine3: 'UPTD PUSKESMAS KEJAKSAN DTP',
                kopBannerDataUrl: SAMPLE_PNG_DATA_URL,
                kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                kadinkesKepadaPrefix: 'Kepada Yth.',
                camatSifat: 'Penting',
            },
        });
        expect(explicitClearedSig.kopLine3).toBe(
            'PUSKESMAS PEMBANTU KEBON BARU',
        );
        expect(explicitClearedSig.kopLogoDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(explicitClearedSig.kopBannerDataUrl).toBeNull();
        expect(explicitClearedSig.headSignatureDataUrl).toBeNull();
        expect(explicitClearedSig.officerSignatureDataUrl).toBe(
            SAMPLE_PNG_DATA_URL,
        );
        expect(explicitClearedSig.kadinkesKepadaPrefix).toBe('');
        expect(explicitClearedSig.camatSifat).toBe('');
        expect(isValidPeBannerDataUrl(SAMPLE_PNG_DATA_URL)).toBe(true);
    });

    it('extracts letterhead safely from unknown formData', () => {
        expect(extractPeLetterhead(null)).toEqual({});
        expect(
            extractPeLetterhead({
                letterhead: {
                    kopLine1: '  X  ',
                    kopSub: '',
                    kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                    headSignatureDataUrl: 'invalid-url',
                },
            }),
        ).toMatchObject({
            kopLine1: 'X',
            kopSub: undefined,
            kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
            headSignatureDataUrl: undefined,
        });
    });

    it('enforces RBAC for editing PE document metadata', () => {
        const instA = '11111111-1111-4111-8111-111111111111';
        const instB = '22222222-2222-4222-8222-222222222222';

        expect(
            canEditPeDocumentMeta({
                actorRole: 'ADMIN',
                actorInstitutionId: null,
                peInstitutionId: instA,
                assignedPuskesmasId: instA,
            }),
        ).toBe(true);
        expect(
            canEditPeDocumentMeta({
                actorRole: 'DINKES',
                actorInstitutionId: null,
                peInstitutionId: instA,
                assignedPuskesmasId: instA,
            }),
        ).toBe(true);
        expect(
            canEditPeDocumentMeta({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: instA,
                peInstitutionId: instA,
                assignedPuskesmasId: instB,
            }),
        ).toBe(true);
        expect(
            canEditPeDocumentMeta({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: instB,
                peInstitutionId: instA,
                assignedPuskesmasId: instB,
            }),
        ).toBe(true);
        expect(
            canEditPeDocumentMeta({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: instB,
                peInstitutionId: instA,
                assignedPuskesmasId: instA,
            }),
        ).toBe(false);
        expect(
            canEditPeDocumentMeta({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: instA,
                peInstitutionId: instA,
                assignedPuskesmasId: instA,
            }),
        ).toBe(false);
    });

    it('renders PeBlankoDocument with custom kop & signatures into a valid PDF buffer', async () => {
        const meta = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kejaksan',
            officerName: 'Sari Dewi, SKM',
            officerNip: '19900101 201502 2 001',
            headOfPuskesmasName: 'dr. Rina Wijaya',
            headOfPuskesmasNip: '19770202 200604 2 001',
            defaults: {
                kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            },
        });

        const doc = React.createElement(PeBlankoDocument, {
            meta,
            puskesmasName: 'Puskesmas Kejaksan',
            kota: 'Kota Cirebon',
        }) as unknown as Parameters<typeof renderToBuffer>[0];

        const buffer = await renderToBuffer(doc);
        expect(Buffer.from(buffer).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );
        expect(buffer.byteLength).toBeGreaterThan(2000);
    });

    it('interpolates letter template variables cleanly', () => {
        const rendered = interpolatePeLetterTemplate(
            'Kasus {{NOMOR_LAPORAN}} di Kel. {{kelurahan}}, ABJ {{abj}}% ({{unknown}}), telp {{empty}}',
            {
                nomor_laporan: 'DBD-2026-001',
                kelurahan: 'Kejaksan',
                abj: 94.5,
                empty: '',
            },
        );
        expect(rendered).toBe(
            'Kasus DBD-2026-001 di Kel. Kejaksan, ABJ 94.5% ({{unknown}}), telp -',
        );
    });

    it('renders SuratHasilKadinkesDocument and SuratCamatLurahDocument with custom kop, dual logos, and tembusan', async () => {
        const mockReport = {
            id: '11111111-1111-4111-8111-111111111111',
            reportNumber: 'DBD-2026-0099',
            caseType: 'DBD',
            diagnosis: 'DBD Grade I',
            kelurahan: 'Kejaksan',
            kecamatan: 'Kejaksan',
            kota: 'Kota Cirebon',
            provinsi: 'Jawa Barat',
            institutionName: 'RSUD Gunung Jati',
            sourceFacilityName: 'RSUD Gunung Jati',
            assignedPuskesmasName: 'Puskesmas Kejaksan',
            patient: {
                name: 'Budi Santoso',
                nik: '3274010101010001',
                age: 12,
                gender: 'L',
                address: 'Jl. Kartini No. 10',
            },
            foggingCycles: [],
            pe: {
                id: '22222222-2222-4222-8222-222222222222',
                peDate: new Date('2026-12-09'),
                abj: '92.5',
                houseIndex: '7.5',
                containerIndex: '6.0',
                breteauIndex: '10.0',
                housesInspected: 40,
                housesPositive: 3,
                containersInspected: 80,
                containersPositive: 5,
                transmissionRisk: 'POSITIF_PENULARAN',
                foggingRecommended: true,
                officerName: 'Sari Dewi, SKM',
                officerNip: '19900101 201502 2 001',
                headOfPuskesmasName: 'dr. Rina Wijaya',
                headOfPuskesmasNip: '19770202 200604 2 001',
                recommendation: 'Lakukan fogging fokus 2 siklus dan PSN.',
                formData: {
                    letterhead: {
                        kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                        kopLogoRightDataUrl: SAMPLE_PNG_DATA_URL,
                        kopAlign: 'left',
                        kopBorderStyle: 'thick',
                        kopFontScale: 'lg',
                        footerText: 'Custom Footer Puskesmas Kejaksan',
                        kadinkesSifat: 'Segera',
                        kadinkesPembuka:
                            'Laporan khusus kasus {{nomor_laporan}} di Kel. {{kelurahan}}.',
                        kadinkesTembusan: '1. Arsip\n2. Camat Kejaksan',
                        camatLampiran: '1 lembar peta lokasi',
                        camatTembusan: '1. Kepala Dinas Kesehatan',
                    },
                },
            },
        } as unknown as ReportDetail;

        const kadinkesDoc = React.createElement(SuratHasilKadinkesDocument, {
            report: mockReport,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        const kadinkesBuf = await renderToBuffer(kadinkesDoc);
        expect(Buffer.from(kadinkesBuf).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );

        const camatDoc = React.createElement(SuratCamatLurahDocument, {
            report: mockReport,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        const camatBuf = await renderToBuffer(camatDoc);
        expect(Buffer.from(camatBuf).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );
    });

    it('renders PeLengkapDocument with banner kop, Times-Roman font, hidden tables, isiTambahan, and disabled footer', async () => {
        const bannerReport = {
            id: '11111111-1111-4111-8111-111111111111',
            reportNumber: 'DBD-2026-0100',
            caseType: 'DBD',
            diagnosis: 'DBD',
            kelurahan: 'Kesambi',
            kecamatan: 'Kesambi',
            kota: 'Kota Cirebon',
            provinsi: 'Jawa Barat',
            institutionName: 'RSUD Gunung Jati',
            sourceFacilityName: 'RSUD Gunung Jati',
            assignedPuskesmasName: 'Puskesmas Kesambi',
            patient: {
                name: 'Siti Aisyah',
                nik: '3274010101010002',
                age: 20,
                gender: 'P',
                address: 'Jl. Sudarsono No. 4',
            },
            foggingCycles: [],
            pe: {
                id: '22222222-2222-4222-8222-222222222222',
                peDate: new Date('2026-12-10'),
                abj: '96.0',
                houseIndex: '4.0',
                containerIndex: '3.0',
                breteauIndex: '5.0',
                housesInspected: 40,
                housesPositive: 2,
                containersInspected: 80,
                containersPositive: 3,
                transmissionRisk: 'NEGATIF_PENULARAN',
                foggingRecommended: false,
                officerName: 'Petugas Kesambi',
                officerNip: '19900101 201502 2 001',
                headOfPuskesmasName: 'dr. Kepala Kesambi',
                headOfPuskesmasNip: '19770202 200604 2 001',
                recommendation: 'Lakukan PSN 3M Plus.',
                formData: {
                    letterhead: {
                        kopMode: 'banner',
                        kopBannerDataUrl: SAMPLE_PNG_DATA_URL,
                        kopBorderStyle: 'none',
                        docFontFamily: 'Times-Roman',
                        bodyFontSize: 'lg',
                        showFooter: false,
                        peCustomNotes:
                            'Catatan khusus PE {{nomor_laporan}} ({{petugas_pe}})',
                        kadinkesShowTable: false,
                        kadinkesShowTindakLanjutBox: false,
                        kadinkesIsiTambahan:
                            'Isi bebas tambahan ke Kadinkes untuk NIK {{nik}}.',
                        kadinkesSignerMode: 'both',
                        camatShowTable: false,
                        camatShowDukunganBox: false,
                        camatIsiTambahan: 'Isi bebas tambahan ke Camat.',
                        camatSignerMode: 'head_only',
                    },
                },
            },
        } as unknown as ReportDetail;

        const fullDoc = React.createElement(PeLengkapDocument, {
            report: bannerReport,
            households: [
                {
                    address: 'Jl. Sudarsono No. 5',
                    houseCount: 1,
                    population: 4,
                    larvaCount: 0,
                    larvaType: null,
                    abateUsed: false,
                },
            ],
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        const buf = await renderToBuffer(fullDoc);
        expect(Buffer.from(buf).subarray(0, 5).toString('ascii')).toBe('%PDF-');
        expect(buf.byteLength).toBeGreaterThan(2000);
    });

    it('validates Kemenkes Lampiran 1 multi-suspect household fields, summarizes contacts per person, and renders PeLampiranDocument', async () => {
        const parsed = householdSchema.safeParse({
            address: 'Bpk. Budi / Jl. Melati No. 5',
            houseCount: 1,
            population: 5,
            larvaCount: 1,
            larvaType: 'Aedes aegypti',
            abateUsed: true,
            insidePositive: true,
            outsidePositive: false,
            containersChecked: 3,
            positiveContainers: 1,
            suspects: [
                {
                    name: 'An. Siti',
                    age: 9,
                    hasFever: true,
                    hasBleedingOrTourniquet: true,
                    rdtNs1Positive: true,
                },
                {
                    name: 'An. Dani',
                    age: 6,
                    hasFever: true,
                    hasBleedingOrTourniquet: false,
                    rdtNs1Positive: false,
                },
                {
                    name: 'Ibu Ani',
                    age: 34,
                    hasFever: true,
                    hasBleedingOrTourniquet: false,
                    rdtNs1Positive: false,
                },
            ],
            notes: 'Bak mandi positif jentik',
        });
        expect(parsed.success).toBe(true);

        // Legacy single-suspect normalization
        expect(
            normalizeHouseholdSuspects({
                suspectName: 'Pak Ahmad',
                suspectAge: 40,
                hasFeverContact: true,
                tourniquetPositive: true,
            }),
        ).toEqual([
            {
                name: 'Pak Ahmad',
                age: 40,
                hasFever: true,
                hasBleedingOrTourniquet: true,
            },
        ]);

        const extracted = extractPeHouseholdDetails({
            householdDetails: [
                {
                    containersChecked: 3,
                    positiveContainers: 1,
                    insidePositive: true,
                    outsidePositive: false,
                    suspects: [
                        {
                            name: 'An. Siti',
                            age: 9,
                            hasFever: true,
                            hasBleedingOrTourniquet: true,
                            rdtNs1Positive: true,
                        },
                        {
                            name: 'An. Dani',
                            age: 6,
                            hasFever: true,
                        },
                    ],
                    notes: 'Bak mandi positif jentik',
                },
                null,
            ],
        });
        expect(extracted).toHaveLength(2);
        expect(extracted[0]?.suspects).toHaveLength(2);
        expect(extracted[1]).toEqual({});

        // 1 house with 3 fever suspects must count as 3 individual fever suspects
        const summary = summarizePeHouseholdContacts([
            {
                insidePositive: true,
                abateUsed: true,
                suspects: [
                    {
                        name: 'An. Siti',
                        hasFever: true,
                        hasBleedingOrTourniquet: true,
                        rdtNs1Positive: true,
                    },
                    { name: 'An. Dani', hasFever: true },
                    { name: 'Ibu Ani', hasFever: true },
                ],
            },
            {
                outsidePositive: true,
                abateUsed: false,
            },
        ]);
        expect(summary).toEqual({
            totalSuspectsCount: 3,
            housesWithSuspectsCount: 1,
            feverSuspectsCount: 3,
            feverHousesCount: 1,
            bleedingOrTourniquetCount: 1,
            otherDengueCount: 1,
            abateCount: 1,
            insidePositiveHouses: 1,
            outsidePositiveHouses: 1,
        });

        const pdfDoc = React.createElement(PeLampiranDocument, {
            report: {
                id: '11111111-1111-4111-8111-111111111111',
                reportNumber: 'DBD-2026-0888',
                caseType: 'DBD',
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
                assignedPuskesmasName: 'Puskesmas Kesambi',
                patient: {
                    name: 'Rani',
                    nik: '3274010101010008',
                    age: 11,
                    gender: 'P',
                    address: 'Jl. Sudarsono No. 8',
                },
                foggingCycles: [],
                pe: {
                    id: '22222222-2222-4222-8222-222222222222',
                    peDate: new Date('2026-12-10'),
                    abj: '92.5',
                    houseIndex: '7.5',
                    containerIndex: '5.0',
                    breteauIndex: '10.0',
                    housesInspected: 1,
                    housesPositive: 1,
                    transmissionRisk: 'POSITIF_PENULARAN',
                    foggingRecommended: true,
                    officerName: 'Petugas PE',
                    recommendation: 'Fogging Fokus & PSN 3M Plus',
                },
            } as unknown as ReportDetail,
            households: [
                {
                    address: 'Bpk. Budi',
                    houseCount: 1,
                    population: 5,
                    larvaCount: 1,
                    larvaType: 'Aedes aegypti',
                    abateUsed: true,
                    containersChecked: 3,
                    positiveContainers: 1,
                    insidePositive: true,
                    outsidePositive: false,
                    suspects: [
                        {
                            name: 'An. Siti',
                            age: 9,
                            hasFever: true,
                            hasBleedingOrTourniquet: true,
                            rdtNs1Positive: true,
                        },
                        { name: 'An. Dani', age: 6, hasFever: true },
                    ],
                    notes: 'Bak mandi positif jentik',
                },
            ],
        }) as unknown as Parameters<typeof renderToBuffer>[0];

        const pdfBuf = await renderToBuffer(pdfDoc);
        expect(Buffer.from(pdfBuf).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );
        expect(pdfBuf.byteLength).toBeGreaterThan(2000);
    });

    it('preserves row ordering and exact per-row metadata on scrambled DB order, counts TPA(+)-only houses as positive, and preserves draft spaces', () => {
        const sameTime = new Date('2026-12-10T05:00:00Z');
        // Simulate Postgres returning rows in arbitrary UUID order instead of insertion order
        const scrambledRows = [
            {
                id: 'uuid-3',
                address: 'Pak RT 03',
                houseCount: 1,
                population: 3,
                larvaCount: 0,
                larvaType: null,
                abateUsed: false,
                createdAt: sameTime,
            },
            {
                id: 'uuid-1',
                address: 'Ibu Siti',
                houseCount: 1,
                population: 5,
                larvaCount: 1,
                larvaType: 'Aedes aegypti',
                abateUsed: true,
                createdAt: sameTime,
            },
            {
                id: 'uuid-2',
                address: 'Bpk. Anton',
                houseCount: 1,
                population: 4,
                larvaCount: 0,
                larvaType: null,
                abateUsed: false,
                createdAt: sameTime,
            },
        ];

        const merged = mergePeHouseholdsWithDetails(scrambledRows, {
            householdDetails: [
                {
                    surveyId: 'uuid-1',
                    rowIndex: 0,
                    address: 'Ibu Siti',
                    containersChecked: 4,
                    positiveContainers: 2,
                    insidePositive: true,
                    suspects: [{ name: 'An. Rara', hasFever: true }],
                },
                {
                    surveyId: 'uuid-2',
                    rowIndex: 1,
                    address: 'Bpk. Anton',
                    containersChecked: 2,
                    positiveContainers: 0,
                },
                {
                    surveyId: 'uuid-3',
                    rowIndex: 2,
                    address: 'Pak RT 03',
                    containersChecked: 3,
                    positiveContainers: 0,
                },
            ],
        });

        expect(merged.map((m) => m.address)).toEqual([
            'Ibu Siti',
            'Bpk. Anton',
            'Pak RT 03',
        ]);
        expect(merged[0]?.positiveContainers).toBe(2);
        expect(merged[0]?.suspects[0]?.name).toBe('An. Rara');
        expect(merged[1]?.containersChecked).toBe(2);
        expect(merged[2]?.containersChecked).toBe(3);

        // Legacy fallback: scrambled "Rumah #N" rows without surveyId
        const legacyMerged = mergePeHouseholdsWithDetails(
            [
                { ...scrambledRows[0], id: 'l3', address: 'Rumah #3' },
                { ...scrambledRows[1], id: 'l1', address: 'Rumah #1' },
                { ...scrambledRows[2], id: 'l2', address: 'Rumah #2' },
            ],
            {
                householdDetails: [
                    {
                        address: 'Rumah #1',
                        positiveContainers: 1,
                        insidePositive: true,
                    },
                    { address: 'Rumah #2', positiveContainers: 0 },
                    { address: 'Rumah #3', positiveContainers: 0 },
                ],
            },
        );
        expect(legacyMerged.map((m) => m.address)).toEqual([
            'Rumah #1',
            'Rumah #2',
            'Rumah #3',
        ]);
        expect(legacyMerged[0]?.positiveContainers).toBe(1);

        // TPA (+) > 0 without insidePositive/outsidePositive ticked must still count as positive house identically
        const surveyRows = buildEntomologySurveyRows([
            {
                address: 'Rumah #1',
                houseCount: 1,
                larvaCount: 0,
                insidePositive: false,
                outsidePositive: false,
                containersChecked: 2,
                positiveContainers: 1,
            },
            {
                address: 'Rumah #2',
                houseCount: 1,
                larvaCount: 0,
                insidePositive: false,
                outsidePositive: false,
                containersChecked: 2,
                positiveContainers: 0,
            },
        ]);
        const calc = calculateEntomologyMetrics(surveyRows, false, 0);
        expect(calc.positiveHousesCount).toBe(1);
        expect(calc.abj).toBe(50);
        expect(calc.hi).toBe(50);
        expect(calc.ci).toBe(25);
        expect(calc.bi).toBe(50);

        // preserveDraftStrings keeps trailing spaces while typing suspect names
        expect(
            normalizeHouseholdSuspects(
                { suspects: [{ name: 'Budi ' }] },
                { preserveDraftStrings: true },
            )[0]?.name,
        ).toBe('Budi ');
        expect(
            normalizeHouseholdSuspects({ suspects: [{ name: 'Budi ' }] })[0]
                ?.name,
        ).toBe('Budi');
    });
});
