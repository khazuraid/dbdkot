'use client';

import { AlertTriangle, CheckCircle2, ShieldAlert, Syringe } from 'lucide-react';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    type PaghbtbCarePlan,
    type PaghbtbClinicalGuidance,
    type PaghbtbEnvenomationGrade,
} from '@/lib/domain/paghbtb-labels';

export function PaghbtbFormSummary({
    patientName,
    agentType,
    envenomationGrade,
    carePlan,
    antivenomGiven,
    antivenomVialCount,
    hasTwoDistinctPhones,
    wilayahSummary,
    guidance,
    onJumpSection,
}: {
    patientName: string;
    agentType: string;
    envenomationGrade: PaghbtbEnvenomationGrade;
    carePlan: PaghbtbCarePlan;
    antivenomGiven: boolean;
    antivenomVialCount: string;
    hasTwoDistinctPhones: boolean;
    wilayahSummary: string;
    guidance: PaghbtbClinicalGuidance;
    onJumpSection?: (id: string) => void;
}) {
    return (
        <aside className="space-y-4 lg:sticky lg:top-6">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                    Ringkasan &amp; Panduan Klinis Kemenkes
                </h3>

                <div
                    className={
                        guidance.sabuIndicated
                            ? 'mt-3 rounded-[var(--radius-sm)] border border-[var(--negative)]/40 bg-[var(--pill-negative-bg)] p-3 text-[12px] text-[var(--pill-negative-ink)]'
                            : guidance.isSevere
                              ? 'mt-3 rounded-[var(--radius-sm)] border border-[var(--warning)]/40 bg-[var(--pill-warning-bg)] p-3 text-[12px] text-[var(--pill-warning-ink)]'
                              : 'mt-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)] p-3 text-[12px] text-[var(--ink-2)]'
                    }
                >
                    <div className="flex items-start gap-2 font-semibold">
                        {guidance.sabuIndicated ? (
                            <ShieldAlert
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden
                            />
                        ) : (
                            <AlertTriangle
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden
                            />
                        )}
                        <span>{guidance.headline}</span>
                    </div>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11.5px]">
                        {guidance.rationale.map((line, i) => (
                            <li key={i}>{line}</li>
                        ))}
                    </ul>
                </div>

                <dl className="mt-4 space-y-2.5 text-[12px]">
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Pasien</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {patientName.trim() || '—'}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Penyebab</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {getPaghbtbAgentLabel(agentType)}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Derajat Klinis</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {PAGHBTB_ENVENOMATION_LABEL[envenomationGrade].split(' (')[0]}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Rencana Rawat</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {PAGHBTB_CARE_PLAN_LABEL[carePlan]}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Anti Venom</dt>
                        <dd className="inline-flex items-center gap-1 font-medium text-[var(--ink)]">
                            <Syringe className="size-3" aria-hidden />
                            {antivenomGiven
                                ? `Ya (${antivenomVialCount || '?'} vial)`
                                : 'Tidak'}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Wilayah</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {wilayahSummary || 'Belum dipilih'}
                        </dd>
                    </div>
                </dl>

                <div className="mt-4 flex items-center gap-2 border-t border-[var(--border)] pt-3 text-[11.5px]">
                    <CheckCircle2
                        className={
                            hasTwoDistinctPhones
                                ? 'size-4 shrink-0 text-[var(--positive)]'
                                : 'size-4 shrink-0 text-[var(--ink-3)]'
                        }
                        aria-hidden
                    />
                    <span
                        className={
                            hasTwoDistinctPhones
                                ? 'text-[var(--positive)]'
                                : 'text-[var(--ink-3)]'
                        }
                    >
                        {hasTwoDistinctPhones
                            ? '2 nomor HP berbeda terpenuhi'
                            : 'Minimal 2 nomor HP berbeda wajib saat Kirim'}
                    </span>
                </div>

                {onJumpSection && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-3">
                        {(
                            [
                                ['sec-a', 'A. Identitas'],
                                ['sec-b', 'B. Kejadian'],
                                ['sec-c', 'C. Klinis & SABU'],
                            ] as const
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => onJumpSection(id)}
                                className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[11px] font-medium text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </aside>
    );
}
