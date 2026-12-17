import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import {
    CONTAINER_TYPE_LABEL,
    type ContainerTypeKey,
} from '@/lib/abj-calculator';
import { getAbjSurveyDetail } from '@/lib/domain/abj';
import {
    ABJ_BUILDING_TYPE_LABEL,
    ABJ_CATEGORY_LABEL,
    ABJ_INPUT_MODE_LABEL,
    ABJ_STATUS_LABEL,
    ABJ_STATUS_TONE,
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
    canManageAbjSurveyRow,
    canSubmitAbjSurveyRow,
    canVerifyAbjSurvey,
    formatAbjLocationDetail,
    isNonResidentialCategory,
} from '@/lib/domain/abj-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requirePermission } from '@/lib/session';
import { DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { AbjDetailActions } from './abj-detail-actions';

export const instant = false;

export default async function AbjSurveyDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requirePermission(
        'abj:view',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    );
    const { id } = await params;

    const survey = await getAbjSurveyDetail(actor, id);
    if (!survey) notFound();

    const canUpdateAbj = actorHasPermission(actor, 'abj:update');
    const canEdit =
        canUpdateAbj &&
        canManageAbjSurveyRow({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            surveyInstitutionId: survey.institutionId,
            status: survey.status,
        });
    const canSubmit =
        canUpdateAbj &&
        canSubmitAbjSurveyRow({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            surveyInstitutionId: survey.institutionId,
            status: survey.status,
        });
    const canVerify = canUpdateAbj && canVerifyAbjSurvey(actor.role);
    const isNonRes = isNonResidentialCategory(survey.category);
    const locationDetail = formatAbjLocationDetail(survey);

    const breakdownEntries = Object.entries(
        survey.containerBreakdown ?? {},
    ).filter(([, v]) => v && (v.inspected > 0 || v.positive > 0));

    return (
        <PageBody>
            <PageHeader
                title={`Survei ABJ ${survey.surveyNumber}`}
                context={`${isNonRes && survey.locationName ? `${survey.locationName} · ` : ''}Kel. ${survey.kelurahanName}, Kec. ${survey.kecamatan}${!isNonRes && (survey.rw || survey.rt) ? ` (RW ${survey.rw ?? '-'} / RT ${survey.rt ?? '-'})` : ''} · ${formatDate(survey.surveyDate)}`}
                aside={
                    <div className="flex items-center gap-2">
                        <StatusText tone={ABJ_STATUS_TONE[survey.status]}>
                            {ABJ_STATUS_LABEL[survey.status]}
                        </StatusText>
                        <StatusText tone={ABJ_ZONE_TONE[survey.abjZone]}>
                            {ABJ_ZONE_LABEL[survey.abjZone]}
                        </StatusText>
                        <Button asChild variant="ghost" size="sm">
                            <Link href="/abj">
                                <ArrowLeft className="size-3.5" />
                                Kembali
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent className="space-y-6">
                {survey.status === 'REJECTED' && survey.verificationNotes ? (
                    <div className="surface border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--pill-negative-ink)]">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                            <div>
                                <p className="font-semibold">
                                    Catatan Revisi Dinas Kesehatan:
                                </p>
                                <p className="mt-0.5">
                                    {survey.verificationNotes}
                                </p>
                            </div>
                        </div>
                    </div>
                ) : null}

                <AbjDetailActions
                    id={survey.id}
                    surveyNumber={survey.surveyNumber}
                    status={survey.status}
                    canEdit={canEdit}
                    canSubmit={canSubmit}
                    canVerify={canVerify}
                />

                <StatRow>
                    <Stat
                        label="Angka Bebas Jentik (ABJ)"
                        value={`${survey.abj.toFixed(1)}%`}
                        signal={ABJ_ZONE_TONE[survey.abjZone]}
                        hint={`${formatNumber(survey.housesFree)} bebas / ${formatNumber(survey.housesInspected)} rumah`}
                    />
                    <Stat
                        label="House Index (HI)"
                        value={`${survey.houseIndex.toFixed(1)}%`}
                        signal={survey.houseIndex >= 5 ? 'bad' : 'good'}
                        hint={`${formatNumber(survey.housesPositive)} rumah positif jentik`}
                    />
                    <Stat
                        label="Container Index (CI)"
                        value={`${survey.containerIndex.toFixed(1)}%`}
                        hint={`${formatNumber(survey.containersPositive)}/${formatNumber(survey.containersInspected)} wadah positif`}
                    />
                    <Stat
                        label="Breteau Index (BI)"
                        value={survey.breteauIndex.toFixed(1)}
                        unit="/ 100 rumah"
                        hint={`Dalam: ${survey.containersInsidePositive}/${survey.containersInsideInspected} · Luar: ${survey.containersOutsidePositive}/${survey.containersOutsideInspected}`}
                    />
                </StatRow>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <Panel title="Informasi Pelaksanaan" padded>
                        <dl className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
                            <div>
                                <dt className="text-muted-foreground">
                                    Institusi Pelapor
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {survey.institutionName}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Petugas / Koordinator
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {survey.officerName}
                                    {survey.jumantikCount > 0
                                        ? ` (${survey.jumantikCount} jumantik)`
                                        : ''}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Kategori Kegiatan
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {ABJ_CATEGORY_LABEL[survey.category]}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    {isNonRes
                                        ? 'Nama Tempat & Sub-Jenis'
                                        : 'Cakupan RW / RT'}
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {locationDetail}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Mode Pencatatan
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {ABJ_INPUT_MODE_LABEL[survey.inputMode]}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Intervensi PSN 3M+
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {survey.psnDone ? 'Dilaksanakan' : 'Tidak'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Larvasidasi / Abate
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {survey.abateDistributed
                                        ? `Ya (${survey.abateGram} gram)`
                                        : 'Tidak'}
                                </dd>
                            </div>
                            {survey.verifiedByName ? (
                                <div className="sm:col-span-2">
                                    <dt className="text-muted-foreground">
                                        Diverifikasi Oleh
                                    </dt>
                                    <dd className="font-medium text-foreground">
                                        {survey.verifiedByName}
                                        {survey.verifiedAt
                                            ? ` · ${formatDate(survey.verifiedAt)}`
                                            : ''}
                                    </dd>
                                </div>
                            ) : null}
                            {survey.notes ? (
                                <div className="sm:col-span-2">
                                    <dt className="text-muted-foreground">
                                        Catatan Lapangan
                                    </dt>
                                    <dd className="mt-0.5 whitespace-pre-wrap text-foreground">
                                        {survey.notes}
                                    </dd>
                                </div>
                            ) : null}
                        </dl>
                    </Panel>

                    <Panel
                        title="Rincian Jenis Wadah / TPA"
                        subtitle="Distribusi pemeriksaan per jenis tempat penampungan air"
                    >
                        {breakdownEntries.length > 0 ? (
                            <DataTable
                                rows={breakdownEntries.map(([k, val]) => {
                                    const inspected = val?.inspected ?? 0;
                                    const positive = val?.positive ?? 0;
                                    const rate =
                                        inspected > 0
                                            ? (positive / inspected) * 100
                                            : 0;
                                    return {
                                        id: k,
                                        label:
                                            CONTAINER_TYPE_LABEL[
                                                k as ContainerTypeKey
                                            ] ?? k,
                                        inspected,
                                        positive,
                                        rate,
                                    };
                                })}
                                borderless
                                compact
                                minWidth={420}
                                empty="Tidak ada rincian jenis TPA dicatat pada survei ini."
                                columns={[
                                    {
                                        key: 'label',
                                        header: 'Jenis TPA',
                                        className:
                                            'font-medium text-foreground',
                                        sortBy: (r) => r.label,
                                        cell: (r) => r.label,
                                    },
                                    {
                                        key: 'inspected',
                                        header: 'Diperiksa',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (r) => r.inspected,
                                        cell: (r) => r.inspected,
                                    },
                                    {
                                        key: 'positive',
                                        header: 'Positif',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (r) => r.positive,
                                        cell: (r) => r.positive,
                                    },
                                    {
                                        key: 'rate',
                                        header: 'Rate %',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (r) => r.rate,
                                        cell: (r) => `${r.rate.toFixed(1)}%`,
                                    },
                                ]}
                            />
                        ) : (
                            <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">
                                Tidak ada rincian jenis TPA dicatat pada survei
                                ini.
                            </p>
                        )}
                    </Panel>
                </div>

                {survey.premises.length > 0 ? (
                    <Panel
                        title={`Daftar Pemeriksaan Per Rumah / Bangunan (${survey.premises.length})`}
                        subtitle="Rincian pemeriksaan lapangan pada mode Detail"
                    >
                        <DataTable
                            rows={survey.premises}
                            borderless
                            compact
                            searchable={survey.premises.length > 10}
                            searchPlaceholder="Cari nama, jenis, alamat…"
                            minWidth={760}
                            empty="Tidak ada pemeriksaan per rumah/bangunan."
                            columns={[
                                {
                                    key: 'seq',
                                    header: 'No',
                                    className: 'num font-mono',
                                    sortBy: (p) => p.sequenceNumber,
                                    cell: (p) => p.sequenceNumber,
                                },
                                {
                                    key: 'name',
                                    header: isNonRes
                                        ? 'Nama Tempat / Gedung'
                                        : 'Nama KK / Bangunan',
                                    className: 'font-medium text-foreground',
                                    sortBy: (p) => p.ownerOrPlaceName,
                                    cell: (p) => p.ownerOrPlaceName,
                                },
                                {
                                    key: 'type',
                                    header: 'Jenis',
                                    className: 'text-muted-foreground',
                                    sortBy: (p) =>
                                        ABJ_BUILDING_TYPE_LABEL[p.buildingType],
                                    cell: (p) =>
                                        ABJ_BUILDING_TYPE_LABEL[p.buildingType],
                                },
                                {
                                    key: 'address',
                                    header: isNonRes
                                        ? 'Alamat / Area Gedung'
                                        : 'RW/RT & Alamat',
                                    className: 'text-muted-foreground',
                                    cell: (p) => {
                                        const rtrw =
                                            !isNonRes && (p.rw || p.rt)
                                                ? `RW ${p.rw ?? '-'}/RT ${p.rt ?? '-'}`
                                                : '';
                                        if (p.addressDetail) {
                                            return `${rtrw ? `${rtrw} · ` : ''}${p.addressDetail}`;
                                        }
                                        return rtrw || '—';
                                    },
                                },
                                {
                                    key: 'inside',
                                    header: 'Dalam (+/Tot)',
                                    align: 'right',
                                    className: 'font-mono',
                                    sortBy: (p) => p.insideContainersPositive,
                                    cell: (p) =>
                                        `${p.insideContainersPositive}/${p.insideContainersInspected}`,
                                },
                                {
                                    key: 'outside',
                                    header: 'Luar (+/Tot)',
                                    align: 'right',
                                    className: 'font-mono',
                                    sortBy: (p) => p.outsideContainersPositive,
                                    cell: (p) =>
                                        `${p.outsideContainersPositive}/${p.outsideContainersInspected}`,
                                },
                                {
                                    key: 'abate',
                                    header: 'Abate',
                                    sortBy: (p) => (p.abateGiven ? 1 : 0),
                                    cell: (p) =>
                                        p.abateGiven ? 'Ya' : 'Tidak',
                                },
                                {
                                    key: 'result',
                                    header: 'Hasil',
                                    sortBy: (p) => (p.isPositive ? 1 : 0),
                                    cell: (p) => (
                                        <StatusText
                                            tone={
                                                p.isPositive ? 'bad' : 'good'
                                            }
                                        >
                                            {p.isPositive
                                                ? 'Positif (+)'
                                                : 'Bebas (-)'}
                                        </StatusText>
                                    ),
                                },
                            ]}
                        />
                    </Panel>
                ) : null}
            </PageContent>
        </PageBody>
    );
}
