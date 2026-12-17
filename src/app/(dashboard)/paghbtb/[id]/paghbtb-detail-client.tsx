'use client';

import { useState } from 'react';
import {
    Activity,
    AlertTriangle,
    FileText,
    History,
    MessageSquare,
} from 'lucide-react';
import {
    WaDispatchLog,
    type WaDispatchLogEntry,
} from '@/components/reports/wa-dispatch-log';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { cn } from '@/lib/utils';
import { PaghbtbClinicalTab } from './paghbtb-clinical-tab';
import { PaghbtbSummaryTab } from './paghbtb-summary-tab';
import { PaghbtbWorkflowSidebar } from './paghbtb-workflow-sidebar';

type TabKey = 'ringkasan' | 'klinis' | 'wa' | 'audit';

function formatAuditTime(d: Date): string {
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d);
}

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
}: {
    detail: PaghbtbReportDetail;
    puskesmasOptions: Array<{ id: string; name: string }>;
    gatewayEnabled: boolean;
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
            label: `Riwayat Audit (${detail.auditTrail.length})`,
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

                {tab === 'ringkasan' && <PaghbtbSummaryTab detail={detail} />}
                {tab === 'klinis' && <PaghbtbClinicalTab detail={detail} />}
                {tab === 'wa' && (
                    <WaDispatchLog
                        reportId={detail.id}
                        entries={waEntries}
                        gatewayEnabled={gatewayEnabled}
                    />
                )}
                {tab === 'audit' && (
                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4">
                        <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                            Jejak Audit Perubahan
                        </h3>
                        {detail.auditTrail.length === 0 ? (
                            <p className="mt-2 text-[12px] text-[var(--ink-3)]">
                                Belum ada catatan audit.
                            </p>
                        ) : (
                            <ul className="mt-3 divide-y divide-[var(--border)] text-[12px]">
                                {detail.auditTrail.map((a) => (
                                    <li key={a.id} className="py-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-medium text-[var(--ink)]">
                                                {a.action} ·{' '}
                                                {a.actorName ?? 'Sistem'} (
                                                {a.actorRole ?? '-'})
                                            </span>
                                            <span className="text-[11.5px] text-[var(--ink-3)]">
                                                {formatAuditTime(a.createdAt)}
                                            </span>
                                        </div>
                                        {Boolean(a.changes) && (
                                            <pre className="mt-1 overflow-x-auto rounded bg-[var(--raised)] p-2 text-[11px] text-[var(--ink-2)]">
                                                {JSON.stringify(
                                                    a.changes,
                                                    null,
                                                    2,
                                                )}
                                            </pre>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </div>

            <PaghbtbWorkflowSidebar
                detail={detail}
                puskesmasOptions={puskesmasOptions}
            />
        </div>
    );
}
