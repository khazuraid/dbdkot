import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { formatGhprExposureLabel } from './ghpr-labels';
import {
    type GhprRegisterExportRow,
    getGhprRegisterByPeriod,
    getGhprRegisterForExport,
    getGhprRekapData,
    getGhprSurveillanceRekap,
} from './ghpr-rekap';
import {
    extractGhprOfficialMetricsCells,
    GHPR_STRATIFICATION_LABEL,
    type GhprGroupBy,
    type GhprOfficialTableData,
    type GhprRekapTab,
    type GhprSurveillanceFilters,
} from './ghpr-rekap-types';
import { MONTH_NAMES_ID, type ResolvedPeriod } from './report-period';
import type { WilayahScope } from './surveillance-types';

function styleHeaderRow(row: ExcelJS.Row) {
    row.font = { bold: true };
    row.eachCell((c) => {
        c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE5E7EB' },
        };
        c.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
        };
    });
}

function appendOfficialGhprSheet(
    wb: ExcelJS.Workbook,
    sheetName: string,
    table: GhprOfficialTableData,
    periodLabel: string,
    locationName: string,
) {
    const ws = wb.addWorksheet(sheetName);
    ws.addRow([
        sanitizeExcelCell(`${table.title.toUpperCase()} — ${periodLabel}`),
    ]);
    ws.getRow(1).font = { bold: true, size: 12 };
    ws.addRow([
        sanitizeExcelCell(`${table.description} (Cakupan: ${locationName})`),
    ]);

    const r3 = ws.getRow(3);
    r3.values = [
        'NO',
        table.column2Header.toUpperCase(),
        'JENIS KELAMIN/UMUR',
        ...new Array(13).fill(null),
        'JUMLAH KASUS GHPR',
        'KATEGORI GIGITAN',
        null,
        null,
        null,
        'PENGOBATAN',
        null,
        null,
        null,
        null,
        null,
        'SAR',
        'LYSSA/ RABIES POSITIF',
        'JENIS HEWAN PENGGIGIT',
        null,
        null,
        null,
        'SPESIMEN HEWAN YANG DIPERIKSA',
        'SPESIMEN HEWAN POSITIF',
    ];

    const r4 = ws.getRow(4);
    r4.values = [
        null,
        null,
        'LAKI-LAKI',
        ...new Array(6).fill(null),
        'PEREMPUAN',
        ...new Array(6).fill(null),
        null,
        'KATEGORI 1',
        'KATEGORI 2',
        'KATEGORI 3',
        null,
        'CUCI LUKA',
        null,
        'VAR 1',
        null,
        'VAR 2',
        'VAR 3',
        null,
        null,
        'ANJING',
        'KUCING',
        'MONYET',
        'LAIN - LAIN',
        null,
        null,
    ];

    const ageHeaders = [
        '< 5',
        '5 - 9',
        '10 - 14',
        '15 - 19',
        '20 - 45',
        '46 - 64',
        '64 >',
    ];
    const r5 = ws.getRow(5);
    r5.values = [
        null,
        null,
        ...ageHeaders,
        ...ageHeaders,
        null,
        null,
        null,
        'RISIKO TINGGI',
        'TIDAK',
        'sd 12 jam',
        '>12 jam',
        '(1 dosis)',
        '(1 dosis)',
        '(1 dosis)',
        '(1 dosis)',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
    ];

    const r6 = ws.getRow(6);
    r6.values = Array.from({ length: 35 }, (_, i) => i + 1);

    ws.mergeCells('A3:A5');
    ws.mergeCells('B3:B5');
    ws.mergeCells('C3:P3');
    ws.mergeCells('Q3:Q5');
    ws.mergeCells('R3:U3');
    ws.mergeCells('V3:AA3');
    ws.mergeCells('AB3:AB5');
    ws.mergeCells('AC3:AC5');
    ws.mergeCells('AD3:AG3');
    ws.mergeCells('AH3:AH5');
    ws.mergeCells('AI3:AI5');

    ws.mergeCells('C4:I4');
    ws.mergeCells('J4:P4');
    ws.mergeCells('R4:R5');
    ws.mergeCells('S4:S5');
    ws.mergeCells('T4:U4');
    ws.mergeCells('V4:W4');
    ws.mergeCells('X4:Y4');
    ws.mergeCells('AD4:AD5');
    ws.mergeCells('AE4:AE5');
    ws.mergeCells('AF4:AF5');
    ws.mergeCells('AG4:AG5');

    for (const rowIdx of [3, 4, 5, 6]) {
        const row = ws.getRow(rowIdx);
        row.font = { bold: true, size: rowIdx === 6 ? 9 : 10 };
        row.alignment = {
            horizontal: 'center',
            vertical: 'middle',
            wrapText: true,
        };
        for (let col = 1; col <= 35; col++) {
            const cell = row.getCell(col);
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: {
                    argb:
                        col === 29
                            ? 'FFCFE2F3'
                            : rowIdx === 6
                              ? 'FFEDF2F7'
                              : 'FFD9E1F2',
                },
            };
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' },
            };
        }
    }

    const inRows = table.rows.filter((r) => !r.isOutsideWilayah);
    const outRows = table.rows.filter((r) => Boolean(r.isOutsideWilayah));
    const hasOutside = outRows.length > 0;

    const writeDataRow = (
        rowNo: number,
        displayName: string,
        r: (typeof table.rows)[number],
    ) => {
        const dataRow = ws.addRow([
            rowNo,
            sanitizeExcelCell(displayName),
            ...extractGhprOfficialMetricsCells(r),
        ]);
        for (let col = 1; col <= 35; col++) {
            const cell = dataRow.getCell(col);
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' },
            };
            if (col === 29) {
                cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFE8F1FA' },
                };
            }
        }
    };

    const writeSectionRow = (title: string, bgArgb: string) => {
        const row = ws.addRow([sanitizeExcelCell(title)]);
        row.font = { bold: true, size: 10 };
        ws.mergeCells(row.number, 1, row.number, 35);
        for (let col = 1; col <= 35; col++) {
            const cell = row.getCell(col);
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: bgArgb },
            };
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' },
            };
        }
    };

    const writeSubtotalRow = (
        label: string,
        metrics: typeof table.totals,
        bgArgb: string,
    ) => {
        const subRow = ws.addRow([
            '',
            label,
            ...extractGhprOfficialMetricsCells(metrics),
        ]);
        subRow.font = { bold: true };
        for (let col = 1; col <= 35; col++) {
            const cell = subRow.getCell(col);
            cell.border = {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' },
            };
            cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: col === 29 ? 'FFCFE2F3' : bgArgb },
            };
        }
    };

    if (hasOutside) {
        writeSectionRow('A. DALAM WILAYAH', 'FFE2EFDA');
        inRows.forEach((r, idx) => writeDataRow(idx + 1, r.name, r));
        writeSubtotalRow(
            'SUBTOTAL DALAM WILAYAH',
            table.inRegionTotals,
            'FFEBF5E3',
        );

        writeSectionRow('B. LUAR WILAYAH', 'FFFFF2CC');
        outRows.forEach((r, idx) =>
            writeDataRow(
                idx + 1,
                r.originRegion ? `${r.name} (${r.originRegion})` : r.name,
                r,
            ),
        );
        writeSubtotalRow(
            'SUBTOTAL LUAR WILAYAH',
            table.outsideRegionTotals,
            'FFFFF8DF',
        );
    } else {
        table.rows.forEach((r, idx) => writeDataRow(idx + 1, r.name, r));
    }

    const totalRow = ws.addRow([
        '',
        'TOTAL KESELURUHAN',
        ...extractGhprOfficialMetricsCells(table.totals),
    ]);
    totalRow.font = { bold: true };
    for (let col = 1; col <= 35; col++) {
        const cell = totalRow.getCell(col);
        cell.border = {
            top: { style: 'medium' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
        };
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: col === 29 ? 'FFCFE2F3' : 'FFF3F4F6' },
        };
    }

    ws.columns.forEach((col, i) => {
        col.width = i === 0 ? 6 : i === 1 ? 30 : 10;
    });
}

function appendRegisterSheet(
    wb: ExcelJS.Workbook,
    periodLabel: string,
    register: GhprRegisterExportRow[],
) {
    const ws = wb.addWorksheet('Register Individu GHPR');
    ws.addRow([
        sanitizeExcelCell(
            `REGISTER INDIVIDU KASUS GHPR KEMENKES — ${periodLabel}`,
        ),
    ]);
    ws.getRow(1).font = { bold: true, size: 12 };
    ws.addRow([]);

    const regHeaders = [
        'No. Laporan',
        'Nama Pasien',
        'NIK',
        'Umur',
        'Kel. Umur',
        'L/P',
        'Kelurahan',
        'Kecamatan',
        'Kota',
        'Waktu Kejadian',
        'Hewan',
        'Status HPR',
        'Kategori Pajanan',
        'Risiko Tinggi',
        'Area Luka',
        'Cuci Luka',
        'VAR',
        'Regimen',
        'SAR',
        'Observasi 14H',
        'Hasil Spesimen',
        'Outcome Pasien',
        'Status Laporan',
        'Faskes Pelapor',
        'Puskesmas Domisili',
    ];
    styleHeaderRow(ws.addRow(regHeaders));

    for (const item of register) {
        ws.addRow([
            sanitizeExcelCell(item.reportNumber),
            sanitizeExcelCell(item.patientName),
            sanitizeExcelCell(item.patientNik),
            item.age,
            sanitizeExcelCell(item.ageGroup),
            item.gender,
            sanitizeExcelCell(item.kelurahan),
            sanitizeExcelCell(item.kecamatan),
            sanitizeExcelCell(item.kota),
            item.incidentAt.toLocaleString('id-ID', {
                timeZone: 'Asia/Jakarta',
            }),
            sanitizeExcelCell(item.animalType),
            sanitizeExcelCell(item.animalOwnership),
            sanitizeExcelCell(
                formatGhprExposureLabel(
                    item.exposureCategory,
                    item.isHighRiskWound,
                ),
            ),
            item.isHighRiskWound ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.woundAreaSpecific),
            sanitizeExcelCell(item.woundWashTiming),
            item.varGiven ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.varRegimen),
            item.sarGiven ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.observationResult),
            sanitizeExcelCell(item.labSpecimenResult),
            sanitizeExcelCell(item.patientOutcome),
            sanitizeExcelCell(item.status),
            sanitizeExcelCell(item.sourceFacilityName),
            sanitizeExcelCell(item.assignedPuskesmasName),
        ]);
    }

    ws.columns.forEach((col) => {
        col.width = 18;
    });
}

export async function generateGhprSurveillanceExcel(
    actor: Actor,
    params: {
        tab: GhprRekapTab;
        period: ResolvedPeriod;
        dailyMonthOverride?: number;
        scope?: WilayahScope;
        groupBy?: GhprGroupBy;
        filters?: GhprSurveillanceFilters;
    },
): Promise<Buffer> {
    const [data, register] = await Promise.all([
        getGhprSurveillanceRekap(actor, {
            period: params.period,
            dailyMonthOverride: params.dailyMonthOverride,
            scope: params.scope,
            groupBy: params.groupBy,
            filters: params.filters,
        }),
        getGhprRegisterByPeriod(actor, {
            period: params.period,
            scope: params.scope,
            filters: params.filters,
        }),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS (WALI-EPI)';
    wb.created = new Date();

    const { tab } = params;

    if (tab === 'faskes') {
        const ws = wb.addWorksheet('Penemuan Faskes GHPR');
        ws.addRow([
            sanitizeExcelCell(
                `REKAPITULASI PENEMUAN KASUS GHPR PER FASKES — ${data.periodLabel}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        styleHeaderRow(
            ws.addRow([
                'No',
                'Nama Faskes',
                'Kategori',
                'Total Kasus',
                'Proporsi (%)',
                'L',
                'P',
                '<15 Th',
                '≥15 Th',
                'Kat 1',
                'Kat 2',
                'Kat 3',
                'Cuci Luka ≤12j',
                'VAR H-0',
                'VAR Lengkap',
                'SAR',
                'Lyssa/Meninggal',
            ]),
        );

        for (const r of data.faskes.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.faskesName),
                sanitizeExcelCell(r.categoryLabel),
                r.totalCases,
                r.sharePct,
                r.maleCount,
                r.femaleCount,
                r.under15Count,
                r.age15PlusCount,
                r.kat1Count,
                r.kat2Count,
                r.kat3Count,
                r.woundWashedLe12hCount,
                r.varH0Count,
                r.varCompletedCount,
                r.sarCount,
                r.lyssaOrDiedCount,
            ]);
        }
        const t = data.faskes.totals;
        const totalRow = ws.addRow([
            '',
            'TOTAL KESELURUHAN',
            '',
            t.totalCases,
            t.totalCases > 0 ? 100 : 0,
            t.maleCount,
            t.femaleCount,
            t.under15Count,
            t.age15PlusCount,
            t.kat1Count,
            t.kat2Count,
            t.kat3Count,
            t.woundWashedLe12hCount,
            t.varH0Count,
            t.varCompletedCount,
            t.sarCount,
            t.lyssaOrDiedCount,
        ]);
        totalRow.font = { bold: true };
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 32 : i === 2 ? 18 : 13;
        });
    } else if (tab === 'epiweek') {
        const ws = wb.addWorksheet('Mingguan SKDR GHPR');
        ws.addRow([
            sanitizeExcelCell(
                `LAPORAN MINGGUAN EPIDEMIOLOGI GHPR (W1–W${data.epiweek.weekCount}) TAHUN ${data.epiweek.year}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        const headers: Array<string | number> = ['No', 'Wilayah / Faskes'];
        for (let w = 1; w <= data.epiweek.weekCount; w++) {
            headers.push(`W${w}`);
        }
        headers.push('Total');
        styleHeaderRow(ws.addRow(headers));

        for (const r of data.epiweek.rows) {
            ws.addRow([r.no, sanitizeExcelCell(r.name), ...r.weeks, r.total]);
        }
        const totalRow = ws.addRow([
            '',
            'TOTAL',
            ...data.epiweek.totalWeeks,
            data.epiweek.grandTotal,
        ]);
        totalRow.font = { bold: true };
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 26 : i === 0 ? 6 : 6;
        });
    } else if (tab === 'daily') {
        const ws = wb.addWorksheet('Harian GHPR');
        ws.addRow([
            sanitizeExcelCell(
                `REKAP HARIAN KASUS GHPR — ${data.daily.monthLabel.toUpperCase()} ${data.daily.year}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        const headers: Array<string | number> = ['No', 'Wilayah / Kel.'];
        for (let d = 1; d <= data.daily.matrix.daysInMonth; d++) {
            headers.push(d);
        }
        headers.push('Total');
        styleHeaderRow(ws.addRow(headers));

        for (const r of data.daily.matrix.rows) {
            ws.addRow([r.no, sanitizeExcelCell(r.name), ...r.days, r.total]);
        }
        const totalRow = ws.addRow([
            '',
            'TOTAL HARIAN',
            ...data.daily.matrix.dayTotals,
            data.daily.matrix.grandTotal,
        ]);
        totalRow.font = { bold: true };

        ws.addRow([]);
        ws.addRow(['RINGKASAN PER KATEGORI PAJANAN']);
        for (const cat of data.daily.matrix.byCategory) {
            ws.addRow([
                '',
                sanitizeExcelCell(cat.label),
                ...cat.days,
                cat.total,
            ]);
        }

        ws.addRow([]);
        ws.addRow(['RINGKASAN PER JENIS HEWAN (HPR)']);
        for (const an of data.daily.matrix.byAnimal) {
            ws.addRow(['', sanitizeExcelCell(an.label), ...an.days, an.total]);
        }

        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 26 : i === 0 ? 6 : 5;
        });
    } else if (tab === 'stratification') {
        const ws = wb.addWorksheet('Stratifikasi Rawan 3-Th');
        const [y0, y1, y2] = data.stratification.years;
        ws.addRow([
            sanitizeExcelCell(
                `STRATIFIKASI WILAYAH RAWAN GHPR 3 TAHUN (${y0}–${y2})`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        styleHeaderRow(
            ws.addRow([
                'No',
                'Kelurahan',
                'Kecamatan',
                String(y0),
                String(y1),
                String(y2),
                'Total 3 Th',
                'Kat 3',
                'Lyssa / Positif',
                'Status Stratifikasi',
            ]),
        );

        for (const r of data.stratification.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.kelurahanName),
                sanitizeExcelCell(r.kecamatan),
                r.yearCounts[0],
                r.yearCounts[1],
                r.yearCounts[2],
                r.total3Yr,
                r.kat3Count,
                r.lyssaOrPositiveCount,
                sanitizeExcelCell(GHPR_STRATIFICATION_LABEL[r.status]),
            ]);
        }
        ws.columns.forEach((col, i) => {
            col.width = i === 1 || i === 2 ? 24 : i === 9 ? 22 : 12;
        });
    } else if (tab === 'compliance') {
        const ws = wb.addWorksheet('Kepatuhan Tatalaksana GHPR');
        ws.addRow([
            sanitizeExcelCell(
                `KEPATUHAN TATALAKSANA GHPR & OBSERVASI 14 HARI — ${data.periodLabel}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        styleHeaderRow(
            ws.addRow([
                'No',
                'Puskesmas / Faskes',
                'Total Kasus',
                'Cuci Luka ≤12j',
                '% Cuci Luka',
                'VAR H-0',
                '% VAR H-0',
                'VAR Selesai / Stop Sehat',
                '% VAR Tuntas',
                'Observasi 14H Tuntas',
                '% Obs 14H',
                'Skor Kepatuhan (%)',
            ]),
        );

        for (const r of data.compliance.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.facilityName),
                r.totalCases,
                r.washLe12hCount,
                r.washLe12hPct ?? '-',
                r.varH0Count,
                r.varH0Pct ?? '-',
                r.varDoneCount,
                r.varDonePct ?? '-',
                r.obs14dDoneCount,
                r.obs14dDonePct ?? '-',
                r.complianceScore ?? '-',
            ]);
        }
        const ct = data.compliance.totals;
        const totalRow = ws.addRow([
            '',
            'TOTAL KESELURUHAN',
            ct.totalCases,
            ct.washLe12hCount,
            '',
            ct.varH0Count,
            '',
            ct.varDoneCount,
            '',
            ct.obs14dDoneCount,
            '',
            ct.complianceScore ?? '-',
        ]);
        totalRow.font = { bold: true };
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 32 : i === 0 ? 6 : 16;
        });
    } else {
        appendOfficialGhprSheet(
            wb,
            'Layanan Pertama',
            data.rekap.tables.tabel1,
            data.periodLabel,
            data.locationName,
        );
        appendOfficialGhprSheet(
            wb,
            'Tatalaksana Lanjutan',
            data.rekap.tables.tabel2,
            data.periodLabel,
            data.locationName,
        );
        appendOfficialGhprSheet(
            wb,
            'Wilayah Kerja PKM',
            data.rekap.tables.tabel3,
            data.periodLabel,
            data.locationName,
        );
    }

    appendRegisterSheet(wb, data.periodShortLabel, register);

    const rawBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(rawBuffer);
}

export async function generateGhprRekapWorkbook(
    actor: Actor,
    params: { year: number; month: number | null },
): Promise<Buffer> {
    const [rekap, register] = await Promise.all([
        getGhprRekapData(actor, params),
        getGhprRegisterForExport(actor, params),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS (WALI-EPI)';
    wb.created = new Date();

    const periodLabel = params.month
        ? `${MONTH_NAMES_ID[params.month]} ${params.year}`
        : `Tahun ${params.year}`;

    // Sheet 1: Rekap Bulanan Kemenkes RI
    const ws1 = wb.addWorksheet('Rekap Bulanan GHPR Kemenkes');
    ws1.addRow([
        sanitizeExcelCell(
            `REKAPITULASI PELAPORAN KASUS GIGITAN HEWAN PENULAR RABIES (GHPR) — ${periodLabel}`,
        ),
    ]);
    ws1.getRow(1).font = { bold: true, size: 12 };
    ws1.addRow([]);

    const headers = [
        'No',
        'Nama Faskes / Puskesmas',
        'Total Kasus',
        'Laki-laki (L)',
        'Perempuan (P)',
        'Umur <15 Th',
        'Umur ≥15 Th',
        'Anjing',
        'Kucing',
        'Monyet/Kera',
        'HPR Lainnya',
        'Kat 1',
        'Kat 2',
        'Kat 3',
        'Cuci Luka (Total)',
        'Cuci Luka ≤12j',
        'VAR H-0',
        'VAR Lengkap',
        'VAR Stop (HPR Sehat)',
        'Pemberian SAR',
        'Obs 14H Sehat',
        'Spesimen Diperiksa',
        'Spesimen Positif',
        'Suspek Lyssa / Meninggal',
    ];
    styleHeaderRow(ws1.addRow(headers));

    rekap.rows.forEach((r, idx) => {
        ws1.addRow([
            idx + 1,
            sanitizeExcelCell(r.facilityName),
            r.totalCases,
            r.maleCount,
            r.femaleCount,
            r.under15Count,
            r.age15PlusCount,
            r.dogCount,
            r.catCount,
            r.monkeyCount,
            r.otherAnimalCount,
            r.kat1Count,
            r.kat2Count,
            r.kat3Count,
            r.woundWashedCount,
            r.woundWashedLe12hCount,
            r.varH0Count,
            r.varCompletedCount,
            r.varStoppedHealthyCount,
            r.sarCount,
            r.obsHealthy14dCount,
            r.specimenTestedCount,
            r.specimenPositiveCount,
            r.lyssaOrDiedCount,
        ]);
    });

    const t = rekap.totals;
    const totalRow = ws1.addRow([
        '',
        'TOTAL KESELURUHAN',
        t.totalCases,
        t.maleCount,
        t.femaleCount,
        t.under15Count,
        t.age15PlusCount,
        t.dogCount,
        t.catCount,
        t.monkeyCount,
        t.otherAnimalCount,
        t.kat1Count,
        t.kat2Count,
        t.kat3Count,
        t.woundWashedCount,
        t.woundWashedLe12hCount,
        t.varH0Count,
        t.varCompletedCount,
        t.varStoppedHealthyCount,
        t.sarCount,
        t.obsHealthy14dCount,
        t.specimenTestedCount,
        t.specimenPositiveCount,
        t.lyssaOrDiedCount,
    ]);
    totalRow.font = { bold: true };

    ws1.columns.forEach((col, i) => {
        col.width = i === 1 ? 34 : i === 0 ? 6 : 14;
    });

    appendRegisterSheet(wb, periodLabel, register);

    const rawBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(rawBuffer);
}
