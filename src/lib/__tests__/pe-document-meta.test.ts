import React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import {
    canEditPeDocumentMeta,
    createPeSchema,
    DEFAULT_PE_KOP_LINE2,
    DEFAULT_PE_KOP_SUB,
    extractPeLetterhead,
    isValidPeImageDataUrl,
    resolvePeDocumentMeta,
    savePuskesmasPeDefaultsSchema,
    updatePeDocumentMetaSchema,
} from '../domain/form-contracts';
import { PeBlankoDocument } from '../pdf/kemenkes-templates';

// 1x1 transparent PNG data URI
const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('PE document meta, TTD, & offline format contracts', () => {
    it('validates PNG/JPEG signature & logo data URLs strictly', () => {
        expect(isValidPeImageDataUrl(SAMPLE_PNG_DATA_URL)).toBe(true);
        expect(
            isValidPeImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
        ).toBe(true);
        expect(isValidPeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(
            false,
        );
        expect(isValidPeImageDataUrl('https://evil.example/sig.png')).toBe(false);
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
            officerTitle: 'Petugas Surveilans DBD',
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
            kopLine1: 'PEMERINTAH KOTA CIREBON',
            kopLine2: DEFAULT_PE_KOP_LINE2,
            kopLine3: 'UPTD PUSKESMAS KEJAKSAN',
            kopSub: DEFAULT_PE_KOP_SUB,
            kopLogoDataUrl: null,
            signatureCity: 'Kota Cirebon',
            headTitle: 'Kepala UPTD Puskesmas Kejaksan',
            officerTitle: 'Pengelola Program Surveilans / DBD',
            officerName: 'Sari',
            officerNip: '',
            headOfPuskesmasName: '',
            headOfPuskesmasNip: '',
            headSignatureDataUrl: null,
            officerSignatureDataUrl: null,
            headUnitLabel: 'UPTD Puskesmas Kejaksan',
            hasCustomLetterhead: false,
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
                officerTitle: 'Pemegang Program DBD',
                officerNip: '19890101 201501 2 003',
                headOfPuskesmasName: 'dr. Rina Wijaya',
                headOfPuskesmasNip: '19770202 200604 2 001',
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            },
        });
        expect(fromDefaults.kopLogoDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.signatureCity).toBe('Cirebon');
        expect(fromDefaults.headTitle).toBe('Plt. Kepala UPTD Puskesmas Kejaksan');
        expect(fromDefaults.officerTitle).toBe('Pemegang Program DBD');
        expect(fromDefaults.headSignatureDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.officerSignatureDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(fromDefaults.hasCustomLetterhead).toBe(true);

        // Explicit empty string '' clears default signature on a single PE
        const explicitClearedSig = resolvePeDocumentMeta({
            kota: 'Kota Cirebon',
            puskesmasName: 'Puskesmas Kejaksan',
            formData: {
                letterhead: {
                    kopLine3: 'PUSKESMAS PEMBANTU KEBON BARU',
                    headSignatureDataUrl: '',
                },
            },
            officerName: 'Rudi Hartono',
            defaults: {
                kopLine1: 'PEMERINTAH DAERAH KOTA CIREBON',
                kopLine3: 'UPTD PUSKESMAS KEJAKSAN DTP',
                kopLogoDataUrl: SAMPLE_PNG_DATA_URL,
                headSignatureDataUrl: SAMPLE_PNG_DATA_URL,
                officerSignatureDataUrl: SAMPLE_PNG_DATA_URL,
            },
        });
        expect(explicitClearedSig.kopLine3).toBe('PUSKESMAS PEMBANTU KEBON BARU');
        expect(explicitClearedSig.kopLogoDataUrl).toBe(SAMPLE_PNG_DATA_URL);
        expect(explicitClearedSig.headSignatureDataUrl).toBeNull();
        expect(explicitClearedSig.officerSignatureDataUrl).toBe(SAMPLE_PNG_DATA_URL);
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
});
