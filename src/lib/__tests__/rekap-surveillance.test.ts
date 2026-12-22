import { describe, expect, it } from 'vitest';
import { wibMidnight } from '../domain/report-period';
import {
    generateDailyWorkbook,
    generateFaskesDiscoveryWorkbook,
    generateSurveillanceWorkbook,
} from '../domain/surveillance-excel';
import {
    buildAgeReportFromRecords,
    buildDailyCaseReportsFromRecords,
    buildFaskesDiscoveryReportFromRecords,
    buildSkeletonEntries,
    classifyDayInterval,
    classifyDischargeStatus,
    classifyPeComplianceBucket,
    computePeResponseHours,
    extractRtRw,
    formatRtRwLabel,
    type NormalizedSurveillanceRecord,
    parseDiagnosisFilter,
    parseRtRwNumber,
    resolveFaskesPenemu,
    type WilayahKelurahanOption,
} from '../domain/surveillance-types';

const SAMPLE_KEL: WilayahKelurahanOption[] = [
    {
        id: 'kel-1',
        name: 'Kalijaga',
        kecamatan: 'Harjamukti',
        rtCountsByRw: [3, 2],
    },
    {
        id: 'kel-2',
        name: 'Argasunya',
        kecamatan: 'Harjamukti',
        rtCountsByRw: null,
    },
    {
        id: 'kel-3',
        name: 'Kesambi',
        kecamatan: 'Kesambi',
        rtCountsByRw: [2],
    },
];

function makeRecord(
    overrides: Partial<NormalizedSurveillanceRecord> = {},
): NormalizedSurveillanceRecord {
    return {
        id: 'rep-1',
        reportNumber: 'RS-20261105-0001',
        patientAge: 10,
        patientGender: 'L',
        caseType: 'DENGUE',
        status: 'PE_COMPLETED',
        dischargeStatus: 'PULANG_SEMBUH',
        admissionDate: wibMidnight(2026, 11, 5),
        symptomOnsetDate: wibMidnight(2026, 11, 2),
        diagnosisDate: wibMidnight(2026, 11, 6),
        dischargeDate: wibMidnight(2026, 11, 10),
        kecamatan: 'Harjamukti',
        kelurahan: 'Kalijaga',
        rwNum: 1,
        rtNum: 2,
        assignedPuskesmasId: 'pkm-1',
        faskesName: 'RSD Gunung Jati',
        faskesCategory: 'RUMAH_SAKIT',
        peDate: wibMidnight(2026, 11, 7),
        peValid: true,
        abj: 96,
        hasLarvasidasi: true,
        hasDoneFogging: false,
        ...overrides,
    };
}

describe('rekap surveillance skeleton, drill-down & daily tables', () => {
    it('normalizes canonical integer RT/RW from 003 / 03 / 3 / RW 03', () => {
        expect(parseRtRwNumber('003')).toBe(3);
        expect(parseRtRwNumber('03')).toBe(3);
        expect(parseRtRwNumber('3')).toBe(3);
        expect(parseRtRwNumber('RW 03')).toBe(3);
        expect(parseRtRwNumber('-')).toBeNull();
    });

    it('keeps 0-case skeleton rows at Kecamatan -> Kelurahan -> RW -> RT levels', () => {
        const kecSkel = buildSkeletonEntries({
            level: 'kecamatan',
            allowedKelurahan: SAMPLE_KEL,
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
        });
        expect(kecSkel.map((s) => s.name)).toEqual([
            'Kec. Harjamukti',
            'Kec. Kesambi',
        ]);

        const ageKec = buildAgeReportFromRecords({
            records: [makeRecord()],
            level: 'kecamatan',
            skeleton: kecSkel,
            allowedKelurahan: SAMPLE_KEL,
        });
        expect(ageKec.rows).toHaveLength(2);
        expect(ageKec.rows[0].totalCases.all).toBe(1);
        expect(ageKec.rows[1].totalCases.all).toBe(0); // Kesambi stays visible with 0

        // RW level for Kalijaga (2 RWs)
        const rwSkel = buildSkeletonEntries({
            level: 'rw',
            allowedKelurahan: SAMPLE_KEL,
            selectedKecamatan: 'Harjamukti',
            selectedKelurahan: SAMPLE_KEL[0],
            selectedRwNum: null,
            selectedRtNum: null,
        });
        expect(rwSkel.map((s) => s.name)).toEqual(['RW 01', 'RW 02']);

        // RT level for RW 01 (3 RTs)
        const rtSkel = buildSkeletonEntries({
            level: 'rt',
            allowedKelurahan: SAMPLE_KEL,
            selectedKecamatan: 'Harjamukti',
            selectedKelurahan: SAMPLE_KEL[0],
            selectedRwNum: 1,
            selectedRtNum: null,
        });
        expect(rtSkel.map((s) => s.name)).toEqual(['RT 01', 'RT 02', 'RT 03']);
        const ageRt = buildAgeReportFromRecords({
            records: [makeRecord({ rwNum: 1, rtNum: 2 })],
            level: 'rt',
            skeleton: rtSkel,
            allowedKelurahan: SAMPLE_KEL,
        });
        expect(ageRt.rows.map((r) => r.totalCases.all)).toEqual([0, 1, 0]);
    });

    it('resolves Faskes Penemu with sourceInstitution > sourceFacilityName > reporterInstitution', () => {
        const lookup = new Map([
            [
                'rsd gunung jati',
                { name: 'RSD Gunung Jati', type: 'RUMAH_SAKIT' },
            ],
        ]);
        expect(
            resolveFaskesPenemu({
                sourceInstName: 'RS Sumber Kasih',
                sourceInstType: 'RUMAH_SAKIT',
                sourceFacilityName: 'Manual',
                reporterInstName: 'Puskesmas Kalijaga',
                reporterInstType: 'PUSKESMAS',
                institutionLookupByLowerName: lookup,
            }),
        ).toEqual({ name: 'RS Sumber Kasih', category: 'RUMAH_SAKIT' });

        expect(
            resolveFaskesPenemu({
                sourceFacilityName: 'rsd gunung jati',
                reporterInstName: 'Puskesmas Kalijaga',
                reporterInstType: 'PUSKESMAS',
                institutionLookupByLowerName: lookup,
            }),
        ).toEqual({ name: 'RSD Gunung Jati', category: 'RUMAH_SAKIT' });
    });

    it('classifies interval buckets including > 4 Minggu and negative dates as UNKNOWN', () => {
        const start = wibMidnight(2026, 11, 1);
        expect(classifyDayInterval(start, wibMidnight(2026, 11, 5))).toBe(
            'LT_1W',
        );
        expect(classifyDayInterval(start, wibMidnight(2026, 11, 10))).toBe(
            'W1_2',
        );
        expect(classifyDayInterval(start, wibMidnight(2026, 11, 25))).toBe(
            'W2_4',
        );
        expect(classifyDayInterval(start, wibMidnight(2026, 12, 5))).toBe(
            'GT_4W',
        );
        expect(classifyDayInterval(wibMidnight(2026, 11, 10), start)).toBe(
            'UNKNOWN',
        );
        expect(classifyDayInterval(null, start)).toBe('UNKNOWN');
    });

    it('classifies canonical enum and legacy free-text dischargeStatus', () => {
        expect(classifyDischargeStatus('MENINGGAL')).toBe('MENINGGAL');
        expect(classifyDischargeStatus('Pasien wafat di ICU')).toBe(
            'MENINGGAL',
        );
        expect(classifyDischargeStatus('MASIH_DIRAWAT')).toBe('MASIH_DIRAWAT');
        expect(classifyDischargeStatus(null)).toBe('TIDAK_DIKETAHUI');
    });

    it('builds 5 consistent daily tables with explicit 0s and valid 5-sheet Excel export', async () => {
        const r1 = makeRecord({
            id: 'r1',
            patientGender: 'L',
            dischargeStatus: 'MENINGGAL',
            admissionDate: wibMidnight(2026, 11, 5),
            diagnosisDate: wibMidnight(2026, 11, 6),
            dischargeDate: wibMidnight(2026, 11, 8),
            peDate: wibMidnight(2026, 11, 7),
            peValid: true,
        });
        const r2 = makeRecord({
            id: 'r2',
            patientGender: 'P',
            patientAge: 30,
            status: 'FOGGING_REQUIRED',
            dischargeStatus: 'MASIH_DIRAWAT',
            admissionDate: wibMidnight(2026, 11, 12),
            symptomOnsetDate: wibMidnight(2026, 10, 1), // > 4 Minggu before Nov 12
            diagnosisDate: wibMidnight(2026, 11, 12),
            dischargeDate: null,
            peDate: null,
            peValid: false,
            faskesName: 'Puskesmas Kalijaga',
            faskesCategory: 'PUSKESMAS',
        });

        const daily = buildDailyCaseReportsFromRecords({
            records: [r1, r2],
            year: 2026,
            month: 11,
            locationName: 'KOTA CIREBON',
            titlePrefix: 'KOTA CIREBON',
            isRs: false,
            seedHospitals: ['RSD Gunung Jati', 'RS Sumber Kasih'],
            seedPuskesmas: ['Puskesmas Kalijaga'],
        });

        expect(daily.daysInMonth).toBe(30);
        expect(daily.tables).toHaveLength(6);

        // Table 3 (Tindak Lanjut) and Table 5 (Faskes Penemu) share admissionDate => exact parity
        const t3 = daily.tables.find((t) => t.id === 'tindaklanjut')!;
        const t5 = daily.tables.find((t) => t.id === 'faskes')!;
        const tDx = daily.tables.find((t) => t.id === 'diagnosa')!;
        expect(t3.grandTotal).toBe(2);
        expect(t5.grandTotal).toBe(2);
        expect(tDx.grandTotal).toBe(2);

        // Table 2 (PE vs SO) only includes r1 (r2 has no valid PE)
        const t2 = daily.tables.find((t) => t.id === 'pevsso')!;
        expect(t2.grandTotal).toBe(1);

        // Table 1 (SO vs DG) has r2 in GT_4W bucket
        const t1 = daily.tables.find((t) => t.id === 'sovsdg')!;
        expect(t1.rows.find((row) => row.key === 'GT_4W')?.total).toBe(1);

        // Every table has row sums matching dailyTotals and grandTotal
        for (const t of daily.tables) {
            const colSum = t.dailyTotals.reduce((a, b) => a + b, 0);
            expect(colSum).toBe(t.grandTotal);
            const dataRows = t.rows.filter(
                (row) => row.kind !== 'group_subtotal',
            );
            const rowSum = dataRows.reduce((a, row) => a + row.total, 0);
            expect(rowSum).toBe(t.grandTotal);
        }

        // 0-case hospital ('RS Sumber Kasih') still appears in Table 5 with total 0
        expect(
            t5.rows.find((row) => row.label === 'RS Sumber Kasih')?.total,
        ).toBe(0);

        // ExcelJS workbook builds cleanly with 6 sheets
        const wb = await generateDailyWorkbook(daily);
        expect(wb.worksheets).toHaveLength(6);
    });

    it('parses diagnosis filter aliases and computes per-diagnosis breakdown in AgeReport, Daily, and Excel', async () => {
        expect(parseDiagnosisFilter('SUSPECTED_DENGUE')).toBe(
            'SUSPECTED_DENGUE',
        );
        expect(parseDiagnosisFilter('dd')).toBe('SUSPECTED_DENGUE');
        expect(parseDiagnosisFilter('dbd')).toBe('DENGUE');
        expect(parseDiagnosisFilter('dhf')).toBe('DENGUE');
        expect(parseDiagnosisFilter('dss')).toBe('DSS');
        expect(parseDiagnosisFilter('TOTAL')).toBeUndefined();
        expect(parseDiagnosisFilter('')).toBeUndefined();

        const records = [
            makeRecord({ id: 'd1', caseType: 'SUSPECTED_DENGUE' }),
            makeRecord({ id: 'd2', caseType: 'DENGUE' }),
            makeRecord({ id: 'd3', caseType: 'DENGUE' }),
            makeRecord({ id: 'd4', caseType: 'DHF' }),
            makeRecord({ id: 'd5', caseType: 'DSS' }),
        ];

        const kecSkel = buildSkeletonEntries({
            level: 'kecamatan',
            allowedKelurahan: SAMPLE_KEL,
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
        });
        const ageReport = buildAgeReportFromRecords({
            records,
            level: 'kecamatan',
            skeleton: kecSkel,
            allowedKelurahan: SAMPLE_KEL,
        });

        expect(ageReport.rows[0].diagnosisCounts).toEqual({
            dd: 1,
            dbd: 3,
            dss: 1,
            total: 5,
        });
        expect(ageReport.totals.diagnosisCounts).toEqual({
            dd: 1,
            dbd: 3,
            dss: 1,
            total: 5,
        });
        expect(ageReport.totals.diagnosisCounts.total).toBe(
            ageReport.totals.totalCases.all,
        );

        const dailyFiltered = buildDailyCaseReportsFromRecords({
            records,
            year: 2026,
            month: 11,
            locationName: 'KOTA CIREBON',
            titlePrefix: 'KOTA CIREBON',
            isRs: false,
            seedHospitals: [],
            seedPuskesmas: [],
            diagnosisFilter: 'DENGUE',
        });
        const dxTable = dailyFiltered.tables.find((t) => t.id === 'diagnosa')!;
        expect(dxTable.grandTotal).toBe(3);
        expect(dxTable.rows.find((r) => r.key === 'DENGUE')?.total).toBe(3);
        expect(dxTable.rows.find((r) => r.key === 'DSS')?.total).toBe(0);

        const wb = await generateSurveillanceWorkbook({
            title: 'TEST REKAP',
            subtitle: 'KOTA CIREBON',
            locationName: 'KOTA CIREBON',
            periodLabel: 'November 2026',
            periodShortLabel: 'Nov 2026',
            periodFileSlug: '2026-11',
            periodSpec: { type: 'bulanan', year: 2026, value: 11 },
            month: 11,
            year: 2026,
            level: 'kecamatan',
            scope: {},
            breadcrumbs: [{ label: 'Kota Cirebon', scope: {} }],
            faskesPenemu: ageReport.faskesPenemu,
            rows: ageReport.rows,
            rtCases: [],
            totals: ageReport.totals,
        });
        const ws = wb.getWorksheet('Rekap Golongan Umur')!;
        expect(ws.getCell(4, 29).value).toBe('DIAGNOSA');
        expect(ws.getCell(6, 29).value).toBe('DD');
        expect(ws.getCell(6, 30).value).toBe('DBD');
        expect(ws.getCell(6, 31).value).toBe('DSS');
        expect(ws.getCell(6, 32).value).toBe('TOTAL');
        // Row 7 (Kec. Harjamukti): cols 29..32 => 1, 3, 1, 5
        expect(ws.getCell(7, 29).value).toBe(1);
        expect(ws.getCell(7, 30).value).toBe(3);
        expect(ws.getCell(7, 31).value).toBe(1);
        expect(ws.getCell(7, 32).value).toBe(5);
    });

    it('supports unbounded RW/RT numbers in parsing, formatting, skeleton merging, and drill-down', () => {
        expect(parseRtRwNumber('1250')).toBe(1250);
        expect(formatRtRwLabel('RW', 125)).toBe('RW 125');
        expect(formatRtRwLabel('RT', 1250)).toBe('RT 1250');
        expect(extractRtRw('Jl. Raya RT 1250 / RW 350')).toEqual({
            rt: '1250',
            rw: '350',
        });

        const unconfiguredWithObserved: WilayahKelurahanOption = {
            id: 'kel-unconf',
            name: 'Argasunya',
            kecamatan: 'Harjamukti',
            rtCountsByRw: null,
            observedRtByRw: { '125': [250], '12': [5] },
        };

        const rwSkel = buildSkeletonEntries({
            level: 'rw',
            allowedKelurahan: [unconfiguredWithObserved],
            selectedKecamatan: 'Harjamukti',
            selectedKelurahan: unconfiguredWithObserved,
            selectedRwNum: null,
            selectedRtNum: null,
        });
        expect(rwSkel.map((s) => s.name)).toEqual(['RW 12', 'RW 125']);
        expect(rwSkel[1].drillKey?.rw).toBe('125');

        const ageRw = buildAgeReportFromRecords({
            records: [
                makeRecord({
                    id: 'r-high',
                    kelurahan: 'Argasunya',
                    rwNum: 125,
                    rtNum: 250,
                }),
                makeRecord({
                    id: 'r-extra',
                    kelurahan: 'Argasunya',
                    rwNum: 1500,
                    rtNum: 10,
                }),
            ],
            level: 'rw',
            skeleton: rwSkel,
            allowedKelurahan: [unconfiguredWithObserved],
            selectedKelurahan: unconfiguredWithObserved,
        });
        expect(ageRw.rows.map((r) => r.name)).toEqual([
            'RW 12',
            'RW 125',
            'RW 1500',
        ]);
        expect(ageRw.rows[2].drillKey).toEqual({
            kec: 'Harjamukti',
            kel: 'kel-unconf',
            rw: '1500',
        });

        const rtSkel = buildSkeletonEntries({
            level: 'rt',
            allowedKelurahan: [unconfiguredWithObserved],
            selectedKecamatan: 'Harjamukti',
            selectedKelurahan: unconfiguredWithObserved,
            selectedRwNum: 125,
            selectedRtNum: null,
        });
        expect(rtSkel.map((s) => s.name)).toEqual(['RT 250']);

        const ageRt = buildAgeReportFromRecords({
            records: [
                makeRecord({
                    id: 'r-high-rt',
                    kelurahan: 'Argasunya',
                    rwNum: 125,
                    rtNum: 250,
                }),
                makeRecord({
                    id: 'r-higher-rt',
                    kelurahan: 'Argasunya',
                    rwNum: 125,
                    rtNum: 1250,
                }),
            ],
            level: 'rt',
            skeleton: rtSkel,
            allowedKelurahan: [unconfiguredWithObserved],
            selectedKelurahan: unconfiguredWithObserved,
            selectedRwNum: 125,
        });
        expect(ageRt.rows.map((r) => r.name)).toEqual(['RT 250', 'RT 1250']);
        expect(ageRt.rows[1].drillKey).toEqual({
            kec: 'Harjamukti',
            kel: 'kel-unconf',
            rw: '125',
            rt: '1250',
        });
    });

    it('keeps PUSKESMAS_POLI reports in PUSKESMAS category even without lookup match', () => {
        const lookup = new Map([
            [
                'rsd gunung jati',
                { name: 'RSD Gunung Jati', type: 'RUMAH_SAKIT' },
            ],
        ]);

        expect(
            resolveFaskesPenemu({
                sourceType: 'PUSKESMAS_POLI',
                sourceInstName: null,
                sourceFacilityName: 'UPTD Puskesmas Kalijaga',
                reporterInstName: 'Puskesmas Kalijaga',
                reporterInstType: 'PUSKESMAS',
                institutionLookupByLowerName: lookup,
            }),
        ).toEqual({ name: 'Puskesmas Kalijaga', category: 'PUSKESMAS' });

        expect(
            resolveFaskesPenemu({
                sourceType: 'PUSKESMAS_POLI',
                sourceInstName: null,
                sourceFacilityName: 'Poli DBD Puskesmas Mandiri',
                reporterInstName: null,
                reporterInstType: null,
                institutionLookupByLowerName: lookup,
            }),
        ).toEqual({
            name: 'Poli DBD Puskesmas Mandiri',
            category: 'PUSKESMAS',
        });
    });

    it('groups non-coverage kelurahan records into separate rows instead of collapsing into one other row', () => {
        const scopedKel = [SAMPLE_KEL[0]]; // Only Kalijaga
        const skel = buildSkeletonEntries({
            level: 'kelurahan',
            allowedKelurahan: scopedKel,
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
        });

        const res = buildAgeReportFromRecords({
            records: [
                makeRecord({ id: 'k1', kelurahan: 'Kalijaga' }),
                makeRecord({
                    id: 'k2',
                    kelurahan: 'Kesambi',
                    kecamatan: 'Kesambi',
                }),
                makeRecord({
                    id: 'k3',
                    kelurahan: 'Pekiringan',
                    kecamatan: 'Kesambi',
                }),
            ],
            level: 'kelurahan',
            skeleton: skel,
            allowedKelurahan: scopedKel,
        });

        expect(res.rows.map((r) => r.name)).toEqual([
            'Kalijaga',
            'Kesambi (Luar Wilayah)',
            'Pekiringan (Luar Wilayah)',
        ]);
        expect(res.rows.map((r) => r.totalCases.all)).toEqual([1, 1, 1]);
        expect(res.totals.totalCases.all).toBe(3);
    });

    it('infers free-text RS and Puskesmas categories cleanly in resolveFaskesPenemu', () => {
        const emptyLookup = new Map<string, { name: string; type: string }>();

        expect(
            resolveFaskesPenemu({
                sourceFacilityName: 'RS Siloam Cirebon',
                institutionLookupByLowerName: emptyLookup,
            }),
        ).toEqual({ name: 'RS Siloam Cirebon', category: 'RUMAH_SAKIT' });

        expect(
            resolveFaskesPenemu({
                sourceFacilityName: 'UPTD Puskesmas Baru',
                institutionLookupByLowerName: emptyLookup,
            }),
        ).toEqual({ name: 'UPTD Puskesmas Baru', category: 'PUSKESMAS' });

        expect(
            resolveFaskesPenemu({
                sourceFacilityName: 'Klinik Pratama Harapan',
                institutionLookupByLowerName: emptyLookup,
            }),
        ).toEqual({ name: 'Klinik Pratama Harapan', category: 'LAINNYA' });
    });

    it('supports Per Puskesmas grouping with 0-case rows, drillKey { pk }, and Dinas 4-row-header Excel export', async () => {
        const pkmOptions = [
            { id: 'pkm-1', name: 'KEJAKSAN' },
            { id: 'pkm-2', name: 'PAMITRAN' },
        ];
        const kelToPkm = new Map([['kalijaga', 'pkm-1']]);

        const skel = buildSkeletonEntries({
            level: 'puskesmas',
            allowedKelurahan: SAMPLE_KEL,
            puskesmasOptions: pkmOptions,
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
        });
        expect(skel).toEqual([
            { id: 'pkm:pkm-1', name: 'KEJAKSAN', drillKey: { pk: 'pkm-1' } },
            { id: 'pkm:pkm-2', name: 'PAMITRAN', drillKey: { pk: 'pkm-2' } },
        ]);

        const res = buildAgeReportFromRecords({
            records: [
                makeRecord({
                    id: 'p1',
                    patientAge: 10,
                    patientGender: 'L',
                    assignedPuskesmasId: 'pkm-1',
                    abj: 96,
                }),
                makeRecord({
                    id: 'p2',
                    patientAge: 20,
                    patientGender: 'P',
                    assignedPuskesmasId: null,
                    kelurahan: 'Kalijaga',
                    abj: 94,
                }),
            ],
            level: 'puskesmas',
            skeleton: skel,
            allowedKelurahan: SAMPLE_KEL,
            puskesmasOptions: pkmOptions,
            puskesmasIdByLowerKelName: kelToPkm,
        });

        expect(res.rows).toHaveLength(2);
        expect(res.rows[0].name).toBe('KEJAKSAN');
        expect(res.rows[0].drillKey).toEqual({ pk: 'pkm-1' });
        expect(res.rows[0].totalCases.all).toBe(2);
        expect(res.rows[1].name).toBe('PAMITRAN');
        expect(res.rows[1].totalCases.all).toBe(0);

        const wb = await generateSurveillanceWorkbook(
            {
                title: 'LAPORAN PENDERITA DBD MENURUT GOLONGAN UMUR',
                subtitle: 'KOTA CIREBON — JANUARI 2026',
                locationName: 'KOTA CIREBON',
                periodLabel: 'Januari 2026',
                periodShortLabel: 'Jan 2026',
                periodFileSlug: '2026-01',
                periodSpec: { type: 'bulanan', year: 2026, value: 1 },
                month: 1,
                year: 2026,
                level: 'puskesmas',
                groupBy: 'puskesmas',
                scope: {},
                breadcrumbs: [{ label: 'Kota Cirebon', scope: {} }],
                faskesPenemu: res.faskesPenemu,
                rows: res.rows,
                rtCases: [],
                totals: res.totals,
            },
            { format: 'dinas' },
        );

        const ws = wb.getWorksheet('Golongan Umur (Format Dinas)')!;
        expect(ws).toBeDefined();
        expect(ws.getCell(4, 2).value).toBe('Puskesmas');
        expect(ws.getCell(4, 3).value).toBe('Golongan Umur');
        expect(ws.getCell(5, 23).value).toBe('Total');
        expect(ws.getCell(6, 3).value).toBe('Laki');
        expect(ws.getCell(6, 5).value).toBe('Perempuan');
        expect(ws.getCell(7, 3).value).toBe('P');
        expect(ws.getCell(7, 4).value).toBe('M');
        expect(ws.getCell(4, 27).value).toBe('Jumlah kasus');
        expect(ws.getCell(4, 32).value).toBe('ABJ');
        // Row 8 (KEJAKSAN): < 1 th L(P) is 0 -> blank ''
        expect(ws.getCell(8, 3).value).toBe('');
        // Row 8: 5-14 th L(P) (col 11) is 1, Total L(P) (col 23) is 1, Total P(P) (col 25) is 1
        expect(ws.getCell(8, 11).value).toBe(1);
        expect(ws.getCell(8, 23).value).toBe(1);
        expect(ws.getCell(8, 25).value).toBe(1);
        // Row 9 (PAMITRAN): 0-case Total L(P) stays explicit 0
        expect(ws.getCell(9, 23).value).toBe(0);
        // Row 10 (Jumlah footer)
        expect(ws.getCell(10, 1).value).toBe('Jumlah');
        expect(ws.getCell(10, 27).value).toBe(2);
        expect(ws.getCell(10, 32).value).toBe('95,0');
    });

    it('builds Faskes Discovery report for RS, Puskesmas, and Lainnya with Excel export', async () => {
        const records = [
            makeRecord({
                id: 'f1',
                faskesName: 'RSD Gunung Jati',
                faskesCategory: 'RUMAH_SAKIT',
                caseType: 'DENGUE',
                dischargeStatus: 'PULANG_SEMBUH',
                peValid: true,
                hasDoneFogging: true,
            }),
            makeRecord({
                id: 'f2',
                faskesName: 'RSD Gunung Jati',
                faskesCategory: 'RUMAH_SAKIT',
                caseType: 'DSS',
                patientGender: 'P',
                dischargeStatus: 'MENINGGAL',
                peValid: false,
                hasDoneFogging: false,
            }),
            makeRecord({
                id: 'f3',
                faskesName: 'Puskesmas Kejaksan',
                faskesCategory: 'PUSKESMAS',
                caseType: 'SUSPECTED_DENGUE',
                peValid: true,
                hasDoneFogging: false,
            }),
            makeRecord({
                id: 'f4',
                faskesName: 'Klinik Mitra',
                faskesCategory: 'LAINNYA',
                caseType: 'DENGUE',
                peValid: false,
                hasDoneFogging: false,
            }),
        ];

        const discovery = buildFaskesDiscoveryReportFromRecords({
            records,
            locationName: 'KOTA CIREBON',
            periodLabel: 'November 2026',
            periodShortLabel: 'Nov 2026',
            periodFileSlug: '2026-11',
            seedHospitals: ['RSD Gunung Jati', 'RS Sumber Kasih'],
            seedPuskesmas: ['Puskesmas Kejaksan', 'Puskesmas Kesambi'],
        });

        expect(discovery.totals.totalCases).toBe(4);
        expect(discovery.totals.deceasedCount).toBe(1);
        expect(discovery.totals.diPe).toBe(2);
        expect(discovery.totals.belumPe).toBe(2);
        expect(discovery.totals.difogging).toBe(1);

        expect(discovery.groups.rumahSakit.totalCases).toBe(2);
        expect(discovery.groups.rumahSakit.sharePct).toBe(50);
        expect(discovery.groups.rumahSakit.facilityCount).toBe(2);
        expect(discovery.groups.rumahSakit.activeFacilityCount).toBe(1);

        expect(discovery.groups.puskesmas.totalCases).toBe(1);
        expect(discovery.groups.puskesmas.sharePct).toBe(25);
        expect(discovery.groups.puskesmas.facilityCount).toBe(2);
        expect(discovery.groups.puskesmas.activeFacilityCount).toBe(1);

        expect(discovery.groups.lainnya.totalCases).toBe(1);
        expect(discovery.groups.lainnya.sharePct).toBe(25);

        const wb = await generateFaskesDiscoveryWorkbook(discovery);
        const ws = wb.getWorksheet('Penemuan Kasus RS & PKM')!;
        expect(ws).toBeDefined();
        expect(ws.getCell(4, 2).value).toBe('NAMA FASKES PENEMU');
        expect(ws.getCell(5, 2).value).toBe('RSD Gunung Jati');
        expect(ws.getCell(5, 4).value).toBe(2);
        expect(ws.getCell(5, 5).value).toBe('50%');
    });

    it('renders Format Dinas directly per kelurahan with Kelurahan header and all kelurahan rows', async () => {
        const kelSkel = buildSkeletonEntries({
            level: 'kelurahan',
            allowedKelurahan: SAMPLE_KEL,
            selectedKelurahan: null,
            selectedRwNum: null,
            selectedRtNum: null,
        });
        expect(kelSkel.map((s) => s.name)).toEqual([
            'Kalijaga',
            'Argasunya',
            'Kesambi',
        ]);

        const ageKel = buildAgeReportFromRecords({
            records: [
                makeRecord({
                    id: 'k1',
                    kelurahan: 'Kalijaga',
                    patientAge: 8,
                    patientGender: 'L',
                }),
                makeRecord({
                    id: 'k2',
                    kelurahan: 'Kesambi',
                    patientAge: 25,
                    patientGender: 'P',
                }),
            ],
            level: 'kelurahan',
            skeleton: kelSkel,
            allowedKelurahan: SAMPLE_KEL,
        });

        expect(ageKel.rows.map((r) => r.name)).toEqual([
            'Kalijaga',
            'Argasunya',
            'Kesambi',
        ]);

        const wb = await generateSurveillanceWorkbook(
            {
                title: 'LAPORAN PENDERITA DBD MENURUT GOLONGAN UMUR',
                subtitle: 'KOTA CIREBON — JANUARI 2026',
                locationName: 'KOTA CIREBON',
                periodLabel: 'Januari 2026',
                periodShortLabel: 'Jan 2026',
                periodFileSlug: '2026-01',
                periodSpec: { type: 'bulanan', year: 2026, value: 1 },
                month: 1,
                year: 2026,
                level: 'kelurahan',
                groupBy: 'kelurahan',
                scope: {},
                breadcrumbs: [{ label: 'Kota Cirebon', scope: {} }],
                faskesPenemu: ageKel.faskesPenemu,
                rows: ageKel.rows,
                rtCases: [],
                totals: ageKel.totals,
            },
            { format: 'dinas' },
        );

        const ws = wb.getWorksheet('Golongan Umur (Format Dinas)')!;
        expect(ws).toBeDefined();
        expect(ws.getCell(4, 2).value).toBe('Kelurahan');
        expect(ws.getCell(8, 2).value).toBe('Kalijaga');
        expect(ws.getCell(8, 27).value).toBe(1);
        expect(ws.getCell(9, 2).value).toBe('Argasunya');
        expect(ws.getCell(9, 23).value).toBe(0);
        expect(ws.getCell(10, 2).value).toBe('Kesambi');
        expect(ws.getCell(10, 27).value).toBe(1);
        expect(ws.getCell(11, 1).value).toBe('Jumlah');
        expect(ws.getCell(11, 27).value).toBe(2);
    });

    it('computes PE compliance from Puskesmas confirmation/assignment rather than RS admissionDate', () => {
        // 1. Patient admitted Dec 4, Puskesmas confirmed Dec 9 10:00 WIB, PE done Dec 10 08:00 WIB (< 24h)
        const h1 = computePeResponseHours({
            admissionDate: new Date('2026-12-04T03:00:00Z'), // Dec 4 10:00 WIB
            acceptedAt: new Date('2026-12-09T03:00:00Z'), // Dec 9 10:00 WIB
            peDate: new Date('2026-12-09T17:00:00Z'), // Dec 10 00:00 WIB (date-only)
            peCreatedAt: new Date('2026-12-10T01:00:00Z'), // Dec 10 08:00 WIB
        });
        expect(h1).toBe(22);
        expect(classifyPeComplianceBucket(h1)).toBe('under24h');

        // 2. Confirmed Dec 8 10:00 WIB, PE submitted Dec 10 08:00 WIB (46h < 2 days) -> hours24to72 (patuh)
        const h2 = computePeResponseHours({
            admissionDate: new Date('2026-12-01T03:00:00Z'),
            acceptedAt: new Date('2026-12-08T03:00:00Z'),
            peDate: new Date('2026-12-09T17:00:00Z'),
            peCreatedAt: new Date('2026-12-10T01:00:00Z'),
        });
        expect(h2).toBe(46);
        expect(classifyPeComplianceBucket(h2)).toBe('hours24to72');

        // 3. Backdated date-only peDate on Dec 10 entered later on Dec 12 after Dec 9 confirmation -> 24h (under24h)
        const h3 = computePeResponseHours({
            admissionDate: new Date('2026-12-01T03:00:00Z'),
            acceptedAt: new Date('2026-12-09T03:00:00Z'),
            peDate: new Date('2026-12-09T17:00:00Z'), // Dec 10 00:00 WIB
            peCreatedAt: new Date('2026-12-12T04:00:00Z'), // entered Dec 12 11:00 WIB
        });
        expect(h3).toBe(24);
        expect(classifyPeComplianceBucket(h3)).toBe('under24h');

        // 4. Field PE performed before clicking confirm -> clamped to 0h (under24h)
        const h4 = computePeResponseHours({
            acceptedAt: new Date('2026-12-10T03:00:00Z'), // Dec 10 10:00 WIB
            peDate: new Date('2026-12-09T17:00:00Z'), // Dec 10 00:00 WIB
            peCreatedAt: new Date('2026-12-10T01:00:00Z'), // Dec 10 08:00 WIB
        });
        expect(h4).toBe(0);
        expect(classifyPeComplianceBucket(h4)).toBe('under24h');

        // 5. Overdue PE (> 72h after confirmation) -> over72h
        const h5 = computePeResponseHours({
            acceptedAt: new Date('2026-12-05T03:00:00Z'), // Dec 5 10:00 WIB
            peDate: new Date('2026-12-09T17:00:00Z'), // Dec 10 00:00 WIB
            peCreatedAt: new Date('2026-12-10T04:00:00Z'), // Dec 10 11:00 WIB (121h)
        });
        expect(h5).toBeGreaterThan(72);
        expect(classifyPeComplianceBucket(h5)).toBe('over72h');
    });
});
