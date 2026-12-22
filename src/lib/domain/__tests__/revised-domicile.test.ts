import { describe, expect, it } from 'vitest';
import {
    disposeCrossBorderGhprSchema,
    reassignGhprSchema,
    rejectGhprSchema,
} from '../ghpr-contracts';
import {
    disposeCrossBorderLeptoSchema,
    reassignLeptoSchema,
    rejectLeptoSchema,
} from '../lepto-contracts';
import {
    disposeCrossBorderPaghbtbSchema,
    reassignPaghbtbSchema,
    rejectPaghbtbSchema,
} from '../paghbtb-contracts';
import {
    appendReasonWithRevision,
    findMatchingPuskesmasIdByKelurahan,
    formatDomicileSummary,
    formatRevisedDomicileChangeNote,
    revisedDomicileSchema,
} from '../revised-domicile-contracts';

const SAMPLE_UUID = '11111111-1111-4111-8111-111111111111';
const SAMPLE_PKM_UUID = '22222222-2222-4222-8222-222222222222';

describe('revisedDomicileSchema', () => {
    it('accepts valid DALAM_KOTA payload and normalizes RT/RW', () => {
        const res = revisedDomicileSchema.safeParse({
            scope: 'DALAM_KOTA',
            puskesmasId: SAMPLE_PKM_UUID,
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Kejaksan',
            kelurahan: 'Sukapura',
            rt: '1',
            rw: '12',
            patientAddress: 'Jl. Siliwangi No. 10',
        });
        expect(res.success).toBe(true);
        if (res.success) {
            expect(res.data.rt).toBe('001');
            expect(res.data.rw).toBe('012');
            expect(res.data.puskesmasId).toBe(SAMPLE_PKM_UUID);
            expect(res.data.patientAddress).toBe('Jl. Siliwangi No. 10');
        }
    });

    it('accepts valid LUAR_WILAYAH payload with empty optional patientAddress', () => {
        const res = revisedDomicileSchema.safeParse({
            scope: 'LUAR_WILAYAH',
            provinsi: 'Jawa Barat',
            kota: 'Kabupaten Cirebon',
            kecamatan: 'Kedawung',
            kelurahan: 'Sutawinangun',
            patientAddress: '   ',
        });
        expect(res.success).toBe(true);
        if (res.success) {
            expect(res.data.scope).toBe('LUAR_WILAYAH');
            expect(res.data.patientAddress).toBeUndefined();
        }
    });

    it('rejects missing area fields or too-short patientAddress', () => {
        expect(
            revisedDomicileSchema.safeParse({
                scope: 'DALAM_KOTA',
                provinsi: 'Jawa Barat',
                kota: 'Kota Cirebon',
                kecamatan: '',
                kelurahan: 'Sukapura',
            }).success,
        ).toBe(false);

        expect(
            revisedDomicileSchema.safeParse({
                scope: 'LUAR_WILAYAH',
                provinsi: 'Jawa Barat',
                kota: 'Kabupaten Cirebon',
                kecamatan: 'Kedawung',
                kelurahan: 'Sutawinangun',
                patientAddress: 'Jl.',
            }).success,
        ).toBe(false);
    });
});

describe('revised domicile formatting & lookup helpers', () => {
    it('formats domicile summary cleanly and omits empty/dash values', () => {
        expect(
            formatDomicileSummary({
                kelurahan: 'Kejaksan',
                kecamatan: 'Kejaksan',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
                rt: '001',
                rw: '002',
            }),
        ).toBe(
            'Kel. Kejaksan, Kec. Kejaksan, Kota Cirebon, Jawa Barat (RT 001/RW 002)',
        );
        expect(formatDomicileSummary({ kelurahan: '-', kota: '—' })).toBe('—');
    });

    it('formats change note with scope label and before -> after', () => {
        const note = formatRevisedDomicileChangeNote(
            { kelurahan: 'Kejaksan', kota: 'Kota Cirebon' },
            {
                scope: 'LUAR_WILAYAH',
                provinsi: 'Jawa Barat',
                kota: 'Kabupaten Cirebon',
                kecamatan: 'Kedawung',
                kelurahan: 'Sutawinangun',
                rt: undefined,
                rw: undefined,
                patientAddress: undefined,
            },
        );
        expect(note).toContain('[Revisi Alamat — Luar Wilayah]');
        expect(note).toContain('Kel. Kejaksan, Kota Cirebon ->');
        expect(note).toContain('Kel. Sutawinangun, Kec. Kedawung, Kabupaten Cirebon');
    });

    it('finds matching Puskesmas case-insensitively and trimmed', () => {
        const options = [
            {
                id: 'pkm-1',
                name: 'Puskesmas Kejaksan',
                kelurahanList: ['Kejaksan', 'Sukapura'],
            },
            {
                id: 'pkm-2',
                name: 'Puskesmas Kesambi',
                kelurahanList: ['Kesambi', 'Karyamulya'],
            },
        ];
        expect(findMatchingPuskesmasIdByKelurahan('  sukapura ', options)).toBe(
            'pkm-1',
        );
        expect(findMatchingPuskesmasIdByKelurahan('karyamulya', options)).toBe(
            'pkm-2',
        );
        expect(findMatchingPuskesmasIdByKelurahan('tidak-ada', options)).toBe(
            '',
        );
    });

    it('appends revision summary while preserving max length', () => {
        const result = appendReasonWithRevision(
            'Alamat pasien bukan di wilayah kami',
            '[Revisi Alamat — Dalam Kota] A -> B',
            500,
        );
        expect(result).toBe(
            'Alamat pasien bukan di wilayah kami\n[Revisi Alamat — Dalam Kota] A -> B',
        );
        const clamped = appendReasonWithRevision(
            'A'.repeat(200),
            '[Revisi]',
            40,
        );
        expect(clamped.length).toBeLessThanOrEqual(40);
        expect(clamped).toContain('[Revisi]');
    });
});

describe('module rejection/reassign/cross-border schema compatibility', () => {
    const validRevised = {
        scope: 'LUAR_WILAYAH' as const,
        provinsi: 'Jawa Barat',
        kota: 'Kabupaten Cirebon',
        kecamatan: 'Kedawung',
        kelurahan: 'Sutawinangun',
    };

    it('keeps GHPR schemas valid with and without revisedDomicile', () => {
        expect(
            rejectGhprSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Bukan wilayah kerja kami',
            }).success,
        ).toBe(true);
        expect(
            rejectGhprSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Pasien domisili luar kota',
                category: 'OUT_OF_AREA',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
        expect(
            reassignGhprSchema.safeParse({
                id: SAMPLE_UUID,
                puskesmasId: SAMPLE_PKM_UUID,
                revisedDomicile: { ...validRevised, scope: 'DALAM_KOTA' },
            }).success,
        ).toBe(true);
        expect(
            disposeCrossBorderGhprSchema.safeParse({
                id: SAMPLE_UUID,
                notes: 'Diteruskan ke Dinkes Kab Cirebon',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
    });

    it('keeps PAGHBTB schemas valid with and without revisedDomicile', () => {
        expect(
            rejectPaghbtbSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Alamat berbeda dari KTP',
            }).success,
        ).toBe(true);
        expect(
            rejectPaghbtbSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Pasien domisili luar kota',
                category: 'OUT_OF_AREA',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
        expect(
            reassignPaghbtbSchema.safeParse({
                id: SAMPLE_UUID,
                puskesmasId: SAMPLE_PKM_UUID,
                revisedDomicile: { ...validRevised, scope: 'DALAM_KOTA' },
            }).success,
        ).toBe(true);
        expect(
            disposeCrossBorderPaghbtbSchema.safeParse({
                id: SAMPLE_UUID,
                notes: 'Diteruskan via WA resmi',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
    });

    it('keeps Lepto schemas valid with and without revisedDomicile', () => {
        expect(
            rejectLeptoSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Di luar wilayah kerja',
            }).success,
        ).toBe(true);
        expect(
            rejectLeptoSchema.safeParse({
                id: SAMPLE_UUID,
                reason: 'Pasien pindah ke luar kota',
                category: 'OUT_OF_AREA',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
        expect(
            reassignLeptoSchema.safeParse({
                id: SAMPLE_UUID,
                puskesmasId: SAMPLE_PKM_UUID,
                revisedDomicile: { ...validRevised, scope: 'DALAM_KOTA' },
            }).success,
        ).toBe(true);
        expect(
            disposeCrossBorderLeptoSchema.safeParse({
                id: SAMPLE_UUID,
                notes: 'Koordinasi lintas kabupaten',
                revisedDomicile: validRevised,
            }).success,
        ).toBe(true);
    });
});
