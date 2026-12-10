import Link from 'next/link';
import { and, asc, eq } from 'drizzle-orm';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, FileDown } from 'lucide-react';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { requireRole } from '@/lib/session';
import { listReportsPE, type PeListFilters } from '@/lib/domain/queries';
import { getWilayahHierarchy } from '@/lib/domain/surveillance-report';
import { canManagePeRow } from '@/lib/domain/report-labels';
import { formatDate } from '@/lib/format';
import { getPuskesmasPeDefaults } from '@/lib/domain/pe';
import {
    buildAutoPeLetterhead,
    resolvePeDocumentMeta,
} from '@/lib/domain/form-contracts';
import { PeOfflineToolbar } from '@/components/pe/pe-offline-toolbar';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { DataTable, Dash } from '@/components/shell/data-table';
import { Pager, readPage } from '@/components/shell/pager-view';
import { StatusText } from '@/components/shell/status-text';
import { PeActionToolbar } from './pe-actions';
import { PeFilterBar } from './pe-filter-bar';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

const PE_STATUS_LABEL: Record<string, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    VERIFIED: 'Terverifikasi',
    REJECTED: 'Ditolak',
};

type PeRow = Awaited<ReturnType<typeof listReportsPE>>['rows'][number];

export default async function PePage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        q?: string;
        kecamatan?: string;
        kelurahan?: string;
        puskesmasId?: string;
        status?: string;
        fogging?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requireRole('ADMIN', 'DINKES', 'PUSKESMAS');
    const isDinkesOrAdmin = actor.role === 'DINKES' || actor.role === 'ADMIN';

    const filters: PeListFilters = {
        q: sp.q?.trim() || undefined,
        kecamatan: sp.kecamatan?.trim() || undefined,
        kelurahan: sp.kelurahan?.trim() || undefined,
        puskesmasId: isDinkesOrAdmin ? sp.puskesmasId?.trim() || undefined : undefined,
        status: sp.status?.trim() || undefined,
        fogging:
            sp.fogging === 'YA' || sp.fogging === 'TIDAK'
                ? sp.fogging
                : undefined,
    };

    const activePuskesmasId =
        actor.role === 'PUSKESMAS'
            ? actor.institutionId
            : filters.puskesmasId ?? null;

    const [
        { rows, page, perPage, total, summary },
        wilayahHierarchy,
        puskesmasOptions,
        activeInstitution,
        peDefaults,
    ] = await Promise.all([
        listReportsPE(actor, readPage(sp.page), undefined, filters),
        getWilayahHierarchy(actor),
        isDinkesOrAdmin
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
        activePuskesmasId
            ? getDb()
                  .select({
                      id: institutions.id,
                      name: institutions.name,
                      city: institutions.city,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, activePuskesmasId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : Promise.resolve(null),
        getPuskesmasPeDefaults(activePuskesmasId),
    ]);

    const autoLetterhead = buildAutoPeLetterhead(
        activeInstitution?.city ?? null,
        activeInstitution?.name ?? null,
    );
    const resolvedDefaults = resolvePeDocumentMeta({
        defaults: peDefaults,
        kota: activeInstitution?.city ?? null,
        puskesmasName: activeInstitution?.name ?? null,
    });

    const hasActiveFilter = Boolean(
        filters.q ||
            filters.kecamatan ||
            filters.kelurahan ||
            filters.puskesmasId ||
            filters.status ||
            filters.fogging,
    );

    const buildPageHref = (n: number) => {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.kecamatan) params.set('kecamatan', filters.kecamatan);
        if (filters.kelurahan) params.set('kelurahan', filters.kelurahan);
        if (filters.puskesmasId) params.set('puskesmasId', filters.puskesmasId);
        if (filters.status) params.set('status', filters.status);
        if (filters.fogging) params.set('fogging', filters.fogging);
        if (n > 1) params.set('page', String(n));
        const qs = params.toString();
        return qs ? `/pe?${qs}` : '/pe';
    };

    return (
        <PageBody>
            <PageHeader
                title="Penyelidikan epidemiologi"
                context="Laporan PE di wilayah kerja Anda."
                aside={
                    <PeOfflineToolbar
                        puskesmasId={activePuskesmasId}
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
                                    ? ''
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
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Laporan PE"
                        value={total}
                        signal="neutral"
                        hint={hasActiveFilter ? 'Sesuai filter aktif' : 'Data tersimpan di sistem'}
                        icon={ClipboardCheck}
                    />
                    <Stat
                        label="Terverifikasi Dinkes"
                        value={summary.verifiedCount}
                        signal="good"
                        hint="Investigasi tuntas"
                        icon={CheckCircle2}
                    />
                    <Stat
                        label="Menunggu Verifikasi"
                        value={summary.pendingCount}
                        signal={summary.pendingCount > 0 ? 'warn' : 'good'}
                        hint={summary.pendingCount > 0 ? 'Perlu tindakan verifikator' : 'Nol antrian verifikasi'}
                        icon={Clock}
                    />
                    <Stat
                        label="Perlu Revisi / Ditolak"
                        value={summary.rejectedCount}
                        signal={summary.rejectedCount > 0 ? 'bad' : 'neutral'}
                        hint={summary.rejectedCount > 0 ? 'Perbaiki temuan lapangan' : 'Nol laporan ditolak'}
                        icon={AlertTriangle}
                    />
                </StatRow>

                <PeFilterBar
                    filters={filters}
                    kelurahanOptions={wilayahHierarchy.kelurahanList}
                    puskesmasOptions={puskesmasOptions}
                    showPuskesmasFilter={isDinkesOrAdmin}
                />

                <Panel title={`${total} laporan PE`}>
                    <DataTable<PeRow>
                        rows={rows}
                        compact
                        minWidth={680}
                        empty={
                            hasActiveFilter
                                ? 'Tidak ada laporan PE yang cocok dengan filter wilayah/status saat ini.'
                                : 'Belum ada laporan PE di wilayah Anda.'
                        }
                        caption="Daftar laporan penyelidikan epidemiologi"
                        columns={[
                            {
                                key: 'report',
                                header: 'Laporan RS',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <Link
                                        href={`/laporan/${r.reportRSId}`}
                                        className="font-mono text-[13px] font-medium whitespace-nowrap text-[var(--accent)] underline-offset-4 hover:underline"
                                    >
                                        {r.reportNumber}
                                    </Link>
                                ),
                            },
                            {
                                key: 'date',
                                header: 'Tgl PE',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <span className="whitespace-nowrap text-muted-foreground">
                                        {formatDate(r.peDate)}
                                    </span>
                                ),
                            },
                            {
                                key: 'officer',
                                header: 'Petugas & Wilayah',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="max-w-[120px]">
                                        <div className="truncate font-medium text-foreground">
                                            {r.officerName}
                                        </div>
                                        {(r.kelurahan || r.kecamatan) && (
                                            <div className="truncate text-[11px] text-muted-foreground">
                                                {[
                                                    r.kelurahan ? `Kel. ${r.kelurahan}` : null,
                                                    r.kecamatan ? `Kec. ${r.kecamatan}` : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ')}
                                            </div>
                                        )}
                                        {r.institutionName && (
                                            <div className="truncate text-[10.5px] text-muted-foreground/80">
                                                {r.institutionName}
                                            </div>
                                        )}
                                    </div>
                                ),
                            },
                            {
                                key: 'abj',
                                header: 'ABJ',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => {
                                    if (!r.abj) return <Dash />;
                                    const val = Number(r.abj);
                                    return (
                                        <span
                                            className={`font-mono text-[12.5px] font-semibold whitespace-nowrap tabular-nums ${
                                                val >= 95 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                                            }`}
                                        >
                                            {val.toFixed(1)}%
                                        </span>
                                    );
                                },
                            },
                            {
                                key: 'hici',
                                header: 'HI / CI',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                sortBy: (r) => (r.houseIndex ? Number(r.houseIndex) : null),
                                cell: (r) => {
                                    if (r.houseIndex === null && r.containerIndex === null) {
                                        return <Dash />;
                                    }
                                    const hiStr =
                                        r.houseIndex !== null
                                            ? Number(r.houseIndex).toFixed(2)
                                            : '-';
                                    const ciStr =
                                        r.containerIndex !== null
                                            ? Number(r.containerIndex).toFixed(2)
                                            : '-';
                                    return (
                                        <span className="font-mono text-[12px] whitespace-nowrap tabular-nums text-muted-foreground">
                                            {hiStr} / {ciStr}
                                        </span>
                                    );
                                },
                            },
                            {
                                key: 'risk',
                                header: 'Fogging',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <span
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                            r.foggingRecommended
                                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                                        }`}
                                    >
                                        {r.foggingRecommended ? 'Positif Fogging' : 'Bebas Jentik'}
                                    </span>
                                ),
                            },
                            {
                                key: 'status',
                                header: 'Status',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <StatusText
                                        tone={
                                            r.status === 'VERIFIED'
                                                ? 'good'
                                                : r.status === 'REJECTED'
                                                  ? 'bad'
                                                  : r.status === 'SUBMITTED'
                                                    ? 'warn'
                                                    : 'neutral'
                                        }
                                    >
                                        {PE_STATUS_LABEL[r.status] ?? r.status}
                                    </StatusText>
                                ),
                            },
                            {
                                key: 'export',
                                header: 'Export',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                                        <a
                                            href={`/api/pdf/pe-lengkap/${r.reportRSId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Unduh Form PE Lengkap (PDF)"
                                            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] font-medium whitespace-nowrap text-foreground transition-colors hover:bg-[var(--raised)]"
                                        >
                                            <FileDown className="size-3 shrink-0 text-[var(--accent)]" aria-hidden />
                                            PDF
                                        </a>
                                        <a
                                            href={`/api/export/pe/${r.reportRSId}/excel`}
                                            download
                                            title="Unduh Data PE (Excel)"
                                            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] font-medium whitespace-nowrap text-foreground transition-colors hover:bg-[var(--raised)]"
                                        >
                                            <FileDown className="size-3 shrink-0" aria-hidden />
                                            Excel
                                        </a>
                                    </div>
                                ),
                            },
                            {
                                key: 'actions',
                                header: 'Aksi',
                                align: 'right',
                                className: 'px-2 first:pl-3.5 last:pr-3.5',
                                cell: (r) => (
                                    <div className="flex items-center justify-end">
                                        <PeActionToolbar
                                            peId={r.id}
                                            reportNumber={r.reportNumber}
                                            showDetail={true}
                                            compactLabels={true}
                                            canManage={canManagePeRow({
                                                actorRole: actor.role,
                                                actorInstitutionId:
                                                    actor.institutionId,
                                                peInstitutionId: r.institutionId,
                                                peStatus: r.status,
                                                reportStatus: r.reportStatus,
                                            })}
                                        />
                                    </div>
                                ),
                            },
                        ]}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        label="laporan"
                        buildHref={buildPageHref}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
