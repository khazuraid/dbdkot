import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import React from 'react';
import { audit } from '@/lib/audit';
import { getPortalBranding } from '@/lib/branding';
import { getAbjSurveyDetail } from '@/lib/domain/abj';
import { canAccessAbjModule } from '@/lib/domain/abj-labels';
import { AbjSurveyDetailPdfDocument } from '@/lib/pdf/abj-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessDbd } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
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

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const [survey, branding] = await Promise.all([
        getAbjSurveyDetail(actor, id),
        getPortalBranding(),
    ]);

    if (!survey) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const doc = React.createElement(AbjSurveyDetailPdfDocument, {
        survey,
        institutionName: branding.institutionName,
        portalTitle: branding.title,
    }) as unknown as Parameters<typeof renderToBuffer>[0];

    const buffer = await renderToBuffer(doc);

    await audit({
        actor,
        action: 'READ',
        entityType: 'ABJ_SURVEY',
        entityId: survey.id,
    });

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="Lembar-ABJ-${survey.surveyNumber}.pdf"`,
            'Cache-Control': 'no-store',
        },
    });
}
