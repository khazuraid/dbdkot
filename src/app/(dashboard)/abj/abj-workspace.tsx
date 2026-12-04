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
    Map as MapIcon,
    Plus,
    Search,
    Send,
    Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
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
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type WorkspaceTab = 'daftar' | 'peta' | 'analitik' | 'komparasi';

const SELECT_CLS =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/15';

export function AbjWorkspace({
    role,
    institutionId,
    period,
    initialTab,
    filters,
    filterOptions,
    surveys,
    analytics,
    mapZones,
}: {
    role: Role;
    institutionId: string | null;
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
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
    const [searchText, setSearchText] = useState(filters.q);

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
    const isCityRole = canVerifyAbjSurvey(role);
    const canCreate = canCreateAbjSurvey(role);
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

    function handleQuickDelete(id: string, num: string) {
        if (!window.confirm(`Hapus survei ABJ ${num}?`)) return;
        startTransition(async () => {
            const res = await deleteAbjSurveyAction(id);
            if (!res.ok) toast.error(res.error);
            else {
                toast.success(`Survei ${num} dihapus.`);
                router.refresh();
            }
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
                        {isCityRole ? (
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
                            <Button asChild variant="secondary" size="sm">
                                <Link href="/abj/verifikasi">
                                    <ClipboardCheck className="size-3.5" />
                                    Verifikasi ({s.submittedCount})
                                </Link>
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
                        ] as const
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
                                        value={searchText}
                                        onChange={(e) =>
                                            setSearchText(e.target.value)
                                        }
                                        placeholder="Cari kelurahan / no. survei..."
                                        className="h-8 w-[200px] pl-8 text-[12.5px]"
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
                        <div className="overflow-x-auto">
                            <table className="ledger w-full text-left text-[13px]">
                                <thead>
                                    <tr>
                                        <th>No. Survei &amp; Tanggal</th>
                                        <th>Wilayah</th>
                                        <th>Puskesmas / Petugas</th>
                                        <th>Kategori &amp; Mode</th>
                                        <th className="text-right">Rumah</th>
                                        <th className="text-right">ABJ</th>
                                        <th className="text-right">
                                            HI / CI / BI
                                        </th>
                                        <th>Status</th>
                                        <th className="text-right">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {surveys.rows.map((row) => {
                                        const canEdit = canManageAbjSurveyRow({
                                            actorRole: role,
                                            actorInstitutionId: institutionId,
                                            surveyInstitutionId:
                                                row.institutionId,
                                            status: row.status,
                                        });
                                        const canSubmit = canSubmitAbjSurveyRow({
                                            actorRole: role,
                                            actorInstitutionId: institutionId,
                                            surveyInstitutionId:
                                                row.institutionId,
                                            status: row.status,
                                        });
                                        return (
                                            <tr key={row.id}>
                                                <td>
                                                    <Link
                                                        href={`/abj/${row.id}`}
                                                        className="font-mono text-[12.5px] font-semibold text-[var(--accent)] hover:underline"
                                                    >
                                                        {row.surveyNumber}
                                                    </Link>
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        {formatDate(
                                                            row.surveyDate,
                                                        )}
                                                    </p>
                                                </td>
                                                <td>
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
                                                </td>
                                                <td>
                                                    <p className="text-foreground">
                                                        {row.institutionName}
                                                    </p>
                                                    <p className="text-[11.5px] text-muted-foreground">
                                                        {row.officerName}
                                                    </p>
                                                </td>
                                                <td>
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
                                                </td>
                                                <td className="num text-right font-mono">
                                                    <span>
                                                        {formatNumber(
                                                            row.housesInspected,
                                                        )}
                                                    </span>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        +{row.housesPositive} pos
                                                    </p>
                                                </td>
                                                <td className="num text-right">
                                                    <span
                                                        className={cn(
                                                            'font-mono font-semibold',
                                                            row.abjZone ===
                                                                'AMAN'
                                                                ? 'text-[var(--positive)]'
                                                                : row.abjZone ===
                                                                    'WASPADA'
                                                                  ? 'text-[var(--warning)]'
                                                                  : 'text-[var(--negative)]',
                                                        )}
                                                    >
                                                        {row.abj.toFixed(1)}%
                                                    </span>
                                                </td>
                                                <td className="num text-right font-mono text-[12px] text-muted-foreground">
                                                    {row.houseIndex.toFixed(1)} /{' '}
                                                    {row.containerIndex.toFixed(
                                                        1,
                                                    )}{' '}
                                                    /{' '}
                                                    {row.breteauIndex.toFixed(
                                                        0,
                                                    )}
                                                </td>
                                                <td>
                                                    <StatusText
                                                        tone={
                                                            ABJ_STATUS_TONE[
                                                                row.status
                                                            ]
                                                        }
                                                    >
                                                        {
                                                            ABJ_STATUS_LABEL[
                                                                row.status
                                                            ]
                                                        }
                                                    </StatusText>
                                                </td>
                                                <td className="text-right">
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
                                                                    handleQuickDelete(
                                                                        row.id,
                                                                        row.surveyNumber,
                                                                    )
                                                                }
                                                                title="Hapus"
                                                            >
                                                                <Trash2 className="size-3.5 text-[var(--negative)]" />
                                                            </Button>
                                                        ) : null}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {surveys.rows.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={9}
                                                className="py-10 text-center text-muted-foreground"
                                            >
                                                Belum ada laporan survei ABJ
                                                pada periode &amp; filter ini.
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
                                            </td>
                                        </tr>
                                    ) : null}
                                </tbody>
                            </table>
                        </div>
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
                                <div className="overflow-x-auto">
                                    <table className="ledger w-full text-left text-[13px]">
                                        <thead>
                                            <tr>
                                                <th>Kelurahan</th>
                                                <th>Kecamatan</th>
                                                <th>Puskesmas Pembina</th>
                                                <th className="text-right">
                                                    Tindakan
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {analytics.unreportedKelurahan.map(
                                                (u) => (
                                                    <tr key={u.kelurahanId}>
                                                        <td className="font-medium text-foreground">
                                                            {u.kelurahanName}
                                                        </td>
                                                        <td className="text-muted-foreground">
                                                            {u.kecamatan}
                                                        </td>
                                                        <td className="text-muted-foreground">
                                                            {u.puskesmasName ??
                                                                'Belum dipetakan'}
                                                        </td>
                                                        <td className="text-right">
                                                            {canCreate ? (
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
                                                            )}
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Panel>

                        {/* Puskesmas Compliance Table */}
                        <Panel
                            title="Kepatuhan & Capaian ABJ per Puskesmas"
                            subtitle="Rekap cakupan kelurahan melapor dan ABJ terboboti masing-masing Puskesmas"
                        >
                            <div className="overflow-x-auto">
                                <table className="ledger w-full text-left text-[13px]">
                                    <thead>
                                        <tr>
                                            <th>Puskesmas</th>
                                            <th className="text-right">
                                                Cakupan Kel.
                                            </th>
                                            <th className="text-right">
                                                Kepatuhan
                                            </th>
                                            <th className="text-right">
                                                Survei
                                            </th>
                                            <th className="text-right">
                                                Rumah Diperiksa
                                            </th>
                                            <th className="text-right">
                                                ABJ Agregat
                                            </th>
                                            <th>Zona</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {analytics.puskesmasCompliance.map(
                                            (p) => (
                                                <tr key={p.institutionId}>
                                                    <td>
                                                        <p className="font-medium text-foreground">
                                                            {p.institutionName}
                                                        </p>
                                                        {p
                                                            .unreportedKelurahanNames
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
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {p.reportedKelurahan}/
                                                        {p.totalKelurahan}
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {p.compliancePercent}%
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {p.surveyCount}
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {formatNumber(
                                                            p.housesInspected,
                                                        )}
                                                    </td>
                                                    <td className="num text-right font-mono font-semibold">
                                                        {p.abj !== null
                                                            ? `${p.abj.toFixed(1)}%`
                                                            : '—'}
                                                    </td>
                                                    <td>
                                                        <StatusText
                                                            tone={
                                                                ABJ_ZONE_TONE[
                                                                    p.zone
                                                                ]
                                                            }
                                                        >
                                                            {
                                                                ABJ_ZONE_LABEL[
                                                                    p.zone
                                                                ]
                                                            }
                                                        </StatusText>
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </Panel>

                        {/* Non-residential location summary (TTU / PT / TPP) */}
                        {analytics.nonResidentialLocations.length > 0 ? (
                            <Panel
                                title={`Rekap Lokasi Non-Pemukiman — TTU / PT / TPP (${analytics.nonResidentialLocations.length})`}
                                subtitle="Pelacakan capaian ABJ per nama tempat fasilitas umum, perusahaan/perkantoran, dan tempat pengelolaan pangan"
                            >
                                <div className="overflow-x-auto">
                                    <table className="ledger w-full text-left text-[13px]">
                                        <thead>
                                            <tr>
                                                <th>Nama Tempat / Lokasi</th>
                                                <th>Kategori &amp; Sub-Jenis</th>
                                                <th>Kelurahan</th>
                                                <th className="text-right">
                                                    Survei
                                                </th>
                                                <th className="text-right">
                                                    Diperiksa
                                                </th>
                                                <th className="text-right">
                                                    Positif
                                                </th>
                                                <th className="text-right">
                                                    ABJ %
                                                </th>
                                                <th>Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {analytics.nonResidentialLocations.map(
                                                (loc, idx) => (
                                                    <tr
                                                        key={`${loc.locationName}-${loc.kelurahanName}-${idx}`}
                                                    >
                                                        <td className="font-medium text-foreground">
                                                            {loc.locationName}
                                                        </td>
                                                        <td className="text-muted-foreground">
                                                            {
                                                                ABJ_CATEGORY_SHORT[
                                                                    loc.category
                                                                ]
                                                            }
                                                            {loc.locationSubtype
                                                                ? ` · ${getSubtypeLabel(loc.locationSubtype)}`
                                                                : ''}
                                                        </td>
                                                        <td className="text-muted-foreground">
                                                            {loc.kelurahanName},{' '}
                                                            Kec. {loc.kecamatan}
                                                        </td>
                                                        <td className="num text-right font-mono">
                                                            {loc.surveyCount}x
                                                        </td>
                                                        <td className="num text-right font-mono">
                                                            {formatNumber(
                                                                loc.housesInspected,
                                                            )}
                                                        </td>
                                                        <td className="num text-right font-mono">
                                                            {formatNumber(
                                                                loc.housesPositive,
                                                            )}
                                                        </td>
                                                        <td className="num text-right font-mono font-semibold">
                                                            {loc.abj.toFixed(1)}
                                                            %
                                                        </td>
                                                        <td>
                                                            <StatusText
                                                                tone={
                                                                    ABJ_ZONE_TONE[
                                                                        loc.zone
                                                                    ]
                                                                }
                                                            >
                                                                {
                                                                    ABJ_ZONE_LABEL[
                                                                        loc.zone
                                                                    ]
                                                                }
                                                            </StatusText>
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </Panel>
                        ) : null}

                        {/* Kelurahan Ranking Table */}
                        <Panel
                            title="Peringkat ABJ per Kelurahan (Risiko Tertinggi di Atas)"
                            subtitle="Diurutkan dari nilai ABJ terendah untuk prioritas intervensi PSN 3M Plus"
                        >
                            <div className="overflow-x-auto">
                                <table className="ledger w-full text-left text-[13px]">
                                    <thead>
                                        <tr>
                                            <th>Kelurahan</th>
                                            <th>Kecamatan</th>
                                            <th>Puskesmas</th>
                                            <th className="text-right">
                                                Survei
                                            </th>
                                            <th className="text-right">
                                                Diperiksa
                                            </th>
                                            <th className="text-right">
                                                Positif
                                            </th>
                                            <th className="text-right">
                                                ABJ %
                                            </th>
                                            <th className="text-right">HI %</th>
                                            <th className="text-right">CI %</th>
                                            <th className="text-right">BI %</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {analytics.kelurahanRanking.map(
                                            (k, idx) => (
                                                <tr
                                                    key={`${k.kelurahanName}-${idx}`}
                                                >
                                                    <td className="font-medium text-foreground">
                                                        {k.kelurahanName}
                                                    </td>
                                                    <td className="text-muted-foreground">
                                                        {k.kecamatan}
                                                    </td>
                                                    <td className="text-muted-foreground">
                                                        {k.puskesmasName ?? '—'}
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {k.surveyCount}
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {formatNumber(
                                                            k.housesInspected,
                                                        )}
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {formatNumber(
                                                            k.housesPositive,
                                                        )}
                                                    </td>
                                                    <td className="num text-right font-mono font-semibold">
                                                        {k.abj.toFixed(1)}%
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {k.hi.toFixed(1)}%
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {k.ci.toFixed(1)}%
                                                    </td>
                                                    <td className="num text-right font-mono">
                                                        {k.bi.toFixed(1)}
                                                    </td>
                                                    <td>
                                                        <StatusText
                                                            tone={
                                                                ABJ_ZONE_TONE[
                                                                    k.zone
                                                                ]
                                                            }
                                                        >
                                                            {
                                                                ABJ_ZONE_LABEL[
                                                                    k.zone
                                                                ]
                                                            }
                                                        </StatusText>
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                        {analytics.kelurahanRanking.length ===
                                        0 ? (
                                            <tr>
                                                <td
                                                    colSpan={11}
                                                    className="py-8 text-center text-muted-foreground"
                                                >
                                                    Belum ada data ABJ kelurahan
                                                    pada periode ini.
                                                </td>
                                            </tr>
                                        ) : null}
                                    </tbody>
                                </table>
                            </div>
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
                            <div className="overflow-x-auto">
                                <table className="ledger w-full text-left text-[13px]">
                                    <thead>
                                        <tr>
                                            <th>Kelurahan</th>
                                            <th>Kecamatan</th>
                                            <th className="text-right">
                                                ABJ Rutin (%)
                                            </th>
                                            <th className="text-right">
                                                Rumah Rutin
                                            </th>
                                            <th className="text-right">
                                                ABJ PE DBD (%)
                                            </th>
                                            <th className="text-right">
                                                Rumah PE
                                            </th>
                                            <th className="text-right">
                                                Selisih
                                            </th>
                                            <th>Evaluasi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {analytics.peComparison.map((row) => (
                                            <tr key={row.kelurahanName}>
                                                <td className="font-medium text-foreground">
                                                    {row.kelurahanName}
                                                </td>
                                                <td className="text-muted-foreground">
                                                    {row.kecamatan}
                                                </td>
                                                <td className="num text-right font-mono font-semibold">
                                                    {row.abjRutin !== null
                                                        ? `${row.abjRutin.toFixed(1)}%`
                                                        : '—'}
                                                </td>
                                                <td className="num text-right font-mono text-muted-foreground">
                                                    {formatNumber(
                                                        row.rutinHouses,
                                                    )}{' '}
                                                    ({row.rutinSurveys}x)
                                                </td>
                                                <td className="num text-right font-mono font-semibold">
                                                    {row.abjPe !== null
                                                        ? `${row.abjPe.toFixed(1)}%`
                                                        : '—'}
                                                </td>
                                                <td className="num text-right font-mono text-muted-foreground">
                                                    {formatNumber(row.peHouses)}{' '}
                                                    ({row.peCount} PE)
                                                </td>
                                                <td className="num text-right font-mono">
                                                    {row.delta !== null
                                                        ? `${row.delta >= 0 ? '+' : ''}${row.delta.toFixed(1)}%`
                                                        : '—'}
                                                </td>
                                                <td>
                                                    {row.hasAnomaly ? (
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
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                        {analytics.peComparison.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={8}
                                                    className="py-8 text-center text-muted-foreground"
                                                >
                                                    Belum ada data ABJ Rutin
                                                    maupun PE pada periode ini.
                                                </td>
                                            </tr>
                                        ) : null}
                                    </tbody>
                                </table>
                            </div>
                        </Panel>
                    </div>
                ) : null}
            </PageContent>
        </PageBody>
    );
}
