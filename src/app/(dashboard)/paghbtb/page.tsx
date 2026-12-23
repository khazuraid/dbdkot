import {
    AlertTriangle,
    ClipboardList,
    Search,
    ShieldAlert,
    Skull,
    Syringe,
    Edit3,
} from 'lucide-react';
import Link from 'next/link';
import {
    ModuleAiWarningBanner,
    RowAiWarningBadges,
} from '@/components/ai/module-ai-warnings';
import { AnnouncementBoard } from '@/components/dasbor/announcement-board';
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
import { buildModuleAiWarnings } from '@/lib/ai/module-warnings';
import { getAiRadarSnapshotForActor } from '@/lib/domain/ai-radar';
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
    type PaghbtbOutcome,
    type PaghbtbReportStatus,
} from '@/lib/domain/paghbtb-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

type TabKey =
    | 'all'
    | 'need_action'
    | 'cross_border'
    | 'severe'
    | 'antivenom'
    | 'draft';

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

function getOutcomeDotClass(outcome: PaghbtbOutcome): string {
    if (outcome === 'MENINGGAL') return 'bg-[var(--negative)]';
    if (outcome === 'SEMBUH') return 'bg-[var(--positive)]';
    if (outcome === 'CACAT_DISABILITAS' || outcome === 'APS') {
        return 'bg-[var(--warning)]';
    }
    return 'bg-muted-foreground/70';
}

function getEnvenomationBadgeClass(grade: string): string {
    if (
        grade === 'SISTEMIK_NEUROTOKSIK' ||
        grade === 'SISTEMIK_HEMATOTOKSIK' ||
        grade === 'KARDIOVASKULAR_RENAL'
    ) {
        return 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]';
    }
    if (grade === 'LOKAL' || grade === 'KERACUNAN_TUMBUHAN_JAMUR') {
        return 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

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
    const canUpdatePaghbtb = actorHasPermission(actor, 'paghbtb:update');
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

    const [stats, list, activeAnnouncements, aiSnapshot] = await Promise.all([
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
        getAiRadarSnapshotForActor(actor),
    ]);
    const moduleAi = buildModuleAiWarnings({
        snapshot: aiSnapshot,
        program: 'PAGHBTB',
        visibleRowIds: list.items.map((r) => r.id),
        canEdit: canUpdatePaghbtb,
    });

    function buildHref(overrides: {
        tab?: TabKey;
        page?: number;
        resetFilters?: boolean;
    }) {
        const nextTab = overrides.tab ?? tab;
        const params = new URLSearchParams();
        if (nextTab !== 'all') params.set('tab', nextTab);
        if (!overrides.resetFilters) {
            if (status) params.set('status', status);
            if (agentCategory) params.set('cat', agentCategory);
            if (agentType) params.set('agent', agentType);
            if (search) params.set('q', search);
        }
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
                action={
                    canCreatePaghbtb
                        ? { href: '/paghbtb/baru', label: 'Lapor PAGHBTB' }
                        : undefined
                }
            />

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

                <ModuleAiWarningBanner
                    summary={moduleAi.summary}
                    moduleLabel="PAGHBTB"
                />

                <Panel>
                    <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-2">
                            <nav
                                aria-label="Filter antrean kasus PAGHBTB"
                                className="flex flex-wrap items-center gap-1"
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
                                                'inline-flex h-10 items-center gap-1.5 border-b-2 px-2.5 text-[12.5px] font-medium transition-[border-color,color] duration-150 ease-[var(--ease-out)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 focus-visible:outline-none',
                                                active
                                                    ? 'border-[var(--accent)] text-foreground'
                                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            <span>{t.label}</span>
                                            {t.count !== undefined && (
                                                <span
                                                    className={cn(
                                                        'rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums',
                                                        active
                                                            ? 'bg-[var(--active)] text-[var(--accent)]'
                                                            : 'bg-[var(--raised)] text-muted-foreground',
                                                    )}
                                                >
                                                    {formatNumber(t.count)}
                                                </span>
                                            )}
                                        </Link>
                                    );
                                })}
                            </nav>
                            <span className="pb-1.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                                {formatNumber(list.total)} kasus
                            </span>
                        </div>

                        <AutoFilterForm
                            action="/paghbtb"
                            className="flex flex-wrap items-center gap-2 px-4 py-3"
                        >
                            {tab !== 'all' && (
                                <input type="hidden" name="tab" value={tab} />
                            )}
                            <InputGroup className="h-9 w-full sm:max-w-[360px] sm:min-w-[280px] sm:flex-1">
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
                                <Button
                                    asChild
                                    variant="ghost"
                                    size="sm"
                                    className="h-9"
                                >
                                    <Link
                                        href={buildHref({
                                            page: 1,
                                            resetFilters: true,
                                        })}
                                    >
                                        Reset Filter
                                    </Link>
                                </Button>
                            )}
                        </AutoFilterForm>
                    </div>

                    {list.items.length === 0 ? (
                        <Empty
                            action={
                                hasFilters
                                    ? {
                                          href: buildHref({
                                              page: 1,
                                              resetFilters: true,
                                          }),
                                          label: 'Reset Filter',
                                      }
                                    : canCreatePaghbtb
                                      ? {
                                            href: '/paghbtb/baru',
                                            label: 'Lapor PAGHBTB Pertama',
                                        }
                                      : undefined
                            }
                        >
                            {hasFilters
                                ? 'Tidak ada kasus PAGHBTB yang sesuai dengan filter saat ini.'
                                : 'Belum ada laporan kasus gigitan hewan berbisa atau tumbuhan/jamur beracun (PAGHBTB) pada cakupan akun Anda.'}
                        </Empty>
                    ) : (
                        <>
                            <DataTable
                                rows={list.items}
                                minWidth={980}
                                empty={null}
                                caption="Daftar kasus gigitan hewan berbisa dan tumbuhan/jamur beracun (PAGHBTB)"
                                columns={[
                                    {
                                        key: 'number',
                                        header: 'Pasien & No. Laporan',
                                        sortBy: (r) => r.patientName,
                                        cell: (r) => (
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/paghbtb/${r.id}`}
                                                        className="block max-w-[230px] truncate text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                        title={r.patientName}
                                                    >
                                                        {r.patientName}
                                                    </Link>
                                                    {r.isSevereAlert && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[10px] font-semibold text-[var(--pill-negative-ink)]"
                                                        >
                                                            BERAT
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
                                                <p className="truncate font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                                    {r.reportNumber}{' '}
                                                    <span className="font-sans">
                                                        · {r.patientGender},{' '}
                                                        {r.patientAge} th
                                                    </span>
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'incident',
                                        header: 'Kejadian & Wilayah',
                                        sortBy: (r) => r.incidentAt,
                                        cell: (r) => {
                                            const outside =
                                                r.status ===
                                                    'CROSS_BORDER_PENDING' ||
                                                r.status ===
                                                    'ARCHIVED_CROSS_BORDER' ||
                                                !r.assignedPuskesmasName;
                                            const locLabel = [
                                                r.kelurahan
                                                    ? `Kel. ${r.kelurahan}`
                                                    : null,
                                                r.kecamatan
                                                    ? `Kec. ${r.kecamatan}`
                                                    : null,
                                            ]
                                                .filter(Boolean)
                                                .join(', ');
                                            return (
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <p className="text-[12.5px] whitespace-nowrap text-foreground tabular-nums">
                                                            {formatDate(
                                                                r.incidentAt,
                                                            )}
                                                        </p>
                                                        {outside && (
                                                            <Badge
                                                                variant="outline"
                                                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[10px] font-medium whitespace-nowrap text-[var(--pill-warning-ink)]"
                                                            >
                                                                Luar Wilayah
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p
                                                        className="max-w-[190px] truncate text-[11.5px] text-muted-foreground"
                                                        title={
                                                            locLabel ||
                                                            r.kota ||
                                                            undefined
                                                        }
                                                    >
                                                        {locLabel ||
                                                            r.kota || (
                                                                <Dash />
                                                            )}
                                                    </p>
                                                </div>
                                            );
                                        },
                                    },
                                    {
                                        key: 'agent',
                                        header: 'Penyebab & Envenomasi',
                                        sortBy: (r) => r.envenomationGrade,
                                        cell: (r) => {
                                            const agentLabel =
                                                getPaghbtbAgentLabel(
                                                    r.agentType,
                                                );
                                            const gradeLabel = (
                                                PAGHBTB_ENVENOMATION_LABEL[
                                                    r.envenomationGrade
                                                ] ??
                                                r.envenomationGrade ??
                                                '-'
                                            ).split(' (')[0];
                                            return (
                                                <div className="space-y-1">
                                                    <p
                                                        className="max-w-[200px] truncate text-[12.5px] font-medium text-foreground"
                                                        title={agentLabel}
                                                    >
                                                        {agentLabel}
                                                    </p>
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'text-[11px] whitespace-nowrap',
                                                            getEnvenomationBadgeClass(
                                                                r.envenomationGrade,
                                                            ),
                                                        )}
                                                    >
                                                        {gradeLabel}
                                                    </Badge>
                                                </div>
                                            );
                                        },
                                    },
                                    {
                                        key: 'sabu',
                                        header: 'SABU & Outcome',
                                        sortBy: (r) =>
                                            r.antivenomGiven
                                                ? (r.antivenomTotalVials ?? 1)
                                                : 0,
                                        cell: (r) => (
                                            <div className="min-w-[150px] space-y-1 text-[12px]">
                                                <p className="whitespace-nowrap">
                                                    <span
                                                        className={cn(
                                                            'tabular-nums',
                                                            r.antivenomGiven
                                                                ? 'font-medium text-foreground'
                                                                : 'text-muted-foreground',
                                                        )}
                                                    >
                                                        {r.antivenomGiven
                                                            ? `SABU (${r.antivenomTotalVials ?? '?'} vial)`
                                                            : 'Tanpa SABU'}
                                                    </span>{' '}
                                                    <span className="text-muted-foreground">
                                                        ·{' '}
                                                        {PAGHBTB_CARE_PLAN_LABEL[
                                                            r.carePlan
                                                        ] ??
                                                            r.carePlan ??
                                                            '-'}
                                                    </span>
                                                </p>
                                                <p className="inline-flex items-center gap-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
                                                    <span
                                                        aria-hidden
                                                        className={cn(
                                                            'size-1.5 shrink-0 rounded-full',
                                                            getOutcomeDotClass(
                                                                r.patientOutcome,
                                                            ),
                                                        )}
                                                    />
                                                    {PAGHBTB_OUTCOME_LABEL[
                                                        r.patientOutcome
                                                    ] ??
                                                        r.patientOutcome ??
                                                        '-'}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'facility',
                                        header: 'Puskesmas / Pelapor',
                                        sortBy: (r) =>
                                            r.assignedPuskesmasName ?? '',
                                        cell: (r) => (
                                            <div className="min-w-0 space-y-0.5 text-[12px]">
                                                <p
                                                    className="max-w-[180px] truncate font-medium text-foreground"
                                                    title={
                                                        r.assignedPuskesmasName ??
                                                        undefined
                                                    }
                                                >
                                                    {r.assignedPuskesmasName ??
                                                        'Belum dipetakan'}
                                                </p>
                                                <p
                                                    className="max-w-[180px] truncate text-[11px] text-muted-foreground"
                                                    title={
                                                        r.sourceFacilityName ??
                                                        undefined
                                                    }
                                                >
                                                    Pelapor:{' '}
                                                    {r.sourceFacilityName ??
                                                        '-'}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'status',
                                        header: 'Status',
                                        sortBy: (r) => r.status,
                                        cell: (r) => (
                                            <span className="inline-flex whitespace-nowrap">
                                                <StatusText
                                                    tone={
                                                        PAGHBTB_STATUS_TONE[
                                                            r.status
                                                        ] ?? 'neutral'
                                                    }
                                                >
                                                    {PAGHBTB_STATUS_LABEL[
                                                        r.status
                                                    ] ?? r.status}
                                                </StatusText>
                                            </span>
                                        ),
                                    },
                                    {
                                        key: 'aksi',
                                        header: 'Aksi',
                                        align: 'right',
                                        sortable: false,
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
                                                <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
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
                                                        <Link
                                                            href={`/paghbtb/${r.id}`}
                                                        >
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
                        </>
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
