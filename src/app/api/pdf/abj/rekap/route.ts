import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import React from 'react';
import { audit } from '@/lib/audit';
import { getPortalBranding } from '@/lib/branding';
import { getAbjAnalytics } from '@/lib/domain/abj';
import {
    type AbjSurveyCategory,
    canAccessAbjModule,
} from '@/lib/domain/abj-labels';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { AbjRekapPdfDocument } from '@/lib/pdf/abj-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessDbd } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const VALID_CATEGORIES = new Set<AbjSurveyCategory>([
    'PJB_RUTIN',
    'G1R1J',
    'TTU',
    'PT',
    'TPP',
    'SURVEI_KHUSUS',
]);

export async function GET(req: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        !canAccessAbjModule(actor.role) ||
        !canAccessDbd(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'abj:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses cetak PDF ABJ tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:abj:pdf:${actor.userId}`,
        60,
        20,
    );
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan PDF. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const { searchParams } = new URL(req.url);
    const period = parsePeriodParams({
        p: searchParams.get('p'),
        y: searchParams.get('y'),
        v: searchParams.get('v'),
        d: searchParams.get('d'),
        m: searchParams.get('m'),
        month: searchParams.get('month'),
        year: searchParams.get('year'),
    });
    const rawCat = searchParams.get('cat') as AbjSurveyCategory | null;

    const [analytics, branding] = await Promise.all([
        getAbjAnalytics(actor, period, {
            kecamatan: searchParams.get('kec') || undefined,
            kelurahanId: searchParams.get('kel') || undefined,
            puskesmasId: searchParams.get('pk') || undefined,
            category:
                rawCat && VALID_CATEGORIES.has(rawCat) ? rawCat : undefined,
            verifiedOnly: searchParams.get('verifiedOnly') === '1',
        }),
        getPortalBranding(),
    ]);

    const doc = React.createElement(AbjRekapPdfDocument, {
        analytics,
        institutionName: branding.institutionName,
        portalTitle: branding.title,
    }) as unknown as Parameters<typeof renderToBuffer>[0];

    const buffer = await renderToBuffer(doc);

    await audit({
        actor,
        action: 'READ',
        entityType: 'ABJ_SURVEY',
        entityId: `pdf:rekap:${period.fileSlug}`,
    });

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="Rekap-ABJ-SILANTOR-${period.fileSlug}.pdf"`,
            'Cache-Control': 'no-store',
        },
    });
}
