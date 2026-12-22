import { NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import {
    generatePaghbtbSpecialExcel,
    generatePaghbtbSurveillanceExcel,
} from '@/lib/domain/paghbtb-excel';
import {
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ENVENOMATION_GRADES,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbEnvenomationGrade,
} from '@/lib/domain/paghbtb-labels';
import type {
    PaghbtbAgeGroupFilter,
    PaghbtbGroupBy,
    PaghbtbRekapTab,
} from '@/lib/domain/paghbtb-rekap-types';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessPaghbtb } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const VALID_TABS = new Set<PaghbtbRekapTab>([
    'rekap',
    'faskes',
    'epiweek',
    'daily',
    'laporan-khusus',
    'stratification',
    'compliance',
]);

export async function GET(req: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        !canAccessPaghbtb(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'paghbtb:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses ekspor PAGHBTB tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:paghbtb:excel:${actor.userId}`,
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
    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const rawTab = (
        searchParams.get('type') ||
        searchParams.get('tab') ||
        'rekap'
    )
        .trim()
        .toLowerCase();
    let tab: PaghbtbRekapTab = VALID_TABS.has(rawTab as PaghbtbRekapTab)
        ? (rawTab as PaghbtbRekapTab)
        : 'rekap';
    if (isRs && tab === 'faskes') tab = 'rekap';
    if (
        !isDinkesOrAdmin &&
        (tab === 'stratification' || tab === 'compliance')
    ) {
        tab = 'rekap';
    }

    const period = parsePeriodParams({
        p: searchParams.get('p'),
        y: searchParams.get('y'),
        v: searchParams.get('v'),
        d: searchParams.get('d'),
        m: searchParams.get('m'),
        month: searchParams.get('month'),
        year: searchParams.get('year'),
    });

    const parsedDm = Number(searchParams.get('dm'));
    const dailyMonthOverride =
        Number.isInteger(parsedDm) && parsedDm >= 1 && parsedDm <= 12
            ? parsedDm
            : undefined;

    const rawGb = searchParams.get('gb');
    const groupBy: PaghbtbGroupBy =
        isDinkesOrAdmin && (rawGb === 'puskesmas' || rawGb === 'kelurahan')
            ? rawGb
            : 'wilayah';

    const scope = isRs
        ? {}
        : {
              puskesmasId: isDinkesOrAdmin
                  ? searchParams.get('pk')?.trim() || undefined
                  : undefined,
              kecamatan: searchParams.get('kec')?.trim() || undefined,
              kelurahanId: searchParams.get('kel')?.trim() || undefined,
          };

    const rawCat = searchParams.get('cat')?.trim().toUpperCase();
    const agentCategory = (
        PAGHBTB_AGENT_CATEGORIES as readonly string[]
    ).includes(rawCat ?? '')
        ? (rawCat as PaghbtbAgentCategory)
        : undefined;

    const rawAgent = searchParams.get('agent')?.trim().toUpperCase();
    const agentType = (PAGHBTB_AGENT_TYPES as readonly string[]).includes(
        rawAgent ?? '',
    )
        ? (rawAgent as PaghbtbAgentType)
        : undefined;

    const rawGrade = searchParams.get('grade')?.trim().toUpperCase();
    const envenomationGrade = (
        PAGHBTB_ENVENOMATION_GRADES as readonly string[]
    ).includes(rawGrade ?? '')
        ? (rawGrade as PaghbtbEnvenomationGrade)
        : undefined;

    const rawJk = searchParams.get('jk')?.trim().toUpperCase();
    const gender = rawJk === 'L' || rawJk === 'P' ? rawJk : undefined;

    const rawUmur = searchParams.get('umur')?.trim().toLowerCase();
    const ageGroup: PaghbtbAgeGroupFilter | undefined =
        rawUmur === 'under15' || rawUmur === '15plus' ? rawUmur : undefined;

    if (tab === 'laporan-khusus') {
        const buffer = await generatePaghbtbSpecialExcel(actor, {
            period,
            scope,
            filters: {
                agentCategory,
                agentType,
                envenomationGrade,
                gender,
                ageGroup,
            },
        });

        const specialFilename = `LAPORAN_KHUSUS_PAGHBTB_${period.fileSlug}.xlsx`;

        await audit({
            actor,
            action: 'READ',
            entityType: 'PAGHBTB_REPORT',
            entityId: `export:excel:laporan-khusus:${period.fileSlug}`,
        });

        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                'Content-Type':
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${specialFilename}"`,
                'Cache-Control': 'no-store',
            },
        });
    }

    const buffer = await generatePaghbtbSurveillanceExcel(actor, {
        tab,
        period,
        dailyMonthOverride,
        scope,
        groupBy,
        filters: {
            agentCategory,
            agentType,
            envenomationGrade,
            gender,
            ageGroup,
        },
    });

    const filename = `REKAP_PAGHBTB_${tab.toUpperCase()}_${period.fileSlug}.xlsx`;

    await audit({
        actor,
        action: 'READ',
        entityType: 'PAGHBTB_REPORT',
        entityId: `export:excel:${tab}:${period.fileSlug}`,
    });

    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type':
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
