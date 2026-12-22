'use client';

import { Lock } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export const NATIVE_SELECT_CLS =
    'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-base text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:bg-[var(--raised)]/60 disabled:text-muted-foreground sm:text-[13.5px]';

export const READONLY_INPUT_CLS =
    'cursor-default bg-[var(--raised)]/70 text-muted-foreground focus-visible:border-[var(--control)] focus-visible:ring-[var(--control)]/30';

export function PaghbtbSubBlockHeader({
    title,
    aside,
    className,
}: {
    title: string;
    aside?: React.ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-5',
                className,
            )}
        >
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {title}
            </h3>
            {aside}
        </div>
    );
}

export function PaghbtbFormSection({
    id,
    title,
    hint,
    icon,
    aside,
    children,
}: {
    id?: string;
    title: string;
    hint?: string;
    icon?: React.ReactNode;
    aside?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <section
            id={id}
            className="scroll-mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-2xs"
        >
            <header className="flex items-start gap-2.5 border-b border-[var(--rule)] bg-[var(--raised)]/50 px-4 py-3">
                {icon && (
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                        {icon}
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <h2 className="text-[14px] leading-snug font-semibold text-foreground">
                        {title}
                    </h2>
                    {hint && (
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                            {hint}
                        </p>
                    )}
                </div>
                {aside && <div className="shrink-0">{aside}</div>}
            </header>
            <div className="space-y-4 p-4 md:p-5">{children}</div>
        </section>
    );
}

export function PaghbtbFormRow({
    label,
    htmlFor,
    required = false,
    locked = false,
    badge,
    hint,
    hintId,
    error,
    errorId,
    children,
    className,
}: {
    label: string;
    htmlFor?: string;
    required?: boolean;
    locked?: boolean;
    badge?: React.ReactNode;
    hint?: string;
    hintId?: string;
    error?: string;
    errorId?: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('min-w-0 space-y-1.5', className)}>
            <div className="flex min-h-5 items-center justify-between gap-2">
                <Label
                    htmlFor={htmlFor}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-foreground"
                >
                    <span>
                        {label}
                        {required && (
                            <span
                                className="ml-0.5 text-[var(--negative)]"
                                aria-hidden="true"
                            >
                                *
                            </span>
                        )}
                    </span>
                    {locked && (
                        <Lock
                            className="size-3 shrink-0 text-muted-foreground"
                            aria-hidden
                        />
                    )}
                </Label>
                {badge}
            </div>
            {hint && (
                <p
                    id={hintId}
                    className="text-[11.5px] leading-snug text-muted-foreground"
                >
                    {hint}
                </p>
            )}
            {children}
            {error && (
                <p
                    id={errorId}
                    role="alert"
                    className="text-[12px] leading-snug font-medium text-[var(--negative)]"
                >
                    {error}
                </p>
            )}
        </div>
    );
}

export function PaghbtbTogglePill({
    checked,
    onToggle,
    label,
    danger = false,
}: {
    checked: boolean;
    onToggle: () => void;
    label: string;
    danger?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-pressed={checked}
            className={cn(
                'min-h-[34px] max-w-full cursor-pointer rounded-full border px-3 py-1 text-left text-[12px] leading-snug font-medium whitespace-normal transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none',
                checked
                    ? danger
                        ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                        : 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
            )}
        >
            {label}
        </button>
    );
}
