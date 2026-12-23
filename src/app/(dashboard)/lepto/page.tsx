import {
    Droplets,
    FilePenLine,
    FilePlus2,
    FileText,
    RotateCcw,
    Search,
    Siren,
    Skull,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import {
    ModuleAiWarningBanner,
    RowAiWarningBadges,
} from '@/components/ai/module-ai-warnings';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import type { StatusTone } from '@/lib/domain/account-labels';
import { buildModuleAiWarnings } from '@/lib/ai/module-warnings';
import { getAiRadarSnapshotForActor } from '@/lib/domain/ai-radar';
import { getLeptoStats, listLeptoReports } from '@/lib/domain/lepto';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASS_TONE,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    LEPTO_STATUS_LABEL,
    LEPTO_STATUS_TONE,
    LEPTO_STATUSES,
    type LeptoReportStatus,
} from '@/lib/domain/lepto-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

type TabKey = 'all' | 'tindakan' | 'lintas_wilayah' | 'klb';

export default async function LeptoPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        status?: string;
        caseClass?: string;
        q?: string;
        page?: string;
        error?: string;
    }>;
}) {
    const actor = await requireProgram('LEPTO');
    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canCreate = actorHasPermission(actor, 'lepto:create');
    const canUpdate = actorHasPermission(actor, 'lepto:update');

    const tab: TabKey =
        sp.tab === 'tindakan' ||
        (sp.tab === 'lintas_wilayah' && isCity) ||
        sp.tab === 'klb'
            ? sp.tab
            : 'all';

    const page = readPage(sp.page);
    const [{ rows, total }, stats, aiSnapshot] = await Promise.all([
        listLeptoReports(actor, {
            tab,
            status: sp.status,
            caseClass: sp.caseClass,
            search: sp.q,
            page,
            perPage: 25,
        }),
        getLeptoStats(actor),
        getAiRadarSnapshotForActor(actor),
    ]);
    const moduleAi = buildModuleAiWarnings({
        snapshot: aiSnapshot,
        program: 'LEPTO',
        visibleRowIds: rows.map((r) => r.id),
        canEdit: canUpdate,
    });

    const hasFilters = Boolean(sp.q?.trim() || sp.status || sp.caseClass);

    function buildHref(overrides: {
        tab?: TabKey;
        page?: number;
        resetFilters?: boolean;
    }) {
        const nextTab = overrides.tab ?? tab;
        const params = new URLSearchParams();
        if (nextTab !== 'all') params.set('tab', nextTab);
        if (!overrides.resetFilters) {
            if (sp.status) params.set('status', sp.status);
            if (sp.caseClass) params.set('caseClass', sp.caseClass);
            if (sp.q) params.set('q', sp.q);
        }
        if (overrides.page && overrides.page > 1) {
            params.set('page', String(overrides.page));
        }
        const qs = params.toString();
        return qs ? `/lepto?${qs}` : '/lepto';
    }

    const tabs: Array<{ key: TabKey; label: string; count: number }> = [
        { key: 'all', label: 'Semua', count: stats.total },
        { key: 'tindakan', label: 'Perlu Tindakan', count: stats.needAction },
        ...(isCity
            ? [
                  {
                      key: 'lintas_wilayah' as const,
                      label: 'Lintas Wilayah',
                      count: stats.crossBorder,
                  },
              ]
            : []),
        { key: 'klb', label: 'KLB / Bencana', count: stats.klb },
    ];

    return (
        <PageBody>
            <PageHeader
                title="Surveilans Leptospirosis"
                context={`${formatNumber(stats.total)} kasus tercatat · ${formatNumber(stats.needAction)} perlu tindakan`}
                aside={
                    canCreate ? (
                        <Button asChild size="sm">
                            <Link href="/lepto/baru">
                                <FilePlus2 className="size-3.5" aria-hidden />
                                Lapor Lepto Baru
                            </Link>
                        </Button>
                    ) : undefined
                }
            />

            <PageContent className="space-y-5">
                <AccessDeniedBanner code={sp.error} />
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus"
                        value={stats.total}
                        icon={Droplets}
                        hint={`Suspek ${stats.suspect} · Probable ${stats.probable} · Konfirmasi ${stats.confirmed}`}
                    />
                    <Stat
                        label="Perlu Tindakan"
                        value={stats.needAction}
                        icon={Stethoscope}
                        signal={stats.needAction > 0 ? 'warn' : 'good'}
                        hint={
                            stats.needAction > 0
                                ? 'Menunggu tindak lanjut'
                                : 'Tidak ada antrean'
                        }
                    />
                    <Stat
                        label="KLB / Bencana"
                        value={stats.klb}
                        icon={Siren}
                        signal={stats.klb > 0 ? 'bad' : 'neutral'}
                        hint={
                            stats.klb > 0
                                ? 'Alert 24 jam aktif'
                                : 'Tidak ada alert KLB'
                        }
                    />
                    <Stat
                        label="Meninggal"
                        value={stats.died}
                        icon={Skull}
                        signal={stats.died > 0 ? 'bad' : 'good'}
                        hint="Outcome fatal tercatat"
                    />
                </StatRow>

                <ModuleAiWarningBanner
                    summary={moduleAi.summary}
                    moduleLabel="Leptospirosis"
                />

                <Panel>
                    <div className="space-y-3 border-b border-[var(--rule)] px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                                role="navigation"
                                aria-label="Filter antrean kasus Leptospirosis"
                                className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                            >
                                {tabs.map((t) => {
                                    const active = tab === t.key;
                                    return (
                                        <Link
                                            key={t.key}
                                            href={buildHref({
                                                tab: t.key,
                                                page: 1,
                                            })}
                                            aria-current={
                                                active ? 'page' : undefined
                                            }
                                            className={cn(
                                                'inline-flex h-8 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-3 text-[12.5px] font-medium transition-colors',
                                                active
                                                    ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                    : 'text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            <span>{t.label}</span>
                                            <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-muted-foreground tabular-nums">
                                                {formatNumber(t.count)}
                                            </span>
                                        </Link>
                                    );
                                })}
                            </div>
                            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                                {formatNumber(total)} kasus
                            </span>
                        </div>

                        <AutoFilterForm
                            action="/lepto"
                            className="flex flex-wrap items-center gap-2"
                        >
                            {tab !== 'all' && (
                                <input type="hidden" name="tab" value={tab} />
                            )}
                            <InputGroup className="h-8 w-full sm:w-[240px]">
                                <InputGroupAddon>
                                    <Search className="size-3.5" aria-hidden />
                                </InputGroupAddon>
                                <InputGroupInput
                                    name="q"
                                    defaultValue={sp.q ?? ''}
                                    placeholder="No. laporan / kelurahan / RM"
                                />
                            </InputGroup>
                            <select
                                name="status"
                                defaultValue={sp.status ?? ''}
                                className={SELECT_CLS}
                                aria-label="Status"
                            >
                                <option value="">Semua status</option>
                                {LEPTO_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {LEPTO_STATUS_LABEL[s]}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="caseClass"
                                defaultValue={sp.caseClass ?? ''}
                                className={SELECT_CLS}
                                aria-label="Klasifikasi"
                            >
                                <option value="">Semua klasifikasi</option>
                                {(
                                    [
                                        'SUSPEK',
                                        'PROBABLE',
                                        'KONFIRMASI',
                                    ] as const
                                ).map((c) => (
                                    <option key={c} value={c}>
                                        {LEPTO_CASE_CLASS_LABEL[c]}
                                    </option>
                                ))}
                            </select>
                            <Button type="submit" size="sm" variant="outline">
                                Terapkan
                            </Button>
                            {hasFilters && (
                                <Link
                                    href={buildHref({
                                        page: 1,
                                        resetFilters: true,
                                    })}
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
                    </div>

                    {total === 0 ? (
                        <div className="p-6">
                            <Empty
                                action={
                                    canCreate
                                        ? {
                                              href: '/lepto/baru',
                                              label: 'Lapor Lepto Baru',
                                          }
                                        : undefined
                                }
                            >
                                Belum ada kasus Leptospirosis pada filter ini.
                            </Empty>
                        </div>
                    ) : (
                        <>
                            <DataTable
                                rows={rows}
                                minWidth={920}
                                empty="Belum ada kasus Leptospirosis."
                                caption="Daftar kasus tersangka Leptospirosis (PE & surat notifikasi)"
                                columns={[
                                    {
                                        key: 'number',
                                        header: 'Pasien & No. Laporan',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/lepto/${r.id}`}
                                                        className="font-mono text-[12.5px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                                    >
                                                        {r.reportNumber}
                                                    </Link>
                                                    {r.isKlbAlert && (
                                                        <Badge
                                                            variant="destructive"
                                                            className="text-[10px]"
                                                        >
                                                            KLB
                                                        </Badge>
                                                    )}
                                                    <RowAiWarningBadges
                                                        warnings={
                                                            moduleAi
                                                                .warningsById[
                                                                r.id
                                                            ]
                                                        }
                                                    />
                                                </div>
                                                <p className="text-[12.5px] font-medium text-foreground">
                                                    {r.patientName}{' '}
                                                    <span className="font-normal text-muted-foreground">
                                                        ({r.patientAge} th
                                                        {r.patientAgeMonths
                                                            ? ` ${r.patientAgeMonths} bl`
                                                            : ''}
                                                        ,{' '}
                                                        {r.patientGender === 'L'
                                                            ? 'L'
                                                            : 'P'}
                                                        )
                                                    </span>
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.sourceFacilityName ??
                                                        r.institutionName ??
                                                        '—'}
                                                </p>
                                            </div>
                                        ),
                                        sortBy: (r) => r.reportNumber,
                                    },
                                    {
                                        key: 'wilayah',
                                        header: 'Wilayah',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px] font-medium">
                                                    {r.kelurahan ?? <Dash />}
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    {r.kecamatan ?? '—'}
                                                </p>
                                            </div>
                                        ),
                                        sortBy: (r) => r.kelurahan ?? '',
                                    },
                                    {
                                        key: 'onset',
                                        header: 'Mulai Sakit',
                                        cell: (r) => (
                                            <div className="space-y-0.5">
                                                <p className="text-[12.5px] tabular-nums">
                                                    {formatDate(r.onsetDate)}
                                                </p>
                                                {r.admissionDate && (
                                                    <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                                        Masuk RS{' '}
                                                        {formatDate(
                                                            r.admissionDate,
                                                        )}
                                                    </p>
                                                )}
                                            </div>
                                        ),
                                        sortBy: (r) =>
                                            r.onsetDate.toISOString(),
                                    },
                                    {
                                        key: 'case',
                                        header: 'Klasifikasi',
                                        cell: (r) => (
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
                                        ),
                                        sortBy: (r) => r.caseClass,
                                    },
                                    {
                                        key: 'outcome',
                                        header: 'Keadaan',
                                        cell: (r) => {
                                            const tone: StatusTone =
                                                LEPTO_OUTCOME_TONE[r.outcome];
                                            return (
                                                <StatusText tone={tone}>
                                                    {
                                                        LEPTO_OUTCOME_LABEL[
                                                            r.outcome
                                                        ]
                                                    }
                                                </StatusText>
                                            );
                                        },
                                        sortBy: (r) => r.outcome,
                                    },
                                    {
                                        key: 'status',
                                        header: 'Status & PE',
                                        cell: (r) => (
                                            <div className="flex flex-col items-start gap-1">
                                                <StatusText
                                                    tone={
                                                        LEPTO_STATUS_TONE[
                                                            r.status as LeptoReportStatus
                                                        ] ?? 'neutral'
                                                    }
                                                >
                                                    {LEPTO_STATUS_LABEL[
                                                        r.status as LeptoReportStatus
                                                    ] ?? r.status}
                                                </StatusText>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-none',
                                                            r.hasPe
                                                                ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                                : 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
                                                        )}
                                                    >
                                                        {r.hasPe
                                                            ? 'PE Selesai'
                                                            : 'Belum PE'}
                                                    </span>
                                                    {r.assignedPuskesmasName && (
                                                        <span className="text-[11px] text-muted-foreground">
                                                            {
                                                                r.assignedPuskesmasName
                                                            }
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ),
                                        sortBy: (r) => r.status,
                                    },
                                    {
                                        key: 'aksi',
                                        header: 'Aksi',
                                        align: 'right',
                                        cell: (r) => {
                                            const showPeShortcut =
                                                !r.hasPe &&
                                                actor.role !== 'RUMAH_SAKIT' &&
                                                canUpdate &&
                                                (r.status === 'ACCEPTED' ||
                                                    r.status ===
                                                        'IN_FOLLOW_UP');
                                            return (
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {showPeShortcut && (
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
                                                                Isi PE
                                                            </Link>
                                                        </Button>
                                                    )}
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        size="xs"
                                                    >
                                                        <Link
                                                            href={`/lepto/${r.id}`}
                                                        >
                                                            <FileText
                                                                className="size-3"
                                                                aria-hidden
                                                            />
                                                            Detail
                                                        </Link>
                                                    </Button>
                                                </div>
                                            );
                                        },
                                    },
                                ]}
                            />
                            <Pager
                                info={{ page, perPage: 25, total }}
                                label="kasus"
                                buildHref={(p) => buildHref({ page: p })}
                            />
                        </>
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
