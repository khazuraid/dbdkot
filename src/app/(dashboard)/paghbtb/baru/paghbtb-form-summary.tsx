'use client';

import {
    AlertTriangle,
    CheckCircle2,
    Circle,
    ShieldAlert,
    Syringe,
} from 'lucide-react';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    type PaghbtbCarePlan,
    type PaghbtbClinicalGuidance,
    type PaghbtbEnvenomationGrade,
} from '@/lib/domain/paghbtb-labels';
import { cn } from '@/lib/utils';

export type PaghbtbChecklistItem = {
    key: string;
    label: string;
    done: boolean;
    sectionId: string;
    optional?: boolean;
};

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
    checklist = [],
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
    checklist?: readonly PaghbtbChecklistItem[];
    onJumpSection?: (id: string) => void;
}) {
    const requiredItems = checklist.filter((i) => !i.optional);
    const completed = requiredItems.filter((i) => i.done).length;
    const total = requiredItems.length;
    const pct = total === 0 ? 100 : Math.round((completed / total) * 100);

    const badgeText = guidance.sabuIndicated
        ? 'Indikasi SABU'
        : guidance.isSevere
          ? 'Berat'
          : 'Observasi';
    const badgeCls = guidance.sabuIndicated
        ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
        : guidance.isSevere
          ? 'bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
          : 'bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';

    return (
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <div className="surface overflow-hidden">
                <div className="border-b border-[var(--rule)] px-4 py-3">
                    <h2 className="text-[length:var(--fs-section)] leading-snug font-medium text-foreground">
                        Ringkasan &amp; Kelengkapan
                    </h2>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        Panduan klinis Kemenkes &amp; pratinjau cepat
                    </p>
                </div>

                <div className="space-y-4 p-4">
                    <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--ground)]/70 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                                {getPaghbtbAgentLabel(agentType)}
                            </span>
                            <span
                                className={cn(
                                    'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                    badgeCls,
                                )}
                            >
                                {badgeText}
                            </span>
                        </div>
                        <p className="truncate text-[13.5px] font-semibold text-foreground">
                            {patientName.trim() || 'Nama pasien belum diisi'}
                        </p>
                        <p className="truncate text-[11.5px] text-muted-foreground">
                            {wilayahSummary || 'Wilayah domisili belum dipilih'}
                        </p>
                    </div>

                    {checklist.length > 0 && (
                        <>
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[12px]">
                                    <span className="font-medium text-foreground">
                                        Kelengkapan Data Wajib
                                    </span>
                                    <span className="font-mono font-semibold text-[var(--accent)] tabular-nums">
                                        {pct}%
                                    </span>
                                </div>
                                <div
                                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]"
                                    role="progressbar"
                                    aria-valuenow={pct}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-label="Kelengkapan data wajib"
                                >
                                    <div
                                        className={cn(
                                            'h-full transition-all duration-300',
                                            pct === 100
                                                ? 'bg-[var(--positive)]'
                                                : 'bg-[var(--accent)]',
                                        )}
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                            </div>

                            <ul className="space-y-1.5">
                                {checklist.map((item) => (
                                    <li key={item.key}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onJumpSection?.(item.sectionId)
                                            }
                                            className={cn(
                                                'flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] transition-colors hover:bg-[var(--raised)]',
                                                item.done
                                                    ? 'text-foreground'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            {item.done ? (
                                                <CheckCircle2
                                                    className="size-3.5 shrink-0 text-[var(--positive)]"
                                                    aria-hidden
                                                />
                                            ) : (
                                                <Circle
                                                    className="size-3.5 shrink-0 text-muted-foreground/45"
                                                    aria-hidden
                                                />
                                            )}
                                            <span className="min-w-0 flex-1 truncate">
                                                {item.label}
                                            </span>
                                            {item.optional && (
                                                <span className="shrink-0 text-[10.5px] font-normal text-muted-foreground">
                                                    Opsional
                                                </span>
                                            )}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}

                    <dl className="space-y-2 border-t border-[var(--rule)] pt-3 text-[12px]">
                        <div className="flex justify-between gap-2">
                            <dt className="text-muted-foreground">
                                Derajat Klinis
                            </dt>
                            <dd className="text-right font-medium text-foreground">
                                {
                                    (
                                        PAGHBTB_ENVENOMATION_LABEL[
                                            envenomationGrade
                                        ] ??
                                        envenomationGrade ??
                                        '-'
                                    ).split(' (')[0]
                                }
                            </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                            <dt className="text-muted-foreground">
                                Rencana Rawat
                            </dt>
                            <dd className="text-right font-medium text-foreground">
                                {PAGHBTB_CARE_PLAN_LABEL[carePlan]}
                            </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                            <dt className="text-muted-foreground">
                                Anti Venom
                            </dt>
                            <dd className="inline-flex items-center gap-1 font-medium text-foreground">
                                <Syringe className="size-3" aria-hidden />
                                {antivenomGiven
                                    ? `Ya (${antivenomVialCount || '?'} vial)`
                                    : 'Tidak'}
                            </dd>
                        </div>
                    </dl>

                    <div className="flex items-center gap-2 border-t border-[var(--rule)] pt-3 text-[11.5px]">
                        <CheckCircle2
                            className={cn(
                                'size-4 shrink-0',
                                hasTwoDistinctPhones
                                    ? 'text-[var(--positive)]'
                                    : 'text-muted-foreground/60',
                            )}
                            aria-hidden
                        />
                        <span
                            className={
                                hasTwoDistinctPhones
                                    ? 'font-medium text-[var(--positive)]'
                                    : 'text-muted-foreground'
                            }
                        >
                            {hasTwoDistinctPhones
                                ? '2 nomor HP berbeda terpenuhi'
                                : 'Minimal 2 nomor HP berbeda wajib saat Kirim'}
                        </span>
                    </div>

                    <div
                        className={cn(
                            'rounded-lg border p-3 text-[12px]',
                            guidance.sabuIndicated
                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                : guidance.isSevere
                                  ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                  : 'border-[var(--border)] bg-[var(--raised)]/60 text-muted-foreground',
                        )}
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
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-[11.5px] leading-relaxed">
                            {guidance.rationale.map((line, i) => (
                                <li key={i}>{line}</li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </aside>
    );
}
