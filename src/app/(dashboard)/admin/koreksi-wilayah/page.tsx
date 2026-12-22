import {
    AlertTriangle,
    CheckCircle2,
    Globe2,
    MapPin,
    Search,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import {
    listActivePuskesmasWithCoverageOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import {
    getReassignQueueStats,
    listReassignQueue,
    type ReassignQueueRow,
    type ReassignQueueTab,
} from '@/lib/domain/reports';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';
import { ReassignControl } from './reassign-control';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

const VALID_TABS: ReadonlySet<ReassignQueueTab> = new Set([
    'all',
    'unmapped',
    'rejected',
    'cross_border',
    'archived',
]);

function parseTab(raw: string | undefined): ReassignQueueTab {
    return raw && VALID_TABS.has(raw as ReassignQueueTab)
        ? (raw as ReassignQueueTab)
        : 'all';
}

function ageInDays(createdAt: Date): number {
    const ms = Date.now() - createdAt.getTime();
    return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
}

export default async function KoreksiWilayahPage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        tab?: string;
        q?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requireProgram('DBD', 'ADMIN', 'DINKES');
    if (!actorHasPermission(actor, 'dbd:update')) {
        redirect('/laporan?error=unauthorized');
    }
    const requestedPage = readPage(sp.page);
    const tab = parseTab(sp.tab);
    const q = sp.q?.trim() ?? '';

    const buildHref = (overrides: {
        page?: number;
        tab?: ReassignQueueTab;
        q?: string;
    }) => {
        const nextTab = overrides.tab !== undefined ? overrides.tab : tab;
        const nextQ = overrides.q !== undefined ? overrides.q : q;
        const nextPage =
            overrides.page !== undefined
                ? overrides.page
                : overrides.tab !== undefined || overrides.q !== undefined
                  ? 1
                  : requestedPage;
        const params = new URLSearchParams();
        if (nextTab !== 'all') params.set('tab', nextTab);
        if (nextQ) params.set('q', nextQ);
        if (nextPage > 1) params.set('page', String(nextPage));
        const qs = params.toString();
        return qs ? `/admin/koreksi-wilayah?${qs}` : '/admin/koreksi-wilayah';
    };

    const [queue, stats, puskesmas, kelurahanOptions] = await Promise.all([
        listReassignQueue(actor, {
            tab,
            search: q || undefined,
            page: requestedPage,
            perPage: 25,
        }),
        getReassignQueueStats(),
        listActivePuskesmasWithCoverageOptions(),
        listKelurahanOptions(),
    ]);

    if (queue.wasClamped && queue.total > 0) {
        redirect(buildHref({ page: queue.page }));
    }

    const tabFilters: Array<{
        value: ReassignQueueTab;
        label: string;
        count: number;
    }> = [
        { value: 'all', label: 'Semua Aktif', count: stats.total },
        { value: 'unmapped', label: 'Belum terpetakan', count: stats.unmapped },
        {
            value: 'rejected',
            label: 'Ditolak Puskesmas',
            count: stats.rejected,
        },
        {
            value: 'cross_border',
            label: 'Luar kota / Lintas batas',
            count: stats.crossBorder,
        },
        { value: 'archived', label: 'Diarsipkan', count: stats.archived },
    ];

    const hasActiveFilter = tab !== 'all' || Boolean(q);

    return (
        <PageBody>
            <PageHeader
                title="Koreksi & Lintas Wilayah"
                context="Pusat penugasan ulang laporan belum terpetakan, ditolak Puskesmas, serta disposisi kasus domisili luar kota/kabupaten."
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <AutoFilterForm
                        action="/admin/koreksi-wilayah"
                        className="flex flex-wrap items-center gap-2"
                    >
                        {tab !== 'all' && (
                            <input type="hidden" name="tab" value={tab} />
                        )}
                        <InputGroup className="h-9 w-full sm:w-[280px]">
                            <InputGroupAddon>
                                <Search className="size-4" aria-hidden />
                            </InputGroupAddon>
                            <InputGroupInput
                                type="search"
                                name="q"
                                defaultValue={q}
                                placeholder="Cari no. laporan, kelurahan, kota…"
                                aria-label="Cari antrean koreksi wilayah"
                            />
                        </InputGroup>
                        {hasActiveFilter && (
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/admin/koreksi-wilayah">Reset</Link>
                            </Button>
                        )}
                    </AutoFilterForm>

                    <div
                        role="group"
                        aria-label="Filter kondisi antrean"
                        className="flex flex-wrap items-center gap-1.5"
                    >
                        {tabFilters.map((opt) => {
                            const active = tab === opt.value;
                            return (
                                <Link
                                    key={opt.value}
                                    href={buildHref({ tab: opt.value })}
                                    className={cn(
                                        'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-[12.5px] font-medium transition-colors',
                                        active
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <span>{opt.label}</span>
                                    <span
                                        className={cn(
                                            'font-mono text-[11px] tabular-nums',
                                            active
                                                ? 'text-[var(--accent)]'
                                                : 'text-muted-foreground/80',
                                        )}
                                    >
                                        {formatNumber(opt.count)}
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            </PageHeader>

            <PageContent className="space-y-5">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total antrean"
                        value={stats.total}
                        signal={stats.total > 0 ? 'warn' : 'good'}
                        hint={
                            stats.total > 0
                                ? `${stats.unmapped} belum terpetakan · ${stats.rejected} ditolak`
                                : 'Seluruh laporan sudah tersalurkan'
                        }
                        icon={stats.total > 0 ? AlertTriangle : CheckCircle2}
                    />
                    <Stat
                        label="Lintas batas"
                        value={stats.crossBorder}
                        signal={stats.crossBorder > 0 ? 'warn' : 'good'}
                        hint="Domisili luar wilayah kota"
                        icon={Globe2}
                    />
                    <Stat
                        label="Kelurahan di antrean"
                        value={stats.distinctKelurahan}
                        hint={
                            stats.withoutKelurahan > 0
                                ? `${stats.withoutKelurahan} laporan tanpa kelurahan`
                                : 'Semua laporan punya nama kelurahan'
                        }
                        icon={MapPin}
                    />
                    <Stat
                        label="Puskesmas aktif"
                        value={stats.activePuskesmas}
                        signal={stats.uncoveredPuskesmas > 0 ? 'warn' : 'good'}
                        hint={
                            stats.uncoveredPuskesmas > 0
                                ? `${stats.uncoveredPuskesmas} belum punya cakupan kelurahan`
                                : 'Semua puskesmas aktif punya cakupan'
                        }
                        icon={Stethoscope}
                    />
                </dl>

                {stats.uncoveredPuskesmas > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-2.5 text-[12.5px] text-[var(--pill-warning-ink)]">
                        <span>
                            Ada{' '}
                            <strong className="font-semibold tabular-nums">
                                {stats.uncoveredPuskesmas}
                            </strong>{' '}
                            Puskesmas aktif yang belum memiliki daftar kelurahan
                            binaan sehingga pencocokan otomatis dapat gagal.
                        </span>
                        <Button asChild size="xs" variant="outline">
                            <Link href="/admin/institusi?type=PUSKESMAS">
                                Lengkapi di Master Institusi
                            </Link>
                        </Button>
                    </div>
                )}

                <Panel
                    title={`${formatNumber(queue.total)} laporan${tab !== 'all' ? ` · ${tabFilters.find((t) => t.value === tab)?.label}` : ''}${q ? ` · “${q}”` : ''}`}
                    className={
                        queue.total > 0
                            ? 'border-l-[3px] border-l-[var(--warning)]'
                            : undefined
                    }
                    aside={
                        <div className="flex flex-wrap items-center gap-2">
                            <Button asChild variant="outline" size="sm">
                                <Link href="/admin/institusi">
                                    Atur wilayah institusi
                                </Link>
                            </Button>
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/admin/kelurahan">
                                    Kelola kelurahan
                                </Link>
                            </Button>
                        </div>
                    }
                >
                    <DataTable<ReassignQueueRow>
                        rows={queue.rows}
                        empty={
                            stats.total === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-2">
                                    <span className="grid size-10 place-items-center rounded-full bg-[var(--pill-positive-bg)] text-[var(--positive)]">
                                        <CheckCircle2
                                            className="size-5"
                                            aria-hidden
                                        />
                                    </span>
                                    <p className="text-[13.5px] font-medium text-foreground normal-case">
                                        Antrean bersih
                                    </p>
                                    <p className="max-w-[38ch] text-[12.5px] text-muted-foreground normal-case">
                                        Tidak ada laporan tertahan atau lintas
                                        batas yang menunggu tindakan.
                                    </p>
                                    <Button
                                        asChild
                                        size="xs"
                                        variant="outline"
                                        className="mt-1"
                                    >
                                        <Link href="/admin/institusi">
                                            Lihat cakupan institusi
                                        </Link>
                                    </Button>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center gap-2 py-2">
                                    <p className="text-[13px] text-muted-foreground normal-case">
                                        Tidak ada laporan yang cocok dengan
                                        filter saat ini.
                                    </p>
                                    <Button asChild size="xs" variant="outline">
                                        <Link href="/admin/koreksi-wilayah">
                                            Tampilkan semua antrean
                                        </Link>
                                    </Button>
                                </div>
                            )
                        }
                        caption="Laporan yang perlu koreksi wilayah atau disposisi lintas batas"
                        minWidth={1040}
                        columns={[
                            {
                                key: 'number',
                                header: 'No. laporan',
                                cell: (r) => (
                                    <Link
                                        href={`/laporan/${r.id}`}
                                        className="font-mono text-[13px] font-medium text-[var(--accent)] tabular-nums underline-offset-4 hover:underline"
                                    >
                                        {r.reportNumber}
                                    </Link>
                                ),
                            },
                            {
                                key: 'status',
                                header: 'Kondisi',
                                cell: (r) =>
                                    r.status === 'ARCHIVED_CROSS_BORDER' ? (
                                        <StatusText tone="good">
                                            Diarsipkan Luar Wilayah
                                        </StatusText>
                                    ) : r.status === 'PUSKESMAS_REJECTED' ? (
                                        <StatusText tone="bad">
                                            Ditolak Puskesmas
                                        </StatusText>
                                    ) : r.status === 'CROSS_BORDER_PENDING' ? (
                                        <StatusText tone="warn">
                                            Lintas batas
                                        </StatusText>
                                    ) : (
                                        <StatusText tone="warn">
                                            Belum terpetakan
                                        </StatusText>
                                    ),
                            },
                            {
                                key: 'reporter',
                                header: 'Pelapor',
                                cell: (r) => (
                                    <span
                                        className="block max-w-[180px] truncate text-[12.5px] text-foreground"
                                        title={r.reporterName}
                                    >
                                        {r.reporterName}
                                    </span>
                                ),
                            },
                            {
                                key: 'kel',
                                header: 'Wilayah domisili',
                                cell: (r) => (
                                    <div className="min-w-0">
                                        <p className="font-medium text-foreground">
                                            {r.kelurahan ? (
                                                r.kelurahan
                                            ) : (
                                                <Dash />
                                            )}
                                        </p>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            {[r.kecamatan, r.kota]
                                                .filter(Boolean)
                                                .join(', ') || '—'}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: 'reason',
                                header: 'Alasan / Catatan Disposisi',
                                cell: (r) => {
                                    const text =
                                        r.status === 'ARCHIVED_CROSS_BORDER' &&
                                        r.crossBorderNotes
                                            ? r.crossBorderNotes
                                            : r.unmappedReason;
                                    return (
                                        <p
                                            className="max-w-[260px] text-[12px] leading-snug text-muted-foreground"
                                            title={text}
                                        >
                                            {text}
                                        </p>
                                    );
                                },
                            },
                            {
                                key: 'age',
                                header: 'Masuk / Usia',
                                cell: (r) => {
                                    const days = ageInDays(r.createdAt);
                                    return (
                                        <div className="whitespace-nowrap">
                                            <p className="text-[12.5px] text-muted-foreground tabular-nums">
                                                {formatDate(r.createdAt)}
                                            </p>
                                            <p
                                                className={cn(
                                                    'font-mono text-[11px] tabular-nums',
                                                    days >= 2
                                                        ? 'font-semibold text-rose-600 dark:text-rose-400'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {days === 0
                                                    ? 'Hari ini'
                                                    : `${days} hari`}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'act',
                                header: 'Tindakan',
                                align: 'right',
                                cell: (r) => (
                                    <ReassignControl
                                        reportId={r.id}
                                        reportNumber={r.reportNumber}
                                        status={r.status}
                                        kelurahan={r.kelurahan}
                                        kota={r.kota}
                                        currentDomicile={{
                                            kelurahan: r.kelurahan,
                                            kecamatan: r.kecamatan,
                                            kota: r.kota,
                                            provinsi: r.provinsi,
                                            rt: r.rt,
                                            rw: r.rw,
                                        }}
                                        kelurahanOptions={kelurahanOptions}
                                        options={puskesmas}
                                    />
                                ),
                            },
                        ]}
                    />
                    <Pager
                        info={{
                            page: queue.page,
                            perPage: queue.perPage,
                            total: queue.total,
                        }}
                        buildHref={(p) => buildHref({ page: p })}
                        label="laporan"
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
