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

export async function generateLeptoExcel(actor: Actor): Promise<Buffer> {
    const allRows = await listLeptoRegisterRows(actor);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS — Surveilans Leptospirosis';
    wb.created = new Date();

    const ws = wb.addWorksheet(safeSheetName('Register Leptospirosis'));
    ws.addRow([
        sanitizeExcelCell('REGISTER KASUS LEPTOSPIROSIS — LAMPIRAN 4B/7'),
    ]);
    ws.getRow(1).font = { bold: true, size: 12 };
    ws.addRow([]);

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
            'Status',
            'Dibuat',
        ]),
    );

    allRows.forEach((r, i) => {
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
            leptoStatusLabel(r.status),
            fmtDate(r.createdAt),
        ]);
    });

    const second = wb.addWorksheet(safeSheetName('Ringkasan Klasifikasi'));
    styleHeaderRow(second.addRow(['Klasifikasi', 'Jumlah']));
    const classCounts = {
        SUSPEK: allRows.filter((r) => r.caseClass === 'SUSPEK').length,
        PROBABLE: allRows.filter((r) => r.caseClass === 'PROBABLE').length,
        KONFIRMASI: allRows.filter((r) => r.caseClass === 'KONFIRMASI').length,
    };
    second.addRow(['Suspek', classCounts.SUSPEK]);
    second.addRow(['Probable', classCounts.PROBABLE]);
    second.addRow(['Konfirmasi', classCounts.KONFIRMASI]);
    second.addRow([
        'Meninggal',
        allRows.filter((r) => r.outcome === 'MENINGGAL').length,
    ]);
    second.addRow(['KLB/Bencana', allRows.filter((r) => r.isKlbAlert).length]);
    second.addRow(['Total', allRows.length]);

    ws.columns.forEach((c) => {
        c.width = Math.min(34, Math.max(10, (c.header?.length ?? 10) + 2));
    });

    sanitizeWorkbookStrings(wb);
    const out = await wb.xlsx.writeBuffer();
    return Buffer.from(out);
}

export { leptoOccupationLabel };
