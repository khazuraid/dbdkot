import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { ArrowLeft } from 'lucide-react';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { requirePermission } from '@/lib/session';
import { resolvePeDocumentMeta } from '@/lib/domain/form-contracts';
import { getPuskesmasPeDefaults, peCandidates, peDetail } from '@/lib/domain/pe';
import { canManagePeRow } from '@/lib/domain/report-labels';
import { isValidUuid } from '@/lib/security';
import {
    PageBody,
    PageContent,
    PageHeader,
} from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { PeForm, type InitialPeData } from '@/app/(dashboard)/pe/baru/pe-form';

export const instant = false;

export default async function EditPePage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const actor = await requirePermission(
        'pe:update',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );

    const detail = await peDetail(actor, id);
    if (!detail) notFound();

    const isAuthorized = canManagePeRow({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        peInstitutionId: detail.pe.institutionId,
        peStatus: detail.pe.status,
        reportStatus: detail.reportStatus,
    });

    if (!isAuthorized) {
        redirect(`/pe/${id}`);
    }

    const { rows } = await peCandidates(actor, detail.reportRSId);

    const targetInstitutionId =
        detail.pe.institutionId ?? detail.assignedPuskesmasId;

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

    const defaultOfficerName = userRow?.name ?? detail.pe.officerName;
    const resolvedDocumentMeta = resolvePeDocumentMeta({
        formData: detail.pe.formData,
        officerName: detail.pe.officerName,
        officerNip: detail.pe.officerNip,
        headOfPuskesmasName: detail.pe.headOfPuskesmasName,
        headOfPuskesmasNip: detail.pe.headOfPuskesmasNip,
        defaults: defaultDocumentMeta,
        kota: instRow?.city ?? detail.kota,
        puskesmasName: instRow?.name ?? null,
    });
    const customSuratHref = `/pe/${detail.pe.id}/surat`;

    const initialPe: InitialPeData = {
        id: detail.pe.id,
        reportRSId: detail.reportRSId,
        peDate: detail.pe.peDate,
        officerName: detail.pe.officerName,
        officerNip: detail.pe.officerNip,
        headOfPuskesmasName: detail.pe.headOfPuskesmasName,
        headOfPuskesmasNip: detail.pe.headOfPuskesmasNip,
        respondentName: detail.pe.respondentName,
        respondentRelation: detail.pe.respondentRelation,
        travelHistory14d: detail.pe.travelHistory14d,
        otherFeverCasesCount: detail.pe.otherFeverCasesCount,
        rt: detail.pe.rt,
        rw: detail.pe.rw,
        sourceLocation: detail.pe.sourceLocation,
        conclusion: detail.pe.conclusion,
        recommendation: detail.pe.recommendation,
        formData: detail.pe.formData as Record<string, unknown> | null,
        households: detail.households.map((h) => ({
            address: h.address,
            houseCount: h.houseCount,
            population: h.population,
            larvaCount: h.larvaCount,
            larvaType: h.larvaType,
            abateUsed: h.abateUsed,
            insidePositive: h.insidePositive,
            outsidePositive: h.outsidePositive,
            containersChecked: h.containersChecked,
            positiveContainers: h.positiveContainers,
            hasFeverContact: h.hasFeverContact,
            hasBleedingContact: h.hasBleedingContact,
            tourniquetPositive: h.tourniquetPositive,
            rdtNs1Positive: h.rdtNs1Positive,
            suspectName: h.suspectName,
            suspectAge: h.suspectAge,
            suspects: h.suspects,
            notes: h.notes,
        })),
    };

    return (
        <PageBody>
            <PageHeader
                title={`Edit Penyelidikan Epidemiologi (PE)`}
                context={`Perbarui hasil pemeriksaan jentik, parameter lab, atau catatan lapangan untuk kasus ${detail.reportNumber}.`}
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/laporan/${detail.reportRSId}`}>
                            <ArrowLeft className="mr-1.5 size-3.5" aria-hidden />
                            Kembali ke Laporan
                        </Link>
                    </Button>
                }
            />

            <PageContent>
                <PeForm
                    candidates={rows}
                    initialReportId={detail.reportRSId}
                    defaultOfficerName={defaultOfficerName}
                    defaultDocumentMeta={defaultDocumentMeta}
                    resolvedDocumentMeta={resolvedDocumentMeta}
                    customSuratHref={customSuratHref}
                    initialPe={initialPe}
                />
            </PageContent>
        </PageBody>
    );
}
