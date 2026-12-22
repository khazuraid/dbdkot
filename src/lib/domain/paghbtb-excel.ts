import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    getPaghbtbRegisterByPeriod,
    getPaghbtbSpecialReportRows,
    getPaghbtbSurveillanceRekap,
    mapPaghbtbSpecialReportRow,
    type PaghbtbRegisterExportRow,
} from './paghbtb-rekap';
import {
    PAGHBTB_STRATIFICATION_LABEL,
    type PaghbtbGroupBy,
    type PaghbtbRekapTab,
    type PaghbtbSurveillanceFilters,
} from './paghbtb-rekap-types';
import {
    buildPaghbtbSpecialVillageRecap,
    computePaghbtbSpecialRecapTotals,
    flattenPaghbtbSpecialBlocks,
    formatPaghbtbSpecialDate,
    getPaghbtbSpecialDisplayCells,
    getPaghbtbSpecialMeninggalRows,
    groupPaghbtbSpecialRows,
    groupPaghbtbSpecialRowsByKabKota,
    PAGHBTB_SPECIAL_COLUMN_WIDTHS,
    PAGHBTB_SPECIAL_RECAP_HEADERS,
    PAGHBTB_SPECIAL_REPORT_HEADERS,
    PAGHBTB_SPECIAL_VILLAGE_HEADERS,
    type PaghbtbSpecialRecapTotals,
    type PaghbtbSpecialReportRow,
    sanitizePaghbtbSheetName,
} from './paghbtb-special-report';
import type { ResolvedPeriod } from './report-period';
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

function appendRegisterSheet(
    wb: ExcelJS.Workbook,
    periodLabel: string,
    register: PaghbtbRegisterExportRow[],
) {
    const ws = wb.addWorksheet('Register Individu PAGHBTB');
    ws.addRow([
        sanitizeExcelCell(
            `REGISTER INDIVIDU KASUS PAGHBTB KEMENKES — ${periodLabel}`,
        ),
    ]);
    ws.getRow(1).font = { bold: true, size: 12 };
    ws.addRow([]);

    styleHeaderRow(
        ws.addRow([
            'No. Laporan',
            'No. RM',
            'Nama Pasien',
            'NIK',
            'Umur',
            'Kel. Umur',
            'L/P',
            'No. HP 1',
            'No. HP 2',
            'Kelurahan',
            'Kecamatan',
            'Kota/Kab',
            'Waktu Kejadian',
            'Kategori',
            'Jenis Hewan / Tumbuhan',
            'Detail Agen',
            'Mekanisme',
            'Jml Gigitan/Sengatan',
            'Derajat Envenomasi',
            'Rencana Perawatan',
            'Anti Venom (SABU)',
            'Jenis Anti Venom',
            'Total Vial SABU',
            'Reaksi KIPI SABU',
            'Outcome Pasien',
            'Alert Berat',
            'Status Laporan',
            'Faskes Pelapor',
            'Puskesmas Domisili',
        ]),
    );

    for (const item of register) {
        ws.addRow([
            sanitizeExcelCell(item.reportNumber),
            sanitizeExcelCell(item.medicalRecordNumber),
            sanitizeExcelCell(item.patientName),
            sanitizeExcelCell(item.patientNik),
            item.age,
            sanitizeExcelCell(item.ageGroup),
            item.gender,
            sanitizeExcelCell(item.phonePrimary),
            sanitizeExcelCell(item.phoneSecondary),
            sanitizeExcelCell(item.kelurahan),
            sanitizeExcelCell(item.kecamatan),
            sanitizeExcelCell(item.kota),
            item.incidentAt.toLocaleString('id-ID', {
                timeZone: 'Asia/Jakarta',
            }),
            sanitizeExcelCell(item.agentCategory),
            sanitizeExcelCell(item.agentType),
            sanitizeExcelCell(item.agentDetail),
            sanitizeExcelCell(item.exposureMechanism),
            item.biteCount,
            sanitizeExcelCell(item.envenomationGrade),
            sanitizeExcelCell(item.carePlan),
            item.antivenomGiven ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.antivenomType),
            item.antivenomTotalVials,
            item.antivenomAdverseReaction ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.patientOutcome),
            item.isSevereAlert ? 'Ya' : 'Tidak',
            sanitizeExcelCell(item.status),
            sanitizeExcelCell(item.sourceFacilityName),
            sanitizeExcelCell(item.assignedPuskesmasName),
        ]);
    }

    ws.columns.forEach((col) => {
        col.width = 18;
    });
}

export async function generatePaghbtbSurveillanceExcel(
    actor: Actor,
    params: {
        tab: PaghbtbRekapTab;
        period: ResolvedPeriod;
        dailyMonthOverride?: number;
        scope?: WilayahScope;
        groupBy?: PaghbtbGroupBy;
        filters?: PaghbtbSurveillanceFilters;
    },
): Promise<Buffer> {
    const [data, register] = await Promise.all([
        getPaghbtbSurveillanceRekap(actor, {
            period: params.period,
            dailyMonthOverride: params.dailyMonthOverride,
            scope: params.scope,
            groupBy: params.groupBy,
            filters: params.filters,
        }),
        getPaghbtbRegisterByPeriod(actor, {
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
        const ws = wb.addWorksheet('Penemuan Faskes PAGHBTB');
        ws.addRow([
            sanitizeExcelCell(
                `REKAPITULASI PENEMUAN KASUS PAGHBTB PER FASKES — ${data.periodLabel}`,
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
                'Ular Berbisa',
                'Hewan Lain',
                'Tumbuhan/Jamur',
                'Envenomasi Berat',
                'Diberikan SABU',
                'Total Vial SABU',
                'Meninggal',
            ]),
        );

        for (const r of data.faskes.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.faskesName),
                sanitizeExcelCell(r.categoryLabel),
                r.totalCases,
                r.sharePct,
                r.snakeCount,
                r.otherVenomousCount,
                r.plantMushroomCount,
                r.severeAlertCount,
                r.antivenomGivenCount,
                r.totalSabuVials,
                r.diedCount,
            ]);
        }

        const t = data.faskes.totals;
        const totalRow = ws.addRow([
            '',
            'TOTAL',
            '',
            t.totalCases,
            100,
            t.snakeCount,
            t.otherVenomousCount,
            t.plantMushroomCount,
            t.severeAlertCount,
            t.antivenomGivenCount,
            t.totalSabuVials,
            t.diedCount,
        ]);
        totalRow.font = { bold: true };
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 30 : i === 0 ? 6 : 15;
        });
    } else if (tab === 'epiweek') {
        const ws = wb.addWorksheet('Mingguan SKDR PAGHBTB');
        ws.addRow([
            sanitizeExcelCell(
                `REKAP MINGGU EPIDEMIOLOGI (SKDR) PAGHBTB — TAHUN ${data.epiweek.year}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        const headers: Array<string> = ['No', 'Wilayah'];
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
            col.width = i === 1 ? 26 : 6;
        });
    } else if (tab === 'daily') {
        const ws = wb.addWorksheet('Harian PAGHBTB');
        ws.addRow([
            sanitizeExcelCell(
                `REKAP HARIAN KASUS PAGHBTB — ${data.daily.monthLabel.toUpperCase()} ${data.daily.year}`,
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
        ws.addRow(['RINGKASAN PER KATEGORI PENYEBAB']);
        for (const cat of data.daily.matrix.byCategory) {
            ws.addRow([
                '',
                sanitizeExcelCell(cat.label),
                ...cat.days,
                cat.total,
            ]);
        }

        ws.addRow([]);
        ws.addRow(['RINGKASAN PER KELOMPOK AGEN']);
        for (const ag of data.daily.matrix.byAgentGroup) {
            ws.addRow(['', sanitizeExcelCell(ag.label), ...ag.days, ag.total]);
        }

        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 28 : i === 0 ? 6 : 5;
        });
    } else if (tab === 'stratification') {
        const ws = wb.addWorksheet('Stratifikasi Rawan 3-Th');
        const [y0, y1, y2] = data.stratification.years;
        ws.addRow([
            sanitizeExcelCell(
                `STRATIFIKASI WILAYAH RAWAN PAGHBTB 3 TAHUN (${y0}–${y2})`,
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
                'Kasus Berat/Fatal',
                'Dapat SABU',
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
                r.severeOrDeathCount,
                r.antivenomGivenCount,
                sanitizeExcelCell(PAGHBTB_STRATIFICATION_LABEL[r.status]),
            ]);
        }
        ws.columns.forEach((col, i) => {
            col.width = i === 1 || i === 2 ? 24 : i === 9 ? 26 : 12;
        });
    } else if (tab === 'compliance') {
        const ws = wb.addWorksheet('Kepatuhan PAGHBTB');
        ws.addRow([
            sanitizeExcelCell(
                `KEPATUHAN PENCATATAN, PEMBERIAN SABU & TINDAK LANJUT PAGHBTB — ${data.periodLabel}`,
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
                '2 No. HP Lengkap (%)',
                'SABU Tepat Indikasi (%)',
                'Outcome Tercatat (%)',
                'Tindak Lanjut Tuntas (%)',
                'Skor Kepatuhan (%)',
            ]),
        );

        for (const r of data.compliance.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.facilityName),
                r.totalCases,
                r.twoPhonesPct ?? '-',
                r.sabuCompliancePct ?? 'N/A',
                r.outcomeRecordedPct ?? '-',
                r.verifiedOrClosedPct ?? '-',
                r.complianceScore ?? '-',
            ]);
        }
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 30 : i === 0 ? 6 : 20;
        });
    } else {
        const ws = wb.addWorksheet('Rekap PAGHBTB');
        ws.addRow([
            sanitizeExcelCell(
                `REKAPITULASI SURVEILANS PAGHBTB KEMENKES — ${data.periodLabel}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        styleHeaderRow(
            ws.addRow([
                'No',
                'Wilayah / Faskes',
                'Total',
                'L',
                'P',
                '<15 Th',
                '≥15 Th',
                'Ular',
                'Hewan Lain',
                'Tumbuhan/Jamur',
                'Dry Bite',
                'Lokal',
                'Sistemik',
                'Berat',
                'Rawat Inap',
                'Dapat SABU',
                'Total Vial',
                'Sembuh',
                'Meninggal',
            ]),
        );

        for (const r of data.rekap.rows) {
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.name),
                r.totalCases,
                r.maleCount,
                r.femaleCount,
                r.under15Count,
                r.age15PlusCount,
                r.snakeCount,
                r.otherVenomousCount,
                r.plantMushroomCount,
                r.dryBiteCount,
                r.localCount,
                r.systemicCount,
                r.severeAlertCount,
                r.inpatientCount,
                r.antivenomGivenCount,
                r.totalSabuVials,
                r.recoveredCount,
                r.diedCount,
            ]);
        }

        const t = data.rekap.totals;
        const totalRow = ws.addRow([
            '',
            'TOTAL',
            t.totalCases,
            t.maleCount,
            t.femaleCount,
            t.under15Count,
            t.age15PlusCount,
            t.snakeCount,
            t.otherVenomousCount,
            t.plantMushroomCount,
            t.dryBiteCount,
            t.localCount,
            t.systemicCount,
            t.severeAlertCount,
            t.inpatientCount,
            t.antivenomGivenCount,
            t.totalSabuVials,
            t.recoveredCount,
            t.diedCount,
        ]);
        totalRow.font = { bold: true };
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 28 : i === 0 ? 6 : 12;
        });
    }

    appendRegisterSheet(wb, data.periodLabel, register);
    const arrBuf = await wb.xlsx.writeBuffer();
    return Buffer.from(arrBuf);
}

const SPECIAL_TITLE_FILL = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'FF0F766E' },
};

/**
 * One 20-column "Laporan Khusus" register sheet: title, metadata header,
 * then repeated month separator blocks under each year.
 */
function appendSpecialRegisterSheet(
    wb: ExcelJS.Workbook,
    sheetName: string,
    rows: readonly PaghbtbSpecialReportRow[],
    meta: { periodLabel: string; scopeLabel: string; subtitle?: string },
): ExcelJS.Worksheet {
    const ws = wb.addWorksheet(sheetName);
    const title = ws.addRow([
        sanitizeExcelCell(
            `LAPORAN KHUSUS PAGHBTB${meta.subtitle ? ` — ${meta.subtitle}` : ''}`,
        ),
    ]);
    title.font = { bold: true, size: 13 };
    ws.addRow([sanitizeExcelCell(`Periode: ${meta.periodLabel}`)]);
    ws.addRow([sanitizeExcelCell(`Cakupan: ${meta.scopeLabel}`)]);
    ws.addRow([
        sanitizeExcelCell(
            `Jumlah kasus: ${rows.length} · Dicetak: ${formatPaghbtbSpecialDate(new Date())}`,
        ),
    ]);
    ws.addRow([]);

    const headerRow = ws.addRow([...PAGHBTB_SPECIAL_REPORT_HEADERS]);
    styleHeaderRow(headerRow);
    headerRow.height = 44;
    headerRow.eachCell((c) => {
        c.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true,
        };
    });

    const blocks = groupPaghbtbSpecialRows(rows);

    if (blocks.length === 0) {
        const empty = ws.addRow([
            'Belum ada kasus pada periode dan filter ini.',
        ]);
        empty.font = { italic: true };
    }

    for (const yearBlock of blocks) {
        const yearRow = ws.addRow([
            sanitizeExcelCell(
                `${yearBlock.label} (${yearBlock.totalCases} KASUS)`,
            ),
        ]);
        yearRow.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
        yearRow.eachCell((c) => {
            c.fill = SPECIAL_TITLE_FILL;
        });

        for (const monthBlock of yearBlock.months) {
            const monthRow = ws.addRow([
                sanitizeExcelCell(
                    `${monthBlock.monthLabel} — ${monthBlock.rows.length} KASUS`,
                ),
            ]);
            monthRow.font = { bold: true };
            monthRow.eachCell((c) => {
                c.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFF1F5F9' },
                };
            });

            for (const r of monthBlock.rows) {
                const cells = getPaghbtbSpecialDisplayCells(r, r.no);
                ws.addRow(
                    cells.map((cell) =>
                        typeof cell === 'number'
                            ? cell
                            : sanitizeExcelCell(cell),
                    ),
                );
            }
        }
    }

    ws.columns.forEach((col, i) => {
        col.width = PAGHBTB_SPECIAL_COLUMN_WIDTHS[i] ?? 18;
    });
    ws.eachRow((row, rowNumber) => {
        if (rowNumber <= 5) return;
        row.eachCell({ includeEmpty: true }, (c) => {
            c.alignment = {
                vertical: 'top',
                wrapText: true,
                horizontal: typeof c.value === 'number' ? 'center' : 'left',
            };
            c.border = {
                top: { style: 'hair' },
                left: { style: 'hair' },
                bottom: { style: 'hair' },
                right: { style: 'hair' },
            };
        });
    });
    ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 5 }];

    return ws;
}

function appendSpecialRecapSheet(
    wb: ExcelJS.Workbook,
    sheetName: string,
    title: string,
    monthlyRows: Array<{ label: string; totals: PaghbtbSpecialRecapTotals }>,
    grandTotal: PaghbtbSpecialRecapTotals,
) {
    const ws = wb.addWorksheet(sheetName);
    const titleRow = ws.addRow([sanitizeExcelCell(title)]);
    titleRow.font = { bold: true, size: 12 };
    ws.addRow([]);

    styleHeaderRow(ws.addRow([...PAGHBTB_SPECIAL_RECAP_HEADERS]));

    for (const item of monthlyRows) {
        ws.addRow([
            sanitizeExcelCell(item.label),
            item.totals.total,
            item.totals.male,
            item.totals.female,
            item.totals.under15,
            item.totals.age15Plus,
            item.totals.severe,
            item.totals.sabuGiven,
            item.totals.totalVials,
            item.totals.recovered,
            item.totals.died,
        ]);
    }

    const totalRow = ws.addRow([
        'TOTAL',
        grandTotal.total,
        grandTotal.male,
        grandTotal.female,
        grandTotal.under15,
        grandTotal.age15Plus,
        grandTotal.severe,
        grandTotal.sabuGiven,
        grandTotal.totalVials,
        grandTotal.recovered,
        grandTotal.died,
    ]);
    totalRow.font = { bold: true };

    ws.columns.forEach((col, i) => {
        col.width = i === 0 ? 26 : 13;
    });
}

/** Multi-sheet workbook for the PAGHBTB "Laporan Khusus" export. */
export async function generatePaghbtbSpecialExcel(
    actor: Actor,
    params: {
        period: ResolvedPeriod;
        scope?: WilayahScope;
        filters?: PaghbtbSurveillanceFilters;
    },
): Promise<Buffer> {
    const rawRows = await getPaghbtbSpecialReportRows(actor, {
        period: params.period,
        scope: params.scope,
        filters: params.filters,
    });
    const rows = rawRows.map(mapPaghbtbSpecialReportRow);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS (WALI-EPI)';
    wb.created = new Date();

    const periodLabel = params.period.label;
    const scopeLabel = 'Sesuai Filter & Cakupan Aktif';

    appendSpecialRegisterSheet(wb, 'LAPORAN KHUSUS PAGHBTB', rows, {
        periodLabel,
        scopeLabel,
    });

    const blocks = groupPaghbtbSpecialRows(rows);
    const allYearRecapTotals = computePaghbtbSpecialRecapTotals(rows);

    for (const yearBlock of blocks) {
        const monthlyRows = yearBlock.months.map((m) => ({
            label: m.monthLabel,
            totals: computePaghbtbSpecialRecapTotals(m.rows),
        }));
        appendSpecialRecapSheet(
            wb,
            sanitizePaghbtbSheetName(`REKAP ${yearBlock.year}`),
            `REKAP LAPORAN KHUSUS PAGHBTB TAHUN ${yearBlock.year}`,
            monthlyRows,
            computePaghbtbSpecialRecapTotals(
                flattenPaghbtbSpecialBlocks([yearBlock]),
            ),
        );
    }

    const meninggalRows = getPaghbtbSpecialMeninggalRows(rows);
    appendSpecialRegisterSheet(wb, 'MENINGGAL', meninggalRows, {
        periodLabel,
        scopeLabel,
        subtitle: 'KASUS MENINGGAL',
    });

    appendSpecialRecapSheet(
        wb,
        'REKAP ALL',
        `REKAP SELURUH PERIODE LAPORAN KHUSUS PAGHBTB — ${periodLabel}`,
        blocks.flatMap((yearBlock) =>
            yearBlock.months.map((m) => ({
                label: m.monthLabel,
                totals: computePaghbtbSpecialRecapTotals(m.rows),
            })),
        ),
        allYearRecapTotals,
    );

    const villageRows = buildPaghbtbSpecialVillageRecap(rows);
    const wsVillage = wb.addWorksheet('REKAP DESA');
    const villageTitle = wsVillage.addRow([
        sanitizeExcelCell(`REKAP PER KECAMATAN / KELURAHAN — ${periodLabel}`),
    ]);
    villageTitle.font = { bold: true, size: 12 };
    wsVillage.addRow([]);
    styleHeaderRow(wsVillage.addRow([...PAGHBTB_SPECIAL_VILLAGE_HEADERS]));
    for (const v of villageRows) {
        wsVillage.addRow([
            v.no,
            sanitizeExcelCell(v.kecamatan),
            sanitizeExcelCell(v.kelurahan),
            v.totals.total,
            v.totals.male,
            v.totals.female,
            v.totals.under15,
            v.totals.age15Plus,
            v.totals.severe,
            v.totals.sabuGiven,
            v.totals.totalVials,
            v.totals.recovered,
            v.totals.died,
        ]);
    }
    wsVillage.columns.forEach((col, i) => {
        col.width = i === 0 ? 6 : i === 1 || i === 2 ? 26 : 13;
    });

    const usedSheetNames = new Set<string>(
        wb.worksheets.map((w) => w.name.toLowerCase()),
    );
    for (const group of groupPaghbtbSpecialRowsByKabKota(rows)) {
        appendSpecialRegisterSheet(
            wb,
            sanitizePaghbtbSheetName(group.kabKota, usedSheetNames),
            group.rows,
            { periodLabel, scopeLabel, subtitle: group.kabKota },
        );
    }

    const arrBuf = await wb.xlsx.writeBuffer();
    return Buffer.from(arrBuf);
}
