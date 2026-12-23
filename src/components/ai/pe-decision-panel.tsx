'use client';

import { Sparkles, Wand2 } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { evaluatePeDecision } from '@/lib/ai/pe-decision-assistant';

/**
 * 100% browser-side PE / Fogging Decision Assistant (Kemenkes RI rules).
 */
export function PeDecisionPanel({
    abj,
    houseIndex,
    containerIndex,
    breteauIndex,
    otherFeverCasesCount,
    housesInspected,
    kelurahan,
    onInsertDraft,
}: {
    abj: number;
    houseIndex: number;
    containerIndex: number;
    breteauIndex: number;
    otherFeverCasesCount: number;
    housesInspected: number;
    kelurahan?: string | null;
    onInsertDraft: (draft: {
        conclusion: string;
        recommendation: string;
        foggingRecommended: boolean;
    }) => void;
}) {
    const advice = useMemo(
        () =>
            evaluatePeDecision({
                abj,
                houseIndex,
                containerIndex,
                breteauIndex,
                otherFeverCasesCount,
                housesInspected,
                kelurahan,
            }),
        [
            abj,
            houseIndex,
            containerIndex,
            breteauIndex,
            otherFeverCasesCount,
            housesInspected,
            kelurahan,
        ],
    );

    const isFogging = advice.decision === 'FOGGING_FOKUS_2_SIKLUS';

    return (
        <div
            className={`space-y-2.5 rounded-[var(--radius-card)] border p-4 text-[12.5px] ${
                isFogging
                    ? 'border-[#fde68a] bg-[#fffbeb] dark:border-[#92400e] dark:bg-[#451a03]/30'
                    : 'border-[#a7f3d0] bg-[#ecfdf5] dark:border-[#065f46] dark:bg-[#022c22]/40'
            }`}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                    <Sparkles className="size-4 text-[var(--accent)]" />
                    <span>
                        Asisten Keputusan PE AI:{' '}
                        {isFogging
                            ? 'Rekomendasi Fogging Fokus 2 Siklus'
                            : 'Fokus PSN 3M Plus & Abatisasi'}
                    </span>
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--muted)]">
                        Keyakinan {advice.confidenceLabel}
                    </span>
                </div>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                        onInsertDraft({
                            conclusion: advice.conclusionDraft,
                            recommendation: advice.recommendationDraft,
                            foggingRecommended: isFogging,
                        })
                    }
                    className="gap-1.5 bg-[var(--surface)]"
                >
                    <Wand2 className="size-3.5" />
                    Sisipkan Draf Kesimpulan &amp; Rekomendasi
                </Button>
            </div>
            <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-[var(--muted)]">
                {advice.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                ))}
            </ul>
        </div>
    );
}
