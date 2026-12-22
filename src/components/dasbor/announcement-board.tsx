'use client';

import {
    AlertTriangle,
    ChevronDown,
    ChevronUp,
    Loader2,
    Megaphone,
    Pin,
    Plus,
    X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore, useTransition } from 'react';
import { toast } from 'sonner';
import { createAnnouncementAction } from '@/app/(dashboard)/pengumuman/actions';
import { dispatchNotificationsUpdated } from '@/components/shell/notification-bell';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    ANNOUNCEMENT_PRIORITIES,
    ANNOUNCEMENT_PRIORITY_LABEL,
    ANNOUNCEMENT_PRIORITY_TONE,
    ANNOUNCEMENT_ROLE_LABEL,
    ANNOUNCEMENT_TARGET_ROLES,
    type AnnouncementItem,
    type AnnouncementPriority,
    type AnnouncementTargetRole,
    canManageAnnouncements,
} from '@/lib/domain/announcement-contracts';
import { formatDate } from '@/lib/format';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

const DISMISS_STORAGE_KEY = 'vektoris_dismissed_announcements_v1';
const DISMISS_EVENT = 'vektoris-ann-dismiss';

function subscribeDismissed(cb: () => void) {
    window.addEventListener('storage', cb);
    window.addEventListener(DISMISS_EVENT, cb);
    return () => {
        window.removeEventListener('storage', cb);
        window.removeEventListener(DISMISS_EVENT, cb);
    };
}

function getDismissedSnapshot(): string {
    try {
        return sessionStorage.getItem(DISMISS_STORAGE_KEY) ?? '[]';
    } catch {
        return '[]';
    }
}

function getServerDismissedSnapshot(): string {
    return '[]';
}

const PRIORITY_BORDER: Record<AnnouncementPriority, string> = {
    DARURAT: 'border-l-[var(--negative)] bg-rose-500/[0.04]',
    PENTING: 'border-l-[var(--warning)] bg-amber-500/[0.04]',
    INFO: 'border-l-[var(--accent)] bg-[var(--surface)]',
};

export function AnnouncementBoard({
    announcements,
    role,
    canManage: canManageProp,
}: {
    announcements: AnnouncementItem[];
    role: Role;
    canManage?: boolean;
}) {
    const router = useRouter();
    const canManage = canManageProp ?? canManageAnnouncements(role);
    const dismissedRaw = useSyncExternalStore(
        subscribeDismissed,
        getDismissedSnapshot,
        getServerDismissedSnapshot,
    );
    const dismissedIds: string[] = (() => {
        try {
            const parsed = JSON.parse(dismissedRaw);
            return Array.isArray(parsed)
                ? parsed.filter((v): v is string => typeof v === 'string')
                : [];
        } catch {
            return [];
        }
    })();
    const [expanded, setExpanded] = useState(false);
    const [openCreate, setOpenCreate] = useState(false);
    const [pending, startTransition] = useTransition();

    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [priority, setPriority] = useState<AnnouncementPriority>('INFO');
    const [targetRoles, setTargetRoles] = useState<AnnouncementTargetRole[]>(
        [],
    );
    const [isPinned, setIsPinned] = useState(false);
    const [expiresAt, setExpiresAt] = useState('');
    const [notifyInApp, setNotifyInApp] = useState(true);

    function handleDismiss(id: string) {
        const next = Array.from(new Set([...dismissedIds, id]));
        try {
            sessionStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(next));
            window.dispatchEvent(new Event(DISMISS_EVENT));
        } catch {
            // ignore storage access issues
        }
    }

    function handleRestoreDismissed() {
        const activeIds = new Set(announcements.map((a) => a.id));
        const next = dismissedIds.filter((id) => !activeIds.has(id));
        try {
            sessionStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(next));
            window.dispatchEvent(new Event(DISMISS_EVENT));
        } catch {
            // ignore storage access issues
        }
    }

    function toggleRole(r: AnnouncementTargetRole) {
        setTargetRoles((prev) =>
            prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r],
        );
    }

    function handleCreateSubmit(e: React.FormEvent) {
        e.preventDefault();
        startTransition(async () => {
            const res = await createAnnouncementAction({
                title,
                content,
                priority,
                targetRoles,
                isPinned,
                isActive: true,
                expiresAt: expiresAt || undefined,
                notifyInApp,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Pengumuman berhasil diterbitkan.');
            if (notifyInApp) {
                dispatchNotificationsUpdated();
            }
            setOpenCreate(false);
            setTitle('');
            setContent('');
            setPriority('INFO');
            setTargetRoles([]);
            setIsPinned(false);
            setExpiresAt('');
            setNotifyInApp(true);
            router.refresh();
        });
    }

    const visible = announcements.filter(
        (a) => a.priority === 'DARURAT' || !dismissedIds.includes(a.id),
    );
    const shown = expanded ? visible : visible.slice(0, 2);

    return (
        <>
            <section
                aria-label="Papan pengumuman surveilans"
                className="space-y-2"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Megaphone
                            className="size-3.5 text-[var(--accent)]"
                            aria-hidden
                        />
                        <h2 className="text-[12.5px] font-semibold text-foreground">
                            Pengumuman Resmi
                        </h2>
                        {visible.length > 0 ? (
                            <span className="rounded-full bg-[var(--ground)] px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                {visible.length}
                            </span>
                        ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                        {visible.length > 2 ? (
                            <button
                                type="button"
                                onClick={() => setExpanded((v) => !v)}
                                className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                            >
                                {expanded ? (
                                    <>
                                        Ringkas
                                        <ChevronUp className="size-3" />
                                    </>
                                ) : (
                                    <>
                                        Lihat {visible.length - 2} lainnya
                                        <ChevronDown className="size-3" />
                                    </>
                                )}
                            </button>
                        ) : null}
                        {canManage ? (
                            <>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => setOpenCreate(true)}
                                >
                                    <Plus className="size-3" aria-hidden />
                                    Buat Pengumuman
                                </Button>
                                <Button asChild size="xs" variant="ghost">
                                    <Link href="/pengumuman">Kelola →</Link>
                                </Button>
                            </>
                        ) : (
                            <Button asChild size="xs" variant="ghost">
                                <Link href="/pengumuman">Semua →</Link>
                            </Button>
                        )}
                    </div>
                </div>

                {shown.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] text-muted-foreground">
                        {announcements.length > 0 ? (
                            <>
                                <span>
                                    Semua pengumuman aktif (
                                    {announcements.length}) sedang disembunyikan
                                    sementara.
                                </span>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={handleRestoreDismissed}
                                >
                                    Tampilkan kembali
                                </Button>
                            </>
                        ) : (
                            <span>
                                {canManage
                                    ? 'Belum ada pengumuman aktif saat ini. Terbitkan informasi atau edaran cepat untuk RS dan Puskesmas.'
                                    : 'Belum ada pengumuman aktif dari Dinas Kesehatan saat ini.'}
                            </span>
                        )}
                    </div>
                ) : (
                    <div className="space-y-2">
                        {shown.map((item) => (
                            <div
                                key={item.id}
                                className={cn(
                                    'flex items-start justify-between gap-3 rounded-[var(--radius-card)] border border-l-3 border-[var(--border)] px-3.5 py-2.5',
                                    PRIORITY_BORDER[item.priority],
                                )}
                            >
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        {item.priority === 'DARURAT' ? (
                                            <AlertTriangle
                                                className="size-3.5 shrink-0 text-[var(--negative)]"
                                                aria-hidden
                                            />
                                        ) : null}
                                        <span className="text-[13px] font-semibold text-foreground">
                                            {item.title}
                                        </span>
                                        <StatusText
                                            tone={
                                                ANNOUNCEMENT_PRIORITY_TONE[
                                                    item.priority
                                                ]
                                            }
                                        >
                                            {
                                                ANNOUNCEMENT_PRIORITY_LABEL[
                                                    item.priority
                                                ]
                                            }
                                        </StatusText>
                                        {item.isPinned ? (
                                            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                                <Pin
                                                    className="size-2.5"
                                                    aria-hidden
                                                />
                                                Disematkan
                                            </span>
                                        ) : null}
                                    </div>
                                    <p className="text-[12.5px] leading-relaxed whitespace-pre-line text-foreground/90">
                                        {item.content}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Oleh {item.createdByName}
                                        {item.institutionName
                                            ? ` (${item.institutionName})`
                                            : ''}{' '}
                                        · {formatDate(item.createdAt)}
                                        {item.expiresAt
                                            ? ` · Berlaku s.d. ${formatDate(item.expiresAt)}`
                                            : ''}
                                    </p>
                                </div>

                                {item.priority !== 'DARURAT' ? (
                                    <button
                                        type="button"
                                        onClick={() => handleDismiss(item.id)}
                                        title="Sembunyikan sementara pada sesi ini"
                                        aria-label="Sembunyikan pengumuman"
                                        className="shrink-0 cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-[var(--ground)] hover:text-foreground"
                                    >
                                        <X className="size-3.5" />
                                    </button>
                                ) : null}
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <Dialog open={openCreate} onOpenChange={setOpenCreate}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Buat Pengumuman Baru</DialogTitle>
                        <DialogDescription>
                            Pengumuman aktif langsung tampil di Dasbor fasilitas
                            kesehatan tujuan.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="ann-quick-title">
                                Judul Pengumuman
                            </Label>
                            <Input
                                id="ann-quick-title"
                                required
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Mis. Kewaspadaan KLB DBD & Ketersediaan SABU/VAR"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ann-quick-content">
                                Isi Pengumuman
                            </Label>
                            <Textarea
                                id="ann-quick-content"
                                required
                                rows={4}
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                placeholder="Tulis instruksi, jadwal, atau informasi penting bagi petugas..."
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="ann-quick-priority">
                                    Prioritas
                                </Label>
                                <select
                                    id="ann-quick-priority"
                                    value={priority}
                                    onChange={(e) =>
                                        setPriority(
                                            e.target
                                                .value as AnnouncementPriority,
                                        )
                                    }
                                    className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px]"
                                >
                                    {ANNOUNCEMENT_PRIORITIES.map((p) => (
                                        <option key={p} value={p}>
                                            {ANNOUNCEMENT_PRIORITY_LABEL[p]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ann-quick-exp">
                                    Berlaku Hingga (Opsional)
                                </Label>
                                <Input
                                    id="ann-quick-exp"
                                    type="date"
                                    value={expiresAt}
                                    onChange={(e) =>
                                        setExpiresAt(e.target.value)
                                    }
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>
                                Target Peran (Kosongkan untuk semua peran)
                            </Label>
                            <div className="flex flex-wrap gap-2">
                                {ANNOUNCEMENT_TARGET_ROLES.map((r) => {
                                    const active = targetRoles.includes(r);
                                    return (
                                        <button
                                            key={r}
                                            type="button"
                                            onClick={() => toggleRole(r)}
                                            className={cn(
                                                'cursor-pointer rounded-[var(--radius-control)] border px-2.5 py-1 text-[12px] font-medium transition-colors',
                                                active
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            {ANNOUNCEMENT_ROLE_LABEL[r]}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                            <label className="inline-flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={isPinned}
                                    onChange={(e) =>
                                        setIsPinned(e.target.checked)
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                Sematkan di urutan teratas
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={notifyInApp}
                                    onChange={(e) =>
                                        setNotifyInApp(e.target.checked)
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                Kirim notifikasi lonceng In-App
                            </label>
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setOpenCreate(false)}
                                disabled={pending}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending ? (
                                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                ) : null}
                                Terbitkan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
