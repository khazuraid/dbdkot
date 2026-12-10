import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { requireRole } from '@/lib/session';
import { getPuskesmasPeDefaults, peCandidates } from '@/lib/domain/pe';
import {
    buildAutoPeLetterhead,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import { PeOfflineToolbar } from '@/components/pe/pe-offline-toolbar';
import {
    Empty,
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { PeForm } from './pe-form';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

export default async function PeBaruPage({
    searchParams,
}: {
    searchParams: Promise<{ reportId?: string }>;
}) {
    const sp = await searchParams;
    const actor = await requireRole('ADMIN', 'PUSKESMAS');
    const { rows, total } = await peCandidates(actor, sp.reportId);
    const leftOut = Math.max(0, total - rows.length);

    const [userRow] = await getDb()
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actor.userId))
        .limit(1);

    const defaultOfficerName = userRow?.name ?? '';
    const [defaultDocumentMeta, activeInstitution] = await Promise.all([
        getPuskesmasPeDefaults(actor.institutionId),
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

    const autoLetterhead = buildAutoPeLetterhead(
        activeInstitution?.city ?? null,
        activeInstitution?.name ?? null,
    );
    const resolvedDefaults = resolvePeDocumentMeta({
        defaults: defaultDocumentMeta,
        kota: activeInstitution?.city ?? null,
        puskesmasName: activeInstitution?.name ?? null,
    });

    return (
        <PageBody>
            <PageHeader
                title="Form Penyelidikan Epidemiologi (PE)"
                context={
                    leftOut > 0
                        ? `Menampilkan ${rows.length} dari ${total} laporan yang siap diselidiki.`
                        : 'Formulir standar Kemenkes 6 bagian dengan kalkulator ABJ/HI/CI/BI real-time.'
                }
                aside={
                    <PeOfflineToolbar
                        puskesmasId={actor.institutionId}
                        puskesmasName={activeInstitution?.name ?? null}
                        initialValues={{
                            kopLine1: resolvedDefaults.kopLine1,
                            kopLine2: resolvedDefaults.kopLine2,
                            kopLine3: resolvedDefaults.kopLine3,
                            kopSub: resolvedDefaults.kopSub,
                            kopLogoDataUrl:
                                resolvedDefaults.kopLogoDataUrl ?? '',
                            signatureCity: resolvedDefaults.signatureCity,
                            headTitle: resolvedDefaults.headTitle,
                            officerTitle: resolvedDefaults.officerTitle,
                            officerName:
                                resolvedDefaults.officerName === '—'
                                    ? defaultOfficerName
                                    : resolvedDefaults.officerName,
                            officerNip: resolvedDefaults.officerNip,
                            headOfPuskesmasName:
                                resolvedDefaults.headOfPuskesmasName,
                            headOfPuskesmasNip:
                                resolvedDefaults.headOfPuskesmasNip,
                            headSignatureDataUrl:
                                resolvedDefaults.headSignatureDataUrl ?? '',
                            officerSignatureDataUrl:
                                resolvedDefaults.officerSignatureDataUrl ?? '',
                        }}
                        placeholders={{
                            ...autoLetterhead,
                            signatureCity:
                                activeInstitution?.city ?? 'Setempat',
                        }}
                    />
                }
            />

            <PageContent>
                {rows.length === 0 ? (
                    <Panel title="Penyelidikan epidemiologi">
                        <Empty
                            action={{
                                href: '/pe',
                                label: 'Buka antrian puskesmas',
                            }}
                        >
                            Belum ada laporan untuk diselidiki. Terima laporan
                            di antrian puskesmas terlebih dahulu.
                        </Empty>
                    </Panel>
                ) : (
                    <PeForm
                        candidates={rows}
                        initialReportId={sp.reportId}
                        defaultOfficerName={defaultOfficerName}
                        defaultDocumentMeta={defaultDocumentMeta}
                    />
                )}
            </PageContent>
        </PageBody>
    );
}
