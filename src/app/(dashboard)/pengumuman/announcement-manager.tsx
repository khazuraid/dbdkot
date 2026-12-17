'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Edit3,
    Loader2,
    Megaphone,
    Pin,
    Plus,
    Power,
    Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    createAnnouncementAction,
    deleteAnnouncementAction,
    toggleAnnouncementActiveAction,
    updateAnnouncementAction,
} from './actions';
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
} from '@/lib/domain/announcement-contracts';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

type FormState = {
    id?: string;
    title: string;
    content: string;
    priority: AnnouncementPriority;
    targetRoles: AnnouncementTargetRole[];
    isPinned: boolean;
    isActive: boolean;
    expiresAt: string;
    notifyInApp: boolean;
};

const EMPTY_FORM: FormState = {
    title: '',
    content: '',
    priority: 'INFO',
    targetRoles: [],
    isPinned: false,
    isActive: true,
    expiresAt: '',
    notifyInApp: true,
};

export function AnnouncementManager({
    items,
    canManage,
}: {
    items: AnnouncementItem[];
    canManage: boolean;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [nowMs] = useState(() => Date.now());

    function openNew() {
        setForm(EMPTY_FORM);
        setDialogOpen(true);
    }

    function openEdit(item: AnnouncementItem) {
        setForm({
            id: item.id,
            title: item.title,
            content: item.content,
            priority: item.priority,
            targetRoles: item.targetRoles,
            isPinned: item.isPinned,
            isActive: item.isActive,
            expiresAt: item.expiresAt ? toDateIsoJakarta(item.expiresAt) : '',
            notifyInApp: false,
        });
        setDialogOpen(true);
    }

    function toggleRole(role: AnnouncementTargetRole) {
        setForm((prev) => ({
            ...prev,
            targetRoles: prev.targetRoles.includes(role)
                ? prev.targetRoles.filter((r) => r !== role)
                : [...prev.targetRoles, role],
        }));
    }

    function handleSave(e: React.FormEvent) {
        e.preventDefault();
        startTransition(async () => {
            const payload = {
                title: form.title,
                content: form.content,
                priority: form.priority,
                targetRoles: form.targetRoles,
                isPinned: form.isPinned,
                isActive: form.isActive,
                expiresAt: form.expiresAt || undefined,
                notifyInApp: form.notifyInApp,
            };
            const res = form.id
                ? await updateAnnouncementAction(form.id, payload)
                : await createAnnouncementAction(payload);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                form.id
                    ? 'Pengumuman berhasil diperbarui.'
                    : 'Pengumuman baru berhasil diterbitkan.',
            );
            setDialogOpen(false);
            router.refresh();
        });
    }

    function handleToggleActive(item: AnnouncementItem) {
        startTransition(async () => {
            const res = await toggleAnnouncementActiveAction(
                item.id,
                !item.isActive,
            );
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                !item.isActive
                    ? 'Pengumuman diaktifkan.'
                    : 'Pengumuman dinonaktifkan.',
            );
            router.refresh();
        });
    }

    function handleDelete(item: AnnouncementItem) {
        if (!window.confirm(`Hapus pengumuman "${item.title}"?`)) return;
        startTransition(async () => {
            const res = await deleteAnnouncementAction(item.id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Pengumuman dihapus.');
            router.refresh();
        });
    }

    return (
        <div className="space-y-4">
            {canManage ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12.5px] text-muted-foreground">
                        Kelola edaran, informasi KLB, dan pengumuman operasional
                        yang tampil di Dasbor seluruh faskes.
                    </p>
                    <Button type="button" size="sm" onClick={openNew}>
                        <Plus className="size-3.5" aria-hidden />
                        Buat Pengumuman
                    </Button>
                </div>
            ) : null}

            {items.length === 0 ? (
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
                    <Megaphone
                        className="mx-auto size-7 text-muted-foreground"
                        strokeWidth={1.5}
                        aria-hidden
                    />
                    <p className="mt-2.5 text-[14px] font-medium text-foreground">
                        Belum ada pengumuman
                    </p>
                    <p className="mt-1 text-[12.5px] text-muted-foreground">
                        {canManage
                            ? 'Klik "Buat Pengumuman" untuk menyampaikan informasi resmi ke Rumah Sakit dan Puskesmas.'
                            : 'Saat ini belum ada pengumuman aktif dari Dinas Kesehatan.'}
                    </p>
                </div>
            ) : (
                <div className="space-y-3">
                    {items.map((item) => {
                        const isExpired = Boolean(
                            item.expiresAt &&
                                new Date(item.expiresAt).getTime() < nowMs,
                        );
                        return (
                            <div
                                key={item.id}
                                className={cn(
                                    'rounded-[var(--radius-card)] border border-l-3 border-[var(--border)] bg-[var(--surface)] p-4',
                                    item.priority === 'DARURAT'
                                        ? 'border-l-[var(--negative)]'
                                        : item.priority === 'PENTING'
                                          ? 'border-l-[var(--warning)]'
                                          : 'border-l-[var(--accent)]',
                                    (!item.isActive || isExpired) &&
                                        'opacity-70',
                                )}
                            >
                                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {item.priority === 'DARURAT' ? (
                                                <AlertTriangle
                                                    className="size-4 text-[var(--negative)]"
                                                    aria-hidden
                                                />
                                            ) : null}
                                            <h3 className="text-[14px] font-semibold text-foreground">
                                                {item.title}
                                            </h3>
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
                                                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                                    <Pin
                                                        className="size-3"
                                                        aria-hidden
                                                    />
                                                    Disematkan
                                                </span>
                                            ) : null}
                                            {!item.isActive ? (
                                                <StatusText tone="neutral">
                                                    Nonaktif
                                                </StatusText>
                                            ) : isExpired ? (
                                                <StatusText tone="warn">
                                                    Kedaluwarsa
                                                </StatusText>
                                            ) : null}
                                        </div>

                                        <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/90">
                                            {item.content}
                                        </p>

                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                                            <span>
                                                Oleh {item.createdByName}
                                                {item.institutionName
                                                    ? ` (${item.institutionName})`
                                                    : ''}
                                            </span>
                                            <span>·</span>
                                            <span>
                                                Diterbitkan{' '}
                                                {formatDate(item.createdAt)}
                                            </span>
                                            {item.expiresAt ? (
                                                <>
                                                    <span>·</span>
                                                    <span>
                                                        Berlaku s.d.{' '}
                                                        {formatDate(
                                                            item.expiresAt,
                                                        )}
                                                    </span>
                                                </>
                                            ) : null}
                                            <span>·</span>
                                            <span>
                                                Target:{' '}
                                                {item.targetRoles.length === 0
                                                    ? 'Semua Peran'
                                                    : item.targetRoles
                                                          .map(
                                                              (r) =>
                                                                  ANNOUNCEMENT_ROLE_LABEL[
                                                                      r
                                                                  ] ?? r,
                                                          )
                                                          .join(', ')}
                                            </span>
                                        </div>
                                    </div>

                                    {canManage ? (
                                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                            <Button
                                                type="button"
                                                size="xs"
                                                variant="outline"
                                                disabled={pending}
                                                onClick={() => openEdit(item)}
                                            >
                                                <Edit3 className="size-3" />
                                                Ubah
                                            </Button>
                                            <Button
                                                type="button"
                                                size="xs"
                                                variant="outline"
                                                disabled={pending}
                                                onClick={() =>
                                                    handleToggleActive(item)
                                                }
                                            >
                                                <Power className="size-3" />
                                                {item.isActive
                                                    ? 'Nonaktifkan'
                                                    : 'Aktifkan'}
                                            </Button>
                                            <Button
                                                type="button"
                                                size="xs"
                                                variant="outline"
                                                disabled={pending}
                                                onClick={() =>
                                                    handleDelete(item)
                                                }
                                                className="text-[var(--negative)] hover:text-[var(--negative)]"
                                            >
                                                <Trash2 className="size-3" />
                                                Hapus
                                            </Button>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {form.id ? 'Ubah Pengumuman' : 'Buat Pengumuman'}
                        </DialogTitle>
                        <DialogDescription>
                            Atur isi, prioritas, target peran, dan masa berlaku
                            pengumuman.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSave} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="ann-title">Judul Pengumuman</Label>
                            <Input
                                id="ann-title"
                                required
                                value={form.title}
                                onChange={(e) =>
                                    setForm((p) => ({
                                        ...p,
                                        title: e.target.value,
                                    }))
                                }
                                placeholder="Judul pengumuman"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ann-content">Isi Pengumuman</Label>
                            <Textarea
                                id="ann-content"
                                required
                                rows={4}
                                value={form.content}
                                onChange={(e) =>
                                    setForm((p) => ({
                                        ...p,
                                        content: e.target.value,
                                    }))
                                }
                                placeholder="Detail pengumuman..."
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="ann-priority">Prioritas</Label>
                                <select
                                    id="ann-priority"
                                    value={form.priority}
                                    onChange={(e) =>
                                        setForm((p) => ({
                                            ...p,
                                            priority: e.target
                                                .value as AnnouncementPriority,
                                        }))
                                    }
                                    className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px]"
                                >
                                    {ANNOUNCEMENT_PRIORITIES.map((pr) => (
                                        <option key={pr} value={pr}>
                                            {ANNOUNCEMENT_PRIORITY_LABEL[pr]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ann-expires">
                                    Berlaku Hingga (Opsional)
                                </Label>
                                <Input
                                    id="ann-expires"
                                    type="date"
                                    value={form.expiresAt}
                                    onChange={(e) =>
                                        setForm((p) => ({
                                            ...p,
                                            expiresAt: e.target.value,
                                        }))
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
                                    const active = form.targetRoles.includes(r);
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
                                    checked={form.isPinned}
                                    onChange={(e) =>
                                        setForm((p) => ({
                                            ...p,
                                            isPinned: e.target.checked,
                                        }))
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                Sematkan (Pin)
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={form.isActive}
                                    onChange={(e) =>
                                        setForm((p) => ({
                                            ...p,
                                            isActive: e.target.checked,
                                        }))
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                Status Aktif
                            </label>
                            {!form.id ? (
                                <label className="inline-flex cursor-pointer items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={form.notifyInApp}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                notifyInApp: e.target.checked,
                                            }))
                                        }
                                        className="size-4 accent-[var(--accent)]"
                                    />
                                    Kirim Notif In-App
                                </label>
                            ) : null}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
                                disabled={pending}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending ? (
                                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                ) : null}
                                Simpan
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
