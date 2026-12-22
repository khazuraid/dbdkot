import { asc, eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { peHouseholdSurveys } from '@/db/schema';
import { audit } from '@/lib/audit';
import {
    mergePeHouseholdsWithDetails,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults, peDetail } from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessDbd } from '@/lib/roles';
import { isValidUuid, sanitizeWorkbookStrings } from '@/lib/security';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET(
    _req: Request,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        actor.role === 'RUMAH_SAKIT' ||
        !canAccessDbd(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'pe:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses ekspor PE tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(`export:pe:${actor.userId}`, 60, 20);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan ekspor. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    let report = await getReport(actor, id);
    if (!report) {
        const pe = await peDetail(actor, id);
        if (pe) {
            report = await getReport(actor, pe.reportRSId);
        }
    }
    if (!report) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const [rawHouseholds, documentDefaults] = await Promise.all([
        report.pe
            ? getDb()
                  .select({
                      id: peHouseholdSurveys.id,
                      createdAt: peHouseholdSurveys.createdAt,
                      address: peHouseholdSurveys.address,
                      houseCount: peHouseholdSurveys.houseCount,
                      population: peHouseholdSurveys.population,
                      larvaCount: peHouseholdSurveys.larvaCount,
                      larvaType: peHouseholdSurveys.larvaType,
                      abateUsed: peHouseholdSurveys.abateUsed,
                      notes: peHouseholdSurveys.notes,
                  })
                  .from(peHouseholdSurveys)
                  .where(eq(peHouseholdSurveys.reportPEId, report.pe.id))
                  .orderBy(
                      asc(peHouseholdSurveys.createdAt),
                      asc(peHouseholdSurveys.id),
                  )
            : Promise.resolve([]),
        getPuskesmasPeDefaults(
            report.pe?.institutionId ?? report.assignedPuskesmasId,
        ),
    ]);
    const households = mergePeHouseholdsWithDetails(
        rawHouseholds,
        report.pe?.formData,
    );
    const docMeta = resolvePeDocumentMeta({
        formData: report.pe?.formData,
        officerName: report.pe?.officerName,
        officerNip: report.pe?.officerNip,
        headOfPuskesmasName: report.pe?.headOfPuskesmasName,
        headOfPuskesmasNip: report.pe?.headOfPuskesmasNip,
        defaults: documentDefaults,
        kota: report.kota,
        puskesmasName: report.assignedPuskesmasName,
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'VEKTORIS — Vektor dan Zoonosis Reporting Information System';
    wb.created = new Date();

    const fd = (report.pe?.formData ?? {}) as Record<string, unknown>;

    // Sheet 1: Ringkasan PE
    const wsSummary = wb.addWorksheet('Ringkasan PE');
    wsSummary.columns = [
        { header: 'Bagian / Parameter', key: 'param', width: 36 },
        { header: 'Nilai / Keterangan', key: 'val', width: 56 },
    ];
    wsSummary.getRow(1).font = { bold: true };
    wsSummary.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
    };

    const summaryRows: Array<[string, string | number]> = [
        ['Nomor Laporan Kasus', report.reportNumber],
        ['Fasilitas Asal', report.institutionName ?? '-'],
        ['Puskesmas Wilayah', report.assignedPuskesmasName ?? '-'],
        [
            'Kop Surat Dokumen',
            `${docMeta.kopLine1} / ${docMeta.kopLine2} / ${docMeta.kopLine3}`,
        ],
        ['Sub-judul / Alamat Kop Surat', docMeta.kopSub],
        [
            'Tanggal Penyelidikan Epidemiologi (PE)',
            report.pe?.peDate
                ? new Date(report.pe.peDate).toLocaleDateString('id-ID')
                : '-',
        ],
        ['Petugas PE', docMeta.officerName],
        ['NIP Petugas PE', docMeta.officerNip || '-'],
        ['Kepala Puskesmas', docMeta.headOfPuskesmasName || '-'],
        ['NIP Kepala Puskesmas', docMeta.headOfPuskesmasNip || '-'],
        ['Nama Penderita', report.patient.name],
        ['NIK', report.patient.nik],
        [
            'Umur / Jenis Kelamin',
            `${report.patient.age} tahun / ${report.patient.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`,
        ],
        ['Alamat Domisili', report.patient.address],
        [
            'Kelurahan / Kecamatan / Kota',
            `Kel. ${report.kelurahan ?? '-'}, Kec. ${report.kecamatan ?? '-'}, ${report.kota ?? '-'}`,
        ],
        ['Nama KK / Responden', report.pe?.respondentName ?? '-'],
        ['Hubungan dengan Penderita', report.pe?.respondentRelation ?? '-'],
        ['Keluhan Utama', String(fd.mainComplaint ?? '-')],
        [
            'Gejala Klinis',
            Array.isArray(fd.clinicalSymptoms)
                ? fd.clinicalSymptoms.join(', ')
                : '-',
        ],
        [
            'NS1 / IgM / IgG',
            `${String(fd.labRdtNs1 ?? report.dengueBlot ?? '-')} / ${String(fd.labIgm ?? report.igm ?? '-')} / ${String(fd.labIgg ?? report.igg ?? '-')}`,
        ],
        [
            'Trombosit / Hematokrit',
            `${fd.labPlatelet ?? report.plateletCount ?? '-'} /uL | ${fd.labHematocrit ?? report.hematocrit ?? '-'}%`,
        ],
        ['Rumah Diperiksa', report.pe?.housesInspected ?? households.length],
        ['Rumah Positif Jentik', report.pe?.housesPositive ?? 0],
        ['Kontainer Diperiksa', report.pe?.containersInspected ?? 0],
        ['Kontainer Positif Jentik', report.pe?.containersPositive ?? 0],
        ['ABJ (%)', report.pe?.abj ? `${report.pe.abj}%` : '-'],
        [
            'House Index / HI (%)',
            report.pe?.houseIndex ? `${report.pe.houseIndex}%` : '-',
        ],
        [
            'Container Index / CI (%)',
            report.pe?.containerIndex ? `${report.pe.containerIndex}%` : '-',
        ],
        [
            'Breteau Index / BI (%)',
            report.pe?.breteauIndex ? `${report.pe.breteauIndex}%` : '-',
        ],
        [
            'Status Risiko Penularan',
            report.pe?.transmissionRisk === 'POSITIF_PENULARAN'
                ? 'POSITIF PENULARAN'
                : 'NEGATIF PENULARAN',
        ],
        [
            'Rekomendasi Fogging',
            report.pe?.foggingRecommended
                ? 'Ya (Fogging Fokus 2 Siklus)'
                : 'Tidak (PSN 3M Plus)',
        ],
        ['Kesimpulan', report.pe?.conclusion ?? '-'],
        ['Rekomendasi', report.pe?.recommendation ?? '-'],
    ];

    for (const [param, val] of summaryRows) {
        wsSummary.addRow({ param, val });
    }

    // Sheet 2: Lampiran 1 Kemenkes - Pemeriksaan Jentik & Kontak 40+ Rumah
    const wsHouses = wb.addWorksheet('Lampiran 1 - Format Kemenkes');
    wsHouses.columns = [
        { header: 'No.', key: 'no', width: 6 },
        { header: 'Nama KK / Alamat Rumah', key: 'address', width: 32 },
        { header: 'Penghuni (Jiwa)', key: 'population', width: 15 },
        { header: 'Jml Suspek', key: 'suspectCount', width: 12 },
        {
            header: 'Daftar Suspek (Nama / Umur / Gejala)',
            key: 'suspectList',
            width: 36,
        },
        { header: 'Jml Demam*', key: 'feverCount', width: 12 },
        { header: 'Jml Torniket/Pdrh+', key: 'bleedCount', width: 18 },
        { header: 'Jml RDT/DBD+', key: 'dbdCount', width: 14 },
        { header: 'TPA Diperiksa', key: 'containersChecked', width: 14 },
        { header: 'TPA Positif (+)', key: 'positiveContainers', width: 14 },
        { header: 'Jentik Dalam (+)', key: 'insidePos', width: 16 },
        { header: 'Jentik Luar (+)', key: 'outsidePos', width: 16 },
        { header: 'Status Jentik (+/-)', key: 'larvaStatus', width: 16 },
        { header: 'Jenis Jentik', key: 'larvaType', width: 18 },
        { header: 'Abatisasi', key: 'abateUsed', width: 12 },
        { header: 'Keterangan / Lokasi TPA', key: 'notes', width: 24 },
    ];
    wsHouses.getRow(1).font = { bold: true };
    wsHouses.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
    };

    households.forEach((h, idx) => {
        const isPos =
            (h.larvaCount ?? 0) > 0 ||
            Boolean(h.insidePositive) ||
            Boolean(h.outsidePositive) ||
            (h.positiveContainers ?? 0) > 0;
        const suspects = h.suspects ?? [];
        const suspectListStr =
            suspects.length === 0
                ? '-'
                : suspects
                      .map((s, sIdx) => {
                          const flags: string[] = [];
                          if (s.hasFever) flags.push('Demam');
                          if (s.hasBleedingOrTourniquet) flags.push('RL+');
                          if (s.rdtNs1Positive) flags.push('DBD+');
                          const who = `${sIdx + 1}. ${s.name || 'Suspek'}${s.age ? ` (${s.age}th)` : ''}`;
                          return flags.length > 0
                              ? `${who} [${flags.join(', ')}]`
                              : who;
                      })
                      .join('; ');
        wsHouses.addRow({
            no: idx + 1,
            address: h.address,
            population: h.population ?? 0,
            suspectCount: suspects.length,
            suspectList: suspectListStr,
            feverCount: suspects.filter((s) => s.hasFever).length,
            bleedCount: suspects.filter((s) => s.hasBleedingOrTourniquet)
                .length,
            dbdCount: suspects.filter((s) => s.rdtNs1Positive).length,
            containersChecked: h.containersChecked ?? 0,
            positiveContainers: h.positiveContainers ?? h.larvaCount ?? 0,
            insidePos: h.insidePositive ? 'Ya' : 'Tidak',
            outsidePos: h.outsidePositive ? 'Ya' : 'Tidak',
            larvaStatus: isPos ? 'Positif (+)' : 'Bebas (-)',
            larvaType: isPos ? (h.larvaType ?? 'Aedes') : '-',
            abateUsed: h.abateUsed ? 'Ya' : 'Tidak',
            notes: h.notes || '-',
        });
    });

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'REPORT_PE',
        entityId: report.pe?.id ?? report.id,
        changes: {
            export: { from: null, to: 'pe-excel' },
        },
    });

    sanitizeWorkbookStrings(wb);
    const buffer = await wb.xlsx.writeBuffer();
    const safeReportNum =
        report.reportNumber.replace(/[^a-zA-Z0-9._-]/g, '_') || report.id;
    const filename = `Data-PE-${safeReportNum}.xlsx`;

    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
        status: 200,
        headers: {
            'Content-Type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
