'use client';

import { useEffect } from 'react';
import { ArrowUpLeft, ChevronRight, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type {
    BreadcrumbItem,
    DrillKey,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

export function RekapBreadcrumb({
    items,
    onNavigate,
}: {
    items: BreadcrumbItem[];
    onNavigate: (scope: DrillKey) => void;
}) {
    const canGoUp = items.length > 1;
    const parentItem = canGoUp ? items[items.length - 2] : null;

    useEffect(() => {
        if (!parentItem) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Backspace') return;
            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === 'INPUT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.tagName === 'SELECT' ||
                    target.isContentEditable)
            ) {
                return;
            }
            e.preventDefault();
            onNavigate(parentItem.scope);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [parentItem, onNavigate]);

    if (items.length === 0) return null;

    return (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2">
            <nav
                aria-label="Jalur wilayah drill-down"
                className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5 text-xs"
            >
                <MapPin
                    className="mr-1 size-3.5 shrink-0 text-[var(--accent)]"
                    aria-hidden
                />
                {items.map((item, idx) => {
                    const isLast = idx === items.length - 1;
                    return (
                        <div
                            key={`${item.label}-${idx}`}
                            className="flex shrink-0 items-center gap-1"
                        >
                            {idx > 0 && (
                                <ChevronRight
                                    className="size-3.5 text-muted-foreground/70"
                                    aria-hidden
                                />
                            )}
                            {isLast ? (
                                <span
                                    aria-current="location"
                                    className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent)]"
                                >
                                    {item.label}
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => onNavigate(item.scope)}
                                    className={cn(
                                        'rounded-md px-2 py-0.5 font-medium text-muted-foreground transition-colors active:scale-[0.97]',
                                        '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--raised)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                    )}
                                >
                                    {item.label}
                                </button>
                            )}
                        </div>
                    );
                })}
            </nav>

            {canGoUp && parentItem && (
                <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onNavigate(parentItem.scope)}
                    className="shrink-0 gap-1 active:scale-[0.97]"
                    title="Naik satu level (Backspace)"
                >
                    <ArrowUpLeft className="size-3.5" aria-hidden />
                    Naik satu level
                </Button>
            )}
        </div>
    );
}
