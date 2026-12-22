import { and, asc, eq } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions } from '@/db/schema';
import {
    listAvailableLeptoYears,
    listLeptoRegisterRows,
} from '@/lib/domain/lepto';
import type { LeptoCaseClass, LeptoOutcome } from '@/lib/domain/lepto-labels';
import {
    buildLeptoSurveillanceRekap,
    type LeptoAgeBracketFilter,
    type LeptoGroupBy,
    type LeptoRekapTab,
    type LeptoSurveillanceFilters,
    type LeptoWilayahScope,
} from '@/lib/domain/lepto-rekap';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { getWilayahHierarchy } from '@/lib/domain/surveillance-report';
import { actorHasPermission, requireProgram } from '@/lib/session';
import type { LeptoAgeViewMode } from './lepto-age-table';
import { LeptoRekapView } from './lepto-rekap-view';

export const instant = false;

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

function parseTab(
    raw: string | undefined,
    isDinkesOrAdmin: boolean,
    isRs: boolean,
): LeptoRekapTab {
    if (raw === 'klinis') return 'klinis';
    if (!isRs && raw === 'faskes') return 'faskes';
    if (isDinkesOrAdmin && raw === 'pe_compliance') return 'pe_compliance';
    return 'age';
}

export default async function LeptoRekapPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        gb?: string;
        fmt?: string;
        p?: string;
        y?: string;
        v?: string;
        d?: string;
        pk?: string;
        kec?: string;
        kel?: string;
        cls?: string;
        out?: string;
        jk?: string;
        umur?: string;
        pe?: string;
        year?: string;
    }>;
}) {
    const actor = await requireProgram('LEPTO');
    if (!actorHasPermission(actor, 'rekap:view')) {
        redirect('/lepto?error=unauthorized');
    }
    const sp = await searchParams;
    await ensureDatabaseSchema();

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const activeTab = parseTab(sp.tab, isDinkesOrAdmin, isRs);
    const initialAgeMode: LeptoAgeViewMode =
        sp.fmt === 'dinas'
            ? 'dinas'
            : sp.fmt === 'lengkap'
              ? 'lengkap'
              : 'ringkas';
    const groupBy: LeptoGroupBy = isRs
        ? 'wilayah'
        : isDinkesOrAdmin && sp.gb === 'puskesmas'
          ? 'puskesmas'
          : sp.gb === 'kelurahan'
            ? 'kelurahan'
            : 'wilayah';

    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');

    const db = getDb();
    const [puskesmasOptions, years, wilayahHierarchy, rows] = await Promise.all(
        [
            isDinkesOrAdmin
                ? db
                      .select({ id: institutions.id, name: institutions.name })
                      .from(institutions)
                      .where(
                          and(
                              eq(institutions.type, 'PUSKESMAS'),
                              eq(institutions.isActive, true),
                          ),
                      )
                      .orderBy(asc(institutions.name))
                : Promise.resolve([]),
            listAvailableLeptoYears(actor),
            getWilayahHierarchy(actor),
            listLeptoRegisterRows(actor, { limit: 5000 }),
        ],
    );

    const defaultYear = years[0];
    const resolvedPeriod = parsePeriodParams({
        p: sp.p ?? 'tahunan',
        y: sp.y ?? sp.year ?? (defaultYear ? String(defaultYear) : undefined),
        v: sp.v,
        d: sp.d,
    });

    const scope: LeptoWilayahScope = isRs
        ? {}
        : {
              puskesmasId: isDinkesOrAdmin
                  ? sp.pk?.trim() || undefined
                  : undefined,
              kecamatan: sp.kec?.trim() || undefined,
              kelurahan: sp.kel?.trim() || undefined,
          };

    const rawCls = sp.cls?.trim().toUpperCase();
    const rawOut = sp.out?.trim().toUpperCase();
    const rawJk = sp.jk?.trim().toUpperCase();
    const rawUmur = sp.umur?.trim();
    const rawPe = sp.pe?.trim().toUpperCase();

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

    const puskesmasNameMap: Record<string, string> = {};
    for (const p of puskesmasOptions) {
        puskesmasNameMap[p.id] = p.name;
    }

    const rekapData = buildLeptoSurveillanceRekap(rows, {
        period: resolvedPeriod,
        scope,
        filters,
        groupBy,
        isRs,
        puskesmasNameMap,
    });

    const headerTitle = isRs
        ? `Rekap Leptospirosis — ${wilayahHierarchy.actorInstitutionName ?? 'Rumah Sakit'}`
        : actor.role === 'PUSKESMAS'
          ? `Rekap Leptospirosis — ${wilayahHierarchy.actorInstitutionName ?? 'Puskesmas'}`
          : 'Rekap Surveilans Leptospirosis';

    return (
        <PageBody>
            <PageHeader
                title={headerTitle}
                context={`${rekapData.locationName} · ${rekapData.periodShortLabel}`}
                aside={
                    actorHasPermission(actor, 'lepto:create') ? (
                        <Button asChild size="sm">
                            <Link href="/lepto/baru">
                                <Plus className="size-3.5" aria-hidden />
                                Lapor Lepto
                            </Link>
                        </Button>
                    ) : undefined
                }
            />
            <PageContent>
                <LeptoRekapView
                    activeTab={activeTab}
                    initialAgeMode={initialAgeMode}
                    data={rekapData}
                    userRole={actor.role}
                    availableYears={years}
                    kelurahanOptions={wilayahHierarchy.kelurahanList}
                    puskesmasOptions={puskesmasOptions}
                    canExport={canExport}
                />
            </PageContent>
        </PageBody>
    );
}
