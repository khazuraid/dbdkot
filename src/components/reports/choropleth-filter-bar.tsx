'use client';

import { Check, ChevronDown, RotateCcw, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, useTransition } from 'react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import type {
    MapFilterOptions,
    MapFilterParams,
    MapIndicator,
    MapPeriodType,
} from '@/lib/domain/map-data';
import { MONTH_NAMES_ID } from '@/lib/domain/report-period';
import { cn } from '@/lib/utils';

type OptionItem = { value: string; label: string; sub?: string };

const CASE_TYPE_OPTIONS: OptionItem[] = [
    { value: '', label: 'Semua Kategori' },
    { value: 'SUSPECTED_DENGUE', label: 'DD (Demam Dengue / Suspek)' },
    { value: 'DENGUE', label: 'DBD (DHF)' },
    { value: 'DSS', label: 'DSS (Syok Dengue)' },
];

const INDICATOR_OPTIONS: OptionItem[] = [
    { value: 'all', label: 'Semua Kasus' },
    { value: 'active', label: 'Kasus Aktif' },
    { value: 'clustered', label: 'Klaster ≤100m' },
    { value: 'fogging', label: 'Wajib / Proses Fogging' },
];

const PERIOD_TYPE_OPTIONS: Array<{ value: MapPeriodType; label: string }> = [
    { value: 'all', label: 'Semua Waktu' },
    { value: 'tahunan', label: 'Tahun' },
    { value: 'semester', label: 'Semester' },
    { value: 'triwulan', label: 'Triwulan' },
    { value: 'bulanan', label: 'Bulanan' },
];

function SearchableFilterSelect({
    id,
    label,
    value,
    options,
    placeholder,
    searchPlaceholder = 'Cari...',
    disabled = false,
    onChange,
}: {
    id: string;
    label: string;
    value: string;
    options: OptionItem[];
    placeholder: string;
    searchPlaceholder?: string;
    disabled?: boolean;
    onChange: (nextValue: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');

    const selected = options.find((o) => o.value === value);
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return options;
        return options.filter(
            (o) =>
                o.label.toLowerCase().includes(q) ||
                o.sub?.toLowerCase().includes(q),
        );
    }, [options, query]);

    return (
        <div className="flex min-w-0 flex-col gap-1">
            <label
                htmlFor={id}
                className="text-[11px] font-medium text-muted-foreground"
            >
                {label}
            </label>
            <Popover
                open={open && !disabled}
                onOpenChange={(next) => {
                    if (!disabled) {
                        setOpen(next);
                        if (!next) setQuery('');
                    }
                }}
            >
                <PopoverTrigger asChild>
                    <button
                        id={id}
                        type="button"
                        disabled={disabled}
                        aria-expanded={open}
                        className={cn(
                            'flex h-9 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-left text-[12.5px] text-foreground transition-colors outline-none hover:border-[var(--control)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:opacity-60',
                            value && 'border-[var(--accent)]/50 font-medium',
                        )}
                    >
                        <span className="truncate">
                            {selected ? selected.label : placeholder}
                        </span>
                        <ChevronDown
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden
                        />
                    </button>
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    sideOffset={6}
                    collisionPadding={12}
                    className="w-[240px] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--elev-pop)] ring-0"
                >
                    <div className="relative mb-1.5">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={searchPlaceholder}
                            className="h-8 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 pr-2.5 pl-8 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                        />
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                        {filtered.length === 0 ? (
                            <p className="px-2.5 py-3 text-center text-[12px] text-muted-foreground">
                                Tidak ditemukan.
                            </p>
                        ) : (
                            filtered.map((opt) => {
                                const active = opt.value === value;
                                return (
                                    <button
                                        key={opt.value || '__all__'}
                                        type="button"
                                        onClick={() => {
                                            onChange(opt.value);
                                            setOpen(false);
                                            setQuery('');
                                        }}
                                        className={cn(
                                            'flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors',
                                            active
                                                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                : 'text-foreground hover:bg-[var(--raised)]',
                                        )}
                                    >
                                        <Check
                                            className={cn(
                                                'size-3.5 shrink-0',
                                                active
                                                    ? 'opacity-100'
                                                    : 'opacity-0',
                                            )}
                                            aria-hidden
                                        />
                                        <span className="min-w-0 flex-1 truncate">
                                            {opt.label}
                                        </span>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </PopoverContent>
            </Popover>
        </div>
    );
}

export function ChoroplethFilterBar({
    filters,
    options,
}: {
    filters: MapFilterParams;
    options: MapFilterOptions;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const activeCaseType = filters.caseType ?? '';
    const activeIndicator: MapIndicator = filters.indicator ?? 'all';
    const activeKec = filters.kecamatan ?? '';
    const activeKel = filters.kelurahan ?? '';
    const activePeriodType: MapPeriodType = filters.periodType ?? 'all';
    const activeYear = filters.year;
    const activePeriodValue = filters.periodValue;

    const hasActiveFilter = Boolean(
        activeCaseType ||
        activeIndicator !== 'all' ||
        activeKec ||
        activeKel ||
        activePeriodType !== 'all' ||
        activeYear,
    );

    const navigate = useCallback(
        (next: MapFilterParams) => {
            const params = new URLSearchParams();
            if (next.caseType) params.set('caseType', next.caseType);
            if (next.indicator && next.indicator !== 'all') {
                params.set('ind', next.indicator);
            }
            if (next.kecamatan) params.set('kec', next.kecamatan);
            if (next.kelurahan) params.set('kel', next.kelurahan);
            if (next.periodType && next.periodType !== 'all') {
                params.set('p', next.periodType);
            }
            if (next.year) params.set('y', String(next.year));
            if (
                next.periodValue &&
                next.periodType &&
                next.periodType !== 'all' &&
                next.periodType !== 'tahunan'
            ) {
                params.set('v', String(next.periodValue));
            }
            const qs = params.toString();
            startTransition(() => {
                router.replace(
                    qs ? `/laporan/analitik?${qs}` : '/laporan/analitik',
                    {
                        scroll: false,
                    },
                );
            });
        },
        [router],
    );

    const kecOptions: OptionItem[] = useMemo(
        () => [
            { value: '', label: 'Semua Kecamatan' },
            ...options.kecamatanList.map((k) => ({ value: k, label: k })),
        ],
        [options.kecamatanList],
    );

    const kelOptions: OptionItem[] = useMemo(() => {
        const scoped = activeKec
            ? options.kelurahanList.filter(
                  (k) => k.kecamatan.toLowerCase() === activeKec.toLowerCase(),
              )
            : options.kelurahanList;
        return [
            { value: '', label: 'Semua Kelurahan' },
            ...scoped.map((k) => ({
                value: k.name,
                label: k.name,
                sub: k.kecamatan,
            })),
        ];
    }, [options.kelurahanList, activeKec]);

    const subPeriodOptions = useMemo(() => {
        if (activePeriodType === 'bulanan') {
            return MONTH_NAMES_ID.slice(1).map((name, idx) => ({
                value: idx + 1,
                label: name,
            }));
        }
        if (activePeriodType === 'triwulan') {
            return [
                { value: 1, label: 'Triwulan I (Jan–Mar)' },
                { value: 2, label: 'Triwulan II (Apr–Jun)' },
                { value: 3, label: 'Triwulan III (Jul–Sep)' },
                { value: 4, label: 'Triwulan IV (Okt–Des)' },
            ];
        }
        if (activePeriodType === 'semester') {
            return [
                { value: 1, label: 'Semester I (Jan–Jun)' },
                { value: 2, label: 'Semester II (Jul–Des)' },
            ];
        }
        return [];
    }, [activePeriodType]);

    const defaultYear = options.years[0] ?? new Date().getFullYear();

    return (
        <div
            className={cn(
                'rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-card)] transition-opacity',
                isPending && 'opacity-70',
            )}
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <SearchableFilterSelect
                    id="map-filter-casetype"
                    label="Klasifikasi Kasus"
                    value={activeCaseType}
                    options={CASE_TYPE_OPTIONS}
                    placeholder="Semua Kategori"
                    onChange={(caseType) =>
                        navigate({
                            ...filters,
                            caseType: caseType || undefined,
                        })
                    }
                />

                <SearchableFilterSelect
                    id="map-filter-indicator"
                    label="Indikator / Status"
                    value={activeIndicator}
                    options={INDICATOR_OPTIONS}
                    placeholder="Semua Kasus"
                    onChange={(ind) =>
                        navigate({
                            ...filters,
                            indicator: (ind as MapIndicator) || 'all',
                        })
                    }
                />

                <SearchableFilterSelect
                    id="map-filter-kecamatan"
                    label="Kecamatan"
                    value={activeKec}
                    options={kecOptions}
                    placeholder="Semua Kecamatan"
                    onChange={(kec) =>
                        navigate({
                            ...filters,
                            kecamatan: kec || undefined,
                            kelurahan: undefined,
                        })
                    }
                />

                <SearchableFilterSelect
                    id="map-filter-kelurahan"
                    label="Kelurahan"
                    value={activeKel}
                    options={kelOptions}
                    placeholder="Semua Kelurahan"
                    onChange={(kel) =>
                        navigate({
                            ...filters,
                            kelurahan: kel || undefined,
                        })
                    }
                />

                <div className="flex min-w-0 flex-col gap-1">
                    <label
                        htmlFor="map-filter-period"
                        className="text-[11px] font-medium text-muted-foreground"
                    >
                        Periode
                    </label>
                    <select
                        id="map-filter-period"
                        value={activePeriodType}
                        onChange={(e) => {
                            const nextType = e.target.value as MapPeriodType;
                            const nextYear =
                                nextType === 'all'
                                    ? undefined
                                    : (activeYear ?? defaultYear);
                            const nextVal =
                                nextType === 'bulanan'
                                    ? (activePeriodValue ??
                                      new Date().getMonth() + 1)
                                    : nextType === 'triwulan' ||
                                        nextType === 'semester'
                                      ? 1
                                      : undefined;
                            navigate({
                                ...filters,
                                periodType: nextType,
                                year: nextYear,
                                periodValue: nextVal,
                            });
                        }}
                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus:border-[var(--accent)]"
                    >
                        {PERIOD_TYPE_OPTIONS.map((p) => (
                            <option key={p.value} value={p.value}>
                                {p.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                    <label
                        htmlFor="map-filter-year"
                        className="text-[11px] font-medium text-muted-foreground"
                    >
                        Tahun
                    </label>
                    <select
                        id="map-filter-year"
                        value={activeYear ? String(activeYear) : ''}
                        onChange={(e) => {
                            const y = e.target.value
                                ? Number(e.target.value)
                                : undefined;
                            navigate({
                                ...filters,
                                year: y,
                                periodType:
                                    y && activePeriodType === 'all'
                                        ? 'tahunan'
                                        : !y
                                          ? 'all'
                                          : activePeriodType,
                                periodValue: y ? activePeriodValue : undefined,
                            });
                        }}
                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus:border-[var(--accent)]"
                    >
                        <option value="">Semua Tahun</option>
                        {options.years.map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {(subPeriodOptions.length > 0 || hasActiveFilter) && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                        {subPeriodOptions.length > 0 && (
                            <div className="flex items-center gap-2">
                                <label
                                    htmlFor="map-filter-subperiod"
                                    className="text-[11.5px] font-medium text-muted-foreground"
                                >
                                    {activePeriodType === 'bulanan'
                                        ? 'Bulan:'
                                        : activePeriodType === 'triwulan'
                                          ? 'Triwulan:'
                                          : 'Semester:'}
                                </label>
                                <select
                                    id="map-filter-subperiod"
                                    value={String(activePeriodValue ?? 1)}
                                    onChange={(e) =>
                                        navigate({
                                            ...filters,
                                            year: activeYear ?? defaultYear,
                                            periodValue: Number(e.target.value),
                                        })
                                    }
                                    className="h-7 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                >
                                    {subPeriodOptions.map((o) => (
                                        <option key={o.value} value={o.value}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    {hasActiveFilter && (
                        <button
                            type="button"
                            onClick={() => navigate({})}
                            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                        >
                            <RotateCcw className="size-3" aria-hidden />
                            Reset filter peta
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
