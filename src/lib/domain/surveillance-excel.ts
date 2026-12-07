import ExcelJS from 'exceljs';
import { sanitizeWorkbookStrings } from '../security';
import {
    diagnosisLabel,
    type DailyCaseReportsResult,
    type DailyReportTable,
    type DailyTableId,
    type EndemicityResult,
    type EpiWeekReportResult,
    type PeComplianceResult,
    type SurveillanceReportResult,
} from './surveillance-types';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF334155' } },
    left: { style: 'thin', color: { argb: 'FF334155' } },
    bottom: { style: 'thin', color: { argb: 'FF334155' } },
    right: { style: 'thin', color: { argb: 'FF334155' } },
};

const MEDIUM_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF0F172A' } },
    left: { style: 'thin', color: { argb: 'FF0F172A' } },
    bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
    right: { style: 'thin', color: { argb: 'FF0F172A' } },
};

const HEADER_FILL_SLATE: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2E8F0' },
};

const HEADER_FILL_TEAL: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0D9488' },
};

const TOTAL_FILL: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFCBD5E1' },
};

const SUBTOTAL_FILL: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
};

function locationColumnLabel(level: SurveillanceReportResult['level']): string {
    switch (level) {
        case 'kecamatan':
            return 'KECAMATAN';
        case 'kelurahan':
            return 'KELURAHAN';
        case 'rw':
            return 'RW';
        case 'rt':
        case 'rt_cases':
            return 'RT';
        case 'rs_daily':
            return 'TANGGAL MASUK';
    }
}

/* ── 1. Golongan Umur × L/P (All Drill Levels + RS Daily) ──────────────── */

export async function generateSurveillanceWorkbook(
    data: SurveillanceReportResult,
): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS — Vektor dan Zoonosis Reporting Information System';
    wb.created = new Date();

    const locLabel = locationColumnLabel(data.level);
    const ws = wb.addWorksheet('Rekap Golongan Umur', {
        views: [{ state: 'frozen', xSplit: 2, ySplit: 6 }],
        pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    // Columns: NO (1) + Location (1) + Age 5x4 (20) + Total L/P P/M (4) + Jumlah Kasus P/M (2) + Diagnosa (5) + DI PE + LARVASIDASI + DIFOGGING + ABJ = 37 cols
    const offset = 2;
    const totalCols = 37;

    const headerFont: Partial<ExcelJS.Font> = {
        name: 'Arial',
        size: 9,
        bold: true,
        color: { argb: 'FF0F172A' },
    };

    ws.mergeCells(1, 1, 1, totalCols);
    const r1 = ws.getCell(1, 1);
    r1.value = data.title;
    r1.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    r1.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;

    ws.mergeCells(2, 1, 2, totalCols);
    const r2 = ws.getCell(2, 1);
    r2.value = data.subtitle;
    r2.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
    r2.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(2).height = 18;
    ws.getRow(3).height = 8;

    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 28;
    for (let c = offset + 1; c <= totalCols; c++) {
        if (c >= totalCols - 3) {
            ws.getColumn(c).width = 10;
        } else if (c >= totalCols - 8) {
            ws.getColumn(c).width = 8.5;
        } else {
            ws.getColumn(c).width = 4.8;
        }
    }

    ws.mergeCells(4, 1, 6, 1);
    ws.getCell(4, 1).value = 'NO';
    ws.getCell(4, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(4, 2, 6, 2);
    ws.getCell(4, 2).value = locLabel;
    ws.getCell(4, 2).alignment = { horizontal: 'center', vertical: 'middle' };

    const ageStartCol = offset + 1;
    const ageEndCol = offset + 20;
    ws.mergeCells(4, ageStartCol, 4, ageEndCol);
    ws.getCell(4, ageStartCol).value = 'GOLONGAN UMUR';
    ws.getCell(4, ageStartCol).alignment = { horizontal: 'center', vertical: 'middle' };

    const ageBrackets = ['< 1 th', '1 - 4 th', '5 - 14 th', '15 - 44 th', '> 44 th'];
    let currCol = ageStartCol;
    for (const label of ageBrackets) {
        ws.mergeCells(5, currCol, 5, currCol + 3);
        ws.getCell(5, currCol).value = label;
        ws.getCell(5, currCol).alignment = { horizontal: 'center', vertical: 'middle' };

        const subHeaders = ['L(P)', 'L(M)', 'P(P)', 'P(M)'];
        for (let i = 0; i < 4; i++) {
            ws.getCell(6, currCol + i).value = subHeaders[i];
            ws.getCell(6, currCol + i).alignment = { horizontal: 'center', vertical: 'middle' };
        }
        currCol += 4;
    }

    // TOTAL L/P
    const totalStartCol = currCol;
    ws.mergeCells(4, totalStartCol, 4, totalStartCol + 3);
    ws.getCell(4, totalStartCol).value = 'TOTAL';
    ws.getCell(4, totalStartCol).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.mergeCells(5, totalStartCol, 5, totalStartCol + 1);
    ws.getCell(5, totalStartCol).value = 'L';
    ws.getCell(5, totalStartCol).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.mergeCells(5, totalStartCol + 2, 5, totalStartCol + 3);
    ws.getCell(5, totalStartCol + 2).value = 'P';
    ws.getCell(5, totalStartCol + 2).alignment = { horizontal: 'center', vertical: 'middle' };
    for (const [idx, lbl] of ['P', 'M', 'P', 'M'].entries()) {
        ws.getCell(6, totalStartCol + idx).value = lbl;
        ws.getCell(6, totalStartCol + idx).alignment = { horizontal: 'center', vertical: 'middle' };
    }
    currCol += 4;

    // JUMLAH KASUS
    ws.mergeCells(4, currCol, 5, currCol + 1);
    ws.getCell(4, currCol).value = 'JUMLAH KASUS';
    ws.getCell(4, currCol).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getCell(6, currCol).value = 'P';
    ws.getCell(6, currCol).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getCell(6, currCol + 1).value = 'M';
    ws.getCell(6, currCol + 1).alignment = { horizontal: 'center', vertical: 'middle' };
    currCol += 2;

    // DIAGNOSA (DD/Suspek, DBD, DHF, DSS, TOTAL)
    ws.mergeCells(4, currCol, 5, currCol + 4);
    ws.getCell(4, currCol).value = 'DIAGNOSA';
    ws.getCell(4, currCol).alignment = { horizontal: 'center', vertical: 'middle' };
    for (const [idx, dxLbl] of ['Suspek/DD', 'DBD', 'DHF', 'DSS', 'TOTAL'].entries()) {
        ws.getCell(6, currCol + idx).value = dxLbl;
        ws.getCell(6, currCol + idx).alignment = { horizontal: 'center', vertical: 'middle' };
    }
    currCol += 5;

    for (const metric of ['DI PE', 'LARVASIDASI', 'DIFOGGING', 'ABJ (%)']) {
        ws.mergeCells(4, currCol, 6, currCol);
        ws.getCell(4, currCol).value = metric;
        ws.getCell(4, currCol).alignment = { horizontal: 'center', vertical: 'middle' };
        currCol += 1;
    }

    for (let r = 4; r <= 6; r++) {
        ws.getRow(r).height = 19;
        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(r, c);
            cell.font = headerFont;
            cell.fill = HEADER_FILL_SLATE;
            cell.border = THIN_BORDER;
        }
    }

    let rowIdx = 7;
    for (const r of data.rows) {
        ws.getRow(rowIdx).height = 18;
        ws.getCell(rowIdx, 1).value = r.no;
        ws.getCell(rowIdx, 1).alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getCell(rowIdx, 2).value = r.name;
        ws.getCell(rowIdx, 2).alignment = { horizontal: 'left', vertical: 'middle' };

        const counts = [
            r.under1.l_p,
            r.under1.l_m,
            r.under1.p_p,
            r.under1.p_m,
            r.age1_4.l_p,
            r.age1_4.l_m,
            r.age1_4.p_p,
            r.age1_4.p_m,
            r.age5_14.l_p,
            r.age5_14.l_m,
            r.age5_14.p_p,
            r.age5_14.p_m,
            r.age15_44.l_p,
            r.age15_44.l_m,
            r.age15_44.p_p,
            r.age15_44.p_m,
            r.over44.l_p,
            r.over44.l_m,
            r.over44.p_p,
            r.over44.p_m,
            r.totalGender.l_p,
            r.totalGender.l_m,
            r.totalGender.p_p,
            r.totalGender.p_m,
            r.totalCases.p,
            r.totalCases.m,
            r.diagnosisCounts.suspectedDengue,
            r.diagnosisCounts.dengue,
            r.diagnosisCounts.dhf,
            r.diagnosisCounts.dss,
            r.diagnosisCounts.total,
            r.diPe,
            r.larvasidasi,
            r.difogging,
        ];

        for (let i = 0; i < counts.length; i++) {
            const cell = ws.getCell(rowIdx, offset + 1 + i);
            cell.value = counts[i] ?? 0;
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }

        const abjCell = ws.getCell(rowIdx, totalCols);
        abjCell.value = r.abj !== null ? `${r.abj}%` : '—';
        abjCell.alignment = { horizontal: 'center', vertical: 'middle' };

        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(rowIdx, c);
            cell.font = { name: 'Arial', size: 9 };
            cell.border = THIN_BORDER;
        }
        rowIdx++;
    }

    // Grand total row
    ws.getRow(rowIdx).height = 20;
    ws.mergeCells(rowIdx, 1, rowIdx, offset);
    ws.getCell(rowIdx, 1).value = 'JUMLAH';
    ws.getCell(rowIdx, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    const totCounts = [
        data.totals.under1.l_p,
        data.totals.under1.l_m,
        data.totals.under1.p_p,
        data.totals.under1.p_m,
        data.totals.age1_4.l_p,
        data.totals.age1_4.l_m,
        data.totals.age1_4.p_p,
        data.totals.age1_4.p_m,
        data.totals.age5_14.l_p,
        data.totals.age5_14.l_m,
        data.totals.age5_14.p_p,
        data.totals.age5_14.p_m,
        data.totals.age15_44.l_p,
        data.totals.age15_44.l_m,
        data.totals.age15_44.p_p,
        data.totals.age15_44.p_m,
        data.totals.over44.l_p,
        data.totals.over44.l_m,
        data.totals.over44.p_p,
        data.totals.over44.p_m,
        data.totals.totalGender.l_p,
        data.totals.totalGender.l_m,
        data.totals.totalGender.p_p,
        data.totals.totalGender.p_m,
        data.totals.totalCases.p,
        data.totals.totalCases.m,
        data.totals.diagnosisCounts.suspectedDengue,
        data.totals.diagnosisCounts.dengue,
        data.totals.diagnosisCounts.dhf,
        data.totals.diagnosisCounts.dss,
        data.totals.diagnosisCounts.total,
        data.totals.diPe,
        data.totals.larvasidasi,
        data.totals.difogging,
    ];

    for (let i = 0; i < totCounts.length; i++) {
        const cell = ws.getCell(rowIdx, offset + 1 + i);
        cell.value = totCounts[i] ?? 0;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    ws.getCell(rowIdx, totalCols).value =
        data.totals.avgAbj !== null ? `${data.totals.avgAbj}%` : '—';
    ws.getCell(rowIdx, totalCols).alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(rowIdx, c);
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.fill = TOTAL_FILL;
        cell.border = MEDIUM_BOTTOM_BORDER;
    }

    return sanitizeWorkbookStrings(wb);
}

/* ── 2. Epiweek SKDR (W1–W52 / W53 Dinamis) ────────────────────────────── */

export async function generateEpiWeekWorkbook(
    data: EpiWeekReportResult,
): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS Surveilans Kemenkes';
    wb.created = new Date();

    const weekCount = data.weekCount;
    const ws = wb.addWorksheet(`SKDR Mingguan W1-W${weekCount}`, {
        views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }],
        pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const totalCols = 2 + weekCount + 1; // NO + Wilayah + W1..W52/53 + TOTAL

    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = data.title;
    ws.getCell(1, 1).font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(1, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = data.subtitle;
    ws.getCell(2, 1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getRow(4).height = 22;
    ws.getCell(4, 1).value = 'NO';
    ws.getColumn(1).width = 5;
    ws.getCell(4, 2).value = locationColumnLabel(data.level);
    ws.getColumn(2).width = 26;

    for (let w = 1; w <= weekCount; w++) {
        ws.getCell(4, 2 + w).value = `W${w}`;
        ws.getColumn(2 + w).width = 4.5;
    }
    ws.getCell(4, totalCols).value = 'TOTAL';
    ws.getColumn(totalCols).width = 8;

    for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(4, c);
        cell.fill = HEADER_FILL_TEAL;
        cell.font = { name: 'Arial', size: 8, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
    }

    let rIdx = 5;
    for (const row of data.rows) {
        ws.getCell(rIdx, 1).value = row.no;
        ws.getCell(rIdx, 1).alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getCell(rIdx, 2).value = row.name;
        ws.getCell(rIdx, 2).alignment = { horizontal: 'left', vertical: 'middle' };

        for (let w = 0; w < weekCount; w++) {
            const cell = ws.getCell(rIdx, 3 + w);
            cell.value = row.weeks[w] ?? 0;
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
        ws.getCell(rIdx, totalCols).value = row.total;
        ws.getCell(rIdx, totalCols).alignment = { horizontal: 'center', vertical: 'middle' };

        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(rIdx, c);
            cell.border = THIN_BORDER;
            cell.font = { name: 'Arial', size: 9, bold: c === totalCols };
        }
        rIdx++;
    }

    ws.mergeCells(rIdx, 1, rIdx, 2);
    ws.getCell(rIdx, 1).value = 'TOTAL KASUS MINGGUAN';
    ws.getCell(rIdx, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    for (let w = 0; w < weekCount; w++) {
        const cell = ws.getCell(rIdx, 3 + w);
        cell.value = data.totalWeeks[w] ?? 0;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    ws.getCell(rIdx, totalCols).value = data.grandTotal;
    ws.getCell(rIdx, totalCols).alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(rIdx, c);
        cell.fill = TOTAL_FILL;
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.border = MEDIUM_BOTTOM_BORDER;
    }

    return sanitizeWorkbookStrings(wb);
}

/* ── 3. Laporan Harian (5 Sheet / 1 Sheet Format Excel Dinas) ──────────── */

function addDailyTableWorksheet(
    wb: ExcelJS.Workbook,
    data: DailyCaseReportsResult,
    table: DailyReportTable,
) {
    const safeSheetName = table.shortTitle.replace(/[\\/?*[\]:]/g, '').slice(0, 31);
    const ws = wb.addWorksheet(safeSheetName, {
        views: [{ state: 'frozen', xSplit: 1, ySplit: 5 }],
        pageSetup: {
            orientation: 'landscape',
            paperSize: 9,
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
        },
    });

    const days = data.daysInMonth;
    const totalCols = 1 + days + 1; // Kategori + 1..days + MM/YY
    const weekendSet = new Set(data.weekendDays);

    // Title
    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = table.title;
    ws.getCell(1, 1).font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(1, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 22;

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = data.diagnosisFilter
        ? `${data.locationName} — ${data.monthLabel} ${data.year} · Diagnosa: ${diagnosisLabel(data.diagnosisFilter)}`
        : `${data.locationName} — ${data.monthLabel} ${data.year}`;
    ws.getCell(2, 1).font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF334155' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(2).height = 17;
    ws.getRow(3).height = 6;

    // Header rows 4-5
    ws.getColumn(1).width = 30;
    for (let d = 1; d <= days; d++) {
        ws.getColumn(1 + d).width = 4.2;
    }
    ws.getColumn(totalCols).width = 8.5;

    ws.mergeCells(4, 1, 5, 1);
    ws.getCell(4, 1).value = 'KATEGORI';
    ws.getCell(4, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(4, 2, 4, 1 + days);
    ws.getCell(4, 2).value = 'TANGGAL';
    ws.getCell(4, 2).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(4, totalCols, 5, totalCols);
    ws.getCell(4, totalCols).value = data.mmYyLabel;
    ws.getCell(4, totalCols).alignment = { horizontal: 'center', vertical: 'middle' };

    for (let d = 1; d <= days; d++) {
        const cell = ws.getCell(5, 1 + d);
        cell.value = d;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    for (let r = 4; r <= 5; r++) {
        ws.getRow(r).height = 19;
        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(r, c);
            cell.fill = HEADER_FILL_SLATE;
            cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF0F172A' } };
            cell.border = THIN_BORDER;
        }
    }

    // Data rows (all zero values rendered explicitly as 0)
    let rIdx = 6;
    for (const row of table.rows) {
        ws.getRow(rIdx).height = 18;
        const isGroup = row.kind === 'group_subtotal';
        const isChild = row.kind === 'child';

        const labelCell = ws.getCell(rIdx, 1);
        labelCell.value = isChild ? `  ${row.label}` : row.label;
        labelCell.alignment = { horizontal: 'left', vertical: 'middle' };

        for (let d = 0; d < days; d++) {
            const cell = ws.getCell(rIdx, 2 + d);
            cell.value = row.days[d] ?? 0;
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }

        const totCell = ws.getCell(rIdx, totalCols);
        totCell.value = row.total;
        totCell.alignment = { horizontal: 'center', vertical: 'middle' };

        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(rIdx, c);
            cell.font = {
                name: 'Arial',
                size: 8.5,
                bold: isGroup || c === totalCols,
            };
            cell.border = THIN_BORDER;
            if (isGroup) {
                cell.fill = SUBTOTAL_FILL;
            } else if (c >= 2 && c <= 1 + days && weekendSet.has(c - 1)) {
                cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFF8FAFC' },
                };
            }
        }
        rIdx++;
    }

    // TOTAL KASUS HARIAN row
    ws.getRow(rIdx).height = 20;
    ws.getCell(rIdx, 1).value = 'TOTAL KASUS HARIAN';
    ws.getCell(rIdx, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    for (let d = 0; d < days; d++) {
        const cell = ws.getCell(rIdx, 2 + d);
        cell.value = table.dailyTotals[d] ?? 0;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    ws.getCell(rIdx, totalCols).value = table.grandTotal;
    ws.getCell(rIdx, totalCols).alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(rIdx, c);
        cell.fill = TOTAL_FILL;
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.border = MEDIUM_BOTTOM_BORDER;
    }

    // Signature block (blank name/NIP lines for manual signing)
    const sigStart = rIdx + 2;
    const rightStartCol = Math.max(2, totalCols - 8);
    ws.mergeCells(sigStart, 1, sigStart, 7);
    ws.getCell(sigStart, 1).value = 'Mengetahui,';
    ws.getCell(sigStart, 1).alignment = { horizontal: 'center' };
    ws.getCell(sigStart, 1).font = { name: 'Arial', size: 9 };

    ws.mergeCells(sigStart, rightStartCol, sigStart, totalCols);
    ws.getCell(sigStart, rightStartCol).value = data.signatureDateLabel;
    ws.getCell(sigStart, rightStartCol).alignment = { horizontal: 'center' };
    ws.getCell(sigStart, rightStartCol).font = { name: 'Arial', size: 9 };

    ws.mergeCells(sigStart + 1, 1, sigStart + 1, 7);
    ws.getCell(sigStart + 1, 1).value = 'Kepala Bidang P2P';
    ws.getCell(sigStart + 1, 1).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 1, 1).font = { name: 'Arial', size: 9, bold: true };

    ws.mergeCells(sigStart + 1, rightStartCol, sigStart + 1, totalCols);
    ws.getCell(sigStart + 1, rightStartCol).value = 'Pengelola Program';
    ws.getCell(sigStart + 1, rightStartCol).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 1, rightStartCol).font = { name: 'Arial', size: 9, bold: true };

    ws.mergeCells(sigStart + 5, 1, sigStart + 5, 7);
    ws.getCell(sigStart + 5, 1).value = '(............................................)';
    ws.getCell(sigStart + 5, 1).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 5, 1).font = { name: 'Arial', size: 9 };

    ws.mergeCells(sigStart + 5, rightStartCol, sigStart + 5, totalCols);
    ws.getCell(sigStart + 5, rightStartCol).value = '(............................................)';
    ws.getCell(sigStart + 5, rightStartCol).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 5, rightStartCol).font = { name: 'Arial', size: 9 };

    ws.mergeCells(sigStart + 6, 1, sigStart + 6, 7);
    ws.getCell(sigStart + 6, 1).value = 'NIP. ....................................';
    ws.getCell(sigStart + 6, 1).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 6, 1).font = { name: 'Arial', size: 8.5 };

    ws.mergeCells(sigStart + 6, rightStartCol, sigStart + 6, totalCols);
    ws.getCell(sigStart + 6, rightStartCol).value = 'NIP. ....................................';
    ws.getCell(sigStart + 6, rightStartCol).alignment = { horizontal: 'center' };
    ws.getCell(sigStart + 6, rightStartCol).font = { name: 'Arial', size: 8.5 };
}

export async function generateDailyWorkbook(
    data: DailyCaseReportsResult,
    singleTableId?: DailyTableId,
): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS Surveilans Kemenkes';
    wb.created = new Date();

    const selectedTables = singleTableId
        ? data.tables.filter((t) => t.id === singleTableId)
        : data.tables;

    for (const table of selectedTables.length > 0 ? selectedTables : data.tables) {
        addDailyTableWorksheet(wb, data, table);
    }

    return sanitizeWorkbookStrings(wb);
}

/* ── 4. Stratifikasi Endemisitas 3-Tahun ───────────────────────────────── */

export async function generateEndemicityWorkbook(
    data: EndemicityResult,
): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS Surveilans Kemenkes';
    const ws = wb.addWorksheet('Stratifikasi Endemisitas', {
        pageSetup: { orientation: 'portrait', paperSize: 9 },
    });

    const totalCols = 9;

    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = data.title;
    ws.getCell(1, 1).font = { name: 'Arial', size: 12, bold: true };
    ws.getCell(1, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = data.subtitle;
    ws.getCell(2, 1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    const headers = [
        'NO',
        'KELURAHAN',
        'KECAMATAN',
        `KASUS ${data.years[0]}`,
        `KASUS ${data.years[1]}`,
        `KASUS ${data.years[2]}`,
        'TOTAL 3 TH',
        'ABJ RATA2',
        'STATUS STRATIFIKASI',
    ];

    ws.getRow(4).height = 24;
    headers.forEach((h, i) => {
        const cell = ws.getCell(4, i + 1);
        cell.value = h;
        cell.fill = HEADER_FILL_TEAL;
        cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
    });

    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 24;
    ws.getColumn(3).width = 20;
    ws.getColumn(4).width = 12;
    ws.getColumn(5).width = 12;
    ws.getColumn(6).width = 12;
    ws.getColumn(7).width = 12;
    ws.getColumn(8).width = 12;
    ws.getColumn(9).width = 32;

    let rIdx = 5;
    for (const r of data.rows) {
        ws.getCell(rIdx, 1).value = r.no;
        ws.getCell(rIdx, 2).value = r.kelurahan;
        ws.getCell(rIdx, 3).value = r.kecamatan;
        ws.getCell(rIdx, 4).value = r.casesN2;
        ws.getCell(rIdx, 5).value = r.casesN1;
        ws.getCell(rIdx, 6).value = r.casesN0;
        ws.getCell(rIdx, 7).value = r.total3Years;
        ws.getCell(rIdx, 8).value = r.avgAbj !== null ? `${r.avgAbj}%` : '—';
        ws.getCell(rIdx, 9).value = r.statusLabel;

        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(rIdx, c);
            cell.font = { name: 'Arial', size: 9 };
            if (c === 1 || (c >= 4 && c <= 8)) {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            }
            cell.border = THIN_BORDER;
        }
        rIdx++;
    }

    return sanitizeWorkbookStrings(wb);
}

/* ── 5. Kepatuhan Respon PE ────────────────────────────────────────────── */

export async function generatePeComplianceWorkbook(
    data: PeComplianceResult,
): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS Surveilans Kemenkes';
    const ws = wb.addWorksheet('Kepatuhan Respon PE', {
        pageSetup: { orientation: 'landscape', paperSize: 9 },
    });

    const totalCols = 9;

    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = data.title;
    ws.getCell(1, 1).font = { name: 'Arial', size: 12, bold: true };
    ws.getCell(1, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = data.subtitle;
    ws.getCell(2, 1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    const headers = [
        'NO',
        'PUSKESMAS',
        'TOTAL KASUS',
        'SUDAH DI-PE',
        '< 24 JAM (DINI)',
        '24-72 JAM (STANDAR)',
        '> 72 JAM (LEWAT SLA)',
        'BELUM PE',
        '% KEPATUHAN (<= 72 JAM)',
    ];

    ws.getRow(4).height = 24;
    headers.forEach((h, i) => {
        const cell = ws.getCell(4, i + 1);
        cell.value = h;
        cell.fill = HEADER_FILL_TEAL;
        cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
    });

    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 26;
    ws.getColumn(3).width = 14;
    ws.getColumn(4).width = 14;
    ws.getColumn(5).width = 16;
    ws.getColumn(6).width = 18;
    ws.getColumn(7).width = 18;
    ws.getColumn(8).width = 14;
    ws.getColumn(9).width = 24;

    let rIdx = 5;
    for (const r of data.rows) {
        ws.getCell(rIdx, 1).value = r.no;
        ws.getCell(rIdx, 2).value = r.puskesmasName;
        ws.getCell(rIdx, 3).value = r.totalCases;
        ws.getCell(rIdx, 4).value = r.investigatedCount;
        ws.getCell(rIdx, 5).value = r.under24h;
        ws.getCell(rIdx, 6).value = r.hours24to72;
        ws.getCell(rIdx, 7).value = r.over72h;
        ws.getCell(rIdx, 8).value = r.notInvestigated;
        ws.getCell(rIdx, 9).value =
            r.complianceRate !== null ? `${r.complianceRate}%` : '—';

        for (let c = 1; c <= totalCols; c++) {
            const cell = ws.getCell(rIdx, c);
            cell.font = { name: 'Arial', size: 9 };
            if (c === 1 || c >= 3) {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
            }
            cell.border = THIN_BORDER;
        }
        rIdx++;
    }

    ws.mergeCells(rIdx, 1, rIdx, 2);
    ws.getCell(rIdx, 1).value = 'TOTAL KOTA';
    ws.getCell(rIdx, 3).value = data.totals.totalCases;
    ws.getCell(rIdx, 4).value = data.totals.investigatedCount;
    ws.getCell(rIdx, 5).value = data.totals.under24h;
    ws.getCell(rIdx, 6).value = data.totals.hours24to72;
    ws.getCell(rIdx, 7).value = data.totals.over72h;
    ws.getCell(rIdx, 8).value = data.totals.notInvestigated;
    ws.getCell(rIdx, 9).value =
        data.totals.avgComplianceRate !== null
            ? `${data.totals.avgComplianceRate}%`
            : '—';

    for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(rIdx, c);
        cell.fill = TOTAL_FILL;
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = MEDIUM_BOTTOM_BORDER;
    }

    return sanitizeWorkbookStrings(wb);
}
