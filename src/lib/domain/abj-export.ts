import ExcelJS from 'exceljs';
import { getPortalBranding } from '@/lib/branding';
import { sanitizeExcelCell } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    getAbjAnalytics,
    listAbjSurveys,
    type AbjListFilters,
} from './abj';
import {
    ABJ_CATEGORY_LABEL,
    ABJ_INPUT_MODE_LABEL,
    ABJ_STATUS_LABEL,
    ABJ_ZONE_LABEL,
} from './abj-labels';
import { toWibParts, type ResolvedPeriod } from './report-period';

function s(val: unknown): string {
    if (val === null || val === undefined) return '';
    return sanitizeExcelCell(String(val));
}

function styleHeaderRow(row: ExcelJS.Row) {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.height = 26;
    row.eachCell((cell) => {
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF0F766E' },
        };
        cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
    });
}

function styleDataRow(row: ExcelJS.Row, isStripe = false) {
    row.font = { size: 10 };
    row.alignment = { vertical: 'middle' };
    row.eachCell((cell) => {
        if (isStripe) {
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFF8FAFC' },
            };
        }
        cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
    });
}

/**
 * Generates a 4-sheet Excel workbook modeled on Kemenkes RI SILANTOR Catpor ABJ:
 * 1. Rekap Per Kelurahan
 * 2. Kepatuhan Per Puskesmas
 * 3. Daftar Survei ABJ
 * 4. TPA & Komparasi PE
 */
export async function generateAbjRekapWorkbook(
    actor: Actor,
    period: ResolvedPeriod,
    filters: Omit<AbjListFilters, 'period' | 'page' | 'perPage'> = {},
): Promise<Buffer> {
    const [analytics, surveyList, branding] = await Promise.all([
        getAbjAnalytics(actor, period, filters),
        listAbjSurveys(actor, {
            ...filters,
            period,
            page: 1,
            perPage: 100,
        }),
        getPortalBranding(),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = branding.title || 'WALI-EPI';
    wb.created = new Date();

    // ── Sheet 1: Rekap Per Kelurahan ────────────────────────────────────────
    const wsKel = wb.addWorksheet('Rekap Per Kelurahan');
    wsKel.mergeCells('A1:O1');
    wsKel.getCell('A1').value = s(
        `REKAPITULASI ANGKA BEBAS JENTIK (ABJ) — FORMAT SILANTOR (${branding.institutionName})`,
    );
    wsKel.getCell('A1').font = { bold: true, size: 13 };
    wsKel.mergeCells('A2:O2');
    wsKel.getCell('A2').value = s(
        `Periode: ${period.label} | ABJ Agregat: ${analytics.summary.abj !== null ? `${analytics.summary.abj.toFixed(2)}%` : '-'} | Target Baku Mutu Kemenkes: ≥ 95%`,
    );
    wsKel.getCell('A2').font = { italic: true, size: 10 };

    const kelHeader = wsKel.addRow([
        'No',
        'Kecamatan',
        'Kelurahan',
        'Puskesmas Pembina',
        'Jml Survei',
        'Rumah Diperiksa',
        'Rumah Bebas Jentik',
        'Rumah Positif',
        'Kontainer Diperiksa',
        'Kontainer Positif',
        'ABJ (%)',
        'HI (%)',
        'CI (%)',
        'BI (%)',
        'Status Baku Mutu',
    ]);
    styleHeaderRow(kelHeader);

    analytics.kelurahanRanking.forEach((row, idx) => {
        const r = wsKel.addRow([
            idx + 1,
            s(row.kecamatan),
            s(row.kelurahanName),
            s(row.puskesmasName ?? '—'),
            row.surveyCount,
            row.housesInspected,
            row.housesFree,
            row.housesPositive,
            row.containersInspected,
            row.containersPositive,
            row.abj,
            row.hi,
            row.ci,
            row.bi,
            s(ABJ_ZONE_LABEL[row.zone]),
        ]);
        styleDataRow(r, idx % 2 === 1);
    });

    if (analytics.unreportedKelurahan.length > 0) {
        analytics.unreportedKelurahan.forEach((u, idx) => {
            const r = wsKel.addRow([
                analytics.kelurahanRanking.length + idx + 1,
                s(u.kecamatan),
                s(u.kelurahanName),
                s(u.puskesmasName ?? '—'),
                0,
                0,
                0,
                0,
                0,
                0,
                null,
                null,
                null,
                null,
                'Belum Lapor',
            ]);
            styleDataRow(r, (analytics.kelurahanRanking.length + idx) % 2 === 1);
        });
    }

    const totalRow = wsKel.addRow([
        '',
        'TOTAL / AGREGAT TERBOBOT',
        '',
        '',
        analytics.summary.verifiedCount + analytics.summary.submittedCount,
        analytics.summary.housesInspected,
        analytics.summary.housesFree,
        analytics.summary.housesPositive,
        analytics.summary.containersInspected,
        analytics.summary.containersPositive,
        analytics.summary.abj,
        analytics.summary.hi,
        analytics.summary.ci,
        analytics.summary.bi,
        s(ABJ_ZONE_LABEL[analytics.summary.zone]),
    ]);
    totalRow.font = { bold: true, size: 10 };
    styleDataRow(totalRow, true);

    wsKel.columns = [
        { width: 6 },
        { width: 20 },
        { width: 24 },
        { width: 26 },
        { width: 11 },
        { width: 15 },
        { width: 17 },
        { width: 14 },
        { width: 18 },
        { width: 16 },
        { width: 11 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 20 },
    ];

    // ── Sheet 2: Kepatuhan Per Puskesmas ────────────────────────────────────
    const wsPkm = wb.addWorksheet('Kepatuhan Per Puskesmas');
    wsPkm.mergeCells('A1:K1');
    wsPkm.getCell('A1').value = s(
        `KEPATUHAN PELAPORAN ABJ PER PUSKESMAS — ${period.label}`,
    );
    wsPkm.getCell('A1').font = { bold: true, size: 12 };

    const pkmHeader = wsPkm.addRow([
        'No',
        'Nama Puskesmas',
        'Total Kel. Binaan',
        'Kel. Sudah Lapor',
        'Kel. Terverifikasi',
        'Kepatuhan (%)',
        'Jml Survei',
        'Rumah Diperiksa',
        'ABJ Agregat (%)',
        'Status Zona',
        'Kelurahan Belum Lapor',
    ]);
    styleHeaderRow(pkmHeader);

    analytics.puskesmasCompliance.forEach((p, idx) => {
        const r = wsPkm.addRow([
            idx + 1,
            s(p.institutionName),
            p.totalKelurahan,
            p.reportedKelurahan,
            p.verifiedKelurahan,
            p.compliancePercent,
            p.surveyCount,
            p.housesInspected,
            p.abj,
            s(ABJ_ZONE_LABEL[p.zone]),
            s(p.unreportedKelurahanNames.join(', ') || 'Semua sudah melapor'),
        ]);
        styleDataRow(r, idx % 2 === 1);
    });

    wsPkm.columns = [
        { width: 6 },
        { width: 28 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 14 },
        { width: 12 },
        { width: 16 },
        { width: 15 },
        { width: 18 },
        { width: 42 },
    ];

    // ── Sheet 3: Daftar Survei ABJ ──────────────────────────────────────────
    const wsList = wb.addWorksheet('Daftar Survei ABJ');
    wsList.mergeCells('A1:O1');
    wsList.getCell('A1').value = s(
        `DAFTAR SURVEI PEMERIKSAAN JENTIK BERKALA (ABJ) — ${period.label}`,
    );
    wsList.getCell('A1').font = { bold: true, size: 12 };

    const listHeader = wsList.addRow([
        'No',
        'No. Survei',
        'Tanggal',
        'Puskesmas',
        'Kecamatan',
        'Kelurahan',
        'RW/RT',
        'Kategori',
        'Mode',
        'Petugas',
        'Rumah Diperiksa',
        'Rumah Positif',
        'ABJ (%)',
        'HI / CI / BI (%)',
        'Status',
    ]);
    styleHeaderRow(listHeader);

    surveyList.rows.forEach((item, idx) => {
        const r = wsList.addRow([
            idx + 1,
            s(item.surveyNumber),
            s(toWibParts(item.surveyDate).isoDate),
            s(item.institutionName),
            s(item.kecamatan),
            s(item.kelurahanName),
            s(
                item.rw || item.rt
                    ? `RW ${item.rw ?? '-'} / RT ${item.rt ?? '-'}`
                    : 'Tingkat Kelurahan',
            ),
            s(ABJ_CATEGORY_LABEL[item.category]),
            s(ABJ_INPUT_MODE_LABEL[item.inputMode]),
            s(item.officerName),
            item.housesInspected,
            item.housesPositive,
            item.abj,
            s(
                `${item.houseIndex.toFixed(1)} / ${item.containerIndex.toFixed(1)} / ${item.breteauIndex.toFixed(1)}`,
            ),
            s(ABJ_STATUS_LABEL[item.status]),
        ]);
        styleDataRow(r, idx % 2 === 1);
    });

    wsList.columns = [
        { width: 6 },
        { width: 19 },
        { width: 13 },
        { width: 24 },
        { width: 18 },
        { width: 22 },
        { width: 18 },
        { width: 24 },
        { width: 20 },
        { width: 22 },
        { width: 15 },
        { width: 14 },
        { width: 11 },
        { width: 18 },
        { width: 18 },
    ];

    // ── Sheet 4: TPA & Komparasi PE ─────────────────────────────────────────
    const wsTpa = wb.addWorksheet('TPA & Komparasi PE');
    wsTpa.mergeCells('A1:G1');
    wsTpa.getCell('A1').value = s(
        `DISTRIBUSI JENIS TPA POSITIF & KOMPARASI ABJ RUTIN VS ABJ PE — ${period.label}`,
    );
    wsTpa.getCell('A1').font = { bold: true, size: 12 };

    const tpaHeader = wsTpa.addRow([
        'No',
        'Jenis Tempat Penampungan Air (TPA)',
        'Diperiksa',
        'Positif Jentik',
        'Positivity Rate (%)',
    ]);
    styleHeaderRow(tpaHeader);

    analytics.containerAnalysis.forEach((c, idx) => {
        const r = wsTpa.addRow([
            idx + 1,
            s(c.label),
            c.inspected,
            c.positive,
            c.positivityRate,
        ]);
        styleDataRow(r, idx % 2 === 1);
    });

    wsTpa.addRow([]);
    const cmpTitle = wsTpa.addRow([
        'KOMPARASI ABJ RUTIN (SILANTOR) VS ABJ PE KASUS DBD',
    ]);
    cmpTitle.font = { bold: true, size: 11 };

    const cmpHeader = wsTpa.addRow([
        'Kelurahan',
        'Kecamatan',
        'ABJ Rutin (%)',
        'Rumah Rutin',
        'ABJ PE DBD (%)',
        'Rumah PE',
        'Selisih & Anomali',
    ]);
    styleHeaderRow(cmpHeader);

    analytics.peComparison.forEach((row, idx) => {
        const note = row.hasAnomaly
            ? `ANOMALI (Selisih +${row.delta ?? 0}%)`
            : row.delta !== null
              ? `${row.delta >= 0 ? '+' : ''}${row.delta}%`
              : '—';
        const r = wsTpa.addRow([
            s(row.kelurahanName),
            s(row.kecamatan),
            row.abjRutin,
            row.rutinHouses,
            row.abjPe,
            row.peHouses,
            s(note),
        ]);
        styleDataRow(r, idx % 2 === 1);
    });

    wsTpa.columns = [
        { width: 24 },
        { width: 32 },
        { width: 15 },
        { width: 15 },
        { width: 18 },
        { width: 14 },
        { width: 26 },
    ];

    const arrayBuf = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuf);
}
