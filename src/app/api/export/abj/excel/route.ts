import { NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { generateAbjRekapWorkbook } from '@/lib/domain/abj-export';
import type {
    AbjSurveyCategory,
    AbjSurveyStatus,
} from '@/lib/domain/abj-labels';
import { canAccessAbjModule } from '@/lib/domain/abj-labels';
import { parsePeriodParams } from '@/lib/domain/report-period';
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

const VALID_STATUSES = new Set<AbjSurveyStatus>([
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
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
            { error: 'Akses ekspor ABJ tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:abj:excel:${actor.userId}`,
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
    const rawStatus = searchParams.get('status') as AbjSurveyStatus | null;

    const buffer = await generateAbjRekapWorkbook(actor, period, {
        kecamatan: searchParams.get('kec') || undefined,
        kelurahanId: searchParams.get('kel') || undefined,
        puskesmasId: searchParams.get('pk') || undefined,
        category: rawCat && VALID_CATEGORIES.has(rawCat) ? rawCat : undefined,
        status:
            rawStatus && VALID_STATUSES.has(rawStatus) ? rawStatus : undefined,
        verifiedOnly: searchParams.get('verifiedOnly') === '1',
    });

    await audit({
        actor,
        action: 'READ',
        entityType: 'ABJ_SURVEY',
        entityId: `export:excel:${period.fileSlug}`,
    });

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="Rekap-ABJ-SILANTOR-${period.fileSlug}.xlsx"`,
            'Cache-Control': 'no-store',
        },
    });
}
