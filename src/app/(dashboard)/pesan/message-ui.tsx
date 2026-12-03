'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, MessageSquarePlus, Search, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
    deleteConversationAction,
    sendMessageAction,
    startConversationAction,
} from '@/app/(dashboard)/actions';

export type Peer = {
    id: string;
    name: string;
    role: string;
    institutionName?: string | null;
};

const ROLE_SHORT: Record<string, string> = {
    ADMIN: 'Admin',
    DINKES: 'Dinkes',
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'RS',
};

function formatPeerLabel(p: Peer): string {
    const roleTag = ROLE_SHORT[p.role] ?? p.role;
    return p.institutionName
        ? `${p.name} — ${p.institutionName} (${roleTag})`
        : `${p.name} (${roleTag})`;
}

function formatMessageTimeWib(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

/** Start a thread with any active approved colleague across health facilities. */
export function NewThreadButton({ peers }: { peers: Peer[] }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [peerQuery, setPeerQuery] = useState('');
    const [peer, setPeer] = useState('');
    const [body, setBody] = useState('');
    const [pending, startTransition] = useTransition();

    const filteredPeers = useMemo(() => {
        const q = peerQuery.trim().toLowerCase();
        if (!q) return peers;
        return peers.filter(
            (p) =>
                p.name.toLowerCase().includes(q) ||
                (p.institutionName?.toLowerCase().includes(q) ?? false) ||
                p.role.toLowerCase().includes(q),
        );
    }, [peers, peerQuery]);

    function submit() {
        if (!peer || !body.trim() || pending) return;
        startTransition(async () => {
            try {
                const result = await startConversationAction({
                    peerId: peer,
                    body,
                });
                if (!result.ok || !result.id) {
                    toast.error(result.error ?? 'Gagal memulai percakapan.');
                    return;
                }
                setOpen(false);
                setPeerQuery('');
                setPeer('');
                setBody('');
                router.push(`/pesan/${result.id}`);
            } catch {
                toast.error('Terjadi kendala saat memulai percakapan.');
            }
        });
    }

    return (
        <>
            <Button
                size="sm"
                disabled={peers.length === 0}
                onClick={() => setOpen(true)}
                className="gap-1.5"
            >
                <MessageSquarePlus className="size-4" />
                Percakapan baru
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-[480px]">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            Percakapan baru
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Pilih petugas dari Puskesmas, Rumah Sakit, atau
                            Dinas Kesehatan. Jika sudah pernah chat, pesan akan
                            melanjutkan percakapan sebelumnya.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2.5">
                        {peers.length > 8 && (
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                    aria-hidden
                                />
                                <Input
                                    value={peerQuery}
                                    onChange={(e) =>
                                        setPeerQuery(e.target.value)
                                    }
                                    placeholder="Cari nama petugas atau faskes…"
                                    aria-label="Cari petugas"
                                    className="h-8 pl-8 text-xs"
                                />
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="peer" className="text-[12.5px]">
                                Kepada
                            </Label>
                            <Select value={peer} onValueChange={setPeer}>
                                <SelectTrigger
                                    id="peer"
                                    aria-label="Pilih petugas tujuan"
                                >
                                    <SelectValue placeholder="Pilih petugas / faskes" />
                                </SelectTrigger>
                                <SelectContent className="max-h-64">
                                    {filteredPeers.length === 0 ? (
                                        <div className="px-3 py-2 text-xs text-muted-foreground">
                                            Tidak ada petugas yang cocok.
                                        </div>
                                    ) : (
                                        filteredPeers.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {formatPeerLabel(p)}
                                            </SelectItem>
                                        ))
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="body" className="text-[12.5px]">
                            Pesan
                        </Label>
                        <Textarea
                            id="body"
                            rows={3}
                            maxLength={4000}
                            value={body}
                            placeholder="Tulis pesan koordinasi surveilans…"
                            onChange={(e) => setBody(e.target.value)}
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            disabled={pending}
                            onClick={() => setOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            disabled={pending || !peer || !body.trim()}
                            onClick={submit}
                            className="gap-1.5"
                        >
                            {pending && (
                                <Loader2 className="size-3.5 animate-spin" />
                            )}
                            Kirim
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Removes the thread from this user's inbox, after a confirm. */
export function DeleteThreadButton({
    id,
    onDeleted,
}: {
    id: string;
    onDeleted?: () => void;
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [pending, startTransition] = useTransition();

    function confirm() {
        startTransition(async () => {
            try {
                const result = await deleteConversationAction(id);
                if (!result.ok) {
                    toast.error(result.error ?? 'Gagal menghapus.');
                    return;
                }
                toast.success('Percakapan dihapus dari daftar Anda.');
                setOpen(false);
                onDeleted?.();
                router.refresh();
            } catch {
                toast.error('Terjadi kendala saat menghapus percakapan.');
            }
        });
    }

    return (
        <>
            <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Hapus percakapan"
                className="text-muted-foreground hover:text-[var(--negative)]"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(true);
                }}
            >
                <Trash2 />
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            Hapus percakapan?
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Percakapan hilang dari daftar Anda. Pesan tetap ada
                            untuk peserta lain.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            disabled={pending}
                            onClick={() => setOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={pending}
                            onClick={confirm}
                        >
                            Hapus
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** The message composer under a thread. Enter sends, Shift+Enter breaks. */
export function MessageComposer({
    conversationId,
}: {
    conversationId: string;
}) {
    const router = useRouter();
    const [value, setValue] = useState('');
    const [pending, startTransition] = useTransition();
    const input = useRef<HTMLTextAreaElement>(null);

    function submit() {
        const content = value.trim();
        if (!content || pending) return;
        startTransition(async () => {
            try {
                const result = await sendMessageAction({
                    conversationId,
                    content,
                });
                if (!result.ok) {
                    toast.error(result.error ?? 'Gagal mengirim.');
                    return;
                }
                setValue('');
                router.refresh();
                input.current?.focus();
            } catch {
                toast.error('Terjadi kendala saat mengirim pesan.');
            }
        });
    }

    return (
        <div className="flex items-end gap-2 border-t border-[var(--border)] bg-[var(--surface)] p-3">
            <Textarea
                ref={input}
                rows={1}
                value={value}
                maxLength={4000}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        submit();
                    }
                }}
                placeholder="Tulis pesan… (Enter untuk kirim, Shift+Enter baris baru)"
                className="max-h-32 min-h-9 flex-1 resize-none"
            />
            <Button
                size="icon"
                aria-label="Kirim pesan"
                disabled={pending || !value.trim()}
                onClick={submit}
            >
                {pending ? (
                    <Loader2 className="size-4 animate-spin" />
                ) : (
                    <Send className="size-4" />
                )}
            </Button>
        </div>
    );
}

export type ThreadMessage = {
    id: string;
    senderName: string;
    content: string;
    createdAtIso: string;
    mine: boolean;
};

/** Messages oldest-first; own messages align right, filled with the accent. */
export function MessageList({ messages }: { messages: ThreadMessage[] }) {
    const end = useRef<HTMLDivElement>(null);

    useEffect(() => {
        end.current?.scrollIntoView({ block: 'end' });
    }, [messages.length]);

    if (messages.length === 0) {
        return (
            <p className="px-4 py-14 text-center text-[13px] text-muted-foreground">
                Belum ada pesan.
            </p>
        );
    }

    return (
        <div className="p-4">
            <ul className="space-y-2.5">
                {messages.map((m) => {
                    const mine = m.mine;
                    return (
                        <li
                            key={m.id}
                            className={cn(
                                'flex',
                                mine ? 'justify-end' : 'justify-start',
                            )}
                        >
                            <div
                                className={cn(
                                    'max-w-[78%] rounded-[var(--radius-card)] px-3.5 py-2 shadow-2xs',
                                    mine
                                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                        : 'border border-[var(--border)] bg-[var(--raised)] text-foreground',
                                )}
                            >
                                {!mine && (
                                    <p className="mb-0.5 text-[11px] font-semibold opacity-75">
                                        {m.senderName}
                                    </p>
                                )}
                                <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap">
                                    {m.content}
                                </p>
                                <p
                                    className={cn(
                                        'mt-1 text-right font-mono text-[10px] tabular-nums',
                                        mine
                                            ? 'opacity-75'
                                            : 'text-muted-foreground',
                                    )}
                                >
                                    {formatMessageTimeWib(m.createdAtIso)}
                                </p>
                            </div>
                        </li>
                    );
                })}
            </ul>
            <div ref={end} />
        </div>
    );
}
