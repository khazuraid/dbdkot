import { NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { generateLeptoExcel } from '@/lib/domain/lepto-excel';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessLepto } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET() {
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
            { error: 'Akses ekspor Leptospirosis tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:lepto:excel:${actor.userId}`,
        60,
        15,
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

    try {
        const buffer = await generateLeptoExcel(actor);
        const stamp = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
        }).format(new Date());
        await audit({
            actor,
            action: 'READ',
            entityType: 'LEPTO_REPORT',
            entityId: 'export-excel',
        });
        return new NextResponse(new Uint8Array(buffer), {
            headers: {
                'Content-Type':
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="rekap-leptospirosis-${stamp}.xlsx"`,
            },
        });
    } catch (err) {
        console.error('[export] lepto excel error:', err);
        return NextResponse.json(
            { error: 'Gagal membuat berkas Excel.' },
            { status: 500 },
        );
    }
}
