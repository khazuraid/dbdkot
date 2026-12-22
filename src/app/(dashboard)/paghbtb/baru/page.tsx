import { eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { institutionChoices } from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { PaghbtbForm } from './paghbtb-form';

export const instant = false;

export default async function PaghbtbBaruPage() {
    const actor = await requireProgram('PAGHBTB');
    if (!actorHasPermission(actor, 'paghbtb:create')) {
        redirect('/paghbtb?error=unauthorized');
    }
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const [facilityOptions, actorInst] = await Promise.all([
        isCity ? institutionChoices() : Promise.resolve([]),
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
            >
                <PaghbtbModuleNav
                    active="kasus"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>

            <PageContent>
                <PaghbtbForm
                    mode="create"
                    actorRole={actor.role}
                    actorInstitutionName={actorInst?.name}
                    defaultCity={actorInst?.city ?? 'Kota Cirebon'}
                    facilityOptions={facilityOptions.map((f) => ({
                        id: f.id,
                        name: f.name,
                    }))}
                />
            </PageContent>
        </PageBody>
    );
}
