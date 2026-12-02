'use client';

import { useCallback, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    ClockAlert,
    FileSpreadsheet,
    Radar,
    RotateCcw,
    Search,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    CASE_TYPE_LABEL,
    STATUS_LABEL,
    STATUSES,
    type ReportStageKey,
    type ReportStatus,
} from '@/lib/domain/report-labels';
import type { ReportAgeGroup, ReportPeriod } from '@/lib/domain/reports';
import { cn } from '@/lib/utils';

export type ActiveReportFilters = {
    search?: string;
    period?: ReportPeriod;
    caseType?: string;
    gender?: 'L' | 'P';
    ageGroup?: ReportAgeGroup;
    sourceType?: 'RS' | 'PUSKESMAS';
    status?: ReportStatus;
    stage?: ReportStageKey;
    clusterOnly?: boolean;
    slaOverdueOnly?: boolean;
};

const PERIOD_PILLS: Array<{ id: ReportPeriod | ''; label: string }> = [
    { id: '', label: 'Semua' },
    { id: 'weekly', label: '7 Hari' },
    { id: 'monthly', label: 'Bulan Ini' },
    { id: 'quarterly', label: 'Triwulan' },
    { id: 'yearly', label: 'Tahun' },
];

const AGE_GROUP_LABELS: Record<ReportAgeGroup, string> = {
    under_5: 'Balita (< 5 th)',
    '5_14': 'Anak (5–14 th)',
    '15_44': 'Dewasa (15–44 th)',
    '45_plus': 'Lansia (≥ 45 th)',
};

const SOURCE_LABELS: Record<'RS' | 'PUSKESMAS', string> = {
    RS: 'Rumah Sakit (KDRS)',
    PUSKESMAS: 'Puskesmas (Poli/IGD)',
};

export function buildLaporanQuery(filters: ActiveReportFilters): string {
    const params = new URLSearchParams();
    if (filters.period) params.set('period', filters.period);
    if (filters.caseType) params.set('caseType', filters.caseType);
    if (filters.gender) params.set('gender', filters.gender);
    if (filters.ageGroup) params.set('ageGroup', filters.ageGroup);
    if (filters.sourceType) params.set('sourceType', filters.sourceType);
    if (filters.status) params.set('status', filters.status);
    if (filters.stage && filters.stage !== 'all') {
        params.set('stage', filters.stage);
    }
    if (filters.clusterOnly) params.set('clusterOnly', '1');
    if (filters.slaOverdueOnly) params.set('slaOverdueOnly', '1');
    if (filters.search?.trim()) params.set('search', filters.search.trim());
    return params.toString();
}

export function ReportFilterBar({
    filters,
    excelExportUrl,
}: {
    filters: ActiveReportFilters;
    excelExportUrl: string;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [searchText, setSearchText] = useState(filters.search ?? '');
    const [prevSearchProp, setPrevSearchProp] = useState(filters.search);
    const [filterOpen, setFilterOpen] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    if (prevSearchProp !== filters.search) {
        setPrevSearchProp(filters.search);
        setSearchText(filters.search ?? '');
    }

    const applyFilters = useCallback(
        (patch: Partial<ActiveReportFilters>) => {
            const next: ActiveReportFilters = { ...filters, ...patch };
            const qs = buildLaporanQuery(next);
            startTransition(() => {
                router.replace(qs ? `/laporan?${qs}` : '/laporan', {
                    scroll: false,
                });
            });
        },
        [filters, router],
    );

    const handleSearchChange = (value: string) => {
        setSearchText(value);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            applyFilters({ search: value.trim() || undefined });
        }, 300);
    };

    const advancedFilterCount =
        (filters.caseType ? 1 : 0) +
        (filters.gender ? 1 : 0) +
        (filters.ageGroup ? 1 : 0) +
        (filters.sourceType ? 1 : 0) +
        (filters.status ? 1 : 0) +
        (filters.clusterOnly ? 1 : 0) +
        (filters.slaOverdueOnly ? 1 : 0);

    const chips: Array<{
        key: string;
        label: string;
        onRemove: () => void;
    }> = [];

    if (filters.caseType) {
        chips.push({
            key: 'caseType',
            label: `Diagnosa: ${CASE_TYPE_LABEL[filters.caseType] ?? filters.caseType}`,
            onRemove: () => applyFilters({ caseType: undefined }),
        });
    }
    if (filters.sourceType) {
        chips.push({
            key: 'sourceType',
            label: `Sumber: ${SOURCE_LABELS[filters.sourceType]}`,
            onRemove: () => applyFilters({ sourceType: undefined }),
        });
    }
    if (filters.status) {
        chips.push({
            key: 'status',
            label: `Status: ${STATUS_LABEL[filters.status]}`,
            onRemove: () => applyFilters({ status: undefined }),
        });
    }
    if (filters.gender) {
        chips.push({
            key: 'gender',
            label: `JK: ${filters.gender === 'L' ? 'Laki-laki' : 'Perempuan'}`,
            onRemove: () => applyFilters({ gender: undefined }),
        });
    }
    if (filters.ageGroup) {
        chips.push({
            key: 'ageGroup',
            label: `Umur: ${AGE_GROUP_LABELS[filters.ageGroup]}`,
            onRemove: () => applyFilters({ ageGroup: undefined }),
        });
    }
    if (filters.clusterOnly) {
        chips.push({
            key: 'clusterOnly',
            label: 'Klaster ≤100m',
            onRemove: () => applyFilters({ clusterOnly: undefined }),
        });
    }
    if (filters.slaOverdueOnly) {
        chips.push({
            key: 'slaOverdueOnly',
            label: 'Lewat SLA',
            onRemove: () => applyFilters({ slaOverdueOnly: undefined }),
        });
    }

    const hasAnyFilter =
        chips.length > 0 ||
        Boolean(filters.period) ||
        Boolean(filters.search) ||
        Boolean(filters.stage && filters.stage !== 'all');

    return (
        <div
            className={cn(
                'rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] transition-opacity',
                isPending && 'opacity-75',
            )}
        >
            {/* Primary single-row command bar */}
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                {/* Search + Quick Period Pills */}
                <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                    <div className="relative w-full sm:max-w-xs lg:max-w-sm">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <input
                            type="search"
                            value={searchText}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            placeholder="Cari no. laporan, kelurahan, kecamatan..."
                            aria-label="Cari laporan"
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 pr-8 pl-8.5 text-[13px] text-foreground transition-colors outline-none placeholder:text-muted-foreground/80 focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--accent)]/15"
                        />
                        {searchText && (
                            <button
                                type="button"
                                aria-label="Hapus pencarian"
                                onClick={() => {
                                    setSearchText('');
                                    applyFilters({ search: undefined });
                                }}
                                className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                <X className="size-3.5" aria-hidden />
                            </button>
                        )}
                    </div>

                    {/* Period segmented strip */}
                    <div
                        role="group"
                        aria-label="Filter periode laporan"
                        className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                    >
                        {PERIOD_PILLS.map((p) => {
                            const active = (filters.period ?? '') === p.id;
                            return (
                                <button
                                    key={p.id || 'all'}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        applyFilters({
                                            period: p.id || undefined,
                                        })
                                    }
                                    className={cn(
                                        'h-7 shrink-0 cursor-pointer rounded-[6px] px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors',
                                        active
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs ring-1 ring-[var(--border)]'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {p.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Right controls: Advanced Filter Popover + Export */}
                <div className="flex flex-wrap items-center gap-2">
                    <Popover open={filterOpen} onOpenChange={setFilterOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className={cn(
                                    'h-9 gap-1.5',
                                    advancedFilterCount > 0 &&
                                        'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft)]',
                                )}
                            >
                                <SlidersHorizontal
                                    className="size-3.5"
                                    aria-hidden
                                />
                                <span>Filter</span>
                                {advancedFilterCount > 0 && (
                                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10.5px] font-semibold text-white tabular-nums">
                                        {advancedFilterCount}
                                    </span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent
                            align="end"
                            sideOffset={8}
                            collisionPadding={12}
                            className="w-[340px] max-w-[calc(100vw-1.5rem)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--elev-pop)] ring-0"
                        >
                            <div className="space-y-3">
                                <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2">
                                    <p className="text-[13px] font-semibold text-foreground">
                                        Filter Lanjutan
                                    </p>
                                    {advancedFilterCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                applyFilters({
                                                    caseType: undefined,
                                                    gender: undefined,
                                                    ageGroup: undefined,
                                                    sourceType: undefined,
                                                    status: undefined,
                                                    clusterOnly: undefined,
                                                    slaOverdueOnly: undefined,
                                                })
                                            }
                                            className="text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                                        >
                                            Bersihkan
                                        </button>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            Diagnosa
                                        </span>
                                        <select
                                            value={filters.caseType ?? ''}
                                            onChange={(e) =>
                                                applyFilters({
                                                    caseType:
                                                        e.target.value ||
                                                        undefined,
                                                })
                                            }
                                            className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                        >
                                            <option value="">Semua</option>
                                            <option value="DENGUE">
                                                DBD (Dengue)
                                            </option>
                                            <option value="SUSPECTED_DENGUE">
                                                Suspek DBD
                                            </option>
                                            <option value="DHF">DHF</option>
                                            <option value="DSS">DSS</option>
                                        </select>
                                    </label>

                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            Sumber Lapor
                                        </span>
                                        <select
                                            value={filters.sourceType ?? ''}
                                            onChange={(e) =>
                                                applyFilters({
                                                    sourceType:
                                                        (e.target.value as
                                                            | 'RS'
                                                            | 'PUSKESMAS') ||
                                                        undefined,
                                                })
                                            }
                                            className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                        >
                                            <option value="">Semua</option>
                                            <option value="RS">
                                                Rumah Sakit
                                            </option>
                                            <option value="PUSKESMAS">
                                                Puskesmas
                                            </option>
                                        </select>
                                    </label>

                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            Jenis Kelamin
                                        </span>
                                        <select
                                            value={filters.gender ?? ''}
                                            onChange={(e) =>
                                                applyFilters({
                                                    gender:
                                                        (e.target.value as
                                                            | 'L'
                                                            | 'P') || undefined,
                                                })
                                            }
                                            className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                        >
                                            <option value="">Semua</option>
                                            <option value="L">
                                                Laki-laki (L)
                                            </option>
                                            <option value="P">
                                                Perempuan (P)
                                            </option>
                                        </select>
                                    </label>

                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            Kelompok Umur
                                        </span>
                                        <select
                                            value={filters.ageGroup ?? ''}
                                            onChange={(e) =>
                                                applyFilters({
                                                    ageGroup:
                                                        (e.target
                                                            .value as ReportAgeGroup) ||
                                                        undefined,
                                                })
                                            }
                                            className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                        >
                                            <option value="">Semua</option>
                                            <option value="under_5">
                                                Balita (&lt; 5 th)
                                            </option>
                                            <option value="5_14">
                                                Anak (5–14 th)
                                            </option>
                                            <option value="15_44">
                                                Dewasa (15–44 th)
                                            </option>
                                            <option value="45_plus">
                                                Lansia (≥ 45 th)
                                            </option>
                                        </select>
                                    </label>
                                </div>

                                <label className="flex flex-col gap-1">
                                    <span className="text-[11px] font-medium text-muted-foreground">
                                        Status Spesifik
                                    </span>
                                    <select
                                        value={filters.status ?? ''}
                                        onChange={(e) =>
                                            applyFilters({
                                                status:
                                                    (e.target
                                                        .value as ReportStatus) ||
                                                    undefined,
                                            })
                                        }
                                        className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none focus:border-[var(--accent)]"
                                    >
                                        <option value="">Semua Status</option>
                                        {STATUSES.map((s) => (
                                            <option key={s} value={s}>
                                                {STATUS_LABEL[s]}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                {/* Quick priority toggles */}
                                <div className="grid grid-cols-2 gap-2 pt-1">
                                    <button
                                        type="button"
                                        aria-pressed={Boolean(
                                            filters.slaOverdueOnly,
                                        )}
                                        onClick={() =>
                                            applyFilters({
                                                slaOverdueOnly:
                                                    !filters.slaOverdueOnly ||
                                                    undefined,
                                            })
                                        }
                                        className={cn(
                                            'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2 text-[11.5px] font-medium transition-colors',
                                            filters.slaOverdueOnly
                                                ? 'border-[var(--negative)]/50 bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <ClockAlert
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Lewat SLA
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={Boolean(
                                            filters.clusterOnly,
                                        )}
                                        onClick={() =>
                                            applyFilters({
                                                clusterOnly:
                                                    !filters.clusterOnly ||
                                                    undefined,
                                            })
                                        }
                                        className={cn(
                                            'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-2 text-[11.5px] font-medium transition-colors',
                                            filters.clusterOnly
                                                ? 'border-[#e11d48]/50 bg-[#e11d48]/10 text-[#e11d48]'
                                                : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <Radar
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Klaster 100m
                                    </button>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1.5 border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                    >
                        <a href={excelExportUrl} download>
                            <FileSpreadsheet
                                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden
                            />
                            <span className="hidden sm:inline">
                                Export Excel
                            </span>
                            <span className="sm:hidden">Excel</span>
                        </a>
                    </Button>
                </div>
            </div>

            {/* Active filter chips (only rendered when filters are active) */}
            {(chips.length > 0 || hasAnyFilter) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-2.5">
                    {chips.map((chip) => (
                        <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] py-0.5 pr-1.5 pl-2.5 text-[11.5px] font-medium text-[var(--accent)]"
                        >
                            <span>{chip.label}</span>
                            <button
                                type="button"
                                aria-label={`Hapus filter ${chip.label}`}
                                onClick={chip.onRemove}
                                className="grid size-4 place-items-center rounded-full hover:bg-[var(--accent)]/15"
                            >
                                <X className="size-3" aria-hidden />
                            </button>
                        </span>
                    ))}

                    {hasAnyFilter && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchText('');
                                startTransition(() => {
                                    router.replace('/laporan', {
                                        scroll: false,
                                    });
                                });
                            }}
                            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                        >
                            <RotateCcw className="size-3" aria-hidden />
                            Reset semua
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
