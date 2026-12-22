'use client';

import { CheckCircle2, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type FormStep = {
    id: string;
    num: number;
    label: string;
    done: boolean;
};

function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Numbered jump-navigation for long case forms. Matches the DBD reporting form
 * (`laporan/baru`) so every module's intake form feels like the same product:
 * a numbered chip per section that turns into a check once the section is
 * complete, and scrolls to it when pressed.
 */
export function StepNavigator({
    steps,
    className,
}: {
    steps: readonly FormStep[];
    className?: string;
}) {
    return (
        <nav
            aria-label="Navigasi bagian formulir"
            className={cn(
                'grid grid-cols-2 gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-2xs sm:grid-cols-4',
                className,
            )}
        >
            {steps.map((s) => (
                <button
                    key={s.id}
                    type="button"
                    onClick={() => scrollToSection(s.id)}
                    className={cn(
                        'flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors',
                        s.done
                            ? 'bg-[var(--pill-positive-bg)]/55 text-foreground hover:bg-[var(--pill-positive-bg)]'
                            : 'bg-[var(--ground)]/60 text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                    )}
                >
                    <span
                        className={cn(
                            'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums',
                            s.done
                                ? 'bg-[var(--positive)] text-white'
                                : 'border border-[var(--border)] bg-[var(--surface)] text-foreground',
                        )}
                        aria-hidden
                    >
                        {s.done ? '✓' : s.num}
                    </span>
                    <span className="truncate text-[12px] font-medium">
                        {s.label}
                    </span>
                    <span className="sr-only">
                        {s.done ? 'sudah lengkap' : 'belum lengkap'}
                    </span>
                </button>
            ))}
        </nav>
    );
}

/**
 * Section card for intake forms: icon chip in a quiet header, matching the
 * DBD form's `Panel` treatment. `id` is what `StepNavigator` scrolls to.
 */
export function FormSection({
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

/**
 * Sidebar checklist shared by the intake forms. Mirrors the DBD form's
 * "Ringkasan & Kelengkapan" panel: a live dossier line, a completion bar, and
 * one tappable row per required section.
 */
export function FormSummaryPanel({
    title = 'Ringkasan & Kelengkapan',
    subtitle = 'Pratinjau cepat sebelum dikirim',
    headline,
    emptyHeadline = 'Nama pasien belum diisi',
    subheadline,
    badge,
    badgeTone = 'info',
    checklist,
    extra,
}: {
    title?: string;
    subtitle?: string;
    headline?: string | null;
    emptyHeadline?: string;
    subheadline?: string | null;
    badge?: React.ReactNode;
    badgeTone?: 'info' | 'warn' | 'bad' | 'positive';
    checklist: readonly {
        key: string;
        label: string;
        done: boolean;
        sectionId: string;
        optional?: boolean;
    }[];
    extra?: React.ReactNode;
}) {
    const requiredItems = checklist.filter((i) => !i.optional);
    const progressItems = requiredItems.length > 0 ? requiredItems : checklist;
    const completed = progressItems.filter((i) => i.done).length;
    const total = progressItems.length;
    const pct = total === 0 ? 100 : Math.round((completed / total) * 100);

    const badgeClass =
        badgeTone === 'bad'
            ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
            : badgeTone === 'warn'
              ? 'bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
              : badgeTone === 'positive'
                ? 'bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                : 'bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';

    return (
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <div className="surface overflow-hidden">
                <div className="border-b border-[var(--rule)] px-4 py-3">
                    <h2 className="text-[length:var(--fs-section)] leading-snug font-medium text-foreground">
                        {title}
                    </h2>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {subtitle}
                    </p>
                </div>
                <div className="space-y-4 p-4">
                    {(headline || badge) && (
                        <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--ground)]/70 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                                    {subheadline?.trim() || 'Pasien'}
                                </span>
                                {badge && (
                                    <span
                                        className={cn(
                                            'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                            badgeClass,
                                        )}
                                    >
                                        {badge}
                                    </span>
                                )}
                            </div>
                            <p className="truncate text-[13.5px] font-semibold text-foreground">
                                {headline?.trim() || emptyHeadline}
                            </p>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium text-foreground">
                                Kelengkapan Data Wajib
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[var(--accent)]">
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
                                    onClick={() => scrollToSection(item.sectionId)}
                                    className={cn(
                                        'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] transition-colors hover:bg-[var(--raised)]',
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

                    {extra}
                </div>
            </div>
        </aside>
    );
}
