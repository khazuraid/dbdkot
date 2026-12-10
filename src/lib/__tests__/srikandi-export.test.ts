import React from 'react';
import JSZip from 'jszip';
import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import {
    buildSuratCamatLurahDocx,
    buildSuratKadinkesDocx,
    buildSuratSrikandiDocx,
} from '../docx/pe-letter-docx';
import {
    DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
    DEFAULT_SRIKANDI_HAL,
    DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
    DEFAULT_SRIKANDI_KEPADA_PREFIX,
    DEFAULT_SRIKANDI_LAMPIRAN,
    DEFAULT_SRIKANDI_NAMA_PENGIRIM,
    DEFAULT_SRIKANDI_NIP_PENGIRIM,
    DEFAULT_SRIKANDI_NOMOR,
    DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
    DEFAULT_SRIKANDI_SIFAT,
    DEFAULT_SRIKANDI_TANGGAL,
    DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
    DEFAULT_SRIKANDI_TUJUAN,
    SRIKANDI_TTE_VARIABLES,
    resolvePeDocumentMeta,
} from '../domain/form-contracts';
import type { ReportDetail } from '../domain/report-detail';
import {
    SuratSrikandiDocument,
    SuratSrikandiTemplateDocument,
} from '../pdf/kemenkes-templates';

const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const MOCK_REPORT = {
    id: '11111111-1111-4111-8111-111111111111',
    reportNumber: 'DBD-2026-0777',
    caseType: 'DBD',
    diagnosis: 'DBD Grade I',
    kelurahan: 'Karyamulya',
    kecamatan: 'Kesambi',
    kota: 'Kota Cirebon',
    provinsi: 'Jawa Barat',
    institutionName: 'RSUD Gunung Jati',
    sourceFacilityName: 'RSUD Gunung Jati',
    assignedPuskesmasName: 'Puskesmas Kesambi',
    patient: {
        name: 'Ahmad & Putra',
        nik: '3274010101010009',
        age: 34,
        gender: 'L',
        address: 'Jl. Sudarsono No. 4 RT 05 RW 06',
    },
    foggingCycles: [],
    pe: {
        id: '22222222-2222-4222-8222-222222222222',
        peDate: new Date('2026-12-10'),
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
        recommendation: 'Lakukan PSN 3M Plus & Fogging Fokus 2 siklus.',
        formData: {
            letterhead: {
                kopLine1: 'PEMERINTAH KOTA CIREBON',
                kopLine2: 'DINAS KESEHATAN',
                kopLine3: 'PUSKESMAS KESAMBI',
                kopSub: 'Jl. Sudarsono No 04 Telp. (0231) 211548\nEmail: puskesmaskesambi@cirebonkota.go.id Website: puskesmaskesambi.cirebonkota.go.id',
                kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                signatureCity: 'Cirebon',
                docFontFamily: 'Times-Roman',
                srikandiShowElectronicFooter: true,
                srikandiTembusan: '${tembusan}',
            },
        },
    },
} as unknown as ReportDetail;

describe('SRIKANDI TTE format & PDF/DOCX exports', () => {
    it('resolves SRIKANDI defaults, preserves tokens, and supports clearable fields', () => {
        const meta = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kesambi',
        });

        expect(meta.srikandiTanggalText).toBe(DEFAULT_SRIKANDI_TANGGAL);
        expect(meta.srikandiNomor).toBe(DEFAULT_SRIKANDI_NOMOR);
        expect(meta.srikandiSifat).toBe(DEFAULT_SRIKANDI_SIFAT);
        expect(meta.srikandiLampiran).toBe(DEFAULT_SRIKANDI_LAMPIRAN);
        expect(meta.srikandiHal).toBe(DEFAULT_SRIKANDI_HAL);
        expect(meta.srikandiKepadaPrefix).toBe(DEFAULT_SRIKANDI_KEPADA_PREFIX);
        expect(meta.srikandiTujuan).toBe(DEFAULT_SRIKANDI_TUJUAN);
        expect(meta.srikandiJabatanPengirim).toBe(
            DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
        );
        expect(meta.srikandiTtdPlaceholder).toBe(
            DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
        );
        expect(meta.srikandiNamaPengirim).toBe(DEFAULT_SRIKANDI_NAMA_PENGIRIM);
        expect(meta.srikandiPangkatPengirim).toBe(
            DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
        );
        expect(meta.srikandiNipPengirim).toBe(DEFAULT_SRIKANDI_NIP_PENGIRIM);
        expect(meta.srikandiElectronicFooterText).toBe(
            DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
        );
        expect(SRIKANDI_TTE_VARIABLES.length).toBeGreaterThanOrEqual(10);

        const cleared = resolvePeDocumentMeta({
            formData: {
                letterhead: {
                    srikandiSifat: '',
                    srikandiLampiran: '',
                    srikandiPangkatPengirim: '',
                    srikandiNipPengirim: '',
                },
            },
        });
        expect(cleared.srikandiSifat).toBe('');
        expect(cleared.srikandiLampiran).toBe('');
        expect(cleared.srikandiPangkatPengirim).toBe('');
        expect(cleared.srikandiNipPengirim).toBe('');
    });

    it('renders SuratSrikandiDocument and SuratSrikandiTemplateDocument to valid PDF buffers', async () => {
        const casePdf = await renderToBuffer(
            React.createElement(SuratSrikandiDocument, {
                report: MOCK_REPORT,
            }) as unknown as Parameters<typeof renderToBuffer>[0],
        );
        expect(Buffer.from(casePdf).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );
        expect(casePdf.byteLength).toBeGreaterThan(1500);

        const tplMeta = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kesambi',
            defaults: {
                kopMode: 'banner',
                kopBannerDataUrl: SAMPLE_PNG_DATA_URL,
                signatureCity: 'Cirebon',
            },
        });
        const tplPdf = await renderToBuffer(
            React.createElement(SuratSrikandiTemplateDocument, {
                meta: tplMeta,
                puskesmasName: 'Puskesmas Kesambi',
                kota: 'Kota Cirebon',
            }) as unknown as Parameters<typeof renderToBuffer>[0],
        );
        expect(Buffer.from(tplPdf).subarray(0, 5).toString('ascii')).toBe(
            '%PDF-',
        );
        expect(tplPdf.byteLength).toBeGreaterThan(1500);
    });

    it('builds valid SRIKANDI .docx with intact unsplit ${...} XML runs, interpolated PE data, and embedded media', async () => {
        const meta = resolvePeDocumentMeta({
            formData: MOCK_REPORT.pe?.formData,
            officerName: MOCK_REPORT.pe?.officerName,
            officerNip: MOCK_REPORT.pe?.officerNip,
            headOfPuskesmasName: MOCK_REPORT.pe?.headOfPuskesmasName,
            headOfPuskesmasNip: MOCK_REPORT.pe?.headOfPuskesmasNip,
            kota: MOCK_REPORT.kota,
            puskesmasName: MOCK_REPORT.assignedPuskesmasName,
        });

        const docxBuf = buildSuratSrikandiDocx({
            report: MOCK_REPORT,
            meta,
        });
        expect(docxBuf.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');

        const zip = await JSZip.loadAsync(docxBuf);
        expect(zip.file('[Content_Types].xml')).not.toBeNull();
        expect(zip.file('_rels/.rels')).not.toBeNull();
        expect(zip.file('word/styles.xml')).not.toBeNull();
        expect(zip.file('word/_rels/document.xml.rels')).not.toBeNull();
        expect(zip.file('word/media/image1.png')).not.toBeNull();

        const relsXml =
            (await zip.file('word/_rels/document.xml.rels')?.async('string')) ??
            '';
        expect(relsXml).toContain('media/image1.png');

        const docXml =
            (await zip.file('word/document.xml')?.async('string')) ?? '';

        // Every SRIKANDI token must appear intact inside a single <w:t> run (never split!)
        const expectedRuns = [
            'Cirebon, ${tanggal_naskah}',
            '${nomor_naskah}',
            '${sifat}',
            '${hal}',
            'Yth. ${jabatan_tujuan}',
            '${jabatan_pengirim},',
            '${ttd_pengirim}',
            '${nama_pengirim}',
            '${pangkat_pengirim}',
            'NIP. ${nip_pengirim}',
            '${tembusan}',
        ];
        for (const tokenText of expectedRuns) {
            expect(docXml).toContain(
                `<w:t xml:space="preserve">${tokenText}</w:t>`,
            );
        }

        // Case variables {{...}} interpolated & XML '&' escaped properly
        expect(docXml).toContain('DBD-2026-0777');
        expect(docXml).toContain('Ahmad &amp; Putra');
        expect(docXml).toContain('Balai Sertifikasi Elektronik (BSrE)');
    });

    it('builds standalone SRIKANDI template, Kadinkes, and Camat/Lurah .docx files cleanly', async () => {
        const bannerMeta = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kesambi',
            defaults: {
                kopMode: 'banner',
                kopBannerDataUrl: SAMPLE_PNG_DATA_URL,
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                headOfPuskesmasName: 'dr. Rina Wijaya',
                officerName: 'Sari Dewi, SKM',
            },
        });

        const templateDocx = buildSuratSrikandiDocx({
            report: null,
            meta: bannerMeta,
            puskesmasName: 'Puskesmas Kesambi',
            kota: 'Kota Cirebon',
        });
        const tplZip = await JSZip.loadAsync(templateDocx);
        const tplDocXml =
            (await tplZip.file('word/document.xml')?.async('string')) ?? '';
        expect(tplZip.file('word/media/image1.png')).not.toBeNull();
        expect(tplDocXml).toContain('${nomor_naskah}');
        expect(tplDocXml).toContain('${ttd_pengirim}');

        const kadinkesDocx = buildSuratKadinkesDocx({
            report: MOCK_REPORT,
            meta: bannerMeta,
        });
        const kZip = await JSZip.loadAsync(kadinkesDocx);
        const kDocXml =
            (await kZip.file('word/document.xml')?.async('string')) ?? '';
        expect(kDocXml).toContain('DBD-2026-0777');
        expect(kZip.file('word/media/image2.png')).not.toBeNull();

        const camatDocx = buildSuratCamatLurahDocx({
            report: MOCK_REPORT,
            meta: bannerMeta,
        });
        const cZip = await JSZip.loadAsync(camatDocx);
        const cDocXml =
            (await cZip.file('word/document.xml')?.async('string')) ?? '';
        expect(cDocXml).toContain('DBD-2026-0777');
    });
});
