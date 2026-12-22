import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { peHouseholdSurveys } from '@/db/schema';
import { audit } from '@/lib/audit';
import {
    buildSuratCamatLurahDocx,
    buildSuratKadinkesDocx,
    buildSuratSrikandiDocx,
} from '@/lib/docx/pe-letter-docx';
import {
    mergePeHouseholdsWithDetails,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults, peDetail } from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/security';
import { canAccessDbd } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const DOCX_CONTENT_TYPE =
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function GET(
    req: Request,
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

    const rate = await consumeRateLimit(`export:docx:${actor.userId}`, 60, 20);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan DOCX. Coba sebentar lagi.' },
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

    const url = new URL(req.url);
    const kind = url.searchParams.get('kind') ?? 'surat-srikandi';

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
    const meta = resolvePeDocumentMeta({
        formData: report.pe?.formData,
        officerName: report.pe?.officerName,
        officerNip: report.pe?.officerNip,
        headOfPuskesmasName: report.pe?.headOfPuskesmasName,
        headOfPuskesmasNip: report.pe?.headOfPuskesmasNip,
        defaults: documentDefaults,
        kota: report.kota,
        puskesmasName: report.assignedPuskesmasName,
    });

    const safeReportNum =
        report.reportNumber.replace(/[^a-zA-Z0-9._-]/g, '_') || report.id;

    let buffer: Buffer;
    let filename: string;
    if (kind === 'surat-srikandi') {
        buffer = buildSuratSrikandiDocx({ report, households, meta });
        filename = `Surat-SRIKANDI-TTE-${safeReportNum}.docx`;
    } else if (kind === 'surat-kadinkes') {
        buffer = buildSuratKadinkesDocx({ report, households, meta });
        filename = `Surat-Hasil-PE-Kadinkes-${safeReportNum}.docx`;
    } else if (kind === 'surat-camat-lurah') {
        buffer = buildSuratCamatLurahDocx({ report, meta });
        filename = `Surat-Penanggulangan-Camat-Lurah-${safeReportNum}.docx`;
    } else {
        return NextResponse.json(
            { error: 'Unknown DOCX template kind' },
            { status: 400 },
        );
    }

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'REPORT_RS',
        entityId: report.id,
        changes: {
            exportDocxKind: { from: null, to: kind },
        },
    });

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': DOCX_CONTENT_TYPE,
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
