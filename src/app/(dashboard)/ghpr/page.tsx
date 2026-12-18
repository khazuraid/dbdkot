import Link from 'next/link';
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    Clock,
    Edit3,
    Plus,
    Search,
    ShieldAlert,
    Syringe,
} from 'lucide-react';
import { eq } from 'drizzle-orm';
import { AnnouncementBoard } from '@/components/dasbor/announcement-board';
import { GhprAnimalMonitoringDialog } from '@/components/ghpr/ghpr-animal-monitoring-dialog';
import { GhprModuleNav } from '@/components/ghpr/ghpr-module-nav';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { DataTable, Dash } from '@/components/shell/data-table';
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
import {
    getGhprStats,
    listGhprReports,
    type GhprWilayahFilter,
} from '@/lib/domain/ghpr';
import {
    canEditOrDeleteGhprReport,
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    GHPR_STATUS_LABEL,
    GHPR_STATUS_TONE,
    GHPR_STATUSES,
    isGhprAnimalMonitoringCompleted,
    type GhprAnimalType,
    type GhprExposureCategory,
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
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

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
    }>;
}) {
    const actor = await requireProgram('GHPR');
    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const isDkpppMode = isDkpppOnlyActor(actor);
    const canCreateGhpr = actorHasPermission(actor, 'ghpr:create');
    const canManageAnimalMonitoring =
        actorHasPermission(actor, 'ghpr_hewan:update') ||
        actorHasPermission(actor, 'ghpr:update');
    const canViewRekap = actorHasPermission(actor, 'rekap:view');
    const canManageAnnouncements = actorHasPermission(
        actor,
        'pengumuman:create',
    );

    const wilayah: GhprWilayahFilter | undefined = isCity
        ? sp.wilayah === 'dalam' ||
          sp.wilayah === 'luar' ||
          sp.wilayah === 'semua'
            ? sp.wilayah
            : isDkpppMode
              ? 'dalam'
              : 'semua'
        : undefined;

    const tab: TabKey = isDkpppMode
        ? sp.tab === 'pemantauan_belum' ||
          sp.tab === 'pemantauan_selesai' ||
          sp.tab === 'semua'
            ? sp.tab
            : 'semua'
        : sp.tab === 'tindakan'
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

    const [stats, list, activeAnnouncements, actorRow] = await Promise.all([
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
        canManageAnimalMonitoring
            ? getDb()
                  .select({ name: users.name })
                  .from(users)
                  .where(eq(users.id, actor.userId))
                  .limit(1)
            : Promise.resolve([]),
    ]);
    const defaultOfficerName = actorRow[0]?.name ?? actor.email;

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
        if (nextWilayah && (isDkpppMode ? nextWilayah !== 'dalam' : nextWilayah !== 'semua')) {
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

    const tabs: Array<{ key: TabKey; label: string; count?: number }> =
        isDkpppMode
            ? [
                  { key: 'semua', label: 'Semua Kasus', count: stats.total },
                  {
                      key: 'pemantauan_belum',
                      label: 'Perlu Pemantauan',
                      count: stats.animalPending,
                  },
                  {
                      key: 'pemantauan_selesai',
                      label: 'Selesai Pantau',
                      count: stats.animalCompleted,
                  },
              ]
            : [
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

    const hasFilters = Boolean(search || exposureCategory || animalType || status);

    return (
        <PageBody>
            <PageHeader
                title={
                    isDkpppMode
                        ? 'Pemantauan Hewan GHPR (DKPPP)'
                        : 'Surveilans GHPR'
                }
                context={
                    isDkpppMode
                        ? 'Database kasus GHPR tingkat kota & tindak lanjut observasi hewan penular rabies (HPR) 14 hari.'
                        : 'Pemantauan kasus gigitan hewan penular rabies, jadwal VAR, dan observasi 14 hari.'
                }
                aside={
                    canCreateGhpr ? (
                        <Button asChild size="sm">
                            <Link href="/ghpr/baru">
                                <Plus className="size-3.5" aria-hidden />
                                Lapor GHPR
                            </Link>
                        </Button>
                    ) : undefined
                }
            >
                <GhprModuleNav
                    active="kasus"
                    role={actor.role}
                    canViewStock={actorHasPermission(actor, 'stok:view')}
                    canViewRekap={canViewRekap}
                    canViewPemantauan={actorHasPermission(
                        actor,
                        'ghpr_hewan:view',
                    )}
                />
            </PageHeader>

            <PageContent className="space-y-5">
                <AnnouncementBoard
                    announcements={activeAnnouncements}
                    role={actor.role}
                    canManage={canManageAnnouncements}
                />
                {isDkpppMode ? (
                    <StatRow className="grid-cols-2 lg:grid-cols-4">
                        <Stat
                            label="Total Kasus"
                            value={stats.total}
                            icon={ClipboardList}
                            hint={
                                wilayah === 'dalam'
                                    ? 'Dalam wilayah kota'
                                    : wilayah === 'luar'
                                      ? 'Kasus luar wilayah'
                                      : 'Seluruh kasus tercatat'
                            }
                        />
                        <Stat
                            label="Perlu Pemantauan"
                            value={stats.animalPending}
                            signal={stats.animalPending > 0 ? 'warn' : 'good'}
                            icon={Clock}
                            hint="Belum selesai observasi 14 hari"
                        />
                        <Stat
                            label="Selesai Pantau"
                            value={stats.animalCompleted}
                            signal={stats.animalCompleted > 0 ? 'good' : 'neutral'}
                            icon={CheckCircle2}
                            hint="Tindak lanjut DKPPP tercatat"
                        />
                        <Stat
                            label="Gejala / Mati / Lab (+)"
                            value={stats.animalAlert}
                            signal={stats.animalAlert > 0 ? 'bad' : 'neutral'}
                            icon={
                                stats.animalAlert > 0
                                    ? AlertTriangle
                                    : ShieldAlert
                            }
                            hint="Prioritas respons veteriner & KLB"
                        />
                    </StatRow>
                ) : (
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
                )}

                <Panel>
                    {/* Queue Tabs + Region Pill + Active Filter Bar */}
                    <div className="space-y-3 border-b border-[var(--rule)] px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <div
                                    role="navigation"
                                    aria-label="Filter antrean kasus GHPR"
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
                                                    <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.2 font-mono text-[11px] tabular-nums text-muted-foreground">
                                                        {formatNumber(t.count)}
                                                    </span>
                                                )}
                                            </Link>
                                        );
                                    })}
                                </div>

                                {isCity && wilayah && (
                                    <div
                                        role="navigation"
                                        aria-label="Filter wilayah kasus GHPR"
                                        className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                                    >
                                        {(
                                            [
                                                {
                                                    key: 'dalam',
                                                    label: 'Dalam Wilayah Kota',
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
                                                        'inline-flex h-8 items-center rounded-[calc(var(--radius-control)-2px)] px-2.5 text-[12px] font-medium transition-colors',
                                                        active
                                                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] shadow-2xs'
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
                            <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                                {formatNumber(list.total)} kasus
                            </span>
                        </div>

                        <AutoFilterForm
                            action="/ghpr"
                            className="flex flex-wrap items-center gap-2"
                        >
                            {tab !== 'semua' && (
                                <input type="hidden" name="tab" value={tab} />
                            )}
                            {wilayah &&
                                (isDkpppMode
                                    ? wilayah !== 'dalam'
                                    : wilayah !== 'semua') && (
                                    <input
                                        type="hidden"
                                        name="wilayah"
                                        value={wilayah}
                                    />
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
                                    aria-label="Cari kasus GHPR"
                                />
                            </InputGroup>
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
                                <Button asChild variant="ghost" size="sm">
                                    <Link
                                        href={buildHref({
                                            page: 1,
                                            resetFilters: true,
                                        })}
                                    >
                                        Reset
                                    </Link>
                                </Button>
                            )}
                        </AutoFilterForm>
                    </div>

                    <DataTable
                        rows={list.rows}
                        minWidth={840}
                        empty="Belum ada laporan kasus GHPR yang sesuai filter saat ini."
                        caption="Daftar kasus gigitan hewan penular rabies (GHPR)"
                        columns={[
                            {
                                key: 'number',
                                header: 'Pasien & No. Laporan',
                                cell: (r) => (
                                    <div className="space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Link
                                                href={`/ghpr/${r.id}`}
                                                className="font-mono text-[12.5px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
                                            >
                                                {r.reportNumber}
                                            </Link>
                                            {r.isKlbAlert && (
                                                <Badge
                                                    variant="destructive"
                                                    className="text-[10px]"
                                                >
                                                    KLB LYSSA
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
                                cell: (r) => {
                                    const outside =
                                        !r.assignedPuskesmasName ||
                                        Boolean(r.crossBorderTargetCity?.trim());
                                    const locKel =
                                        r.incidentKelurahan ?? r.kelurahan;
                                    const locKec =
                                        r.incidentKecamatan ?? r.kecamatan;
                                    return (
                                        <div className="space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <p className="text-[12.5px] text-foreground">
                                                    {formatDate(r.incidentAt)}
                                                </p>
                                                {outside && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-amber-500/40 bg-amber-50 text-[10px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                                    >
                                                        Luar Wilayah
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {locKel ? (
                                                    `Kel. ${locKel}`
                                                ) : (
                                                    <Dash />
                                                )}
                                                {locKec
                                                    ? `, Kec. ${locKec}`
                                                    : ''}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'animal',
                                header: 'Hewan & Pajanan',
                                cell: (r) => (
                                    <div className="space-y-1">
                                        <p className="text-[12.5px] font-medium text-foreground">
                                            {GHPR_ANIMAL_LABEL[r.animalType]} ·{' '}
                                            <span className="font-normal text-muted-foreground">
                                                {r.animalOwnership === 'LIAR'
                                                    ? 'Liar'
                                                    : 'Peliharaan'}
                                            </span>
                                        </p>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Badge
                                                variant="outline"
                                                className={
                                                    r.exposureCategory ===
                                                    'KATEGORI_3'
                                                        ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                                        : r.exposureCategory ===
                                                            'KATEGORI_2'
                                                          ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                                          : ''
                                                }
                                            >
                                                {formatGhprExposureLabel(
                                                    r.exposureCategory,
                                                    r.isHighRiskWound,
                                                )}
                                            </Badge>
                                        </div>
                                    </div>
                                ),
                            },
                            {
                                key: 'var',
                                header: isDkpppMode
                                    ? 'Pemantauan Hewan (14H)'
                                    : 'VAR / SAR & Obs 14H',
                                cell: (r) => {
                                    const animalCompleted =
                                        isGhprAnimalMonitoringCompleted(
                                            r.observationResult,
                                        );
                                    if (isDkpppMode) {
                                        return (
                                            <div className="max-w-[240px] space-y-1 text-[12px]">
                                                <StatusText
                                                    tone={
                                                        GHPR_OBSERVATION_TONE[
                                                            r.observationResult
                                                        ]
                                                    }
                                                >
                                                    {
                                                        GHPR_OBSERVATION_LABEL[
                                                            r.observationResult
                                                        ]
                                                    }
                                                </StatusText>
                                                {animalCompleted &&
                                                    r.disnakOfficerName && (
                                                        <p className="text-[11px] font-medium text-foreground">
                                                            {
                                                                r.disnakOfficerName
                                                            }
                                                            {r.animalMonitoringCompletedAt
                                                                ? ` · ${formatDate(r.animalMonitoringCompletedAt)}`
                                                                : ''}
                                                        </p>
                                                    )}
                                                {r.observationNotes && (
                                                    <p className="line-clamp-2 text-[11px] text-muted-foreground">
                                                        {r.observationNotes}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    }
                                    return (
                                        <div className="space-y-0.5 text-[12px]">
                                            <p className="font-medium text-foreground">
                                                {r.varGiven
                                                    ? `VAR ${r.dosesCompleted}/${r.dosesTotalActive}`
                                                    : 'Tanpa VAR'}
                                                {r.sarGiven ? ' + SAR' : ''}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                {
                                                    GHPR_OBSERVATION_LABEL[
                                                        r.observationResult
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
                                cell: (r) => (
                                    <div className="space-y-0.5 text-[12px]">
                                        <p className="font-medium text-foreground">
                                            {r.assignedPuskesmasName ??
                                                'Belum dipetakan'}
                                        </p>
                                        {r.rabiesCenterName &&
                                        r.rabiesCenterName !==
                                            r.assignedPuskesmasName ? (
                                            <p className="text-[11px] text-[var(--accent)]">
                                                RC: {r.rabiesCenterName}
                                            </p>
                                        ) : (
                                            <p className="text-[11px] text-muted-foreground">
                                                Pelapor:{' '}
                                                {r.sourceFacilityName ?? '-'}
                                            </p>
                                        )}
                                    </div>
                                ),
                            },
                            {
                                key: 'status',
                                header: isDkpppMode ? 'Tindak Lanjut' : 'Status',
                                align: 'right',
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
                                            reportInstitutionId: r.institutionId,
                                            status: r.status,
                                        });
                                    const canTinjutRow =
                                        canManageAnimalMonitoring &&
                                        r.status !== 'DRAFT';
                                    const locationLabel = [
                                        r.incidentKelurahan ?? r.kelurahan
                                            ? `Kel. ${r.incidentKelurahan ?? r.kelurahan}`
                                            : null,
                                        r.incidentKecamatan ?? r.kecamatan
                                            ? `Kec. ${r.incidentKecamatan ?? r.kecamatan}`
                                            : null,
                                        r.crossBorderTargetCity ??
                                            r.incidentKota ??
                                            r.kota,
                                    ]
                                        .filter(Boolean)
                                        .join(', ') || '-';
                                    const animalSummary = `${GHPR_ANIMAL_LABEL[r.animalType]} (${r.animalOwnership === 'LIAR' ? 'Liar' : 'Peliharaan'})`;
                                    return (
                                        <div className="flex flex-wrap items-center justify-end gap-2">
                                            {!isDkpppMode && (
                                                <StatusText
                                                    tone={
                                                        GHPR_STATUS_TONE[
                                                            r.status
                                                        ]
                                                    }
                                                >
                                                    {GHPR_STATUS_LABEL[r.status]}
                                                </StatusText>
                                            )}
                                            {canTinjutRow && (
                                                <GhprAnimalMonitoringDialog
                                                    reportId={r.id}
                                                    reportNumber={r.reportNumber}
                                                    incidentAt={r.incidentAt}
                                                    locationLabel={locationLabel}
                                                    animalSummary={animalSummary}
                                                    observationTargetEndDate={
                                                        r.observationTargetEndDate
                                                    }
                                                    currentResult={
                                                        r.observationResult
                                                    }
                                                    currentNotes={
                                                        r.observationNotes
                                                    }
                                                    currentOfficerName={
                                                        r.disnakOfficerName
                                                    }
                                                    currentLabTested={
                                                        r.labSpecimenTested
                                                    }
                                                    currentLabResult={
                                                        r.labSpecimenResult
                                                    }
                                                    defaultOfficerName={
                                                        defaultOfficerName
                                                    }
                                                    triggerVariant="row"
                                                />
                                            )}
                                            {canEdit && (
                                                <Button
                                                    asChild
                                                    variant="ghost"
                                                    size="xs"
                                                    aria-label={`Ubah laporan ${r.reportNumber}`}
                                                    title={`Ubah laporan ${r.reportNumber}`}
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
                                            >
                                                <Link href={`/ghpr/${r.id}`}>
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
                </Panel>
            </PageContent>
        </PageBody>
    );
}
