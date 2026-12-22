'use client';

import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export function PaghbtbFormSection({
    id,
    title,
    hint,
    children,
}: {
    id?: string;
    title: string;
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <section
            id={id}
            className="scroll-mt-4 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]"
        >
            <header className="border-b border-[var(--border)] bg-[var(--raised)]/60 px-5 py-3">
                <h2 className="text-[14px] font-semibold text-[var(--ink)]">
                    {title}
                </h2>
                {hint && (
                    <p className="mt-0.5 text-[12px] text-[var(--ink-3)]">
                        {hint}
                    </p>
                )}
            </header>
            <div className="space-y-4 p-5">{children}</div>
        </section>
    );
}

export function PaghbtbFormRow({
    label,
    htmlFor,
    required = false,
    hint,
    error,
    children,
    className,
}: {
    label: string;
    htmlFor?: string;
    required?: boolean;
    hint?: string;
    error?: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={cn('min-w-0 space-y-1.5', className)}>
            <Label
                htmlFor={htmlFor}
                className="text-[12.5px] font-medium text-[var(--ink)]"
            >
                {label}
                {required && (
                    <span className="ml-1 text-[var(--negative)]">*</span>
                )}
            </Label>
            {children}
            {hint && !error && (
                <p className="text-[11.5px] text-[var(--ink-3)]">{hint}</p>
            )}
            {error && (
                <p
                    role="alert"
                    className="text-[11.5px] font-medium text-[var(--negative)]"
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
                'max-w-full rounded-full border px-3 py-1 text-left text-[12px] leading-snug font-medium whitespace-normal transition-colors',
                checked
                    ? danger
                        ? 'border-[var(--negative)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                        : 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)]',
            )}
        >
            {label}
        </button>
    );
}
