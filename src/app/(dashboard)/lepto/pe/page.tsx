import {
    ArrowRight,
    CheckCircle2,
    ChevronDown,
    ClipboardCheck,
    Clock,
    Compass,
    FileDown,
    FilePenLine,
    FilePlus2,
    FileText,
    RotateCcw,
    Search,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    Empty,
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import {
    getLeptoPeSummary,
    listLeptoPeRecords,
    listLeptoPeTasks,
    listLeptoPendingVerifications,
} from '@/lib/domain/lepto';
import {
    canManageLeptoPe,
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASS_TONE,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    LEPTO_STATUSES,
} from '@/lib/domain/lepto-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';
import { LeptoPeVerifyControl } from './lepto-pe-verify-control';

export const instant = false;

type LeptoPeTab = 'riwayat' | 'tugas' | 'verifikasi';

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

function RiskTag({
    tone,
    children,
}: {
    tone: 'warn' | 'info' | 'bad';
    children: React.ReactNode;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none font-medium',
                tone === 'bad'
                    ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                    : tone === 'warn'
                      ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                      : 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
            )}
        >
            {children}
        </span>
    );
}

function PeWorkflowGuide({ role }: { role: string }) {
    const steps = [
        {
            num: '1',
            title: 'Tinjau & Terima Kasus',
            desc:
                role === 'PUSKESMAS'
                    ? 'Buka tab Tugas PE Aktif lalu terima disposisi kasus dari RS atau Poli.'
                    : 'Kasus baru dari RS/Poli masuk ke antrean Puskesmas sesuai domisili pasien.',
        },
        {
            num: '2',
            title: 'Kunjungan Lapangan & Isi Form PE',
            desc: 'Wawancarai faktor risiko 2 minggu terakhir (banjir, tikus, luka, higiene) dan susun kesimpulan. Form sudah terpandu 4 langkah.',
        },
        {
            num: '3',
            title: 'Verifikasi Dinkes & Cetak PDF',
            desc:
                role === 'DINKES' || role === 'ADMIN'
                    ? 'Periksa temuan di tab Verifikasi PE lalu putuskan Verifikasi, Tutup, atau Kembalikan.'
                    : 'Setelah Dinkes memverifikasi hasil PE, dokumen PDF PE resmi siap diunduh.',
        },
    ];

    return (
        <details className="surface group overflow-hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-medium text-foreground select-none hover:bg-[var(--raised)]/30">
                <span className="flex items-center gap-2">
                    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[var(--active)] text-[var(--accent)]">
                        <Compass className="size-3.5" aria-hidden />
                    </span>
                    Panduan Alur PE Leptospirosis (3 Langkah)
                </span>
                <ChevronDown
                    className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
                    aria-hidden
                />
            </summary>
            <div className="grid gap-3 border-t border-[var(--rule)] bg-[var(--ground)]/35 p-4 md:grid-cols-3">
                {steps.map((s) => (
                    <div
                        key={s.num}
                        className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--active)] font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                            {s.num}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                            <p className="text-[12.5px] font-semibold text-foreground">
                                {s.title}
                            </p>
                            <p className="text-[12px] leading-relaxed text-muted-foreground">
                                {s.desc}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </details>
    );
}

export default async function LeptoPeHubPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        q?: string;
        status?: string;
        page?: string;
        error?: string;
    }>;
}) {
    const actor = await requireProgram(
        'LEPTO',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const sp = await searchParams;
    const canUpdate = actorHasPermission(actor, 'lepto:update');
    const canCreate = actorHasPermission(actor, 'lepto:create');
    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');

    const allowedTabs: Array<{ key: LeptoPeTab; label: string }> =
        actor.role === 'PUSKESMAS'
            ? [
                  { key: 'riwayat', label: 'Riwayat PE' },
                  { key: 'tugas', label: 'Tugas PE Aktif' },
              ]
            : actor.role === 'DINKES'
              ? [
                    { key: 'riwayat', label: 'Monitoring PE' },
                    ...(canUpdate
                        ? [
                              {
                                  key: 'verifikasi' as const,
                                  label: 'Verifikasi PE',
                              },
                          ]
                        : []),
                ]
              : [
                    { key: 'riwayat', label: 'Laporan PE' },
                    { key: 'tugas', label: 'Tugas PE Aktif' },
                    ...(canUpdate
                        ? [
                              {
                                  key: 'verifikasi' as const,
                                  label: 'Verifikasi PE',
                              },
                          ]
                        : []),
                ];

    const requestedTab = sp.tab as LeptoPeTab | undefined;
    const activeTab: LeptoPeTab =
        requestedTab && allowedTabs.some((t) => t.key === requestedTab)
            ? requestedTab
            : 'riwayat';
    const pageNum = readPage(sp.page);

    const summary = await getLeptoPeSummary(actor);

    const panelTabBar = (
        <div
            role="tablist"
            aria-label="Filter tampilan PE Leptospirosis"
            className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] px-4"
        >
            {allowedTabs.map((t) => {
                const isActive = activeTab === t.key;
                const href =
                    t.key === 'riwayat' ? '/lepto/pe' : `/lepto/pe?tab=${t.key}`;
                const badgeCount =
                    t.key === 'tugas'
                        ? summary.activeTasksCount
                        : t.key === 'verifikasi'
                          ? summary.pendingVerificationCount
                          : summary.totalPe;
                return (
                    <Link
                        key={t.key}
                        href={href}
                        role="tab"
                        aria-selected={isActive}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                            '-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 px-3 text-[12.5px] font-medium transition-colors',
                            isActive
                                ? 'border-[var(--accent)] text-foreground'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {t.label}
                        <span
                            className={cn(
                                'rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums',
                                isActive
                                    ? 'bg-[var(--active)] font-semibold text-[var(--accent)]'
                                    : 'bg-[var(--raised)] text-muted-foreground',
                            )}
                        >
                            {formatNumber(badgeCount)}
                        </span>
                    </Link>
                );
            })}
        </div>
    );

    const headerAside = canCreate ? (
        <Button asChild size="sm">
            <Link href="/lepto/baru">
                <FilePlus2 className="size-3.5" aria-hidden />
                Lapor Lepto Baru
            </Link>
        </Button>
    ) : undefined;

    const kpiStrip = (
        <StatRow className="grid-cols-2 lg:grid-cols-4">
            <Stat
                label="Total PE Terisi"
                value={summary.totalPe}
                icon={ClipboardCheck}
                hint="Formulir PE tersimpan"
            />
            <Stat
                label="Terverifikasi Dinkes"
                value={summary.verifiedCount}
                icon={CheckCircle2}
                signal="good"
                hint="PE selesai & tervalidasi"
            />
            <Stat
                label="Menunggu Verifikasi"
                value={summary.pendingVerificationCount}
                icon={Clock}
                signal={summary.pendingVerificationCount > 0 ? 'warn' : 'good'}
                hint={
                    summary.pendingVerificationCount > 0
                        ? 'Perlu keputusan Dinkes'
                        : 'Tidak ada antrean'
                }
            />
            <Stat
                label="Tugas PE Aktif"
                value={summary.activeTasksCount}
                icon={Stethoscope}
                signal={summary.activeTasksCount > 0 ? 'warn' : 'neutral'}
                hint="Kasus menunggu PE"
            />
        </StatRow>
    );

    if (activeTab === 'tugas') {
        const { rows, page, perPage, total } = await listLeptoPeTasks(
            actor,
            pageNum,
            25,
        );
        return (
            <PageBody>
                <PageHeader
                    title="Penyelidikan Epidemiologi Leptospirosis"
                    context={`${formatNumber(summary.activeTasksCount)} tugas aktif · ${formatNumber(summary.totalPe)} PE terisi · ${formatNumber(summary.pendingVerificationCount)} menunggu verifikasi`}
                    aside={headerAside}
                />
                <PageContent className="space-y-4">
                    <AccessDeniedBanner code={sp.error} />
                    <PeWorkflowGuide role={actor.role} />
                    {kpiStrip}
                    <Panel>
                        {panelTabBar}
                        {total === 0 ? (
                            <div className="p-8">
                                <Empty>
                                    Belum ada tugas PE Leptospirosis aktif saat
                                    ini.
                                </Empty>
                            </div>
                        ) : (
                            <>
                                <DataTable
                                    rows={rows}
                                    minWidth={880}
                                    empty="Belum ada tugas PE aktif."
                                    caption="Tugas penyelidikan epidemiologi Leptospirosis"
                                    columns={[
                                        {
                                            key: 'pasien',
                                            header: 'Pasien',
                                            cell: (r) => (
                                                <div className="space-y-0.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Link
                                                            href={`/lepto/${r.id}`}
                                                            className="text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                        >
                                                            {r.patientName}
                                                        </Link>
                                                        {r.isKlbAlert && (
                                                            <RiskTag tone="bad">
                                                                KLB
                                                            </RiskTag>
                                                        )}
                                                    </div>
                                                    <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                        {r.reportNumber}
                                                    </p>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'wilayah',
                                            header: 'Wilayah & Puskesmas',
                                            cell: (r) => (
                                                <div className="space-y-0.5">
                                                    <p className="text-[12.5px] font-medium">
                                                        {r.kelurahan ?? (
                                                            <Dash />
                                                        )}
                                                    </p>
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        {r.assignedPuskesmasName ??
                                                            r.kecamatan ??
                                                            '—'}
                                                    </p>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'onset',
                                            header: 'Mulai Sakit',
                                            cell: (r) => (
                                                <span className="font-mono text-[12px] tabular-nums">
                                                    {formatDate(r.onsetDate)}
                                                </span>
                                            ),
                                        },
                                        {
                                            key: 'outcome',
                                            header: 'Keadaan',
                                            cell: (r) => (
                                                <StatusText
                                                    tone={
                                                        LEPTO_OUTCOME_TONE[
                                                            r.outcome
                                                        ]
                                                    }
                                                >
                                                    {
                                                        LEPTO_OUTCOME_LABEL[
                                                            r.outcome
                                                        ]
                                                    }
                                                </StatusText>
                                            ),
                                        },
                                        {
                                            key: 'status',
                                            header: 'Status',
                                            cell: (r) => (
                                                <StatusText
                                                    tone={
                                                        LEPTO_STATUS_TONE[
                                                            r.status
                                                        ]
                                                    }
                                                >
                                                    {LEPTO_STATUS_LABEL[
                                                        r.status
                                                    ] ?? r.status}
                                                </StatusText>
                                            ),
                                        },
                                        {
                                            key: 'aksi',
                                            header: 'Aksi',
                                            align: 'right',
                                            cell: (r) => (
                                                <div className="flex justify-end gap-1.5">
                                                    {r.status !== 'ASSIGNED' &&
                                                    canUpdate ? (
                                                        <Button
                                                            asChild
                                                            size="xs"
                                                        >
                                                            <Link
                                                                href={`/lepto/${r.id}/pe`}
                                                            >
                                                                <FilePenLine
                                                                    className="size-3"
                                                                    aria-hidden
                                                                />
                                                                {r.hasPe
                                                                    ? 'Perbarui PE'
                                                                    : 'Isi Form PE'}
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            asChild
                                                            size="xs"
                                                            variant="outline"
                                                        >
                                                            <Link
                                                                href={`/lepto/${r.id}`}
                                                            >
                                                                {r.status ===
                                                                'ASSIGNED'
                                                                    ? 'Tinjau & Terima'
                                                                    : 'Detail'}
                                                                <ArrowRight
                                                                    className="size-3"
                                                                    aria-hidden
                                                                />
                                                            </Link>
                                                        </Button>
                                                    )}
                                                </div>
                                            ),
                                        },
                                    ]}
                                />
                                <Pager
                                    info={{ page, perPage, total }}
                                    label="tugas"
                                    buildHref={(n) =>
                                        n > 1
                                            ? `/lepto/pe?tab=tugas&page=${n}`
                                            : '/lepto/pe?tab=tugas'
                                    }
                                />
                            </>
                        )}
                    </Panel>
                </PageContent>
            </PageBody>
        );
    }

    if (activeTab === 'verifikasi') {
        const { rows, page, perPage, total } =
            await listLeptoPendingVerifications(actor, pageNum, 25);
        return (
            <PageBody>
                <PageHeader
                    title="Penyelidikan Epidemiologi Leptospirosis"
                    context={`${formatNumber(total)} hasil PE menunggu keputusan verifikasi Dinkes`}
                    aside={headerAside}
                />
                <PageContent className="space-y-4">
                    <AccessDeniedBanner code={sp.error} />
                    <PeWorkflowGuide role={actor.role} />
                    {kpiStrip}
                    <Panel>
                        {panelTabBar}
                        {total === 0 ? (
                            <div className="p-8">
                                <Empty>
                                    Tidak ada hasil PE Leptospirosis yang
                                    menunggu verifikasi saat ini.
                                </Empty>
                            </div>
                        ) : (
                            <>
                                <DataTable
                                    rows={rows}
                                    minWidth={980}
                                    empty="Tidak ada antrean verifikasi PE."
                                    caption="Antrean verifikasi hasil PE Leptospirosis"
                                    columns={[
                                        {
                                            key: 'pasien',
                                            header: 'Pasien',
                                            cell: (r) => (
                                                <div className="space-y-0.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Link
                                                            href={`/lepto/${r.id}`}
                                                            className="text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                        >
                                                            {r.patientName}
                                                        </Link>
                                                        {r.isKlbAlert && (
                                                            <RiskTag tone="bad">
                                                                KLB
                                                            </RiskTag>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                            {r.reportNumber}
                                                        </span>
                                                        <StatusText
                                                            tone={
                                                                LEPTO_CASE_CLASS_TONE[
                                                                    r.caseClass
                                                                ]
                                                            }
                                                        >
                                                            {
                                                                LEPTO_CASE_CLASS_LABEL[
                                                                    r.caseClass
                                                                ]
                                                            }
                                                        </StatusText>
                                                    </div>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'wilayah',
                                            header: 'Wilayah & Puskesmas',
                                            cell: (r) => (
                                                <div className="space-y-0.5">
                                                    <p className="text-[12.5px] font-medium">
                                                        {r.kelurahan ?? (
                                                            <Dash />
                                                        )}
                                                    </p>
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        {r.puskesmasName ?? '—'}
                                                    </p>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'pe',
                                            header: 'Petugas & Tgl PE',
                                            cell: (r) => (
                                                <div className="space-y-0.5">
                                                    <p className="text-[12.5px] font-medium">
                                                        {r.officerName ?? '—'}
                                                    </p>
                                                    <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                        {r.peDate
                                                            ? formatDate(
                                                                  r.peDate,
                                                              )
                                                            : '—'}
                                                    </p>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'faktor',
                                            header: 'Ringkasan PE',
                                            cell: (r) => (
                                                <div className="space-y-1 text-[11.5px]">
                                                    <div className="flex flex-wrap gap-1">
                                                        {r.floodTwoWeeks ===
                                                            'YA' && (
                                                            <RiskTag tone="warn">
                                                                Riwayat Banjir
                                                            </RiskTag>
                                                        )}
                                                        {r.ratsAtHome ===
                                                            'YA' && (
                                                            <RiskTag tone="warn">
                                                                Tikus di Rumah
                                                            </RiskTag>
                                                        )}
                                                        {r.specimensCount >
                                                            0 && (
                                                            <RiskTag tone="info">
                                                                {
                                                                    r.specimensCount
                                                                }{' '}
                                                                Spesimen
                                                            </RiskTag>
                                                        )}
                                                    </div>
                                                    {r.conclusion && (
                                                        <p className="line-clamp-1 max-w-[240px] text-muted-foreground">
                                                            {r.conclusion}
                                                        </p>
                                                    )}
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'doc',
                                            header: 'Dokumen',
                                            cell: (r) =>
                                                canExport && r.peId ? (
                                                    <Button
                                                        asChild
                                                        variant="ghost"
                                                        size="xs"
                                                    >
                                                        <a
                                                            href={`/api/pdf/lepto/${r.id}?kind=pe`}
                                                        >
                                                            <FileDown
                                                                className="size-3"
                                                                aria-hidden
                                                            />
                                                            PDF PE
                                                        </a>
                                                    </Button>
                                                ) : (
                                                    <Dash />
                                                ),
                                        },
                                        {
                                            key: 'aksi',
                                            header: 'Keputusan',
                                            align: 'right',
                                            cell: (r) => (
                                                <LeptoPeVerifyControl
                                                    reportId={r.id}
                                                    reportNumber={
                                                        r.reportNumber
                                                    }
                                                />
                                            ),
                                        },
                                    ]}
                                />
                                <Pager
                                    info={{ page, perPage, total }}
                                    label="antrean"
                                    buildHref={(n) =>
                                        n > 1
                                            ? `/lepto/pe?tab=verifikasi&page=${n}`
                                            : '/lepto/pe?tab=verifikasi'
                                    }
                                />
                            </>
                        )}
                    </Panel>
                </PageContent>
            </PageBody>
        );
    }

    const { rows, page, perPage, total } = await listLeptoPeRecords(actor, {
        q: sp.q,
        status: sp.status,
        page: pageNum,
        perPage: 25,
    });
    const hasFilters = Boolean(sp.q?.trim() || sp.status);

    return (
        <PageBody>
            <PageHeader
                title="Penyelidikan Epidemiologi Leptospirosis"
                context={`${formatNumber(summary.totalPe)} PE terisi · ${formatNumber(summary.activeTasksCount)} tugas aktif · ${formatNumber(summary.pendingVerificationCount)} menunggu verifikasi`}
                aside={headerAside}
            />
            <PageContent className="space-y-4">
                <AccessDeniedBanner code={sp.error} />
                <PeWorkflowGuide role={actor.role} />
                {kpiStrip}
                <Panel>
                    {panelTabBar}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--ground)]/35 px-4 py-2.5">
                        <AutoFilterForm
                            action="/lepto/pe"
                            className="flex flex-1 flex-wrap items-center gap-2"
                        >
                            <input type="hidden" name="tab" value="riwayat" />
                            <InputGroup className="h-8 w-full bg-[var(--surface)] sm:w-64">
                                <InputGroupAddon>
                                    <Search className="size-3.5" aria-hidden />
                                </InputGroupAddon>
                                <InputGroupInput
                                    name="q"
                                    defaultValue={sp.q ?? ''}
                                    placeholder="Pasien, no. laporan, petugas, Epid…"
                                />
                            </InputGroup>
                            <select
                                name="status"
                                defaultValue={sp.status ?? ''}
                                className={SELECT_CLS}
                                aria-label="Status kasus"
                            >
                                <option value="">Semua status</option>
                                {LEPTO_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {LEPTO_STATUS_LABEL[s]}
                                    </option>
                                ))}
                            </select>
                            <Button type="submit" size="xs" variant="outline">
                                Terapkan
                            </Button>
                            {hasFilters && (
                                <Link
                                    href="/lepto/pe"
                                    className="inline-flex items-center gap-1 px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    <RotateCcw
                                        className="size-3"
                                        aria-hidden
                                    />
                                    Reset
                                </Link>
                            )}
                        </AutoFilterForm>
                        <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                            {formatNumber(total)} hasil PE
                        </span>
                    </div>

                    {total === 0 ? (
                        <div className="p-8">
                            <Empty>
                                Belum ada formulir PE Leptospirosis yang
                                tersimpan pada filter ini.
                            </Empty>
                        </div>
                    ) : (
                        <>
                            <DataTable
                                rows={rows}
                                minWidth={920}
                                empty="Belum ada hasil PE."
                                caption="Daftar hasil Penyelidikan Epidemiologi Leptospirosis"
                                columns={[
                                    {
                                        key: 'pasien',
                                        header: 'Pasien',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/lepto/${r.reportId}`}
                                                        className="text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                    >
                                                        {r.patientName}
                                                    </Link>
                                                    {r.isKlbAlert && (
                                                        <RiskTag tone="bad">
                                                            KLB
                                                        </RiskTag>
                                                    )}
                                                </div>
                                                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                    {r.patientAge} th /{' '}
                                                    {r.patientGender} ·{' '}
                                                    {r.reportNumber}
                                                    {r.noEpid
                                                        ? ` · Epid: ${r.noEpid}`
                                                        : ''}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'wilayah',
                                        header: 'Wilayah & Puskesmas',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px] font-medium">
                                                    {r.kelurahan ?? <Dash />}
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.assignedPuskesmasName ??
                                                        r.kecamatan ??
                                                        '—'}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'officer',
                                        header: 'Petugas & Tgl PE',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px] font-medium">
                                                    {r.officerName}
                                                </p>
                                                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                    {formatDate(r.peDate)}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'risiko',
                                        header: 'Temuan Utama',
                                        cell: (r) => (
                                            <div className="flex flex-wrap gap-1">
                                                {r.floodTwoWeeks === 'YA' && (
                                                    <RiskTag tone="warn">
                                                        Banjir
                                                    </RiskTag>
                                                )}
                                                {r.ratsAtHome === 'YA' && (
                                                    <RiskTag tone="warn">
                                                        Tikus
                                                    </RiskTag>
                                                )}
                                                {r.specimensCount > 0 && (
                                                    <RiskTag tone="info">
                                                        {r.specimensCount}{' '}
                                                        Spesimen
                                                    </RiskTag>
                                                )}
                                                {r.floodTwoWeeks !== 'YA' &&
                                                    r.ratsAtHome !== 'YA' &&
                                                    r.specimensCount === 0 && (
                                                        <Dash />
                                                    )}
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'status',
                                        header: 'Status Kasus',
                                        cell: (r) => (
                                            <StatusText
                                                tone={
                                                    LEPTO_STATUS_TONE[
                                                        r.reportStatus
                                                    ]
                                                }
                                            >
                                                {LEPTO_STATUS_LABEL[
                                                    r.reportStatus
                                                ] ?? r.reportStatus}
                                            </StatusText>
                                        ),
                                    },
                                    {
                                        key: 'aksi',
                                        header: 'Aksi',
                                        align: 'right',
                                        cell: (r) => {
                                            const canEditPe =
                                                canUpdate &&
                                                canManageLeptoPe({
                                                    actorRole: actor.role,
                                                    actorInstitutionId:
                                                        actor.institutionId,
                                                    assignedPuskesmasId:
                                                        r.assignedPuskesmasId,
                                                    reportInstitutionId:
                                                        r.institutionId,
                                                });
                                            return (
                                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                    <Button
                                                        asChild
                                                        size="xs"
                                                        variant="outline"
                                                    >
                                                        <Link
                                                            href={`/lepto/${r.reportId}`}
                                                        >
                                                            <FileText
                                                                className="size-3"
                                                                aria-hidden
                                                            />
                                                            Detail
                                                        </Link>
                                                    </Button>
                                                    {canEditPe && (
                                                        <Button
                                                            asChild
                                                            size="xs"
                                                            variant="outline"
                                                        >
                                                            <Link
                                                                href={`/lepto/${r.reportId}/pe`}
                                                            >
                                                                <FilePenLine
                                                                    className="size-3"
                                                                    aria-hidden
                                                                />
                                                                Ubah PE
                                                            </Link>
                                                        </Button>
                                                    )}
                                                    {canExport && (
                                                        <Button
                                                            asChild
                                                            size="xs"
                                                            variant="ghost"
                                                        >
                                                            <a
                                                                href={`/api/pdf/lepto/${r.reportId}?kind=pe`}
                                                            >
                                                                <FileDown
                                                                    className="size-3"
                                                                    aria-hidden
                                                                />
                                                                PDF
                                                            </a>
                                                        </Button>
                                                    )}
                                                </div>
                                            );
                                        },
                                    },
                                ]}
                            />
                            <Pager
                                info={{ page, perPage, total }}
                                label="PE"
                                buildHref={(n) => {
                                    const params = new URLSearchParams();
                                    if (sp.q) params.set('q', sp.q);
                                    if (sp.status)
                                        params.set('status', sp.status);
                                    if (n > 1) params.set('page', String(n));
                                    const qs = params.toString();
                                    return qs ? `/lepto/pe?${qs}` : '/lepto/pe';
                                }}
                            />
                        </>
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
