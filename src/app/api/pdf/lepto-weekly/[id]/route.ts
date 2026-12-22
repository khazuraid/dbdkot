import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import { NextResponse } from 'next/server';
import React from 'react';
import { getPortalBranding } from '@/lib/branding';
import { getLeptoWeeklyMonitoringById } from '@/lib/domain/lepto';
import {
    LeptoWeeklyDocument,
    type LeptoWeeklyPdfData,
} from '@/lib/pdf/lepto-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessLepto } from '@/lib/roles';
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
        !canAccessLepto(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'lepto:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            {
                error: 'Akses cetak PDF laporan mingguan Leptospirosis tidak aktif untuk akun ini.',
            },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:pdf-lepto-weekly:${actor.userId}`,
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
        return NextResponse.json(
            { error: 'ID laporan mingguan tidak valid.' },
            { status: 400 },
        );
    }

    const row = await getLeptoWeeklyMonitoringById(actor, id);
    if (!row) {
        return NextResponse.json(
            { error: 'Laporan mingguan Leptospirosis tidak ditemukan.' },
            { status: 404 },
        );
    }

    const entries: LeptoWeeklyPdfData['entries'] = row.entries.map((e) => {
        const num = (v: unknown): number | undefined => {
            if (v === null || v === undefined || v === '') return undefined;
            const n = Number(v);
            return Number.isFinite(n) ? n : undefined;
        };
        const str = (v: unknown): string | undefined =>
            v === null || v === undefined || v === '' ? undefined : String(v);
        return {
            no: num(e.no),
            name: str(e.name),
            ageL: num(e.ageL),
            ageP: num(e.ageP),
            jumlah: num(e.jumlah),
            riskCondition: str(e.riskCondition),
            note: str(e.note),
        };
    });

    const branding = await getPortalBranding();
    const logoSrc = await resolveSafePdfLogoDataUrl(branding.logoUrl);

    const filenameStamp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(new Date());

    try {
        const buffer = await renderToBuffer(
            React.createElement(LeptoWeeklyDocument, {
                data: {
                    portalInstitutionName: branding.institutionName,
                    logoSrc,
                    institutionName: row.institutionName ?? 'Puskesmas',
                    kota: row.institutionCity,
                    year: row.year,
                    weekNumber: row.weekNumber,
                    reportDate: row.reportDate,
                    entries,
                    isNil: row.isNil,
                    riskNote: row.riskNote,
                    status: row.status,
                    officerName: row.officerName,
                    printedAt: new Date(),
                },
            }) as unknown as Parameters<typeof renderToBuffer>[0],
        );
        return new NextResponse(new Uint8Array(buffer), {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="laporan-mingguan-leptospirosis-${row.year}-m${row.weekNumber}-${filenameStamp}.pdf"`,
            },
        });
    } catch (err) {
        console.error('[export] lepto weekly pdf error:', err);
        return NextResponse.json(
            { error: 'Gagal membuat berkas PDF.' },
            { status: 500 },
        );
    }
}
