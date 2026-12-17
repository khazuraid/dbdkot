import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, asc, eq } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import { GhprModuleNav } from '@/components/ghpr/ghpr-module-nav';
import { GhprRekapView } from '@/components/ghpr/ghpr-rekap-view';
import { PageBody, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions } from '@/db/schema';
import {
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    type GhprAnimalType,
    type GhprExposureCategory,
} from '@/lib/domain/ghpr-labels';
import {
    getAvailableGhprYears,
    getGhprSurveillanceRekap,
} from '@/lib/domain/ghpr-rekap';
import type {
    GhprAgeGroupFilter,
    GhprGroupBy,
    GhprOfficialTableId,
    GhprRekapTab,
} from '@/lib/domain/ghpr-rekap-types';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { getWilayahHierarchy } from '@/lib/domain/surveillance-report';
import type { WilayahScope } from '@/lib/domain/surveillance-types';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

const VALID_TABS = new Set<GhprRekapTab>([
    'rekap',
    'faskes',
    'epiweek',
    'daily',
    'stratification',
    'compliance',
]);

function parseTab(
    raw: string | undefined,
    isDinkesOrAdmin: boolean,
    isRs: boolean,
): GhprRekapTab {
    const clean = (raw ?? '').trim().toLowerCase() as GhprRekapTab;
    if (!VALID_TABS.has(clean)) return 'rekap';
    if (isRs && clean === 'faskes') return 'rekap';
    if (!isDinkesOrAdmin && (clean === 'stratification' || clean === 'compliance')) {
        return 'rekap';
    }
    return clean;
}

export default async function GhprRekapPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        tbl?: string;
        gb?: string;
        p?: string;
        y?: string;
        v?: string;
        d?: string;
        dm?: string;
        pk?: string;
        kec?: string;
        kel?: string;
        cat?: string;
        animal?: string;
        jk?: string;
        umur?: string;
        // Legacy params
        m?: string;
        month?: string;
        year?: string;
        puskesmasId?: string;
    }>;
}) {
    const actor = await requireProgram('GHPR');
    if (!actorHasPermission(actor, 'rekap:view')) {
        redirect('/ghpr?error=unauthorized');
    }
    const sp = await searchParams;
    await ensureDatabaseSchema();

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const activeTab = parseTab(sp.tab, isDinkesOrAdmin, isRs);
    const activeOfficialTable: GhprOfficialTableId =
        sp.tbl === 'tabel2' || sp.tbl === 'tabel3' ? sp.tbl : 'tabel1';
    const groupBy: GhprGroupBy =
        isDinkesOrAdmin &&
        activeTab === 'rekap' &&
        (sp.gb === 'puskesmas' || sp.gb === 'kelurahan')
            ? sp.gb
            : 'wilayah';

    const resolvedPeriod = parsePeriodParams({
        p: sp.p,
        y: sp.y,
        v: sp.v,
        d: sp.d,
        m: sp.m,
        month: sp.month,
        year: sp.year,
    });

    const parsedDm = sp.dm ? parseInt(sp.dm, 10) : NaN;
    const dailyMonthOverride =
        Number.isInteger(parsedDm) && parsedDm >= 1 && parsedDm <= 12
            ? parsedDm
            : undefined;

    const scope: WilayahScope = isRs
        ? {}
        : {
              puskesmasId: isDinkesOrAdmin
                  ? sp.pk?.trim() || sp.puskesmasId?.trim() || undefined
                  : undefined,
              kecamatan: sp.kec?.trim() || undefined,
              kelurahanId: sp.kel?.trim() || undefined,
          };

    const rawCat = sp.cat?.trim().toUpperCase();
    const exposureCategory = (GHPR_EXPOSURE_CATEGORIES as readonly string[]).includes(
        rawCat ?? '',
    )
        ? (rawCat as GhprExposureCategory)
        : undefined;

    const rawAnimal = sp.animal?.trim().toUpperCase();
    const animalType = (GHPR_ANIMAL_TYPES as readonly string[]).includes(
        rawAnimal ?? '',
    )
        ? (rawAnimal as GhprAnimalType)
        : undefined;

    const rawJk = sp.jk?.trim().toUpperCase();
    const gender = rawJk === 'L' || rawJk === 'P' ? rawJk : undefined;

    const rawUmur = sp.umur?.trim().toLowerCase();
    const ageGroup: GhprAgeGroupFilter | undefined =
        rawUmur === 'under15' || rawUmur === '15plus' ? rawUmur : undefined;

    const db = getDb();

    const [puskesmasOptions, availableYears, wilayahHierarchy, rekapData] =
        await Promise.all([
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
            getAvailableGhprYears(actor),
            getWilayahHierarchy(actor),
            getGhprSurveillanceRekap(actor, {
                period: resolvedPeriod,
                dailyMonthOverride,
                scope,
                groupBy,
                filters: {
                    exposureCategory,
                    animalType,
                    gender,
                    ageGroup,
                },
            }),
        ]);

    const headerTitle = isRs
        ? `Rekap GHPR — ${wilayahHierarchy.actorInstitutionName ?? 'Rumah Sakit'}`
        : actor.role === 'PUSKESMAS'
          ? `Rekap GHPR — ${wilayahHierarchy.actorInstitutionName ?? 'Puskesmas'}`
          : 'Rekapitulasi Surveilans GHPR';

    const headerContext = `${rekapData.locationName} · ${rekapData.periodShortLabel}`;

    return (
        <PageBody>
            <PageHeader
                title={headerTitle}
                context={headerContext}
                aside={
                    actorHasPermission(actor, 'ghpr:create') ? (
                        <Button asChild size="sm">
                            <Link href="/ghpr/baru">
                                <Plus className="size-3.5" aria-hidden />
                                Lapor GHPR
                            </Link>
                        </Button>
                    ) : undefined
                }
            >
                <GhprModuleNav
                    active="rekap"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>
            <div className="min-w-0 p-4 md:p-[var(--pad)]">
                <GhprRekapView
                    activeTab={activeTab}
                    activeOfficialTable={activeOfficialTable}
                    data={rekapData}
                    userRole={actor.role}
                    availableYears={availableYears}
                    kelurahanOptions={wilayahHierarchy.kelurahanList}
                    puskesmasOptions={puskesmasOptions}
                    dailyMonthOverride={dailyMonthOverride}
                />
            </div>
        </PageBody>
    );
}
