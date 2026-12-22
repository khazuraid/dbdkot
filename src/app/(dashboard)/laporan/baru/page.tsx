import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { actorHasPermission, requireProgram } from '@/lib/session';
import {
    getPuskesmasRtRwStatus,
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { ReportForm } from './report-form';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

export default async function LaporanBaruPage() {
    const actor = await requireProgram(
        'DBD',
        'RUMAH_SAKIT',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    );
    if (!actorHasPermission(actor, 'dbd:create')) {
        redirect('/laporan?error=unauthorized');
    }

    const actorInstRows = actor.institutionId
        ? await getDb()
              .select({
                  id: institutions.id,
                  name: institutions.name,
                  type: institutions.type,
                  city: institutions.city,
              })
              .from(institutions)
              .where(eq(institutions.id, actor.institutionId))
              .limit(1)
        : [];
    const actorInstitutionName = actorInstRows[0]?.name ?? null;
    const actorInstitutionCity = actorInstRows[0]?.city ?? null;
    const isPuskesmasAccount =
        actor.role === 'PUSKESMAS' ||
        actorInstRows[0]?.type === 'PUSKESMAS';
    const isDinkes =
        !isPuskesmasAccount &&
        (actor.role === 'DINKES' || actor.role === 'ADMIN');

    // Wajibkan Puskesmas melengkapi jumlah RW & RT wilayah kerjanya sebelum melapor kasus.
    if (isPuskesmasAccount) {
        const rtRwStatus = await getPuskesmasRtRwStatus(actor.institutionId);
        if (!rtRwStatus.isComplete) {
            redirect('/pengaturan?tab=rt-rw&wajib=1');
        }
    }

    const [kelurahanOptions, hospitalOptions, puskesmasOptions] =
        await Promise.all([
            listKelurahanOptions(),
            isPuskesmasAccount || isDinkes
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
        ]);

    const defaultAdmissionDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());

    return (
        <PageBody>
            <PageHeader
                title={
                    isPuskesmasAccount
                        ? 'Formulir Kasus Baru Puskesmas'
                        : isDinkes
                          ? 'Entri Kasus Surveilans (Dinas Kesehatan)'
                          : 'Entri Laporan Kasus Baru (KDRS)'
                }
                context={
                    isPuskesmasAccount
                        ? 'Pelaporan kasus dengue dari Poli/IGD Puskesmas maupun rujukan Rumah Sakit untuk tindak lanjut Penyelidikan Epidemiologi (PE).'
                        : isDinkes
                          ? 'Pencatatan kasus rujukan luar daerah atau laporan manual oleh Dinas Kesehatan untuk diteruskan ke Puskesmas wilayah.'
                          : 'Formulir Kewaspadaan Dini Rumah Sakit (KDRS). Sistem otomatis memetakan dan menugaskan Puskesmas wilayah sesuai kelurahan domisili pasien.'
                }
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/laporan">
                            <ArrowLeft
                                className="mr-1.5 size-3.5"
                                aria-hidden
                            />
                            Kembali ke Daftar Kasus
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <ReportForm
                    kelurahanOptions={kelurahanOptions}
                    hospitalOptions={hospitalOptions}
                    puskesmasOptions={puskesmasOptions}
                    actorInstitutionId={actor.institutionId ?? null}
                    actorInstitutionName={actorInstitutionName}
                    actorInstitutionCity={actorInstitutionCity}
                    sourceType={isPuskesmasAccount ? 'PUSKESMAS_POLI' : 'RS'}
                    actorRole={isPuskesmasAccount ? 'PUSKESMAS' : actor.role}
                    defaultAdmissionDate={defaultAdmissionDate}
                />
            </PageContent>
        </PageBody>
    );
}
