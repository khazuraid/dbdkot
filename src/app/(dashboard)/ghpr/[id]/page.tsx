import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileDown } from 'lucide-react';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import {
    canRecordGhprDose,
    canVerifyGhprReport,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
} from '@/lib/domain/ghpr-labels';
import { listActiveRabiesCenters } from '@/lib/domain/master';
import { requireProgram } from '@/lib/session';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { GhprDetailClient } from './ghpr-detail-client';

export const instant = false;

export default async function GhprDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('GHPR');
    const { id } = await params;

    const [detail, actorRows, puskesmasOptions, rabiesCenters] =
        await Promise.all([
            getGhprReportDetail(actor, id),
            getDb()
                .select({ name: users.name })
                .from(users)
                .where(eq(users.id, actor.userId))
                .limit(1),
            canVerifyGhprReport(actor.role)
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
            canVerifyGhprReport(actor.role)
                ? listActiveRabiesCenters()
                : Promise.resolve([]),
        ]);
    const actorName = actorRows[0]?.name ?? actor.email;

    if (!detail) {
        notFound();
    }

    const canRecordDose = canRecordGhprDose({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        reportInstitutionId: detail.institutionId,
        assignedPuskesmasId: detail.assignedPuskesmasId,
        rabiesCenterInstitutionId: detail.rabiesCenterInstitutionId,
    });

    const canAcceptOrReject =
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === detail.assignedPuskesmasId) ||
        actor.role === 'ADMIN';

    const canManageObservation =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.role === 'PUSKESMAS' &&
            (actor.institutionId === detail.assignedPuskesmasId ||
                actor.institutionId === detail.rabiesCenterInstitutionId));

    return (
        <PageBody>
            <PageHeader
                title={`${detail.patientName} · ${detail.reportNumber}`}
                context={`Pelapor: ${detail.sourceFacilityName ?? detail.institutionName ?? '-'} · Domisili: ${detail.assignedPuskesmasName ?? 'Belum dipetakan'}`}
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <StatusText tone={GHPR_STATUS_TONE[detail.status]}>
                            {GHPR_STATUS_LABEL[detail.status]}
                        </StatusText>
                        <Button asChild variant="outline" size="sm">
                            <a
                                href={`/api/pdf/ghpr/${detail.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <FileDown className="size-3.5" aria-hidden />
                                Cetak PDF
                            </a>
                        </Button>
                        <Button asChild variant="ghost" size="sm">
                            <Link href="/ghpr">
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Kembali
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent>
                <GhprDetailClient
                    detail={detail}
                    actorName={actorName}
                    puskesmasOptions={puskesmasOptions}
                    rabiesCenters={rabiesCenters}
                    canAcceptOrReject={canAcceptOrReject}
                    canRecordDose={canRecordDose}
                    canManageObservation={canManageObservation}
                    canVerify={canVerifyGhprReport(actor.role)}
                />
            </PageContent>
        </PageBody>
    );
}
