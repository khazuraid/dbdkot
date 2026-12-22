import {
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    Clock,
    FileEdit,
    Info,
    Search,
    ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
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
import {
    type GhprWilayahFilter,
    getGhprStats,
    listGhprReports,
} from '@/lib/domain/ghpr';
import {
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_EXPOSURE_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    type GhprAnimalType,
    type GhprExposureCategory,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
import { formatDate, formatNumber } from '@/lib/format';
import {
    canInputGhprAnimalMonitoring,
    canViewGhprAnimalMonitoring,
} from '@/lib/permissions';
import { requireProgram } from '@/lib/session';
import { cn } from '@/lib/utils';

export const instant = false;

type TabKey =
    | 'semua'
    | 'pemantauan_belum'
    | 'pemantauan_selesai'
    | 'pemantauan_alert';

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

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

function getH14ProgressPct(
    incidentAt: Date,
    targetEndDate: Date | null,
    nowMs: number,
): number {
    const startMs = incidentAt.getTime();
    const endMs = targetEndDate
        ? targetEndDate.getTime()
        : startMs + 14 * 24 * 60 * 60 * 1000;
    const totalMs = Math.max(1, endMs - startMs);
    return Math.max(
        0,
        Math.min(100, Math.round(((nowMs - startMs) / totalMs) * 100)),
    );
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
    if (!canViewGhprAnimalMonitoring(actor)) {
        redirect('/ghpr?error=unauthorized');
    }

    const sp = await searchParams;
    const isCity = actor.role === 'DINKES' || actor.role === 'ADMIN';
    const canManageAnimalMonitoring = canInputGhprAnimalMonitoring(actor);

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

    const [stats, list, nowMs] = await Promise.all([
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
        readServerNowMs(),
    ]);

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
                context="Workspace khusus petugas DKPPP untuk observasi hewan penular rabies (HPR) 14 hari, spesimen lab veteriner, dan koordinasi lapangan."
            />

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

                {!canManageAnimalMonitoring && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-4 py-2.5 text-[12.5px] text-[var(--pill-info-ink)]"
                    >
                        <Info
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden
                        />
                        <p>
                            <strong>Mode Baca-Saja</strong> — Pencatatan &amp;
                            simpan{' '}
                            <strong>
                                Pemantauan Hewan 14 Hari (Tindak Lanjut DKPPP)
                            </strong>{' '}
                            aktif khusus untuk akun Admin, Dinas Kesehatan, atau
                            petugas DKPPP.
                        </p>
                    </div>
                )}

                <Panel>
                    <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                                <nav
                                    aria-label="Filter status pemantauan hewan"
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
                                            </Link>
                                        );
                                    })}
                                </nav>

                                {isCity && wilayah && (
                                    <div
                                        role="navigation"
                                        aria-label="Filter wilayah pemantauan hewan"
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
                            action="/ghpr/pemantauan"
                            className="flex flex-wrap items-center gap-2 px-4 py-3"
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
                            <InputGroup className="h-9 w-full sm:min-w-[280px] sm:max-w-[360px] sm:flex-1">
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
                                <Button
                                    asChild
                                    variant="ghost"
                                    size="sm"
                                    className="h-9 active:scale-[0.97]"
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
                                    : undefined
                            }
                        >
                            {hasFilters
                                ? 'Tidak ada kasus pemantauan hewan yang sesuai dengan filter saat ini.'
                                : 'Belum ada kasus GHPR yang memerlukan pemantauan hewan pada filter wilayah ini.'}
                        </Empty>
                    ) : (
                        <>
                            <DataTable
                                rows={list.rows}
                                minWidth={980}
                                empty={null}
                                caption="Daftar pemantauan hewan penular rabies (HPR) 14 hari"
                                columns={[
                                    {
                                        key: 'case',
                                        header: 'Korban & No. Laporan',
                                        sortBy: (r) => r.patientName,
                                        cell: (r) => (
                                            <div className="min-w-0 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Link
                                                        href={`/ghpr/pemantauan/${r.id}`}
                                                        className="block max-w-[230px] truncate text-[13px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                                        title={r.patientName}
                                                    >
                                                        {r.patientName}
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
                                                <p className="truncate font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                                    {r.reportNumber}{' '}
                                                    <span className="font-sans">
                                                        · {r.patientGender},{' '}
                                                        {r.patientAge} th ·{' '}
                                                        {formatDate(
                                                            r.incidentAt,
                                                        )}
                                                    </span>
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'location',
                                        header: 'Lokasi Kejadian & Wilayah',
                                        sortBy: (r) =>
                                            r.incidentKelurahan ??
                                            r.kelurahan ??
                                            '',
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
                                            const locCity =
                                                r.crossBorderTargetCity ??
                                                r.incidentKota ??
                                                r.kota;
                                            return (
                                                <div className="min-w-0 space-y-0.5 text-[12px]">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-medium whitespace-nowrap text-foreground">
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
                                                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[10px] whitespace-nowrap text-[var(--pill-warning-ink)]"
                                                            >
                                                                Luar Wilayah
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="max-w-[210px] truncate text-[11.5px] text-muted-foreground">
                                                        {locCity ??
                                                            'Kota Cirebon'}{' '}
                                                        ·{' '}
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
                                        sortBy: (r) => r.animalType,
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
                                        key: 'monitoring',
                                        header: 'Pemantauan Hewan 14 Hari (DKPPP)',
                                        sortBy: (r) => r.observationResult,
                                        cell: (r) => {
                                            const animalCompleted =
                                                isGhprAnimalMonitoringCompleted(
                                                    r.observationResult,
                                                );
                                            const deadline =
                                                getH14DeadlineBadge(
                                                    r.observationTargetEndDate,
                                                    animalCompleted,
                                                    nowMs,
                                                );
                                            const pct = getH14ProgressPct(
                                                r.incidentAt,
                                                r.observationTargetEndDate,
                                                nowMs,
                                            );
                                            return (
                                                <div className="min-w-[230px] max-w-[280px] space-y-1.5 text-[12px]">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <StatusText
                                                            tone={
                                                                GHPR_OBSERVATION_TONE[
                                                                    r
                                                                        .observationResult
                                                                ]
                                                            }
                                                        >
                                                            {
                                                                GHPR_OBSERVATION_LABEL[
                                                                    r
                                                                        .observationResult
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
                                                                className={cn(
                                                                    'text-[10.5px] whitespace-nowrap',
                                                                    r.labSpecimenResult ===
                                                                        'NEGATIVE' &&
                                                                        'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
                                                                    r.labSpecimenResult !==
                                                                        'POSITIVE' &&
                                                                        r.labSpecimenResult !==
                                                                            'NEGATIVE' &&
                                                                        'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                                                )}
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
                                                    {!animalCompleted && (
                                                        <div className="space-y-1">
                                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                                <div
                                                                    className={cn(
                                                                        'h-full rounded-full transition-[width] duration-200 ease-[var(--ease-out)]',
                                                                        deadline?.tone ===
                                                                            'overdue'
                                                                            ? 'bg-[var(--negative)]'
                                                                            : 'bg-[var(--warning)]',
                                                                    )}
                                                                    style={{
                                                                        width: `${pct}%`,
                                                                    }}
                                                                />
                                                            </div>
                                                            {deadline && (
                                                                <span
                                                                    className={cn(
                                                                        'inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap tabular-nums',
                                                                        deadline.tone ===
                                                                            'overdue'
                                                                            ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                                            : deadline.tone ===
                                                                                'warn'
                                                                              ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                                              : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                                                                    )}
                                                                >
                                                                    {
                                                                        deadline.label
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                    {animalCompleted &&
                                                        r.disnakOfficerName && (
                                                            <p className="text-[11px] font-medium text-foreground tabular-nums">
                                                                {
                                                                    r.disnakOfficerName
                                                                }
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
                                                        <p className="text-[11px] text-muted-foreground italic">
                                                            Belum ada catatan
                                                            DKPPP
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        },
                                    },
                                    {
                                        key: 'aksi',
                                        header: 'Aksi',
                                        align: 'right',
                                        sortable: false,
                                        cell: (r) => {
                                            const animalCompleted =
                                                isGhprAnimalMonitoringCompleted(
                                                    r.observationResult,
                                                );
                                            return (
                                                <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                                                    {canManageAnimalMonitoring ? (
                                                        <Button
                                                            asChild
                                                            size="sm"
                                                            variant={
                                                                animalCompleted
                                                                    ? 'outline'
                                                                    : 'default'
                                                            }
                                                        >
                                                            <Link
                                                                href={`/ghpr/pemantauan/${r.id}#tindak-lanjut-dkppp`}
                                                            >
                                                                {animalCompleted ? (
                                                                    <>
                                                                        <FileEdit
                                                                            className="size-3.5"
                                                                            aria-hidden
                                                                        />
                                                                        Ubah
                                                                        Pemantauan
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <CheckCircle2
                                                                            className="size-3.5"
                                                                            aria-hidden
                                                                        />
                                                                        Selesai
                                                                        Pemantauan
                                                                    </>
                                                                )}
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                        >
                                                            <Link
                                                                href={`/ghpr/pemantauan/${r.id}`}
                                                            >
                                                                Detail
                                                            </Link>
                                                        </Button>
                                                    )}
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
                        </>
                    )}
                </Panel>
            </PageContent>
        </PageBody>
    );
}
