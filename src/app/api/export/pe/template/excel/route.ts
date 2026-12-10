import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { resolvePeDocumentMeta } from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults } from '@/lib/domain/pe';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidUuid, sanitizeWorkbookStrings } from '@/lib/security';
import { requireActor } from '@/lib/session';

export async function GET(req: Request) {
    let actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (actor.role === 'RUMAH_SAKIT') {
        return NextResponse.json(
            { error: 'Akses ditolak untuk peran Rumah Sakit.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:pe-template:${actor.userId}`,
        60,
        20,
    );
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan ekspor. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const url = new URL(req.url);
    const queryInstId = url.searchParams.get('puskesmasId');
    const targetInstitutionId =
        actor.role === 'PUSKESMAS'
            ? actor.institutionId
            : queryInstId && isValidUuid(queryInstId)
              ? queryInstId
              : null;

    const [instRow, defaults] = await Promise.all([
        targetInstitutionId && isValidUuid(targetInstitutionId)
            ? getDb()
                  .select({ name: institutions.name, city: institutions.city })
                  .from(institutions)
                  .where(eq(institutions.id, targetInstitutionId))
                  .limit(1)
                  .then((rows) => rows[0] ?? null)
            : Promise.resolve(null),
        getPuskesmasPeDefaults(targetInstitutionId),
    ]);

    const docMeta = resolvePeDocumentMeta({
        defaults,
        kota: instRow?.city ?? null,
        puskesmasName: instRow?.name ?? null,
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS — Vektor dan Zoonosis Reporting Information System';
    wb.created = new Date();

    // Sheet 1: Formulir PE Offline
    const wsForm = wb.addWorksheet('Formulir PE (Offline)');
    wsForm.columns = [
        { key: 'section', width: 34 },
        { key: 'param', width: 42 },
        { key: 'val', width: 48 },
        { key: 'notes', width: 28 },
    ];

    wsForm.mergeCells('A1:D1');
    wsForm.getCell('A1').value = docMeta.kopLine1;
    wsForm.getCell('A1').font = { bold: true, size: 11 };
    wsForm.getCell('A1').alignment = { horizontal: 'center' };

    wsForm.mergeCells('A2:D2');
    wsForm.getCell('A2').value = docMeta.kopLine2;
    wsForm.getCell('A2').font = { bold: true, size: 12 };
    wsForm.getCell('A2').alignment = { horizontal: 'center' };

    wsForm.mergeCells('A3:D3');
    wsForm.getCell('A3').value = docMeta.kopLine3;
    wsForm.getCell('A3').font = { bold: true, size: 11 };
    wsForm.getCell('A3').alignment = { horizontal: 'center' };

    wsForm.mergeCells('A4:D4');
    wsForm.getCell('A4').value = docMeta.kopSub;
    wsForm.getCell('A4').font = { size: 9, italic: true };
    wsForm.getCell('A4').alignment = { horizontal: 'center', wrapText: true };
    const kopSubLineCount = Math.max(1, docMeta.kopSub.split('\n').length);
    wsForm.getRow(4).height = Math.max(18, kopSubLineCount * 14);
    wsForm.getRow(4).border = { bottom: { style: 'double' } };

    wsForm.mergeCells('A6:D6');
    wsForm.getCell('A6').value =
        'FORMAT PENYELIDIKAN EPIDEMIOLOGI (PE) DBD — PENGISIAN OFFLINE';
    wsForm.getCell('A6').font = { bold: true, size: 12 };
    wsForm.getCell('A6').alignment = { horizontal: 'center' };

    const headerRow = wsForm.getRow(8);
    headerRow.values = ['Bagian', 'Parameter / Isian', 'Nilai Isian', 'Petunjuk Pengisian'];
    headerRow.font = { bold: true };
    headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
    };

    const formRows: Array<[string, string, ExcelJS.CellValue, string]> = [
        ['Umum', 'Puskesmas / Wilayah Kerja', instRow?.name ?? docMeta.kopLine3, 'Nama UPTD Puskesmas'],
        ['Umum', 'Nomor Laporan Kasus (jika ada)', '', 'Contoh: DBD-2026-001'],
        ['Umum', 'Tanggal Pelaksanaan PE', '', 'Format: DD/MM/YYYY'],
        ['I. Responden', 'Nama KK / Responden', '', 'Diisi nama responden wawancara'],
        ['I. Responden', 'Umur / Pekerjaan Responden', '', ''],
        ['I. Responden', 'Hubungan dengan Penderita', '', 'Orang tua / Suami / Istri / Tetangga'],
        ['I. Responden', 'Alamat Responden', '', ''],
        ['II. Penderita', 'Nama Lengkap Penderita', '', 'Wajib diisi sesuai KTP/KK'],
        ['II. Penderita', 'NIK', '', '16 digit (jika tersedia)'],
        ['II. Penderita', 'Umur (Tahun) / Jenis Kelamin (L/P)', '', 'Contoh: 14 tahun / L'],
        ['II. Penderita', 'Alamat Domisili & RT/RW', '', 'Contoh: Jl. Melati No. 5 RT 02/RW 04'],
        ['II. Penderita', 'Kelurahan / Kecamatan / Kota', '', ''],
        ['II. Penderita', 'Tgl Mulai Demam / Tgl Masuk RS', '', 'Format: DD/MM/YYYY'],
        ['II. Penderita', 'RS / Faskes Pelapor & Diagnosis', '', 'DBD / SSD / DD'],
        ['III. Klinis', 'Keluhan Utama', '', ''],
        ['III. Klinis', 'Gejala Klinis yang Ditemukan', '', 'Demam, Mual, Muntah, Petekie, Torniket (+)'],
        ['III. Klinis', 'Riwayat Perjalanan 14 Hari Terakhir', '', 'Ada / Tidak (sebutkan tujuan)'],
        ['III. Klinis', 'Ada Penderita DBD Lain di Sekitar? (Ya/Tidak)', '', 'Ya / Tidak'],
        ['III. Klinis', 'Jumlah Penderita Demam Lain Tanpa Sebab', '', 'Angka (orang)'],
        ['IV. Lab', 'RDT NS1 / IgM / IgG', '', 'Positif / Negatif / Tidak Diperiksa'],
        ['IV. Lab', 'Trombosit (/µL) & Hematokrit (%)', '', 'Contoh: 85000 / 42%'],
        ['V. Entomologi', 'Total Rumah Diperiksa (Otomatis)', { formula: "'Lampiran 1 - 40 Rumah'!C44" }, 'Terhitung otomatis dari Sheet Lampiran 1'],
        ['V. Entomologi', 'Rumah Positif Jentik (Otomatis)', { formula: "'Lampiran 1 - 40 Rumah'!I44" }, 'Terhitung otomatis dari Sheet Lampiran 1'],
        ['V. Entomologi', 'Total TPA Diperiksa (Otomatis)', { formula: "'Lampiran 1 - 40 Rumah'!G44" }, 'Terhitung otomatis dari Sheet Lampiran 1'],
        ['V. Entomologi', 'TPA Positif Jentik (Otomatis)', { formula: "'Lampiran 1 - 40 Rumah'!H44" }, 'Terhitung otomatis dari Sheet Lampiran 1'],
        ['V. Entomologi', 'Angka Bebas Jentik — ABJ (%)', { formula: "IF('Lampiran 1 - 40 Rumah'!C44>0,ROUND((1-'Lampiran 1 - 40 Rumah'!I44/'Lampiran 1 - 40 Rumah'!C44)*100,2),0)" }, 'Target Nasional >= 95%'],
        ['V. Entomologi', 'House Index — HI (%)', { formula: "IF('Lampiran 1 - 40 Rumah'!C44>0,ROUND(('Lampiran 1 - 40 Rumah'!I44/'Lampiran 1 - 40 Rumah'!C44)*100,2),0)" }, ''],
        ['V. Entomologi', 'Container Index — CI (%)', { formula: "IF('Lampiran 1 - 40 Rumah'!G44>0,ROUND(('Lampiran 1 - 40 Rumah'!H44/'Lampiran 1 - 40 Rumah'!G44)*100,2),0)" }, ''],
        ['V. Entomologi', 'Breteau Index — BI (%)', { formula: "IF('Lampiran 1 - 40 Rumah'!C44>0,ROUND(('Lampiran 1 - 40 Rumah'!H44/'Lampiran 1 - 40 Rumah'!C44)*100,2),0)" }, ''],
        ['VI. Kesimpulan', 'Kesimpulan Penularan PE', '', 'Positif Penularan / Negatif Penularan'],
        ['VI. Kesimpulan', 'Rekomendasi Tindak Lanjut', '', 'Fogging Fokus / PSN 3M Plus / Abatisasi'],
        ['Pengesahan', 'Kota / Tempat TTD', docMeta.signatureCity, ''],
        ['Pengesahan', 'Jabatan Penandatangan 1', docMeta.headTitle, ''],
        ['Pengesahan', 'Nama Kepala Puskesmas', docMeta.headOfPuskesmasName, ''],
        ['Pengesahan', 'NIP Kepala Puskesmas', docMeta.headOfPuskesmasNip, ''],
        ['Pengesahan', 'Jabatan Penandatangan 2', docMeta.officerTitle, ''],
        ['Pengesahan', 'Nama Petugas PE', docMeta.officerName === '—' ? '' : docMeta.officerName, ''],
        ['Pengesahan', 'NIP Petugas PE', docMeta.officerNip, ''],
    ];

    formRows.forEach((rowVals, idx) => {
        const r = wsForm.getRow(9 + idx);
        r.values = rowVals;
        r.eachCell((cell) => {
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            };
        });
    });

    // Sheet 2: Lampiran 1 (40 Rumah)
    const wsHouses = wb.addWorksheet('Lampiran 1 - 40 Rumah');
    wsHouses.columns = [
        { key: 'no', width: 6 },
        { key: 'address', width: 34 },
        { key: 'houseCount', width: 12 },
        { key: 'population', width: 12 },
        { key: 'insidePos', width: 18 },
        { key: 'outsidePos', width: 18 },
        { key: 'tpaChecked', width: 14 },
        { key: 'tpaPos', width: 14 },
        { key: 'housePos', width: 16 },
        { key: 'larvaType', width: 16 },
        { key: 'abateUsed', width: 14 },
        { key: 'notes', width: 22 },
    ];

    wsHouses.mergeCells('A1:L1');
    wsHouses.getCell('A1').value =
        'LAMPIRAN 1 — FORMULIR PEMERIKSAAN JENTIK RUMAH (RADIUS 100 METER)';
    wsHouses.getCell('A1').font = { bold: true, size: 12 };

    wsHouses.mergeCells('A2:L2');
    wsHouses.getCell('A2').value =
        'Isi Nama KK / Alamat Rumah dan kolom pemeriksaan (Ya/Tidak & angka TPA). Kolom Total Rumah, Rumah Positif, dan ABJ terhitung otomatis.';
    wsHouses.getCell('A2').font = { size: 9, italic: true };

    const hHead = wsHouses.getRow(3);
    hHead.values = [
        'No',
        'Nama KK / Alamat Rumah',
        'Jml Rumah',
        'Jml Penghuni',
        'Jentik Dalam (Ya/Tidak)',
        'Jentik Luar (Ya/Tidak)',
        'TPA Diperiksa',
        'TPA Positif',
        'Rumah (+) (Auto)',
        'Jenis Jentik',
        'Abatisasi (Ya/Tidak)',
        'Keterangan',
    ];
    hHead.font = { bold: true };
    hHead.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
    };

    for (let i = 1; i <= 40; i++) {
        const rowNum = 3 + i;
        const row = wsHouses.getRow(rowNum);
        row.values = [
            i,
            '',
            { formula: `IF(LEN(TRIM(B${rowNum}))>0,1,0)` },
            null,
            '',
            '',
            null,
            null,
            {
                formula: `IF(OR(UPPER(TRIM(E${rowNum}))="YA",UPPER(TRIM(F${rowNum}))="YA",H${rowNum}>0),1,0)`,
            },
            '',
            '',
            '',
        ];
        row.getCell(5).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"Ya,Tidak"'],
        };
        row.getCell(6).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"Ya,Tidak"'],
        };
        row.getCell(11).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: ['"Ya,Tidak"'],
        };
        row.eachCell((cell) => {
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
                right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            };
        });
    }

    const totalRow = wsHouses.getRow(44);
    totalRow.values = [
        'Σ',
        'TOTAL (Otomatis)',
        { formula: 'SUM(C4:C43)' },
        { formula: 'SUM(D4:D43)' },
        { formula: 'COUNTIF(E4:E43,"Ya")' },
        { formula: 'COUNTIF(F4:F43,"Ya")' },
        { formula: 'SUM(G4:G43)' },
        { formula: 'SUM(H4:H43)' },
        { formula: 'SUM(I4:I43)' },
        '',
        { formula: 'COUNTIF(K4:K43,"Ya")' },
        '',
    ];
    totalRow.font = { bold: true };
    totalRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
    };

    sanitizeWorkbookStrings(wb);
    const buffer = await wb.xlsx.writeBuffer();
    const slug = (instRow?.name ?? 'Puskesmas')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '');
    const filename = `Format-PE-Offline-${slug || 'Kemenkes'}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
