import { NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { generateGhprSurveillanceExcel } from '@/lib/domain/ghpr-excel';
import {
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    type GhprAnimalType,
    type GhprExposureCategory,
} from '@/lib/domain/ghpr-labels';
import type {
    GhprAgeGroupFilter,
    GhprGroupBy,
    GhprRekapTab,
} from '@/lib/domain/ghpr-rekap-types';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessGhpr } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const VALID_TABS = new Set<GhprRekapTab>([
    'rekap',
    'faskes',
    'epiweek',
    'daily',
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
        !canAccessGhpr(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'ghpr:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses ekspor GHPR tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:ghpr:excel:${actor.userId}`,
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
    let tab: GhprRekapTab = VALID_TABS.has(rawTab as GhprRekapTab)
        ? (rawTab as GhprRekapTab)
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
    const groupBy: GhprGroupBy =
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
    const exposureCategory = (
        GHPR_EXPOSURE_CATEGORIES as readonly string[]
    ).includes(rawCat ?? '')
        ? (rawCat as GhprExposureCategory)
        : undefined;

    const rawAnimal = searchParams.get('animal')?.trim().toUpperCase();
    const animalType = (GHPR_ANIMAL_TYPES as readonly string[]).includes(
        rawAnimal ?? '',
    )
        ? (rawAnimal as GhprAnimalType)
        : undefined;

    const rawJk = searchParams.get('jk')?.trim().toUpperCase();
    const gender = rawJk === 'L' || rawJk === 'P' ? rawJk : undefined;

    const rawUmur = searchParams.get('umur')?.trim().toLowerCase();
    const ageGroup: GhprAgeGroupFilter | undefined =
        rawUmur === 'under15' || rawUmur === '15plus' ? rawUmur : undefined;

    const buffer = await generateGhprSurveillanceExcel(actor, {
        tab,
        period,
        dailyMonthOverride,
        scope,
        groupBy,
        filters: {
            exposureCategory,
            animalType,
            gender,
            ageGroup,
        },
    });

    const filename = `REKAP_GHPR_${tab.toUpperCase()}_${period.fileSlug}.xlsx`;

    await audit({
        actor,
        action: 'READ',
        entityType: 'GHPR_REPORT',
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
