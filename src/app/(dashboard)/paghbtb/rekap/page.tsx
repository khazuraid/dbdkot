import { and, asc, eq } from 'drizzle-orm';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { PaghbtbRekapView } from '@/components/paghbtb/paghbtb-rekap-view';
import { PageBody, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions } from '@/db/schema';
import {
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ENVENOMATION_GRADES,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbEnvenomationGrade,
} from '@/lib/domain/paghbtb-labels';
import {
    getAvailablePaghbtbYears,
    getPaghbtbSurveillanceRekap,
} from '@/lib/domain/paghbtb-rekap';
import type {
    PaghbtbAgeGroupFilter,
    PaghbtbGroupBy,
    PaghbtbRekapTab,
} from '@/lib/domain/paghbtb-rekap-types';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { getWilayahHierarchy } from '@/lib/domain/surveillance-report';
import type { WilayahScope } from '@/lib/domain/surveillance-types';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

const VALID_TABS = new Set<PaghbtbRekapTab>([
    'rekap',
    'faskes',
    'epiweek',
    'daily',
    'laporan-khusus',
    'stratification',
    'compliance',
]);

function parseTab(
    raw: string | undefined,
    isDinkesOrAdmin: boolean,
    isRs: boolean,
): PaghbtbRekapTab {
    const clean = (raw ?? '').trim().toLowerCase() as PaghbtbRekapTab;
    if (!VALID_TABS.has(clean)) return 'rekap';
    if (isRs && clean === 'faskes') return 'rekap';
    if (
        !isDinkesOrAdmin &&
        (clean === 'stratification' || clean === 'compliance')
    ) {
        return 'rekap';
    }
    return clean;
}

export default async function PaghbtbRekapPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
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
        agent?: string;
        grade?: string;
        jk?: string;
        umur?: string;
        m?: string;
        month?: string;
        year?: string;
        puskesmasId?: string;
    }>;
}) {
    const actor = await requireProgram('PAGHBTB');
    if (!actorHasPermission(actor, 'rekap:view')) {
        redirect('/paghbtb?error=unauthorized');
    }
    const sp = await searchParams;
    await ensureDatabaseSchema();

    const isRs = actor.role === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const activeTab = parseTab(sp.tab, isDinkesOrAdmin, isRs);
    const groupBy: PaghbtbGroupBy =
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
    const agentCategory = (
        PAGHBTB_AGENT_CATEGORIES as readonly string[]
    ).includes(rawCat ?? '')
        ? (rawCat as PaghbtbAgentCategory)
        : undefined;

    const rawAgent = sp.agent?.trim().toUpperCase();
    const agentType = (PAGHBTB_AGENT_TYPES as readonly string[]).includes(
        rawAgent ?? '',
    )
        ? (rawAgent as PaghbtbAgentType)
        : undefined;

    const rawGrade = sp.grade?.trim().toUpperCase();
    const envenomationGrade = (
        PAGHBTB_ENVENOMATION_GRADES as readonly string[]
    ).includes(rawGrade ?? '')
        ? (rawGrade as PaghbtbEnvenomationGrade)
        : undefined;

    const rawJk = sp.jk?.trim().toUpperCase();
    const gender = rawJk === 'L' || rawJk === 'P' ? rawJk : undefined;

    const rawUmur = sp.umur?.trim().toLowerCase();
    const ageGroup: PaghbtbAgeGroupFilter | undefined =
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
            getAvailablePaghbtbYears(actor),
            getWilayahHierarchy(actor),
            getPaghbtbSurveillanceRekap(actor, {
                period: resolvedPeriod,
                dailyMonthOverride,
                scope,
                groupBy,
                includeSpecial: activeTab === 'laporan-khusus',
                filters: {
                    agentCategory,
                    agentType,
                    envenomationGrade,
                    gender,
                    ageGroup,
                },
            }),
        ]);

    const headerTitle = isRs
        ? `Rekap PAGHBTB — ${wilayahHierarchy.actorInstitutionName ?? 'Rumah Sakit'}`
        : actor.role === 'PUSKESMAS'
          ? `Rekap PAGHBTB — ${wilayahHierarchy.actorInstitutionName ?? 'Puskesmas'}`
          : 'Rekapitulasi Surveilans PAGHBTB';

    const headerContext = `${rekapData.locationName} · ${rekapData.periodShortLabel}`;

    return (
        <PageBody>
            <PageHeader
                title={headerTitle}
                context={headerContext}
                aside={
                    actorHasPermission(actor, 'paghbtb:create') ? (
                        <Button asChild size="sm">
                            <Link href="/paghbtb/baru">
                                <Plus className="size-3.5" aria-hidden />
                                Lapor PAGHBTB
                            </Link>
                        </Button>
                    ) : undefined
                }
            >
                <PaghbtbModuleNav
                    active="rekap"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>
            <div className="min-w-0 p-4 md:p-[var(--pad)]">
                <PaghbtbRekapView
                    activeTab={activeTab}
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
