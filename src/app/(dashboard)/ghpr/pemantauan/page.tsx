import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    Clock,
    PawPrint,
    Search,
    ShieldAlert,
} from 'lucide-react';
import { eq } from 'drizzle-orm';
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
import {
    getGhprStats,
    listGhprReports,
    type GhprWilayahFilter,
} from '@/lib/domain/ghpr';
import {
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    isGhprAnimalMonitoringCompleted,
    type GhprAnimalType,
    type GhprExposureCategory,
} from '@/lib/domain/ghpr-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { actorHasPermission, requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

type TabKey =
    | 'semua'
    | 'pemantauan_belum'
    | 'pemantauan_selesai'
    | 'pemantauan_alert';

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

function getH14DeadlineBadge(
    targetEndDate: Date | null,
    isCompleted: boolean,
    nowMs: number,
) {
    if (!targetEndDate || isCompleted) return null;
    const diffDays = Math.ceil(
        (targetEndDate.getTime() - nowMs) / (1000 * 60 * 60 * 24),
    );
    if (diffDays < 0) {
        return {
            label: `Lewat ${Math.abs(diffDays)} hari (H-14)`,
            tone: 'overdue' as const,
        };
    }
    if (diffDays === 0) {
        return {
            label: 'Jatuh tempo H-14 hari ini',
            tone: 'warn' as const,
        };
    }
    if (diffDays <= 3) {
        return {
            label: `Sisa ${diffDays} hari (H-14)`,
            tone: 'warn' as const,
        };
    }
    return {
        label: `Target H-14: ${formatDate(targetEndDate)}`,
        tone: 'neutral' as const,
    };
}

async function readServerNowMs(): Promise<number> {
    return Date.now();
}

export default async function GhprAnimalMonitoringPage({
    searchParams,
}: {
    searchParams: Promise<{
        tab?: string;
        wilayah?: string;
        cat?: string;
        animal?: string;
        q?: string;
        page?: string;
    }>;
}) {
    const actor = await requireProgram('GHPR');
    if (!actorHasPermission(actor, 'ghpr_hewan:view')) {
        redirect('/ghpr?error=unauthorized');
    }

    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canManageAnimalMonitoring =
        actorHasPermission(actor, 'ghpr_hewan:update') ||
        actorHasPermission(actor, 'ghpr:update');
    const canViewRekap = actorHasPermission(actor, 'rekap:view');
    const canViewStock = actorHasPermission(actor, 'stok:view');

    const wilayah: GhprWilayahFilter | undefined = isCity
        ? sp.wilayah === 'dalam' ||
          sp.wilayah === 'luar' ||
          sp.wilayah === 'semua'
            ? sp.wilayah
            : 'dalam'
        : undefined;

    const tab: TabKey =
        sp.tab === 'pemantauan_belum' ||
        sp.tab === 'pemantauan_selesai' ||
        sp.tab === 'pemantauan_alert' ||
        sp.tab === 'semua'
            ? sp.tab
            : 'semua';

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

    const [stats, list, actorRow, nowMs] = await Promise.all([
        getGhprStats(actor, { wilayah, excludeDrafts: true }),
        listGhprReports(actor, {
            tab,
            wilayah,
            exposureCategory,
            animalType,
            search,
            page,
            perPage: 25,
            excludeDrafts: true,
        }),
        canManageAnimalMonitoring
            ? getDb()
                  .select({ name: users.name })
                  .from(users)
                  .where(eq(users.id, actor.userId))
                  .limit(1)
            : Promise.resolve([]),
        readServerNowMs(),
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
        if (nextWilayah && nextWilayah !== 'dalam') {
            params.set('wilayah', nextWilayah);
        }
        if (!overrides.resetFilters) {
            if (exposureCategory) params.set('cat', exposureCategory);
            if (animalType) params.set('animal', animalType);
            if (search) params.set('q', search);
        }
        if (overrides.page && overrides.page > 1) {
            params.set('page', String(overrides.page));
        }
        const qs = params.toString();
        return qs ? `/ghpr/pemantauan?${qs}` : '/ghpr/pemantauan';
    }

    const tabs: Array<{ key: TabKey; label: string; count: number }> = [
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
        {
            key: 'pemantauan_alert',
            label: 'Alert Veteriner',
            count: stats.animalAlert,
        },
    ];

    const hasFilters = Boolean(search || exposureCategory || animalType);

    return (
        <PageBody>
            <PageHeader
                title="Pemantauan Hewan GHPR (DKPPP)"
                context="Database pemantauan hewan penular rabies (HPR) 14 hari tingkat kota & tindak lanjut lintas sektor DKPPP."
                aside={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/ghpr">
                            <PawPrint className="size-3.5" aria-hidden />
                            Daftar Kasus GHPR
                        </Link>
                    </Button>
                }
            >
                <GhprModuleNav
                    active="pemantauan"
                    role={actor.role}
                    canViewStock={canViewStock}
                    canViewRekap={canViewRekap}
                    canViewPemantauan
                />
            </PageHeader>

            <PageContent className="space-y-5">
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
                        hint="Menunggu / dalam observasi 14 hari"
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
                            stats.animalAlert > 0 ? AlertTriangle : ShieldAlert
                        }
                        hint="Prioritas respons veteriner & KLB"
                    />
                </StatRow>

                <Panel>
                    <div className="space-y-3 border-b border-[var(--rule)] px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <div
                                    role="navigation"
                                    aria-label="Filter status pemantauan hewan"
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
                                                <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.2 font-mono text-[11px] tabular-nums text-muted-foreground">
                                                    {formatNumber(t.count)}
                                                </span>
                                            </Link>
                                        );
                                    })}
                                </div>

                                {isCity && wilayah && (
                                    <div
                                        role="navigation"
                                        aria-label="Filter wilayah pemantauan hewan"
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
                            action="/ghpr/pemantauan"
                            className="flex flex-wrap items-center gap-2"
                        >
                            {tab !== 'semua' && (
                                <input type="hidden" name="tab" value={tab} />
                            )}
                            {wilayah && wilayah !== 'dalam' && (
                                <input
                                    type="hidden"
                                    name="wilayah"
                                    value={wilayah}
                                />
                            )}
                            <InputGroup className="h-8 w-full sm:w-[260px]">
                                <InputGroupAddon>
                                    <Search className="size-3.5" aria-hidden />
                                </InputGroupAddon>
                                <InputGroupInput
                                    type="search"
                                    name="q"
                                    defaultValue={search ?? ''}
                                    placeholder="Cari pasien, no. laporan, kelurahan…"
                                    aria-label="Cari kasus pemantauan hewan"
                                />
                            </InputGroup>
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
                        minWidth={880}
                        empty="Belum ada kasus GHPR yang perlu dipantau pada filter saat ini."
                        caption="Daftar pemantauan hewan penular rabies (HPR) 14 hari"
                        columns={[
                            {
                                key: 'case',
                                header: 'Kasus & Pasien',
                                cell: (r) => {
                                    const animalCompleted =
                                        isGhprAnimalMonitoringCompleted(
                                            r.observationResult,
                                        );
                                    const deadline = getH14DeadlineBadge(
                                        r.observationTargetEndDate,
                                        animalCompleted,
                                        nowMs,
                                    );
                                    return (
                                        <div className="space-y-1">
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
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span>
                                                    Kejadian:{' '}
                                                    {formatDate(r.incidentAt)}
                                                </span>
                                                {deadline && (
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'text-[10px]',
                                                            deadline.tone ===
                                                                'overdue'
                                                                ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                                                : deadline.tone ===
                                                                    'warn'
                                                                  ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                                                  : 'text-muted-foreground',
                                                        )}
                                                    >
                                                        {deadline.label}
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'location',
                                header: 'Lokasi Kejadian & Wilayah',
                                cell: (r) => {
                                    const outside =
                                        !r.assignedPuskesmasName ||
                                        Boolean(r.crossBorderTargetCity?.trim());
                                    const locKel =
                                        r.incidentKelurahan ?? r.kelurahan;
                                    const locKec =
                                        r.incidentKecamatan ?? r.kecamatan;
                                    const locCity =
                                        r.crossBorderTargetCity ??
                                        r.incidentKota ??
                                        r.kota;
                                    return (
                                        <div className="space-y-0.5 text-[12px]">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="font-medium text-foreground">
                                                    {locKel ? (
                                                        `Kel. ${locKel}`
                                                    ) : (
                                                        <Dash />
                                                    )}
                                                    {locKec
                                                        ? `, Kec. ${locKec}`
                                                        : ''}
                                                </span>
                                                {outside && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-amber-500/40 bg-amber-50 text-[10px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                                    >
                                                        Luar Wilayah
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-muted-foreground">
                                                {locCity ?? 'Kota Cirebon'} ·{' '}
                                                {r.assignedPuskesmasName ??
                                                    'Belum dipetakan'}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'animal',
                                header: 'Hewan Penular (HPR)',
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
                                ),
                            },
                            {
                                key: 'monitoring',
                                header: 'Pemantauan Hewan (14H)',
                                cell: (r) => {
                                    const animalCompleted =
                                        isGhprAnimalMonitoringCompleted(
                                            r.observationResult,
                                        );
                                    return (
                                        <div className="max-w-[260px] space-y-1 text-[12px]">
                                            <div className="flex flex-wrap items-center gap-1.5">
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
                                                {r.labSpecimenTested && (
                                                    <Badge
                                                        variant={
                                                            r.labSpecimenResult ===
                                                            'POSITIVE'
                                                                ? 'destructive'
                                                                : 'outline'
                                                        }
                                                        className="text-[10px]"
                                                    >
                                                        Lab:{' '}
                                                        {r.labSpecimenResult ===
                                                        'POSITIVE'
                                                            ? 'Positif (+)'
                                                            : r.labSpecimenResult ===
                                                                'NEGATIVE'
                                                              ? 'Negatif (-)'
                                                              : 'Menunggu'}
                                                    </Badge>
                                                )}
                                            </div>
                                            {animalCompleted &&
                                                r.disnakOfficerName && (
                                                    <p className="text-[11px] font-medium text-foreground">
                                                        {r.disnakOfficerName}
                                                        {r.animalMonitoringCompletedAt
                                                            ? ` · ${formatDate(r.animalMonitoringCompletedAt)}`
                                                            : ''}
                                                    </p>
                                                )}
                                            {r.observationNotes ? (
                                                <p className="line-clamp-2 text-[11px] text-muted-foreground">
                                                    {r.observationNotes}
                                                </p>
                                            ) : (
                                                <p className="text-[11px] italic text-muted-foreground">
                                                    Belum ada catatan pemantauan
                                                </p>
                                            )}
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'action',
                                header: 'Tindak Lanjut',
                                align: 'right',
                                cell: (r) => {
                                    const locationLabel =
                                        [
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
                                            {canManageAnimalMonitoring && (
                                                <GhprAnimalMonitoringDialog
                                                    reportId={r.id}
                                                    reportNumber={r.reportNumber}
                                                    incidentAt={r.incidentAt}
                                                    locationLabel={
                                                        locationLabel
                                                    }
                                                    animalSummary={
                                                        animalSummary
                                                    }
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
                                            <Button
                                                asChild
                                                variant="outline"
                                                size="xs"
                                            >
                                                <Link href={`/ghpr/${r.id}`}>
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
                        info={{
                            page: list.page,
                            perPage: list.perPage,
                            total: list.total,
                        }}
                        label="kasus pemantauan hewan"
                        buildHref={(p) => buildHref({ page: p })}
                    />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
