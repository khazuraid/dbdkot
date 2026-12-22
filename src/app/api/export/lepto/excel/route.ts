import { NextRequest, NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { generateLeptoExcel } from '@/lib/domain/lepto-excel';
import type { LeptoCaseClass, LeptoOutcome } from '@/lib/domain/lepto-labels';
import type {
    LeptoAgeBracketFilter,
    LeptoGroupBy,
    LeptoSurveillanceFilters,
    LeptoWilayahScope,
} from '@/lib/domain/lepto-rekap';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessLepto } from '@/lib/roles';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const VALID_CLASSES = new Set<LeptoCaseClass>([
    'SUSPEK',
    'PROBABLE',
    'KONFIRMASI',
]);
const VALID_OUTCOMES = new Set<LeptoOutcome>([
    'SEMBUH',
    'MASIH_DIRAWAT',
    'MENINGGAL',
]);
const VALID_AGE_BRACKETS = new Set<LeptoAgeBracketFilter>([
    'under1',
    'age1_4',
    'age5_14',
    'age15_44',
    'over44',
]);

export async function GET(request: NextRequest) {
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

    const sp = request.nextUrl.searchParams;
    const rawP = sp.get('p') ?? undefined;
    const rawY = sp.get('y') ?? undefined;
    const rawLegacyYear = sp.get('year') ?? undefined;
    const hasPeriodParam = Boolean(rawP || rawY || rawLegacyYear);

    const period = hasPeriodParam
        ? parsePeriodParams({
              p: rawP ?? 'tahunan',
              y: rawY ?? rawLegacyYear,
              v: sp.get('v') ?? undefined,
              d: sp.get('d') ?? undefined,
          })
        : undefined;

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const scope: LeptoWilayahScope | undefined = isRs
        ? undefined
        : {
              puskesmasId: isDinkesOrAdmin
                  ? sp.get('pk')?.trim() || undefined
                  : undefined,
              kecamatan: sp.get('kec')?.trim() || undefined,
              kelurahan: sp.get('kel')?.trim() || undefined,
          };

    const rawCls = sp.get('cls')?.trim().toUpperCase();
    const rawOut = sp.get('out')?.trim().toUpperCase();
    const rawJk = sp.get('jk')?.trim().toUpperCase();
    const rawUmur = sp.get('umur')?.trim();
    const rawPe = sp.get('pe')?.trim().toUpperCase();
    const rawGb = sp.get('gb')?.trim().toLowerCase();

    const filters: LeptoSurveillanceFilters = {
        caseClass: VALID_CLASSES.has(rawCls as LeptoCaseClass)
            ? (rawCls as LeptoCaseClass)
            : undefined,
        outcome: VALID_OUTCOMES.has(rawOut as LeptoOutcome)
            ? (rawOut as LeptoOutcome)
            : undefined,
        gender: rawJk === 'L' || rawJk === 'P' ? rawJk : undefined,
        ageBracket: VALID_AGE_BRACKETS.has(rawUmur as LeptoAgeBracketFilter)
            ? (rawUmur as LeptoAgeBracketFilter)
            : undefined,
        peStatus: rawPe === 'DONE' || rawPe === 'PENDING' ? rawPe : undefined,
    };

    const groupBy: LeptoGroupBy =
        isDinkesOrAdmin && rawGb === 'puskesmas'
            ? 'puskesmas'
            : rawGb === 'kelurahan'
              ? 'kelurahan'
              : 'wilayah';

    try {
        const buffer = await generateLeptoExcel(
            actor,
            period
                ? {
                      period,
                      scope,
                      filters,
                      groupBy,
                      isRs,
                  }
                : undefined,
        );
        const stamp =
            period?.fileSlug ??
            new Intl.DateTimeFormat('en-CA', {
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
