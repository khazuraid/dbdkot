import { and, asc, eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PeLetterEditor } from '@/components/pe/pe-letter-editor';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import {
    buildAutoPeLetterhead,
    DEFAULT_PE_OFFICER_TITLE,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import {
    getPuskesmasPeDefaults,
    toPeLetterEditorValues,
} from '@/lib/domain/pe';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requirePermission } from '@/lib/session';

export const instant = false;

export default async function PeCustomSuratDefaultsPage({
    searchParams,
}: {
    searchParams: Promise<{ puskesmasId?: string }>;
}) {
    const sp = await searchParams;
    const actor = await requirePermission(
        'pe:view',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    if (
        !actorHasPermission(actor, 'pe:update') &&
        !actorHasPermission(actor, 'pe:create')
    ) {
        redirect('/pe?error=unauthorized');
    }
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const requestedPuskesmasId =
        isDinkesOrAdmin && sp.puskesmasId && isValidUuid(sp.puskesmasId)
            ? sp.puskesmasId
            : null;
    const activePuskesmasId =
        actor.role === 'PUSKESMAS' ? actor.institutionId : requestedPuskesmasId;

    const [puskesmasOptions, activeInstitution, peDefaults] = await Promise.all(
        [
            isDinkesOrAdmin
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
            activePuskesmasId
                ? getDb()
                      .select({
                          id: institutions.id,
                          name: institutions.name,
                          city: institutions.city,
                      })
                      .from(institutions)
                      .where(eq(institutions.id, activePuskesmasId))
                      .limit(1)
                      .then((r) => r[0] ?? null)
                : Promise.resolve(null),
            getPuskesmasPeDefaults(activePuskesmasId),
        ],
    );

    const autoLetterhead = buildAutoPeLetterhead(
        activeInstitution?.city ?? null,
        activeInstitution?.name ?? null,
    );
    const resolvedDefaults = resolvePeDocumentMeta({
        defaults: peDefaults,
        kota: activeInstitution?.city ?? null,
        puskesmasName: activeInstitution?.name ?? null,
    });

    const initialValues = toPeLetterEditorValues(resolvedDefaults, '');

    return (
        <PageBody>
            <PageHeader
                title="Custom Surat & Kop PE"
                context="Kustomisasi luas kop surat, logo, tata letak, tanda tangan, serta redaksi Surat Kadinkes, Camat/Lurah, dan format SRIKANDI TTE (PDF & DOCX)."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/pe">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Kembali ke Monitoring PE
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <PeLetterEditor
                    key={activePuskesmasId ?? 'global'}
                    mode="defaults"
                    institutionId={activePuskesmasId}
                    puskesmasName={
                        activeInstitution?.name ??
                        'Default Global (Semua Puskesmas)'
                    }
                    puskesmasOptions={puskesmasOptions}
                    canSwitchInstitution={isDinkesOrAdmin}
                    initialValues={initialValues}
                    placeholders={{
                        ...autoLetterhead,
                        signatureCity: activeInstitution?.city ?? 'Setempat',
                        headTitle: `Kepala ${resolvedDefaults.headUnitLabel}`,
                        officerTitle: DEFAULT_PE_OFFICER_TITLE,
                    }}
                    previewContext={{
                        nomor_laporan: 'DBD-2026-0042',
                        faskes: 'RSUD Gunung Jati',
                        nama_pasien: 'Ahmad Fauzan',
                        umur: 14,
                        nik: '3274010101120001',
                        jenis_kelamin: 'Laki-laki',
                        alamat: 'Jl. Kartini No. 18 RT 02/RW 05',
                        nama_kk: 'H. Sulaiman',
                        rt: '02',
                        rw: '05',
                        rt_rw: 'RT 02 / RW 05',
                        kelurahan: 'Kejaksan',
                        kecamatan: 'Kejaksan',
                        kota: activeInstitution?.city ?? 'Kota Cirebon',
                        puskesmas:
                            activeInstitution?.name ?? 'Puskesmas Kejaksan',
                        tanggal_pe: '10 Desember 2026',
                        tanggal_fogging: '12 Desember 2026',
                        fogging_recommended: true,
                        abj: '92.5',
                        hi: '7.5',
                        ci: '6.2',
                        bi: '10.0',
                        rumah_diperiksa: 40,
                        rumah_positif: 3,
                        status_risiko: 'POSITIF PENULARAN',
                        recommendation:
                            'Direkomendasikan pelaksanaan Fogging Fokus 2 Siklus (H+0 dan H+7), Larvasidasi (Abatisasi), serta gerakan PSN 3M Plus serentak.',
                    }}
                />
            </PageContent>
        </PageBody>
    );
}
