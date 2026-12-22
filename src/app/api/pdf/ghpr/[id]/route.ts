import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import React from 'react';
import { audit } from '@/lib/audit';
import { getPortalBranding } from '@/lib/branding';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import { GhprFormPdfDocument } from '@/lib/pdf/ghpr-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessGhpr } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

async function resolveSafePdfLogoDataUrl(
    logoUrl: string | null | undefined,
): Promise<string | null> {
    if (!logoUrl) return null;
    if (logoUrl.startsWith('data:image/')) return logoUrl;
    if (logoUrl.startsWith('/') && !logoUrl.startsWith('//')) {
        try {
            const rel = logoUrl.replace(/^\/+/, '');
            const abs = join(process.cwd(), 'public', rel);
            const buf = await readFile(abs);
            const ext =
                rel.toLowerCase().endsWith('.jpg') ||
                rel.toLowerCase().endsWith('.jpeg')
                    ? 'jpeg'
                    : 'png';
            return `data:image/${ext};base64,${buf.toString('base64')}`;
        } catch {
            return null;
        }
    }
    return null;
}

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
        !canAccessGhpr(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'ghpr:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses cetak PDF GHPR tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:ghpr:pdf:${actor.userId}`,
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

    const [detail, branding] = await Promise.all([
        getGhprReportDetail(actor, id),
        getPortalBranding(),
    ]);

    if (!detail) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const logoSrc = await resolveSafePdfLogoDataUrl(branding.logoUrl);

    const doc = React.createElement(GhprFormPdfDocument, {
        detail,
        portalInstitutionName: branding.institutionName,
        logoSrc,
    }) as unknown as Parameters<typeof renderToBuffer>[0];

    const buffer = await renderToBuffer(doc);

    await audit({
        actor,
        action: 'READ',
        entityType: 'GHPR_REPORT',
        entityId: detail.id,
    });

    const safeNumber =
        detail.reportNumber.replace(/[^a-zA-Z0-9._-]/g, '_') || detail.id;

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="Form-GHPR-${safeNumber}.pdf"`,
            'Cache-Control': 'no-store',
        },
    });
}
