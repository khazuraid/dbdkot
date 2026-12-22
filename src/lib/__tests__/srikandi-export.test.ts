// biome-ignore-all lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value
import { renderToBuffer } from '@react-pdf/renderer';
import JSZip from 'jszip';
import React from 'react';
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
    DEFAULT_SRIKANDI_SALAM,
    DEFAULT_SRIKANDI_SIFAT,
    DEFAULT_SRIKANDI_TANGGAL,
    DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
    DEFAULT_SRIKANDI_TUJUAN,
    resolvePeDocumentMeta,
    SRIKANDI_TTE_VARIABLES,
} from '../domain/form-contracts';
import type { ReportDetail } from '../domain/report-detail';
import {
    type PeHouseholdPdfRow,
    SuratSrikandiDocument,
    SuratSrikandiTemplateDocument,
} from '../pdf/kemenkes-templates';

const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const MOCK_HOUSEHOLDS: PeHouseholdPdfRow[] = [
    {
        address: 'Bp. Rudi / Jl. Sudarsono No. 5',
        houseCount: 1,
        population: 4,
        larvaCount: 2,
        larvaType: 'Aedes aegypti',
        abateUsed: true,
        containersChecked: 4,
        positiveContainers: 2,
        insidePositive: true,
        outsidePositive: false,
        suspects: [
            {
                name: 'Siti Aminah',
                age: 19,
                hasFever: true,
                hasBleedingOrTourniquet: false,
                rdtNs1Positive: false,
            },
        ],
        notes: 'Bak mandi positif jentik',
    },
    {
        address: 'Ibu Yanti / Jl. Sudarsono No. 6',
        houseCount: 1,
        population: 3,
        larvaCount: 0,
        larvaType: null,
        abateUsed: false,
        containersChecked: 3,
        positiveContainers: 0,
        insidePositive: false,
        outsidePositive: false,
        notes: 'Bersih',
    },
];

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
        expect(meta.srikandiSalam).toBe(DEFAULT_SRIKANDI_SALAM);
        expect(meta.srikandiShowCaseDetails).toBe(true);
        expect(meta.srikandiIncludeLampiranJentik).toBe(true);
        expect(meta.srikandiShowTable).toBe(false);
        expect(meta.srikandiShowTindakLanjutBox).toBe(false);
        expect(meta.srikandiElectronicFooterText).toBe(
            DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
        );
        expect(SRIKANDI_TTE_VARIABLES.length).toBeGreaterThanOrEqual(10);

        const withoutLampiran = resolvePeDocumentMeta({
            formData: {
                letterhead: {
                    srikandiIncludeLampiranJentik: false,
                },
            },
        });
        expect(withoutLampiran.srikandiIncludeLampiranJentik).toBe(false);

        const cleared = resolvePeDocumentMeta({
            formData: {
                letterhead: {
                    srikandiSifat: '',
                    srikandiLampiran: '',
                    srikandiSalam: '',
                    srikandiPangkatPengirim: '',
                    srikandiNipPengirim: '',
                },
            },
        });
        expect(cleared.srikandiSifat).toBe('');
        expect(cleared.srikandiLampiran).toBe('');
        expect(cleared.srikandiSalam).toBe('');
        expect(cleared.srikandiPangkatPengirim).toBe('');
        expect(cleared.srikandiNipPengirim).toBe('');
    });

    it('renders SuratSrikandiDocument and SuratSrikandiTemplateDocument to valid PDF buffers', async () => {
        const casePdf = await renderToBuffer(
            React.createElement(SuratSrikandiDocument, {
                report: MOCK_REPORT,
                households: MOCK_HOUSEHOLDS,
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
            households: MOCK_HOUSEHOLDS,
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

        // Official Dinas format: Identitas Penderita, Kesimpulan, Checklist 4 Kegiatan, XML '&' escaped
        expect(docXml).toContain('Dengan hormat,');
        expect(docXml).toContain('Ahmad &amp; Putra');
        expect(docXml).toContain('34 tahun');
        expect(docXml).toContain('Karyamulya');
        expect(docXml).toContain('<w:strike/>');
        expect(docXml).toContain(
            '<w:t xml:space="preserve">tidak terdapat</w:t>',
        );
        expect(docXml).toContain('Penyuluhan kepada masyarakat.');
        expect(docXml).toContain('Pemberantasan Sarang Nyamuk (PSN 3M Plus).');
        expect(docXml).toContain('Larvasidasi.');
        expect(docXml).toContain('Pengasapan (fogging)');
        expect(docXml).toContain('*) Coret yang tidak perlu.');
        expect(docXml).toContain('Balai Sertifikasi Elektronik (BSrE)');
        expect(docXml).toContain('<w:br w:type="page"/>');
        expect(docXml).toContain('FORMULIR PENYELIDIKAN EPIDEMIOLOGIS (PE)');
        expect(docXml).toContain('Bp. Rudi / Jl. Sudarsono No. 5');
        expect(docXml).toContain('Kesimpulan Tindak Lanjut');
        expect(docXml).toContain('Petugas Pelaksana PE');

        const noLampiranMeta = {
            ...meta,
            srikandiIncludeLampiranJentik: false,
        };
        const noLampiranDocx = buildSuratSrikandiDocx({
            report: MOCK_REPORT,
            households: MOCK_HOUSEHOLDS,
            meta: noLampiranMeta,
        });
        const noLampiranZip = await JSZip.loadAsync(noLampiranDocx);
        const noLampiranXml =
            (await noLampiranZip.file('word/document.xml')?.async('string')) ??
            '';
        expect(noLampiranXml).not.toContain('<w:br w:type="page"/>');
        expect(noLampiranXml).not.toContain(
            'FORMULIR PENYELIDIKAN EPIDEMIOLOGIS (PE)',
        );

        // Negative transmission case strikes through "terdapat" instead of "tidak terdapat"
        const negReport = {
            ...MOCK_REPORT,
            pe: {
                ...MOCK_REPORT.pe!,
                transmissionRisk: 'NEGATIF_PENULARAN',
                foggingRecommended: false,
                housesPositive: 0,
            },
        } as unknown as ReportDetail;
        const negDocx = buildSuratSrikandiDocx({ report: negReport, meta });
        const negZip = await JSZip.loadAsync(negDocx);
        const negXml =
            (await negZip.file('word/document.xml')?.async('string')) ?? '';
        expect(negXml).toContain(
            '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:strike/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr><w:t xml:space="preserve">terdapat</w:t>',
        );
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
        expect(tplDocXml).toContain('terdapat / tidak terdapat*)');
        expect(tplDocXml).toContain('<w:br w:type="page"/>');
        expect(tplDocXml).toContain('TOTAL (20 Rumah)');
        expect(tplDocXml).not.toContain('>✓<');

        const kadinkesDocx = buildSuratKadinkesDocx({
            report: MOCK_REPORT,
            households: MOCK_HOUSEHOLDS,
            meta: bannerMeta,
        });
        const kZip = await JSZip.loadAsync(kadinkesDocx);
        const kDocXml =
            (await kZip.file('word/document.xml')?.async('string')) ?? '';
        expect(kDocXml).toContain('DBD-2026-0777');
        expect(kDocXml).toContain('<w:br w:type="page"/>');
        expect(kDocXml).toContain('Bp. Rudi / Jl. Sudarsono No. 5');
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
