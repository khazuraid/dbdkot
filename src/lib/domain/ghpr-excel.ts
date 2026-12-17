import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { formatGhprExposureLabel } from './ghpr-labels';
import {
    getGhprRegisterByPeriod,
    getGhprRegisterForExport,
    getGhprRekapData,
    getGhprSurveillanceRekap,
    type GhprRegisterExportRow,
} from './ghpr-rekap';
import {
    GHPR_STRATIFICATION_LABEL,
    type GhprGroupBy,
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

function appendRegisterSheet(
    wb: ExcelJS.Workbook,
    periodLabel: string,
    register: GhprRegisterExportRow[],
) {
    const ws = wb.addWorksheet('Register Individu GHPR');
    ws.addRow([
        sanitizeExcelCell(`REGISTER INDIVIDU KASUS GHPR KEMENKES — ${periodLabel}`),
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
            ws.addRow([
                r.no,
                sanitizeExcelCell(r.name),
                ...r.weeks,
                r.total,
            ]);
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
            ws.addRow(['', sanitizeExcelCell(cat.label), ...cat.days, cat.total]);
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
        const ws = wb.addWorksheet('Rekap Bulanan GHPR Kemenkes');
        ws.addRow([
            sanitizeExcelCell(
                `REKAPITULASI KASUS GHPR KEMENKES RI — ${data.periodLabel}`,
            ),
        ]);
        ws.getRow(1).font = { bold: true, size: 12 };
        ws.addRow([sanitizeExcelCell(`Cakupan: ${data.locationName}`)]);
        ws.addRow([]);

        styleHeaderRow(
            ws.addRow([
                'No',
                'Wilayah / Faskes / Tanggal',
                'Total Kasus',
                'L',
                'P',
                '<15 Th',
                '≥15 Th',
                '<1 Th',
                '1-4 Th',
                '5-14 Th',
                '15-44 Th',
                '>44 Th',
                'Anjing',
                'Kucing',
                'Monyet',
                'HPR Lain',
                'Kat 1',
                'Kat 2',
                'Kat 3',
                'Cuci Luka (Total)',
                'Cuci Luka ≤12j',
                'VAR H-0',
                'VAR Lengkap',
                'VAR Stop Sehat',
                'SAR',
                'Obs 14H Sehat',
                'Spesimen Uji',
                'Spesimen (+)',
                'Lyssa/Meninggal',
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
                r.ageUnder1,
                r.age1_4,
                r.age5_14,
                r.age15_44,
                r.ageOver44,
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
        }

        const t = data.rekap.totals;
        const totalRow = ws.addRow([
            '',
            'TOTAL KESELURUHAN',
            t.totalCases,
            t.maleCount,
            t.femaleCount,
            t.under15Count,
            t.age15PlusCount,
            t.ageUnder1,
            t.age1_4,
            t.age5_14,
            t.age15_44,
            t.ageOver44,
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
        ws.columns.forEach((col, i) => {
            col.width = i === 1 ? 30 : i === 0 ? 6 : 12;
        });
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
