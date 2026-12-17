import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requirePermission } from '@/lib/session';
import { getAbjFormOptions } from '@/lib/domain/abj';
import { AbjSurveyForm } from '@/components/abj/abj-survey-form';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';

export const instant = false;

export default async function NewAbjSurveyPage() {
    const actor = await requirePermission('abj:create', 'PUSKESMAS', 'ADMIN');
    const options = await getAbjFormOptions(actor);

    return (
        <PageBody>
            <PageHeader
                title="Input Survei ABJ Baru (SILANTOR)"
                context="Catat hasil Pemeriksaan Jentik Berkala (PJB), G1R1J, atau TTU secara rekap wilayah maupun rinci per bangunan."
                aside={
                    <Button asChild variant="ghost" size="sm">
                        <Link href="/abj">
                            <ArrowLeft className="size-3.5" />
                            Kembali
                        </Link>
                    </Button>
                }
            />
            <PageContent>
                <AbjSurveyForm role={actor.role} options={options} />
            </PageContent>
        </PageBody>
    );
}
