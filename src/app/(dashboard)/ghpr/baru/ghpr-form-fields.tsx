import type React from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export const SELECT_CLS =
    'h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px] text-foreground transition-colors focus:border-[var(--accent)] focus:outline-none';

export function SectionHeading({
    icon,
    title,
}: {
    icon: React.ReactNode;
    title: string;
}) {
    return (
        <span className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                {icon}
            </span>
            <span>{title}</span>
        </span>
    );
}

export function FormField({
    label,
    htmlFor,
    required,
    hint,
    error,
    className,
    children,
}: {
    label: string;
    htmlFor?: string;
    required?: boolean;
    hint?: string;
    error?: string;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <div className={cn('space-y-1.5', className)}>
            <Label htmlFor={htmlFor} className="text-[12.5px] font-medium">
                {label}
                {required && (
                    <span className="ml-0.5 text-[var(--negative)]">*</span>
                )}
            </Label>
            {children}
            {hint && !error && (
                <p className="text-[11.5px] text-muted-foreground">{hint}</p>
            )}
            {error && (
                <p className="text-[11.5px] font-medium text-[var(--negative)]">
                    {error}
                </p>
            )}
        </div>
    );
}

export function TogglePill({
    active,
    onClick,
    children,
    danger,
    className,
}: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
    danger?: boolean;
    className?: string;
}) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'inline-flex h-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border px-3 text-[12.5px] font-medium transition-colors',
                active
                    ? danger
                        ? 'border-rose-600 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                        : 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                className,
            )}
        >
            {children}
        </button>
    );
}
