import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { actorHasPermission, requirePermission } from '@/lib/session';
import {
    getPuskesmasPeDefaults,
    peDetail,
    toPeLetterEditorValues,
} from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import { findPuskesmasByKelurahan } from '@/lib/domain/assignment';
import { institutionChoices } from '@/lib/domain/master';
import {
    DEFAULT_PE_OFFICER_TITLE,
    buildAutoPeLetterhead,
    canEditPeDocumentMeta,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import { formatDate } from '@/lib/format';
import {
    PageBody,
    PageContent,
    PageHeader,
} from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { PeLetterEditor } from '@/components/pe/pe-letter-editor';

export const instant = false;

export default async function PeCaseCustomSuratPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const actor = await requirePermission(
        'pe:view',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );

    const detail = await peDetail(actor, id);
    if (!detail) notFound();

    const canEdit =
        (actorHasPermission(actor, 'pe:update') ||
            actorHasPermission(actor, 'pe:create')) &&
        canEditPeDocumentMeta({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            peInstitutionId: detail.pe.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
        });
    if (!canEdit) {
        redirect(`/pe/${id}`);
    }

    const [report, choices, puskesmasDefaults] = await Promise.all([
        getReport(actor, detail.reportRSId),
        institutionChoices(),
        getPuskesmasPeDefaults(
            detail.pe.institutionId ?? detail.assignedPuskesmasId,
        ),
    ]);

    const instNameById = new Map(choices.map((c) => [c.id, c.name]));
    const fallbackPuskesmas = detail.assignedPuskesmasId
        ? null
        : await findPuskesmasByKelurahan(detail.kelurahan);
    const resolvedPuskesmasName =
        (detail.assignedPuskesmasId
            ? instNameById.get(detail.assignedPuskesmasId)
            : fallbackPuskesmas?.name) ?? null;

    const autoLetterhead = buildAutoPeLetterhead(
        detail.kota,
        resolvedPuskesmasName,
    );
    const resolvedDocMeta = resolvePeDocumentMeta({
        formData: detail.pe.formData,
        officerName: detail.pe.officerName,
        officerNip: detail.pe.officerNip,
        headOfPuskesmasName: detail.pe.headOfPuskesmasName,
        headOfPuskesmasNip: detail.pe.headOfPuskesmasNip,
        defaults: puskesmasDefaults,
        kota: detail.kota,
        puskesmasName: resolvedPuskesmasName,
    });

    const initialValues = toPeLetterEditorValues(resolvedDocMeta);
    const isPositif = detail.pe.transmissionRisk === 'POSITIF_PENULARAN';

    return (
        <PageBody>
            <PageHeader
                title={`Custom Surat PE — ${detail.reportNumber}`}
                context="Sesuaikan kop, tata letak, tanda tangan, dan isi Surat Kadinkes, Surat Camat/Lurah, maupun format SRIKANDI TTE (PDF & DOCX) untuk laporan PE ini."
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/pe/${detail.pe.id}`}>
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Detail PE
                            </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/laporan/${detail.reportRSId}`}>
                                Laporan Kasus
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent>
                <PeLetterEditor
                    key={detail.pe.id}
                    mode="pe"
                    peId={detail.pe.id}
                    reportRSId={detail.reportRSId}
                    institutionId={
                        detail.pe.institutionId ?? detail.assignedPuskesmasId
                    }
                    puskesmasName={resolvedPuskesmasName}
                    initialValues={initialValues}
                    placeholders={{
                        ...autoLetterhead,
                        signatureCity: detail.kota ?? 'Setempat',
                        headTitle: `Kepala ${resolvedDocMeta.headUnitLabel}`,
                        officerTitle: DEFAULT_PE_OFFICER_TITLE,
                    }}
                    previewContext={{
                        nomor_laporan: detail.reportNumber,
                        faskes:
                            report?.sourceFacilityName ??
                            report?.institutionName ??
                            'Fasilitas Kesehatan',
                        nama_pasien: report?.patient.name ?? 'Penderita DBD',
                        umur: report?.patient.age ?? '-',
                        nik: report?.patient.nik ?? '-',
                        jenis_kelamin:
                            report?.patient.gender === 'L'
                                ? 'Laki-laki'
                                : report?.patient.gender === 'P'
                                  ? 'Perempuan'
                                  : '-',
                        alamat: report?.patient.address ?? '-',
                        nama_kk: detail.pe.respondentName ?? '-',
                        rt: detail.pe.rt ?? report?.rt ?? '-',
                        rw: detail.pe.rw ?? report?.rw ?? '-',
                        rt_rw:
                            detail.pe.rt || detail.pe.rw || report?.rt || report?.rw
                                ? `RT ${detail.pe.rt ?? report?.rt ?? '-'} / RW ${detail.pe.rw ?? report?.rw ?? '-'}`
                                : '-',
                        kelurahan: detail.kelurahan ?? '-',
                        kecamatan: report?.kecamatan ?? '-',
                        kota: detail.kota ?? 'Kabupaten/Kota',
                        puskesmas: resolvedPuskesmasName ?? 'Puskesmas',
                        tanggal_pe: formatDate(detail.pe.peDate),
                        tanggal_fogging: report?.foggingCycles?.[0]?.scheduledDate
                            ? formatDate(report.foggingCycles[0].scheduledDate)
                            : undefined,
                        fogging_recommended: detail.pe.foggingRecommended,
                        abj: detail.pe.abj ?? '-',
                        hi: detail.pe.houseIndex ?? '-',
                        ci: detail.pe.containerIndex ?? '-',
                        bi: detail.pe.breteauIndex ?? '-',
                        rumah_diperiksa: detail.pe.housesInspected ?? 0,
                        rumah_positif: detail.pe.housesPositive ?? 0,
                        status_risiko: isPositif
                            ? 'POSITIF PENULARAN'
                            : 'NEGATIF PENULARAN',
                        recommendation: detail.pe.recommendation ?? undefined,
                        lampiran_households_count: detail.households.length,
                        lampiran_sample_rows: detail.households
                            .slice(0, 4)
                            .map((h) => ({
                                address: h.address,
                                population: h.population,
                                positive:
                                    h.larvaCount > 0 ||
                                    Boolean(h.insidePositive) ||
                                    Boolean(h.outsidePositive) ||
                                    (h.positiveContainers ?? 0) > 0,
                                abateUsed: Boolean(h.abateUsed),
                                tpaLabel: `${h.containersChecked ?? '-'}/${h.positiveContainers ?? h.larvaCount}`,
                            })),
                    }}
                />
            </PageContent>
        </PageBody>
    );
}
