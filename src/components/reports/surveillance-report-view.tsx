'use client';

import { useCallback, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    BarChart3,
    Calendar,
    Clock,
    FileSpreadsheet,
    MapPin,
} from 'lucide-react';
import { toast } from 'sonner';
import type { PeriodSpec } from '@/lib/domain/report-period';
import type {
    AgeBracketKey,
    DailyCaseReportsResult,
    DailyTableId,
    DrillKey,
    EndemicityResult,
    EpiWeekReportResult,
    PeComplianceResult,
    SurveillanceReportResult,
    WilayahKelurahanOption,
    WilayahScope,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';
import { RekapToolbar } from './rekap/rekap-toolbar';
import { RekapBreadcrumb } from './rekap/rekap-breadcrumb';
import { RekapSummaryCards } from './rekap/rekap-summary-cards';
import { AgeTable } from './rekap/age-table';
import { EpiweekTable } from './rekap/epiweek-table';
import { DailyTables } from './rekap/daily-tables';
import { EndemicityTable } from './rekap/endemicity-table';
import { PeComplianceTable } from './rekap/pe-compliance-table';

export type RekapTab =
    | 'age'
    | 'epiweek'
    | 'daily'
    | 'endemicity'
    | 'pe_compliance';

type Props = {
    activeTab: RekapTab;
    initialData: SurveillanceReportResult;
    epiWeekData: EpiWeekReportResult;
    dailyData: DailyCaseReportsResult;
    endemicityData: EndemicityResult;
    peComplianceData: PeComplianceResult;
    userRole: string;
    availableYears: number[];
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    dailyMonthOverride?: number;
};

export function SurveillanceReportView({
    activeTab,
    initialData,
    epiWeekData,
    dailyData,
    endemicityData,
    peComplianceData,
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

    const isRs = userRole === 'RUMAH_SAKIT';
    const isDinkesOrAdmin = userRole === 'DINKES' || userRole === 'ADMIN';

    const buildUrlParams = useCallback(
        (overrides: {
            tab?: RekapTab;
            period?: PeriodSpec;
            scope?: WilayahScope;
            dailyMonth?: number | null;
            gender?: '' | 'L' | 'P';
            ageBracket?: '' | AgeBracketKey;
        }) => {
            const tab = overrides.tab ?? activeTab;
            const period = overrides.period ?? initialData.periodSpec;
            const scope = overrides.scope ?? initialData.scope;
            const dm =
                overrides.dailyMonth !== undefined
                    ? overrides.dailyMonth
                    : dailyMonthOverride;
            const jk =
                overrides.gender !== undefined
                    ? overrides.gender
                    : (dailyData.genderFilter ?? '');
            const umur =
                overrides.ageBracket !== undefined
                    ? overrides.ageBracket
                    : (dailyData.ageBracketFilter ?? '');

            const params = new URLSearchParams();
            if (tab !== 'age') params.set('tab', tab);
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
            if (jk) params.set('jk', jk);
            if (umur) params.set('umur', umur);

            return params;
        },
        [
            activeTab,
            initialData.periodSpec,
            initialData.scope,
            dailyMonthOverride,
            dailyData.genderFilter,
            dailyData.ageBracketFilter,
            isRs,
            isDinkesOrAdmin,
        ],
    );

    const navigate = useCallback(
        (overrides: Parameters<typeof buildUrlParams>[0]) => {
            const params = buildUrlParams(overrides);
            const qs = params.toString();
            startTransition(() => {
                router.push(qs ? `/laporan/rekap?${qs}` : '/laporan/rekap');
            });
        },
        [buildUrlParams, router],
    );

    const handleDrillDown = useCallback(
        (key: DrillKey) => {
            navigate({
                scope: {
                    puskesmasId: initialData.scope.puskesmasId,
                    kecamatan: key.kec,
                    kelurahanId: key.kel,
                    rw: key.rw,
                    rt: key.rt,
                },
            });
        },
        [navigate, initialData.scope.puskesmasId],
    );

    const handleExportExcel = useCallback(
        async (singleDailyTable?: DailyTableId) => {
            setDownloading(true);
            try {
                const params = buildUrlParams({});
                params.set('type', singleDailyTable ? 'daily' : activeTab);
                if (singleDailyTable) {
                    params.set('t', singleDailyTable);
                }
                const res = await fetch(
                    `/api/export/laporan/rekap/excel?${params.toString()}`,
                );
                if (!res.ok) {
                    const errBody = await res.json().catch(() => null);
                    throw new Error(
                        errBody?.error || 'Gagal mengunduh file Excel',
                    );
                }
                const blob = await res.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                const cd = res.headers.get('Content-Disposition');
                let filename = `LAPORAN_SURVEILANS_${activeTab.toUpperCase()}_${initialData.periodFileSlug}.xlsx`;
                if (cd && cd.includes('filename=')) {
                    const m = cd.match(/filename="?([^"]+)"?/);
                    if (m?.[1]) filename = m[1];
                }
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
                toast.success('Laporan Excel berhasil diunduh.');
            } catch (err) {
                console.error(err);
                toast.error(
                    err instanceof Error
                        ? err.message
                        : 'Gagal mengekspor Excel.',
                );
            } finally {
                setDownloading(false);
            }
        },
        [activeTab, buildUrlParams, initialData.periodFileSlug],
    );

    const tabs: Array<{
        id: RekapTab;
        label: string;
        icon: typeof BarChart3;
    }> = [
        {
            id: 'age',
            label: isRs ? 'Rekap Per Tanggal' : 'Golongan Umur',
            icon: BarChart3,
        },
        {
            id: 'epiweek',
            label: `Epiweek SKDR (W1–W${epiWeekData.weekCount})`,
            icon: Calendar,
        },
        {
            id: 'daily',
            label: 'Harian (5 Tabel)',
            icon: FileSpreadsheet,
        },
        ...(isDinkesOrAdmin
            ? [
                  {
                      id: 'endemicity' as const,
                      label: 'Endemisitas 3-Th',
                      icon: MapPin,
                  },
                  {
                      id: 'pe_compliance' as const,
                      label: 'Kepatuhan PE (72 Jam)',
                      icon: Clock,
                  },
              ]
            : []),
    ];

    return (
        <div
            className={cn(
                'space-y-4 transition-opacity duration-150',
                isPending && 'opacity-75',
            )}
        >
            <style>{`@media print { @page { size: landscape; margin: 10mm; } }`}</style>

            {/* Sticky Filter Toolbar */}
            <RekapToolbar
                periodSpec={initialData.periodSpec}
                periodShortLabel={initialData.periodShortLabel}
                availableYears={availableYears}
                scope={initialData.scope}
                kelurahanOptions={kelurahanOptions}
                puskesmasOptions={puskesmasOptions}
                userRole={userRole}
                searchQuery={searchQuery}
                downloading={downloading}
                onPeriodChange={(nextPeriod) =>
                    navigate({ period: nextPeriod, dailyMonth: null })
                }
                onScopeChange={(nextScope) => navigate({ scope: nextScope })}
                onSearchChange={setSearchQuery}
                onExportExcel={() => handleExportExcel()}
            />

            {/* Breadcrumb Drill-Down (Dinkes/Admin/Puskesmas) */}
            {!isRs && (
                <RekapBreadcrumb
                    items={initialData.breadcrumbs}
                    onNavigate={handleDrillDown}
                />
            )}

            {/* 4 Summary KPI Cards */}
            <RekapSummaryCards totals={initialData.totals} />

            {/* Underline Tab Navigation (URL-backed) */}
            <div
                role="tablist"
                aria-label="Jenis tabel rekapitulasi"
                className="print:hidden flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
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
                                'relative inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors active:scale-[0.98]',
                                active
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent)]'
                                    : 'border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                            )}
                        >
                            <Icon className="size-3.5" aria-hidden />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* Active Tab Content */}
            {activeTab === 'age' && (
                <AgeTable
                    data={initialData}
                    searchQuery={searchQuery}
                    onDrillDown={handleDrillDown}
                />
            )}

            {activeTab === 'epiweek' && (
                <EpiweekTable
                    data={epiWeekData}
                    searchQuery={searchQuery}
                    activeWeek={
                        initialData.periodSpec.type === 'mingguan'
                            ? initialData.periodSpec.value
                            : undefined
                    }
                    onDrillDown={handleDrillDown}
                />
            )}

            {activeTab === 'daily' && (
                <DailyTables
                    data={dailyData}
                    periodType={initialData.periodSpec.type}
                    onDailyMonthChange={(m) => navigate({ dailyMonth: m })}
                    onGenderChange={(jk) => navigate({ gender: jk })}
                    onAgeBracketChange={(umur) => navigate({ ageBracket: umur })}
                    onExportSingleTable={(tableId) =>
                        handleExportExcel(tableId)
                    }
                />
            )}

            {activeTab === 'endemicity' && isDinkesOrAdmin && (
                <EndemicityTable
                    data={endemicityData}
                    searchQuery={searchQuery}
                />
            )}

            {activeTab === 'pe_compliance' && isDinkesOrAdmin && (
                <PeComplianceTable
                    data={peComplianceData}
                    searchQuery={searchQuery}
                />
            )}
        </div>
    );
}
