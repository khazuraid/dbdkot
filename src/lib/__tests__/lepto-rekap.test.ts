import { describe, expect, it } from 'vitest';
import type { LeptoRegisterRow } from '../domain/lepto';
import {
    buildLeptoAgeReport,
    buildLeptoSurveillanceRekap,
} from '../domain/lepto-rekap';
import { resolvePeriod } from '../domain/report-period';

function makeRow(overrides: Partial<LeptoRegisterRow> = {}): LeptoRegisterRow {
    return {
        id: 'id-1',
        reportNumber: 'LEPTO-RS-20260101-0001',
        medicalRecordNumber: null,
        patientName: 'Pasien Uji',
        patientNik: null,
        patientAge: 25,
        patientAgeMonths: null,
        patientGender: 'L',
        parentOrKKName: null,
        occupation: null,
        occupationOther: null,
        patientAddress: 'Jl. Merdeka 1',
        kelurahan: 'Gajahmungkur',
        kecamatan: 'Gajahmungkur',
        kota: 'Kota Semarang',
        provinsi: 'Jawa Tengah',
        onsetDate: new Date('2026-03-10T02:00:00Z'),
        admissionDate: null,
        wardName: null,
        outcome: 'SEMBUH',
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
        sourceFacilityName: 'RSUD K.R.M.T. Wongsonegoro',
        assignedPuskesmasName: 'Puskesmas Pegandan',
        status: 'VERIFIED',
        hasPe: false,
        createdAt: new Date('2026-03-11T02:00:00Z'),
        ...overrides,
    };
}

describe('buildLeptoAgeReport', () => {
    it('bins all 5 age brackets, genders, deaths, confirmed cases, PE counts, and CFR accurately', () => {
        const rows: LeptoRegisterRow[] = [
            makeRow({
                id: 'a1',
                patientAge: 0,
                patientGender: 'L',
                outcome: 'SEMBUH',
                caseClass: 'SUSPEK',
                hasPe: false,
            }),
            makeRow({
                id: 'a2',
                patientAge: 3,
                patientGender: 'P',
                outcome: 'MENINGGAL',
                caseClass: 'PROBABLE',
                hasPe: true,
            }),
            makeRow({
                id: 'a3',
                patientAge: 10,
                patientGender: 'L',
                outcome: 'SEMBUH',
                caseClass: 'KONFIRMASI',
                hasPe: true,
            }),
            makeRow({
                id: 'a4',
                patientAge: 28,
                patientGender: 'L',
                outcome: 'MENINGGAL',
                caseClass: 'KONFIRMASI',
                hasPe: false,
            }),
            makeRow({
                id: 'a5',
                patientAge: 55,
                patientGender: 'P',
                outcome: 'SEMBUH',
                caseClass: 'SUSPEK',
                hasPe: true,
            }),
            makeRow({
                id: 'a6',
                patientAge: 30,
                patientGender: 'P',
                outcome: 'SEMBUH',
                caseClass: 'SUSPEK',
                hasPe: false,
            }),
            // Out-of-year row (should be excluded when year: 2026)
            makeRow({
                id: 'prev-year',
                patientAge: 40,
                patientGender: 'L',
                onsetDate: new Date('2025-12-31T16:59:59Z'), // 2025-12-31 23:59:59 WIB
            }),
            // Boundary WIB row: 2025-12-31T17:00:00Z is 2026-01-01 00:00:00 WIB
            makeRow({
                id: 'wib-boundary',
                patientAge: 44,
                patientGender: 'L',
                onsetDate: new Date('2025-12-31T17:00:00Z'),
            }),
        ];

        const report = buildLeptoAgeReport(rows, {
            year: 2026,
            groupBy: 'wilayah',
        });

        expect(report.year).toBe(2026);
        expect(report.groupBy).toBe('wilayah');
        expect(report.rows).toHaveLength(1);

        const row = report.rows[0];
        expect(row.name).toBe('Gajahmungkur / Gajahmungkur');
        expect(row.under1).toEqual({ lP: 1, lM: 0, pP: 0, pM: 0 });
        expect(row.age1_4).toEqual({ lP: 0, lM: 0, pP: 1, pM: 1 });
        expect(row.age5_14).toEqual({ lP: 1, lM: 0, pP: 0, pM: 0 });
        expect(row.age15_44).toEqual({ lP: 2, lM: 1, pP: 1, pM: 0 });
        expect(row.over44).toEqual({ lP: 0, lM: 0, pP: 1, pM: 0 });
        expect(row.total).toEqual({ lP: 4, lM: 1, pP: 3, pM: 1 });
        expect(row.totalP).toBe(7);
        expect(row.totalM).toBe(2);
        expect(row.confirmed).toBe(2);
        expect(row.peDone).toBe(3);
        // 2 / 7 = 28.571...% -> 28.6%
        expect(row.cfrPct).toBe(28.6);
        expect(report.totals.totalP).toBe(7);
        expect(report.totals.totalM).toBe(2);
        expect(report.totals.cfrPct).toBe(28.6);
    });

    it('groups by wilayah with fallback and sorts by totalP desc then name asc', () => {
        const rows: LeptoRegisterRow[] = [
            makeRow({
                id: 'w1',
                kecamatan: 'Tembalang',
                kelurahan: 'Bulusan',
            }),
            makeRow({
                id: 'w2',
                kecamatan: 'Banyumanik',
                kelurahan: 'Srondol',
            }),
            makeRow({
                id: 'w3',
                kecamatan: null,
                kelurahan: null,
            }),
            makeRow({
                id: 'w4',
                kecamatan: null,
                kelurahan: null,
            }),
        ];

        const report = buildLeptoAgeReport(rows, { groupBy: 'wilayah' });

        expect(report.rows.map((r) => [r.name, r.totalP])).toEqual([
            ['Luar Wilayah / Tidak tercatat', 2],
            ['Banyumanik / Srondol', 1],
            ['Tembalang / Bulusan', 1],
        ]);
        expect(report.totals.totalP).toBe(4);
    });

    it('groups by puskesmas with sourceFacilityName and Belum ditetapkan fallbacks', () => {
        const rows: LeptoRegisterRow[] = [
            makeRow({
                id: 'p1',
                assignedPuskesmasName: 'Puskesmas Ngesrep',
                sourceFacilityName: 'RS A',
            }),
            makeRow({
                id: 'p2',
                assignedPuskesmasName: 'Puskesmas Ngesrep',
                sourceFacilityName: 'RS B',
            }),
            makeRow({
                id: 'p3',
                assignedPuskesmasName: null,
                sourceFacilityName: 'RSUD Tugurejo',
            }),
            makeRow({
                id: 'p4',
                assignedPuskesmasName: null,
                sourceFacilityName: null,
            }),
        ];

        const report = buildLeptoAgeReport(rows, { groupBy: 'puskesmas' });

        expect(report.rows.map((r) => [r.name, r.totalP])).toEqual([
            ['Puskesmas Ngesrep', 2],
            ['Belum ditetapkan', 1],
            ['RSUD Tugurejo', 1],
        ]);
        expect(report.totals.totalP).toBe(4);
    });
});

describe('buildLeptoSurveillanceRekap', () => {
    it('supports period, scope, clinical filters, drill-down, faskes discovery, PE compliance SLA buckets, and symptom counts', () => {
        const base = new Date('2026-04-10T02:00:00Z');
        const rows: LeptoRegisterRow[] = [
            makeRow({
                id: 's1',
                kecamatan: 'Tembalang',
                kelurahan: 'Bulusan',
                sourceType: 'RS',
                sourceFacilityName: 'RSUD Wongsonegoro',
                assignedPuskesmasId: 'pkm-1',
                assignedPuskesmasName: 'Puskesmas Rowosari',
                caseClass: 'KONFIRMASI',
                outcome: 'MENINGGAL',
                patientGender: 'L',
                patientAge: 32,
                symptoms: ['Demam Akut', 'Ikterik'],
                onsetDate: base,
                createdAt: new Date('2026-04-10T02:00:00Z'),
                hasPe: true,
                peCompletedAt: new Date('2026-04-10T14:00:00Z'), // 12h (<24h)
            }),
            makeRow({
                id: 's2',
                kecamatan: 'Tembalang',
                kelurahan: 'Meteseh',
                sourceType: 'PUSKESMAS',
                sourceFacilityName: 'Puskesmas Rowosari',
                assignedPuskesmasId: 'pkm-1',
                assignedPuskesmasName: 'Puskesmas Rowosari',
                caseClass: 'PROBABLE',
                outcome: 'SEMBUH',
                patientGender: 'P',
                patientAge: 48,
                symptoms: ['Demam Akut', 'Nyeri Betis'],
                onsetDate: new Date('2026-04-15T02:00:00Z'),
                createdAt: new Date('2026-04-15T02:00:00Z'),
                hasPe: true,
                peCompletedAt: new Date('2026-04-17T02:00:00Z'), // 48h (24-72h)
            }),
            makeRow({
                id: 's3',
                kecamatan: 'Banyumanik',
                kelurahan: 'Srondol',
                sourceType: 'RS',
                sourceFacilityName: 'RSUP Kariadi',
                assignedPuskesmasId: 'pkm-2',
                assignedPuskesmasName: 'Puskesmas Ngesrep',
                caseClass: 'SUSPEK',
                outcome: 'MASIH_DIRAWAT',
                patientGender: 'L',
                patientAge: 19,
                symptoms: ['Demam Akut'],
                onsetDate: new Date('2026-04-20T02:00:00Z'),
                createdAt: new Date('2026-04-20T02:00:00Z'),
                hasPe: true,
                peCompletedAt: new Date('2026-04-25T02:00:00Z'), // 120h (>72h)
            }),
            makeRow({
                id: 's4',
                kecamatan: 'Banyumanik',
                kelurahan: 'Srondol',
                sourceType: 'RS',
                sourceFacilityName: 'RSUP Kariadi',
                assignedPuskesmasId: 'pkm-2',
                assignedPuskesmasName: 'Puskesmas Ngesrep',
                caseClass: 'SUSPEK',
                outcome: 'SEMBUH',
                patientGender: 'P',
                patientAge: 22,
                symptoms: ['Demam Akut'],
                onsetDate: new Date('2026-05-05T02:00:00Z'), // outside April
                hasPe: false,
            }),
        ];

        const april = resolvePeriod({ type: 'bulanan', year: 2026, value: 4 });
        const rekap = buildLeptoSurveillanceRekap(rows, {
            period: april,
            groupBy: 'wilayah',
        });

        expect(rekap.level).toBe('kecamatan');
        expect(rekap.summary.total).toBe(3);
        expect(rekap.summary.confirmed).toBe(1);
        expect(rekap.summary.probable).toBe(1);
        expect(rekap.summary.suspect).toBe(1);
        expect(rekap.summary.died).toBe(1);
        expect(rekap.summary.cfrPct).toBe(33.3);
        expect(rekap.summary.peCoveragePct).toBe(100);
        // 12-month trend includes May row too
        expect(rekap.byMonth[3].total).toBe(3);
        expect(rekap.byMonth[4].total).toBe(1);

        expect(rekap.faskesRows.map((f) => [f.name, f.category, f.total])).toEqual([
            ['Puskesmas Rowosari', 'PUSKESMAS', 1],
            ['RSUD Wongsonegoro', 'RUMAH_SAKIT', 1],
            ['RSUP Kariadi', 'RUMAH_SAKIT', 1],
        ]);
        expect(rekap.peComplianceTotals).toEqual({
            totalCases: 3,
            peDone: 3,
            pePending: 0,
            under24h: 1,
            hours24to72: 1,
            over72h: 1,
            compliancePct: 100,
        });
        expect(rekap.symptomCounts[0]).toEqual({
            label: 'Demam Akut',
            count: 3,
            pct: 100,
        });

        // Drill-down to Tembalang -> kelurahan level
        const drilled = buildLeptoSurveillanceRekap(rows, {
            period: april,
            scope: { kecamatan: 'Tembalang' },
        });
        expect(drilled.level).toBe('kelurahan');
        expect(drilled.breadcrumbs).toHaveLength(2);
        expect(drilled.ageReport.rows.map((r) => r.name)).toEqual([
            'Bulusan',
            'Meteseh',
        ]);

        // Drill-down to Bulusan -> cases level
        const casesView = buildLeptoSurveillanceRekap(rows, {
            period: april,
            scope: { kecamatan: 'Tembalang', kelurahan: 'Bulusan' },
        });
        expect(casesView.level).toBe('cases');
        expect(casesView.filteredRows.map((r) => r.id)).toEqual(['s1']);

        // Clinical filter
        const filteredOnlyMale = buildLeptoSurveillanceRekap(rows, {
            period: april,
            filters: { gender: 'L', caseClass: 'KONFIRMASI' },
        });
        expect(filteredOnlyMale.summary.total).toBe(1);
        expect(filteredOnlyMale.filteredRows[0].id).toBe('s1');
    });
});
