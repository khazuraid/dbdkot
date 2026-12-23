'use client';

import {
    AlertTriangle,
    ClipboardList,
    History,
    MessageSquare,
    Stethoscope,
    Syringe,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { CaseHandlingTimeline } from '@/components/reports/case-handling-timeline';
import {
    WaDispatchLog,
    type WaDispatchLogEntry,
} from '@/components/reports/wa-dispatch-log';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    GHPR_VAR_REGIMEN_LABEL,
} from '@/lib/domain/ghpr-labels';
import type { VarStockInstitutionSummary } from '@/lib/domain/ghpr-serum';
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import type { PuskesmasWithCoverageOption } from '@/lib/domain/revised-domicile-contracts';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { GhprObservationTab } from './ghpr-observation-tab';
import { GhprSummaryTab } from './ghpr-summary-tab';
import { GhprVarTab } from './ghpr-var-tab';
import { GhprWorkflowSidebar } from './ghpr-workflow-sidebar';

type DetailTab = 'summary' | 'var' | 'observation' | 'wa' | 'history';

export function GhprDetailClient({
    detail,
    actorName,
    actorInstitutionId,
    actorInstitutionName,
    puskesmasOptions,
    kelurahanOptions = [],
    rabiesCenters,
    varStockSources = [],
    waRows = [],
    gatewayEnabled = false,
    canAcceptOrReject,
    canRecordDose,
    canReferRabiesCenter,
    canManageObservation,
    canViewAnimalMonitoring = false,
    canUploadAttachments = false,
    isDkpppMode = false,
    canVerify,
}: {
    detail: GhprReportDetail;
    actorName: string;
    actorInstitutionId?: string | null;
    actorInstitutionName: string | null;
    puskesmasOptions: PuskesmasWithCoverageOption[];
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    rabiesCenters: Array<{ id: string; name: string; isRabiesCenter: boolean }>;
    varStockSources?: VarStockInstitutionSummary[];
    waRows?: WaDispatchLogEntry[];
    gatewayEnabled?: boolean;
    canAcceptOrReject: boolean;
    canRecordDose: boolean;
    canReferRabiesCenter: boolean;
    canManageObservation: boolean;
    canViewAnimalMonitoring?: boolean;
    canUploadAttachments?: boolean;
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

    const activeScheduleDoses = detail.doses.filter(
        (d) => d.status !== 'NOT_REQUIRED',
    );
    const completedDoses = detail.doses.filter(
        (d) => d.status === 'COMPLETED',
    ).length;
    const activeDoses = detail.doses.filter(
        (d) =>
            d.status !== 'NOT_REQUIRED' && d.status !== 'STOPPED_HEALTHY_HPR',
    ).length;
    const dosePct =
        activeDoses > 0 ? Math.round((completedDoses / activeDoses) * 100) : 0;

    const woundSummary = detail.woundAreaSpecific
        ? detail.woundAreaSpecific
        : detail.woundBodyAreas.length > 0
          ? detail.woundBodyAreas.join(', ')
          : 'Area luka belum dirinci';

    const washSummary =
        detail.woundWashTiming === 'LE_12H'
            ? 'Cuci luka ≤12 jam'
            : detail.woundWashTiming === 'GT_12H'
              ? 'Cuci luka >12 jam'
              : 'Belum cuci luka';

    const locPrimary =
        [
            (detail.incidentKelurahan ?? detail.kelurahan)
                ? `Kel. ${detail.incidentKelurahan ?? detail.kelurahan}`
                : null,
            (detail.incidentKecamatan ?? detail.kecamatan)
                ? `Kec. ${detail.incidentKecamatan ?? detail.kecamatan}`
                : null,
        ]
            .filter(Boolean)
            .join(', ') ||
        detail.crossBorderTargetCity ||
        detail.kota ||
        'Wilayah belum tercatat';

    const rcDisplay =
        detail.rabiesCenterName ?? detail.assignedPuskesmasName ?? 'Belum ada';

    const tabs: Array<{
        id: DetailTab;
        label: string;
        badge?: string;
        statusDot?: string;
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
            label: 'Status Pasien',
            icon: Stethoscope,
        },
        {
            id: 'wa',
            label: 'Log WhatsApp',
            badge: String(waRows.length),
            icon: MessageSquare,
        },
        {
            id: 'history',
            label: 'Riwayat Penanganan',
            badge: String(detail.handlingHistory.length),
            icon: History,
        },
    ];

    function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        const idx = tabs.findIndex((t) => t.id === activeTab);
        if (idx === -1) return;
        if (e.key === 'ArrowRight') {
            e.preventDefault();
            setActiveTab(tabs[(idx + 1) % tabs.length].id);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
        } else if (e.key === 'Home') {
            e.preventDefault();
            setActiveTab(tabs[0].id);
        } else if (e.key === 'End') {
            e.preventDefault();
            setActiveTab(tabs[tabs.length - 1].id);
        }
    }

    return (
        <div className="space-y-5">
            {detail.isKlbAlert && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[var(--pill-negative-ink)]"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden
                    />
                    <div>
                        <p className="text-[13.5px] font-semibold">
                            ALERT KLB 24 JAM (W1/SKDR) — Suspek Lyssa / Spesimen
                            Positif Rabies
                        </p>
                        <p className="mt-0.5 text-[12.5px] opacity-90">
                            Kasus ini ditandai sebagai prioritas darurat Dinas
                            Kesehatan dan koordinasi lintas sektor DKPPP.
                        </p>
                    </div>
                </div>
            )}

            {/* Unified 4-Column Clinical Vitals Ledger */}
            <dl className="surface grid grid-cols-1 divide-y divide-[var(--rule)] overflow-hidden sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x sm:[&>*:nth-child(n+3)]:border-t lg:[&>*:nth-child(n+3)]:border-t-0">
                {/* Cell 1: Pajanan & Risiko */}
                <div className="min-w-0 space-y-2 p-4 sm:border-r sm:border-[var(--rule)] lg:border-r-0">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Pajanan &amp; Risiko
                    </dt>
                    <dd className="space-y-1.5">
                        <Badge
                            variant="outline"
                            className={cn(
                                'max-w-full truncate text-[11px] font-semibold',
                                detail.exposureCategory === 'KATEGORI_3' ||
                                    detail.isHighRiskWound
                                    ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                    : detail.exposureCategory === 'KATEGORI_2'
                                      ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                      : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                            )}
                        >
                            {formatGhprExposureLabel(
                                detail.exposureCategory,
                                detail.isHighRiskWound,
                            )}
                        </Badge>
                        <p
                            className="truncate text-[12px] text-muted-foreground"
                            title={`${woundSummary} · ${washSummary}`}
                        >
                            {woundSummary} · {washSummary}
                        </p>
                    </dd>
                </div>

                {/* Cell 2: Progres VAR & SAR (GHPR Signature Element) */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <span>Progres VAR &amp; SAR</span>
                        {detail.sarGiven && (
                            <span className="rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pill-info-ink)]">
                                + SAR
                            </span>
                        )}
                    </dt>
                    <dd className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-semibold text-foreground tabular-nums">
                                {detail.varGiven && activeDoses > 0
                                    ? `VAR ${completedDoses}/${activeDoses} dosis`
                                    : detail.varGiven
                                      ? 'VAR diberikan'
                                      : 'Tanpa VAR'}
                            </span>
                            {activeDoses > 0 && (
                                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                    {dosePct}%
                                </span>
                            )}
                        </div>
                        {activeScheduleDoses.length > 0 ? (
                            <div
                                className="flex flex-wrap items-center gap-1"
                                aria-label="Tahapan dosis VAR"
                            >
                                {activeScheduleDoses.map((dose) => {
                                    const shortLabel = dose.dayLabel.replace(
                                        'DAY_',
                                        'H',
                                    );
                                    return (
                                        <span
                                            key={dose.id}
                                            className={cn(
                                                'inline-flex items-center rounded-[var(--radius-sm)] border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums',
                                                dose.status === 'COMPLETED'
                                                    ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                    : dose.status ===
                                                        'SCHEDULED'
                                                      ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                      : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                                            )}
                                        >
                                            {shortLabel}
                                        </span>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="truncate text-[12px] text-muted-foreground">
                                {detail.varGiven
                                    ? GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]
                                    : 'Observasi / protokol non-VAR'}
                            </p>
                        )}
                    </dd>
                </div>

                {/* Cell 3: Hewan & Observasi 14H */}
                <div className="min-w-0 space-y-2 p-4 sm:border-r sm:border-[var(--rule)] lg:border-r-0">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        {canViewAnimalMonitoring
                            ? 'Hewan & Observasi 14H'
                            : 'Hewan Penular (HPR)'}
                    </dt>
                    <dd className="space-y-1">
                        <p className="truncate text-[14px] font-semibold text-foreground">
                            {GHPR_ANIMAL_LABEL[detail.animalType]}{' '}
                            <span className="font-normal text-muted-foreground">
                                ·{' '}
                                {
                                    GHPR_ANIMAL_OWNERSHIP_LABEL[
                                        detail.animalOwnership
                                    ]
                                }
                            </span>
                        </p>
                        {canViewAnimalMonitoring ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <StatusText
                                    tone={
                                        GHPR_OBSERVATION_TONE[
                                            detail.observationResult
                                        ]
                                    }
                                >
                                    {
                                        GHPR_OBSERVATION_LABEL[
                                            detail.observationResult
                                        ]
                                    }
                                </StatusText>
                                <span className="text-[11.5px] text-muted-foreground tabular-nums">
                                    {detail.animalMonitoringCompletedAt
                                        ? formatDate(
                                              detail.animalMonitoringCompletedAt,
                                          )
                                        : detail.observationTargetEndDate
                                          ? `H14 ${formatDate(detail.observationTargetEndDate)}`
                                          : formatDate(detail.incidentAt)}
                                </span>
                            </div>
                        ) : (
                            <p className="text-[12px] text-muted-foreground">
                                Vaksin 1 th:{' '}
                                {detail.animalVaccinatedLastYear === 'YA'
                                    ? 'Ya'
                                    : detail.animalVaccinatedLastYear ===
                                        'TIDAK'
                                      ? 'Tidak'
                                      : 'Tidak Tahu'}
                            </p>
                        )}
                    </dd>
                </div>

                {/* Cell 4: Domisili & Penanggung Jawab */}
                <div className="min-w-0 space-y-2 p-4">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Wilayah &amp; Rujukan
                    </dt>
                    <dd className="space-y-0.5">
                        <p
                            className="truncate text-[14px] font-semibold text-foreground"
                            title={locPrimary}
                        >
                            {locPrimary}
                        </p>
                        <p
                            className="truncate text-[12px] text-muted-foreground"
                            title={
                                detail.assignedPuskesmasName ??
                                'Belum dipetakan'
                            }
                        >
                            PKM:{' '}
                            {detail.assignedPuskesmasName ?? 'Belum dipetakan'}
                        </p>
                        <p
                            className="truncate text-[11.5px] font-medium text-[var(--accent)]"
                            title={rcDisplay}
                        >
                            RC: {rcDisplay}
                        </p>
                    </dd>
                </div>
            </dl>

            {/* Clinical Underline Tabs (aligned above both columns) */}
            <div
                role="tablist"
                aria-label="Bagian detail kasus GHPR"
                onKeyDown={handleTabKeyDown}
                className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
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
                            tabIndex={active ? 0 : -1}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-[border-color,color] duration-150 ease-[var(--ease-out)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 focus-visible:outline-none',
                                active
                                    ? 'border-[var(--accent)] font-semibold text-foreground'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Icon className="size-3.5" aria-hidden />
                            <span>{tab.label}</span>
                            {tab.badge && (
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums',
                                        active
                                            ? 'bg-[var(--active)] text-[var(--accent)]'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {tab.statusDot && (
                                        <span
                                            className={cn(
                                                'size-1.5 rounded-full',
                                                tab.statusDot,
                                            )}
                                            aria-hidden
                                        />
                                    )}
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-4">

                    {activeTab === 'summary' && (
                        <div className="space-y-4">
                            <GhprSummaryTab detail={detail} />
                            <Panel
                                title="Lampiran Berkas GHPR"
                                subtitle="Foto luka gigitan, foto/observasi hewan, kartu VAR/SAR, hasil lab, atau surat rujukan (PDF/JPG/PNG/WEBP)."
                                padded
                            >
                                <AttachmentDropzone
                                    ghprReportId={detail.id}
                                    readOnly={!canUploadAttachments}
                                    title="Unggah lampiran kasus GHPR"
                                    subtitle="Foto luka gigitan, kartu VAR/SAR, hasil lab, atau surat rujukan"
                                />
                            </Panel>
                        </div>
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
                            canManageObservation={canManageObservation}
                            canViewAnimalMonitoring={canViewAnimalMonitoring}
                            pending={pending}
                            runAction={runAction}
                        />
                    )}
                    {activeTab === 'wa' && (
                        <WaDispatchLog
                            reportId={detail.id}
                            entries={waRows}
                            gatewayEnabled={gatewayEnabled}
                        />
                    )}
                    {activeTab === 'history' && (
                        <CaseHandlingTimeline
                            entries={detail.handlingHistory}
                            subtitle="Kronologi pelaporan, penerimaan Puskesmas, rujukan Rabies Center, jadwal VAR/SAR, pemantauan hewan 14 hari, dan verifikasi kasus GHPR"
                        />
                    )}
                </div>

                <GhprWorkflowSidebar
                    detail={detail}
                    puskesmasOptions={puskesmasOptions}
                    kelurahanOptions={kelurahanOptions}
                    rabiesCenters={rabiesCenters}
                    canAcceptOrReject={canAcceptOrReject}
                    canReferRabiesCenter={canReferRabiesCenter}
                    canVerify={canVerify}
                    canViewAnimalMonitoring={canViewAnimalMonitoring}
                    pending={pending}
                    runAction={runAction}
                />
            </div>
        </div>
    );
}
