import Link from 'next/link';
import { ClockAlert, Radar, RotateCcw, Search } from 'lucide-react';
import { requireActor } from '@/lib/session';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { isReportSlaOverdue, listReports } from '@/lib/domain/reports';
import { needActionStatusesFor } from '@/lib/domain/report-labels';
import { formatNumber } from '@/lib/format';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { ReportTable } from '@/components/reports/report-table';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

/** Copy stays per-role here; the status list itself lives in report-labels.ts. */
const QUEUE: Record<string, { title: string; context: string }> = {
    RUMAH_SAKIT: {
        title: 'Perlu tindakan',
        context: 'Ditolak puskesmas atau dikembalikan Dinas Kesehatan.',
    },
    PUSKESMAS: {
        title: 'Perlu tindakan',
        context:
            'Laporan yang ditugaskan ke puskesmas Anda dan belum ditinjau.',
    },
    DINKES: {
        title: 'Perlu tindakan',
        context: 'Penyelidikan epidemiologi selesai dan menunggu verifikasi.',
    },
    ADMIN: {
        title: 'Perlu tindakan',
        context:
            'Laporan menunggu penugasan, lintas wilayah, atau verifikasi PE.',
    },
};

export default async function PerluActionPage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        search?: string;
        slaOverdueOnly?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requireActor();
    await ensureDatabaseSchema();
    const queue = QUEUE[actor.role] ?? {
        title: 'Perlu tindakan',
        context: 'Laporan yang menunggu tindakan Anda.',
    };
    const statuses = [...needActionStatusesFor(actor.role)];
    const page = readPage(sp.page);
    const search = sp.search?.trim() || undefined;
    const slaOverdueOnly =
        sp.slaOverdueOnly === '1' || sp.slaOverdueOnly === 'true';

    const { rows, perPage, total } = await listReports(actor, {
        statuses,
        search,
        slaOverdueOnly,
        page,
        perPage: 25,
    });

    const overdueInPage = rows.filter((r) => isReportSlaOverdue(r)).length;
    const clusterInPage = rows.filter((r) => Boolean(r.clusterId)).length;

    function buildHref(next: {
        page?: number;
        search?: string;
        slaOverdueOnly?: boolean;
    }) {
        const params = new URLSearchParams();
        if (next.search) params.set('search', next.search);
        if (next.slaOverdueOnly) params.set('slaOverdueOnly', '1');
        if (next.page && next.page > 1) params.set('page', String(next.page));
        const qs = params.toString();
        return qs ? `/laporan/perlu-action?${qs}` : '/laporan/perlu-action';
    }

    return (
        <PageBody>
            <PageHeader
                title={queue.title}
                context={`${queue.context} ${formatNumber(total)} laporan.`}
                action={{
                    href: '/laporan',
                    label: 'Semua Laporan',
                }}
            />
            <PageContent>
                {/* Compact Action Queue Toolbar */}
                <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
                    <form
                        action="/laporan/perlu-action"
                        className="flex flex-1 items-center gap-2"
                    >
                        {slaOverdueOnly && (
                            <input
                                type="hidden"
                                name="slaOverdueOnly"
                                value="1"
                            />
                        )}
                        <div className="relative w-full sm:max-w-xs">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <input
                                type="search"
                                name="search"
                                defaultValue={search ?? ''}
                                placeholder="Cari no. laporan atau kelurahan..."
                                aria-label="Cari antrean perlu tindakan"
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 pr-3 pl-8.5 text-[13px] text-foreground outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)]"
                            />
                        </div>
                        <Button type="submit" size="sm" variant="outline">
                            Cari
                        </Button>
                    </form>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href={buildHref({
                                search,
                                slaOverdueOnly: !slaOverdueOnly,
                            })}
                            className={cn(
                                'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-medium transition-colors',
                                slaOverdueOnly
                                    ? 'border-[var(--negative)]/50 bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                    : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <ClockAlert className="size-3.5" aria-hidden />
                            Lewat SLA ({formatNumber(overdueInPage)})
                        </Link>

                        {clusterInPage > 0 && (
                            <span className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-rose-500/25 bg-rose-50 px-2.5 text-[12px] font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                                <Radar className="size-3.5" aria-hidden />
                                Klaster 100m: {formatNumber(clusterInPage)}
                            </span>
                        )}

                        {(search || slaOverdueOnly) && (
                            <Link
                                href="/laporan/perlu-action"
                                className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[12px] font-medium text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                <RotateCcw className="size-3" aria-hidden />
                                Reset
                            </Link>
                        )}
                    </div>
                </div>

                <Panel
                    title={
                        total === 0
                            ? 'Tidak ada antrian'
                            : `Antrian Tindakan (${formatNumber(total)})`
                    }
                >
                    <ReportTable
                        rows={rows}
                        empty="Tidak ada laporan yang menunggu tindakan saat ini."
                        userRole={actor.role}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        label="laporan"
                        buildHref={(n) =>
                            buildHref({ page: n, search, slaOverdueOnly })
                        }
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
