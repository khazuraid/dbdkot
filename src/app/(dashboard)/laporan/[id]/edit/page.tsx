import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { getReport } from '@/lib/domain/report-detail';
import { canManageFacilityReport } from '@/lib/domain/report-labels';
import { listHospitalOptions, listKelurahanOptions } from '@/lib/domain/master';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { EditReportForm } from './edit-form';

export const instant = false;

export default async function EditLaporanPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const actor = await requireProgram('DBD');
    const [report, kelurahanOptions, hospitalOptions] = await Promise.all([
        getReport(actor, id),
        listKelurahanOptions(),
        actor.role !== 'RUMAH_SAKIT'
            ? listHospitalOptions()
            : Promise.resolve([]),
    ]);

    if (!report) notFound();

    // Izinkan ADMIN, DINKES, atau faskes pembuat selama status belum dikunci PE/verifikasi
    const canEdit =
        actorHasPermission(actor, 'dbd:update') &&
        canManageFacilityReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            reportStatus: report.status,
        });

    if (!canEdit) {
        redirect(`/laporan/${id}`);
    }

    return (
        <PageBody>
            <PageHeader
                title={`Edit Laporan ${report.reportNumber}`}
                context="Perbarui sumber pelaporan, identitas pasien, RT/RW, tanggal klinis, hasil laboratorium, atau status laporan."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/laporan/${id}`}>
                            <ArrowLeft className="mr-1.5 size-3.5" aria-hidden />
                            Kembali ke Detail
                        </Link>
                    </Button>
                }
            />

            <PageContent className="space-y-6">
                <EditReportForm
                    report={report}
                    kelurahanOptions={kelurahanOptions}
                    hospitalOptions={hospitalOptions}
                    actorRole={actor.role}
                />
            </PageContent>
        </PageBody>
    );
}
