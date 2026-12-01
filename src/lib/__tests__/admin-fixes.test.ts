import { describe, expect, it } from 'vitest';
import { clampPage, classifyReassignReason } from '../domain/report-labels';
import { createReportSchema, updateReportSchema } from '../domain/form-contracts';

describe('admin koreksi wilayah & dischargeStatus contracts', () => {
    it('clamps page when page exceeds lastPage after queue shrinks', () => {
        expect(clampPage(2, 25, 25)).toEqual({
            page: 1,
            lastPage: 1,
            wasClamped: true,
        });
        expect(clampPage(3, 51, 25)).toEqual({
            page: 3,
            lastPage: 3,
            wasClamped: false,
        });
        expect(clampPage(2, 0, 25)).toEqual({
            page: 1,
            lastPage: 1,
            wasClamped: true,
        });
    });

    it('classifies all 3 Koreksi Wilayah queue reasons accurately', () => {
        expect(
            classifyReassignReason({
                status: 'CROSS_BORDER_PENDING',
                kelurahan: 'Plumbon',
                kota: 'Kabupaten Cirebon',
                crossBorderTargetCity: 'Kabupaten Cirebon',
                rejectionReason: null,
                matchedPuskesmasId: null,
                puskesmasHasActiveOfficer: false,
            }),
        ).toContain('Kabupaten Cirebon');

        expect(
            classifyReassignReason({
                status: 'PUSKESMAS_REJECTED',
                kelurahan: 'Kalijaga',
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                rejectionReason: 'Alamat bukan wilayah kerja kami',
                matchedPuskesmasId: 'pkm-1',
                puskesmasHasActiveOfficer: true,
            }),
        ).toContain('Alamat bukan wilayah kerja kami');

        expect(
            classifyReassignReason({
                status: 'SUBMITTED',
                kelurahan: null,
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                rejectionReason: null,
                matchedPuskesmasId: null,
                puskesmasHasActiveOfficer: false,
            }),
        ).toBe('Kelurahan pasien kosong');

        expect(
            classifyReassignReason({
                status: 'ASSIGNED',
                kelurahan: 'Kesambi',
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                rejectionReason: null,
                matchedPuskesmasId: 'pkm-2',
                puskesmasHasActiveOfficer: false,
            }),
        ).toContain('belum memiliki petugas aktif');
    });

    it('accepts valid dischargeStatus enum values in create/update report schemas', () => {
        const res = createReportSchema.safeParse({
            patientName: 'Budi Santoso',
            patientBirthDate: '2015-05-10',
            patientAddress: 'Jl. Cipto No. 10',
            patientGender: 'L',
            caseType: 'DENGUE',
            kelurahan: 'Kesambi',
            kecamatan: 'Kesambi',
            kota: 'Kota Cirebon',
            provinsi: 'Jawa Barat',
            admissionDate: '2026-11-20',
            dischargeStatus: 'MENINGGAL',
        });
        expect(res.success).toBe(true);
        if (res.success) {
            expect(res.data.dischargeStatus).toBe('MENINGGAL');
        }

        const upd = updateReportSchema.safeParse({
            dischargeStatus: 'MASIH_DIRAWAT',
        });
        expect(upd.success).toBe(true);

        const invalid = updateReportSchema.safeParse({
            dischargeStatus: 'INVALID_STATUS',
        });
        expect(invalid.success).toBe(false);
    });
});
