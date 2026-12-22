'use client';

import { History } from 'lucide-react';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';
import type {
    CaseHandlingHistoryItem,
    CaseHandlingHistoryTone,
} from '@/lib/domain/case-history';
import { cn } from '@/lib/utils';

const ROLE_DISPLAY: Record<string, string> = {
    ADMIN: 'Admin',
    DINKES: 'Dinkes',
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'Rumah Sakit',
};

const TONE_DOT: Record<CaseHandlingHistoryTone, string> = {
    accent: 'bg-[var(--accent)]',
    good: 'bg-emerald-500',
    warn: 'bg-amber-500',
    bad: 'bg-rose-500',
    info: 'bg-sky-500',
    neutral: 'bg-muted-foreground/45',
};

const TONE_BADGE: Record<CaseHandlingHistoryTone, string> = {
    accent: 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]',
    good: 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    warn: 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    bad: 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
    info: 'border-sky-500/40 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
    neutral: 'border-[var(--border)] bg-[var(--raised)] text-muted-foreground',
};

function formatTimelineTime(d: Date): string {
    return `${new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d)} WIB`;
}

export function CaseHandlingTimeline({
    entries,
    title = 'Riwayat Penanganan Kasus',
    subtitle,
    emptyText = 'Belum ada riwayat penanganan tercatat.',
}: {
    entries: CaseHandlingHistoryItem[];
    title?: string;
    subtitle?: string;
    emptyText?: string;
}) {
    return (
        <Panel
            padded
            title={
                <span className="flex items-center gap-2.5">
                    <span className="grid size-7 place-items-center rounded-lg bg-[var(--raised)] text-muted-foreground">
                        <History className="size-4" aria-hidden />
                    </span>
                    <span>{title}</span>
                </span>
            }
            subtitle={subtitle}
            aside={
                <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {entries.length} aktivitas
                </span>
            }
        >
            {entries.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                    {emptyText}
                </p>
            ) : (
                <ol className="relative ml-2 space-y-4 border-l border-[var(--border)] pl-5 text-[12.5px]">
                    {entries.map((entry, idx) => {
                        const tone: CaseHandlingHistoryTone =
                            entry.tone ?? (idx === 0 ? 'accent' : 'neutral');
                        const roleText = entry.actorRole
                            ? (ROLE_DISPLAY[entry.actorRole] ?? entry.actorRole)
                            : null;
                        return (
                            <li key={entry.id} className="relative">
                                <span
                                    className={cn(
                                        'absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-[var(--surface)]',
                                        TONE_DOT[tone],
                                    )}
                                    aria-hidden
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <strong className="text-foreground">
                                            {entry.actorName}
                                        </strong>
                                        {roleText && (
                                            <span className="text-[11px] text-muted-foreground">
                                                · {roleText}
                                            </span>
                                        )}
                                        {entry.badge && (
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    'px-1.5 py-0 text-[10px]',
                                                    TONE_BADGE[tone],
                                                )}
                                            >
                                                {entry.badge}
                                            </Badge>
                                        )}
                                    </div>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                        {formatTimelineTime(entry.createdAt)}
                                    </span>
                                </div>
                                <p className="mt-1 text-muted-foreground">
                                    {entry.description}
                                </p>
                            </li>
                        );
                    })}
                </ol>
            )}
        </Panel>
    );
}
