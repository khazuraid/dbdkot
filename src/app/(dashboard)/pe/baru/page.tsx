import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { requirePermission } from '@/lib/session';
import { resolvePeDocumentMeta } from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults, peCandidates } from '@/lib/domain/pe';
import { isValidUuid } from '@/lib/security';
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
    const actor = await requirePermission(
        'pe:create',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const { rows, total } = await peCandidates(actor, sp.reportId);
    const leftOut = Math.max(0, total - rows.length);

    const targetReport =
        (sp.reportId ? rows.find((r) => r.id === sp.reportId) : rows[0]) ??
        rows[0];
    const targetInstitutionId =
        actor.institutionId ?? targetReport?.assignedPuskesmasId ?? null;

    const [userRow, instRow, defaultDocumentMeta] = await Promise.all([
        getDb()
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1)
            .then((r) => r[0] ?? null),
        targetInstitutionId && isValidUuid(targetInstitutionId)
            ? getDb()
                  .select({ name: institutions.name, city: institutions.city })
                  .from(institutions)
                  .where(eq(institutions.id, targetInstitutionId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : Promise.resolve(null),
        getPuskesmasPeDefaults(targetInstitutionId),
    ]);

    const defaultOfficerName = userRow?.name ?? '';
    const resolvedDocumentMeta = resolvePeDocumentMeta({
        defaults: defaultDocumentMeta,
        kota: instRow?.city ?? targetReport?.kota ?? null,
        puskesmasName: instRow?.name ?? null,
        officerName: defaultDocumentMeta?.officerName || defaultOfficerName,
    });
    const customSuratHref = targetInstitutionId
        ? `/pe/surat?puskesmasId=${encodeURIComponent(targetInstitutionId)}`
        : '/pe/surat';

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
                    <PeOfflineToolbar puskesmasId={actor.institutionId} />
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
                        resolvedDocumentMeta={resolvedDocumentMeta}
                        customSuratHref={customSuratHref}
                    />
                )}
            </PageContent>
        </PageBody>
    );
}
