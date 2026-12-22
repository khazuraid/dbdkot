import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPortalBranding } from '@/lib/branding';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import { canEditOrDeleteGhprReport } from '@/lib/domain/ghpr-labels';
import { listVarStockSummaryByInstitution } from '@/lib/domain/ghpr-serum';
import {
    listActiveRabiesCenters,
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { GhprForm } from '../../baru/ghpr-form';

export const instant = false;

export default async function GhprEditPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('GHPR');
    const { id } = await params;

    if (!actorHasPermission(actor, 'ghpr:update')) {
        redirect(`/ghpr/${id}?error=unauthorized`);
    }

    const detail = await getGhprReportDetail(actor, id);
    if (!detail) {
        notFound();
    }

    if (
        !canEditOrDeleteGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            status: detail.status,
        })
    ) {
        redirect(`/ghpr/${id}?error=locked`);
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
        actor.role !== 'RUMAH_SAKIT'
            ? listHospitalOptions()
            : Promise.resolve([]),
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
                title={`Ubah Laporan GHPR · ${detail.reportNumber}`}
                context={`Pasien: ${detail.patientName} · Status: ${detail.status}`}
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/ghpr/${detail.id}`}>
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Detail
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <GhprForm
                    mode="edit"
                    reportId={detail.id}
                    initialData={detail}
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
