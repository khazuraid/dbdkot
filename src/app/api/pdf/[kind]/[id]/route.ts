import { renderToBuffer } from '@react-pdf/renderer';
import { asc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import React from 'react';
import { getDb } from '@/db';
import { peHouseholdSurveys } from '@/db/schema';
import { audit } from '@/lib/audit';
import { mergePeHouseholdsWithDetails } from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults, peDetail } from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import {
    PeLampiranDocument,
    PeLengkapDocument,
    SuratCamatLurahDocument,
    SuratHasilKadinkesDocument,
    SuratSrikandiDocument,
} from '@/lib/pdf/kemenkes-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessDbd } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET(
    _req: Request,
    context: { params: Promise<{ kind: string; id: string }> },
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
            { error: 'Akses cetak PDF PE tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(`export:pdf:${actor.userId}`, 60, 20);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan PDF. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const { kind, id } = await context.params;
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

    let doc: Parameters<typeof renderToBuffer>[0];
    let filename: string;
    const safeReportNum =
        report.reportNumber.replace(/[^a-zA-Z0-9._-]/g, '_') || report.id;
    if (kind === 'pe-lampiran') {
        doc = React.createElement(PeLampiranDocument, {
            report,
            households,
            documentDefaults,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        filename = `Lampiran-PE-${safeReportNum}.pdf`;
    } else if (kind === 'pe-lengkap') {
        doc = React.createElement(PeLengkapDocument, {
            report,
            households,
            documentDefaults,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        filename = `Berkas-Lengkap-PE-${safeReportNum}.pdf`;
    } else if (kind === 'surat-kadinkes') {
        doc = React.createElement(SuratHasilKadinkesDocument, {
            report,
            households,
            documentDefaults,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        filename = `Surat-Hasil-PE-Kadinkes-${safeReportNum}.pdf`;
    } else if (kind === 'surat-camat-lurah') {
        doc = React.createElement(SuratCamatLurahDocument, {
            report,
            documentDefaults,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        filename = `Surat-Penanggulangan-Camat-Lurah-${safeReportNum}.pdf`;
    } else if (kind === 'surat-srikandi') {
        doc = React.createElement(SuratSrikandiDocument, {
            report,
            households,
            documentDefaults,
        }) as unknown as Parameters<typeof renderToBuffer>[0];
        filename = `Surat-SRIKANDI-TTE-${safeReportNum}.pdf`;
    } else {
        return NextResponse.json(
            { error: 'Unknown PDF template kind' },
            { status: 400 },
        );
    }

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'REPORT_RS',
        entityId: report.id,
        changes: {
            exportPdfKind: { from: null, to: kind },
        },
    });

    const buffer = await renderToBuffer(doc);
    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
