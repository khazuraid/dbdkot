'use client';

import {
    BarChart3,
    Building2,
    Calendar,
    ChevronRight,
    Clock,
    Download,
    FileSpreadsheet,
    FileText,
    Loader2,
    MapPin,
    RotateCcw,
    Search,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { PaghbtbSpecialReportTable } from '@/components/paghbtb/paghbtb-special-report-table';
import { RekapBreadcrumb } from '@/components/reports/rekap/rekap-breadcrumb';
import { Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_AGENT_META,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_ENVENOMATION_LABEL,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbEnvenomationGrade,
} from '@/lib/domain/paghbtb-labels';
import {
    PAGHBTB_STRATIFICATION_LABEL,
    type PaghbtbAgeGroupFilter,
    type PaghbtbGroupBy,
    type PaghbtbRekapTab,
    type PaghbtbStratificationStatus,
    type PaghbtbSurveillanceRekapResult,
} from '@/lib/domain/paghbtb-rekap-types';
import {
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    PERIOD_TYPES,
    type PeriodSpec,
    type PeriodType,
    todayJakartaParts,
} from '@/lib/domain/report-period';
import type {
    DrillKey,
    WilayahKelurahanOption,
    WilayahScope,
} from '@/lib/domain/surveillance-types';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type Props = {
    activeTab: PaghbtbRekapTab;
    data: PaghbtbSurveillanceRekapResult;
    userRole: string;
    availableYears: number[];
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    dailyMonthOverride?: number;
};

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

const STRAT_BADGE_CLASS: Record<PaghbtbStratificationStatus, string> = {
    SIAGA_PAGHBTB:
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

function fmtPct(v: number | null): string {
    return v === null ? '—' : `${v.toFixed(1)}%`;
}

export function PaghbtbRekapView({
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
            Array.from(new Set(kelurahanOptions.map((k) => k.kecamatan))).sort(
                (a, b) => a.localeCompare(b, 'id'),
            ),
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
            tab?: PaghbtbRekapTab;
            groupBy?: PaghbtbGroupBy;
            period?: PeriodSpec;
            scope?: WilayahScope;
            dailyMonth?: number | null;
            cat?: PaghbtbAgentCategory | '';
            agent?: PaghbtbAgentType | '';
            grade?: PaghbtbEnvenomationGrade | '';
            jk?: 'L' | 'P' | '';
            umur?: PaghbtbAgeGroupFilter | '';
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
                    : (data.filters.agentCategory ?? '');
            const agent =
                overrides.agent !== undefined
                    ? overrides.agent
                    : (data.filters.agentType ?? '');
            const grade =
                overrides.grade !== undefined
                    ? overrides.grade
                    : (data.filters.envenomationGrade ?? '');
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
            }
            if (dm && period.type !== 'bulanan') {
                params.set('dm', String(dm));
            }
            if (cat) params.set('cat', cat);
            if (agent) params.set('agent', agent);
            if (grade) params.set('grade', grade);
            if (jk) params.set('jk', jk);
            if (umur) params.set('umur', umur);

            return params;
        },
        [
            activeTab,
            data.groupBy,
            data.periodSpec,
            data.scope,
            data.filters.agentCategory,
            data.filters.agentType,
            data.filters.envenomationGrade,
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
                router.push(qs ? `/paghbtb/rekap?${qs}` : '/paghbtb/rekap');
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
            params.set('type', activeTab);
            const res = await fetch(
                `/api/export/paghbtb/excel?${params.toString()}`,
            );
            if (!res.ok) {
                const errBody = await res.json().catch(() => null);
                throw new Error(
                    errBody?.error || 'Gagal mengunduh file Excel PAGHBTB',
                );
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const cd = res.headers.get('Content-Disposition');
            let filename = `REKAP_PAGHBTB_${activeTab.toUpperCase()}_${data.periodFileSlug}.xlsx`;
            if (cd?.includes('filename=')) {
                const m = cd.match(/filename="?([^"]+)"?/);
                if (m?.[1]) filename = m[1];
            }
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Laporan Excel PAGHBTB berhasil diunduh.');
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : 'Gagal mengekspor Excel.',
            );
        } finally {
            setDownloading(false);
        }
    }, [activeTab, buildUrlParams, data.periodFileSlug]);

    const tabs: Array<{
        id: PaghbtbRekapTab;
        label: string;
        icon: typeof BarChart3;
    }> = [
        {
            id: 'rekap',
            label: isRs ? 'Rekap Per Tanggal' : 'Rekap PAGHBTB & Umur',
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
        {
            id: 'laporan-khusus' as const,
            label: 'Laporan Khusus',
            icon: FileText,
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
                      label: 'Kepatuhan & SABU',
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
        if (data.filters.agentCategory) {
            chips.push({
                key: 'cat',
                label: PAGHBTB_AGENT_CATEGORY_LABEL[data.filters.agentCategory],
                onClear: () => navigate({ cat: '' }),
            });
        }
        if (data.filters.agentType) {
            chips.push({
                key: 'agent',
                label: `Agen: ${getPaghbtbAgentLabel(data.filters.agentType)}`,
                onClear: () => navigate({ agent: '' }),
            });
        }
        if (data.filters.envenomationGrade) {
            chips.push({
                key: 'grade',
                label: PAGHBTB_ENVENOMATION_LABEL[
                    data.filters.envenomationGrade
                ].split(' (')[0],
                onClear: () => navigate({ grade: '' }),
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

    const hasActiveFilter =
        activeFilterChips.length > 0 || Boolean(searchQuery);

    return (
        <div
            className={cn(
                'min-w-0 space-y-4 transition-opacity duration-150',
                isPending && 'opacity-70',
            )}
        >
            {/* Primary 6-Tab Switcher (Parity dengan GHPR & DBD) */}
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div
                    role="tablist"
                    aria-label="Jenis tabel rekapitulasi PAGHBTB"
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
                                    <option value="1">TW 1 (Jan–Mar)</option>
                                    <option value="2">TW 2 (Apr–Jun)</option>
                                    <option value="3">TW 3 (Jul–Sep)</option>
                                    <option value="4">TW 4 (Okt–Des)</option>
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
                            {activeTab !== 'laporan-khusus' && (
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
                            )}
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
                                    <span className="py-0.2 ml-1 rounded-full bg-[var(--accent)] px-1.5 font-mono text-[10.5px] text-white tabular-nums">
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
                                            agent: '',
                                            grade: '',
                                            jk: '',
                                            umur: '',
                                        });
                                    }}
                                >
                                    <RotateCcw className="size-3" aria-hidden />
                                    Reset semua
                                </Button>
                            )}
                        </div>
                    )}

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
                                        <option value="">
                                            Semua Kecamatan
                                        </option>
                                        {kecamatanOptions.map((kec) => (
                                            <option key={kec} value={kec}>
                                                Kec. {kec}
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
                                aria-label="Filter Kategori Penyebab"
                                value={data.filters.agentCategory ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        cat: e.target.value as
                                            PaghbtbAgentCategory | '',
                                    })
                                }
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
                                aria-label="Filter Jenis Agen"
                                value={data.filters.agentType ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        agent: e.target.value as
                                            PaghbtbAgentType | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Hewan / Tumbuhan</option>
                                {PAGHBTB_AGENT_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                        {PAGHBTB_AGENT_META[t].label}
                                    </option>
                                ))}
                            </select>

                            <select
                                aria-label="Filter Derajat Envenomasi"
                                value={data.filters.envenomationGrade ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        grade: e.target.value as
                                            PaghbtbEnvenomationGrade | '',
                                    })
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Semua Derajat Klinis</option>
                                {PAGHBTB_ENVENOMATION_GRADES.map((g) => (
                                    <option key={g} value={g}>
                                        {PAGHBTB_ENVENOMATION_LABEL[g]}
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
                                            PaghbtbAgeGroupFilter | '',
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

            {/* KPI Strip per Tab */}
            {activeTab === 'stratification' ? (
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Siaga Berat/Fatal"
                        value={data.stratification.summary.siagaPaghbtb}
                        signal={
                            data.stratification.summary.siagaPaghbtb > 0
                                ? 'bad'
                                : 'good'
                        }
                        hint="Ada kasus berat / meninggal 3 th"
                    />
                    <Stat
                        label="Rawan Berulang"
                        value={data.stratification.summary.rawanBerulang}
                        signal="warn"
                        hint="≥ 2 tahun atau ≥ 3 kasus"
                    />
                    <Stat
                        label="Sporadis"
                        value={data.stratification.summary.sporadis}
                        hint="1 tahun (< 3 kasus)"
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
                        label="Total Kasus"
                        value={data.compliance.totals.totalCases}
                    />
                    <Stat
                        label="2 Nomor HP Lengkap"
                        value={fmtPct(
                            data.compliance.totals.totalCases > 0
                                ? (data.compliance.totals.twoPhonesCount /
                                      data.compliance.totals.totalCases) *
                                      100
                                : null,
                        )}
                    />
                    <Stat
                        label="SABU Tepat Indikasi"
                        value={fmtPct(
                            data.compliance.totals.sabuIndicatedCount > 0
                                ? (data.compliance.totals
                                      .sabuIndicatedGivenCount /
                                      data.compliance.totals
                                          .sabuIndicatedCount) *
                                      100
                                : null,
                        )}
                        hint={`${data.compliance.totals.sabuIndicatedGivenCount}/${data.compliance.totals.sabuIndicatedCount} berindikasi`}
                    />
                    <Stat
                        label="Skor Kepatuhan"
                        value={fmtPct(data.compliance.totals.complianceScore)}
                        signal={
                            (data.compliance.totals.complianceScore ?? 0) >= 80
                                ? 'good'
                                : 'warn'
                        }
                    />
                </StatRow>
            ) : activeTab === 'laporan-khusus' ? null : (
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus Aktif"
                        value={data.rekap.totals.totalCases}
                        hint={data.periodLabel}
                    />
                    <Stat
                        label="Envenomasi Berat / Sistemik"
                        value={data.rekap.totals.severeAlertCount}
                        signal={
                            data.rekap.totals.severeAlertCount > 0
                                ? 'bad'
                                : 'neutral'
                        }
                        hint={`${data.rekap.totals.systemicCount} sistemik`}
                    />
                    <Stat
                        label="Pemberian Anti Venom (SABU)"
                        value={data.rekap.totals.antivenomGivenCount}
                        hint={`${formatNumber(data.rekap.totals.totalSabuVials)} total vial SABU`}
                    />
                    <Stat
                        label="Sembuh / Meninggal"
                        value={`${data.rekap.totals.recoveredCount} / ${data.rekap.totals.diedCount}`}
                        signal={
                            data.rekap.totals.diedCount > 0 ? 'bad' : 'good'
                        }
                        hint={`${data.rekap.totals.underCareCount} masih dirawat`}
                    />
                </StatRow>
            )}

            {/* Tab: Laporan Khusus (register 20 kolom) */}
            {activeTab === 'laporan-khusus' && (
                <PaghbtbSpecialReportTable
                    rows={data.laporanKhusus.rows}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                />
            )}

            {/* Tab 1: Rekap PAGHBTB & Golongan Umur */}
            {activeTab === 'rekap' && (
                <Panel>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1050px] border-collapse text-left text-[12px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    <th className="px-3 py-2.5">No</th>
                                    <th className="px-3 py-2.5">
                                        {isRs
                                            ? 'Tanggal'
                                            : 'Wilayah / Puskesmas'}
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Total
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        L
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        P
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        &lt;15 Th
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        ≥15 Th
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Ular
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Hewan Lain
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Tumbuhan
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Berat
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        SABU
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Vial
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Meninggal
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
                                            Tidak ada data PAGHBTB pada periode
                                            dan filter ini.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRekapRows.map((r) => {
                                        const drillKey = r.drillKey;
                                        return (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/40"
                                        >
                                            <td className="px-3 py-2 font-mono text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="px-3 py-2 font-medium text-foreground">
                                                {drillKey ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDrillDown(
                                                                drillKey,
                                                            )
                                                        }
                                                        className="inline-flex cursor-pointer items-center gap-1 text-[var(--accent)] hover:underline"
                                                    >
                                                        <span>{r.name}</span>
                                                        <ChevronRight className="size-3.5" />
                                                    </button>
                                                ) : (
                                                    r.name
                                                )}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono font-semibold">
                                                {r.totalCases}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.maleCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.femaleCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.under15Count}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.age15PlusCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.snakeCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.otherVenomousCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.plantMushroomCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.severeAlertCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.antivenomGivenCount}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.totalSabuVials}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono text-[var(--negative)]">
                                                {r.diedCount}
                                            </td>
                                        </tr>
                                        );
                                    })
                                )}
                            </tbody>
                            {filteredRekapRows.length > 0 && (
                                <tfoot>
                                    <tr className="border-t border-[var(--border)] bg-[var(--raised)] font-semibold">
                                        <td className="px-3 py-2.5" colSpan={2}>
                                            TOTAL ({data.periodShortLabel})
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.totalCases}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.maleCount}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.femaleCount}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.under15Count}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.age15PlusCount}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.snakeCount}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {
                                                data.rekap.totals
                                                    .otherVenomousCount
                                            }
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {
                                                data.rekap.totals
                                                    .plantMushroomCount
                                            }
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.severeAlertCount}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {
                                                data.rekap.totals
                                                    .antivenomGivenCount
                                            }
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono">
                                            {data.rekap.totals.totalSabuVials}
                                        </td>
                                        <td className="px-2 py-2.5 text-right font-mono text-[var(--negative)]">
                                            {data.rekap.totals.diedCount}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Panel>
            )}

            {/* Tab 2: Penemuan Faskes */}
            {activeTab === 'faskes' && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {[
                            data.faskes.groups.rumahSakit,
                            data.faskes.groups.puskesmas,
                            data.faskes.groups.lainnya,
                        ].map((g) => (
                            <Panel key={g.category} padded>
                                <p className="text-[11.5px] font-medium text-muted-foreground">
                                    {g.label} ({g.facilityCount} faskes)
                                </p>
                                <p className="mt-1 font-mono text-2xl font-semibold">
                                    {formatNumber(g.totalCases)}{' '}
                                    <span className="text-sm font-normal text-muted-foreground">
                                        ({g.sharePct}%)
                                    </span>
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Berat: {g.severeAlertCount} · SABU:{' '}
                                    {g.antivenomGivenCount} ({g.totalSabuVials}{' '}
                                    vial)
                                </p>
                            </Panel>
                        ))}
                    </div>

                    <Panel>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[820px] border-collapse text-left text-[12px]">
                                <thead>
                                    <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        <th className="px-3 py-2.5">No</th>
                                        <th className="px-3 py-2.5">
                                            Nama Faskes
                                        </th>
                                        <th className="px-3 py-2.5">
                                            Kategori
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            Total
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            Proporsi
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            Berat
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            SABU
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            Total Vial
                                        </th>
                                        <th className="px-2 py-2.5 text-right">
                                            Meninggal
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--rule)]">
                                    {filteredFaskesRows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={9}
                                                className="px-4 py-8 text-center text-muted-foreground"
                                            >
                                                Belum ada data penemuan faskes.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredFaskesRows.map((r) => (
                                            <tr
                                                key={r.id}
                                                className="hover:bg-[var(--raised)]/40"
                                            >
                                                <td className="px-3 py-2 font-mono text-muted-foreground">
                                                    {r.no}
                                                </td>
                                                <td className="px-3 py-2 font-medium">
                                                    {r.faskesName}
                                                </td>
                                                <td className="px-3 py-2 text-muted-foreground">
                                                    {r.categoryLabel}
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono font-semibold">
                                                    {r.totalCases}
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono">
                                                    {r.sharePct}%
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono">
                                                    {r.severeAlertCount}
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono">
                                                    {r.antivenomGivenCount}
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono">
                                                    {r.totalSabuVials}
                                                </td>
                                                <td className="px-2 py-2 text-right font-mono text-[var(--negative)]">
                                                    {r.diedCount}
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

            {/* Tab 3: Mingguan SKDR */}
            {activeTab === 'epiweek' && (
                <Panel>
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[11.5px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[10.5px] font-semibold text-muted-foreground uppercase">
                                    <th className="sticky left-0 z-10 bg-[var(--raised)] px-2.5 py-2">
                                        No
                                    </th>
                                    <th className="sticky left-8 z-10 min-w-[160px] bg-[var(--raised)] px-2.5 py-2">
                                        Wilayah ({data.epiweek.year})
                                    </th>
                                    {Array.from(
                                        { length: data.epiweek.weekCount },
                                        (_, i) => i + 1,
                                    ).map((w) => (
                                        <th
                                            key={w}
                                            className="px-1.5 py-2 text-center font-mono"
                                        >
                                            W{w}
                                        </th>
                                    ))}
                                    <th className="px-2.5 py-2 text-right font-mono">
                                        Total
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredEpiRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={data.epiweek.weekCount + 3}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Belum ada kasus pada tahun{' '}
                                            {data.epiweek.year}.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredEpiRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/40"
                                        >
                                            <td className="sticky left-0 bg-[var(--surface)] px-2.5 py-1.5 font-mono text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="sticky left-8 bg-[var(--surface)] px-2.5 py-1.5 font-medium">
                                                {r.name}
                                            </td>
                                            {r.weeks.map((c, idx) => (
                                                <td
                                                    key={idx}
                                                    className={cn(
                                                        'px-1.5 py-1.5 text-center font-mono',
                                                        c > 0
                                                            ? 'font-semibold text-foreground'
                                                            : 'text-muted-foreground/40',
                                                    )}
                                                >
                                                    {c || '·'}
                                                </td>
                                            ))}
                                            <td className="px-2.5 py-1.5 text-right font-mono font-semibold">
                                                {r.total}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                            {filteredEpiRows.length > 0 && (
                                <tfoot>
                                    <tr className="border-t border-[var(--border)] bg-[var(--raised)] font-semibold">
                                        <td className="px-2.5 py-2" colSpan={2}>
                                            TOTAL MINGGUAN
                                        </td>
                                        {data.epiweek.totalWeeks.map((c, i) => (
                                            <td
                                                key={i}
                                                className="px-1.5 py-2 text-center font-mono"
                                            >
                                                {c}
                                            </td>
                                        ))}
                                        <td className="px-2.5 py-2 text-right font-mono">
                                            {data.epiweek.grandTotal}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Panel>
            )}

            {/* Tab 4: Matriks Harian Tgl 1 - 31 */}
            {activeTab === 'daily' && (
                <Panel>
                    <div className="border-b border-[var(--rule)] px-4 py-2.5 text-[12px] font-medium">
                        Matriks Harian {data.daily.monthLabel} {data.daily.year}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[11.5px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[10.5px] font-semibold text-muted-foreground">
                                    <th className="sticky left-0 z-10 bg-[var(--raised)] px-2.5 py-2">
                                        No
                                    </th>
                                    <th className="sticky left-8 z-10 min-w-[160px] bg-[var(--raised)] px-2.5 py-2">
                                        Wilayah
                                    </th>
                                    {Array.from(
                                        {
                                            length: data.daily.matrix
                                                .daysInMonth,
                                        },
                                        (_, i) => i + 1,
                                    ).map((d) => (
                                        <th
                                            key={d}
                                            className={cn(
                                                'px-1.5 py-2 text-center font-mono',
                                                data.daily.matrix.weekendDays.includes(
                                                    d,
                                                ) && 'bg-amber-500/10',
                                            )}
                                        >
                                            {d}
                                        </th>
                                    ))}
                                    <th className="px-2.5 py-2 text-right font-mono">
                                        Total
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredDailyRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={
                                                data.daily.matrix.daysInMonth +
                                                3
                                            }
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Belum ada kasus pada bulan ini.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredDailyRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/40"
                                        >
                                            <td className="sticky left-0 bg-[var(--surface)] px-2.5 py-1.5 font-mono text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="sticky left-8 bg-[var(--surface)] px-2.5 py-1.5 font-medium">
                                                {r.name}
                                            </td>
                                            {r.days.map((c, idx) => (
                                                <td
                                                    key={idx}
                                                    className={cn(
                                                        'px-1.5 py-1.5 text-center font-mono',
                                                        data.daily.matrix.weekendDays.includes(
                                                            idx + 1,
                                                        ) && 'bg-amber-500/5',
                                                        c > 0
                                                            ? 'font-semibold text-foreground'
                                                            : 'text-muted-foreground/40',
                                                    )}
                                                >
                                                    {c || '·'}
                                                </td>
                                            ))}
                                            <td className="px-2.5 py-1.5 text-right font-mono font-semibold">
                                                {r.total}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                            {filteredDailyRows.length > 0 && (
                                <tfoot>
                                    <tr className="border-t border-[var(--border)] bg-[var(--raised)] font-semibold">
                                        <td className="px-2.5 py-2" colSpan={2}>
                                            TOTAL HARIAN
                                        </td>
                                        {data.daily.matrix.dayTotals.map(
                                            (c, i) => (
                                                <td
                                                    key={i}
                                                    className="px-1.5 py-2 text-center font-mono"
                                                >
                                                    {c}
                                                </td>
                                            ),
                                        )}
                                        <td className="px-2.5 py-2 text-right font-mono">
                                            {data.daily.matrix.grandTotal}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Panel>
            )}

            {/* Tab 5: Stratifikasi Rawan 3-Th */}
            {activeTab === 'stratification' && (
                <Panel>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    <th className="px-3 py-2.5">No</th>
                                    <th className="px-3 py-2.5">Kelurahan</th>
                                    <th className="px-3 py-2.5">Kecamatan</th>
                                    {data.stratification.years.map((yr) => (
                                        <th
                                            key={yr}
                                            className="px-2 py-2.5 text-right font-mono"
                                        >
                                            {yr}
                                        </th>
                                    ))}
                                    <th className="px-2 py-2.5 text-right">
                                        Total 3-Th
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Berat / Fatal
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Dapat SABU
                                    </th>
                                    <th className="px-3 py-2.5">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredStratRows.map((r) => (
                                    <tr
                                        key={r.id}
                                        className="hover:bg-[var(--raised)]/40"
                                    >
                                        <td className="px-3 py-2 font-mono text-muted-foreground">
                                            {r.no}
                                        </td>
                                        <td className="px-3 py-2 font-medium">
                                            {r.kelurahanName}
                                        </td>
                                        <td className="px-3 py-2 text-muted-foreground">
                                            {r.kecamatan}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono">
                                            {r.yearCounts[0]}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono">
                                            {r.yearCounts[1]}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono">
                                            {r.yearCounts[2]}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono font-semibold">
                                            {r.total3Yr}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono">
                                            {r.severeOrDeathCount}
                                        </td>
                                        <td className="px-2 py-2 text-right font-mono">
                                            {r.antivenomGivenCount}
                                        </td>
                                        <td className="px-3 py-2">
                                            <Badge
                                                variant="outline"
                                                className={
                                                    STRAT_BADGE_CLASS[r.status]
                                                }
                                            >
                                                {
                                                    PAGHBTB_STRATIFICATION_LABEL[
                                                        r.status
                                                    ]
                                                }
                                            </Badge>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Panel>
            )}

            {/* Tab 6: Kepatuhan Pencatatan & SABU */}
            {activeTab === 'compliance' && (
                <Panel>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
                            <thead>
                                <tr className="border-b border-[var(--rule)] bg-[var(--raised)]/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    <th className="px-3 py-2.5">No</th>
                                    <th className="px-3 py-2.5">
                                        Puskesmas / Faskes
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Total
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        2 No. HP
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        SABU Tepat Indikasi
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Outcome Tercatat
                                    </th>
                                    <th className="px-2 py-2.5 text-right">
                                        Verifikasi Tuntas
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
                                            Belum ada data kepatuhan pada
                                            periode ini.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredComplianceRows.map((r) => (
                                        <tr
                                            key={r.id}
                                            className="hover:bg-[var(--raised)]/40"
                                        >
                                            <td className="px-3 py-2 font-mono text-muted-foreground">
                                                {r.no}
                                            </td>
                                            <td className="px-3 py-2 font-medium">
                                                {r.facilityName}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono font-semibold">
                                                {r.totalCases}
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.twoPhonesCount} (
                                                {fmtPct(r.twoPhonesPct)})
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.sabuIndicatedGivenCount}/
                                                {r.sabuIndicatedCount} (
                                                {fmtPct(r.sabuCompliancePct)})
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.outcomeRecordedCount} (
                                                {fmtPct(r.outcomeRecordedPct)})
                                            </td>
                                            <td className="px-2 py-2 text-right font-mono">
                                                {r.verifiedOrClosedCount} (
                                                {fmtPct(r.verifiedOrClosedPct)})
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono font-semibold">
                                                {fmtPct(r.complianceScore)}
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
