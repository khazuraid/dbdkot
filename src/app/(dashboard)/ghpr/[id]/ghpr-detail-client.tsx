'use client';

import {
    AlertTriangle,
    ClipboardList,
    MapPin,
    PawPrint,
    ShieldAlert,
    Stethoscope,
    Syringe,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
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
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
import type { VarStockInstitutionSummary } from '@/lib/domain/ghpr-serum';
import { formatDate } from '@/lib/format';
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
    canViewAnimalMonitoring = false,
    canManageAnimalMonitoring,
    canUploadAttachments = false,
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
    canViewAnimalMonitoring?: boolean;
    canManageAnimalMonitoring: boolean;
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

    const completedDoses = detail.doses.filter(
        (d) => d.status === 'COMPLETED',
    ).length;
    const activeDoses = detail.doses.filter(
        (d) =>
            d.status !== 'NOT_REQUIRED' && d.status !== 'STOPPED_HEALTHY_HPR',
    ).length;
    const dosePct =
        activeDoses > 0 ? Math.round((completedDoses / activeDoses) * 100) : 0;

    const animalCompleted = isGhprAnimalMonitoringCompleted(
        detail.observationResult,
    );
    const isAnimalAlert =
        detail.observationResult === 'RABIES_SYMPTOMS' ||
        detail.observationResult === 'DIED' ||
        detail.labSpecimenResult === 'POSITIVE';

    const obsDotClass = isAnimalAlert
        ? 'bg-rose-500'
        : animalCompleted
          ? 'bg-emerald-500'
          : 'bg-amber-500';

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
            label: canViewAnimalMonitoring
                ? 'Pemantauan Hewan 14H & Riwayat'
                : 'Status Pasien & Riwayat',
            badge: canViewAnimalMonitoring
                ? GHPR_OBSERVATION_LABEL[detail.observationResult]
                : undefined,
            statusDot: canViewAnimalMonitoring ? obsDotClass : undefined,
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

            {/* 4-Card Case Snapshot Vitals Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {/* Card 1: Pajanan & Risiko */}
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-2xs">
                    <div className="flex items-start gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                            <ShieldAlert className="size-4" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Pajanan & Risiko
                            </p>
                            <Badge
                                variant="outline"
                                className={cn(
                                    'max-w-full truncate text-[11px]',
                                    detail.exposureCategory === 'KATEGORI_3' ||
                                        detail.isHighRiskWound
                                        ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                        : detail.exposureCategory ===
                                            'KATEGORI_2'
                                          ? 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                          : '',
                                )}
                            >
                                {formatGhprExposureLabel(
                                    detail.exposureCategory,
                                    detail.isHighRiskWound,
                                )}
                            </Badge>
                            <p className="truncate text-[11.5px] text-muted-foreground">
                                {woundSummary} · {washSummary}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Card 2: Hewan & Observasi 14H */}
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-2xs">
                    <div className="flex items-start gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <PawPrint className="size-4" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                {canViewAnimalMonitoring
                                    ? 'Hewan & Observasi 14H'
                                    : 'Hewan Penular (HPR)'}
                            </p>
                            <p className="truncate text-[13px] font-semibold text-foreground">
                                {GHPR_ANIMAL_LABEL[detail.animalType]} ·{' '}
                                <span className="font-normal text-muted-foreground">
                                    {
                                        GHPR_ANIMAL_OWNERSHIP_LABEL[
                                            detail.animalOwnership
                                        ]
                                    }
                                </span>
                            </p>
                            {canViewAnimalMonitoring ? (
                                <>
                                    <div className="flex flex-wrap items-center gap-1.5">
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
                                    </div>
                                    <p className="truncate text-[11px] text-muted-foreground">
                                        {detail.animalMonitoringCompletedAt
                                            ? `Selesai ${formatDate(detail.animalMonitoringCompletedAt)}`
                                            : detail.observationTargetEndDate
                                              ? `Target H-14: ${formatDate(detail.observationTargetEndDate)}`
                                              : `Kejadian ${formatDate(detail.incidentAt)}`}
                                    </p>
                                </>
                            ) : (
                                <p className="truncate text-[11.5px] text-muted-foreground">
                                    Vaksin 1 th:{' '}
                                    {detail.animalVaccinatedLastYear === 'YA'
                                        ? 'Ya'
                                        : detail.animalVaccinatedLastYear ===
                                            'TIDAK'
                                          ? 'Tidak'
                                          : 'Tidak Tahu'}
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Card 3: Progres VAR & SAR */}
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-2xs">
                    <div className="flex items-start gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                            <Syringe className="size-4" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                    Progres VAR & SAR
                                </p>
                                {detail.sarGiven && (
                                    <Badge
                                        variant="outline"
                                        className="border-[var(--accent)]/40 bg-[var(--accent-soft)] px-1.5 py-0 text-[10px] text-[var(--accent)]"
                                    >
                                        + SAR
                                    </Badge>
                                )}
                            </div>
                            <p className="text-[13px] font-semibold text-foreground">
                                {detail.varGiven && activeDoses > 0
                                    ? `VAR ${completedDoses}/${activeDoses} dosis`
                                    : detail.varGiven
                                      ? 'VAR diberikan'
                                      : 'Tanpa VAR'}
                            </p>
                            {activeDoses > 0 ? (
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                    <div
                                        className={cn(
                                            'h-full rounded-full transition-all',
                                            dosePct === 100
                                                ? 'bg-emerald-500'
                                                : 'bg-[var(--accent)]',
                                        )}
                                        style={{ width: `${dosePct}%` }}
                                    />
                                </div>
                            ) : null}
                            <p className="truncate text-[11px] text-muted-foreground">
                                {detail.varGiven
                                    ? GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]
                                    : 'Observasi / protokol non-VAR'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Card 4: Lokasi & Penanggung Jawab */}
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-2xs">
                    <div className="flex items-start gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                            <MapPin className="size-4" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                Lokasi & Penanggung Jawab
                            </p>
                            <p className="truncate text-[13px] font-semibold text-foreground">
                                {locPrimary}
                            </p>
                            <p className="truncate text-[11.5px] text-muted-foreground">
                                PKM:{' '}
                                {detail.assignedPuskesmasName ??
                                    'Belum dipetakan'}
                            </p>
                            <p className="truncate text-[11px] text-[var(--accent)]">
                                RC: {rcDisplay}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-4">
                    <div
                        role="tablist"
                        aria-label="Bagian detail kasus GHPR"
                        className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1.5"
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
                                        'inline-flex cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-all',
                                        active
                                            ? 'bg-[var(--surface)] text-foreground shadow-2xs ring-1 ring-[var(--border)]'
                                            : 'text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <Icon className="size-3.5" aria-hidden />
                                    <span>{tab.label}</span>
                                    {tab.badge && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--raised)] px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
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
                            actorName={actorName}
                            canManageObservation={canManageObservation}
                            canViewAnimalMonitoring={canViewAnimalMonitoring}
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
                    canViewAnimalMonitoring={canViewAnimalMonitoring}
                    pending={pending}
                    runAction={runAction}
                />
            </div>
        </div>
    );
}
