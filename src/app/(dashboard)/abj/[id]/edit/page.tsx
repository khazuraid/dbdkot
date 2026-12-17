import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getAbjFormOptions, getAbjSurveyDetail } from '@/lib/domain/abj';
import { canManageAbjSurveyRow } from '@/lib/domain/abj-labels';
import { requirePermission } from '@/lib/session';
import { AbjSurveyForm } from '@/components/abj/abj-survey-form';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';

export const instant = false;

export default async function EditAbjSurveyPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requirePermission('abj:update', 'PUSKESMAS', 'ADMIN');
    const { id } = await params;

    const [survey, options] = await Promise.all([
        getAbjSurveyDetail(actor, id),
        getAbjFormOptions(actor),
    ]);

    if (!survey) notFound();

    const canEdit = canManageAbjSurveyRow({
        actorRole: actor.role,
        actorInstitutionId: actor.institutionId,
        surveyInstitutionId: survey.institutionId,
        status: survey.status,
    });
    if (!canEdit) {
        redirect(`/abj/${id}`);
    }

    return (
        <PageBody>
            <PageHeader
                title={`Edit Survei ABJ ${survey.surveyNumber}`}
                context={`Kel. ${survey.kelurahanName}, Kec. ${survey.kecamatan}`}
                aside={
                    <Button asChild variant="ghost" size="sm">
                        <Link href={`/abj/${id}`}>
                            <ArrowLeft className="size-3.5" />
                            Kembali ke Detail
                        </Link>
                    </Button>
                }
            />
            <PageContent>
                <AbjSurveyForm
                    role={actor.role}
                    options={options}
                    initial={survey}
                />
            </PageContent>
        </PageBody>
    );
}
