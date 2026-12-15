'use client';

import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    BarChart3,
    Building2,
    Calendar,
    ChevronRight,
    Clock,
    Download,
    FileSpreadsheet,
    Loader2,
    MapPin,
    RotateCcw,
    Search,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { RekapBreadcrumb } from '@/components/reports/rekap/rekap-breadcrumb';
import { Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_EXPOSURE_LABEL,
    type GhprAnimalType,
    type GhprExposureCategory,
} from '@/lib/domain/ghpr-labels';
import {
    GHPR_STRATIFICATION_LABEL,
    type GhprAgeGroupFilter,
    type GhprGroupBy,
    type GhprRekapTab,
    type GhprStratificationStatus,
    type GhprSurveillanceRekapResult,
} from '@/lib/domain/ghpr-rekap-types';
import {
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    PERIOD_TYPES,
    todayJakartaParts,
    type PeriodSpec,
    type PeriodType,
} from '@/lib/domain/report-period';
import type {
    DrillKey,
    WilayahKelurahanOption,
    WilayahScope,
} from '@/lib/domain/surveillance-types';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type Props = {
    activeTab: GhprRekapTab;
    data: GhprSurveillanceRekapResult;
    userRole: string;
    availableYears: number[];
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    dailyMonthOverride?: number;
};

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

const STRAT_BADGE_CLASS: Record<GhprStratificationStatus, string> = {
    SIAGA_RABIES:
        'border-rose-500/40 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
    RAWAN_BERULANG:
        'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    SPORADIS:
        'border-sky-500/40 bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
    BEBAS: 'border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
};

function defaultSpecForType(
    type: PeriodType,
    year: number,
    refMonth: number,
): PeriodSpec {
    const today = todayJakartaParts();
    if (type === 'harian') {
        const iso =
            year === today.year
                ? today.isoDate
                : `${year}-${String(refMonth).padStart(2, '0')}-01`;
        return { type: 'harian', year, date: iso };
    }
    if (type === 'mingguan') {
        return {
            type: 'mingguan',
            year,
            value: year === today.isoYear ? today.isoWeek : 1,
        };
    }
    if (type === 'triwulan') {
        return {
            type: 'triwulan',
            year,
            value: Math.min(4, Math.max(1, Math.ceil(refMonth / 3))),
        };
    }
    if (type === 'semester') {
        return {
            type: 'semester',
            year,
            value: refMonth <= 6 ? 1 : 2,
        };
    }
    if (type === 'tahunan') {
        return { type: 'tahunan', year };
    }
    return { type: 'bulanan', year, value: refMonth };
}

export function GhprRekapView({
    activeTab,
    data,
    userRole,
    availableYears,
    kelurahanOptions,
    puskesmasOptions,
    dailyMonthOverride,
}: Props) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [searchQuery, setSearchQuery] = useState('');
    const [downloading, setDownloading] = useState(false);
    const [showFilters, setShowFilters] = useState(false);

    const isRs = userRole === 'RUMAH_SAKIT';
    const isPuskesmas = userRole === 'PUSKESMAS';
    const isDinkesOrAdmin = userRole === 'DINKES' || userRole === 'ADMIN';

    const kecamatanOptions = useMemo(
        () =>
            Array.from(
                new Set(kelurahanOptions.map((k) => k.kecamatan)),
            ).sort((a, b) => a.localeCompare(b, 'id')),
        [kelurahanOptions],
    );

    const filteredKelurahan = useMemo(() => {
        if (!data.scope.kecamatan) return kelurahanOptions;
        const norm = data.scope.kecamatan.toLowerCase();
        return kelurahanOptions.filter(
            (k) => k.kecamatan.toLowerCase() === norm,
        );
    }, [kelurahanOptions, data.scope.kecamatan]);

    const buildUrlParams = useCallback(
        (overrides: {
            tab?: GhprRekapTab;
            groupBy?: GhprGroupBy;
            period?: PeriodSpec;
            scope?: WilayahScope;
            dailyMonth?: number | null;
            cat?: GhprExposureCategory | '';
            animal?: GhprAnimalType | '';
            jk?: 'L' | 'P' | '';
            umur?: GhprAgeGroupFilter | '';
        }) => {
            const tab = overrides.tab ?? activeTab;
            const gb = overrides.groupBy ?? data.groupBy;
            const period = overrides.period ?? data.periodSpec;
            const scope = overrides.scope ?? data.scope;
            const dm =
                overrides.dailyMonth !== undefined
                    ? overrides.dailyMonth
                    : dailyMonthOverride;
            const cat =
                overrides.cat !== undefined
                    ? overrides.cat
                    : (data.filters.exposureCategory ?? '');
            const animal =
                overrides.animal !== undefined
                    ? overrides.animal
                    : (data.filters.animalType ?? '');
            const jk =
                overrides.jk !== undefined
                    ? overrides.jk
                    : (data.filters.gender ?? '');
            const umur =
                overrides.umur !== undefined
                    ? overrides.umur
                    : (data.filters.ageGroup ?? '');

            const params = new URLSearchParams();
            if (tab !== 'rekap') params.set('tab', tab);
            if (isDinkesOrAdmin && tab === 'rekap' && gb !== 'wilayah') {
                params.set('gb', gb);
            }
            params.set('p', period.type);
            params.set('y', String(period.year));
            if (period.type === 'harian' && period.date) {
                params.set('d', period.date);
            } else if (period.value !== undefined) {
                params.set('v', String(period.value));
            }
            if (!isRs) {
                if (isDinkesOrAdmin && scope.puskesmasId) {
                    params.set('pk', scope.puskesmasId);
                }
                if (scope.kecamatan) params.set('kec', scope.kecamatan);
                if (scope.kelurahanId) params.set('kel', scope.kelurahanId);
                if (scope.rw) params.set('rw', scope.rw);
                if (scope.rt) params.set('rt', scope.rt);
            }
            if (dm && period.type !== 'bulanan') {
                params.set('dm', String(dm));
            }
            if (cat) params.set('cat', cat);
            if (animal) params.set('animal', animal);
            if (jk) params.set('jk', jk);
            if (umur) params.set('umur', umur);

            return params;
        },
        [
            activeTab,
            data.groupBy,
            data.periodSpec,
            data.scope,
            data.filters.exposureCategory,
            data.filters.animalType,
            data.filters.gender,
            data.filters.ageGroup,
            dailyMonthOverride,
            isDinkesOrAdmin,
            isRs,
        ],
    );

    const navigate = useCallback(
        (overrides: Parameters<typeof buildUrlParams>[0]) => {
            const qs = buildUrlParams(overrides).toString();
            startTransition(() => {
                router.push(qs ? `/ghpr/rekap?${qs}` : '/ghpr/rekap');
            });
        },
        [buildUrlParams, router],
    );

    const handleDrillDown = useCallback(
        (key: DrillKey) => {
            navigate({
                groupBy: key.pk ? 'wilayah' : undefined,
                scope: {
                    puskesmasId: key.pk ?? data.scope.puskesmasId,
                    kecamatan: key.kec,
                    kelurahanId: key.kel,
                    rw: key.rw,
                    rt: key.rt,
                },
            });
        },
        [navigate, data.scope.puskesmasId],
    );

    const handleExportExcel = useCallback(async () => {
        setDownloading(true);
        try {
            const params = buildUrlParams({});
            params.set('type', activeTab);
            const res = await fetch(
                `/api/export/ghpr/excel?${params.toString()}`,
            );
            if (!res.ok) {
                const errBody = await res.json().catch(() => null);
                throw new Error(
                    errBody?.error || 'Gagal mengunduh file Excel GHPR',
                );
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const cd = res.headers.get('Content-Disposition');
            let filename = `REKAP_GHPR_${activeTab.toUpperCase()}_${data.periodFileSlug}.xlsx`;
            if (cd && cd.includes('filename=')) {
                const m = cd.match(/filename="?([^"]+)"?/);
                if (m?.[1]) filename = m[1];
            }
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Laporan Excel GHPR berhasil diunduh.');
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : 'Gagal mengekspor Excel.',
            );
        } finally {
            setDownloading(false);
        }
    }, [activeTab, buildUrlParams, data.periodFileSlug]);

    const tabs: Array<{
        id: GhprRekapTab;
        label: string;
        icon: typeof BarChart3;
    }> = [
        {
            id: 'rekap',
            label: isRs ? 'Rekap Per Tanggal' : 'Rekap GHPR & Umur',
            icon: BarChart3,
        },
        ...(!isRs
            ? [
                  {
                      id: 'faskes' as const,
                      label: 'Penemuan RS & PKM',
                      icon: Building2,
                  },
              ]
            : []),
        {
            id: 'epiweek',
            label: 'Mingguan SKDR',
            icon: Calendar,
        },
        {
            id: 'daily',
            label: 'Harian (Tgl 1–31)',
            icon: FileSpreadsheet,
        },
        ...(isDinkesOrAdmin
            ? [
                  {
                      id: 'stratification' as const,
                      label: 'Rawan 3-Th',
                      icon: MapPin,
                  },
                  {
                      id: 'compliance' as const,
                      label: 'Kepatuhan VAR & 14H',
                      icon: Clock,
                  },
              ]
            : []),
    ];

    const q = searchQuery.trim().toLowerCase();
    const maxWeeks = getIsoWeeksInYear(data.periodSpec.year);

    const filteredRekapRows = useMemo(
        () =>
            q
                ? data.rekap.rows.filter((r) =>
                      r.name.toLowerCase().includes(q),
                  )
                : data.rekap.rows,
        [data.rekap.rows, q],
    );
    const filteredFaskesRows = useMemo(
        () =>
            q
                ? data.faskes.rows.filter((r) =>
                      r.faskesName.toLowerCase().includes(q),
                  )
                : data.faskes.rows,
        [data.faskes.rows, q],
    );
    const filteredEpiRows = useMemo(
        () =>
            q
                ? data.epiweek.rows.filter((r) =>
                      r.name.toLowerCase().includes(q),
                  )
                : data.epiweek.rows,
        [data.epiweek.rows, q],
    );
    const filteredDailyRows = useMemo(
        () =>
            q
                ? data.daily.matrix.rows.filter((r) =>
                      r.name.toLowerCase().includes(q),
                  )
                : data.daily.matrix.rows,
        [data.daily.matrix.rows, q],
    );
    const filteredStratRows = useMemo(
        () =>
            q
                ? data.stratification.rows.filter(
                      (r) =>
                          r.kelurahanName.toLowerCase().includes(q) ||
                          r.kecamatan.toLowerCase().includes(q),
                  )
                : data.stratification.rows,
        [data.stratification.rows, q],
    );
    const filteredComplianceRows = useMemo(
        () =>
            q
                ? data.compliance.rows.filter((r) =>
                      r.facilityName.toLowerCase().includes(q),
                  )
                : data.compliance.rows,
        [data.compliance.rows, q],
    );

    const activeFilterChips = useMemo(() => {
        const chips: Array<{
            key: string;
            label: string;
            onClear: () => void;
        }> = [];
        if (data.scope.puskesmasId) {
            const pkm = puskesmasOptions.find(
                (p) => p.id === data.scope.puskesmasId,
            );
            chips.push({
                key: 'pk',
                label: `PKM: ${pkm?.name ?? data.scope.puskesmasId}`,
                onClear: () =>
                    navigate({
                        scope: { ...data.scope, puskesmasId: undefined },
                    }),
            });
        }
        if (data.scope.kecamatan) {
            chips.push({
                key: 'kec',
                label: `Kec. ${data.scope.kecamatan}`,
                onClear: () =>
                    navigate({
                        scope: {
                            puskesmasId: data.scope.puskesmasId,
                            kecamatan: undefined,
                        },
                    }),
            });
        }
        if (data.scope.kelurahanId) {
            const kel = kelurahanOptions.find(
                (k) => k.id === data.scope.kelurahanId,
            );
            chips.push({
                key: 'kel',
                label: `Kel. ${kel?.name ?? data.scope.kelurahanId}`,
                onClear: () =>
                    navigate({
                        scope: {
                            puskesmasId: data.scope.puskesmasId,
                            kecamatan: data.scope.kecamatan,
                            kelurahanId: undefined,
                        },
                    }),
            });
        }
        if (data.filters.exposureCategory) {
            chips.push({
                key: 'cat',
                label: GHPR_EXPOSURE_LABEL[data.filters.exposureCategory],
                onClear: () => navigate({ cat: '' }),
            });
        }
        if (data.filters.animalType) {
            chips.push({
                key: 'animal',
                label: `HPR: ${GHPR_ANIMAL_LABEL[data.filters.animalType]}`,
                onClear: () => navigate({ animal: '' }),
            });
        }
        if (data.filters.gender) {
            chips.push({
                key: 'jk',
                label: `JK: ${data.filters.gender}`,
                onClear: () => navigate({ jk: '' }),
            });
        }
        if (data.filters.ageGroup) {
            chips.push({
                key: 'umur',
                label:
                    data.filters.ageGroup === 'under15'
                        ? 'Umur < 15 Th'
                        : 'Umur ≥ 15 Th',
                onClear: () => navigate({ umur: '' }),
            });
        }
        return chips;
    }, [
        data.scope,
        data.filters,
        puskesmasOptions,
        kelurahanOptions,
        navigate,
    ]);

    const hasActiveFilter = activeFilterChips.length > 0 || Boolean(searchQuery);

    return (
        <div
            className={cn(
                'min-w-0 space-y-4 transition-opacity duration-150',
                isPending && 'opacity-70',
            )}
        >
            {/* Primary 6-Tab Switcher (Parity dengan Rekap DBD) */}
            <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
                <div
                    role="tablist"
                    aria-label="Jenis tabel rekapitulasi GHPR"
                    className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                role="tab"
                                type="button"
                                aria-selected={active}
                                onClick={() => navigate({ tab: tab.id })}
                                className={cn(
                                    'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                                    active
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                )}
                            >
                                <Icon className="size-3.5" aria-hidden />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {isDinkesOrAdmin && activeTab === 'rekap' && (
                    <div className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[12px]">
                        {(
                            [
                                ['wilayah', 'Per Wilayah'],
                                ['puskesmas', 'Per Puskesmas'],
                                ['kelurahan', 'Per Kelurahan'],
                            ] as const
                        ).map(([val, label]) => (
                            <button
                                key={val}
                                type="button"
                                onClick={() => navigate({ groupBy: val })}
                                className={cn(
                                    'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                                    data.groupBy === val
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Filter & Export Toolbar */}
            <Panel padded className="print:hidden">
                <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            {/* Period Type */}
                            <select
                                aria-label="Jenis periode"
                                value={data.periodSpec.type}
                                onChange={(e) => {
                                    const nextType = e.target
                                        .value as PeriodType;
                                    navigate({
                                        period: defaultSpecForType(
                                            nextType,
                                            data.periodSpec.year,
                                            data.referenceMonth,
                                        ),
                                    });
                                }}
                                className={SELECT_CLS}
                            >
                                {PERIOD_TYPES.map((pt) => (
                                    <option key={pt} value={pt}>
                                        {PERIOD_LABEL[pt]}
                                    </option>
                                ))}
                            </select>

                            {/* Sub-Period Selector */}
                            {data.periodSpec.type === 'harian' && (
                                <Input
                                    type="date"
                                    aria-label="Pilih tanggal"
                                    value={data.periodSpec.date ?? ''}
                                    onChange={(e) => {
                                        const iso = e.target.value;
                                        if (!iso) return;
                                        const yr = Number(iso.slice(0, 4));
                                        navigate({
                                            period: {
                                                type: 'harian',
                                                year: Number.isInteger(yr)
                                                    ? yr
                                                    : data.periodSpec.year,
                                                date: iso,
                                            },
                                        });
                                    }}
                                    className="h-9 w-auto text-[12.5px]"
                                />
                            )}

                            {data.periodSpec.type === 'mingguan' && (
                                <select
                                    aria-label="Pilih minggu ISO"
                                    value={String(data.periodSpec.value ?? 1)}
                                    onChange={(e) =>
                                        navigate({
                                            period: {
                                                type: 'mingguan',
                                                year: data.periodSpec.year,
                                                value: Number(e.target.value),
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    {Array.from(
                                        { length: maxWeeks },
                                        (_, i) => i + 1,
                                    ).map((w) => (
                                        <option key={w} value={String(w)}>
                                            Minggu ke-{w}
                                        </option>
                                    ))}
                                </select>
                            )}

                            {data.periodSpec.type === 'bulanan' && (
                                <select
                                    aria-label="Pilih bulan"
                                    value={String(
                                        data.periodSpec.value ??
                                            data.referenceMonth,
                                    )}
                                    onChange={(e) =>
                                        navigate({
                                            period: {
                                                type: 'bulanan',
                                                year: data.periodSpec.year,
                                                value: Number(e.target.value),
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    {MONTH_NAMES_ID.slice(1).map((mName, i) => (
                                        <option
                                            key={mName}
                                            value={String(i + 1)}
                                        >
                                            {mName}
                                        </option>
                                    ))}
                                </select>
                            )}

                            {data.periodSpec.type === 'triwulan' && (
                                <select
                                    aria-label="Pilih triwulan"
                                    value={String(data.periodSpec.value ?? 1)}
                                    onChange={(e) =>
                                        navigate({
                                            period: {
                                                type: 'triwulan',
                                                year: data.periodSpec.year,
                                                value: Number(e.target.value),
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="1">
                                        TW 1 (Jan–Mar)
                                    </option>
                                    <option value="2">
                                        TW 2 (Apr–Jun)
                                    </option>
                                    <option value="3">
                                        TW 3 (Jul–Sep)
                                    </option>
                                    <option value="4">
                                        TW 4 (Okt–Des)
                                    </option>
                                </select>
                            )}

                            {data.periodSpec.type === 'semester' && (
                                <select
                                    aria-label="Pilih semester"
                                    value={String(data.periodSpec.value ?? 1)}
                                    onChange={(e) =>
                                        navigate({
                                            period: {
                                                type: 'semester',
                                                year: data.periodSpec.year,
                                                value: Number(e.target.value),
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="1">
                                        Semester 1 (Jan–Jun)
                                    </option>
                                    <option value="2">
                                        Semester 2 (Jul–Des)
                                    </option>
                                </select>
                            )}

                            {/* Year */}
                            <select
                                aria-label="Pilih tahun"
                                value={String(data.periodSpec.year)}
                                onChange={(e) => {
                                    const yr = Number(e.target.value);
                                    navigate({
                                        period: {
                                            ...data.periodSpec,
                                            year: yr,
                                        },
                                    });
                                }}
                                className={SELECT_CLS}
                            >
                                {availableYears.map((y) => (
                                    <option key={y} value={String(y)}>
                                        {y}
                                    </option>
                                ))}
                            </select>

                            {/* Override Bulan Harian */}
                            {activeTab === 'daily' &&
                                data.periodSpec.type !== 'bulanan' && (
                                    <select
                                        aria-label="Pilih bulan kalender harian"
                                        value={String(data.daily.month)}
                                        onChange={(e) =>
                                            navigate({
                                                dailyMonth: Number(
                                                    e.target.value,
                                                ),
                                            })
                                        }
                                        className={SELECT_CLS}
                                    >
                                        {MONTH_NAMES_ID.slice(1).map(
                                            (mName, i) => (
                                                <option
                                                    key={mName}
                                                    value={String(i + 1)}
                                                >
                                                    Matriks: {mName}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative w-full sm:w-[200px]">
                                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    aria-label="Cari baris wilayah atau faskes"
                                    value={searchQuery}
                                    onChange={(e) =>
                                        setSearchQuery(e.target.value)
                                    }
                                    placeholder="Cari wilayah / faskes…"
                                    className="h-9 pl-8 text-[12.5px]"
                                />
                            </div>
                            <Button
                                type="button"
                                variant={
                                    showFilters || activeFilterChips.length > 0
                                        ? 'secondary'
                                        : 'outline'
                                }
                                size="sm"
                                aria-expanded={showFilters}
                                onClick={() => setShowFilters((v) => !v)}
                            >
                                <SlidersHorizontal
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Filter
                                {activeFilterChips.length > 0 && (
                                    <span className="ml-1 rounded-full bg-[var(--accent)] px-1.5 py-0.2 font-mono text-[10.5px] text-white tabular-nums">
                                        {activeFilterChips.length}
                                    </span>
                                )}
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={downloading}
                                onClick={handleExportExcel}
                            >
                                {downloading ? (
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <Download
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                )}
                                Unduh Excel
                            </Button>
                        </div>
                    </div>

                    {/* Active Filter Chips */}
                    {activeFilterChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {activeFilterChips.map((chip) => (
                                <button
                                    key={chip.key}
                                    type="button"
                                    onClick={chip.onClear}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-[var(--accent)]"
                                >
                                    <span>{chip.label}</span>
                                    <X
                                        className="size-3 text-muted-foreground"
                                        aria-hidden
                                    />
                                </button>
                            ))}
                            {hasActiveFilter && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => {
                                        setSearchQuery('');
                                        navigate({
                                            scope: {},
                                            cat: '',
                                            animal: '',
                                            jk: '',
                                            umur: '',
                                        });
                                    }}
                                >
                                    <RotateCcw
                                        className="size-3"
                                        aria-hidden
                                    />
                                    Reset semua
                                </Button>
                            )}
                        </div>
                    )}

                    {/* Collapsible Secondary Filter Grid */}
                    {showFilters && (
                        <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--rule)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
                            {isDinkesOrAdmin && puskesmasOptions.length > 0 && (
                                <select
                                    aria-label="Filter Puskesmas"
                                    value={data.scope.puskesmasId ?? ''}
                                    onChange={(e) =>
                                        navigate({
                                            scope: {
                                                puskesmasId:
                                                    e.target.value || undefined,
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="">Semua Puskesmas</option>
                                    {puskesmasOptions.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </select>
                            )}

                            {!isRs &&
                                !isPuskesmas &&
                                kecamatanOptions.length > 0 && (
                                    <select
                                        aria-label="Filter Kecamatan"
                                        value={data.scope.kecamatan ?? ''}
                                        onChange={(e) =>
                                            navigate({
                                                scope: {
                                                    puskesmasId:
                                                        data.scope.puskesmasId,
                                                    kecamatan:
                                                        e.target.value ||
                                                        undefined,
                                                },
                                            })
                                        }
                                        className={SELECT_CLS}
                                    >
                                        <option value="">Semua Kecamatan</option>
                                        {kecamatanOptions.map((k) => (
                                            <option key={k} value={k}>
                                                Kec. {k}
                                            </option>
                                        ))}
                                    </select>
                                )}

                            {!isRs && filteredKelurahan.length > 0 && (
                                <select
                                    aria-label="Filter Kelurahan"
                                    value={data.scope.kelurahanId ?? ''}
                                    onChange={(e) =>
                                        navigate({
                                            scope: {
                                                puskesmasId:
                                                    data.scope.puskesmasId,
                                                kecamatan: data.scope.kecamatan,
                                                kelurahanId:
                                                    e.target.value || undefined,
                                            },
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="">Semua Kelurahan</option>
                                    {filteredKelurahan.map((k) => (
                                        <option key={k.id} value={k.id}>
                                            {k.name}
                                        </option>
                                    ))}
                                </select>
                            )}

                            <select
                                aria-label="Filter Kategori Pajanan"
                                value={data.filters.exposureCategory ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        cat: e.target.value as
                                            | GhprExposureCategory
                                            | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Kategori Pajanan</option>
                                {GHPR_EXPOSURE_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                        {GHPR_EXPOSURE_LABEL[c]}
                                    </option>
                                ))}
                            </select>

                            <select
                                aria-label="Filter Jenis Hewan"
                                value={data.filters.animalType ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        animal: e.target.value as
                                            | GhprAnimalType
                                            | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Jenis HPR</option>
                                {GHPR_ANIMAL_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                        {GHPR_ANIMAL_LABEL[t]}
                                    </option>
                                ))}
                            </select>

                            <select
                                aria-label="Filter Jenis Kelamin"
                                value={data.filters.gender ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        jk: e.target.value as 'L' | 'P' | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">L &amp; P</option>
                                <option value="L">Laki-laki (L)</option>
                                <option value="P">Perempuan (P)</option>
                            </select>

                            <select
                                aria-label="Filter Kelompok Umur"
                                value={data.filters.ageGroup ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        umur: e.target.value as
                                            | GhprAgeGroupFilter
                                            | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Umur</option>
                                <option value="under15">&lt; 15 Tahun</option>
                                <option value="15plus">≥ 15 Tahun</option>
                            </select>
                        </div>
                    )}
                </div>
            </Panel>

            {/* Drill-down Breadcrumb */}
            {!isRs && (
                <RekapBreadcrumb
                    items={data.breadcrumbs}
                    onNavigate={(sc) =>
                        navigate({
                            scope: {
                                puskesmasId: sc.pk,
                                kecamatan: sc.kec,
                                kelurahanId: sc.kel,
                                rw: sc.rw,
                                rt: sc.rt,
                            },
                        })
                    }
                />
            )}

            {/* KPI Strip per Tab */}
            {activeTab === 'stratification' ? (
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Siaga Rabies / Lyssa"
                        value={data.stratification.summary.siagaRabies}
                        signal={
                            data.stratification.summary.siagaRabies > 0
                                ? 'bad'
                                : 'good'
                        }
                        hint="Kelurahan dengan kasus Lyssa / spesimen (+)"
                    />
                    <Stat
                        label="Rawan Berulang (3-Th)"
                        value={data.stratification.summary.rawanBerulang}
                        signal={
                            data.stratification.summary.rawanBerulang > 0
                                ? 'warn'
                                : 'good'
                        }
                        hint="Kasus ≥2 tahun atau ≥3 kasus dlm 3 th"
                    />
                    <Stat
                        label="Sporadis"
                        value={data.stratification.summary.sporadis}
                        hint="Kasus hanya pada 1 tahun"
                    />
                    <Stat
                        label="Bebas Kasus"
                        value={data.stratification.summary.bebas}
                        signal="good"
                        hint={`Dari ${data.stratification.summary.totalKelurahan} kelurahan`}
                    />
                </StatRow>
            ) : activeTab === 'compliance' ? (
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Skor Kepatuhan Total"
                        value={
                            data.compliance.totals.complianceScore !== null
                                ? `${data.compliance.totals.complianceScore}%`
                                : '—'
                        }
                        signal={
                            data.compliance.totals.complianceScore === null
                                ? undefined
                                : data.compliance.totals.complianceScore >= 85
                                  ? 'good'
                                  : data.compliance.totals.complianceScore >= 60
                                    ? 'warn'
                                    : 'bad'
                        }
                        hint={`${data.compliance.totals.totalCases} kasus periode ${data.periodShortLabel}`}
                    />
                    <Stat
                        label="Cuci Luka ≤ 12 Jam"
                        value={data.compliance.totals.washLe12hCount}
                        hint="Tatalaksana luka cepat Kemenkes"
                    />
                    <Stat
                        label="Mendapat VAR H-0"
                        value={data.compliance.totals.varH0Count}
                        hint={`VAR Tuntas/Stop Sehat: ${data.compliance.totals.varDoneCount}`}
                    />
                    <Stat
                        label="Observasi HPR 14H Tuntas"
                        value={data.compliance.totals.obs14dDoneCount}
                        hint="Pemantauan hewan 14 hari selesai"
                    />
                </StatRow>
            ) : (
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus GHPR"
                        value={data.rekap.totals.totalCases}
                        hint={`L: ${data.rekap.totals.maleCount} · P: ${data.rekap.totals.femaleCount}`}
                    />
                    <Stat
                        label="Kelompok Rentan (<15 Th)"
                        value={data.rekap.totals.under15Count}
                        hint={`≥15 Th: ${data.rekap.totals.age15PlusCount} · Kat 3: ${data.rekap.totals.kat3Count}`}
                    />
                    <Stat
                        label="VAR H-0 & SAR"
                        value={data.rekap.totals.varH0Count}
                        hint={`VAR Lengkap: ${data.rekap.totals.varCompletedCount} · SAR: ${data.rekap.totals.sarCount}`}
                    />
                    <Stat
                        label="Lyssa / Spesimen (+)"
                        value={data.rekap.totals.lyssaOrDiedCount}
                        signal={
                            data.rekap.totals.lyssaOrDiedCount > 0
                                ? 'bad'
                                : 'good'
                        }
                        hint={`Obs 14H Sehat: ${data.rekap.totals.obsHealthy14dCount} · Spesimen (+): ${data.rekap.totals.specimenPositiveCount}`}
                    />
                </StatRow>
            )}

            {/* TAB 1: Rekap GHPR & Golongan Umur Kemenkes */}
            {activeTab === 'rekap' && (
                <Panel
                    title={`Rekapitulasi Kasus GHPR Kemenkes RI (${data.periodShortLabel})`}
                    subtitle={`Cakupan: ${data.locationName} · Klik baris wilayah untuk drill-down`}
                >
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1160px] border-collapse text-[12.5px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11.5px] font-semibold text-muted-foreground">
                                    <th className="sticky left-0 z-10 bg-[var(--raised)] px-3 py-2.5">
                                        No
                                    </th>
                                    <th className="sticky left-10 z-10 bg-[var(--raised)] px-3 py-2.5">
                                        {isRs
                                            ? 'Tanggal Kejadian'
                                            : data.groupBy === 'puskesmas'
                                              ? 'Puskesmas'
                                              : 'Wilayah'}
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Total
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        L / P
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        &lt;15 / ≥15 Th
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Anj / Kuc / Mny / Lain
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Kat 1 / 2 / 3
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Cuci Luka (≤12j)
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        VAR H-0
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        VAR Tuntas
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Stop HPR Sehat
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        SAR
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Obs 14H Sehat
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Lyssa
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredRekapRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={14}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Tidak ada data GHPR pada periode dan
                                            filter yang dipilih.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRekapRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className={cn(
                                                'hover:bg-[var(--raised)]/60',
                                                r.drillKey && 'cursor-pointer',
                                            )}
                                            onClick={() =>
                                                r.drillKey &&
                                                handleDrillDown(r.drillKey)
                                            }
                                        >
                                            <td className="sticky left-0 bg-[var(--surface)] px-3 py-2 font-mono tabular-nums text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="sticky left-10 bg-[var(--surface)] px-3 py-2 font-medium text-foreground">
                                                <span className="inline-flex items-center gap-1">
                                                    {r.name}
                                                    {r.drillKey && (
                                                        <ChevronRight className="size-3.5 text-muted-foreground" />
                                                    )}
                                                </span>
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                                                {formatNumber(r.totalCases)}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.maleCount} / {r.femaleCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.under15Count} /{' '}
                                                {r.age15PlusCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.dogCount} / {r.catCount} /{' '}
                                                {r.monkeyCount} /{' '}
                                                {r.otherAnimalCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.kat1Count} / {r.kat2Count} /{' '}
                                                <span className="font-semibold text-rose-600">
                                                    {r.kat3Count}
                                                </span>
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.woundWashedCount} (
                                                {r.woundWashedLe12hCount})
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.varH0Count}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.varCompletedCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.varStoppedHealthyCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.sarCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.obsHealthy14dCount}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                <span
                                                    className={cn(
                                                        r.lyssaOrDiedCount > 0 &&
                                                            'font-bold text-rose-600',
                                                    )}
                                                >
                                                    {r.lyssaOrDiedCount}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                            {filteredRekapRows.length > 0 && (
                                <tfoot>
                                    <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                                        <td className="px-3 py-2.5" />
                                        <td className="px-3 py-2.5">
                                            TOTAL KESELURUHAN
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.rekap.totals.totalCases,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.maleCount} /{' '}
                                            {data.rekap.totals.femaleCount}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.under15Count} /{' '}
                                            {data.rekap.totals.age15PlusCount}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.dogCount} /{' '}
                                            {data.rekap.totals.catCount} /{' '}
                                            {data.rekap.totals.monkeyCount} /{' '}
                                            {data.rekap.totals.otherAnimalCount}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.kat1Count} /{' '}
                                            {data.rekap.totals.kat2Count} /{' '}
                                            {data.rekap.totals.kat3Count}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.woundWashedCount}{' '}
                                            (
                                            {
                                                data.rekap.totals
                                                    .woundWashedLe12hCount
                                            }
                                            )
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.varH0Count}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {
                                                data.rekap.totals
                                                    .varCompletedCount
                                            }
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {
                                                data.rekap.totals
                                                    .varStoppedHealthyCount
                                            }
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.sarCount}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {
                                                data.rekap.totals
                                                    .obsHealthy14dCount
                                            }
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {data.rekap.totals.lyssaOrDiedCount}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Panel>
            )}

            {/* TAB 2: Penemuan RS & Puskesmas */}
            {activeTab === 'faskes' && !isRs && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        {[
                            data.faskes.groups.rumahSakit,
                            data.faskes.groups.puskesmas,
                            data.faskes.groups.lainnya,
                        ].map((g) => (
                            <Panel key={g.category} padded>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13px] font-semibold text-foreground">
                                        {g.label}
                                    </span>
                                    <Badge variant="outline">
                                        {g.sharePct}%
                                    </Badge>
                                </div>
                                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                                    {formatNumber(g.totalCases)}{' '}
                                    <span className="font-sans text-[12px] font-normal text-muted-foreground">
                                        kasus ({g.facilityCount} faskes)
                                    </span>
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Kat 3: {g.kat3Count} · VAR H-0:{' '}
                                    {g.varH0Count} · SAR: {g.sarCount}
                                </p>
                            </Panel>
                        ))}
                    </div>

                    <Panel
                        title="Penemuan Kasus GHPR per Fasilitas Kesehatan"
                        subtitle={`Periode ${data.periodShortLabel} · ${data.locationName}`}
                    >
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[920px] border-collapse text-[12.5px]">
                                <thead>
                                    <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11.5px] font-semibold text-muted-foreground">
                                        <th className="px-3 py-2.5">No</th>
                                        <th className="px-3 py-2.5">
                                            Nama Faskes Pelapor
                                        </th>
                                        <th className="px-3 py-2.5">
                                            Kategori
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Total
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Share
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Kat 1 / 2 / 3
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Cuci Luka ≤12j
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            VAR H-0
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            SAR
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Lyssa
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--rule)]">
                                    {filteredFaskesRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={10}
                                                className="px-4 py-8 text-center text-muted-foreground"
                                            >
                                                Belum ada laporan masuk per
                                                faskes pada periode ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredFaskesRows.map((r) => (
                                            <tr
                                                key={r.id}
                                                className="hover:bg-[var(--raised)]/60"
                                            >
                                                <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                                                    {r.no}
                                                </td>
                                                <td className="px-3 py-2 font-medium text-foreground">
                                                    {r.faskesName}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <Badge variant="outline">
                                                        {r.categoryLabel}
                                                    </Badge>
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                                                    {formatNumber(r.totalCases)}
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.sharePct}%
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.kat1Count} /{' '}
                                                    {r.kat2Count} /{' '}
                                                    {r.kat3Count}
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.woundWashedLe12hCount}
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.varH0Count}
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.sarCount}
                                                </td>
                                                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                    {r.lyssaOrDiedCount}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Panel>
                </div>
            )}

            {/* TAB 3: Mingguan SKDR W1-W52/53 */}
            {activeTab === 'epiweek' && (
                <Panel
                    title={`Tren Mingguan Epidemiologi SKDR GHPR (W1–W${data.epiweek.weekCount}) — Tahun ${data.epiweek.year}`}
                    subtitle={`Cakupan: ${data.locationName} · Geser horizontal untuk melihat seluruh minggu ISO`}
                >
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[11.5px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-muted-foreground">
                                    <th className="sticky left-0 z-10 bg-[var(--raised)] px-3 py-2 text-left">
                                        Wilayah / Faskes
                                    </th>
                                    {Array.from(
                                        { length: data.epiweek.weekCount },
                                        (_, i) => (
                                            <th
                                                key={i}
                                                className="min-w-[30px] px-1 py-2 text-center font-mono"
                                            >
                                                W{i + 1}
                                            </th>
                                        ),
                                    )}
                                    <th className="sticky right-0 z-10 bg-[var(--raised)] px-3 py-2 text-right font-semibold">
                                        Total
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredEpiRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={data.epiweek.weekCount + 2}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Tidak ada kasus GHPR pada tahun{' '}
                                            {data.epiweek.year}.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredEpiRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/60"
                                        >
                                            <td className="sticky left-0 bg-[var(--surface)] px-3 py-1.5 font-medium whitespace-nowrap text-foreground">
                                                {r.name}
                                            </td>
                                            {r.weeks.map((cnt, idx) => (
                                                <td
                                                    key={idx}
                                                    className={cn(
                                                        'px-1 py-1.5 text-center font-mono tabular-nums',
                                                        cnt > 0
                                                            ? 'bg-[var(--accent-soft)]/60 font-semibold text-[var(--accent)]'
                                                            : 'text-muted-foreground/45',
                                                    )}
                                                >
                                                    {cnt}
                                                </td>
                                            ))}
                                            <td className="sticky right-0 bg-[var(--surface)] px-3 py-1.5 text-right font-mono font-semibold tabular-nums">
                                                {r.total}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                            {filteredEpiRows.length > 0 && (
                                <tfoot>
                                    <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                                        <td className="sticky left-0 bg-[var(--raised)] px-3 py-2">
                                            TOTAL
                                        </td>
                                        {data.epiweek.totalWeeks.map((c, i) => (
                                            <td
                                                key={i}
                                                className="px-1 py-2 text-center font-mono tabular-nums"
                                            >
                                                {c}
                                            </td>
                                        ))}
                                        <td className="sticky right-0 bg-[var(--raised)] px-3 py-2 text-right font-mono tabular-nums">
                                            {data.epiweek.grandTotal}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Panel>
            )}

            {/* TAB 4: Harian (Tgl 1-31) */}
            {activeTab === 'daily' && (
                <div className="space-y-4">
                    <Panel
                        title={`Matriks Harian Kasus GHPR — ${data.daily.monthLabel} ${data.daily.year}`}
                        subtitle={`Cakupan: ${data.locationName} · Kolom berbayang menunjukkan akhir pekan (Sabtu/Minggu)`}
                    >
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-[11.5px]">
                                <thead>
                                    <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-muted-foreground">
                                        <th className="sticky left-0 z-10 bg-[var(--raised)] px-3 py-2 text-left">
                                            Wilayah / Kel.
                                        </th>
                                        {Array.from(
                                            {
                                                length: data.daily.matrix
                                                    .daysInMonth,
                                            },
                                            (_, i) => {
                                                const dayNum = i + 1;
                                                const isWknd =
                                                    data.daily.matrix.weekendDays.includes(
                                                        dayNum,
                                                    );
                                                return (
                                                    <th
                                                        key={dayNum}
                                                        className={cn(
                                                            'min-w-[28px] px-1 py-2 text-center font-mono',
                                                            isWknd &&
                                                                'bg-amber-500/10 text-amber-700 dark:text-amber-300',
                                                        )}
                                                    >
                                                        {dayNum}
                                                    </th>
                                                );
                                            },
                                        )}
                                        <th className="sticky right-0 z-10 bg-[var(--raised)] px-3 py-2 text-right font-semibold">
                                            Total
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--rule)]">
                                    {filteredDailyRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={
                                                    data.daily.matrix
                                                        .daysInMonth + 2
                                                }
                                                className="px-4 py-8 text-center text-muted-foreground"
                                            >
                                                Tidak ada kasus GHPR pada bulan{' '}
                                                {data.daily.monthLabel}{' '}
                                                {data.daily.year}.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredDailyRows.map((r) => (
                                            <tr
                                                key={r.id}
                                                className="hover:bg-[var(--raised)]/60"
                                            >
                                                <td className="sticky left-0 bg-[var(--surface)] px-3 py-1.5 font-medium whitespace-nowrap text-foreground">
                                                    {r.name}
                                                </td>
                                                {r.days.map((cnt, i) => {
                                                    const isWknd =
                                                        data.daily.matrix.weekendDays.includes(
                                                            i + 1,
                                                        );
                                                    return (
                                                        <td
                                                            key={i}
                                                            className={cn(
                                                                'px-1 py-1.5 text-center font-mono tabular-nums',
                                                                isWknd &&
                                                                    'bg-amber-500/5',
                                                                cnt > 0
                                                                    ? 'font-semibold text-[var(--accent)]'
                                                                    : 'text-muted-foreground/45',
                                                            )}
                                                        >
                                                            {cnt}
                                                        </td>
                                                    );
                                                })}
                                                <td className="sticky right-0 bg-[var(--surface)] px-3 py-1.5 text-right font-mono font-semibold tabular-nums">
                                                    {r.total}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                                {filteredDailyRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)] font-semibold text-foreground">
                                            <td className="sticky left-0 bg-[var(--raised)] px-3 py-2">
                                                TOTAL
                                            </td>
                                            {data.daily.matrix.dayTotals.map(
                                                (c, i) => (
                                                    <td
                                                        key={i}
                                                        className="px-1 py-2 text-center font-mono tabular-nums"
                                                    >
                                                        {c}
                                                    </td>
                                                ),
                                            )}
                                            <td className="sticky right-0 bg-[var(--raised)] px-3 py-2 text-right font-mono tabular-nums">
                                                {data.daily.matrix.grandTotal}
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </Panel>

                    {/* Ringkasan Harian Kategori Pajanan & Jenis Hewan */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <Panel title="Distribusi Harian per Kategori Pajanan">
                            <div className="divide-y divide-[var(--rule)] px-4 py-1 text-[12.5px]">
                                {data.daily.matrix.byCategory.map((c) => (
                                    <div
                                        key={c.key}
                                        className="flex items-center justify-between py-2.5"
                                    >
                                        <span className="font-medium text-foreground">
                                            {c.label}
                                        </span>
                                        <span className="font-mono font-semibold tabular-nums">
                                            {formatNumber(c.total)} kasus
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </Panel>
                        <Panel title="Distribusi Harian per Jenis Hewan (HPR)">
                            <div className="divide-y divide-[var(--rule)] px-4 py-1 text-[12.5px]">
                                {data.daily.matrix.byAnimal.map((a) => (
                                    <div
                                        key={a.key}
                                        className="flex items-center justify-between py-2.5"
                                    >
                                        <span className="font-medium text-foreground">
                                            {a.label}
                                        </span>
                                        <span className="font-mono font-semibold tabular-nums">
                                            {formatNumber(a.total)} kasus
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    </div>
                </div>
            )}

            {/* TAB 5: Stratifikasi Wilayah Rawan 3 Tahun (Dinkes / Admin) */}
            {activeTab === 'stratification' && isDinkesOrAdmin && (
                <Panel
                    title={`Stratifikasi Wilayah Rawan GHPR 3 Tahun (${data.stratification.years[0]}–${data.stratification.years[2]})`}
                    subtitle="Identifikasi kelurahan dengan kasus berulang atau temuan Lyssa / spesimen positif"
                >
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] border-collapse text-[12.5px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11.5px] font-semibold text-muted-foreground">
                                    <th className="px-3 py-2.5">No</th>
                                    <th className="px-3 py-2.5">Kelurahan</th>
                                    <th className="px-3 py-2.5">Kecamatan</th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        {data.stratification.years[0]}
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        {data.stratification.years[1]}
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        {data.stratification.years[2]}
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Total 3 Th
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Kat 3
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Lyssa / (+)
                                    </th>
                                    <th className="px-3 py-2.5">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredStratRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={10}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Tidak ada data kelurahan pada filter
                                            ini.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredStratRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/60"
                                        >
                                            <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="px-3 py-2 font-medium text-foreground">
                                                {r.kelurahanName}
                                            </td>
                                            <td className="px-3 py-2 text-muted-foreground">
                                                {r.kecamatan}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.yearCounts[0]}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.yearCounts[1]}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.yearCounts[2]}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                                                {r.total3Yr}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.kat3Count}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.lyssaOrPositiveCount}
                                            </td>
                                            <td className="px-3 py-2">
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        STRAT_BADGE_CLASS[
                                                            r.status
                                                        ]
                                                    }
                                                >
                                                    {
                                                        GHPR_STRATIFICATION_LABEL[
                                                            r.status
                                                        ]
                                                    }
                                                </Badge>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Panel>
            )}

            {/* TAB 6: Kepatuhan Tatalaksana & Observasi 14 Hari (Dinkes / Admin) */}
            {activeTab === 'compliance' && isDinkesOrAdmin && (
                <Panel
                    title={`Kepatuhan Tatalaksana GHPR & Observasi 14 Hari (${data.periodShortLabel})`}
                    subtitle="Bobot skor 4 pilar Kemenkes: Cuci Luka ≤12j (25%), VAR H-0 (25%), VAR Tuntas/Stop Sehat (25%), Observasi HPR 14H Tuntas (25%)"
                >
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[860px] border-collapse text-[12.5px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11.5px] font-semibold text-muted-foreground">
                                    <th className="px-3 py-2.5">No</th>
                                    <th className="px-3 py-2.5">
                                        Puskesmas / Faskes
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Total Kasus
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Cuci Luka ≤12j
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        VAR H-0
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        VAR Tuntas / Stop Sehat
                                    </th>
                                    <th className="px-2.5 py-2.5 text-right">
                                        Obs 14H Tuntas
                                    </th>
                                    <th className="px-3 py-2.5 text-right">
                                        Skor Kepatuhan
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredComplianceRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={8}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Belum ada kasus GHPR untuk dinilai
                                            kepatuhannya pada periode ini.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredComplianceRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/60"
                                        >
                                            <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="px-3 py-2 font-medium text-foreground">
                                                {r.facilityName}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums">
                                                {r.totalCases}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.washLe12hCount} (
                                                {r.washLe12hPct ?? 0}%)
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.varH0Count} (
                                                {r.varH0Pct ?? 0}%)
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.varDoneCount} (
                                                {r.varDonePct ?? 0}%)
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                                                {r.obs14dDoneCount} (
                                                {r.obs14dDonePct ?? 0}%)
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        'font-mono tabular-nums',
                                                        (r.complianceScore ??
                                                            0) >= 85
                                                            ? 'border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                            : (r.complianceScore ??
                                                                    0) >= 60
                                                              ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                                                              : 'border-rose-500/40 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
                                                    )}
                                                >
                                                    {r.complianceScore !== null
                                                        ? `${r.complianceScore}%`
                                                        : '—'}
                                                </Badge>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Panel>
            )}
        </div>
    );
}
