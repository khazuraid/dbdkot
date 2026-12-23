'use client';

import {
    AlertTriangle,
    Compass,
    CopyCheck,
    MapPin,
    ShieldAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { TriageResponse } from '@/lib/ai/types';

/**
 * Debounced server-assisted Smart Triage Banner (< 30 ms).
 * Shows Clinical Warning Signs badges, masked cross-facility duplicate warnings,
 * GPS/Reverse-Polygon corrections, and Auto-Routing recommendations.
 */
export function SmartTriageBanner({
    module,
    values,
    excludeReportId,
    onApplyCoordinates,
    onApplyRouting,
    className,
}: {
    module: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';
    values: Record<string, unknown>;
    excludeReportId?: string;
    onApplyCoordinates?: (lat: number, lng: number) => void;
    onApplyRouting?: (kelurahan: string, kecamatan: string | null) => void;
    className?: string;
}) {
    const [result, setResult] = useState<TriageResponse | null>(null);

    const payloadKey = JSON.stringify({
        mod: module,
        nik: values.patientNik,
        name: values.patientName,
        kel: values.kelurahan,
        lat: values.latitude,
        lng: values.longitude,
        caseType: values.caseType,
        plt: values.plateletCount,
        hct: values.hematocrit,
        bleed: values.bleeding,
        shock: values.shock,
        exp: values.exposureCategory,
        var: values.varGiven,
        sar: values.sarGiven,
        env: values.envenomationGrade,
        av: values.antivenomGiven,
        jau: values.symJaundice,
        ren: values.symRenalFailure,
        anu: values.symAnuriaAlogoria,
        cb: values.symCoughBlood,
    });

    useEffect(() => {
        const timer = setTimeout(async () => {
            try {
                const res = await fetch('/api/ai/triage', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'EVALUATE',
                        module,
                        excludeReportId,
                        values,
                    }),
                });
                if (!res.ok) return;
                const data = (await res.json()) as TriageResponse;
                if (data.ok) setResult(data);
            } catch {
                // Non-blocking: silently ignore transient failures
            }
        }, 550);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [payloadKey, module, excludeReportId]);

    if (!result) return null;

    const hasDup = result.duplicates.length > 0;
    const hasClinical =
        result.clinical.badges.length > 0 ||
        result.clinical.findings.length > 0;
    const hasCoordIssue =
        result.coordinate !== null && !result.coordinate.isValid;
    const hasRouting =
        result.autoRouting !== null &&
        typeof values.kelurahan === 'string' &&
        values.kelurahan.trim().toLowerCase() !==
            result.autoRouting.kelurahan.trim().toLowerCase();

    if (!hasDup && !hasClinical && !hasCoordIssue && !hasRouting) {
        return null;
    }

    return (
        <div className={className}>
            <div className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-[12.5px]">
                {hasClinical && (
                    <div className="rounded-[var(--radius-sm)] border border-[#fecdd3] bg-[#fff1f2] p-2.5 text-[#9f1239] dark:border-[#9f1239] dark:bg-[#4c0519]/30 dark:text-[#fda4af]">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                            <ShieldAlert className="size-4" />
                            <span>Tanda Bahaya Klinis:</span>
                            {result.clinical.badges.map((b) => (
                                <span
                                    key={b}
                                    className="rounded-full bg-[#e11d48] px-2 py-0.5 text-[10.5px] font-semibold text-white"
                                >
                                    {b}
                                </span>
                            ))}
                        </div>
                        {result.clinical.findings.map((f) => (
                            <p key={f.code} className="mt-1 text-[12px]">
                                • {f.message} {f.recommendation}
                            </p>
                        ))}
                    </div>
                )}

                {hasDup && (
                    <div className="rounded-[var(--radius-sm)] border border-[#fde68a] bg-[#fffbeb] p-2.5 text-[#92400e] dark:border-[#92400e] dark:bg-[#451a03]/30 dark:text-[#fcd34d]">
                        <p className="flex items-center gap-1.5 font-semibold">
                            <CopyCheck className="size-4" />
                            Potensi Duplikat Kasus ({result.duplicates.length}):
                        </p>
                        <ul className="mt-1 space-y-0.5 text-[12px]">
                            {result.duplicates.map((d, i) => (
                                <li key={i}>
                                    • {d.reportNumberMasked}{' '}
                                    {d.isCrossFacility
                                        ? '(lintas faskes — disamarkan UU PDP)'
                                        : '(faskes yang sama)'}{' '}
                                    · kemiripan {Math.round(d.similarityScore * 100)}%
                                    {d.admissionDate ? ` · ${d.admissionDate}` : ''}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {hasCoordIssue && result.coordinate && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[#bae6fd] bg-[#f0f9ff] p-2.5 text-[#075985] dark:border-[#075985] dark:bg-[#082f49]/40 dark:text-[#7dd3fc]">
                        <div className="flex items-start gap-2">
                            <MapPin className="mt-0.5 size-4 shrink-0" />
                            <span>{result.coordinate.message}</span>
                        </div>
                        {result.coordinate.autoFixLat !== undefined &&
                            result.coordinate.autoFixLng !== undefined &&
                            onApplyCoordinates && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                        onApplyCoordinates(
                                            result.coordinate!.autoFixLat!,
                                            result.coordinate!.autoFixLng!,
                                        )
                                    }
                                >
                                    {result.coordinate.autoFixLabel ??
                                        'Perbaiki GPS'}
                                </Button>
                            )}
                    </div>
                )}

                {hasRouting && result.autoRouting && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--accent)]/30 bg-[var(--active)] p-2.5 text-[var(--text)]">
                        <div className="flex items-start gap-2">
                            <Compass className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
                            <div>
                                <p className="font-medium">
                                    Saran Auto-Routing: Kel.{' '}
                                    {result.autoRouting.kelurahan}
                                    {result.autoRouting.puskesmasName
                                        ? ` (${result.autoRouting.puskesmasName})`
                                        : ''}{' '}
                                    — keyakinan{' '}
                                    {result.autoRouting.confidencePercent}%
                                </p>
                                <p className="text-[11.5px] text-[var(--muted)]">
                                    {result.autoRouting.reasons.join(' · ')}
                                </p>
                            </div>
                        </div>
                        {onApplyRouting && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() =>
                                    onApplyRouting(
                                        result.autoRouting!.kelurahan,
                                        result.autoRouting!.kecamatan,
                                    )
                                }
                            >
                                Terapkan Wilayah
                            </Button>
                        )}
                    </div>
                )}

                <p className="flex items-center gap-1 text-[10.5px] text-[var(--faint)]">
                    <AlertTriangle className="size-3" />
                    Smart Triage lokal ({result.durationMs} ms) — bersifat non-blocking &amp; 0 kebocoran PII lintas faskes.
                </p>
            </div>
        </div>
    );
}
