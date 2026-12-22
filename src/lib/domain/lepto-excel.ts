import ExcelJS from 'exceljs';
import { sanitizeExcelCell, sanitizeWorkbookStrings } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { type LeptoRegisterRow, listLeptoRegisterRows } from './lepto';
import {
    leptoCaseClassLabel,
    leptoOccupationLabel,
    leptoOutcomeLabel,
    leptoStatusLabel,
} from './lepto-labels';
import {
    buildLeptoSurveillanceRekap,
    type LeptoGroupBy,
    type LeptoSurveillanceFilters,
    type LeptoWilayahScope,
} from './lepto-rekap';
import type { ResolvedPeriod } from './report-period';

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

function styleTotalRow(row: ExcelJS.Row) {
    row.font = { bold: true };
    row.eachCell((c) => {
        c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF3F4F6' },
        };
        c.border = {
            top: { style: 'medium' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
        };
    });
}

function fmtDate(d: Date | string | null | undefined): string {
    if (!d) return '';
    const date = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(date);
}

function fmtAge(row: LeptoRegisterRow): string {
    const y = row.patientAge;
    const m = row.patientAgeMonths;
    if (m && m > 0) return `${y} th ${m} bl`;
    return String(y);
}

function safeSheetName(raw: string): string {
    const cleaned = raw.replace(/[\\/*?:[\]]/g, ' ').trim();
    return (cleaned || 'Leptospirosis').slice(0, 31);
}

function categoryLabel(cat: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA'): string {
    if (cat === 'RUMAH_SAKIT') return 'Rumah Sakit';
    if (cat === 'PUSKESMAS') return 'Puskesmas';
    return 'Faskes Lainnya';
}

export type GenerateLeptoExcelOptions = {
    period?: ResolvedPeriod;
    scope?: LeptoWilayahScope;
    filters?: LeptoSurveillanceFilters;
    groupBy?: LeptoGroupBy;
    isRs?: boolean;
    puskesmasNameMap?: Record<string, string>;
};

export async function generateLeptoExcel(
    actor: Actor,
    opts?: GenerateLeptoExcelOptions,
): Promise<Buffer> {
    const allRows = await listLeptoRegisterRows(actor, { limit: 5000 });
    const rekap = opts?.period
        ? buildLeptoSurveillanceRekap(allRows, {
              period: opts.period,
              scope: opts.scope,
              filters: opts.filters,
              groupBy: opts.groupBy,
              isRs: opts.isRs ?? actor.role === 'RUMAH_SAKIT',
              puskesmasNameMap: opts.puskesmasNameMap,
          })
        : null;

    const registerRows = rekap ? rekap.filteredRows : allRows;
    const periodHeading = rekap ? rekap.periodLabel : 'SELURUH PERIODE';
    const locationHeading = rekap ? rekap.locationName : 'Seluruh Wilayah';

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS — Surveilans Leptospirosis';
    wb.created = new Date();

    // Sheet 1: Golongan Umur
    if (rekap) {
        const wsAge = wb.addWorksheet(safeSheetName('Golongan Umur'));
        wsAge.addRow([
            sanitizeExcelCell(
                'LAPORAN PENDERITA LEPTOSPIROSIS MENURUT GOLONGAN UMUR',
            ),
        ]);
        wsAge.getRow(1).font = { bold: true, size: 12 };
        wsAge.addRow([
            sanitizeExcelCell(`${periodHeading} · ${locationHeading}`),
        ]);
        wsAge.addRow([]);

        styleHeaderRow(
            wsAge.addRow([
                'No',
                rekap.level === 'puskesmas'
                    ? 'Puskesmas'
                    : rekap.level === 'rs_daily'
                      ? 'Tanggal Onset'
                      : 'Wilayah',
                '<1 th (LP)',
                '<1 th (LM)',
                '<1 th (PP)',
                '<1 th (PM)',
                '1-4 th (LP)',
                '1-4 th (LM)',
                '1-4 th (PP)',
                '1-4 th (PM)',
                '5-14 th (LP)',
                '5-14 th (LM)',
                '5-14 th (PP)',
                '5-14 th (PM)',
                '15-44 th (LP)',
                '15-44 th (LM)',
                '15-44 th (PP)',
                '15-44 th (PM)',
                '>44 th (LP)',
                '>44 th (LM)',
                '>44 th (PP)',
                '>44 th (PM)',
                'Total P',
                'Total M',
                'Konfirmasi',
                'PE Selesai',
                'CFR (%)',
            ]),
        );

        rekap.ageReport.rows.forEach((row, idx) => {
            wsAge.addRow([
                idx + 1,
                row.name,
                row.under1.lP,
                row.under1.lM,
                row.under1.pP,
                row.under1.pM,
                row.age1_4.lP,
                row.age1_4.lM,
                row.age1_4.pP,
                row.age1_4.pM,
                row.age5_14.lP,
                row.age5_14.lM,
                row.age5_14.pP,
                row.age5_14.pM,
                row.age15_44.lP,
                row.age15_44.lM,
                row.age15_44.pP,
                row.age15_44.pM,
                row.over44.lP,
                row.over44.lM,
                row.over44.pP,
                row.over44.pM,
                row.totalP,
                row.totalM,
                row.confirmed,
                row.peDone,
                row.cfrPct,
            ]);
        });

        const t = rekap.ageReport.totals;
        styleTotalRow(
            wsAge.addRow([
                '',
                'TOTAL',
                t.under1.lP,
                t.under1.lM,
                t.under1.pP,
                t.under1.pM,
                t.age1_4.lP,
                t.age1_4.lM,
                t.age1_4.pP,
                t.age1_4.pM,
                t.age5_14.lP,
                t.age5_14.lM,
                t.age5_14.pP,
                t.age5_14.pM,
                t.age15_44.lP,
                t.age15_44.lM,
                t.age15_44.pP,
                t.age15_44.pM,
                t.over44.lP,
                t.over44.lM,
                t.over44.pP,
                t.over44.pM,
                t.totalP,
                t.totalM,
                t.confirmed,
                t.peDone,
                t.cfrPct,
            ]),
        );

        wsAge.columns.forEach((c, idx) => {
            c.width = idx === 1 ? 28 : idx === 0 ? 6 : 12;
        });

        // Sheet 2: Penemuan Faskes
        const wsFaskes = wb.addWorksheet(safeSheetName('Penemuan Faskes'));
        wsFaskes.addRow([
            sanitizeExcelCell('PENEMUAN KASUS LEPTOSPIROSIS PER FASKES'),
        ]);
        wsFaskes.getRow(1).font = { bold: true, size: 12 };
        wsFaskes.addRow([
            sanitizeExcelCell(`${periodHeading} · ${locationHeading}`),
        ]);
        wsFaskes.addRow([]);
        styleHeaderRow(
            wsFaskes.addRow([
                'No',
                'Fasilitas Kesehatan',
                'Kategori',
                'Total',
                'Suspek',
                'Probable',
                'Konfirmasi',
                'Sembuh',
                'Dirawat',
                'Meninggal',
                'CFR (%)',
                'PE Selesai',
                'Kontribusi (%)',
            ]),
        );
        rekap.faskesRows.forEach((row, idx) => {
            wsFaskes.addRow([
                idx + 1,
                row.name,
                categoryLabel(row.category),
                row.total,
                row.suspect,
                row.probable,
                row.confirmed,
                row.sembuh,
                row.dirawat,
                row.died,
                row.cfrPct,
                row.peDone,
                row.sharePct,
            ]);
        });
        const ft = rekap.faskesTotals;
        styleTotalRow(
            wsFaskes.addRow([
                '',
                'TOTAL',
                '',
                ft.total,
                ft.suspect,
                ft.probable,
                ft.confirmed,
                ft.sembuh,
                ft.dirawat,
                ft.died,
                ft.cfrPct,
                ft.peDone,
                ft.total > 0 ? 100 : 0,
            ]),
        );
        wsFaskes.columns.forEach((c, idx) => {
            c.width = idx === 1 ? 32 : idx === 0 ? 6 : 14;
        });

        // Sheet 3: Kepatuhan PE
        const wsPe = wb.addWorksheet(safeSheetName('Kepatuhan PE'));
        wsPe.addRow([
            sanitizeExcelCell(
                'KEPATUHAN & KETEPATAN WAKTU PE LEPTOSPIROSIS PER PUSKESMAS',
            ),
        ]);
        wsPe.getRow(1).font = { bold: true, size: 12 };
        wsPe.addRow([
            sanitizeExcelCell(`${periodHeading} · ${locationHeading}`),
        ]);
        wsPe.addRow([]);
        styleHeaderRow(
            wsPe.addRow([
                'No',
                'Puskesmas',
                'Total Kasus',
                'Sudah PE',
                'Belum PE',
                '< 24 Jam',
                '24–72 Jam',
                '> 72 Jam',
                'Cakupan PE (%)',
            ]),
        );
        rekap.peComplianceRows.forEach((row, idx) => {
            wsPe.addRow([
                idx + 1,
                row.puskesmasName,
                row.totalCases,
                row.peDone,
                row.pePending,
                row.under24h,
                row.hours24to72,
                row.over72h,
                row.compliancePct,
            ]);
        });
        const pt = rekap.peComplianceTotals;
        styleTotalRow(
            wsPe.addRow([
                '',
                'TOTAL',
                pt.totalCases,
                pt.peDone,
                pt.pePending,
                pt.under24h,
                pt.hours24to72,
                pt.over72h,
                pt.compliancePct,
            ]),
        );
        wsPe.columns.forEach((c, idx) => {
            c.width = idx === 1 ? 30 : idx === 0 ? 6 : 14;
        });
    }

    // Sheet 4 (or 1 if unfiltered legacy call): Register Leptospirosis
    const ws = wb.addWorksheet(safeSheetName('Register Leptospirosis'));
    ws.addRow([
        sanitizeExcelCell('REGISTER KASUS LEPTOSPIROSIS — LAMPIRAN 4B/7'),
    ]);
    ws.getRow(1).font = { bold: true, size: 12 };
    if (rekap) {
        ws.addRow([sanitizeExcelCell(`${periodHeading} · ${locationHeading}`)]);
    } else {
        ws.addRow([]);
    }

    styleHeaderRow(
        ws.addRow([
            'No',
            'No. Laporan',
            'No. RM',
            'Nama Pasien',
            'Umur',
            'L/P',
            'Nama Orang Tua/KK',
            'Pekerjaan',
            'Alamat Domisili',
            'Kelurahan',
            'Kecamatan',
            'Kota/Kab',
            'Mulai Sakit (Demam)',
            'Tgl Masuk RS',
            'Ruang Rawat',
            'Gejala Utama',
            'Leukosit',
            'Trombosit',
            'Bilirubin',
            'SGOT/SGPT',
            'Kreatinin',
            'Klasifikasi',
            'Keadaan Penderita',
            'Tgl Keadaan',
            'KLB/Bencana',
            'Faskes Pelapor',
            'Puskesmas',
            'Status PE',
            'Status',
            'Dibuat',
        ]),
    );

    registerRows.forEach((r, i) => {
        ws.addRow([
            i + 1,
            r.reportNumber,
            r.medicalRecordNumber ?? '',
            r.patientName,
            fmtAge(r),
            r.patientGender,
            r.parentOrKKName ?? '',
            r.occupation
                ? leptoOccupationLabel(r.occupation) +
                  (r.occupationOther ? ` (${r.occupationOther})` : '')
                : '',
            r.patientAddress,
            r.kelurahan ?? '',
            r.kecamatan ?? '',
            r.kota ?? '',
            fmtDate(r.onsetDate),
            fmtDate(r.admissionDate),
            r.wardName ?? '',
            r.symptoms.join(', '),
            r.labLeukocyte ?? '',
            r.labPlateletMin ?? '',
            r.labBilirubin ?? '',
            r.labSgotSgptMax ?? '',
            r.labCreatinine ?? '',
            leptoCaseClassLabel(r.caseClass),
            leptoOutcomeLabel(r.outcome),
            fmtDate(r.outcomeDate),
            r.isKlbAlert ? 'YA' : 'TIDAK',
            r.sourceFacilityName ?? '',
            r.assignedPuskesmasName ?? '',
            r.hasPe ? 'Sudah PE' : 'Belum PE',
            leptoStatusLabel(r.status),
            fmtDate(r.createdAt),
        ]);
    });

    if (!rekap) {
        const second = wb.addWorksheet(safeSheetName('Ringkasan Klasifikasi'));
        styleHeaderRow(second.addRow(['Klasifikasi', 'Jumlah']));
        const classCounts = {
            SUSPEK: registerRows.filter((r) => r.caseClass === 'SUSPEK').length,
            PROBABLE: registerRows.filter((r) => r.caseClass === 'PROBABLE')
                .length,
            KONFIRMASI: registerRows.filter((r) => r.caseClass === 'KONFIRMASI')
                .length,
        };
        second.addRow(['Suspek', classCounts.SUSPEK]);
        second.addRow(['Probable', classCounts.PROBABLE]);
        second.addRow(['Konfirmasi', classCounts.KONFIRMASI]);
        second.addRow([
            'Meninggal',
            registerRows.filter((r) => r.outcome === 'MENINGGAL').length,
        ]);
        second.addRow([
            'KLB/Bencana',
            registerRows.filter((r) => r.isKlbAlert).length,
        ]);
        second.addRow(['Total', registerRows.length]);
    }

    ws.columns.forEach((c) => {
        c.width = Math.min(34, Math.max(10, (c.header?.length ?? 10) + 2));
    });

    sanitizeWorkbookStrings(wb);
    const out = await wb.xlsx.writeBuffer();
    return Buffer.from(out);
}

export { leptoOccupationLabel };
