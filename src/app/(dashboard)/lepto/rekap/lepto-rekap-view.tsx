'use client';

import {
    Activity,
    BarChart3,
    Building2,
    ChevronRight,
    ClipboardCheck,
    Clock,
    Droplets,
    FileSpreadsheet,
    Loader2,
    Printer,
    RotateCcw,
    Search,
    ShieldAlert,
    Skull,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Dash, DataTable } from '@/components/shell/data-table';
import { Empty, Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import type { LeptoRegisterRow } from '@/lib/domain/lepto';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASS_TONE,
    type LeptoCaseClass,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOME_TONE,
    type LeptoOutcome,
    leptoStatusLabel,
    leptoStatusTone,
} from '@/lib/domain/lepto-labels';
import type {
    LeptoAgeBracketFilter,
    LeptoGroupBy,
    LeptoRekapTab,
    LeptoSurveillanceFilters,
    LeptoSurveillanceRekapResult,
    LeptoWilayahScope,
} from '@/lib/domain/lepto-rekap';
import {
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    PERIOD_TYPES,
    type PeriodSpec,
    type PeriodType,
    todayJakartaParts,
} from '@/lib/domain/report-period';
import type { WilayahKelurahanOption } from '@/lib/domain/surveillance-types';
import { formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { LeptoAgeTable, type LeptoAgeViewMode } from './lepto-age-table';

const SELECT_CLS =
    'h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

function pct(part: number, total: number): number {
    if (total <= 0) return 0;
    return Math.round((part / total) * 100);
}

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
    if (type === 'bulanan') {
        return { type: 'bulanan', year, value: refMonth };
    }
    return { type: 'tahunan', year };
}

function MonthlyTrendChart({
    months,
    year,
}: {
    months: Array<{ month: number; label: string; total: number }>;
    year: number;
}) {
    const maxVal = Math.max(1, ...months.map((m) => m.total));
    const niceMax = Math.max(4, Math.ceil(maxVal / 4) * 4);
    const width = 640;
    const height = 220;
    const padLeft = 36;
    const padRight = 12;
    const padTop = 24;
    const padBottom = 30;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;
    const stepX = chartW / 12;
    const barW = Math.min(28, stepX * 0.58);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-auto w-full"
            role="img"
            aria-label={`Grafik tren kasus Leptospirosis bulanan tahun ${year}`}
        >
            {ticks.map((tick) => {
                const y = padTop + chartH - (tick / niceMax) * chartH;
                return (
                    <g key={tick}>
                        <line
                            x1={padLeft}
                            x2={width - padRight}
                            y1={y}
                            y2={y}
                            stroke="var(--border)"
                            strokeDasharray={tick === 0 ? undefined : '3 3'}
                            strokeWidth={1}
                        />
                        <text
                            x={padLeft - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            fill="var(--faint)"
                            fontSize={10}
                            className="font-mono tabular-nums"
                        >
                            {tick}
                        </text>
                    </g>
                );
            })}

            {months.map((m, idx) => {
                const cx = padLeft + stepX * idx + stepX / 2;
                const x = cx - barW / 2;
                const barH =
                    m.total > 0 ? Math.max(6, (m.total / niceMax) * chartH) : 3;
                const y = padTop + chartH - barH;
                return (
                    <g key={m.month}>
                        <title>{`${m.label} ${year}: ${m.total} kasus`}</title>
                        <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={barH}
                            rx={m.total > 0 ? 4 : 1.5}
                            fill={
                                m.total > 0 ? 'var(--accent)' : 'var(--raised)'
                            }
                        />
                        {m.total > 0 && (
                            <text
                                x={cx}
                                y={y - 6}
                                textAnchor="middle"
                                fill="var(--text)"
                                fontSize={10.5}
                                fontWeight={600}
                                className="font-mono tabular-nums"
                            >
                                {m.total}
                            </text>
                        )}
                        <text
                            x={cx}
                            y={height - 10}
                            textAnchor="middle"
                            fill="var(--muted)"
                            fontSize={10.5}
                        >
                            {m.label}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

function CompositionBar({
    title,
    total,
    segments,
}: {
    title: string;
    total: number;
    segments: Array<{ label: string; value: number; colorClass: string }>;
}) {
    return (
        <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-foreground">{title}</span>
                <span className="font-mono text-muted-foreground tabular-nums">
                    {formatNumber(total)} kasus
                </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                {total > 0 &&
                    segments.map((s) =>
                        s.value > 0 ? (
                            <div
                                key={s.label}
                                className={cn(
                                    'h-full transition-[width]',
                                    s.colorClass,
                                )}
                                style={{
                                    width: `${(s.value / total) * 100}%`,
                                }}
                                title={`${s.label}: ${s.value}`}
                            />
                        ) : null,
                    )}
            </div>
            <ul className="space-y-1.5">
                {segments.map((s) => (
                    <li
                        key={s.label}
                        className="flex items-center justify-between text-[12.5px]"
                    >
                        <span className="flex items-center gap-2 text-muted-foreground">
                            <span
                                className={cn(
                                    'size-2 shrink-0 rounded-full',
                                    s.colorClass,
                                )}
                                aria-hidden
                            />
                            {s.label}
                        </span>
                        <span className="font-mono font-medium text-foreground tabular-nums">
                            {formatNumber(s.value)}{' '}
                            <span className="text-[11px] font-normal text-muted-foreground">
                                ({pct(s.value, total)}%)
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function CaseRegisterTable({
    rows,
    title,
}: {
    rows: LeptoRegisterRow[];
    title: string;
}) {
    const tableRows = rows.slice(0, 300);
    return (
        <Panel title={title} aside={`${formatNumber(rows.length)} kasus`}>
            {tableRows.length === 0 ? (
                <div className="p-6">
                    <Empty>
                        Belum ada kasus Leptospirosis pada filter aktif.
                    </Empty>
                </div>
            ) : (
                <DataTable
                    rows={tableRows}
                    minWidth={980}
                    empty="Belum ada kasus."
                    caption={title}
                    columns={[
                        {
                            key: 'pasien',
                            header: 'Pasien',
                            cell: (r) => (
                                <div className="space-y-0.5">
                                    <Link
                                        href={`/lepto/${r.id}`}
                                        className="text-[12.5px] font-semibold text-foreground underline-offset-4 hover:text-[var(--accent)] hover:underline"
                                    >
                                        {r.patientName}
                                    </Link>
                                    <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                        {r.patientAge} th /{' '}
                                        {r.patientGender === 'L' ? 'L' : 'P'}
                                        {r.occupation
                                            ? ` · ${r.occupation}`
                                            : ''}{' '}
                                        ·{' '}
                                        <span className="font-mono text-[11px]">
                                            {r.reportNumber}
                                        </span>
                                    </p>
                                </div>
                            ),
                            sortBy: (r) => r.patientName,
                        },
                        {
                            key: 'wilayah',
                            header: 'Wilayah',
                            cell: (r) => (
                                <div className="space-y-0.5 text-[12.5px]">
                                    <p className="font-medium">
                                        {r.kelurahan ?? <Dash />}
                                    </p>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        {r.kecamatan ?? '—'}
                                        {r.kota ? ` · ${r.kota}` : ''}
                                    </p>
                                </div>
                            ),
                        },
                        {
                            key: 'onset',
                            header: 'Onset / Faskes',
                            cell: (r) => (
                                <div className="space-y-0.5 text-[12.5px]">
                                    <p className="tabular-nums">
                                        {formatDate(r.onsetDate)}
                                    </p>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        {r.assignedPuskesmasName ??
                                            r.sourceFacilityName ??
                                            '—'}
                                    </p>
                                </div>
                            ),
                            sortBy: (r) => r.onsetDate.getTime(),
                        },
                        {
                            key: 'klasifikasi',
                            header: 'Klasifikasi',
                            cell: (r) => (
                                <StatusText
                                    tone={LEPTO_CASE_CLASS_TONE[r.caseClass]}
                                >
                                    {LEPTO_CASE_CLASS_LABEL[r.caseClass]}
                                </StatusText>
                            ),
                            sortBy: (r) => r.caseClass,
                        },
                        {
                            key: 'outcome',
                            header: 'Keadaan',
                            cell: (r) => (
                                <StatusText tone={LEPTO_OUTCOME_TONE[r.outcome]}>
                                    {LEPTO_OUTCOME_LABEL[r.outcome]}
                                </StatusText>
                            ),
                            sortBy: (r) => r.outcome,
                        },
                        {
                            key: 'status',
                            header: 'Status',
                            cell: (r) => (
                                <StatusText tone={leptoStatusTone(r.status)}>
                                    {leptoStatusLabel(r.status)}
                                </StatusText>
                            ),
                            sortBy: (r) => r.status,
                        },
                        {
                            key: 'pe',
                            header: 'PE',
                            cell: (r) => (
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] leading-none font-medium',
                                        r.hasPe
                                            ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {r.hasPe ? 'PE Selesai' : 'Belum PE'}
                                </span>
                            ),
                            sortBy: (r) => (r.hasPe ? 1 : 0),
                        },
                        {
                            key: 'aksi',
                            header: 'Aksi',
                            cell: (r) => (
                                <Button asChild variant="outline" size="xs">
                                    <Link href={`/lepto/${r.id}`}>Buka</Link>
                                </Button>
                            ),
                        },
                    ]}
                />
            )}
        </Panel>
    );
}

const FASKES_BADGE: Record<
    'RUMAH_SAKIT' | 'PUSKESMAS' | 'LAINNYA',
    { label: string; cls: string }
> = {
    RUMAH_SAKIT: {
        label: 'Rumah Sakit',
        cls: 'border-[var(--border)] bg-[var(--active)] text-[var(--accent)]',
    },
    PUSKESMAS: {
        label: 'Puskesmas',
        cls: 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
    },
    LAINNYA: {
        label: 'Lainnya',
        cls: 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
    },
};

export function LeptoRekapView({
    activeTab,
    initialAgeMode,
    data,
    userRole,
    availableYears,
    kelurahanOptions,
    puskesmasOptions,
    canExport,
}: {
    activeTab: LeptoRekapTab;
    initialAgeMode: LeptoAgeViewMode;
    data: LeptoSurveillanceRekapResult;
    userRole: string;
    availableYears: number[];
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    canExport: boolean;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [searchQuery, setSearchQuery] = useState('');
    const [ageMode, setAgeMode] = useState<LeptoAgeViewMode>(initialAgeMode);
    const [downloading, setDownloading] = useState(false);

    const isRs = userRole === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = userRole === 'DINKES' || userRole === 'ADMIN';

    const kecamatanOptions = useMemo(() => {
        const set = new Set<string>();
        for (const k of kelurahanOptions) {
            if (k.kecamatan) set.add(k.kecamatan);
        }
        return [...set].sort((a, b) => a.localeCompare(b, 'id'));
    }, [kelurahanOptions]);

    const filteredKelurahanOptions = useMemo(() => {
        const base = data.scope.kecamatan
            ? kelurahanOptions.filter(
                  (k) =>
                      k.kecamatan.trim().toLowerCase() ===
                      data.scope.kecamatan?.trim().toLowerCase(),
              )
            : kelurahanOptions;
        const set = new Set<string>();
        for (const k of base) {
            if (k.name) set.add(k.name);
        }
        return [...set].sort((a, b) => a.localeCompare(b, 'id'));
    }, [kelurahanOptions, data.scope.kecamatan]);

    const buildUrlParams = useCallback(
        (overrides: {
            tab?: LeptoRekapTab;
            groupBy?: LeptoGroupBy;
            ageMode?: LeptoAgeViewMode;
            period?: PeriodSpec;
            scope?: LeptoWilayahScope;
            filters?: LeptoSurveillanceFilters;
        }) => {
            const tab = overrides.tab ?? activeTab;
            const gb = overrides.groupBy ?? data.groupBy;
            const fmt = overrides.ageMode ?? ageMode;
            const period = overrides.period ?? data.periodSpec;
            const scope = overrides.scope ?? data.scope;
            const filters = overrides.filters ?? data.filters;

            const params = new URLSearchParams();
            if (tab !== 'age') params.set('tab', tab);
            if (tab === 'age' && fmt !== 'ringkas') params.set('fmt', fmt);
            if (!isRs && tab === 'age' && gb !== 'wilayah') {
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
                if (scope.kelurahan) params.set('kel', scope.kelurahan);
            }

            if (filters.caseClass) params.set('cls', filters.caseClass);
            if (filters.outcome) params.set('out', filters.outcome);
            if (filters.gender) params.set('jk', filters.gender);
            if (filters.ageBracket) params.set('umur', filters.ageBracket);
            if (filters.peStatus) params.set('pe', filters.peStatus);

            return params;
        },
        [activeTab, ageMode, data, isDinkesOrAdmin, isRs],
    );

    const navigate = useCallback(
        (overrides: Parameters<typeof buildUrlParams>[0]) => {
            const qs = buildUrlParams(overrides).toString();
            startTransition(() => {
                router.push(qs ? `/lepto/rekap?${qs}` : '/lepto/rekap');
            });
        },
        [buildUrlParams, router],
    );

    const handleAgeModeChange = (next: LeptoAgeViewMode) => {
        setAgeMode(next);
        navigate({ ageMode: next });
    };

    const handleDrillDown = (rowName: string) => {
        if (data.level === 'puskesmas') {
            const match = puskesmasOptions.find(
                (p) => p.name.trim().toLowerCase() === rowName.trim().toLowerCase(),
            );
            if (match) {
                navigate({
                    groupBy: 'wilayah',
                    scope: { puskesmasId: match.id },
                });
            }
            return;
        }
        if (data.level === 'kecamatan') {
            navigate({
                groupBy: 'kelurahan',
                scope: {
                    puskesmasId: data.scope.puskesmasId,
                    kecamatan: rowName,
                },
            });
            return;
        }
        if (data.level === 'kelurahan') {
            if (data.scope.kecamatan) {
                navigate({
                    scope: {
                        puskesmasId: data.scope.puskesmasId,
                        kecamatan: data.scope.kecamatan,
                        kelurahan: rowName,
                    },
                });
            } else {
                const parts = rowName.split('/').map((s) => s.trim());
                navigate({
                    scope: {
                        puskesmasId: data.scope.puskesmasId,
                        kelurahan: parts[0] || rowName,
                        kecamatan: parts[1] || undefined,
                    },
                });
            }
        }
    };

    const handleExportExcel = async () => {
        setDownloading(true);
        try {
            const qs = buildUrlParams({}).toString();
            const res = await fetch(`/api/export/lepto/excel?${qs}`);
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                throw new Error(body?.error || 'Gagal mengunduh file Excel');
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const cd = res.headers.get('Content-Disposition');
            let filename = `rekap-leptospirosis-${data.periodFileSlug}.xlsx`;
            if (cd?.includes('filename=')) {
                const m = cd.match(/filename="?([^"]+)"?/);
                if (m?.[1]) filename = m[1];
            }
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success('Laporan Excel Leptospirosis berhasil diunduh.');
        } catch (err) {
            toast.error(
                err instanceof Error
                    ? err.message
                    : 'Gagal mengekspor berkas Excel.',
            );
        } finally {
            setDownloading(false);
        }
    };

    const hasActiveClinicalFilter = Boolean(
        data.filters.caseClass ||
            data.filters.outcome ||
            data.filters.gender ||
            data.filters.ageBracket ||
            data.filters.peStatus ||
            data.scope.puskesmasId ||
            data.scope.kecamatan ||
            data.scope.kelurahan ||
            searchQuery.trim(),
    );

    const tabs: Array<{
        id: LeptoRekapTab;
        label: string;
        icon: typeof BarChart3;
    }> = [
        {
            id: 'age',
            label: isRs ? 'Rekap Per Tanggal' : 'Golongan Umur',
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
            id: 'klinis',
            label: 'Tren & Profil Klinis',
            icon: Activity,
        },
        ...(isDinkesOrAdmin
            ? [
                  {
                      id: 'pe_compliance' as const,
                      label: 'Kepatuhan PE',
                      icon: Clock,
                  },
              ]
            : []),
    ];

    const yearOptions =
        availableYears.length > 0 ? availableYears : [data.year];
    const refMonth = todayJakartaParts().month;
    const weeksInYear = getIsoWeeksInYear(data.periodSpec.year);

    const qNorm = searchQuery.trim().toLowerCase();
    const visibleFaskes = useMemo(() => {
        if (!qNorm) return data.faskesRows;
        return data.faskesRows.filter((f) =>
            f.name.toLowerCase().includes(qNorm),
        );
    }, [data.faskesRows, qNorm]);

    const visiblePeRows = useMemo(() => {
        if (!qNorm) return data.peComplianceRows;
        return data.peComplianceRows.filter((r) =>
            r.puskesmasName.toLowerCase().includes(qNorm),
        );
    }, [data.peComplianceRows, qNorm]);

    const visibleRegisterRows = useMemo(() => {
        if (!qNorm) return data.filteredRows;
        return data.filteredRows.filter((r) => {
            const hay =
                `${r.patientName} ${r.reportNumber} ${r.kelurahan ?? ''} ${r.kecamatan ?? ''} ${r.assignedPuskesmasName ?? ''} ${r.sourceFacilityName ?? ''}`.toLowerCase();
            return hay.includes(qNorm);
        });
    }, [data.filteredRows, qNorm]);

    return (
        <div
            className={cn(
                'min-w-0 space-y-4 transition-opacity duration-150',
                isPending && 'opacity-70',
            )}
        >
            <style>{`@media print { @page { size: landscape; margin: 10mm; } }`}</style>

            {/* Top-Level Tab Switcher (4 tabs — without Stratifikasi 3-Th or Mingguan SKDR) */}
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div
                    role="tablist"
                    aria-label="Jenis tabel rekapitulasi Leptospirosis"
                    className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => navigate({ tab: tab.id })}
                                className={cn(
                                    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-xs font-medium whitespace-nowrap transition-[background-color,color,box-shadow]',
                                    active
                                        ? 'bg-[var(--surface)] font-semibold text-foreground shadow-xs ring-1 ring-[var(--border)]'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Icon
                                    className={cn(
                                        'size-3.5',
                                        active
                                            ? 'text-[var(--accent)]'
                                            : 'opacity-75',
                                    )}
                                    aria-hidden
                                />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {isPending && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2
                            className="size-3.5 animate-spin text-[var(--accent)]"
                            aria-hidden
                        />
                        Memuat data…
                    </span>
                )}
            </div>

            {/* Single Command Filter Bar */}
            <section
                aria-label="Filter rekap Leptospirosis"
                className="surface space-y-2.5 p-3 print:hidden"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            aria-label="Tipe periode"
                            className={SELECT_CLS}
                            value={data.periodSpec.type}
                            onChange={(e) => {
                                const nextType = e.target.value as PeriodType;
                                navigate({
                                    period: defaultSpecForType(
                                        nextType,
                                        data.periodSpec.year,
                                        refMonth,
                                    ),
                                });
                            }}
                        >
                            {PERIOD_TYPES.map((pt) => (
                                <option key={pt} value={pt}>
                                    {PERIOD_LABEL[pt]}
                                </option>
                            ))}
                        </select>

                        {data.periodSpec.type !== 'harian' && (
                            <select
                                aria-label="Tahun periode"
                                className={cn(SELECT_CLS, 'font-mono')}
                                value={data.periodSpec.year}
                                onChange={(e) => {
                                    const y = Number(e.target.value);
                                    navigate({
                                        period: {
                                            ...data.periodSpec,
                                            year: y,
                                        },
                                    });
                                }}
                            >
                                {yearOptions.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                        )}

                        {data.periodSpec.type === 'bulanan' && (
                            <select
                                aria-label="Bulan"
                                className={SELECT_CLS}
                                value={data.periodSpec.value ?? refMonth}
                                onChange={(e) =>
                                    navigate({
                                        period: {
                                            type: 'bulanan',
                                            year: data.periodSpec.year,
                                            value: Number(e.target.value),
                                        },
                                    })
                                }
                            >
                                {MONTH_NAMES_ID.slice(1).map((label, i) => (
                                    <option key={label} value={i + 1}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        )}

                        {data.periodSpec.type === 'triwulan' && (
                            <select
                                aria-label="Triwulan"
                                className={SELECT_CLS}
                                value={data.periodSpec.value ?? 1}
                                onChange={(e) =>
                                    navigate({
                                        period: {
                                            type: 'triwulan',
                                            year: data.periodSpec.year,
                                            value: Number(e.target.value),
                                        },
                                    })
                                }
                            >
                                {[1, 2, 3, 4].map((tw) => (
                                    <option key={tw} value={tw}>
                                        Triwulan {tw}
                                    </option>
                                ))}
                            </select>
                        )}

                        {data.periodSpec.type === 'semester' && (
                            <select
                                aria-label="Semester"
                                className={SELECT_CLS}
                                value={data.periodSpec.value ?? 1}
                                onChange={(e) =>
                                    navigate({
                                        period: {
                                            type: 'semester',
                                            year: data.periodSpec.year,
                                            value: Number(e.target.value),
                                        },
                                    })
                                }
                            >
                                <option value={1}>Semester 1 (Jan–Jun)</option>
                                <option value={2}>Semester 2 (Jul–Des)</option>
                            </select>
                        )}

                        {data.periodSpec.type === 'mingguan' && (
                            <select
                                aria-label="Minggu ISO"
                                className={cn(SELECT_CLS, 'font-mono')}
                                value={data.periodSpec.value ?? 1}
                                onChange={(e) =>
                                    navigate({
                                        period: {
                                            type: 'mingguan',
                                            year: data.periodSpec.year,
                                            value: Number(e.target.value),
                                        },
                                    })
                                }
                            >
                                {Array.from(
                                    { length: weeksInYear },
                                    (_, i) => i + 1,
                                ).map((w) => (
                                    <option key={w} value={w}>
                                        M{w}
                                    </option>
                                ))}
                            </select>
                        )}

                        {data.periodSpec.type === 'harian' && (
                            <Input
                                type="date"
                                aria-label="Tanggal spesifik"
                                value={
                                    data.periodSpec.date ??
                                    todayJakartaParts().isoDate
                                }
                                onChange={(e) => {
                                    const d = e.target.value;
                                    if (!d) return;
                                    navigate({
                                        period: {
                                            type: 'harian',
                                            year: Number(d.slice(0, 4)),
                                            date: d,
                                        },
                                    });
                                }}
                                className="h-8 w-[150px] font-mono text-[12px]"
                            />
                        )}

                        {!isRs && isDinkesOrAdmin && (
                            <select
                                aria-label="Filter Puskesmas"
                                className={cn(SELECT_CLS, 'max-w-[200px]')}
                                value={data.scope.puskesmasId ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        scope: {
                                            puskesmasId:
                                                e.target.value || undefined,
                                        },
                                    })
                                }
                            >
                                <option value="">Semua Puskesmas</option>
                                {puskesmasOptions.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        )}

                        {!isRs && (
                            <select
                                aria-label="Filter Kecamatan"
                                className={cn(SELECT_CLS, 'max-w-[180px]')}
                                value={data.scope.kecamatan ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        scope: {
                                            puskesmasId: data.scope.puskesmasId,
                                            kecamatan:
                                                e.target.value || undefined,
                                        },
                                    })
                                }
                            >
                                <option value="">Semua Kecamatan</option>
                                {kecamatanOptions.map((kec) => (
                                    <option key={kec} value={kec}>
                                        {kec}
                                    </option>
                                ))}
                            </select>
                        )}

                        {!isRs && (
                            <select
                                aria-label="Filter Kelurahan"
                                className={cn(SELECT_CLS, 'max-w-[180px]')}
                                value={data.scope.kelurahan ?? ''}
                                onChange={(e) =>
                                    navigate({
                                        scope: {
                                            puskesmasId: data.scope.puskesmasId,
                                            kecamatan: data.scope.kecamatan,
                                            kelurahan:
                                                e.target.value || undefined,
                                        },
                                    })
                                }
                            >
                                <option value="">Semua Kelurahan</option>
                                {filteredKelurahanOptions.map((kel) => (
                                    <option key={kel} value={kel}>
                                        {kel}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-[12px]"
                            onClick={() => window.print()}
                        >
                            <Printer className="size-3.5" aria-hidden />
                            Cetak
                        </Button>
                        {canExport && (
                            <Button
                                type="button"
                                size="sm"
                                className="h-8 gap-1.5 text-[12px]"
                                disabled={downloading}
                                onClick={handleExportExcel}
                            >
                                {downloading ? (
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <FileSpreadsheet
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                )}
                                Unduh Excel
                            </Button>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            aria-label="Filter klasifikasi kasus"
                            className={SELECT_CLS}
                            value={data.filters.caseClass ?? ''}
                            onChange={(e) =>
                                navigate({
                                    filters: {
                                        ...data.filters,
                                        caseClass: (e.target.value ||
                                            undefined) as
                                            | LeptoCaseClass
                                            | undefined,
                                    },
                                })
                            }
                        >
                            <option value="">Semua Klasifikasi</option>
                            <option value="SUSPEK">Suspek</option>
                            <option value="PROBABLE">Probable</option>
                            <option value="KONFIRMASI">Konfirmasi</option>
                        </select>

                        <select
                            aria-label="Filter keadaan penderita"
                            className={SELECT_CLS}
                            value={data.filters.outcome ?? ''}
                            onChange={(e) =>
                                navigate({
                                    filters: {
                                        ...data.filters,
                                        outcome: (e.target.value ||
                                            undefined) as
                                            | LeptoOutcome
                                            | undefined,
                                    },
                                })
                            }
                        >
                            <option value="">Semua Keadaan</option>
                            <option value="SEMBUH">Sembuh</option>
                            <option value="MASIH_DIRAWAT">Masih Dirawat</option>
                            <option value="MENINGGAL">Meninggal</option>
                        </select>

                        <select
                            aria-label="Filter jenis kelamin"
                            className={SELECT_CLS}
                            value={data.filters.gender ?? ''}
                            onChange={(e) =>
                                navigate({
                                    filters: {
                                        ...data.filters,
                                        gender: (e.target.value ||
                                            undefined) as 'L' | 'P' | undefined,
                                    },
                                })
                            }
                        >
                            <option value="">Semua JK</option>
                            <option value="L">Laki-laki (L)</option>
                            <option value="P">Perempuan (P)</option>
                        </select>

                        <select
                            aria-label="Filter golongan umur"
                            className={SELECT_CLS}
                            value={data.filters.ageBracket ?? ''}
                            onChange={(e) =>
                                navigate({
                                    filters: {
                                        ...data.filters,
                                        ageBracket: (e.target.value ||
                                            undefined) as
                                            | LeptoAgeBracketFilter
                                            | undefined,
                                    },
                                })
                            }
                        >
                            <option value="">Semua Umur</option>
                            <option value="under1">&lt; 1 th</option>
                            <option value="age1_4">1 - 4 th</option>
                            <option value="age5_14">5 - 14 th</option>
                            <option value="age15_44">15 - 44 th</option>
                            <option value="over44">&gt; 44 th</option>
                        </select>

                        <select
                            aria-label="Filter status PE"
                            className={SELECT_CLS}
                            value={data.filters.peStatus ?? ''}
                            onChange={(e) =>
                                navigate({
                                    filters: {
                                        ...data.filters,
                                        peStatus: (e.target.value ||
                                            undefined) as
                                            | 'DONE'
                                            | 'PENDING'
                                            | undefined,
                                    },
                                })
                            }
                        >
                            <option value="">Semua Status PE</option>
                            <option value="DONE">Sudah PE</option>
                            <option value="PENDING">Belum PE</option>
                        </select>

                        {hasActiveClinicalFilter && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() => {
                                    setSearchQuery('');
                                    navigate({ scope: {}, filters: {} });
                                }}
                            >
                                <RotateCcw className="size-3" aria-hidden />
                                Reset Filter
                            </Button>
                        )}
                    </div>

                    <InputGroup className="h-8 w-full sm:w-64">
                        <InputGroupAddon>
                            <Search className="size-3.5" aria-hidden />
                        </InputGroupAddon>
                        <InputGroupInput
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari wilayah, faskes, pasien…"
                            aria-label="Cari di tabel rekap"
                        />
                    </InputGroup>
                </div>
            </section>

            {/* Unified 4-Metric Strip + Interactive Classification Filter Chips */}
            <div className="space-y-2.5">
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Kasus"
                        value={data.summary.total}
                        icon={Droplets}
                        hint={`L ${data.summary.male} · P ${data.summary.female} · ${data.periodShortLabel}`}
                    />
                    <Stat
                        label="Kasus Konfirmasi"
                        value={data.summary.confirmed}
                        icon={ShieldAlert}
                        signal={data.summary.confirmed > 0 ? 'warn' : 'neutral'}
                        hint={`${pct(data.summary.confirmed, data.summary.total)}% dari total kasus`}
                    />
                    <Stat
                        label="Cakupan PE"
                        value={`${data.summary.peCoveragePct.toFixed(1)}%`}
                        icon={ClipboardCheck}
                        signal={
                            data.summary.total === 0
                                ? 'neutral'
                                : data.summary.pePending === 0
                                  ? 'good'
                                  : 'warn'
                        }
                        hint={`${data.summary.peDone} selesai · ${data.summary.pePending} belum PE`}
                    />
                    <Stat
                        label="Meninggal / CFR"
                        value={`${data.summary.cfrPct.toFixed(1)}%`}
                        icon={Skull}
                        signal={data.summary.died > 0 ? 'bad' : 'good'}
                        hint={`${data.summary.died} meninggal · ${data.summary.dirawat} dirawat`}
                    />
                </StatRow>

                <div
                    role="group"
                    aria-label="Filter cepat klasifikasi kasus"
                    className="flex flex-wrap items-center gap-1.5 print:hidden"
                >
                    {(
                        [
                            {
                                key: undefined,
                                label: 'Semua',
                                count: data.summary.total,
                            },
                            {
                                key: 'SUSPEK' as const,
                                label: 'Suspek',
                                count: data.summary.suspect,
                            },
                            {
                                key: 'PROBABLE' as const,
                                label: 'Probable',
                                count: data.summary.probable,
                            },
                            {
                                key: 'KONFIRMASI' as const,
                                label: 'Konfirmasi',
                                count: data.summary.confirmed,
                            },
                        ] as const
                    ).map((chip) => {
                        const active =
                            (data.filters.caseClass ?? undefined) === chip.key;
                        return (
                            <button
                                key={chip.label}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                    navigate({
                                        filters: {
                                            ...data.filters,
                                            caseClass: chip.key,
                                        },
                                    })
                                }
                                className={cn(
                                    'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                                    active
                                        ? 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <span>{chip.label}</span>
                                <span className="font-mono text-[11px] tabular-nums">
                                    {formatNumber(chip.count)}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Contextual Drill-Down Breadcrumb */}
            {!isRs && data.breadcrumbs.length > 1 && (
                <nav
                    aria-label="Jejak wilayah rekap"
                    className="flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground print:hidden"
                >
                    {data.breadcrumbs.map((bc, idx) => {
                        const isLast = idx === data.breadcrumbs.length - 1;
                        return (
                            <span
                                key={`${bc.label}-${idx}`}
                                className="inline-flex items-center gap-1"
                            >
                                {idx > 0 && (
                                    <ChevronRight
                                        className="size-3 text-muted-foreground/60"
                                        aria-hidden
                                    />
                                )}
                                {isLast ? (
                                    <span className="font-semibold text-foreground">
                                        {bc.label}
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            navigate({
                                                scope: bc.scope,
                                                groupBy:
                                                    idx === 0
                                                        ? 'wilayah'
                                                        : data.groupBy,
                                            })
                                        }
                                        className="cursor-pointer hover:text-[var(--accent)] hover:underline"
                                    >
                                        {bc.label}
                                    </button>
                                )}
                            </span>
                        );
                    })}
                </nav>
            )}

            {/* Active Tab Body */}
            {activeTab === 'age' &&
                (data.level === 'cases' ? (
                    <CaseRegisterTable
                        rows={visibleRegisterRows}
                        title={`Daftar Kasus — ${data.locationName}`}
                    />
                ) : (
                    <LeptoAgeTable
                        report={data.ageReport}
                        level={data.level}
                        groupBy={data.groupBy}
                        onGroupByChange={
                            !isRs
                                ? (gb) => navigate({ groupBy: gb, scope: {} })
                                : undefined
                        }
                        canGroupByPuskesmas={isDinkesOrAdmin}
                        mode={ageMode}
                        onModeChange={handleAgeModeChange}
                        searchQuery={searchQuery}
                        onDrillDown={!isRs ? handleDrillDown : undefined}
                        periodLabel={data.periodShortLabel}
                    />
                ))}

            {activeTab === 'faskes' && !isRs && (
                <Panel
                    title="Penemuan Kasus Leptospirosis per Faskes (RS & Puskesmas)"
                    aside={`${formatNumber(visibleFaskes.length)} faskes`}
                >
                    {visibleFaskes.length === 0 ? (
                        <div className="p-8">
                            <Empty>
                                Belum ada data penemuan faskes pada periode ini.
                            </Empty>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[920px] border-collapse text-[12px]">
                                <thead className="border-b border-[var(--border)] bg-[var(--raised)]/65 text-[10.5px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                                    <tr>
                                        <th className="w-10 px-3 py-2.5 text-center">
                                            No
                                        </th>
                                        <th className="px-3 py-2.5 text-left">
                                            Fasilitas Kesehatan
                                        </th>
                                        <th className="px-3 py-2.5 text-left">
                                            Kategori
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Total
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Suspek
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Probable
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Konf.
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Sembuh
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Dirawat
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            Meninggal
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            CFR %
                                        </th>
                                        <th className="px-2.5 py-2.5 text-right">
                                            PE
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            Porsi
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--rule)]">
                                    {visibleFaskes.map((f, idx) => {
                                        const badge = FASKES_BADGE[f.category];
                                        return (
                                            <tr
                                                key={f.id}
                                                className="transition-colors hover:bg-[var(--raised)]/35"
                                            >
                                                <td className="px-3 py-2.5 text-center font-mono text-muted-foreground tabular-nums">
                                                    {idx + 1}
                                                </td>
                                                <td className="px-3 py-2.5 font-medium text-foreground">
                                                    {f.name}
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] leading-none font-medium',
                                                            badge.cls,
                                                        )}
                                                    >
                                                        {badge.label}
                                                    </span>
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-foreground tabular-nums">
                                                    {formatNumber(f.total)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(f.suspect)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(f.probable)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono text-foreground tabular-nums">
                                                    {formatNumber(f.confirmed)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(f.sembuh)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(f.dirawat)}
                                                </td>
                                                <td
                                                    className={cn(
                                                        'px-2.5 py-2.5 text-right font-mono tabular-nums',
                                                        f.died > 0
                                                            ? 'font-semibold text-[var(--negative)]'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    {formatNumber(f.died)}
                                                </td>
                                                <td
                                                    className={cn(
                                                        'px-2.5 py-2.5 text-right font-mono tabular-nums',
                                                        f.cfrPct > 0
                                                            ? 'font-semibold text-[var(--negative)]'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    {f.cfrPct.toFixed(1)}%
                                                </td>
                                                <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                                    {formatNumber(f.peDone)}/
                                                    {formatNumber(f.total)}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {f.sharePct.toFixed(1)}%
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot className="border-t-2 border-[var(--border)] bg-[var(--raised)]/65 font-semibold">
                                    <tr>
                                        <td colSpan={3} className="px-3 py-2.5">
                                            TOTAL
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.total,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.suspect,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.probable,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.confirmed,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.sembuh,
                                            )}
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.dirawat,
                                            )}
                                        </td>
                                        <td
                                            className={cn(
                                                'px-2.5 py-2.5 text-right font-mono tabular-nums',
                                                data.faskesTotals.died > 0 &&
                                                    'text-[var(--negative)]',
                                            )}
                                        >
                                            {formatNumber(
                                                data.faskesTotals.died,
                                            )}
                                        </td>
                                        <td
                                            className={cn(
                                                'px-2.5 py-2.5 text-right font-mono tabular-nums',
                                                data.faskesTotals.cfrPct > 0 &&
                                                    'text-[var(--negative)]',
                                            )}
                                        >
                                            {data.faskesTotals.cfrPct.toFixed(
                                                1,
                                            )}
                                            %
                                        </td>
                                        <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.faskesTotals.peDone,
                                            )}
                                            /
                                            {formatNumber(
                                                data.faskesTotals.total,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {data.faskesTotals.total > 0
                                                ? '100.0%'
                                                : '0.0%'}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </Panel>
            )}

            {activeTab === 'klinis' && (
                <div className="space-y-4">
                    <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
                        <Panel
                            title="Tren Kasus Bulanan"
                            aside={`Onset WIB · ${data.year}`}
                        >
                            <div className="p-4">
                                <MonthlyTrendChart
                                    months={data.byMonth}
                                    year={data.year}
                                />
                            </div>
                        </Panel>

                        <Panel
                            title="Komposisi Klasifikasi & Outcome"
                            aside={data.periodShortLabel}
                        >
                            <div className="space-y-5 p-4">
                                <CompositionBar
                                    title="Klasifikasi Kasus"
                                    total={data.summary.total}
                                    segments={[
                                        {
                                            label: 'Suspek',
                                            value: data.summary.suspect,
                                            colorClass: 'bg-[var(--viz-4)]',
                                        },
                                        {
                                            label: 'Probable',
                                            value: data.summary.probable,
                                            colorClass: 'bg-[var(--viz-1)]',
                                        },
                                        {
                                            label: 'Konfirmasi',
                                            value: data.summary.confirmed,
                                            colorClass: 'bg-[var(--viz-2)]',
                                        },
                                    ]}
                                />
                                <div className="border-t border-[var(--rule)] pt-4">
                                    <CompositionBar
                                        title="Keadaan Penderita"
                                        total={data.summary.total}
                                        segments={[
                                            {
                                                label: 'Sembuh',
                                                value: data.summary.sembuh,
                                                colorClass:
                                                    'bg-[var(--positive)]',
                                            },
                                            {
                                                label: 'Masih Dirawat',
                                                value: data.summary.dirawat,
                                                colorClass: 'bg-[var(--info)]',
                                            },
                                            {
                                                label: 'Meninggal',
                                                value: data.summary.died,
                                                colorClass:
                                                    'bg-[var(--negative)]',
                                            },
                                        ]}
                                    />
                                </div>
                            </div>
                        </Panel>
                    </div>

                    <Panel
                        title="Distribusi Gejala Klinis Utama"
                        aside={`${formatNumber(data.symptomCounts.length)} gejala tercatat`}
                        padded
                    >
                        {data.symptomCounts.length === 0 ? (
                            <Empty>
                                Belum ada gejala klinis tercatat pada periode
                                ini.
                            </Empty>
                        ) : (
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {data.symptomCounts.map((s) => (
                                    <div key={s.label} className="space-y-1.5">
                                        <div className="flex items-center justify-between text-[12px]">
                                            <span className="truncate font-medium text-foreground">
                                                {s.label}
                                            </span>
                                            <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                                                {formatNumber(s.count)} (
                                                {s.pct.toFixed(1)}%)
                                            </span>
                                        </div>
                                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                            <div
                                                className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                                                style={{
                                                    width: `${Math.min(100, s.pct)}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Panel>

                    <CaseRegisterTable
                        rows={visibleRegisterRows}
                        title="Register Kasus Leptospirosis"
                    />
                </div>
            )}

            {activeTab === 'pe_compliance' && isDinkesOrAdmin && (
                <Panel
                    title="Kepatuhan & Ketepatan Waktu PE per Puskesmas"
                    aside={`${formatNumber(visiblePeRows.length)} puskesmas`}
                >
                    {visiblePeRows.length === 0 ? (
                        <div className="p-8">
                            <Empty>
                                Belum ada kasus untuk evaluasi kepatuhan PE pada
                                periode ini.
                            </Empty>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[780px] border-collapse text-[12px]">
                                <thead className="border-b border-[var(--border)] bg-[var(--raised)]/65 text-[10.5px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                                    <tr>
                                        <th className="w-10 px-3 py-2.5 text-center">
                                            No
                                        </th>
                                        <th className="px-3 py-2.5 text-left">
                                            Puskesmas
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            Total Kasus
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            Sudah PE
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            Belum PE
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            &lt; 24 Jam
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            24–72 Jam
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            &gt; 72 Jam
                                        </th>
                                        <th className="px-3 py-2.5 text-right">
                                            Cakupan PE
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--rule)]">
                                    {visiblePeRows.map((row, idx) => {
                                        const tone =
                                            row.compliancePct >= 90
                                                ? 'good'
                                                : row.compliancePct >= 60
                                                  ? 'warn'
                                                  : 'bad';
                                        return (
                                            <tr
                                                key={row.id}
                                                className="transition-colors hover:bg-[var(--raised)]/35"
                                            >
                                                <td className="px-3 py-2.5 text-center font-mono text-muted-foreground tabular-nums">
                                                    {idx + 1}
                                                </td>
                                                <td className="px-3 py-2.5 font-medium text-foreground">
                                                    {row.puskesmasName}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-mono font-semibold text-foreground tabular-nums">
                                                    {formatNumber(
                                                        row.totalCases,
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-mono text-foreground tabular-nums">
                                                    {formatNumber(row.peDone)}
                                                </td>
                                                <td
                                                    className={cn(
                                                        'px-3 py-2.5 text-right font-mono tabular-nums',
                                                        row.pePending > 0
                                                            ? 'font-semibold text-[var(--warning)]'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    {formatNumber(
                                                        row.pePending,
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(row.under24h)}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                                                    {formatNumber(
                                                        row.hours24to72,
                                                    )}
                                                </td>
                                                <td
                                                    className={cn(
                                                        'px-3 py-2.5 text-right font-mono tabular-nums',
                                                        row.over72h > 0
                                                            ? 'font-semibold text-[var(--negative)]'
                                                            : 'text-muted-foreground',
                                                    )}
                                                >
                                                    {formatNumber(row.over72h)}
                                                </td>
                                                <td className="px-3 py-2.5 text-right">
                                                    <StatusText tone={tone}>
                                                        {row.compliancePct.toFixed(
                                                            1,
                                                        )}
                                                        %
                                                    </StatusText>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot className="border-t-2 border-[var(--border)] bg-[var(--raised)]/65 font-semibold">
                                    <tr>
                                        <td colSpan={2} className="px-3 py-2.5">
                                            TOTAL
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals
                                                    .totalCases,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals.peDone,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals
                                                    .pePending,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals
                                                    .under24h,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals
                                                    .hours24to72,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {formatNumber(
                                                data.peComplianceTotals.over72h,
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                            {data.peComplianceTotals.compliancePct.toFixed(
                                                1,
                                            )}
                                            %
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    )}
                </Panel>
            )}
        </div>
    );
}
