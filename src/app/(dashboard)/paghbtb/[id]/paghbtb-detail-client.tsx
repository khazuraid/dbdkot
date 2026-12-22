'use client';

import {
    Activity,
    AlertTriangle,
    FileText,
    History,
    MessageSquare,
} from 'lucide-react';
import { useState } from 'react';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { CaseHandlingTimeline } from '@/components/reports/case-handling-timeline';
import {
    WaDispatchLog,
    type WaDispatchLogEntry,
} from '@/components/reports/wa-dispatch-log';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
} from '@/lib/domain/paghbtb-labels';
import type { PuskesmasWithCoverageOption } from '@/lib/domain/revised-domicile-contracts';
import { cn } from '@/lib/utils';
import { PaghbtbClinicalTab } from './paghbtb-clinical-tab';
import { PaghbtbSummaryTab } from './paghbtb-summary-tab';
import { PaghbtbWorkflowSidebar } from './paghbtb-workflow-sidebar';

type TabKey = 'ringkasan' | 'klinis' | 'wa' | 'audit';

function extractErrorSummary(meta: unknown): string | null {
    if (!meta || typeof meta !== 'object') return null;
    const m = meta as Record<string, unknown>;
    if (typeof m.error === 'string' && m.error) return m.error;
    if (typeof m.reason === 'string' && m.reason) return m.reason;
    if (typeof m.note === 'string' && m.note) return m.note;
    return null;
}

function getEnvenomationBadgeClass(grade: string): string {
    if (
        grade === 'SISTEMIK_NEUROTOKSIK' ||
        grade === 'SISTEMIK_HEMATOTOKSIK' ||
        grade === 'KARDIOVASKULAR_RENAL'
    ) {
        return 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]';
    }
    if (grade === 'LOKAL' || grade === 'KERACUNAN_TUMBUHAN_JAMUR') {
        return 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

export function PaghbtbDetailClient({
    detail,
    puskesmasOptions,
    kelurahanOptions = [],
    gatewayEnabled,
    canUploadAttachments = false,
}: {
    detail: PaghbtbReportDetail;
    puskesmasOptions: PuskesmasWithCoverageOption[];
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    gatewayEnabled: boolean;
    canUploadAttachments?: boolean;
}) {
    const [tab, setTab] = useState<TabKey>('ringkasan');

    const waEntries: WaDispatchLogEntry[] = detail.waDispatches.map((w) => ({
        id: w.id,
        eventKind: w.eventKind,
        recipientPhone: w.recipientPhone,
        recipientRole: w.recipientRole,
        providerMode: w.providerMode,
        status: w.deliveryStatus,
        message: w.message,
        errorSummary: extractErrorSummary(w.responseMeta),
        createdAt: w.createdAt,
    }));

    const tabs: Array<{
        key: TabKey;
        label: string;
        badge?: string;
        icon: typeof FileText;
    }> = [
        { key: 'ringkasan', label: 'Formulir (15 Baris)', icon: FileText },
        { key: 'klinis', label: 'DPJP, SABU & Outcome', icon: Activity },
        {
            key: 'wa',
            label: 'Log WhatsApp',
            badge: String(waEntries.length),
            icon: MessageSquare,
        },
        {
            key: 'audit',
            label: 'Riwayat Penanganan',
            badge: String(detail.handlingHistory.length),
            icon: History,
        },
    ];

    function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        const idx = tabs.findIndex((t) => t.key === tab);
        if (idx === -1) return;
        if (e.key === 'ArrowRight') {
            e.preventDefault();
            setTab(tabs[(idx + 1) % tabs.length].key);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setTab(tabs[(idx - 1 + tabs.length) % tabs.length].key);
        } else if (e.key === 'Home') {
            e.preventDefault();
            setTab(tabs[0].key);
        } else if (e.key === 'End') {
            e.preventDefault();
            setTab(tabs[tabs.length - 1].key);
        }
    }

    const gradeShort = (
        PAGHBTB_ENVENOMATION_LABEL[detail.envenomationGrade] ??
        detail.envenomationGrade ??
        '-'
    ).split(' (')[0];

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

    const agentLabel = getPaghbtbAgentLabel(detail.agentType);
    const totalVials = detail.antivenomTotalVials ?? detail.antivenomVialCount;

    return (
        <div className="space-y-5">
            {detail.isSevereAlert && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[var(--pill-negative-ink)]"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden
                    />
                    <div className="space-y-0.5">
                        <p className="text-[13px] font-semibold">
                            Kasus Envenomasi Berat / Kritis —{' '}
                            {detail.guidance.headline}
                        </p>
                        {detail.guidance.rationale[0] && (
                            <p className="text-[12px] opacity-90">
                                {detail.guidance.rationale[0]}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* Unified 4-Column Clinical Vitals Ledger */}
            <dl className="surface grid grid-cols-1 divide-y divide-[var(--rule)] overflow-hidden rounded-[var(--radius-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                <div className="min-w-0 space-y-2 p-4 sm:border-r sm:border-b sm:border-[var(--rule)] lg:border-r-0 lg:border-b-0">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Penyebab &amp; Paparan
                    </dt>
                    <dd className="space-y-0.5">
                        <p
                            className="truncate text-[14px] font-semibold text-foreground"
                            title={agentLabel}
                        >
                            {agentLabel}
                        </p>
                        <p className="truncate text-[12px] text-muted-foreground">
                            {PAGHBTB_AGENT_CATEGORY_LABEL[
                                detail.agentCategory
                            ] ?? detail.agentCategory}
                        </p>
                        <p className="text-[11.5px] text-muted-foreground tabular-nums">
                            {PAGHBTB_MECHANISM_LABEL[
                                detail.exposureMechanism
                            ] ?? detail.exposureMechanism}{' '}
                            · {detail.biteCount}× paparan
                        </p>
                    </dd>
                </div>

                <div className="min-w-0 space-y-2 p-4 sm:border-b sm:border-[var(--rule)] lg:border-b-0">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Envenomasi &amp; Gejala
                    </dt>
                    <dd className="space-y-1.5">
                        <Badge
                            variant="outline"
                            className={cn(
                                'max-w-full truncate text-[11px] font-semibold',
                                getEnvenomationBadgeClass(
                                    detail.envenomationGrade,
                                ),
                            )}
                        >
                            {gradeShort}
                        </Badge>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                            {detail.symptomTags.length > 0
                                ? `${detail.symptomTags.length} gejala klinis tercatat`
                                : 'Belum ada gejala spesifik'}
                        </p>
                    </dd>
                </div>

                <div className="min-w-0 space-y-2 p-4 sm:border-r sm:border-[var(--rule)] lg:border-r-0">
                    <dt className="flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        <span>Anti Venom (SABU)</span>
                        {detail.antivenomGiven &&
                            detail.antivenomAdverseReaction && (
                                <span className="rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pill-negative-ink)]">
                                    KIPI
                                </span>
                            )}
                    </dt>
                    <dd className="space-y-0.5">
                        <p className="text-[14px] font-semibold text-foreground tabular-nums">
                            {detail.antivenomGiven
                                ? `SABU · ${totalVials ?? '?'} vial`
                                : 'Tanpa SABU'}
                        </p>
                        <p className="truncate text-[12px] text-muted-foreground">
                            {PAGHBTB_CARE_PLAN_LABEL[detail.carePlan] ??
                                detail.carePlan}
                            {detail.antivenomGiven && detail.antivenomRoute
                                ? ` · ${detail.antivenomRoute.replace('_', ' ')}`
                                : ''}
                        </p>
                        <p className="truncate text-[11.5px] font-medium text-[var(--accent)]">
                            {PAGHBTB_OUTCOME_LABEL[detail.patientOutcome] ??
                                detail.patientOutcome}
                        </p>
                    </dd>
                </div>

                <div className="min-w-0 space-y-2 p-4">
                    <dt className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                        Wilayah &amp; Penanggung Jawab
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
                            className="truncate text-[11.5px] text-muted-foreground"
                            title={detail.sourceFacilityName ?? undefined}
                        >
                            Pelapor: {detail.sourceFacilityName ?? '—'}
                        </p>
                    </dd>
                </div>
            </dl>

            {/* Clinical Underline Tabs (aligned above both columns) */}
            <div
                role="tablist"
                aria-label="Bagian detail kasus PAGHBTB"
                onKeyDown={handleTabKeyDown}
                className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
            >
                {tabs.map((t) => {
                    const Icon = t.icon;
                    const active = tab === t.key;
                    return (
                        <button
                            key={t.key}
                            role="tab"
                            type="button"
                            aria-selected={active}
                            tabIndex={active ? 0 : -1}
                            onClick={() => setTab(t.key)}
                            className={cn(
                                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-[border-color,color] duration-150 ease-[var(--ease-out)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 focus-visible:outline-none',
                                active
                                    ? 'border-[var(--accent)] font-semibold text-foreground'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Icon className="size-3.5" aria-hidden />
                            <span>{t.label}</span>
                            {t.badge && (
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums',
                                        active
                                            ? 'bg-[var(--active)] text-[var(--accent)]'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {t.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-4">
                    {tab === 'ringkasan' && (
                        <div className="space-y-4">
                            <PaghbtbSummaryTab detail={detail} />
                            <Panel
                                title="Lampiran Berkas PAGHBTB"
                                subtitle="Foto luka/gigitan, foto hewan atau tumbuhan penyebab, hasil lab, atau dokumen klinis SABU (PDF/JPG/PNG/WEBP)."
                                padded
                            >
                                <AttachmentDropzone
                                    paghbtbReportId={detail.id}
                                    readOnly={!canUploadAttachments}
                                    title="Unggah lampiran kasus PAGHBTB"
                                    subtitle="Foto luka/gigitan, hewan/tumbuhan penyebab, hasil lab, atau dokumen SABU"
                                />
                            </Panel>
                        </div>
                    )}
                    {tab === 'klinis' && <PaghbtbClinicalTab detail={detail} />}
                    {tab === 'wa' && (
                        <WaDispatchLog
                            reportId={detail.id}
                            entries={waEntries}
                            gatewayEnabled={gatewayEnabled}
                        />
                    )}
                    {tab === 'audit' && (
                        <CaseHandlingTimeline
                            entries={detail.handlingHistory}
                            subtitle="Kronologi pelaporan, disposisi Puskesmas, tatalaksana klinis/SABU, dan verifikasi kasus PAGHBTB"
                        />
                    )}
                </div>

                <PaghbtbWorkflowSidebar
                    detail={detail}
                    puskesmasOptions={puskesmasOptions}
                    kelurahanOptions={kelurahanOptions}
                />
            </div>
        </div>
    );
}
