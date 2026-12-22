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
import { LeptoForm } from './lepto-form';

export const instant = false;

export default async function LeptoBaruPage() {
    const actor = await requireProgram(
        'LEPTO',
        'RUMAH_SAKIT',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    );
    if (!actorHasPermission(actor, 'lepto:create')) {
        redirect('/lepto?error=unauthorized');
    }
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const [kelurahanOptions, hospitalOptions, puskesmasOptions, instRows] =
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
                : Promise.resolve([]),
        ]);
    const actorInst = instRows[0] ?? null;

    return (
        <PageBody>
            <PageHeader
                title="Form Pelaporan Kasus Leptospirosis"
                context="Tersangka kasus Leptospirosis — dasar Surat Notifikasi (≤24 jam) & Penyelidikan Epidemiologi (PE di fasyankes)."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/lepto">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Daftar
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <LeptoForm
                    kelurahanOptions={kelurahanOptions}
                    hospitalOptions={hospitalOptions}
                    puskesmasOptions={puskesmasOptions}
                    actorRole={actor.role}
                    actorInstitutionId={actor.institutionId ?? null}
                    actorInstitutionName={actorInst?.name ?? null}
                    actorInstitutionCity={actorInst?.city ?? null}
                />
            </PageContent>
        </PageBody>
    );
}
