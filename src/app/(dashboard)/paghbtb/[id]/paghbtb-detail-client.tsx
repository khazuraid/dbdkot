'use client';

import { useState } from 'react';
import {
    Activity,
    AlertTriangle,
    FileText,
    History,
    MessageSquare,
} from 'lucide-react';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { CaseHandlingTimeline } from '@/components/reports/case-handling-timeline';
import {
    WaDispatchLog,
    type WaDispatchLogEntry,
} from '@/components/reports/wa-dispatch-log';
import { Panel } from '@/components/shell/page';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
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

export function PaghbtbDetailClient({
    detail,
    puskesmasOptions,
    gatewayEnabled,
    canUploadAttachments = false,
}: {
    detail: PaghbtbReportDetail;
    puskesmasOptions: Array<{ id: string; name: string }>;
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

    const tabs: Array<{ key: TabKey; label: string; icon: typeof FileText }> = [
        { key: 'ringkasan', label: 'Formulir (15 Baris)', icon: FileText },
        { key: 'klinis', label: 'DPJP, SABU & Outcome', icon: Activity },
        {
            key: 'wa',
            label: `Log WhatsApp (${waEntries.length})`,
            icon: MessageSquare,
        },
        {
            key: 'audit',
            label: `Riwayat Penanganan (${detail.handlingHistory.length})`,
            icon: History,
        },
    ];

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
                {detail.isSevereAlert && (
                    <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--negative)]/40 bg-[var(--pill-negative-bg)] px-4 py-3 text-[12.5px] text-[var(--pill-negative-ink)]">
                        <AlertTriangle
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden
                        />
                        <div>
                            <p className="font-semibold">
                                Kasus Envenomasi Berat / Kritis —{' '}
                                {detail.guidance.headline}
                            </p>
                            {detail.guidance.rationale[0] && (
                                <p className="mt-0.5 text-[12px]">
                                    {detail.guidance.rationale[0]}
                                </p>
                            )}
                        </div>
                    </div>
                )}

                <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2">
                    {tabs.map((t) => {
                        const Icon = t.icon;
                        const active = tab === t.key;
                        return (
                            <button
                                key={t.key}
                                type="button"
                                onClick={() => setTab(t.key)}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                                    active
                                        ? 'bg-[var(--accent)] text-white'
                                        : 'bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]',
                                )}
                            >
                                <Icon className="size-3.5" aria-hidden />
                                {t.label}
                            </button>
                        );
                    })}
                </div>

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
            />
        </div>
    );
}
