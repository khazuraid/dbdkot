import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { resolvePeDocumentMeta } from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults } from '@/lib/domain/pe';
import { SuratSrikandiTemplateDocument } from '@/lib/pdf/kemenkes-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/security';
import { canAccessDbd } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET(req: Request) {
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
            { error: 'Akses cetak PDF templat PE tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:pdf-srikandi-tpl:${actor.userId}`,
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

    const url = new URL(req.url);
    const queryInstId = url.searchParams.get('puskesmasId');
    const preview = url.searchParams.get('preview') === '1';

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

    const meta = resolvePeDocumentMeta({
        defaults,
        kota: instRow?.city ?? null,
        puskesmasName: instRow?.name ?? null,
    });

    const doc = React.createElement(SuratSrikandiTemplateDocument, {
        meta,
        puskesmasName: instRow?.name ?? null,
        kota: instRow?.city ?? null,
    }) as unknown as Parameters<typeof renderToBuffer>[0];

    const buffer = await renderToBuffer(doc);
    const slug = (instRow?.name ?? 'Puskesmas')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '');
    const filename = `Format-Surat-SRIKANDI-TTE-${slug || 'Puskesmas'}.pdf`;

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `${preview ? 'inline' : 'attachment'}; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
