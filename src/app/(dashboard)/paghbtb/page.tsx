import {
    AlertTriangle,
    ClipboardList,
    Edit3,
    Plus,
    Search,
    ShieldAlert,
    Skull,
    Syringe,
} from 'lucide-react';
import Link from 'next/link';
import { AnnouncementBoard } from '@/components/dasbor/announcement-board';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { AccessDeniedBanner } from '@/components/shell/access-denied-banner';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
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
import { listActiveAnnouncementsForActor } from '@/lib/domain/announcements';
import { getPaghbtbStats, listPaghbtbReports } from '@/lib/domain/paghbtb';
import {
    canEditOrDeletePaghbtbReport,
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_AGENT_META,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
    PAGHBTB_STATUSES,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbReportStatus,
} from '@/lib/domain/paghbtb-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

type TabKey =
    'all' | 'need_action' | 'cross_border' | 'severe' | 'antivenom' | 'draft';

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

export default async function PaghbtbWorkspacePage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        status?: string;
        cat?: string;
        agent?: string;
        q?: string;
        page?: string;
        error?: string;
    }>;
}) {
    const actor = await requireProgram('PAGHBTB');
    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canCreatePaghbtb = actorHasPermission(actor, 'paghbtb:create');
    const canManageAnnouncements = actorHasPermission(
        actor,
        'pengumuman:create',
    );

    const tab: TabKey =
        sp.tab === 'need_action' ||
        sp.tab === 'severe' ||
        sp.tab === 'antivenom' ||
        sp.tab === 'draft'
            ? sp.tab
            : sp.tab === 'cross_border' && isCity
              ? 'cross_border'
              : 'all';

    const status = PAGHBTB_STATUSES.includes(sp.status as PaghbtbReportStatus)
        ? (sp.status as PaghbtbReportStatus)
        : undefined;
    const agentCategory = PAGHBTB_AGENT_CATEGORIES.includes(
        sp.cat as PaghbtbAgentCategory,
    )
        ? (sp.cat as PaghbtbAgentCategory)
        : undefined;
    const agentType = PAGHBTB_AGENT_TYPES.includes(sp.agent as PaghbtbAgentType)
        ? (sp.agent as PaghbtbAgentType)
        : undefined;
    const search = sp.q?.trim() || undefined;
    const page = readPage(sp.page);

    const [stats, list, activeAnnouncements] = await Promise.all([
        getPaghbtbStats(actor),
        listPaghbtbReports(actor, {
            tab,
            status: status ?? 'ALL',
            agentCategory: agentCategory ?? 'ALL',
            agentType: agentType ?? 'ALL',
            search,
            page,
            limit: 25,
        }),
        listActiveAnnouncementsForActor(actor),
    ]);

    function buildHref(overrides: { tab?: TabKey; page?: number }) {
        const nextTab = overrides.tab ?? tab;
        const params = new URLSearchParams();
        if (nextTab !== 'all') params.set('tab', nextTab);
        if (status) params.set('status', status);
        if (agentCategory) params.set('cat', agentCategory);
        if (agentType) params.set('agent', agentType);
        if (search) params.set('q', search);
        if (overrides.page && overrides.page > 1) {
            params.set('page', String(overrides.page));
        }
        const qs = params.toString();
        return qs ? `/paghbtb?${qs}` : '/paghbtb';
    }

    const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
        { key: 'all', label: 'Semua Kasus', count: stats.total },
        {
            key: 'need_action',
            label: 'Perlu Tindakan',
            count: stats.needAction,
        },
        ...(isCity
            ? [
                  {
                      key: 'cross_border' as const,
                      label: 'Disposisi & Lintas Wilayah',
                      count: stats.crossBorderPending,
                  },
              ]
            : []),
        { key: 'severe', label: 'Envenomasi Berat', count: stats.severeCases },
        {
            key: 'antivenom',
            label: 'Diberikan SABU',
            count: stats.antivenomGiven,
        },
        { key: 'draft', label: 'Draf' },
    ];

    const hasFilters = Boolean(search || agentCategory || agentType || status);

    return (
        <PageBody>
            <PageHeader
                title="Surveilans PAGHBTB"
                context="Pemantauan kasus gigitan hewan berbisa, keracunan tumbuhan/jamur beracun, serta pemberian Anti Venom (SABU)."
                aside={
                    canCreatePaghbtb ? (
                        <Button asChild size="sm">
                            <Link href="/paghbtb/baru">
                                <Plus className="size-3.5" aria-hidden />
                                Lapor PAGHBTB
                            </Link>
                        </Button>
                    ) : null
                }
            >
                <PaghbtbModuleNav
                    active="kasus"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                />
            </PageHeader>

            <PageContent className="space-y-5">
                <AccessDeniedBanner code={sp.error} />
                <AnnouncementBoard
                    announcements={activeAnnouncements}
                    role={actor.role}
                    canManage={canManageAnnouncements}
                />
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus"
                        value={stats.total}
                        icon={ClipboardList}
                        hint="Sesuai cakupan akses"
                    />
                    <Stat
                        label="Perlu Tindakan"
                        value={stats.needAction}
                        signal={stats.needAction > 0 ? 'warn' : 'good'}
                        icon={Syringe}
                        hint="Menunggu respon atau pemantauan"
                    />
                    <Stat
                        label="Mendapat SABU / Anti Venom"
                        value={stats.antivenomGiven}
                        icon={Syringe}
                        hint={`${formatNumber(stats.totalSabuVials)} total vial tercatat`}
                    />
                    <Stat
                        label="Envenomasi Berat / Fatal"
                        value={stats.severeCases}
                        signal={
                            stats.deaths > 0 || stats.severeCases > 0
                                ? 'bad'
                                : 'neutral'
                        }
                        icon={
                            stats.deaths > 0
                                ? Skull
                                : stats.severeCases > 0
                                  ? AlertTriangle
                                  : ShieldAlert
                        }
                        hint={
                            stats.deaths > 0
                                ? `${stats.deaths} pasien meninggal dunia`
                                : 'Indikasi klinis berat Kemenkes'
                        }
                    />
                </StatRow>

                <Panel>
                    <div className="space-y-3 border-b border-[var(--rule)] px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                                role="navigation"
                                aria-label="Filter antrean kasus PAGHBTB"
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
                                            {t.count !== undefined && (
                                                <span className="py-0.2 rounded-full bg-[var(--raised)] px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                                                    {formatNumber(t.count)}
                                                </span>
                                            )}
                                        </Link>
                                    );
                                })}
                            </div>
                            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                                {formatNumber(list.total)} kasus
                            </span>
                        </div>

                        <AutoFilterForm
                            action="/paghbtb"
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
                                    type="search"
                                    name="q"
                                    defaultValue={search ?? ''}
                                    placeholder="Cari pasien, no. laporan, kelurahan…"
                                    aria-label="Cari kasus PAGHBTB"
                                />
                            </InputGroup>
                            <select
                                name="cat"
                                defaultValue={agentCategory ?? ''}
                                aria-label="Filter kategori penyebab"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Kategori</option>
                                {PAGHBTB_AGENT_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                        {PAGHBTB_AGENT_CATEGORY_LABEL[c]}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="agent"
                                defaultValue={agentType ?? ''}
                                aria-label="Filter jenis hewan atau tumbuhan"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Penyebab</option>
                                {PAGHBTB_AGENT_TYPES.map((a) => (
                                    <option key={a} value={a}>
                                        {PAGHBTB_AGENT_META[a].label}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="status"
                                defaultValue={status ?? ''}
                                aria-label="Filter status laporan"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Status</option>
                                {PAGHBTB_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {PAGHBTB_STATUS_LABEL[s]}
                                    </option>
                                ))}
                            </select>
                            {hasFilters && (
                                <Button asChild variant="ghost" size="sm">
                                    <Link
                                        href={
                                            tab === 'all'
                                                ? '/paghbtb'
                                                : `/paghbtb?tab=${tab}`
                                        }
                                    >
                                        Reset
                                    </Link>
                                </Button>
                            )}
                        </AutoFilterForm>
                    </div>

                    <DataTable
                        rows={list.items}
                        minWidth={860}
                        empty="Belum ada laporan kasus PAGHBTB yang sesuai filter saat ini."
                        caption="Daftar kasus gigitan hewan berbisa dan tumbuhan/jamur beracun (PAGHBTB)"
                        columns={[
                            {
                                key: 'number',
                                header: 'Pasien & No. Laporan',
                                cell: (r) => (
                                    <div className="space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Link
                                                href={`/paghbtb/${r.id}`}
                                                className="font-mono text-[12.5px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                            >
                                                {r.reportNumber}
                                            </Link>
                                            {r.isSevereAlert && (
                                                <Badge
                                                    variant="destructive"
                                                    className="text-[10px]"
                                                >
                                                    BERAT
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            {r.patientName}{' '}
                                            <span className="font-normal text-muted-foreground">
                                                ({r.patientGender},{' '}
                                                {r.patientAge} th)
                                            </span>
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: 'incident',
                                header: 'Kejadian & Domisili',
                                cell: (r) => (
                                    <div className="space-y-0.5">
                                        <p className="text-[12.5px] text-foreground">
                                            {formatDate(r.incidentAt)}
                                        </p>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            {r.kelurahan ? (
                                                `Kel. ${r.kelurahan}`
                                            ) : (
                                                <Dash />
                                            )}
                                            {r.kecamatan
                                                ? `, Kec. ${r.kecamatan}`
                                                : ''}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: 'agent',
                                header: 'Penyebab & Klinis',
                                cell: (r) => (
                                    <div className="space-y-1">
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            {getPaghbtbAgentLabel(r.agentType)}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Badge
                                                variant="outline"
                                                className={
                                                    r.envenomationGrade ===
                                                        'SISTEMIK_NEUROTOKSIK' ||
                                                    r.envenomationGrade ===
                                                        'SISTEMIK_HEMATOTOKSIK' ||
                                                    r.envenomationGrade ===
                                                        'KARDIOVASKULAR_RENAL'
                                                        ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                                        : r.envenomationGrade ===
                                                            'LOKAL'
                                                          ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                                          : ''
                                                }
                                            >
                                                {
                                                    PAGHBTB_ENVENOMATION_LABEL[
                                                        r.envenomationGrade
                                                    ].split(' (')[0]
                                                }
                                            </Badge>
                                        </div>
                                    </div>
                                ),
                            },
                            {
                                key: 'sabu',
                                header: 'Anti Venom & Outcome',
                                cell: (r) => (
                                    <div className="space-y-0.5 text-[12px]">
                                        <p className="font-medium text-foreground">
                                            {r.antivenomGiven
                                                ? `SABU (${r.antivenomTotalVials ?? '?'} vial)`
                                                : 'Tanpa SABU'}{' '}
                                            ·{' '}
                                            <span className="font-normal text-muted-foreground">
                                                {
                                                    PAGHBTB_CARE_PLAN_LABEL[
                                                        r.carePlan
                                                    ]
                                                }
                                            </span>
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            Outcome:{' '}
                                            {
                                                PAGHBTB_OUTCOME_LABEL[
                                                    r.patientOutcome
                                                ]
                                            }
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: 'facility',
                                header: 'Puskesmas / Pelapor',
                                cell: (r) => (
                                    <div className="space-y-0.5 text-[12px]">
                                        <p className="font-medium text-foreground">
                                            {r.assignedPuskesmasName ??
                                                'Belum dipetakan'}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            Pelapor:{' '}
                                            {r.sourceFacilityName ?? '-'}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                key: 'status',
                                header: 'Status',
                                align: 'right',
                                cell: (r) => {
                                    const canEdit =
                                        actorHasPermission(
                                            actor,
                                            'paghbtb:update',
                                        ) &&
                                        canEditOrDeletePaghbtbReport({
                                            actorRole: actor.role,
                                            actorInstitutionId:
                                                actor.institutionId,
                                            reportInstitutionId:
                                                r.institutionId,
                                            status: r.status,
                                        });
                                    return (
                                        <div className="flex items-center justify-end gap-2">
                                            <StatusText
                                                tone={
                                                    PAGHBTB_STATUS_TONE[
                                                        r.status
                                                    ]
                                                }
                                            >
                                                {PAGHBTB_STATUS_LABEL[r.status]}
                                            </StatusText>
                                            {canEdit && (
                                                <Button
                                                    asChild
                                                    variant="ghost"
                                                    size="xs"
                                                    aria-label={`Ubah laporan ${r.reportNumber}`}
                                                    title={`Ubah laporan ${r.reportNumber}`}
                                                >
                                                    <Link
                                                        href={`/paghbtb/${r.id}/edit`}
                                                    >
                                                        <Edit3
                                                            className="size-3.5"
                                                            aria-hidden
                                                        />
                                                    </Link>
                                                </Button>
                                            )}
                                            <Button
                                                asChild
                                                variant="outline"
                                                size="xs"
                                            >
                                                <Link href={`/paghbtb/${r.id}`}>
                                                    Buka
                                                </Link>
                                            </Button>
                                        </div>
                                    );
                                },
                            },
                        ]}
                    />
                    <Pager
                        info={{
                            page: list.page,
                            perPage: list.limit,
                            total: list.total,
                        }}
                        label="kasus PAGHBTB"
                        buildHref={(p) => buildHref({ page: p })}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
