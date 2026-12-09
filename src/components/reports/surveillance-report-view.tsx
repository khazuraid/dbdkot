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
    DiagnosisKey,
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
            diagnosis?: '' | DiagnosisKey;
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
            const dx =
                overrides.diagnosis !== undefined
                    ? overrides.diagnosis
                    : (initialData.diagnosisFilter ?? '');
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
            if (dx) params.set('dx', dx);
            if (jk) params.set('jk', jk);
            if (umur) params.set('umur', umur);

            return params;
        },
        [
            activeTab,
            initialData.periodSpec,
            initialData.scope,
            initialData.diagnosisFilter,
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
            label: `Mingguan SKDR`,
            icon: Calendar,
        },
        {
            id: 'daily',
            label: 'Harian (6 Tabel)',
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
                      label: 'Kepatuhan PE',
                      icon: Clock,
                  },
              ]
            : []),
    ];

    return (
        <div
            className={cn(
                'min-w-0 space-y-4 transition-opacity duration-150',
                isPending && 'opacity-70',
            )}
        >
            <style>{`@media print { @page { size: landscape; margin: 10mm; } }`}</style>

            {/* Primary Navigation Tabs (Top-Level View Switcher) */}
            <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
                <div
                    role="tablist"
                    aria-label="Jenis tabel rekapitulasi"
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
                                    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-xs font-medium whitespace-nowrap transition-all active:scale-[0.98]',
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
                        <span className="size-3 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
                        Memuat data…
                    </span>
                )}
            </div>

            {/* Clean Single-Row Command Filter Bar */}
            <RekapToolbar
                activeTab={activeTab}
                periodSpec={initialData.periodSpec}
                periodShortLabel={initialData.periodShortLabel}
                referenceMonth={
                    activeTab === 'daily' ? dailyData.month : initialData.month
                }
                availableYears={availableYears}
                scope={initialData.scope}
                diagnosis={initialData.diagnosisFilter}
                kelurahanOptions={kelurahanOptions}
                puskesmasOptions={puskesmasOptions}
                userRole={userRole}
                searchQuery={searchQuery}
                downloading={downloading}
                onPeriodChange={(nextPeriod) =>
                    navigate({ period: nextPeriod, dailyMonth: null })
                }
                onScopeChange={(nextScope) => navigate({ scope: nextScope })}
                onDiagnosisChange={(dx) => navigate({ diagnosis: dx })}
                onSearchChange={setSearchQuery}
                onExportExcel={() => handleExportExcel()}
            />

            {/* Unified Compact 4-Metric Strip + Per-Diagnosis Strip */}
            <RekapSummaryCards
                totals={initialData.totals}
                activeDiagnosis={initialData.diagnosisFilter}
                onDiagnosisChange={(dx) => navigate({ diagnosis: dx })}
            />

            {/* Contextual Drill-Down Breadcrumb (only rendered when drilled down) */}
            {!isRs && (
                <RekapBreadcrumb
                    items={initialData.breadcrumbs}
                    onNavigate={handleDrillDown}
                />
            )}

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
