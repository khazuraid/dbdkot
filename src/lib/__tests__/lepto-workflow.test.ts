import { describe, expect, it } from 'vitest';
import type { LeptoRegisterRow } from '../domain/lepto';
import {
    canEditOrDeleteLeptoReport,
    canManageLeptoPe,
    canVerifyLeptoReport,
    currentWeekWib,
    currentYearWib,
    isLeptoEditableStatus,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    type LeptoReportStatus,
    leptoCaseClassLabel,
    leptoOccupationLabel,
    leptoOutcomeLabel,
    leptoStatusLabel,
    leptoStatusTone,
    previousWeekWib,
} from '../domain/lepto-labels';
import { buildLeptoRekap, getAvailableLeptoYears } from '../domain/lepto-rekap';
import {
    buildWaLeptoMessage,
    getWaEventLabel,
    type WaLeptoEventKind,
} from '../domain/wa-templates';

function row(overrides: Partial<LeptoRegisterRow> = {}): LeptoRegisterRow {
    return {
        id: 'rep-lepto-1',
        reportNumber: 'LEPTO-RS-20261212-0001',
        medicalRecordNumber: null,
        patientName: 'Budi Santoso',
        patientNik: '3274011205950001',
        patientAge: 31,
        patientAgeMonths: null,
        patientGender: 'L',
        parentOrKKName: null,
        occupation: 'PETANI',
        occupationOther: null,
        patientAddress: 'Jl. Ciremai Raya No. 12',
        kelurahan: 'Kalijaga',
        kecamatan: 'Harjamukti',
        kota: 'Kota Cirebon',
        provinsi: 'Jawa Barat',
        onsetDate: new Date('2026-12-10T03:00:00Z'),
        admissionDate: new Date('2026-12-11T03:00:00Z'),
        wardName: null,
        outcome: 'MASIH_DIRAWAT',
        outcomeDate: null,
        symptoms: [],
        labLeukocyte: null,
        labPlateletMin: null,
        labBilirubin: null,
        labSgotSgptMax: null,
        labChestXray: null,
        labCreatinine: null,
        caseClass: 'SUSPEK',
        isKlbAlert: false,
        sourceType: 'RS',
        sourceFacilityName: 'RSUD Gunung Jati',
        assignedPuskesmasName: 'Puskesmas Kalijaga',
        status: 'IN_FOLLOW_UP',
        hasPe: false,
        createdAt: new Date('2026-12-11T03:00:00Z'),
        ...overrides,
    };
}

describe('Leptospirosis permission & label helpers', () => {
    it('allows ADMIN/DINKES to edit any report and owners only while editable', () => {
        const base = {
            actorInstitutionId: 'inst-rs-1',
            reportInstitutionId: 'inst-rs-1',
            reportSourceInstitutionId: null,
            status: 'DRAFT' as LeptoReportStatus,
        };
        expect(
            canEditOrDeleteLeptoReport({ ...base, actorRole: 'ADMIN' }),
        ).toBe(true);
        expect(
            canEditOrDeleteLeptoReport({
                ...base,
                actorRole: 'DINKES',
                actorInstitutionId: null,
            }),
        ).toBe(true);
        expect(
            canEditOrDeleteLeptoReport({ ...base, actorRole: 'RUMAH_SAKIT' }),
        ).toBe(true);
        expect(
            canEditOrDeleteLeptoReport({
                ...base,
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'inst-pkm-9',
            }),
        ).toBe(false);
        // source institution ownership also counts
        expect(
            canEditOrDeleteLeptoReport({
                ...base,
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'inst-rs-1',
                reportInstitutionId: 'inst-dinkes',
                reportSourceInstitutionId: 'inst-rs-1',
            }),
        ).toBe(true);
        // closed / verified reports are locked for facility owners
        for (const status of [
            'FOLLOW_UP_COMPLETED',
            'VERIFIED',
            'CLOSED',
            'CROSS_BORDER_PENDING',
            'ARCHIVED_CROSS_BORDER',
        ] as LeptoReportStatus[]) {
            expect(
                canEditOrDeleteLeptoReport({
                    ...base,
                    actorRole: 'RUMAH_SAKIT',
                    status,
                }),
            ).toBe(false);
        }
        expect(isLeptoEditableStatus('IN_FOLLOW_UP')).toBe(true);
        expect(isLeptoEditableStatus('VERIFIED')).toBe(false);
        expect(isLeptoEditableStatus(null)).toBe(false);
    });

    it('restricts PE Lampiran 4B to assigned Puskesmas, Dinkes and Admin — never RS', () => {
        const params = {
            actorInstitutionId: 'inst-pkm-1',
            assignedPuskesmasId: 'inst-pkm-1',
            reportInstitutionId: 'inst-rs-1',
        };
        expect(canManageLeptoPe({ ...params, actorRole: 'PUSKESMAS' })).toBe(
            true,
        );
        expect(
            canManageLeptoPe({
                ...params,
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'inst-pkm-2',
            }),
        ).toBe(false);
        expect(
            canManageLeptoPe({
                ...params,
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'inst-rs-1',
            }),
        ).toBe(false);
        expect(
            canManageLeptoPe({
                ...params,
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'inst-pkm-1',
            }),
        ).toBe(false);
        expect(
            canManageLeptoPe({
                ...params,
                actorRole: 'DINKES',
                actorInstitutionId: null,
            }),
        ).toBe(true);
        expect(
            canManageLeptoPe({
                ...params,
                actorRole: 'ADMIN',
                actorInstitutionId: null,
            }),
        ).toBe(true);
        // When no puskesmas is assigned yet, fall back to the report institution
        expect(
            canManageLeptoPe({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'inst-pkm-1',
                assignedPuskesmasId: null,
                reportInstitutionId: 'inst-pkm-1',
            }),
        ).toBe(true);
        expect(
            canManageLeptoPe({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'inst-pkm-1',
                assignedPuskesmasId: null,
                reportInstitutionId: 'inst-rs-1',
            }),
        ).toBe(false);
    });

    it('only ADMIN and DINKES can verify reports', () => {
        expect(canVerifyLeptoReport('ADMIN')).toBe(true);
        expect(canVerifyLeptoReport('DINKES')).toBe(true);
        expect(canVerifyLeptoReport('PUSKESMAS')).toBe(false);
        expect(canVerifyLeptoReport('RUMAH_SAKIT')).toBe(false);
    });

    it('maps every status, case class, outcome and occupation label/tone with safe fallbacks', () => {
        for (const [status, label] of Object.entries(LEPTO_STATUS_LABEL)) {
            expect(leptoStatusLabel(status)).toBe(label);
            expect(leptoStatusTone(status)).toBe(
                LEPTO_STATUS_TONE[status as LeptoReportStatus],
            );
        }
        expect(leptoStatusLabel('UNKNOWN_STATUS')).toBe('UNKNOWN_STATUS');
        expect(leptoStatusLabel(null)).toBe('—');
        expect(leptoStatusTone('UNKNOWN_STATUS')).toBe('neutral');
        expect(leptoStatusTone(undefined)).toBe('neutral');
        expect(leptoCaseClassLabel('KONFIRMASI')).toBe('Konfirmasi');
        expect(leptoCaseClassLabel(null)).toBe('—');
        expect(leptoOutcomeLabel('MENINGGAL')).toBe('Meninggal');
        expect(leptoOccupationLabel('PETUGAS_KEBERSIHAN')).toBe(
            'Petugas Kebersihan',
        );
        expect(leptoOccupationLabel('XYZ')).toBe('XYZ');
    });
});

describe('Leptospirosis rekap aggregation', () => {
    // 2026-12-31T18:00:00Z = 2027-01-01 01:00 WIB
    const jan2027Wib = new Date('2026-12-31T18:00:00Z');
    // 2026-01-31T18:00:00Z = 2026-02-01 01:00 WIB
    const feb2026Wib = new Date('2026-01-31T18:00:00Z');

    const rows: LeptoRegisterRow[] = [
        row({
            reportNumber: 'A',
            onsetDate: new Date('2026-03-10T03:00:00Z'),
            caseClass: 'KONFIRMASI',
            outcome: 'MENINGGAL',
            isKlbAlert: true,
            hasPe: true,
            sourceType: 'RS',
            sourceFacilityName: 'RSUD Gunung Jati',
            kecamatan: 'Harjamukti',
            kelurahan: 'Kalijaga',
        }),
        row({
            reportNumber: 'B',
            onsetDate: new Date('2026-03-15T03:00:00Z'),
            caseClass: 'PROBABLE',
            outcome: 'SEMBUH',
            hasPe: true,
            sourceType: 'PUSKESMAS',
            sourceFacilityName: null,
            assignedPuskesmasName: 'Puskesmas Kalijaga',
            kecamatan: 'Harjamukti',
            kelurahan: 'Kalijaga',
        }),
        row({
            reportNumber: 'C',
            onsetDate: feb2026Wib,
            caseClass: 'SUSPEK',
            outcome: 'MASIH_DIRAWAT',
            hasPe: false,
            sourceType: 'MANUAL',
            sourceFacilityName: null,
            assignedPuskesmasName: null,
            kecamatan: 'Kejaksan',
            kelurahan: null,
        }),
        row({
            reportNumber: 'D',
            onsetDate: new Date('2026-12-20T03:00:00Z'),
            caseClass: 'SUSPEK',
            outcome: 'MASIH_DIRAWAT',
            hasPe: false,
            sourceType: 'RS',
            sourceFacilityName: null,
            assignedPuskesmasName: null,
            kecamatan: null,
            kelurahan: null,
        }),
        row({
            reportNumber: 'E',
            onsetDate: jan2027Wib,
            caseClass: 'PROBABLE',
            outcome: 'SAKIT_RS',
            hasPe: true,
            sourceType: 'RS',
            sourceFacilityName: 'RS Lain',
            kecamatan: 'Lemahwungkuk',
            kelurahan: 'Panjunan',
        }),
    ];

    it('aggregates totals, class counts, deaths, KLB and PE completion', () => {
        const r = buildLeptoRekap(rows);
        expect(r.total).toBe(5);
        expect(r.suspect).toBe(2);
        expect(r.probable).toBe(2);
        expect(r.confirmed).toBe(1);
        expect(r.died).toBe(1);
        expect(r.klb).toBe(1);
        expect(r.peDone).toBe(3);
        expect(r.pePending).toBe(2);
        expect(r.byMonth).toHaveLength(12);
        expect(r.byMonth[0].label).toBe('Jan');
        expect(r.byMonth[11].label).toBe('Des');
    });

    it('buckets onset months & years using Asia/Jakarta (WIB) timezone', () => {
        const all = buildLeptoRekap(rows);
        // feb2026Wib rows land in February (index 1) WIB, not January
        expect(all.byMonth[1].total).toBe(1);
        expect(all.byMonth[2].total).toBe(2);
        expect(all.byMonth[11].total).toBe(1);
        // jan2027Wib is January WIB of 2027 (still January bucket when unfiltered)
        expect(all.byMonth[0].total).toBe(1);

        const y2026 = buildLeptoRekap(rows, { year: 2026 });
        expect(y2026.total).toBe(4);
        expect(y2026.byMonth[0].total).toBe(0);

        const y2027 = buildLeptoRekap(rows, { year: 2027 });
        expect(y2027.total).toBe(1);
        expect(y2027.byMonth[0].total).toBe(1);
    });

    it('returns available years sorted descending by WIB onset year', () => {
        expect(getAvailableLeptoYears(rows)).toEqual([2027, 2026]);
        expect(getAvailableLeptoYears([])).toEqual([]);
    });

    it('groups by source facility fallback and by wilayah with empty-key bucket', () => {
        const r = buildLeptoRekap(rows);
        const sourceKeys = r.bySource.map((g) => g.key);
        expect(sourceKeys).toContain('RSUD Gunung Jati');
        expect(sourceKeys).toContain('Puskesmas Kalijaga');
        expect(sourceKeys).toContain('Manual');
        expect(sourceKeys).toContain('Rumah Sakit');

        const rsud = r.bySource.find((g) => g.key === 'RSUD Gunung Jati')!;
        expect(rsud.total).toBe(1);
        expect(rsud.confirmed).toBe(1);
        expect(rsud.died).toBe(1);
        expect(rsud.klb).toBe(1);
        expect(rsud.peDone).toBe(1);

        const pkm = r.bySource.find((g) => g.key === 'Puskesmas Kalijaga')!;
        expect(pkm.total).toBe(1);
        expect(pkm.probable).toBe(1);

        const wilayah = r.byWilayah;
        const harjamukti = wilayah.find(
            (g) => g.key === 'Harjamukti / Kalijaga',
        )!;
        expect(harjamukti.total).toBe(2);
        expect(r.byWilayah.some((g) => g.key === '—')).toBe(true);
        expect(r.byWilayah.some((g) => g.key === 'Kejaksan')).toBe(true);
        // sorted by total descending
        expect(wilayah[0].total).toBeGreaterThanOrEqual(wilayah[1].total);
    });

    it('produces outcome breakdown with labels sorted by count', () => {
        const r = buildLeptoRekap(rows);
        const masihDirawat = r.byOutcome.find(
            (o) => o.key === 'MASIH_DIRAWAT',
        )!;
        expect(masihDirawat.total).toBe(2);
        expect(masihDirawat.label).toBe('Masih dirawat');
        expect(r.byOutcome.find((o) => o.key === 'MENINGGAL')?.label).toBe(
            'Meninggal',
        );
        expect(r.byOutcome[0].total).toBeGreaterThanOrEqual(
            r.byOutcome[r.byOutcome.length - 1].total,
        );
    });
});

describe('Leptospirosis WhatsApp templates', () => {
    const base = {
        leptoReportId: 'rep-lepto-1',
        reportNumber: 'LEPTO-RS-20261212-0001',
        patientNik: '3274011205950001',
        patientName: 'Budi Santoso',
        patientAddress: 'Jl. Ciremai Raya No. 12',
        rt: '01',
        rw: '02',
        kelurahan: 'Kalijaga',
        kecamatan: 'Harjamukti',
        kota: 'Kota Cirebon',
        onsetDate: '2026-12-10',
        caseClassLabel: 'Suspek',
        outcomeLabel: 'Masih dirawat',
        sourceFacilityName: 'RSUD Gunung Jati',
        origin: 'https://wali-epi.cirebonkota.go.id',
    };

    it('exposes labels for all Lepto event kinds', () => {
        const events: WaLeptoEventKind[] = [
            'LEPTO_NEW_REPORT',
            'LEPTO_ASSIGNMENT',
            'LEPTO_CROSS_BORDER',
            'LEPTO_REJECTED',
            'LEPTO_PE_COMPLETED',
            'LEPTO_PE_VERIFIED',
            'LEPTO_PE_REJECTED',
            'LEPTO_KLB_ALERT',
            'LEPTO_WEEKLY_REMINDER',
        ];
        for (const ev of events) {
            expect(getWaEventLabel(ev)).not.toBe(ev);
        }
    });

    it('builds formal new-report message with case summary, link and optional reply instructions', () => {
        const msg = buildWaLeptoMessage({
            eventKind: 'LEPTO_NEW_REPORT',
            ...base,
            statusOrSla: 'Ditugaskan ke Puskesmas wilayah',
        });
        expect(msg).toContain('Laporan Kasus Leptospirosis Baru');
        expect(msg).toContain('• No. Laporan: LEPTO-RS-20261212-0001');
        expect(msg).toContain('• NIK: 3274011205950001');
        expect(msg).toContain('• Nama Pasien: Budi Santoso');
        expect(msg).toContain('• Mulai Sakit (Demam): 10 Des 2026');
        expect(msg).toContain('• Klasifikasi: Suspek');
        expect(msg).toContain('• Keadaan Penderita: Masih dirawat');
        expect(msg).toContain(
            '• Alamat Domisili: Jl. Ciremai Raya No. 12, RT 01/RW 02, Kel. Kalijaga, Kec. Harjamukti, Kota Cirebon',
        );
        expect(msg).toContain('• Faskes Pelapor: RSUD Gunung Jati');
        expect(msg).toContain('• Status/SLA: Ditugaskan ke Puskesmas wilayah');
        expect(msg).toContain(
            'Tautan Detail & Tindak Lanjut: https://wali-epi.cirebonkota.go.id/lepto/rep-lepto-1',
        );
        expect(msg).not.toContain('*Konfirmasi Balasan via WhatsApp:*');
        expect(msg).toContain('Tim Surveilans Zoonosis');
    });

    it('includes TERIMA/TOLAK reply instructions for assignment by default', () => {
        const msg = buildWaLeptoMessage({
            eventKind: 'LEPTO_ASSIGNMENT',
            ...base,
        });
        expect(msg).toContain('Penugasan Kasus Leptospirosis');
        expect(msg).toContain('*Konfirmasi Balasan via WhatsApp:*');
        expect(msg).toContain('TERIMA LEPTO-RS-20261212-0001');
        expect(msg).toContain('TOLAK LEPTO-RS-20261212-0001');
    });

    it('highlights KLB alert and respects custom pathOverride', () => {
        const msg = buildWaLeptoMessage({
            eventKind: 'LEPTO_KLB_ALERT',
            ...base,
            isKlbAlert: true,
            pathOverride: '/lepto',
            includeReplyInstructions: false,
        });
        expect(msg).toContain('ALERT KLB Leptospirosis');
        expect(msg).toContain('Flag KLB/Bencana: YA');
        expect(msg).toContain(
            'Tautan Detail & Tindak Lanjut: https://wali-epi.cirebonkota.go.id/lepto',
        );
    });

    it('omits optional PII fields and defaults status when absent', () => {
        const msg = buildWaLeptoMessage({
            eventKind: 'LEPTO_PE_COMPLETED',
            leptoReportId: 'rep-lepto-2',
            reportNumber: 'LEPTO-PKM-20261212-0002',
            origin: '',
        });
        expect(msg).toContain('Hasil PE Leptospirosis Selesai');
        expect(msg).toContain('• NIK: -');
        expect(msg).not.toContain('• Nama Pasien:');
        expect(msg).not.toContain('• No. HP Kontak:');
        expect(msg).toContain(
            '• Status/SLA: Menunggu verifikasi Dinas Kesehatan',
        );
        expect(msg).toContain(
            'Tautan Detail & Tindak Lanjut: /lepto/rep-lepto-2',
        );
        expect(msg).not.toContain('*Konfirmasi Balasan via WhatsApp:*');
    });
});

describe('Leptospirosis WIB week and year helpers', () => {
    it('computes ISO week and calendar year using Asia/Jakarta (UTC+7)', () => {
        // Sunday 2026-12-20 18:00 UTC === Monday 2026-12-21 01:00 WIB (week 52)
        const monWibEarly = new Date('2026-12-20T18:00:00Z');
        expect(currentWeekWib(monWibEarly)).toEqual({
            year: 2026,
            weekNumber: 52,
            today: '2026-12-21',
        });
        expect(previousWeekWib(monWibEarly)).toEqual({
            year: 2026,
            weekNumber: 51,
        });

        // 2026-12-31 18:00 UTC === 2027-01-01 01:00 WIB
        const newYearWib = new Date('2026-12-31T18:00:00Z');
        expect(currentYearWib(newYearWib)).toBe(2027);
    });
});
