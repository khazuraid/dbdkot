import { describe, expect, it } from 'vitest';
import {
    buildPaghbtbSpecialAllYearsRecap,
    buildPaghbtbSpecialVillageRecap,
    computePaghbtbSpecialRecapTotals,
    flattenPaghbtbSpecialBlocks,
    formatPaghbtbSpecialDate,
    getPaghbtbSpecialDisplayCells,
    getPaghbtbSpecialMeninggalRows,
    groupPaghbtbSpecialRows,
    groupPaghbtbSpecialRowsByKabKota,
    PAGHBTB_SPECIAL_REPORT_HEADERS,
    type PaghbtbSpecialReportRow,
    sanitizePaghbtbSheetName,
} from '../domain/paghbtb-special-report';

function makeRow(
    overrides: Partial<PaghbtbSpecialReportRow> = {},
): PaghbtbSpecialReportRow {
    return {
        id: 'r1',
        kabKota: 'KOTA BANDUNG',
        kecamatan: 'COBLONG',
        kelurahan: 'SADANG SERANG',
        // 15 Jan 2026 10:00 WIB = 03:00 UTC
        incidentAt: '2026-01-15T03:00:00.000Z',
        patientName: 'Budi',
        age: 30,
        gender: 'L',
        occupation: 'Petani',
        address: 'Jl. Merdeka 1',
        agentLabel: 'Ular Kobra / Sendok (Naja sputatrix)',
        agentCategory: 'HEWAN_BERBISA',
        bodyAreas: 'Tangan / Jari / Lengan',
        treatmentDate: '2026-01-15T05:00:00.000Z',
        symptoms: 'Nyeri & bengkak lokal ringan–sedang',
        activity: 'Berkebun',
        actions: 'Imobilisasi & pemasangan bidai',
        antivenomType: 'SABU Polivalen (Bio Farma)',
        antivenomVials: 2,
        outcome: 'SEMBUH',
        facilityName: 'RSUD Test',
        puskesmasName: 'PKM Test',
        isSevere: false,
        sabuGiven: true,
        ...overrides,
    };
}

describe('PAGHBTB Laporan Khusus helpers', () => {
    it('exposes exactly 20 headers in order', () => {
        expect(PAGHBTB_SPECIAL_REPORT_HEADERS).toHaveLength(20);
        expect(PAGHBTB_SPECIAL_REPORT_HEADERS[0]).toBe('NO');
        expect(PAGHBTB_SPECIAL_REPORT_HEADERS[8]).toBe('JENIS PAGHTB');
        expect(PAGHBTB_SPECIAL_REPORT_HEADERS[19]).toBe('NAMA PKM');
    });

    it('formats dates in WIB as DD/MM/YYYY', () => {
        expect(formatPaghbtbSpecialDate('2026-01-15T03:00:00.000Z')).toBe(
            '15/01/2026',
        );
        expect(formatPaghbtbSpecialDate(null)).toBe('-');
        expect(formatPaghbtbSpecialDate('not-a-date')).toBe('-');
    });

    it('groups rows by WIB year then month with per-month numbering', () => {
        const blocks = groupPaghbtbSpecialRows([
            makeRow({ id: 'a' }),
            makeRow({
                id: 'b',
                incidentAt: '2026-02-10T03:00:00.000Z',
            }),
            makeRow({
                id: 'c',
                incidentAt: '2025-12-30T20:00:00.000Z', // 31 Des 2025 WIB
            }),
            makeRow({
                id: 'd',
                incidentAt: '2025-12-31T20:00:00.000Z', // 01 Jan 2026 WIB
            }),
        ]);

        expect(blocks.map((b) => [b.year, b.totalCases])).toEqual([
            [2025, 1],
            [2026, 3],
        ]);
        expect(blocks[1].months.map((m) => [m.month, m.rows.length])).toEqual([
            [1, 2],
            [2, 1],
        ]);
        expect(blocks[1].months[0].rows.map((r) => r.no)).toEqual([1, 2]);
        expect(blocks[0].months[0].rows[0].no).toBe(1);
    });

    it('flattens blocks back into display order', () => {
        const blocks = groupPaghbtbSpecialRows([
            makeRow({ id: 'a' }),
            makeRow({ id: 'b', incidentAt: '2026-02-10T03:00:00.000Z' }),
        ]);
        const flat = flattenPaghbtbSpecialBlocks(blocks);
        expect(flat.map((r) => r.id)).toEqual(['a', 'b']);
    });

    it('builds 12-month recap including zero months', () => {
        const recap = buildPaghbtbSpecialAllYearsRecap([makeRow({})]);
        expect(recap).toHaveLength(1);
        expect(recap[0].months).toHaveLength(12);
        expect(recap[0].months[0].totals.total).toBe(1);
        expect(recap[0].months[1].totals.total).toBe(0);
        expect(recap[0].totals.total).toBe(1);
    });

    it('computes recap totals with vials counted only when SABU given', () => {
        const totals = computePaghbtbSpecialRecapTotals([
            makeRow({}),
            makeRow({
                id: 'x',
                gender: 'P',
                age: 12,
                outcome: 'MENINGGAL',
                isSevere: true,
                sabuGiven: false,
                antivenomVials: 5,
            }),
        ]);
        expect(totals.total).toBe(2);
        expect(totals.male).toBe(1);
        expect(totals.female).toBe(1);
        expect(totals.under15).toBe(1);
        expect(totals.age15Plus).toBe(1);
        expect(totals.severe).toBe(1);
        expect(totals.sabuGiven).toBe(1);
        expect(totals.totalVials).toBe(2);
        expect(totals.recovered).toBe(1);
        expect(totals.died).toBe(1);
    });

    it('builds village recap grouped per kecamatan/kelurahan', () => {
        const rows = buildPaghbtbSpecialVillageRecap([
            makeRow({}),
            makeRow({
                id: 'b2',
                kecamatan: 'coblong',
                kelurahan: 'sadang serang',
            }),
            makeRow({ id: 'c2', kecamatan: 'SUKAJADI', kelurahan: 'PASTEUR' }),
        ]);
        expect(rows).toHaveLength(2);
        expect(rows[0].no).toBe(1);
        expect(rows[0].totals.total).toBe(2);
        expect(rows[1].kecamatan).toBe('SUKAJADI');
    });

    it('groups by kab/kota and filters meninggal rows', () => {
        const groups = groupPaghbtbSpecialRowsByKabKota([
            makeRow({}),
            makeRow({ id: 'b3', kabKota: 'KAB. BANDUNG' }),
        ]);
        expect(groups.map((g) => g.kabKota)).toEqual([
            'KAB. BANDUNG',
            'KOTA BANDUNG',
        ]);
        expect(
            getPaghbtbSpecialMeninggalRows([
                makeRow({}),
                makeRow({ id: 'm', outcome: 'MENINGGAL' }),
            ]),
        ).toHaveLength(1);
    });

    it('produces 20 display cells with fallbacks', () => {
        const cells = getPaghbtbSpecialDisplayCells(
            makeRow({
                kabKota: '',
                occupation: '',
                address: '',
                antivenomType: '',
                antivenomVials: Number.NaN,
                facilityName: '',
                puskesmasName: '',
            }),
            7,
        );
        expect(cells).toHaveLength(20);
        expect(cells[0]).toBe(7);
        expect(cells[1]).toBe('-');
        expect(cells[6]).toBe('-');
        expect(cells[7]).toBe('-');
        expect(cells[16]).toBe(0);
        expect(cells[18]).toBe('-');
        expect(cells[19]).toBe('-');
    });

    it('sanitizes Excel sheet names to 31 unique chars', () => {
        expect(
            sanitizePaghbtbSheetName('KOTA BANDUNG SEJAHTERA ABADI SENTOSA'),
        ).toHaveLength(31);
        expect(sanitizePaghbtbSheetName("a[b]:c*d?e/f\\g'h")).not.toMatch(
            /[[\]:*?/\\']/,
        );
        const used = new Set<string>();
        const first = sanitizePaghbtbSheetName('KOTA BANDUNG', used);
        const second = sanitizePaghbtbSheetName('KOTA BANDUNG', used);
        expect(first).toBe('KOTA BANDUNG');
        expect(second).toBe('KOTA BANDUNG (2)');
    });
});
