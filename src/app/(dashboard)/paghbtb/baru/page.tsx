import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { listHospitalOptions, listKelurahanOptions } from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { PaghbtbForm } from './paghbtb-form';

export const instant = false;

export default async function PaghbtbBaruPage() {
    const actor = await requireProgram('PAGHBTB');
    if (!actorHasPermission(actor, 'paghbtb:create')) {
        redirect('/paghbtb?error=unauthorized');
    }
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const [kelurahanOptions, hospitalOptions, puskesmasOptions, actorInst] =
        await Promise.all([
            listKelurahanOptions(),
            isCity || actor.role === 'PUSKESMAS'
                ? listHospitalOptions()
                : Promise.resolve([]),
            getDb()
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    city: institutions.city,
                    kelurahanList: institutions.kelurahanList,
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                )
                .orderBy(asc(institutions.name)),
            actor.institutionId
                ? getDb()
                      .select({
                          id: institutions.id,
                          name: institutions.name,
                          city: institutions.city,
                      })
                      .from(institutions)
                      .where(eq(institutions.id, actor.institutionId))
                      .limit(1)
                      .then((r) => r[0] ?? null)
                : Promise.resolve(null),
        ]);

    return (
        <PageBody>
            <PageHeader
                title="Input Kasus PAGHBTB (Kemenkes RI)"
                context="Formulir pencatatan gigitan hewan berbisa & keracunan tumbuhan/jamur beracun lengkap dengan pemantauan SABU."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/paghbtb">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Daftar
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <PaghbtbForm
                    mode="create"
                    actorRole={actor.role}
                    actorInstitutionId={actor.institutionId ?? null}
                    actorInstitutionName={actorInst?.name ?? null}
                    actorInstitutionCity={actorInst?.city ?? null}
                    defaultCity={actorInst?.city ?? 'Kota Cirebon'}
                    kelurahanOptions={kelurahanOptions}
                    hospitalOptions={hospitalOptions}
                    puskesmasOptions={puskesmasOptions}
                />
            </PageContent>
        </PageBody>
    );
}
