'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    ClipboardList,
    Stethoscope,
    Syringe,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import type { VarStockInstitutionSummary } from '@/lib/domain/ghpr-serum';
import { cn } from '@/lib/utils';
import { GhprObservationTab } from './ghpr-observation-tab';
import { GhprSummaryTab } from './ghpr-summary-tab';
import { GhprVarTab } from './ghpr-var-tab';
import { GhprWorkflowSidebar } from './ghpr-workflow-sidebar';

type DetailTab = 'summary' | 'var' | 'observation';

export function GhprDetailClient({
    detail,
    actorName,
    actorInstitutionId,
    actorInstitutionName,
    puskesmasOptions,
    rabiesCenters,
    varStockSources = [],
    canAcceptOrReject,
    canRecordDose,
    canReferRabiesCenter,
    canManageObservation,
    canManageAnimalMonitoring,
    isDkpppMode = false,
    canVerify,
}: {
    detail: GhprReportDetail;
    actorName: string;
    actorInstitutionId?: string | null;
    actorInstitutionName: string | null;
    puskesmasOptions: Array<{ id: string; name: string }>;
    rabiesCenters: Array<{ id: string; name: string; isRabiesCenter: boolean }>;
    varStockSources?: VarStockInstitutionSummary[];
    canAcceptOrReject: boolean;
    canRecordDose: boolean;
    canReferRabiesCenter: boolean;
    canManageObservation: boolean;
    canManageAnimalMonitoring: boolean;
    isDkpppMode?: boolean;
    canVerify: boolean;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [activeTab, setActiveTab] = useState<DetailTab>(
        isDkpppMode ? 'observation' : 'summary',
    );

    function runAction(
        fn: () => Promise<{ ok: boolean; error?: string; stockNote?: string }>,
        okMsg: string,
    ) {
        startTransition(async () => {
            const res = await fn();
            if (!res.ok) {
                toast.error(res.error ?? 'Operasi gagal.');
                return;
            }
            toast.success(res.stockNote ? `${okMsg} ${res.stockNote}` : okMsg);
            router.refresh();
        });
    }

    const completedDoses = detail.doses.filter(
        (d) => d.status === 'COMPLETED',
    ).length;
    const activeDoses = detail.doses.filter(
        (d) =>
            d.status !== 'NOT_REQUIRED' && d.status !== 'STOPPED_HEALTHY_HPR',
    ).length;

    const tabs: Array<{
        id: DetailTab;
        label: string;
        badge?: string;
        icon: typeof ClipboardList;
    }> = [
        {
            id: 'summary',
            label: 'Ringkasan Kasus',
            icon: ClipboardList,
        },
        {
            id: 'var',
            label: 'Jadwal VAR',
            badge:
                activeDoses > 0
                    ? `${completedDoses}/${activeDoses}`
                    : undefined,
            icon: Syringe,
        },
        {
            id: 'observation',
            label: 'Observasi 14H & Riwayat',
            icon: Stethoscope,
        },
    ];

    return (
        <div className="space-y-5">
            {detail.isKlbAlert && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-[var(--radius-card)] border border-rose-500 bg-rose-50 p-4 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
                >
                    <AlertTriangle
                        className="mt-0.5 size-5 shrink-0 text-rose-600"
                        aria-hidden
                    />
                    <div>
                        <p className="font-semibold">
                            ALERT KLB 24 JAM (W1/SKDR) — Suspek Lyssa / Spesimen
                            Positif Rabies
                        </p>
                        <p className="mt-0.5 text-[12.5px]">
                            Kasus ini ditandai sebagai prioritas darurat Dinas
                            Kesehatan dan koordinasi lintas sektor Dinas
                            Peternakan.
                        </p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-4">
                    <div
                        role="tablist"
                        aria-label="Bagian detail kasus GHPR"
                        className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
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
                                    onClick={() => setActiveTab(tab.id)}
                                    className={cn(
                                        'inline-flex cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                                        active
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                            : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <Icon className="size-3.5" aria-hidden />
                                    <span>{tab.label}</span>
                                    {tab.badge && (
                                        <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.2 font-mono text-[11px] tabular-nums text-muted-foreground">
                                            {tab.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {activeTab === 'summary' && (
                        <GhprSummaryTab detail={detail} />
                    )}
                    {activeTab === 'var' && (
                        <GhprVarTab
                            detail={detail}
                            actorName={actorName}
                            actorInstitutionId={actorInstitutionId}
                            actorInstitutionName={actorInstitutionName}
                            rabiesCenters={rabiesCenters}
                            varStockSources={varStockSources}
                            canRecordDose={canRecordDose}
                            canManageObservation={canManageObservation}
                            pending={pending}
                            runAction={runAction}
                        />
                    )}
                    {activeTab === 'observation' && (
                        <GhprObservationTab
                            detail={detail}
                            actorName={actorName}
                            canManageObservation={canManageObservation}
                            canManageAnimalMonitoring={
                                canManageAnimalMonitoring
                            }
                            pending={pending}
                            runAction={runAction}
                        />
                    )}
                </div>

                <GhprWorkflowSidebar
                    detail={detail}
                    puskesmasOptions={puskesmasOptions}
                    rabiesCenters={rabiesCenters}
                    canAcceptOrReject={canAcceptOrReject}
                    canReferRabiesCenter={canReferRabiesCenter}
                    canVerify={canVerify}
                    pending={pending}
                    runAction={runAction}
                />
            </div>
        </div>
    );
}
