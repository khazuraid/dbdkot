import {
    AlertTriangle,
    ArrowRight,
    Clock,
    GitBranch,
    Radar,
    Syringe,
    Wrench,
} from 'lucide-react';
import Link from 'next/link';
import type {
    ModuleAiWarningSummary,
    ModuleRowWarning,
    ModuleRowWarningKind,
} from '@/lib/ai/module-warnings';
import type { AiAlertSeverity } from '@/lib/ai/types';
import { cn } from '@/lib/utils';

function warningToneClass(severity: AiAlertSeverity): string {
    if (severity === 'CRITICAL') {
        return 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]';
    }
    if (severity === 'HIGH') {
        return 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]';
    }
    return 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';
}

function WarningIcon({
    kind,
    className,
}: {
    kind: ModuleRowWarningKind;
    className?: string;
}) {
    switch (kind) {
        case 'INPUT_ERROR':
            return <Wrench className={className} aria-hidden />;
        case 'SLA_RISK':
            return <Clock className={className} aria-hidden />;
        case 'VAR_DROPOUT':
            return <Syringe className={className} aria-hidden />;
        case 'AUTO_ROUTING':
            return <GitBranch className={className} aria-hidden />;
        case 'CLUSTER':
            return <Radar className={className} aria-hidden />;
    }
}

/**
 * Compact inline AI warning pills shown directly inside table rows that have
 * active findings. Renders `null` for clean rows (zero visual noise).
 */
export function RowAiWarningBadges({
    warnings,
    className,
}: {
    warnings?: readonly ModuleRowWarning[];
    className?: string;
}) {
    if (!warnings || warnings.length === 0) return null;

    const shown = warnings.slice(0, 2);
    const extraCount = warnings.length - shown.length;

    return (
        <div className={cn('flex flex-wrap items-center gap-1', className)}>
            {shown.map((w, idx) => (
                <Link
                    key={`${w.kind}-${idx}`}
                    href={w.href}
                    title={w.detail}
                    className={cn(
                        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-none font-semibold whitespace-nowrap transition hover:opacity-85',
                        warningToneClass(w.severity),
                    )}
                >
                    <WarningIcon kind={w.kind} className="size-2.5 shrink-0" />
                    <span>{w.label}</span>
                </Link>
            ))}
            {extraCount > 0 && (
                <span
                    title={warnings
                        .slice(2)
                        .map((w) => `${w.label}: ${w.detail}`)
                        .join(' · ')}
                    className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-[var(--muted)] tabular-nums"
                >
                    +{extraCount}
                </span>
            )}
        </div>
    );
}

/**
 * Compact AI alert strip displayed above a module table only when the actor's
 * scoped snapshot has active findings for that module.
 */
export function ModuleAiWarningBanner({
    summary,
    moduleLabel,
    className,
}: {
    summary: ModuleAiWarningSummary;
    moduleLabel: string;
    className?: string;
}) {
    if (
        summary.totalAffectedCases === 0 &&
        summary.clusterCount === 0 &&
        summary.topItems.length === 0
    ) {
        return null;
    }

    const parts: string[] = [];
    if (summary.inputErrorCount > 0) {
        parts.push(`${summary.inputErrorCount} salah input`);
    }
    if (summary.slaRiskCount > 0) {
        parts.push(`${summary.slaRiskCount} risiko SLA`);
    }
    if (summary.varDropoutCount > 0) {
        parts.push(`${summary.varDropoutCount} risiko putus VAR`);
    }
    if (summary.autoRoutingCount > 0) {
        parts.push(`${summary.autoRoutingCount} saran routing`);
    }
    if (summary.clusterCount > 0) {
        parts.push(`${summary.clusterCount} klaster aktif`);
    }

    return (
        <div
            className={cn(
                'flex flex-col gap-2.5 rounded-[var(--radius-card)] border px-4 py-3',
                summary.hasCritical
                    ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)]/70'
                    : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)]/70',
                className,
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <AlertTriangle
                        className={cn(
                            'size-4 shrink-0',
                            summary.hasCritical
                                ? 'text-[var(--negative)]'
                                : 'text-[var(--warning)]',
                        )}
                        aria-hidden
                    />
                    <span className="font-semibold text-[var(--text)]">
                        Radar AI {moduleLabel}:
                    </span>
                    <span className="text-[var(--text)]/85 tabular-nums">
                        {summary.totalAffectedCases > 0
                            ? `${summary.totalAffectedCases} kasus perlu perhatian`
                            : 'Peringatan aktif'}
                        {parts.length > 0 ? ` (${parts.join(' · ')})` : ''}
                    </span>
                </div>
                <Link
                    href={
                        summary.inputErrorCount > 0
                            ? '/radar-ai?tab=koreksi'
                            : '/radar-ai'
                    }
                    className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                >
                    Buka Radar AI
                    <ArrowRight className="size-3" aria-hidden />
                </Link>
            </div>

            {summary.topItems.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {summary.topItems.map((item) => (
                        <Link
                            key={`${item.id}-${item.kind}`}
                            href={item.href}
                            title={item.detail}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] shadow-xs transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                            <WarningIcon
                                kind={item.kind}
                                className="size-3 shrink-0 text-[var(--muted)]"
                            />
                            <span className="font-mono font-semibold tabular-nums">
                                {item.reportNumber}
                            </span>
                            <span className="text-[var(--muted)]">
                                · {item.label}
                            </span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}
