'use client';

import { useCallback, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    Building2,
    Download,
    Loader2,
    MapPin,
    RotateCcw,
    Search,
    SlidersHorizontal,
    Stethoscope,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { GhprOfficialTable } from '@/components/ghpr/ghpr-official-table';
import { RekapBreadcrumb } from '@/components/reports/rekap/rekap-breadcrumb';
import { Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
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
    sumGhprMetricsBlocks,
    type GhprAgeGroupFilter,
    type GhprGroupBy,
    type GhprOfficialTableId,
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
    activeOfficialTable: GhprOfficialTableId;
    data: GhprSurveillanceRekapResult;
    userRole: string;
    availableYears: number[];
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
};

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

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
    activeOfficialTable,
    data,
    userRole,
    availableYears,
    kelurahanOptions,
    puskesmasOptions,
}: Props) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [searchQuery, setSearchQuery] = useState('');
    const [downloading, setDownloading] = useState(false);
    const [showFilters, setShowFilters] = useState(false);
    const [regionFilter, setRegionFilter] = useState<'all' | 'in' | 'out'>(
        'all',
    );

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
            tbl?: GhprOfficialTableId;
            groupBy?: GhprGroupBy;
            period?: PeriodSpec;
            scope?: WilayahScope;
            cat?: GhprExposureCategory | '';
            animal?: GhprAnimalType | '';
            jk?: 'L' | 'P' | '';
            umur?: GhprAgeGroupFilter | '';
        }) => {
            const tbl = overrides.tbl ?? activeOfficialTable;
            const gb = overrides.groupBy ?? data.groupBy;
            const period = overrides.period ?? data.periodSpec;
            const scope = overrides.scope ?? data.scope;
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
            if (tbl !== 'tabel1') params.set('tbl', tbl);
            if (isDinkesOrAdmin && gb !== 'wilayah') {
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
            }
            if (cat) params.set('cat', cat);
            if (animal) params.set('animal', animal);
            if (jk) params.set('jk', jk);
            if (umur) params.set('umur', umur);

            return params;
        },
        [
            activeOfficialTable,
            data.groupBy,
            data.periodSpec,
            data.scope,
            data.filters.exposureCategory,
            data.filters.animalType,
            data.filters.gender,
            data.filters.ageGroup,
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
                },
            });
        },
        [navigate, data.scope.puskesmasId],
    );

    const handleExportExcel = useCallback(async () => {
        setDownloading(true);
        try {
            const params = buildUrlParams({});
            params.set('type', 'rekap');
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
            let filename = `REKAP_GHPR_${data.periodFileSlug}.xlsx`;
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
    }, [buildUrlParams, data.periodFileSlug]);

    const officialTabs: Array<{
        id: GhprOfficialTableId;
        label: string;
        icon: typeof Building2;
    }> = [
        {
            id: 'tabel1',
            label: 'Layanan Pertama',
            icon: Building2,
        },
        {
            id: 'tabel2',
            label: 'Tatalaksana Lanjutan',
            icon: Stethoscope,
        },
        {
            id: 'tabel3',
            label: 'Wilayah Kerja PKM',
            icon: MapPin,
        },
    ];

    const q = searchQuery.trim().toLowerCase();
    const maxWeeks = getIsoWeeksInYear(data.periodSpec.year);

    const activeTableData = data.rekap.tables[activeOfficialTable];
    const effectiveRegionFilter: 'all' | 'in' | 'out' =
        activeOfficialTable === 'tabel3' ||
        activeTableData.outsideRegionTotals.totalCases === 0
            ? 'all'
            : regionFilter;

    const filteredOfficialRows = useMemo(
        () =>
            q
                ? activeTableData.rows.filter(
                      (r) =>
                          r.name.toLowerCase().includes(q) ||
                          Boolean(r.originRegion?.toLowerCase().includes(q)),
                  )
                : activeTableData.rows,
        [activeTableData.rows, q],
    );
    const filteredInTotals = useMemo(
        () =>
            q
                ? sumGhprMetricsBlocks(
                      filteredOfficialRows.filter((r) => !r.isOutsideWilayah),
                  )
                : activeTableData.inRegionTotals,
        [activeTableData.inRegionTotals, filteredOfficialRows, q],
    );
    const filteredOutTotals = useMemo(
        () =>
            q
                ? sumGhprMetricsBlocks(
                      filteredOfficialRows.filter((r) =>
                          Boolean(r.isOutsideWilayah),
                      ),
                  )
                : activeTableData.outsideRegionTotals,
        [activeTableData.outsideRegionTotals, filteredOfficialRows, q],
    );
    const filteredGrandTotals = useMemo(
        () =>
            q
                ? sumGhprMetricsBlocks(filteredOfficialRows)
                : activeTableData.totals,
        [activeTableData.totals, filteredOfficialRows, q],
    );

    const kpiTotals =
        effectiveRegionFilter === 'in'
            ? filteredInTotals
            : effectiveRegionFilter === 'out'
              ? filteredOutTotals
              : filteredGrandTotals;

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
            {/* Primary 3-Table Rekap Switcher + GroupBy */}
            <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
                <div
                    role="tablist"
                    aria-label="Kategori rekapitulasi GHPR"
                    className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
                >
                    {officialTabs.map((tab) => {
                        const Icon = tab.icon;
                        const tbl = data.rekap.tables[tab.id];
                        const active = activeOfficialTable === tab.id;
                        return (
                            <button
                                key={tab.id}
                                role="tab"
                                type="button"
                                aria-selected={active}
                                onClick={() => {
                                    if (tab.id === 'tabel3') {
                                        setRegionFilter('all');
                                    }
                                    navigate({ tbl: tab.id });
                                }}
                                className={cn(
                                    'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                                    active
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                )}
                            >
                                <Icon className="size-3.5" aria-hidden />
                                <span>{tab.label}</span>
                                <span className="rounded-full bg-black/8 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-white/12">
                                    {formatNumber(tbl.totals.totalCases)}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {isDinkesOrAdmin && (
                    <div className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[12px]">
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
                                    <span className="ml-1 rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10.5px] text-white tabular-nums">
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
                            },
                        })
                    }
                />
            )}

            {/* KPI Strip */}
            <StatRow className="grid-cols-2 lg:grid-cols-4">
                <Stat
                    label="Total Kasus GHPR"
                    value={kpiTotals.totalCases}
                    hint={
                        activeOfficialTable !== 'tabel3' &&
                        effectiveRegionFilter === 'all' &&
                        filteredOutTotals.totalCases > 0
                            ? `Dalam: ${filteredInTotals.totalCases} · Luar: ${filteredOutTotals.totalCases}`
                            : `L: ${kpiTotals.maleCount} · P: ${kpiTotals.femaleCount}`
                    }
                />
                <Stat
                    label="Kelompok Rentan (<15 Th)"
                    value={kpiTotals.under15Count}
                    hint={`≥15 Th: ${kpiTotals.age15PlusCount} · Kat 3: ${kpiTotals.kat3Count}`}
                />
                <Stat
                    label="VAR 1 & SAR"
                    value={kpiTotals.var1Dose1Count}
                    hint={`VAR Tuntas: ${kpiTotals.varCompletedCount} · SAR: ${kpiTotals.sarCount}`}
                />
                <Stat
                    label="Lyssa / Spesimen (+)"
                    value={kpiTotals.lyssaOrDiedCount}
                    signal={kpiTotals.lyssaOrDiedCount > 0 ? 'bad' : 'good'}
                    hint={`Obs 14H Sehat: ${kpiTotals.obsHealthy14dCount} · Spesimen (+): ${kpiTotals.specimenPositiveCount}`}
                />
            </StatRow>

            {/* Official 35-Column Table */}
            <Panel
                title={`${activeTableData.title} (${data.periodShortLabel})`}
                subtitle={`${activeTableData.description} · Cakupan: ${data.locationName}`}
                aside={
                    activeOfficialTable !== 'tabel3' &&
                    activeTableData.outsideRegionTotals.totalCases > 0 ? (
                        <div
                            role="group"
                            aria-label="Filter wilayah asal"
                            className="print:hidden inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-[11.5px]"
                        >
                            {(
                                [
                                    [
                                        'all',
                                        `Semua (${activeTableData.totals.totalCases})`,
                                    ],
                                    [
                                        'in',
                                        `Dalam Wilayah (${activeTableData.inRegionTotals.totalCases})`,
                                    ],
                                    [
                                        'out',
                                        `Luar Wilayah (${activeTableData.outsideRegionTotals.totalCases})`,
                                    ],
                                ] as const
                            ).map(([val, label]) => (
                                <button
                                    key={val}
                                    type="button"
                                    onClick={() => setRegionFilter(val)}
                                    className={cn(
                                        'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                                        effectiveRegionFilter === val
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    ) : undefined
                }
            >
                <GhprOfficialTable
                    column2Header={activeTableData.column2Header}
                    rows={filteredOfficialRows}
                    totals={filteredGrandTotals}
                    inRegionTotals={filteredInTotals}
                    outsideRegionTotals={filteredOutTotals}
                    regionFilter={effectiveRegionFilter}
                    onDrillDown={isDinkesOrAdmin ? handleDrillDown : undefined}
                />
            </Panel>
        </div>
    );
}
