'use client';

import { AlertOctagon, AlertTriangle, ShieldCheck, Wand2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
    evaluateInputErrors,
    type InputErrorGuardModule,
} from '@/lib/ai/input-error-guard';
import type { InputErrorAutoFix, InputErrorFinding } from '@/lib/ai/types';

/**
 * 100% browser-side real-time input error guard (< 5 ms, 0 MB server RAM).
 * Provides 1-click autofix buttons and an optional Soft-Block override modal
 * whose reason (zero PII) is recorded into `audit_logs`.
 */
export function InputErrorBanner({
    module,
    values,
    kelurahanOptions,
    onApplyFix,
    onOverrideApproved,
    entityId,
    className,
}: {
    module: InputErrorGuardModule;
    values: Record<string, unknown>;
    kelurahanOptions?: ReadonlyArray<{
        name: string;
        kecamatan: string;
        kota?: string | null;
        rtCountsByRw?: number[] | null;
    }>;
    onApplyFix?: (fix: InputErrorAutoFix) => void;
    onOverrideApproved?: () => void;
    entityId?: string;
    className?: string;
}) {
    const [overrideOpen, setOverrideOpen] = useState(false);
    const [overrideReason, setOverrideReason] = useState('');
    const [overrideSaved, setOverrideSaved] = useState(false);
    const [submittingOverride, setSubmittingOverride] = useState(false);

    const findings: InputErrorFinding[] = useMemo(
        () =>
            evaluateInputErrors({
                module,
                values,
                kelurahanOptions,
            }),
        [module, values, kelurahanOptions],
    );

    if (findings.length === 0) return null;

    const criticals = findings.filter((f) => f.severity === 'CRITICAL_ERROR');
    const warnings = findings.filter((f) => f.severity === 'WARNING');

    const handleLogOverride = async () => {
        if (overrideReason.trim().length < 5) {
            toast.error('Mohon isi alasan override minimal 5 karakter.');
            return;
        }
        setSubmittingOverride(true);
        try {
            const res = await fetch('/api/ai/triage', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'LOG_OVERRIDE',
                    module,
                    entityId,
                    errorCodes: criticals.map((c) => c.code),
                    fields: criticals.map((c) => c.field),
                    reason: overrideReason.trim(),
                }),
            });
            if (!res.ok) {
                toast.error('Gagal mencatat alasan override.');
                return;
            }
            setOverrideSaved(true);
            setOverrideOpen(false);
            toast.success('Alasan override dicatat ke Audit Log (tanpa PII).');
            onOverrideApproved?.();
        } catch {
            toast.error('Koneksi gagal saat menyimpan override.');
        } finally {
            setSubmittingOverride(false);
        }
    };

    return (
        <div className={className}>
            <div
                className={`space-y-2.5 rounded-[var(--radius-card)] border p-3.5 text-[12.5px] ${
                    criticals.length > 0 && !overrideSaved
                        ? 'border-[#fecdd3] bg-[#fff1f2] dark:border-[#9f1239] dark:bg-[#4c0519]/30'
                        : 'border-[#fde68a] bg-[#fffbeb] dark:border-[#92400e] dark:bg-[#451a03]/30'
                }`}
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                        {criticals.length > 0 && !overrideSaved ? (
                            <AlertOctagon className="size-4 text-[#e11d48]" />
                        ) : (
                            <AlertTriangle className="size-4 text-[#d97706]" />
                        )}
                        <span>
                            Penjaga Kesalahan Input AI:{' '}
                            {criticals.length > 0
                                ? `${criticals.length} kritis`
                                : ''}
                            {criticals.length > 0 && warnings.length > 0
                                ? ', '
                                : ''}
                            {warnings.length > 0
                                ? `${warnings.length} peringatan`
                                : ''}
                        </span>
                    </div>
                    {criticals.length > 0 && !overrideSaved && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setOverrideOpen((v) => !v)}
                        >
                            Tetap Simpan dengan Alasan
                        </Button>
                    )}
                    {overrideSaved && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-medium text-[#065f46]">
                            <ShieldCheck className="size-3" />
                            Override tercatat
                        </span>
                    )}
                </div>

                <ul className="space-y-1.5">
                    {findings.map((f, idx) => (
                        <li
                            key={`${f.code}-${f.field}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)]/80 px-2.5 py-2"
                        >
                            <div className="min-w-0">
                                <p className="font-medium text-[var(--text)]">
                                    <span
                                        className={`mr-1.5 font-mono text-[10px] font-semibold ${
                                            f.severity === 'CRITICAL_ERROR'
                                                ? 'text-[#e11d48]'
                                                : 'text-[#d97706]'
                                        }`}
                                    >
                                        [{f.severity === 'CRITICAL_ERROR' ? 'KRITIS' : 'PERINGATAN'}]
                                    </span>
                                    {f.message}
                                </p>
                                <p className="text-[11.5px] text-[var(--muted)]">
                                    {f.suggestion}
                                </p>
                            </div>
                            {f.autoFix && onApplyFix && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onApplyFix(f.autoFix!)}
                                    className="shrink-0 gap-1 border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--active)]"
                                >
                                    <Wand2 className="size-3" />
                                    {f.autoFix.label}
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>

                {overrideOpen && (
                    <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-3">
                        <p className="text-[12px] font-medium text-[var(--text)]">
                            Alasan override (disimpan ke Audit Log tanpa NIK/nama pasien):
                        </p>
                        <Textarea
                            rows={2}
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Contoh: Kondisi darurat klinis / nilai lab terkonfirmasi ulang oleh dokter."
                        />
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setOverrideOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={submittingOverride}
                                onClick={handleLogOverride}
                            >
                                {submittingOverride
                                    ? 'Menyimpan…'
                                    : 'Konfirmasi Override'}
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
