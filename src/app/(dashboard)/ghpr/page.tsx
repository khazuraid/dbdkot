import {
    AlertTriangle,
    ClipboardList,
    Clock,
    Edit3,
    Search,
    ShieldAlert,
    Syringe,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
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
import {
    type GhprWilayahFilter,
    getGhprStats,
    listGhprReports,
} from '@/lib/domain/ghpr';
import {
    canEditOrDeleteGhprReport,
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_EXPOSURE_LABEL,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
    GHPR_STATUSES,
    type GhprAnimalType,
    type GhprExposureCategory,
    type GhprObservationResult,
    type GhprReportStatus,
} from '@/lib/domain/ghpr-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { isDkpppOnlyActor } from '@/lib/permissions';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

type TabKey =
    | 'semua'
    | 'tindakan'
    | 'lintas_wilayah'
    | 'pemantauan_belum'
    | 'pemantauan_selesai';

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

const SHORT_OBS_LABEL: Record<GhprObservationResult, string> = {
    NOT_STARTED: 'Obs: Belum dimulai',
    OBSERVING: 'Obs: Berjalan 14H',
    HEALTHY_14D: 'HPR Sehat 14H',
    RABIES_SYMPTOMS: 'Gejala Rabies',
    DIED: 'HPR Mati',
    ESCAPED_LOST: 'HPR Kabur/Hilang',
};

const SHORT_OBS_DOT: Record<GhprObservationResult, string> = {
    NOT_STARTED: 'bg-[var(--muted-foreground)]',
    OBSERVING: 'bg-[var(--warning)]',
    HEALTHY_14D: 'bg-[var(--positive)]',
    RABIES_SYMPTOMS: 'bg-[var(--negative)]',
    DIED: 'bg-[var(--negative)]',
    ESCAPED_LOST: 'bg-[var(--warning)]',
};

export default async function GhprWorkspacePage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        wilayah?: string;
        status?: string;
        cat?: string;
        animal?: string;
        q?: string;
        page?: string;
        error?: string;
    }>;
}) {
    const actor = await requireProgram('GHPR');
    if (isDkpppOnlyActor(actor)) {
        redirect('/ghpr/pemantauan');
    }
    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canCreateGhpr = actorHasPermission(actor, 'ghpr:create');
    const canUpdateGhpr = actorHasPermission(actor, 'ghpr:update');
    const canManageAnnouncements = actorHasPermission(
        actor,
        'pengumuman:create',
    );

    const wilayah: GhprWilayahFilter | undefined = isCity
        ? sp.wilayah === 'dalam' ||
          sp.wilayah === 'luar' ||
          sp.wilayah === 'semua'
            ? sp.wilayah
            : 'semua'
        : undefined;

    const tab: TabKey =
        sp.tab === 'tindakan'
            ? 'tindakan'
            : sp.tab === 'lintas_wilayah' && isCity
              ? 'lintas_wilayah'
              : 'semua';

    const status = GHPR_STATUSES.includes(sp.status as GhprReportStatus)
        ? (sp.status as GhprReportStatus)
        : undefined;
    const exposureCategory = GHPR_EXPOSURE_CATEGORIES.includes(
        sp.cat as GhprExposureCategory,
    )
        ? (sp.cat as GhprExposureCategory)
        : undefined;
    const animalType = GHPR_ANIMAL_TYPES.includes(sp.animal as GhprAnimalType)
        ? (sp.animal as GhprAnimalType)
        : undefined;
    const search = sp.q?.trim() || undefined;
    const page = readPage(sp.page);

    const [stats, list, activeAnnouncements, aiSnapshot] = await Promise.all([
        getGhprStats(actor, { wilayah }),
        listGhprReports(actor, {
            tab,
            wilayah,
            status,
            exposureCategory,
            animalType,
            search,
            page,
            perPage: 25,
        }),
        listActiveAnnouncementsForActor(actor),
        getAiRadarSnapshotForActor(actor),
    ]);
    const moduleAi = buildModuleAiWarnings({
        snapshot: aiSnapshot,
        program: 'GHPR',
        visibleRowIds: list.rows.map((r) => r.id),
        canEdit: canUpdateGhpr,
    });

    function buildHref(overrides: {
        tab?: TabKey;
        wilayah?: GhprWilayahFilter;
        page?: number;
        resetFilters?: boolean;
    }) {
        const nextTab = overrides.tab ?? tab;
        const nextWilayah = overrides.wilayah ?? wilayah;
        const params = new URLSearchParams();
        if (nextTab !== 'semua') params.set('tab', nextTab);
        if (nextWilayah && nextWilayah !== 'semua') {
            params.set('wilayah', nextWilayah);
        }
        if (!overrides.resetFilters) {
            if (status) params.set('status', status);
            if (exposureCategory) params.set('cat', exposureCategory);
            if (animalType) params.set('animal', animalType);
            if (search) params.set('q', search);
        }
        if (overrides.page && overrides.page > 1) {
            params.set('page', String(overrides.page));
        }
        const qs = params.toString();
        return qs ? `/ghpr?${qs}` : '/ghpr';
    }

    const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
        { key: 'semua', label: 'Semua Kasus', count: stats.total },
        {
            key: 'tindakan',
            label: 'Perlu Tindakan',
            count: stats.needAction,
        },
        ...(isCity
            ? [
                  {
                      key: 'lintas_wilayah' as const,
                      label: 'Disposisi & Lintas Wilayah',
                      count: stats.crossBorderOrRejected,
                  },
              ]
            : []),
    ];

    const hasFilters = Boolean(
        search || exposureCategory || animalType || status,
    );

    return (
        <PageBody>
            <PageHeader
                title="Surveilans GHPR"
                context="Pemantauan kasus gigitan hewan penular rabies, jadwal VAR, dan observasi 14 hari."
                action={
                    canCreateGhpr
                        ? { href: '/ghpr/baru', label: 'Lapor GHPR' }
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
                        hint="Menunggu respon atau dosis VAR"
                    />
                    <Stat
                        label="Observasi 14H"
                        value={stats.observing14d}
                        icon={Clock}
                        hint="Pemantauan HPR berjalan"
                    />
                    <Stat
                        label="Kategori 3 / Alert"
                        value={stats.highRiskOrKat3}
                        signal={stats.klbAlertCount > 0 ? 'bad' : 'neutral'}
                        icon={
                            stats.klbAlertCount > 0
                                ? AlertTriangle
                                : ShieldAlert
                        }
                        hint={
                            stats.klbAlertCount > 0
                                ? `${stats.klbAlertCount} alert suspek Lyssa/KLB`
                                : 'Indikasi VAR + SAR'
                        }
                    />
                </StatRow>

                <ModuleAiWarningBanner
                    summary={moduleAi.summary}
                    moduleLabel="GHPR"
                />

                <Panel>
                    <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                                <nav
                                    aria-label="Filter antrean kasus GHPR"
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

                                {isCity && wilayah && (
                                    <div
                                        role="navigation"
                                        aria-label="Filter wilayah kasus GHPR"
                                        className="mb-1.5 inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                                    >
                                        {(
                                            [
                                                {
                                                    key: 'dalam',
                                                    label: 'Dalam Kota',
                                                },
                                                {
                                                    key: 'semua',
                                                    label: 'Semua Wilayah',
                                                },
                                                {
                                                    key: 'luar',
                                                    label: 'Luar Wilayah',
                                                },
                                            ] as const
                                        ).map((w) => {
                                            const active = wilayah === w.key;
                                            return (
                                                <Link
                                                    key={w.key}
                                                    href={buildHref({
                                                        wilayah: w.key,
                                                        page: 1,
                                                    })}
                                                    aria-current={
                                                        active
                                                            ? 'page'
                                                            : undefined
                                                    }
                                                    className={cn(
                                                        'inline-flex h-8 items-center rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[12px] font-medium transition-[background-color,color] duration-150 ease-[var(--ease-out)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 focus-visible:outline-none',
                                                        active
                                                            ? 'bg-[var(--active)] text-[var(--accent)]'
                                                            : 'text-muted-foreground hover:text-foreground',
                                                    )}
                                                >
                                                    {w.label}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            <span className="pb-1.5 font-mono text-[12px] text-muted-foreground tabular-nums">
                                {formatNumber(list.total)} kasus
                            </span>
                        </div>

                        <AutoFilterForm
                            action="/ghpr"
                            className="flex flex-wrap items-center gap-2 px-4 py-3"
                        >
                            {tab !== 'semua' && (
                                <input type="hidden" name="tab" value={tab} />
                            )}
                            {wilayah && wilayah !== 'semua' && (
                                <input
                                    type="hidden"
                                    name="wilayah"
                                    value={wilayah}
                                />
                            )}
                            <InputGroup className="h-9 w-full sm:min-w-[280px] sm:max-w-[360px] sm:flex-1">
                                <InputGroupAddon>
                                    <Search className="size-3.5" aria-hidden />
                                </InputGroupAddon>
                                <InputGroupInput
                                    type="search"
                                    name="q"
                                    defaultValue={search ?? ''}
                                    placeholder="Cari pasien, no. laporan, kelurahan…"
                                    aria-label="Cari kasus GHPR"
                                />
                            </InputGroup>
                            <select
                                name="status"
                                defaultValue={status ?? ''}
                                aria-label="Filter status kasus"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Status</option>
                                {GHPR_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                        {GHPR_STATUS_LABEL[s]}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="cat"
                                defaultValue={exposureCategory ?? ''}
                                aria-label="Filter kategori pajanan"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Kategori</option>
                                {GHPR_EXPOSURE_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                        {GHPR_EXPOSURE_LABEL[c]}
                                    </option>
                                ))}
                            </select>
                            <select
                                name="animal"
                                defaultValue={animalType ?? ''}
                                aria-label="Filter jenis hewan"
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Hewan</option>
                                {GHPR_ANIMAL_TYPES.map((a) => (
                                    <option key={a} value={a}>
                                        {GHPR_ANIMAL_LABEL[a]}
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

                    {list.rows.length === 0 ? (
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
                                    : canCreateGhpr
                                      ? {
                                            href: '/ghpr/baru',
                                            label: 'Lapor GHPR Pertama',
                                        }
                                      : undefined
                            }
                        >
                            {hasFilters
                                ? 'Tidak ada kasus GHPR yang sesuai dengan filter saat ini.'
                                : 'Belum ada laporan kasus gigitan hewan penular rabies (GHPR) pada cakupan akun Anda.'}
                        </Empty>
                    ) : (
                        <>
                            <DataTable
                                rows={list.rows}
                                minWidth={980}
                                empty={null}
                                caption="Daftar kasus gigitan hewan penular rabies (GHPR)"
                                columns={[
                                    {
                                        key: 'number',
                                        header: 'Pasien & No. Laporan',
                                        sortBy: (r) => r.patientName,
                                        cell: (r) => (
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/ghpr/${r.id}`}
                                                        className="block max-w-[230px] truncate text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                        title={r.patientName}
                                                    >
                                                        {r.patientName}
                                                    </Link>
                                                    {r.isKlbAlert && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[10px] font-semibold text-[var(--pill-negative-ink)]"
                                                        >
                                                            KLB LYSSA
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
                                                !r.assignedPuskesmasName ||
                                                Boolean(
                                                    r.crossBorderTargetCity?.trim(),
                                                );
                                            const locKel =
                                                r.incidentKelurahan ??
                                                r.kelurahan;
                                            const locKec =
                                                r.incidentKecamatan ??
                                                r.kecamatan;
                                            const locLabel = [
                                                locKel
                                                    ? `Kel. ${locKel}`
                                                    : null,
                                                locKec
                                                    ? `Kec. ${locKec}`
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
                                                            undefined
                                                        }
                                                    >
                                                        {locLabel || <Dash />}
                                                    </p>
                                                </div>
                                            );
                                        },
                                    },
                                    {
                                        key: 'animal',
                                        header: 'Hewan & Pajanan',
                                        sortBy: (r) => r.exposureCategory,
                                        cell: (r) => (
                                            <div className="space-y-1">
                                                <p className="text-[12.5px] font-medium whitespace-nowrap text-foreground">
                                                    {
                                                        GHPR_ANIMAL_LABEL[
                                                            r.animalType
                                                        ]
                                                    }{' '}
                                                    ·{' '}
                                                    <span className="font-normal text-muted-foreground">
                                                        {r.animalOwnership ===
                                                        'LIAR'
                                                            ? 'Liar'
                                                            : 'Peliharaan'}
                                                    </span>
                                                </p>
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        'text-[11px] whitespace-nowrap',
                                                        r.exposureCategory ===
                                                            'KATEGORI_3'
                                                            ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                            : r.exposureCategory ===
                                                                'KATEGORI_2'
                                                              ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                              : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                                                    )}
                                                >
                                                    {formatGhprExposureLabel(
                                                        r.exposureCategory,
                                                        r.isHighRiskWound,
                                                    )}
                                                </Badge>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'var',
                                        header: 'VAR / SAR & Obs 14H',
                                        sortBy: (r) => r.dosesCompleted,
                                        cell: (r) => {
                                            const pct =
                                                r.varGiven &&
                                                r.dosesTotalActive > 0
                                                    ? Math.min(
                                                          100,
                                                          Math.round(
                                                              (r.dosesCompleted /
                                                                  r.dosesTotalActive) *
                                                                  100,
                                                          ),
                                                      )
                                                    : 0;
                                            return (
                                                <div className="min-w-[144px] space-y-1 text-[12px]">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p
                                                            className={cn(
                                                                'whitespace-nowrap tabular-nums',
                                                                r.varGiven
                                                                    ? 'font-medium text-foreground'
                                                                    : 'text-muted-foreground',
                                                            )}
                                                        >
                                                            {r.varGiven
                                                                ? `VAR ${r.dosesCompleted}/${r.dosesTotalActive}`
                                                                : 'Tanpa VAR'}
                                                            {r.sarGiven
                                                                ? ' + SAR'
                                                                : ''}
                                                        </p>
                                                        {r.varGiven &&
                                                            r.dosesTotalActive >
                                                                0 && (
                                                                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                                                    {pct}%
                                                                </span>
                                                            )}
                                                    </div>
                                                    {r.varGiven &&
                                                        r.dosesTotalActive >
                                                            0 && (
                                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                                <div
                                                                    className={cn(
                                                                        'h-full rounded-full transition-[width] duration-200 ease-[var(--ease-out)]',
                                                                        pct ===
                                                                            100
                                                                            ? 'bg-[var(--positive)]'
                                                                            : 'bg-[var(--accent)]',
                                                                    )}
                                                                    style={{
                                                                        width: `${pct}%`,
                                                                    }}
                                                                />
                                                            </div>
                                                        )}
                                                    <p className="inline-flex items-center gap-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
                                                        <span
                                                            aria-hidden
                                                            className={cn(
                                                                'size-1.5 shrink-0 rounded-full',
                                                                SHORT_OBS_DOT[
                                                                    r
                                                                        .observationResult
                                                                ],
                                                            )}
                                                        />
                                                        {
                                                            SHORT_OBS_LABEL[
                                                                r
                                                                    .observationResult
                                                            ]
                                                        }
                                                    </p>
                                                </div>
                                            );
                                        },
                                    },
                                    {
                                        key: 'facility',
                                        header: 'Puskesmas / RC',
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
                                                {r.rabiesCenterName &&
                                                r.rabiesCenterName !==
                                                    r.assignedPuskesmasName ? (
                                                    <p
                                                        className="max-w-[180px] truncate text-[11px] text-[var(--accent)]"
                                                        title={`RC: ${r.rabiesCenterName}`}
                                                    >
                                                        RC: {r.rabiesCenterName}
                                                    </p>
                                                ) : (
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
                                                )}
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
                                                        GHPR_STATUS_TONE[
                                                            r.status
                                                        ]
                                                    }
                                                >
                                                    {
                                                        GHPR_STATUS_LABEL[
                                                            r.status
                                                        ]
                                                    }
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
                                                    'ghpr:update',
                                                ) &&
                                                canEditOrDeleteGhprReport({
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
                                                            className="active:scale-[0.97]"
                                                        >
                                                            <Link
                                                                href={`/ghpr/${r.id}/edit`}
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
                                                        className="active:scale-[0.97]"
                                                    >
                                                        <Link
                                                            href={`/ghpr/${r.id}`}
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
                                    perPage: list.perPage,
                                    total: list.total,
                                }}
                                label="kasus GHPR"
                                buildHref={(p) => buildHref({ page: p })}
                            />
                        </>
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
