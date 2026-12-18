import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPortalBranding } from '@/lib/branding';
import { listVarStockSummaryByInstitution } from '@/lib/domain/ghpr-serum';
import {
    listActiveRabiesCenters,
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { GhprForm } from './ghpr-form';

export const instant = false;

export default async function GhprBaruPage() {
    const actor = await requireProgram(
        'GHPR',
        'RUMAH_SAKIT',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    );
    if (!actorHasPermission(actor, 'ghpr:create')) {
        redirect('/ghpr?error=unauthorized');
    }

    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const [
        kelurahanOptions,
        rabiesCenters,
        varStockSources,
        hospitalOptions,
        puskesmasOptions,
        branding,
        instRows,
    ] = await Promise.all([
        listKelurahanOptions(),
        listActiveRabiesCenters(),
        listVarStockSummaryByInstitution(),
        actor.role !== 'RUMAH_SAKIT' ? listHospitalOptions() : Promise.resolve([]),
        isCity
            ? getDb()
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
        getPortalBranding(),
        actor.institutionId
            ? getDb()
                  .select({
                      id: institutions.id,
                      name: institutions.name,
                      address: institutions.address,
                      phoneNumber: institutions.phoneNumber,
                      city: institutions.city,
                      isRabiesCenter: institutions.isRabiesCenter,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, actor.institutionId))
                  .limit(1)
            : Promise.resolve([]),
    ]);

    const actorInst = instRows[0] ?? null;

    return (
        <PageBody>
            <PageHeader
                title="Form Pelaporan Kasus GHPR"
                context="Pencatatan kasus gigitan hewan penular rabies sesuai standar Kemenkes RI."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/ghpr">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Daftar
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <GhprForm
                    kelurahanOptions={kelurahanOptions}
                    rabiesCenters={rabiesCenters}
                    varStockSources={varStockSources}
                    hospitalOptions={hospitalOptions}
                    puskesmasOptions={puskesmasOptions}
                    actorRole={actor.role}
                    actorInstitutionId={actor.institutionId}
                    actorIsRabiesCenter={Boolean(actorInst?.isRabiesCenter)}
                    actorInstitutionName={
                        actorInst?.name ?? branding.institutionName
                    }
                    actorInstitutionCity={actorInst?.city ?? 'Kota Cirebon'}
                />
            </PageContent>
        </PageBody>
    );
}
