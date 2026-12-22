import { ArrowLeft, FileDown, FilePenLine } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LeptoCrudToolbar } from '@/components/lepto/lepto-crud-toolbar';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import {
    canEditOrDeleteLeptoReport,
    canManageLeptoPe,
    LEPTO_CASE_CLASS_LABEL,
    leptoOccupationLabel,
    LEPTO_OUTCOME_LABEL,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    LEPTO_SYMPTOM_KEY_LABEL,
} from '@/lib/domain/lepto-labels';
import { listActivePuskesmasOptions } from '@/lib/domain/master';
import { formatDate } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

export default async function LeptoDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams?: Promise<{ error?: string }>;
}) {
    const actor = await requireProgram('LEPTO');
    const { id } = await params;
    const sp = searchParams ? await searchParams : {};
    const detail = await getLeptoReportDetail(actor, id);
    if (!detail) notFound();

    const canUpdate = actorHasPermission(actor, 'lepto:update');
    const canDelete = actorHasPermission(actor, 'lepto:delete');
    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');
    const canVerify =
        actor.role === 'ADMIN' || actor.role === 'DINKES' ? canUpdate : false;
    const canEditCase =
        canUpdate &&
        canEditOrDeleteLeptoReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: detail.institutionId,
            reportSourceInstitutionId: detail.sourceInstitutionId,
            status: detail.status,
        });
    const canPe =
        canUpdate &&
        canManageLeptoPe({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            assignedPuskesmasId: detail.assignedPuskesmasId,
            reportInstitutionId: detail.institutionId,
        });
    const canAccept =
        canUpdate &&
        (actor.role === 'ADMIN' ||
            actor.role === 'DINKES' ||
            (actor.role === 'PUSKESMAS' &&
                actor.institutionId === detail.assignedPuskesmasId));
    const canReject =
        canUpdate &&
        (actor.role === 'ADMIN' ||
            (actor.role === 'PUSKESMAS' &&
                actor.institutionId === detail.assignedPuskesmasId));
    const canSubmitDraft = canEditCase && detail.status === 'DRAFT';
    // Family contact details are the most sensitive fields on the case. The
    // reporting facility and the Puskesmas that owns follow-up already hold
    // them in their own registers, so they keep access; any other facility that
    // can merely open the case does not.
    const canSeeFamilyContact =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.institutionId !== null &&
            (actor.institutionId === detail.assignedPuskesmasId ||
                actor.institutionId === detail.sourceInstitutionId));

    const puskesmasOptions = canVerify
        ? await listActivePuskesmasOptions()
        : [];

    const symptomEntries = (
        Object.entries(LEPTO_SYMPTOM_KEY_LABEL) as Array<[string, string]>
    ).map(([key, label]) => {
        const value =
            key === 'fever'
                ? detail.symFever
                : key === 'headache'
                  ? detail.symHeadache
                  : key === 'myalgia'
                    ? detail.symMyalgia
                    : key === 'malaise'
                      ? detail.symMalaise
                      : key === 'conjunctivalSuffusion'
                        ? detail.symConjunctivalSuffusion
                        : key === 'calfPain'
                          ? detail.symCalfPain
                          : key === 'jaundice'
                            ? detail.symJaundice
                            : key === 'coughBlood'
                              ? detail.symCoughBlood
                              : key === 'hemorrhage'
                                ? detail.symHemorrhage
                                : key === 'anuriaAlogoria'
                                  ? detail.symAnuriaAlogoria
                                  : key === 'arrhythmia'
                                    ? detail.symArrhythmia
                                    : key === 'renalFailure'
                                      ? detail.symRenalFailure
                                      : null;
        if (value === null || value === undefined) {
            // Lab/gejala berbasis nilai ditampilkan di blok penunjang.
            return null;
        }
        return { key, label, value };
    });

    const labEntries: Array<[string, string | null]> = [
        ['Leukosit', detail.labLeukocyte],
        ['Trombosit Terendah', detail.labPlateletMin],
        ['Bilirubin', detail.labBilirubin],
        ['SGOT/SGPT Tertinggi', detail.labSgotSgptMax],
        ['Foto Paru', detail.labChestXray],
        ['Creatinin', detail.labCreatinine],
    ];

    return (
        <PageBody>
            <PageHeader
                title={`Kasus ${detail.reportNumber}`}
                context={`${detail.patientName} · ${detail.patientAge} th · Kel. ${detail.kelurahan ?? '-'} · Mulai sakit ${formatDate(detail.onsetDate)}`}
                aside={
                    <div className="flex items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href="/lepto">
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Daftar
                            </Link>
                        </Button>
                        {canEditCase && (
                            <Button asChild variant="outline" size="sm">
                                <Link href={`/lepto/${detail.id}/edit`}>
                                    <FilePenLine
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Ubah
                                </Link>
                            </Button>
                        )}
                        {canExport && (
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/lepto/${detail.id}?kind=surat`}
                                >
                                    <FileDown className="size-3.5" aria-hidden />
                                    Surat Notifikasi
                                </a>
                            </Button>
                        )}
                        {canExport && Boolean(detail.pe) && (
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/lepto/${detail.id}?kind=pe`}
                                >
                                    <FileDown className="size-3.5" aria-hidden />
                                    Cetak PE
                                </a>
                            </Button>
                        )}
                    </div>
                }
            />

            <PageContent>
                <AccessDeniedBanner code={sp.error} />
                <LeptoCrudToolbar
                    reportId={detail.id}
                    status={detail.status}
                    assignedPuskesmasId={detail.assignedPuskesmasId}
                    canAccept={canAccept}
                    canReject={canReject}
                    canSubmitDraft={canSubmitDraft}
                    canDelete={canDelete}
                    canVerify={canVerify}
                    canEditCase={canEditCase}
                    puskesmasOptions={puskesmasOptions}
                />

                <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
                    <div className="space-y-4">
                        <Panel title="Identitas Penderita">
                            <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
                                <div>
                                    <dt className="text-muted-foreground">
                                        Nama
                                    </dt>
                                    <dd className="font-medium">
                                        {detail.patientName}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        NIK
                                    </dt>
                                    <dd>{detail.patientNik ?? '—'}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Tanggal Lahir
                                    </dt>
                                    <dd>
                                        {detail.patientBirthDate
                                            ? formatDate(
                                                  detail.patientBirthDate,
                                              )
                                            : '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Umur / JK
                                    </dt>
                                    <dd>
                                        {detail.patientAge} th
                                        {detail.patientAgeMonths
                                            ? ` ${detail.patientAgeMonths} bl`
                                            : ''}{' '}
                                        ·{' '}
                                        {detail.patientGender === 'L'
                                            ? 'Laki-laki'
                                            : 'Perempuan'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Orang Tua / KK
                                    </dt>
                                    <dd>{detail.parentOrKKName ?? '—'}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Pekerjaan
                                    </dt>
                                    <dd>
                                        {detail.occupation
                                            ? leptoOccupationLabel(
                                                  detail.occupation ===
                                                      'LAINNYA' &&
                                                      detail.occupationOther
                                                      ? detail.occupationOther
                                                      : detail.occupation,
                                              )
                                            : '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Telp/HP
                                    </dt>
                                    <dd>{detail.phone || '—'}</dd>
                                </div>
                                <div className="sm:col-span-2">
                                    <dt className="text-muted-foreground">
                                        Alamat
                                    </dt>
                                    <dd>
                                        {detail.patientAddress}
                                        {detail.rt || detail.rw
                                            ? ` (RT ${detail.rt ?? '-'}/RW ${detail.rw ?? '-'})`
                                            : ''}
                                        , Kel. {detail.kelurahan ?? '-'}, Kec.{' '}
                                        {detail.kecamatan ?? '-'},{' '}
                                        {detail.kota ?? '-'}
                                    </dd>
                                </div>
                            </dl>
                        </Panel>

                        {canSeeFamilyContact && (
                            <Panel title="Kontak Keluarga / Saudara">
                                <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Nama
                                        </dt>
                                        <dd>{detail.relativeName ?? '—'}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-muted-foreground">
                                            Telp/HP
                                        </dt>
                                        <dd>{detail.relativePhone || '—'}</dd>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <dt className="text-muted-foreground">
                                            Alamat
                                        </dt>
                                        <dd>{detail.relativeAddress ?? '—'}</dd>
                                    </div>
                                </dl>
                            </Panel>
                        )}

                        <Panel title="Riwayat Sakit & Gejala">
                            <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
                                <div>
                                    <dt className="text-muted-foreground">
                                        Mulai Sakit (Demam)
                                    </dt>
                                    <dd>{formatDate(detail.onsetDate)}</dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Masuk RS / Klinik
                                    </dt>
                                    <dd>
                                        {detail.admissionDate
                                            ? formatDate(detail.admissionDate)
                                            : '—'}
                                        {detail.wardName
                                            ? ` · ${detail.wardName}`
                                            : ''}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Keadaan Penderita
                                    </dt>
                                    <dd>
                                        {LEPTO_OUTCOME_LABEL[detail.outcome]}
                                        {detail.outcomeDate
                                            ? ` · ${formatDate(detail.outcomeDate)}`
                                            : ''}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Pemberian Obat
                                    </dt>
                                    <dd>
                                        {detail.medicationDate
                                            ? formatDate(detail.medicationDate)
                                            : '—'}
                                    </dd>
                                </div>
                            </dl>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                {symptomEntries
                                    .filter((s) => s?.value)
                                    .map((s) => (
                                        <Badge
                                            key={s!.key}
                                            variant="secondary"
                                            className="text-[11px]"
                                        >
                                            {s!.label}
                                        </Badge>
                                    ))}
                            </div>
                            <dl className="mt-3 grid gap-x-6 gap-y-1.5 border-t border-[var(--rule)] pt-3 text-[13px] sm:grid-cols-3">
                                {labEntries.map(([label, value]) => (
                                    <div key={label}>
                                        <dt className="text-[12px] text-muted-foreground">
                                            {label}
                                        </dt>
                                        <dd className="font-medium">
                                            {value || '—'}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            {detail.clinicalNotes && (
                                <p className="mt-3 border-t border-[var(--rule)] pt-3 text-[13px] text-muted-foreground">
                                    {detail.clinicalNotes}
                                </p>
                            )}
                        </Panel>

                        <Panel
                            title="Penyelidikan Epidemiologi (PE)"
                            aside={
                                detail.pe ? (
                                    <StatusText tone="good">
                                        PE terisi
                                    </StatusText>
                                ) : (
                                    <StatusText tone="warn">
                                        Belum diisi
                                    </StatusText>
                                )
                            }
                        >
                            {detail.pe ? (
                                <LeptoPeSummary pe={detail.pe} />
                            ) : (
                                <p className="text-[13px] text-muted-foreground">
                                    {canPe
                                        ? 'Isi formulir PE 7 bagian untuk kasus ini.'
                                        : 'PE hanya dapat diisi oleh Puskesmas yang ditugaskan (petugas zoonosis).'}
                                </p>
                            )}
                            {canPe && (
                                <div className="mt-3">
                                    <Button asChild size="sm">
                                        <Link href={`/lepto/${detail.id}/pe`}>
                                            <FilePenLine
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            {detail.pe
                                                ? 'Perbarui PE'
                                                : 'Isi Form PE'}
                                        </Link>
                                    </Button>
                                </div>
                            )}
                        </Panel>

                        {detail.hospitalHistory.length > 0 && (
                            <Panel title="Riwayat Klinik/RS yang Merawat">
                                <ul className="space-y-1.5 text-[13px]">
                                    {detail.hospitalHistory.map((h, i) => (
                                        <li key={i}>
                                            <span className="font-medium">
                                                {h.name || '—'}
                                            </span>
                                            {h.address ? ` — ${h.address}` : ''}
                                            {h.admissionDate
                                                ? ` (masuk ${h.admissionDate})`
                                                : ''}
                                        </li>
                                    ))}
                                </ul>
                            </Panel>
                        )}

                        <Panel
                            title="Lampiran Berkas"
                            subtitle="Hasil lab/RDT, foto rontgen paru, surat rujukan, atau dokumentasi PE (PDF/JPG/PNG/WEBP)."
                            padded
                        >
                            <AttachmentDropzone
                                leptoReportId={detail.id}
                                readOnly={!canUpdate}
                                title="Unggah lampiran kasus Leptospirosis"
                                subtitle="Hasil lab/RDT, foto rontgen paru, surat rujukan, atau dokumentasi PE"
                            />
                        </Panel>
                    </div>

                    <div className="space-y-4">
                        <Panel title="Status Kasus">
                            <div className="space-y-2.5 text-[13px]">
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Status
                                    </span>
                                    <StatusText
                                        tone={LEPTO_STATUS_TONE[detail.status]}
                                    >
                                        {LEPTO_STATUS_LABEL[detail.status]}
                                    </StatusText>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Klasifikasi
                                    </span>
                                    <Badge
                                        variant={
                                            detail.caseClass === 'KONFIRMASI'
                                                ? 'destructive'
                                                : 'secondary'
                                        }
                                        className="text-[10.5px]"
                                    >
                                        {
                                            LEPTO_CASE_CLASS_LABEL[
                                                detail.caseClass
                                            ]
                                        }
                                    </Badge>
                                </div>
                                {detail.isKlbAlert && (
                                    <div className="flex items-center justify-between">
                                        <span className="text-muted-foreground">
                                            KLB / Bencana
                                        </span>
                                        <Badge
                                            variant="destructive"
                                            className="text-[10.5px]"
                                        >
                                            YA
                                        </Badge>
                                    </div>
                                )}
                                <div className="flex items-center justify-between">
                                    <span className="text-muted-foreground">
                                        Faskes Pelapor
                                    </span>
                                    <span className="max-w-[160px] truncate text-right">
                                        {detail.sourceFacilityName ??
                                            detail.institutionName ??
                                            '—'}
                                    </span>
                                </div>
                                {detail.assignedPuskesmasName && (
                                    <div className="flex items-center justify-between">
                                        <span className="text-muted-foreground">
                                            Puskesmas
                                        </span>
                                        <span className="max-w-[160px] truncate text-right">
                                            {detail.assignedPuskesmasName}
                                        </span>
                                    </div>
                                )}
                                {detail.rejectionReason && (
                                    <div>
                                        <span className="text-muted-foreground">
                                            Alasan penolakan
                                        </span>
                                        <p className="mt-0.5 rounded-[var(--radius-control)] bg-[var(--pill-negative-bg)] px-2 py-1 text-[12px] text-[var(--pill-negative-ink)]">
                                            {detail.rejectionReason}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </Panel>

                        <Panel title="Riwayat">
                            <ul className="space-y-2 text-[12.5px]">
                                {detail.history.length === 0 && (
                                    <li className="text-muted-foreground">
                                        Belum ada aktivitas.
                                    </li>
                                )}
                                {detail.history.map((h) => (
                                    <li key={h.id}>
                                        <p>{h.description}</p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {h.performedByName ?? 'Sistem'} ·{' '}
                                            {formatDate(h.createdAt)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </div>
                </div>
            </PageContent>
        </PageBody>
    );
}

function LeptoPeSummary({
    pe,
}: {
    pe: NonNullable<Awaited<ReturnType<typeof getLeptoReportDetail>>>['pe'];
}) {
    if (!pe) return null;
    return (
        <div className="space-y-3 text-[13px]">
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                <div>
                    <dt className="text-muted-foreground">Tanggal PE</dt>
                    <dd>{formatDate(pe.peDate)}</dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Petugas</dt>
                    <dd>
                        {pe.officerName}
                        {pe.officerNip ? ` · NIP ${pe.officerNip}` : ''}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">No. Epid</dt>
                    <dd>{pe.noEpid ?? '—'}</dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">
                        Kondisi Lingkungan
                    </dt>
                    <dd>
                        Banjir 2 minggu:{' '}
                        {pe.floodTwoWeeks === 'YA' ? 'Ya' : 'Tidak'}
                        {pe.floodTwoWeeks === 'YA' && pe.floodDurationText
                            ? ` (${pe.floodDurationText})`
                            : ''}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">
                        Penderita Serupa Sekitar
                    </dt>
                    <dd>
                        {pe.neighborsSimilarIllness === 'YA'
                            ? `Ya${pe.neighborsIllnessWhen ? ` (${pe.neighborsIllnessWhen})` : ''}`
                            : 'Tidak'}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">
                        Kontak Spesimen / Serum
                    </dt>
                    <dd>
                        {pe.specimens.length > 0
                            ? `${pe.specimens.length} spesimen tercatat`
                            : '—'}
                    </dd>
                </div>
            </dl>
            {pe.conclusion && (
                <p className="border-t border-[var(--rule)] pt-2 text-muted-foreground">
                    Kesimpulan: {pe.conclusion}
                </p>
            )}
        </div>
    );
}
