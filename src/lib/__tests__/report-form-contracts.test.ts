import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    calculateAgeFromBirthDate,
    createReportSchema,
    normalizeRtRw,
    puskesmasKelurahanRtRwSchema,
    toDateIsoJakarta,
    todayJakartaIso,
} from '../domain/form-contracts';
import {
    computeEpisodeRankings,
    EXCLUDED_DUPLICATE_NIK_STATUSES,
    formatDuplicateEpisodeWindowMessage,
    formatDuplicateNikMessage,
    formatEpisodeLabel,
    isNikUniqueViolation,
    NEED_ACTION_STATUSES,
    NIK_UNIQUE_INDEX_NAME,
    REINFECTION_MIN_GAP_DAYS,
} from '../domain/report-labels';

describe('report form contracts & helpers', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const validBase = {
        patientName: 'Budi Santoso',
        patientNik: '',
        patientBirthDate: '1998-05-15',
        patientAge: '28',
        patientGender: 'L',
        patientAddress: 'Jl. Kartini No. 12',
        kelurahan: 'Kesambi',
        kecamatan: 'Kesambi',
        kota: 'Kota Cirebon',
        provinsi: 'Jawa Barat',
        rt: '3',
        rw: '05',
        caseType: 'DBD' in ({} as Record<string, never>) ? 'DENGUE' : 'DENGUE',
        symptomOnsetDate: '2026-11-26',
        admissionDate: '2026-11-28',
        diagnosisDate: '2026-11-29',
        dischargeDate: '2026-11-30',
    };

    it('allows empty NIK and validates 16-digit NIK when filled', () => {
        const emptyNik = createReportSchema.safeParse({
            ...validBase,
            patientNik: '   ',
        });
        expect(emptyNik.success).toBe(true);
        if (emptyNik.success) {
            expect(emptyNik.data.patientNik).toBeUndefined();
        }

        const partialNik = createReportSchema.safeParse({
            ...validBase,
            patientNik: '32740123',
        });
        expect(partialNik.success).toBe(false);

        const fullNik = createReportSchema.safeParse({
            ...validBase,
            patientNik: '3274 0123 4567 8901',
        });
        expect(fullNik.success).toBe(true);
        if (fullNik.success) {
            expect(fullNik.data.patientNik).toBe('3274012345678901');
        }
    });

    it('requires patientBirthDate and calculates age accurately', () => {
        const missingDob = createReportSchema.safeParse({
            ...validBase,
            patientBirthDate: '',
        });
        expect(missingDob.success).toBe(false);

        // Reference date: 2026-11-30
        const ref = new Date('2026-11-30T05:00:00Z');
        expect(calculateAgeFromBirthDate('1998-05-15', ref)).toEqual({
            years: 28,
            months: 6,
        });
        // Birthday not yet reached in 2026
        expect(calculateAgeFromBirthDate('1998-12-10', ref)).toEqual({
            years: 27,
            months: 11,
        });
        // Infant < 1 year old
        expect(calculateAgeFromBirthDate('2026-08-10', ref)).toEqual({
            years: 0,
            months: 3,
        });
    });

    it('accepts today admissionDate during 00:00-07:00 WIB night shift', () => {
        // 2026-11-30 00:30:00 WIB == 2026-11-29 17:30:00 UTC
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-29T17:30:00.000Z'));

        expect(todayJakartaIso()).toBe('2026-11-30');
        expect(toDateIsoJakarta(new Date('2026-11-30T00:00:00.000Z'))).toBe(
            '2026-11-30',
        );

        const nightShiftToday = createReportSchema.safeParse({
            ...validBase,
            admissionDate: '2026-11-30',
            dischargeDate: '2026-11-30',
        });
        expect(nightShiftToday.success).toBe(true);

        const futureTomorrow = createReportSchema.safeParse({
            ...validBase,
            admissionDate: '2026-12-01',
            dischargeDate: '',
        });
        expect(futureTomorrow.success).toBe(false);
    });

    it('validates dischargeDate >= admissionDate and patientBirthDate <= admissionDate', () => {
        const dischargeBeforeAdmission = createReportSchema.safeParse({
            ...validBase,
            admissionDate: '2026-11-28',
            dischargeDate: '2026-11-25',
        });
        expect(dischargeBeforeAdmission.success).toBe(false);

        const birthAfterAdmission = createReportSchema.safeParse({
            ...validBase,
            patientBirthDate: '2026-11-29',
            admissionDate: '2026-11-28',
            dischargeDate: '',
        });
        expect(birthAfterAdmission.success).toBe(false);
    });

    it('supports RS source fields (registered hospital UUID or manual name)', () => {
        const withHospitalId = createReportSchema.safeParse({
            ...validBase,
            sourceType: 'RS',
            sourceInstitutionId: '550e8400-e29b-41d4-a716-446655440000',
            sourceFacilityName: '',
        });
        expect(withHospitalId.success).toBe(true);

        const withManualHospital = createReportSchema.safeParse({
            ...validBase,
            sourceType: 'RS',
            sourceInstitutionId: '',
            sourceFacilityName: 'RS Mitra Plumbon',
        });
        expect(withManualHospital.success).toBe(true);
        if (withManualHospital.success) {
            expect(withManualHospital.data.sourceInstitutionId).toBeUndefined();
            expect(withManualHospital.data.sourceFacilityName).toBe(
                'RS Mitra Plumbon',
            );
        }
    });

    it('normalizes RT/RW codes consistently and validates Puskesmas RT/RW config', () => {
        expect(normalizeRtRw('3')).toBe('003');
        expect(normalizeRtRw('03')).toBe('003');
        expect(normalizeRtRw('003')).toBe('003');
        expect(normalizeRtRw('1250')).toBe('1250');
        expect(normalizeRtRw('  ')).toBeUndefined();

        const validCfg = puskesmasKelurahanRtRwSchema.safeParse({
            items: [
                {
                    kelurahanId: '550e8400-e29b-41d4-a716-446655440000',
                    rtCountsByRw: [5, 8, 6],
                },
            ],
        });
        expect(validCfg.success).toBe(true);

        const unboundedCfg = puskesmasKelurahanRtRwSchema.safeParse({
            items: [
                {
                    kelurahanId: '550e8400-e29b-41d4-a716-446655440000',
                    rtCountsByRw: Array.from({ length: 120 }, () => 250),
                },
            ],
        });
        expect(unboundedCfg.success).toBe(true);

        const emptyRw = puskesmasKelurahanRtRwSchema.safeParse({
            items: [
                {
                    kelurahanId: '550e8400-e29b-41d4-a716-446655440000',
                    rtCountsByRw: [],
                },
            ],
        });
        expect(emptyRw.success).toBe(false);

        const zeroRt = puskesmasKelurahanRtRwSchema.safeParse({
            items: [
                {
                    kelurahanId: '550e8400-e29b-41d4-a716-446655440000',
                    rtCountsByRw: [5, 0],
                },
            ],
        });
        expect(zeroRt.success).toBe(false);
    });

    it('includes SUBMITTED in DINKES action queue and REJECTED in PUSKESMAS action queue', () => {
        expect(NEED_ACTION_STATUSES.DINKES).toContain('SUBMITTED');
        expect(NEED_ACTION_STATUSES.PUSKESMAS).toContain('REJECTED');
    });

    it('formats duplicate NIK messages cleanly and identifies NIK unique index violations', () => {
        expect(EXCLUDED_DUPLICATE_NIK_STATUSES).toEqual([
            'CLOSED',
            'REJECTED',
            'ARCHIVED_CROSS_BORDER',
        ]);
        expect(
            formatDuplicateNikMessage({
                reportNumber: 'RS-20261209-0001',
                facilityName: 'RS Audit Utama',
            }),
        ).toBe(
            'NIK ini sudah terdaftar pada laporan aktif RS-20261209-0001 (RS Audit Utama). NIK yang sama baru dapat diinput kembali setelah kasus sebelumnya selesai.',
        );
        expect(
            formatDuplicateNikMessage({
                reportNumber: 'PKM-20261209-0002',
                facilityName: null,
            }),
        ).toBe(
            'NIK ini sudah terdaftar pada laporan aktif PKM-20261209-0002. NIK yang sama baru dapat diinput kembali setelah kasus sebelumnya selesai.',
        );

        expect(
            isNikUniqueViolation({
                code: '23505',
                constraint: NIK_UNIQUE_INDEX_NAME,
            }),
        ).toBe(true);
        expect(
            isNikUniqueViolation({
                cause: {
                    code: '23505',
                    message: `duplicate key value violates unique constraint "${NIK_UNIQUE_INDEX_NAME}"`,
                },
            }),
        ).toBe(true);
        expect(
            isNikUniqueViolation({
                code: '23505',
                constraint: 'reports_rs_report_number_unique',
            }),
        ).toBe(false);
        expect(isNikUniqueViolation(new Error('other'))).toBe(false);
    });

    it('enforces 14-day DBD episode gap and computes DBD ke-N rankings', () => {
        expect(REINFECTION_MIN_GAP_DAYS).toBe(14);
        expect(formatEpisodeLabel(1)).toBe('DBD ke-1');
        expect(formatEpisodeLabel(2)).toBe('DBD ke-2');
        expect(formatEpisodeLabel(3)).toBe('DBD ke-3');

        const rankings = computeEpisodeRankings([
            {
                id: 'r-2',
                status: 'CLOSED',
                admissionDate: new Date('2026-10-15T00:00:00Z'),
                createdAt: new Date('2026-10-15T01:00:00Z'),
            },
            {
                id: 'r-draft',
                status: 'DRAFT',
                admissionDate: new Date('2026-08-01T00:00:00Z'),
                createdAt: new Date('2026-08-01T01:00:00Z'),
            },
            {
                id: 'r-1',
                status: 'CLOSED',
                admissionDate: new Date('2026-05-10T00:00:00Z'),
                createdAt: new Date('2026-05-10T01:00:00Z'),
            },
            {
                id: 'r-rejected',
                status: 'REJECTED',
                admissionDate: new Date('2026-06-10T00:00:00Z'),
                createdAt: new Date('2026-06-10T01:00:00Z'),
            },
            {
                id: 'r-3',
                status: 'SUBMITTED',
                admissionDate: new Date('2026-12-10T00:00:00Z'),
                createdAt: new Date('2026-12-10T01:00:00Z'),
            },
        ]);

        expect(
            rankings.map((r) => [r.id, r.episodeNumber, r.totalEpisodes]),
        ).toEqual([
            ['r-1', 1, 3],
            ['r-2', 2, 3],
            ['r-3', 3, 3],
        ]);
        expect(rankings.some((r) => r.id === 'r-draft')).toBe(false);
        expect(rankings.some((r) => r.id === 'r-rejected')).toBe(false);

        const windowMsg = formatDuplicateEpisodeWindowMessage(
            {
                reportNumber: 'RS-20261205-0001',
                admissionDate: new Date('2026-12-05T00:00:00Z'),
                facilityName: 'RSUD Gunung Jati',
            },
            9,
        );
        expect(windowMsg).toContain('RS-20261205-0001');
        expect(windowMsg).toContain('14 hari');
        expect(windowMsg).toContain('RSUD Gunung Jati');
    });
});
