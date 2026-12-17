import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    getPaghbtbRegisterByPeriod,
    getPaghbtbSurveillanceRekap,
    type PaghbtbRegisterExportRow,
} from './paghbtb-rekap';
import {
    PAGHBTB_STRATIFICATION_LABEL,
    type PaghbtbGroupBy,
    type PaghbtbRekapTab,
    type PaghbtbSurveillanceFilters,
} from './paghbtb-rekap-types';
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
