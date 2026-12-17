'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    BarChart3,
    CheckCircle2,
    ClipboardCheck,
    FileDown,
    FileSpreadsheet,
    GitCompareArrows,
    ListChecks,
    Loader2,
    Map as MapIcon,
    Plus,
    Search,
    Send,
    Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import { ABJ_TARGET_PERCENT } from '@/lib/abj-calculator';
import type {
    AbjAnalyticsData,
    AbjFormOptions,
    AbjMapZone,
    AbjSurveyListRow,
} from '@/lib/domain/abj';
import {
    ABJ_CATEGORY_SHORT,
    ABJ_INPUT_MODE_LABEL,
    ABJ_STATUS_LABEL,
    ABJ_STATUS_TONE,
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
    canCreateAbjSurvey,
    canManageAbjSurveyRow,
    canSubmitAbjSurveyRow,
    canVerifyAbjSurvey,
    getSubtypeLabel,
    isNonResidentialCategory,
    type AbjSurveyCategory,
    type AbjSurveyStatus,
} from '@/lib/domain/abj-labels';
import {
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    type PeriodType,
    type ResolvedPeriod,
} from '@/lib/domain/report-period';
import type { Role } from '@/lib/roles';
import { formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    deleteAbjSurveyAction,
    submitAbjSurveyAction,
} from '@/app/(dashboard)/abj/actions';
import {
    AbjContainerChart,
    AbjMonthlyTrendChart,
    AbjPeComparisonChart,
} from '@/components/abj/abj-analytics-charts';
import { AbjChoroplethMapPanel } from '@/components/abj/abj-choropleth-map-panel';
import { AbjVerifyQueue } from './verifikasi/abj-verify-queue';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager } from '@/components/shell/pager-view';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type WorkspaceTab =
    | 'daftar'
    | 'peta'
    | 'analitik'
    | 'komparasi'
    | 'verifikasi';

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/15';

export function AbjWorkspace({
    role,
    institutionId,
    canCreate: canCreateOverride,
    canEdit: canEditOverride,
    canVerify: canVerifyOverride,
    period,
    initialTab,
    filters,
    filterOptions,
    surveys,
    analytics,
    mapZones,
    pendingVerificationRows = [],
}: {
    role: Role;
    institutionId: string | null;
    canCreate?: boolean;
    canEdit?: boolean;
    canVerify?: boolean;
    period: ResolvedPeriod;
    initialTab: WorkspaceTab;
    filters: {
        kecamatan: string;
        puskesmasId: string;
        category: string;
        status: string;
        verifiedOnly: boolean;
        q: string;
    };
    filterOptions: AbjFormOptions;
    surveys: {
        rows: AbjSurveyListRow[];
        total: number;
        page: number;
        perPage: number;
    };
    analytics: AbjAnalyticsData;
    mapZones: AbjMapZone[];
    pendingVerificationRows?: AbjSurveyListRow[];
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
    const [searchText, setSearchText] = useState(filters.q);
    const [deleteTarget, setDeleteTarget] = useState<{
        id: string;
        num: string;
    } | null>(null);

    const kecamatanOptions = Array.from(
        new Set(filterOptions.kelurahanList.map((k) => k.kecamatan)),
    ).sort();

    function buildQueryString(overrides: Record<string, string | undefined>) {
        const sp = new URLSearchParams();
        const merged: Record<string, string | undefined> = {
            p: period.spec.type,
            y: String(period.spec.year),
            v:
                period.spec.value !== undefined
                    ? String(period.spec.value)
                    : undefined,
            d: period.spec.date,
            kec: filters.kecamatan || undefined,
            pk: filters.puskesmasId || undefined,
            cat: filters.category || undefined,
            status: filters.status || undefined,
            verifiedOnly: filters.verifiedOnly ? '1' : undefined,
            q: filters.q || undefined,
            tab: activeTab,
            ...overrides,
        };
        for (const [k, v] of Object.entries(merged)) {
            if (v) sp.set(k, v);
        }
        return sp.toString();
    }

    function navigateWith(overrides: Record<string, string | undefined>) {
        const qs = buildQueryString(overrides);
        router.push(qs ? `/abj?${qs}` : '/abj');
    }

    const exportQuery = buildQueryString({ tab: undefined, page: undefined });
    const excelUrl = `/api/export/abj/excel?${exportQuery}`;
    const pdfUrl = `/api/pdf/abj/rekap?${exportQuery}`;

    const s = analytics.summary;
    const isCityRole = canVerifyOverride ?? canVerifyAbjSurvey(role);
    const showPuskesmasFilter =
        role === 'DINKES' || role === 'ADMIN' || isCityRole;
    const canCreate = canCreateOverride ?? canCreateAbjSurvey(role);
    const currentYear = new Date().getFullYear();
    const years = [
        currentYear + 1,
        currentYear,
        currentYear - 1,
        currentYear - 2,
    ];

    function handleQuickSubmit(id: string) {
        startTransition(async () => {
            const res = await submitAbjSurveyAction(id);
            if (!res.ok) toast.error(res.error);
            else {
                toast.success('Laporan ABJ dikirim ke Dinas Kesehatan.');
                router.refresh();
            }
        });
    }

    function confirmQuickDelete() {
        if (!deleteTarget) return;
        const { id, num } = deleteTarget;
        startTransition(async () => {
            const res = await deleteAbjSurveyAction(id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setDeleteTarget(null);
            toast.success(`Survei ${num} dihapus.`);
            router.refresh();
        });
    }

    return (
        <PageBody>
            <PageHeader
                title="Surveilans ABJ & Vektor (SILANTOR)"
                context={`Periode ${analytics.periodShortLabel} · Target baku mutu nasional Kemenkes RI ≥ ${ABJ_TARGET_PERCENT}%`}
                aside={
                    <StatusText tone={ABJ_ZONE_TONE[s.zone]}>
                        {ABJ_ZONE_LABEL[s.zone]}
                    </StatusText>
                }
            >
                {/* Action & Filter Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Period type */}
                        <select
                            aria-label="Tipe periode"
                            className={SELECT_CLS}
                            value={period.spec.type}
                            onChange={(e) =>
                                navigateWith({
                                    p: e.target.value as PeriodType,
                                    v: undefined,
                                    page: '1',
                                })
                            }
                        >
                            {(
                                [
                                    'bulanan',
                                    'mingguan',
                                    'triwulan',
                                    'semester',
                                    'tahunan',
                                ] as PeriodType[]
                            ).map((pt) => (
                                <option key={pt} value={pt}>
                                    {PERIOD_LABEL[pt]}
                                </option>
                            ))}
                        </select>

                        {/* Year */}
                        <select
                            aria-label="Tahun"
                            className={SELECT_CLS}
                            value={String(period.spec.year)}
                            onChange={(e) =>
                                navigateWith({ y: e.target.value, page: '1' })
                            }
                        >
                            {years.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>

                        {/* Period sub-value */}
                        {period.spec.type === 'bulanan' ? (
                            <select
                                aria-label="Bulan"
                                className={SELECT_CLS}
                                value={String(period.spec.value ?? 1)}
                                onChange={(e) =>
                                    navigateWith({
                                        v: e.target.value,
                                        page: '1',
                                    })
                                }
                            >
                                {MONTH_NAMES_ID.slice(1).map((m, idx) => (
                                    <option key={m} value={String(idx + 1)}>
                                        {m}
                                    </option>
                                ))}
                            </select>
                        ) : period.spec.type === 'triwulan' ? (
                            <select
                                aria-label="Triwulan"
                                className={SELECT_CLS}
                                value={String(period.spec.value ?? 1)}
                                onChange={(e) =>
                                    navigateWith({
                                        v: e.target.value,
                                        page: '1',
                                    })
                                }
                            >
                                {[1, 2, 3, 4].map((tw) => (
                                    <option key={tw} value={String(tw)}>
                                        Triwulan {tw}
                                    </option>
                                ))}
                            </select>
                        ) : period.spec.type === 'semester' ? (
                            <select
                                aria-label="Semester"
                                className={SELECT_CLS}
                                value={String(period.spec.value ?? 1)}
                                onChange={(e) =>
                                    navigateWith({
                                        v: e.target.value,
                                        page: '1',
                                    })
                                }
                            >
                                <option value="1">Semester 1 (Jan–Jun)</option>
                                <option value="2">Semester 2 (Jul–Des)</option>
                            </select>
                        ) : null}

                        {/* Kecamatan */}
                        {kecamatanOptions.length > 1 ? (
                            <select
                                aria-label="Filter kecamatan"
                                className={SELECT_CLS}
                                value={filters.kecamatan}
                                onChange={(e) =>
                                    navigateWith({
                                        kec: e.target.value || undefined,
                                        page: '1',
                                    })
                                }
                            >
                                <option value="">Semua Kecamatan</option>
                                {kecamatanOptions.map((kec) => (
                                    <option key={kec} value={kec}>
                                        Kec. {kec}
                                    </option>
                                ))}
                            </select>
                        ) : null}

                        {/* Puskesmas (Dinkes / Admin) */}
                        {showPuskesmasFilter ? (
                            <select
                                aria-label="Filter Puskesmas"
                                className={SELECT_CLS}
                                value={filters.puskesmasId}
                                onChange={(e) =>
                                    navigateWith({
                                        pk: e.target.value || undefined,
                                        page: '1',
                                    })
                                }
                            >
                                <option value="">Semua Puskesmas</option>
                                {filterOptions.puskesmasList
                                    .filter((p) => p.type === 'PUSKESMAS')
                                    .map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                            </select>
                        ) : null}

                        {/* Verified-only toggle */}
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] text-foreground">
                            <input
                                type="checkbox"
                                className="size-3.5 accent-[var(--accent)]"
                                checked={filters.verifiedOnly}
                                onChange={(e) =>
                                    navigateWith({
                                        verifiedOnly: e.target.checked
                                            ? '1'
                                            : undefined,
                                        page: '1',
                                    })
                                }
                            />
                            <span>Hanya Terverifikasi</span>
                        </label>
                    </div>

                    {/* Right actions */}
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <a href={excelUrl}>
                                <FileSpreadsheet className="size-3.5" />
                                Excel
                            </a>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                            <a href={pdfUrl} target="_blank" rel="noreferrer">
                                <FileDown className="size-3.5" />
                                PDF Rekap
                            </a>
                        </Button>
                        {isCityRole && s.submittedCount > 0 ? (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setActiveTab('verifikasi')}
                            >
                                <ClipboardCheck className="size-3.5" />
                                Verifikasi ({s.submittedCount})
                            </Button>
                        ) : null}
                        {canCreate ? (
                            <Button asChild size="sm">
                                <Link href="/abj/baru">
                                    <Plus className="size-3.5" />
                                    Input Survei ABJ
                                </Link>
                            </Button>
                        ) : null}
                    </div>
                </div>

                {/* Tab Strip */}
                <div className="mt-3 flex flex-wrap gap-1 border-t border-[var(--rule)] pt-3">
                    {(
                        [
                            {
                                id: 'daftar',
                                label: `Daftar Survei (${surveys.total})`,
                                icon: ListChecks,
                            },
                            {
                                id: 'peta',
                                label: 'Peta Zonasi ABJ',
                                icon: MapIcon,
                            },
                            {
                                id: 'analitik',
                                label: 'Analitik & Kepatuhan',
                                icon: BarChart3,
                            },
                            {
                                id: 'komparasi',
                                label: 'Komparasi ABJ vs PE',
                                icon: GitCompareArrows,
                            },
                            ...(isCityRole
                                ? [
                                      {
                                          id: 'verifikasi' as const,
                                          label: `Antrean Verifikasi (${pendingVerificationRows.length})`,
                                          icon: ClipboardCheck,
                                      },
                                  ]
                                : []),
                        ] satisfies Array<{
                            id: WorkspaceTab;
                            label: string;
                            icon: typeof ListChecks;
                        }>
                    ).map((t) => {
                        const Icon = t.icon;
                        const active = activeTab === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setActiveTab(t.id)}
                                className={cn(
                                    'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] font-medium transition-colors',
                                    active
                                        ? 'bg-[var(--active)] text-[var(--accent)]'
                                        : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                )}
                            >
                                <Icon className="size-4" />
                                {t.label}
                            </button>
                        );
                    })}
                </div>
            </PageHeader>

            <PageContent className="space-y-6">
                {/* 4 KPI Summary Cards */}
                <StatRow>
                    <Stat
                        label="ABJ Agregat Wilayah"
                        value={s.abj !== null ? `${s.abj.toFixed(1)}%` : '—'}
                        signal={ABJ_ZONE_TONE[s.zone]}
                        hint={
                            s.abj !== null
                                ? `${formatNumber(s.housesFree)} bebas dari ${formatNumber(s.housesInspected)} rumah`
                                : 'Belum ada data periode ini'
                        }
                    />
                    <Stat
                        label="House Index (HI)"
                        value={s.hi !== null ? `${s.hi.toFixed(1)}%` : '—'}
                        signal={
                            s.hi === null
                                ? 'neutral'
                                : s.hi >= 5
                                  ? 'bad'
                                  : 'good'
                        }
                        hint={`${formatNumber(s.housesPositive)} rumah positif jentik (batas < 5%)`}
                    />
                    <Stat
                        label="Container / Breteau Index"
                        value={
                            s.ci !== null && s.bi !== null
                                ? `${s.ci.toFixed(1)}% / ${s.bi.toFixed(0)}`
                                : '—'
                        }
                        hint={`${formatNumber(s.containersPositive)}/${formatNumber(s.containersInspected)} wadah positif`}
                    />
                    <Stat
                        label="Kepatuhan Lapor Kelurahan"
                        value={`${s.kelurahanReported}/${s.kelurahanTotal}`}
                        unit={`(${s.compliancePercent}%)`}
                        signal={
                            s.compliancePercent >= 90
                                ? 'good'
                                : s.compliancePercent >= 50
                                  ? 'warn'
                                  : 'bad'
                        }
                        hint={`${s.kelurahanMeetingTarget} kelurahan capai ≥ 95% · ${s.submittedCount} tunggu verifikasi`}
                    />
                </StatRow>

                {/* TAB 1: DAFTAR SURVEI */}
                {activeTab === 'daftar' ? (
                    <Panel
                        title="Daftar Laporan Survei ABJ"
                        subtitle="Menampilkan seluruh survei PJB, G1R1J, TTU, dan Survei Khusus pada periode terpilih"
                        aside={
                            <div className="flex flex-wrap items-center gap-2">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        navigateWith({
                                            q: searchText.trim() || undefined,
                                            page: '1',
                                        });
                                    }}
                                    className="relative"
                                >
                                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        aria-label="Cari kelurahan atau nomor survei ABJ"
                                        value={searchText}
                                        onChange={(e) =>
                                            setSearchText(e.target.value)
                                        }
                                        placeholder="Cari kelurahan / no. survei..."
                                        className="h-8 w-full pl-8 text-[12.5px] sm:w-[235px]"
                                    />
                                </form>
                                <select
                                    aria-label="Filter kategori"
                                    className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    value={filters.category}
                                    onChange={(e) =>
                                        navigateWith({
                                            cat: e.target.value || undefined,
                                            page: '1',
                                        })
                                    }
                                >
                                    <option value="">Semua Kategori</option>
                                    {(
                                        Object.keys(
                                            ABJ_CATEGORY_SHORT,
                                        ) as AbjSurveyCategory[]
                                    ).map((c) => (
                                        <option key={c} value={c}>
                                            {ABJ_CATEGORY_SHORT[c]}
                                        </option>
                                    ))}
                                </select>
                                <select
                                    aria-label="Filter status"
                                    className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    value={filters.status}
                                    onChange={(e) =>
                                        navigateWith({
                                            status:
                                                e.target.value || undefined,
                                            page: '1',
                                        })
                                    }
                                >
                                    <option value="">Semua Status</option>
                                    {(
                                        Object.keys(
                                            ABJ_STATUS_LABEL,
                                        ) as AbjSurveyStatus[]
                                    ).map((st) => (
                                        <option key={st} value={st}>
                                            {ABJ_STATUS_LABEL[st]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        }
                    >
                        <TanStackDataTable
                            rows={surveys.rows}
                            getRowId={(row) => row.id}
                            borderless
                            compact
                            minWidth={900}
                            empty={
                                <>
                                    Belum ada laporan survei ABJ pada periode
                                    &amp; filter ini.
                                    {canCreate ? (
                                        <>
                                            {' '}
                                            <Link
                                                href="/abj/baru"
                                                className="font-medium text-[var(--accent)] hover:underline"
                                            >
                                                Input survei baru →
                                            </Link>
                                        </>
                                    ) : null}
                                </>
                            }
                            columns={[
                                {
                                    key: 'surveyNumber',
                                    header: 'No. Survei & Tanggal',
                                    sortBy: (row) => row.surveyDate,
                                    cell: (row) => (
                                        <div>
                                            <Link
                                                href={`/abj/${row.id}`}
                                                className="font-mono text-[12.5px] font-semibold text-[var(--accent)] hover:underline"
                                            >
                                                {row.surveyNumber}
                                            </Link>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {formatDate(row.surveyDate)}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'wilayah',
                                    header: 'Wilayah',
                                    sortBy: (row) =>
                                        isNonResidentialCategory(row.category) &&
                                        row.locationName
                                            ? row.locationName
                                            : row.kelurahanName,
                                    cell: (row) => (
                                        <div>
                                            <p className="font-medium text-foreground">
                                                {isNonResidentialCategory(
                                                    row.category,
                                                ) && row.locationName
                                                    ? row.locationName
                                                    : row.kelurahanName}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {isNonResidentialCategory(
                                                    row.category,
                                                )
                                                    ? `Kel. ${row.kelurahanName}, Kec. ${row.kecamatan}${row.locationSubtype ? ` · ${getSubtypeLabel(row.locationSubtype)}` : ''}`
                                                    : `Kec. ${row.kecamatan}${row.rw || row.rt ? ` · RW ${row.rw ?? '-'}/RT ${row.rt ?? '-'}` : ''}`}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'institution',
                                    header: 'Puskesmas / Petugas',
                                    sortBy: (row) => row.institutionName,
                                    cell: (row) => (
                                        <div>
                                            <p className="text-foreground">
                                                {row.institutionName}
                                            </p>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                {row.officerName}
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'category',
                                    header: 'Kategori & Mode',
                                    sortBy: (row) =>
                                        ABJ_CATEGORY_SHORT[row.category],
                                    cell: (row) => (
                                        <div>
                                            <p className="text-foreground">
                                                {
                                                    ABJ_CATEGORY_SHORT[
                                                        row.category
                                                    ]
                                                }
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                {
                                                    ABJ_INPUT_MODE_LABEL[
                                                        row.inputMode
                                                    ]
                                                }
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'houses',
                                    header: 'Rumah',
                                    align: 'right',
                                    className: 'font-mono',
                                    sortBy: (row) => row.housesInspected,
                                    cell: (row) => (
                                        <div>
                                            <span>
                                                {formatNumber(
                                                    row.housesInspected,
                                                )}
                                            </span>
                                            <p className="text-[11px] text-muted-foreground">
                                                +{row.housesPositive} pos
                                            </p>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'abj',
                                    header: 'ABJ',
                                    align: 'right',
                                    sortBy: (row) => row.abj,
                                    cell: (row) => (
                                        <span
                                            className={cn(
                                                'font-mono font-semibold',
                                                row.abjZone === 'AMAN'
                                                    ? 'text-[var(--positive)]'
                                                    : row.abjZone === 'WASPADA'
                                                      ? 'text-[var(--warning)]'
                                                      : 'text-[var(--negative)]',
                                            )}
                                        >
                                            {row.abj.toFixed(1)}%
                                        </span>
                                    ),
                                },
                                {
                                    key: 'indices',
                                    header: 'HI / CI / BI',
                                    align: 'right',
                                    className:
                                        'font-mono text-[12px] text-muted-foreground',
                                    sortBy: (row) => row.houseIndex,
                                    cell: (row) =>
                                        `${row.houseIndex.toFixed(1)} / ${row.containerIndex.toFixed(1)} / ${row.breteauIndex.toFixed(0)}`,
                                },
                                {
                                    key: 'status',
                                    header: 'Status',
                                    sortBy: (row) =>
                                        ABJ_STATUS_LABEL[row.status],
                                    cell: (row) => (
                                        <StatusText
                                            tone={ABJ_STATUS_TONE[row.status]}
                                        >
                                            {ABJ_STATUS_LABEL[row.status]}
                                        </StatusText>
                                    ),
                                },
                                {
                                    key: 'aksi',
                                    header: 'Aksi',
                                    align: 'right',
                                    sortable: false,
                                    cell: (row) => {
                                        const canEdit =
                                            (canEditOverride ?? true) &&
                                            canManageAbjSurveyRow({
                                                actorRole: role,
                                                actorInstitutionId:
                                                    institutionId,
                                                surveyInstitutionId:
                                                    row.institutionId,
                                                status: row.status,
                                            });
                                        const canSubmit =
                                            (canEditOverride ?? true) &&
                                            canSubmitAbjSurveyRow({
                                                actorRole: role,
                                                actorInstitutionId:
                                                    institutionId,
                                                surveyInstitutionId:
                                                    row.institutionId,
                                                status: row.status,
                                            });
                                        return (
                                            <div className="inline-flex items-center gap-1">
                                                <Button
                                                    asChild
                                                    variant="ghost"
                                                    size="xs"
                                                >
                                                    <Link
                                                        href={`/abj/${row.id}`}
                                                    >
                                                        Detail
                                                    </Link>
                                                </Button>
                                                {canSubmit ? (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="xs"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            handleQuickSubmit(
                                                                row.id,
                                                            )
                                                        }
                                                        title="Kirim ke Dinkes"
                                                        aria-label={`Kirim survei ${row.surveyNumber} ke Dinkes`}
                                                    >
                                                        <Send className="size-3" />
                                                    </Button>
                                                ) : null}
                                                {canEdit ? (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="xs"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            setDeleteTarget({
                                                                id: row.id,
                                                                num: row.surveyNumber,
                                                            })
                                                        }
                                                        title="Hapus"
                                                        aria-label={`Hapus survei ${row.surveyNumber}`}
                                                    >
                                                        <Trash2 className="size-3.5 text-[var(--negative)]" />
                                                    </Button>
                                                ) : null}
                                            </div>
                                        );
                                    },
                                },
                            ]}
                        />
                        <Pager
                            info={{
                                page: surveys.page,
                                perPage: surveys.perPage,
                                total: surveys.total,
                            }}
                            label="survei"
                            buildHref={(n) => {
                                const qs = buildQueryString({
                                    page: String(n),
                                });
                                return qs ? `/abj?${qs}` : '/abj';
                            }}
                        />
                    </Panel>
                ) : null}

                {/* TAB 2: PETA CHOROPLETH ZONASI ABJ */}
                {activeTab === 'peta' ? (
                    <Panel
                        title="Peta Choropleth Zonasi ABJ per Kelurahan"
                        subtitle="Memanfaatkan batas wilayah GeoJSON kelurahan — klik poligon untuk melihat rincian ABJ, HI, CI, BI & jumlah kasus DBD periode sama"
                        padded
                    >
                        <AbjChoroplethMapPanel zones={mapZones} height={500} />
                    </Panel>
                ) : null}

                {/* TAB 3: ANALITIK & KEPATUHAN LAPOR */}
                {activeTab === 'analitik' ? (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                            <Panel
                                title={`Tren ABJ Bulanan Tahun ${period.referenceYear}`}
                                subtitle="Perbandingan capaian ABJ Rutin (SILANTOR) vs ABJ PE Kasus DBD terhadap target baku mutu 95%"
                                padded
                            >
                                <AbjMonthlyTrendChart
                                    data={analytics.monthlyTrend}
                                />
                            </Panel>

                            <Panel
                                title="Distribusi Jenis Wadah / TPA Positif Jentik"
                                subtitle="Habitat perindukan Aedes terbanyak berdasarkan pemeriksaan kontainer"
                                padded
                            >
                                <AbjContainerChart
                                    data={analytics.containerAnalysis}
                                />
                            </Panel>
                        </div>

                        {/* Unreported Kelurahan Alert Panel */}
                        <Panel
                            title={`Kelurahan Belum Melapor ABJ (${analytics.unreportedKelurahan.length})`}
                            subtitle={`Daftar wilayah kerja tanpa laporan ABJ pada ${analytics.periodShortLabel}`}
                            aside={
                                analytics.unreportedKelurahan.length === 0 ? (
                                    <StatusText tone="good">
                                        100% Sudah Melapor
                                    </StatusText>
                                ) : (
                                    <StatusText tone="warn">
                                        {analytics.unreportedKelurahan.length}{' '}
                                        Belum Lapor
                                    </StatusText>
                                )
                            }
                        >
                            {analytics.unreportedKelurahan.length === 0 ? (
                                <div className="flex items-center gap-2 px-4 py-6 text-[13px] text-[var(--positive)]">
                                    <CheckCircle2 className="size-4" />
                                    Seluruh kelurahan pada cakupan filter sudah
                                    melaporkan ABJ pada periode ini.
                                </div>
                            ) : (
                                <TanStackDataTable
                                    rows={analytics.unreportedKelurahan}
                                    getRowId={(u) => u.kelurahanId}
                                    borderless
                                    compact
                                    searchable={
                                        analytics.unreportedKelurahan.length > 8
                                    }
                                    searchPlaceholder="Cari kelurahan / puskesmas…"
                                    minWidth={560}
                                    empty="Seluruh kelurahan sudah melapor."
                                    columns={[
                                        {
                                            key: 'kelurahan',
                                            header: 'Kelurahan',
                                            className:
                                                'font-medium text-foreground',
                                            sortBy: (u) => u.kelurahanName,
                                            cell: (u) => u.kelurahanName,
                                        },
                                        {
                                            key: 'kecamatan',
                                            header: 'Kecamatan',
                                            className: 'text-muted-foreground',
                                            sortBy: (u) => u.kecamatan,
                                            cell: (u) => u.kecamatan,
                                        },
                                        {
                                            key: 'puskesmas',
                                            header: 'Puskesmas Pembina',
                                            className: 'text-muted-foreground',
                                            sortBy: (u) =>
                                                u.puskesmasName ?? '',
                                            cell: (u) =>
                                                u.puskesmasName ??
                                                'Belum dipetakan',
                                        },
                                        {
                                            key: 'aksi',
                                            header: 'Tindakan',
                                            align: 'right',
                                            sortable: false,
                                            cell: () =>
                                                canCreate ? (
                                                    <Link
                                                        href="/abj/baru"
                                                        className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
                                                    >
                                                        Input ABJ →
                                                    </Link>
                                                ) : (
                                                    <span className="text-[12px] text-muted-foreground">
                                                        Belum lapor
                                                    </span>
                                                ),
                                        },
                                    ]}
                                />
                            )}
                        </Panel>

                        {/* Puskesmas Compliance Table */}
                        <Panel
                            title="Kepatuhan & Capaian ABJ per Puskesmas"
                            subtitle="Rekap cakupan kelurahan melapor dan ABJ terboboti masing-masing Puskesmas"
                        >
                            <TanStackDataTable
                                rows={analytics.puskesmasCompliance}
                                getRowId={(p) => p.institutionId}
                                borderless
                                compact
                                minWidth={760}
                                empty="Belum ada data kepatuhan Puskesmas."
                                columns={[
                                    {
                                        key: 'institutionName',
                                        header: 'Puskesmas',
                                        sortBy: (p) => p.institutionName,
                                        cell: (p) => (
                                            <div>
                                                <p className="font-medium text-foreground">
                                                    {p.institutionName}
                                                </p>
                                                {p.unreportedKelurahanNames
                                                    .length > 0 ? (
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        Belum lapor:{' '}
                                                        {p.unreportedKelurahanNames
                                                            .slice(0, 3)
                                                            .join(', ')}
                                                        {p
                                                            .unreportedKelurahanNames
                                                            .length > 3
                                                            ? ` +${p.unreportedKelurahanNames.length - 3}`
                                                            : ''}
                                                    </p>
                                                ) : null}
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'coverage',
                                        header: 'Cakupan Kel.',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (p) => p.reportedKelurahan,
                                        cell: (p) =>
                                            `${p.reportedKelurahan}/${p.totalKelurahan}`,
                                    },
                                    {
                                        key: 'compliancePercent',
                                        header: 'Kepatuhan',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (p) => p.compliancePercent,
                                        cell: (p) => `${p.compliancePercent}%`,
                                    },
                                    {
                                        key: 'surveyCount',
                                        header: 'Survei',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (p) => p.surveyCount,
                                        cell: (p) => p.surveyCount,
                                    },
                                    {
                                        key: 'housesInspected',
                                        header: 'Rumah Diperiksa',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (p) => p.housesInspected,
                                        cell: (p) =>
                                            formatNumber(p.housesInspected),
                                    },
                                    {
                                        key: 'abj',
                                        header: 'ABJ Agregat',
                                        align: 'right',
                                        className: 'font-mono font-semibold',
                                        sortBy: (p) => p.abj,
                                        cell: (p) =>
                                            p.abj !== null
                                                ? `${p.abj.toFixed(1)}%`
                                                : '—',
                                    },
                                    {
                                        key: 'zone',
                                        header: 'Zona',
                                        sortBy: (p) => ABJ_ZONE_LABEL[p.zone],
                                        cell: (p) => (
                                            <StatusText
                                                tone={ABJ_ZONE_TONE[p.zone]}
                                            >
                                                {ABJ_ZONE_LABEL[p.zone]}
                                            </StatusText>
                                        ),
                                    },
                                ]}
                            />
                        </Panel>

                        {/* Non-residential location summary (TTU / PT / TPP) */}
                        {analytics.nonResidentialLocations.length > 0 ? (
                            <Panel
                                title={`Rekap Lokasi Non-Pemukiman — TTU / PT / TPP (${analytics.nonResidentialLocations.length})`}
                                subtitle="Pelacakan capaian ABJ per nama tempat fasilitas umum, perusahaan/perkantoran, dan tempat pengelolaan pangan"
                            >
                                <TanStackDataTable
                                    rows={analytics.nonResidentialLocations}
                                    getRowId={(loc, idx) =>
                                        `${loc.locationName}-${loc.kelurahanName}-${idx}`
                                    }
                                    borderless
                                    compact
                                    searchable={
                                        analytics.nonResidentialLocations
                                            .length > 8
                                    }
                                    searchPlaceholder="Cari lokasi TTU / PT / TPP…"
                                    minWidth={820}
                                    empty="Belum ada data lokasi non-pemukiman."
                                    columns={[
                                        {
                                            key: 'locationName',
                                            header: 'Nama Tempat / Lokasi',
                                            className:
                                                'font-medium text-foreground',
                                            sortBy: (loc) => loc.locationName,
                                            cell: (loc) => loc.locationName,
                                        },
                                        {
                                            key: 'category',
                                            header: 'Kategori & Sub-Jenis',
                                            className: 'text-muted-foreground',
                                            sortBy: (loc) =>
                                                ABJ_CATEGORY_SHORT[
                                                    loc.category
                                                ],
                                            cell: (loc) =>
                                                `${ABJ_CATEGORY_SHORT[loc.category]}${loc.locationSubtype ? ` · ${getSubtypeLabel(loc.locationSubtype)}` : ''}`,
                                        },
                                        {
                                            key: 'kelurahan',
                                            header: 'Kelurahan',
                                            className: 'text-muted-foreground',
                                            sortBy: (loc) => loc.kelurahanName,
                                            cell: (loc) =>
                                                `${loc.kelurahanName}, Kec. ${loc.kecamatan}`,
                                        },
                                        {
                                            key: 'surveyCount',
                                            header: 'Survei',
                                            align: 'right',
                                            className: 'font-mono',
                                            sortBy: (loc) => loc.surveyCount,
                                            cell: (loc) =>
                                                `${loc.surveyCount}x`,
                                        },
                                        {
                                            key: 'housesInspected',
                                            header: 'Diperiksa',
                                            align: 'right',
                                            className: 'font-mono',
                                            sortBy: (loc) =>
                                                loc.housesInspected,
                                            cell: (loc) =>
                                                formatNumber(
                                                    loc.housesInspected,
                                                ),
                                        },
                                        {
                                            key: 'housesPositive',
                                            header: 'Positif',
                                            align: 'right',
                                            className: 'font-mono',
                                            sortBy: (loc) => loc.housesPositive,
                                            cell: (loc) =>
                                                formatNumber(
                                                    loc.housesPositive,
                                                ),
                                        },
                                        {
                                            key: 'abj',
                                            header: 'ABJ %',
                                            align: 'right',
                                            className:
                                                'font-mono font-semibold',
                                            sortBy: (loc) => loc.abj,
                                            cell: (loc) =>
                                                `${loc.abj.toFixed(1)}%`,
                                        },
                                        {
                                            key: 'zone',
                                            header: 'Status',
                                            sortBy: (loc) =>
                                                ABJ_ZONE_LABEL[loc.zone],
                                            cell: (loc) => (
                                                <StatusText
                                                    tone={
                                                        ABJ_ZONE_TONE[loc.zone]
                                                    }
                                                >
                                                    {ABJ_ZONE_LABEL[loc.zone]}
                                                </StatusText>
                                            ),
                                        },
                                    ]}
                                />
                            </Panel>
                        ) : null}

                        {/* Kelurahan Ranking Table */}
                        <Panel
                            title="Peringkat ABJ per Kelurahan (Risiko Tertinggi di Atas)"
                            subtitle="Diurutkan dari nilai ABJ terendah untuk prioritas intervensi PSN 3M Plus"
                        >
                            <TanStackDataTable
                                rows={analytics.kelurahanRanking}
                                getRowId={(k, idx) =>
                                    `${k.kelurahanName}-${idx}`
                                }
                                borderless
                                compact
                                searchable={
                                    analytics.kelurahanRanking.length > 8
                                }
                                searchPlaceholder="Cari kelurahan, kecamatan, puskesmas…"
                                minWidth={880}
                                empty="Belum ada data ABJ kelurahan pada periode ini."
                                columns={[
                                    {
                                        key: 'kelurahan',
                                        header: 'Kelurahan',
                                        className:
                                            'font-medium text-foreground',
                                        sortBy: (k) => k.kelurahanName,
                                        cell: (k) => k.kelurahanName,
                                    },
                                    {
                                        key: 'kecamatan',
                                        header: 'Kecamatan',
                                        className: 'text-muted-foreground',
                                        sortBy: (k) => k.kecamatan,
                                        cell: (k) => k.kecamatan,
                                    },
                                    {
                                        key: 'puskesmas',
                                        header: 'Puskesmas',
                                        className: 'text-muted-foreground',
                                        sortBy: (k) => k.puskesmasName ?? '',
                                        cell: (k) => k.puskesmasName ?? '—',
                                    },
                                    {
                                        key: 'surveyCount',
                                        header: 'Survei',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.surveyCount,
                                        cell: (k) => k.surveyCount,
                                    },
                                    {
                                        key: 'housesInspected',
                                        header: 'Diperiksa',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.housesInspected,
                                        cell: (k) =>
                                            formatNumber(k.housesInspected),
                                    },
                                    {
                                        key: 'housesPositive',
                                        header: 'Positif',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.housesPositive,
                                        cell: (k) =>
                                            formatNumber(k.housesPositive),
                                    },
                                    {
                                        key: 'abj',
                                        header: 'ABJ %',
                                        align: 'right',
                                        className: 'font-mono font-semibold',
                                        sortBy: (k) => k.abj,
                                        cell: (k) => `${k.abj.toFixed(1)}%`,
                                    },
                                    {
                                        key: 'hi',
                                        header: 'HI %',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.hi,
                                        cell: (k) => `${k.hi.toFixed(1)}%`,
                                    },
                                    {
                                        key: 'ci',
                                        header: 'CI %',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.ci,
                                        cell: (k) => `${k.ci.toFixed(1)}%`,
                                    },
                                    {
                                        key: 'bi',
                                        header: 'BI %',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (k) => k.bi,
                                        cell: (k) => k.bi.toFixed(1),
                                    },
                                    {
                                        key: 'zone',
                                        header: 'Status',
                                        sortBy: (k) => ABJ_ZONE_LABEL[k.zone],
                                        cell: (k) => (
                                            <StatusText
                                                tone={ABJ_ZONE_TONE[k.zone]}
                                            >
                                                {ABJ_ZONE_LABEL[k.zone]}
                                            </StatusText>
                                        ),
                                    },
                                ]}
                            />
                        </Panel>
                    </div>
                ) : null}

                {/* TAB 4: KOMPARASI ABJ RUTIN VS ABJ PE KASUS DBD */}
                {activeTab === 'komparasi' ? (
                    <div className="space-y-6">
                        <Panel
                            title="Perbandingan ABJ Rutin (SILANTOR) vs ABJ Penyelidikan Epidemiologi (PE)"
                            subtitle="Mendeteksi anomali surveilans ketika ABJ rutin dilaporkan aman (≥ 95%) tetapi hasil PE saat terjadi kasus DBD menunjukkan jentik tinggi (< 95%)"
                            padded
                        >
                            <AbjPeComparisonChart
                                data={analytics.peComparison}
                            />
                        </Panel>

                        <Panel
                            title="Tabel Komparasi Per Kelurahan"
                            subtitle="Baris dengan tanda Anomali perlu supervisi kualitas pemeriksaan jentik lapangan"
                        >
                            <TanStackDataTable
                                rows={analytics.peComparison}
                                getRowId={(row) => row.kelurahanName}
                                borderless
                                compact
                                searchable={analytics.peComparison.length > 8}
                                searchPlaceholder="Cari kelurahan / kecamatan…"
                                minWidth={820}
                                empty="Belum ada data ABJ Rutin maupun PE pada periode ini."
                                columns={[
                                    {
                                        key: 'kelurahan',
                                        header: 'Kelurahan',
                                        className:
                                            'font-medium text-foreground',
                                        sortBy: (row) => row.kelurahanName,
                                        cell: (row) => row.kelurahanName,
                                    },
                                    {
                                        key: 'kecamatan',
                                        header: 'Kecamatan',
                                        className: 'text-muted-foreground',
                                        sortBy: (row) => row.kecamatan,
                                        cell: (row) => row.kecamatan,
                                    },
                                    {
                                        key: 'abjRutin',
                                        header: 'ABJ Rutin (%)',
                                        align: 'right',
                                        className: 'font-mono font-semibold',
                                        sortBy: (row) => row.abjRutin,
                                        cell: (row) =>
                                            row.abjRutin !== null
                                                ? `${row.abjRutin.toFixed(1)}%`
                                                : '—',
                                    },
                                    {
                                        key: 'rutinHouses',
                                        header: 'Rumah Rutin',
                                        align: 'right',
                                        className:
                                            'font-mono text-muted-foreground',
                                        sortBy: (row) => row.rutinHouses,
                                        cell: (row) =>
                                            `${formatNumber(row.rutinHouses)} (${row.rutinSurveys}x)`,
                                    },
                                    {
                                        key: 'abjPe',
                                        header: 'ABJ PE DBD (%)',
                                        align: 'right',
                                        className: 'font-mono font-semibold',
                                        sortBy: (row) => row.abjPe,
                                        cell: (row) =>
                                            row.abjPe !== null
                                                ? `${row.abjPe.toFixed(1)}%`
                                                : '—',
                                    },
                                    {
                                        key: 'peHouses',
                                        header: 'Rumah PE',
                                        align: 'right',
                                        className:
                                            'font-mono text-muted-foreground',
                                        sortBy: (row) => row.peHouses,
                                        cell: (row) =>
                                            `${formatNumber(row.peHouses)} (${row.peCount} PE)`,
                                    },
                                    {
                                        key: 'delta',
                                        header: 'Selisih',
                                        align: 'right',
                                        className: 'font-mono',
                                        sortBy: (row) => row.delta,
                                        cell: (row) =>
                                            row.delta !== null
                                                ? `${row.delta >= 0 ? '+' : ''}${row.delta.toFixed(1)}%`
                                                : '—',
                                    },
                                    {
                                        key: 'eval',
                                        header: 'Evaluasi',
                                        sortBy: (row) =>
                                            row.hasAnomaly
                                                ? 0
                                                : row.abjRutin !== null &&
                                                    row.abjPe !== null
                                                  ? 2
                                                  : 1,
                                        cell: (row) =>
                                            row.hasAnomaly ? (
                                                <StatusText tone="bad">
                                                    <AlertTriangle className="mr-1 inline size-3" />
                                                    Anomali Surveilans
                                                </StatusText>
                                            ) : row.abjRutin !== null &&
                                              row.abjPe !== null ? (
                                                <StatusText tone="good">
                                                    Selaras
                                                </StatusText>
                                            ) : (
                                                <StatusText tone="neutral">
                                                    Parsial
                                                </StatusText>
                                            ),
                                    },
                                ]}
                            />
                        </Panel>
                    </div>
                ) : null}

                {/* TAB 5: ANTREAN VERIFIKASI (DINKES & ADMIN) */}
                {activeTab === 'verifikasi' && isCityRole ? (
                    <Panel
                        title="Antrean Verifikasi ABJ (SILANTOR)"
                        subtitle="Setujui agar data masuk ke capaian terverifikasi publik & rekap resmi, atau kembalikan dengan catatan revisi"
                    >
                        <AbjVerifyQueue rows={pendingVerificationRows} />
                    </Panel>
                ) : null}
            </PageContent>

            <AlertDialog
                open={Boolean(deleteTarget)}
                onOpenChange={(open) => {
                    if (!open && !pending) setDeleteTarget(null);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Hapus Survei ABJ?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Survei{' '}
                            <strong className="font-mono text-foreground">
                                {deleteTarget?.num}
                            </strong>{' '}
                            beserta rincian pemeriksaannya akan dihapus permanen
                            dan tidak dapat dikembalikan.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={pending}>
                            Batal
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            disabled={pending}
                            onClick={(e) => {
                                e.preventDefault();
                                confirmQuickDelete();
                            }}
                        >
                            {pending ? (
                                <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                                <Trash2 className="size-3.5" />
                            )}
                            {pending ? 'Menghapus…' : 'Hapus Survei'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </PageBody>
    );
}
