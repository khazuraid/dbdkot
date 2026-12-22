'use client';

import {
    ArrowLeft,
    Check,
    CheckCheck,
    Clock,
    Loader2,
    MessageSquare,
    MessageSquarePlus,
    Search,
    Send,
    Trash2,
    Wifi,
    WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { ChatRealtimeEvent } from '@/lib/realtime-chat';
import { cn } from '@/lib/utils';

export type ChatConversationSummary = {
    id: string;
    title: string;
    subtitle: string;
    lastMessage: string | null;
    lastAtIso: string | null;
    unread: number;
};

export type ChatThreadMessage = {
    id: string;
    senderId: string;
    senderName: string;
    content: string;
    createdAtIso: string;
    isRead: boolean;
    mine: boolean;
    optimistic?: boolean;
};

export type ChatPeerOption = {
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

function formatPeerLabel(p: ChatPeerOption): string {
    const roleTag = ROLE_SHORT[p.role] ?? p.role;
    return p.institutionName
        ? `${p.name} — ${p.institutionName} (${roleTag})`
        : `${p.name} (${roleTag})`;
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'P';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatWibClock(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

function formatWibDateKey(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

function formatWibDayBadge(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    }).format(d);
}

function formatSidebarTimestamp(iso: string | null): string {
    if (!iso) return '';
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

type Props = {
    currentUserId: string;
    currentUserName: string;
    initialConversations: ChatConversationSummary[];
    peers: ChatPeerOption[];
    initialActiveId?: string | null;
    initialActiveHeader?: { title: string; subtitle: string } | null;
    initialActiveMessages?: ChatThreadMessage[];
    initialActiveTotal?: number;
};

export function ChatWorkspace({
    currentUserId,
    currentUserName,
    initialConversations,
    peers,
    initialActiveId = null,
    initialActiveHeader = null,
    initialActiveMessages = [],
    initialActiveTotal = 0,
}: Props) {
    const [conversations, setConversations] =
        useState<ChatConversationSummary[]>(initialConversations);
    const [activeId, setActiveId] = useState<string | null>(initialActiveId);
    const [activeHeader, setActiveHeader] = useState<{
        title: string;
        subtitle: string;
    } | null>(initialActiveHeader);
    const [messages, setMessages] = useState<ChatThreadMessage[]>(
        initialActiveMessages,
    );
    const [activeTotal, setActiveTotal] = useState<number>(initialActiveTotal);
    const [loadingThread, setLoadingThread] = useState(false);

    // Inbox search & filter
    const [inboxQuery, setInboxQuery] = useState('');
    const [inboxFilter, setInboxFilter] = useState<'all' | 'unread'>('all');

    // Composer & typing state
    const [draftsByThread, setDraftsByThread] = useState<
        Record<string, string>
    >({});
    const draft = activeId ? (draftsByThread[activeId] ?? '') : '';
    const setDraftFor = useCallback((convId: string | null, next: string) => {
        if (!convId) return;
        setDraftsByThread((prev) =>
            prev[convId] === next ? prev : { ...prev, [convId]: next },
        );
    }, []);
    const [sending, setSending] = useState(false);
    const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
    const [streamState, setStreamState] = useState<
        'connecting' | 'live' | 'offline'
    >('connecting');

    // Modals
    const [newOpen, setNewOpen] = useState(false);
    const [peerQuery, setPeerQuery] = useState('');
    const [selectedPeerId, setSelectedPeerId] = useState('');
    const [firstBody, setFirstBody] = useState('');
    const [creating, setCreating] = useState(false);
    const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const activeIdRef = useRef<string | null>(activeId);
    const openAbortRef = useRef<AbortController | null>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    const lastTypingPingRef = useRef<number>(0);
    const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
        new Map(),
    );

    useEffect(() => {
        activeIdRef.current = activeId;
    }, [activeId]);

    const refreshInbox = useCallback(async () => {
        try {
            const res = await fetch('/api/messages/conversations', {
                cache: 'no-store',
            });
            if (!res.ok) return;
            const data = (await res.json()) as {
                conversations?: ChatConversationSummary[];
            };
            if (Array.isArray(data.conversations)) {
                setConversations(data.conversations);
            }
        } catch {
            // Silent background sync retry on next event
        }
    }, []);

    const openConversation = useCallback(
        async (id: string) => {
            openAbortRef.current?.abort();
            const ctrl = new AbortController();
            openAbortRef.current = ctrl;

            setActiveId(id);
            if (typeof window !== 'undefined') {
                try {
                    const saved = window.sessionStorage.getItem(
                        `wali-epi:chat-draft:${id}`,
                    );
                    if (saved) setDraftFor(id, saved);
                } catch {}
            }
            setLoadingThread(true);
            setConversations((prev) =>
                prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)),
            );
            if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', `/pesan/${id}`);
            }
            try {
                const res = await fetch(
                    `/api/messages/conversations/${encodeURIComponent(id)}`,
                    { cache: 'no-store', signal: ctrl.signal },
                );
                if (ctrl.signal.aborted) return;
                if (!res.ok) {
                    toast.error('Gagal memuat percakapan.');
                    return;
                }
                const data = (await res.json()) as {
                    header: { title: string; subtitle: string };
                    messages: ChatThreadMessage[];
                    total: number;
                };
                if (ctrl.signal.aborted) return;
                setActiveHeader(data.header);
                setMessages(data.messages);
                setActiveTotal(data.total);
                setTimeout(() => composerRef.current?.focus(), 50);
            } catch (err) {
                if ((err as Error)?.name !== 'AbortError') {
                    toast.error('Gangguan jaringan saat memuat percakapan.');
                }
            } finally {
                if (!ctrl.signal.aborted) {
                    setLoadingThread(false);
                }
            }
        },
        [setDraftFor],
    );

    // Auto-scroll to bottom when active messages change
    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages.length, activeId]);

    // Real-time SSE subscription (`/api/messages/stream`)
    useEffect(() => {
        const es = new EventSource('/api/messages/stream');
        const timers = typingTimersRef.current;

        es.addEventListener('ready', () => {
            setStreamState('live');
            void refreshInbox();
        });

        es.addEventListener('chat', (rawEvent) => {
            let payload: ChatRealtimeEvent;
            try {
                payload = JSON.parse(
                    (rawEvent as MessageEvent).data,
                ) as ChatRealtimeEvent;
            } catch {
                return;
            }

            if (payload.type === 'message.new') {
                const msg = payload.message;
                const isMine = msg.senderId === currentUserId;
                const isViewing =
                    activeIdRef.current === payload.conversationId;

                // Update sidebar immediately
                setConversations((prev) => {
                    const exists = prev.some(
                        (c) => c.id === payload.conversationId,
                    );
                    if (!exists) {
                        void refreshInbox();
                        return prev;
                    }
                    const updated = prev.map((c) =>
                        c.id === payload.conversationId
                            ? {
                                  ...c,
                                  lastMessage: msg.content,
                                  lastAtIso: msg.createdAtIso,
                                  unread:
                                      isMine || isViewing ? 0 : c.unread + 1,
                              }
                            : c,
                    );
                    return updated.sort((a, b) =>
                        (b.lastAtIso ?? '').localeCompare(a.lastAtIso ?? ''),
                    );
                });

                // Append to active message list (deduplicating against optimistic or duplicate echo)
                if (isViewing) {
                    setMessages((prev) => {
                        if (prev.some((m) => m.id === msg.id)) return prev;
                        const cleaned = isMine
                            ? prev.filter(
                                  (m) =>
                                      !(
                                          m.optimistic &&
                                          m.content === msg.content
                                      ),
                              )
                            : prev;
                        return [
                            ...cleaned,
                            {
                                id: msg.id,
                                senderId: msg.senderId,
                                senderName: msg.senderName,
                                content: msg.content,
                                createdAtIso: msg.createdAtIso,
                                isRead: msg.isRead,
                                mine: isMine,
                            },
                        ];
                    });
                    setActiveTotal((t) => t + 1);

                    // Clear typing indicator from sender
                    setTypingUsers((prev) => {
                        if (!prev[payload.conversationId]) return prev;
                        const next = { ...prev };
                        delete next[payload.conversationId];
                        return next;
                    });

                    // Acknowledge read receipt on server if incoming from peer
                    if (!isMine) {
                        void fetch(
                            `/api/messages/conversations/${encodeURIComponent(payload.conversationId)}`,
                            { cache: 'no-store' },
                        );
                    }
                }
            } else if (payload.type === 'thread.read') {
                if (activeIdRef.current === payload.conversationId) {
                    setMessages((prev) =>
                        prev.map((m) => (m.mine ? { ...m, isRead: true } : m)),
                    );
                }
            } else if (payload.type === 'typing') {
                if (payload.userId === currentUserId) return;
                const convId = payload.conversationId;
                setTypingUsers((prev) => ({
                    ...prev,
                    [convId]: payload.userName,
                }));
                const prevTimer = timers.get(convId);
                if (prevTimer) clearTimeout(prevTimer);
                timers.set(
                    convId,
                    setTimeout(() => {
                        setTypingUsers((prev) => {
                            const next = { ...prev };
                            delete next[convId];
                            return next;
                        });
                        timers.delete(convId);
                    }, 3_500),
                );
            } else if (payload.type === 'thread.updated') {
                void refreshInbox();
            }
        });

        es.onerror = () => {
            setStreamState('offline');
        };

        return () => {
            es.close();
            for (const t of timers.values()) clearTimeout(t);
            timers.clear();
        };
    }, [currentUserId, refreshInbox]);

    const handleSend = async () => {
        const convId = activeId;
        const content = draft.trim();
        if (!convId || !content || sending) return;

        const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const optimisticMsg: ChatThreadMessage = {
            id: tempId,
            senderId: currentUserId,
            senderName: currentUserName,
            content,
            createdAtIso: new Date().toISOString(),
            isRead: false,
            mine: true,
            optimistic: true,
        };

        const prevConversationsSnapshot = conversations;
        setDraftFor(convId, '');
        try {
            window.sessionStorage.removeItem(`wali-epi:chat-draft:${convId}`);
        } catch {}
        setSending(true);
        setMessages((prev) => [...prev, optimisticMsg]);
        setConversations((prev) =>
            prev
                .map((c) =>
                    c.id === convId
                        ? {
                              ...c,
                              lastMessage: content,
                              lastAtIso: optimisticMsg.createdAtIso,
                          }
                        : c,
                )
                .sort((a, b) =>
                    (b.lastAtIso ?? '').localeCompare(a.lastAtIso ?? ''),
                ),
        );

        try {
            const res = await fetch(
                `/api/messages/conversations/${encodeURIComponent(convId)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'send', content }),
                },
            );
            const data = (await res.json().catch(() => null)) as {
                ok?: boolean;
                error?: string;
                message?: ChatThreadMessage;
            } | null;

            if (!res.ok || !data?.ok || !data.message) {
                setMessages((prev) => prev.filter((m) => m.id !== tempId));
                setConversations(prevConversationsSnapshot);
                setDraftFor(convId, content);
                try {
                    window.sessionStorage.setItem(
                        `wali-epi:chat-draft:${convId}`,
                        content,
                    );
                } catch {}
                toast.error(data?.error ?? 'Gagal mengirim pesan.');
                return;
            }

            const canonical = data.message;
            setMessages((prev) => {
                // If SSE already delivered canonical, simply drop optimistic placeholder
                if (prev.some((m) => m.id === canonical.id)) {
                    return prev.filter((m) => m.id !== tempId);
                }
                return prev.map((m) => (m.id === tempId ? canonical : m));
            });
            composerRef.current?.focus();
        } catch {
            setMessages((prev) => prev.filter((m) => m.id !== tempId));
            setConversations(prevConversationsSnapshot);
            setDraftFor(convId, content);
            try {
                window.sessionStorage.setItem(
                    `wali-epi:chat-draft:${convId}`,
                    content,
                );
            } catch {}
            toast.error('Gangguan jaringan saat mengirim pesan.');
        } finally {
            setSending(false);
        }
    };

    const handleDraftChange = (val: string) => {
        setDraftFor(activeId, val);
        if (activeId && typeof window !== 'undefined') {
            try {
                if (val) {
                    window.sessionStorage.setItem(
                        `wali-epi:chat-draft:${activeId}`,
                        val,
                    );
                } else {
                    window.sessionStorage.removeItem(
                        `wali-epi:chat-draft:${activeId}`,
                    );
                }
            } catch {}
        }
        if (!activeId || !val.trim()) return;
        const now = Date.now();
        if (now - lastTypingPingRef.current < 2_500) return;
        lastTypingPingRef.current = now;
        void fetch(
            `/api/messages/conversations/${encodeURIComponent(activeId)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'typing' }),
            },
        ).catch(() => {});
    };

    const handleCreateConversation = async () => {
        if (!selectedPeerId || !firstBody.trim() || creating) return;
        setCreating(true);
        try {
            const res = await fetch('/api/messages/conversations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    peerId: selectedPeerId,
                    body: firstBody,
                }),
            });
            const data = (await res.json().catch(() => null)) as {
                ok?: boolean;
                id?: string;
                error?: string;
            } | null;
            if (!res.ok || !data?.ok || !data.id) {
                toast.error(data?.error ?? 'Gagal memulai percakapan.');
                return;
            }
            setNewOpen(false);
            setSelectedPeerId('');
            setPeerQuery('');
            setFirstBody('');
            await refreshInbox();
            await openConversation(data.id);
        } catch {
            toast.error('Gangguan jaringan saat memulai percakapan.');
        } finally {
            setCreating(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTargetId || deleting) return;
        const id = deleteTargetId;
        setDeleting(true);
        try {
            const res = await fetch(
                `/api/messages/conversations/${encodeURIComponent(id)}`,
                { method: 'DELETE' },
            );
            if (!res.ok) {
                toast.error('Gagal menghapus percakapan.');
                return;
            }
            setConversations((prev) => prev.filter((c) => c.id !== id));
            if (activeId === id) {
                setActiveId(null);
                setActiveHeader(null);
                setMessages([]);
                if (typeof window !== 'undefined') {
                    window.history.replaceState(null, '', '/pesan');
                }
            }
            setDeleteTargetId(null);
            toast.success('Percakapan dihapus dari kotak masuk Anda.');
        } catch {
            toast.error('Gangguan jaringan saat menghapus percakapan.');
        } finally {
            setDeleting(false);
        }
    };

    const filteredConversations = useMemo(() => {
        const q = inboxQuery.trim().toLowerCase();
        return conversations.filter((c) => {
            if (inboxFilter === 'unread' && c.unread <= 0) return false;
            if (!q) return true;
            return (
                c.title.toLowerCase().includes(q) ||
                c.subtitle.toLowerCase().includes(q) ||
                (c.lastMessage?.toLowerCase().includes(q) ?? false)
            );
        });
    }, [conversations, inboxQuery, inboxFilter]);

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

    const totalUnread = useMemo(
        () => conversations.reduce((sum, c) => sum + c.unread, 0),
        [conversations],
    );

    const activeConvMeta = useMemo(
        () => conversations.find((c) => c.id === activeId) ?? null,
        [conversations, activeId],
    );
    const activeTypingName = activeId ? typingUsers[activeId] : undefined;

    return (
        <>
            <div className="flex h-[calc(100dvh-15.5rem)] min-h-[400px] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)] md:h-[calc(100dvh-11.5rem)] md:min-h-[520px]">
                {/* LEFT PANE: Inbox & Search */}
                <aside
                    className={cn(
                        'flex w-full shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:w-[340px]',
                        activeId ? 'hidden lg:flex' : 'flex',
                    )}
                >
                    {/* Sidebar Header */}
                    <div className="space-y-2.5 border-b border-[var(--border)] p-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span
                                    title={
                                        streamState === 'live'
                                            ? 'Tersambung real-time (SSE)'
                                            : 'Menyambung ulang ke server…'
                                    }
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                                        streamState === 'live'
                                            ? 'border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                            : 'border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                                    )}
                                >
                                    {streamState === 'live' ? (
                                        <Wifi className="size-3" aria-hidden />
                                    ) : (
                                        <WifiOff
                                            className="size-3"
                                            aria-hidden
                                        />
                                    )}
                                    {streamState === 'live'
                                        ? 'Real-Time'
                                        : 'Menyambung…'}
                                </span>
                                {totalUnread > 0 && (
                                    <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white tabular-nums">
                                        {totalUnread}
                                    </span>
                                )}
                            </div>
                            <Button
                                type="button"
                                size="xs"
                                disabled={peers.length === 0}
                                onClick={() => setNewOpen(true)}
                                className="h-7 gap-1 text-[11.5px]"
                            >
                                <MessageSquarePlus className="size-3.5" />
                                Baru
                            </Button>
                        </div>

                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <Input
                                value={inboxQuery}
                                onChange={(e) => setInboxQuery(e.target.value)}
                                placeholder="Cari petugas, faskes, atau pesan…"
                                aria-label="Cari percakapan"
                                className="h-8 bg-[var(--ground)]/60 pl-8 text-xs"
                            />
                        </div>

                        <div
                            role="group"
                            aria-label="Filter kotak masuk"
                            className="inline-flex w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5 text-[11.5px]"
                        >
                            <button
                                type="button"
                                aria-pressed={inboxFilter === 'all'}
                                onClick={() => setInboxFilter('all')}
                                className={cn(
                                    'flex-1 cursor-pointer rounded-[6px] py-1 font-medium transition-colors',
                                    inboxFilter === 'all'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                Semua ({conversations.length})
                            </button>
                            <button
                                type="button"
                                aria-pressed={inboxFilter === 'unread'}
                                onClick={() => setInboxFilter('unread')}
                                className={cn(
                                    'flex-1 cursor-pointer rounded-[6px] py-1 font-medium transition-colors',
                                    inboxFilter === 'unread'
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                Belum dibaca ({totalUnread})
                            </button>
                        </div>
                    </div>

                    {/* Thread List */}
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {filteredConversations.length === 0 ? (
                            <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
                                <span className="mb-2.5 grid size-10 place-items-center rounded-full bg-[var(--raised)] text-muted-foreground">
                                    <MessageSquare className="size-5" />
                                </span>
                                <p className="text-xs font-medium text-foreground">
                                    {conversations.length === 0
                                        ? 'Belum ada percakapan'
                                        : 'Tidak ada percakapan cocok'}
                                </p>
                                <p className="mt-1 max-w-[26ch] text-[11.5px] text-muted-foreground">
                                    {conversations.length === 0
                                        ? 'Klik tombol Baru di atas untuk mulai koordinasi lintas faskes.'
                                        : 'Coba ubah kata kunci pencarian atau pilih tab Semua.'}
                                </p>
                            </div>
                        ) : (
                            <ul className="divide-y divide-[var(--rule)]">
                                {filteredConversations.map((c) => {
                                    const selected = c.id === activeId;
                                    const isTypingHere = Boolean(
                                        typingUsers[c.id],
                                    );
                                    return (
                                        <li
                                            key={c.id}
                                            className={cn(
                                                'group relative flex items-center gap-2.5 px-3 py-2.5 transition-colors',
                                                selected
                                                    ? 'bg-[var(--accent-soft)]/70'
                                                    : 'hover:bg-[var(--raised)]/70',
                                            )}
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void openConversation(c.id)
                                                }
                                                className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
                                            >
                                                <span
                                                    className={cn(
                                                        'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold',
                                                        selected
                                                            ? 'bg-[var(--accent)] text-white'
                                                            : 'bg-[var(--raised)] text-foreground',
                                                    )}
                                                >
                                                    {getInitials(c.title)}
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="truncate text-[13px] font-semibold text-foreground">
                                                            {c.title}
                                                        </p>
                                                        <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                                                            {formatSidebarTimestamp(
                                                                c.lastAtIso,
                                                            )}
                                                        </span>
                                                    </div>
                                                    {c.subtitle && (
                                                        <p className="truncate text-[11px] text-muted-foreground/85">
                                                            {c.subtitle}
                                                        </p>
                                                    )}
                                                    <div className="mt-0.5 flex items-center justify-between gap-2">
                                                        <p
                                                            className={cn(
                                                                'truncate text-[12px]',
                                                                isTypingHere
                                                                    ? 'font-medium text-[var(--accent)] italic'
                                                                    : c.unread >
                                                                        0
                                                                      ? 'font-medium text-foreground'
                                                                      : 'text-muted-foreground',
                                                            )}
                                                        >
                                                            {isTypingHere
                                                                ? 'sedang mengetik…'
                                                                : (c.lastMessage ??
                                                                  'Belum ada pesan')}
                                                        </p>
                                                        {c.unread > 0 && (
                                                            <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                                                                {c.unread}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                aria-label={`Hapus percakapan ${c.title}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteTargetId(c.id);
                                                }}
                                                className="hidden size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:grid group-hover:opacity-100 hover:bg-[var(--surface)] hover:text-[var(--negative)]"
                                            >
                                                <Trash2 className="size-3.5" />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </aside>

                {/* RIGHT PANE: Active Thread & Optimistic Composer */}
                <section
                    className={cn(
                        'flex min-w-0 flex-1 flex-col bg-[var(--ground)]/35',
                        !activeId ? 'hidden lg:flex' : 'flex',
                    )}
                >
                    {!activeId ? (
                        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                            <span className="mb-3 grid size-14 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                                <MessageSquare className="size-7" />
                            </span>
                            <h2 className="text-base font-semibold text-foreground">
                                Pusat Koordinasi Pesan Real-Time
                            </h2>
                            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                                Pilih percakapan di sebelah kiri atau mulai
                                percakapan baru dengan petugas Puskesmas, Rumah
                                Sakit, atau Dinas Kesehatan. Pesan terkirim
                                instan tanpa reload.
                            </p>
                            <Button
                                type="button"
                                size="sm"
                                disabled={peers.length === 0}
                                onClick={() => setNewOpen(true)}
                                className="mt-4 gap-1.5"
                            >
                                <MessageSquarePlus className="size-4" />
                                Mulai Percakapan Baru
                            </Button>
                        </div>
                    ) : (
                        <>
                            {/* Thread Header */}
                            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <Button
                                        type="button"
                                        size="icon-sm"
                                        variant="ghost"
                                        aria-label="Kembali ke kotak masuk"
                                        onClick={() => {
                                            setActiveId(null);
                                            if (typeof window !== 'undefined') {
                                                window.history.replaceState(
                                                    null,
                                                    '',
                                                    '/pesan',
                                                );
                                            }
                                        }}
                                        className="lg:hidden"
                                    >
                                        <ArrowLeft className="size-4" />
                                    </Button>
                                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">
                                        {getInitials(
                                            activeHeader?.title ??
                                                activeConvMeta?.title ??
                                                'P',
                                        )}
                                    </span>
                                    <div className="min-w-0">
                                        <h2 className="truncate text-sm font-semibold text-foreground">
                                            {activeHeader?.title ??
                                                activeConvMeta?.title ??
                                                'Percakapan'}
                                        </h2>
                                        <p className="truncate text-[11.5px] text-muted-foreground">
                                            {activeTypingName ? (
                                                <span className="font-medium text-[var(--accent)]">
                                                    {activeTypingName} sedang
                                                    mengetik…
                                                </span>
                                            ) : (
                                                [
                                                    activeHeader?.subtitle ||
                                                        activeConvMeta?.subtitle,
                                                    `${activeTotal || messages.length} pesan`,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label="Hapus percakapan ini"
                                    onClick={() => setDeleteTargetId(activeId)}
                                    className="text-muted-foreground hover:text-[var(--negative)]"
                                >
                                    <Trash2 className="size-4" />
                                </Button>
                            </div>

                            {/* Messages Scroll Canvas */}
                            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                                {loadingThread ? (
                                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                                        <Loader2 className="mr-2 size-4 animate-spin" />
                                        Memuat pesan…
                                    </div>
                                ) : messages.length === 0 ? (
                                    <p className="py-12 text-center text-xs text-muted-foreground">
                                        Belum ada pesan di percakapan ini.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {messages.map((m, idx) => {
                                            const dayKey = formatWibDateKey(
                                                m.createdAtIso,
                                            );
                                            const prevDayKey =
                                                idx > 0
                                                    ? formatWibDateKey(
                                                          messages[idx - 1]
                                                              .createdAtIso,
                                                      )
                                                    : '';
                                            const showDayDivider =
                                                dayKey && dayKey !== prevDayKey;

                                            return (
                                                <div
                                                    key={m.id}
                                                    className="space-y-2"
                                                >
                                                    {showDayDivider && (
                                                        <div className="flex justify-center py-1">
                                                            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                                                {formatWibDayBadge(
                                                                    m.createdAtIso,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    <div
                                                        className={cn(
                                                            'flex',
                                                            m.mine
                                                                ? 'justify-end'
                                                                : 'justify-start',
                                                        )}
                                                    >
                                                        <div
                                                            className={cn(
                                                                'max-w-[78%] rounded-2xl px-3.5 py-2 shadow-2xs',
                                                                m.mine
                                                                    ? 'rounded-br-sm bg-[var(--accent)] text-[var(--accent-ink)]'
                                                                    : 'rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] text-foreground',
                                                                m.optimistic &&
                                                                    'opacity-75',
                                                            )}
                                                        >
                                                            {!m.mine && (
                                                                <p className="mb-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                                                    {
                                                                        m.senderName
                                                                    }
                                                                </p>
                                                            )}
                                                            <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap">
                                                                {m.content}
                                                            </p>
                                                            <div
                                                                className={cn(
                                                                    'mt-1 flex items-center justify-end gap-1 font-mono text-[10px] tabular-nums',
                                                                    m.mine
                                                                        ? 'opacity-80'
                                                                        : 'text-muted-foreground',
                                                                )}
                                                            >
                                                                <span>
                                                                    {formatWibClock(
                                                                        m.createdAtIso,
                                                                    )}
                                                                </span>
                                                                {m.mine &&
                                                                    (m.optimistic ? (
                                                                        <Clock className="size-3" />
                                                                    ) : m.isRead ? (
                                                                        <CheckCheck
                                                                            className="size-3.5"
                                                                            aria-label="Dibaca"
                                                                        />
                                                                    ) : (
                                                                        <Check
                                                                            className="size-3"
                                                                            aria-label="Terkirim"
                                                                        />
                                                                    ))}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        <div ref={endRef} />
                                    </div>
                                )}
                            </div>

                            {/* Composer */}
                            <div className="border-t border-[var(--border)] bg-[var(--surface)] p-3">
                                <div className="flex items-end gap-2">
                                    <Textarea
                                        ref={composerRef}
                                        rows={1}
                                        value={draft}
                                        maxLength={4000}
                                        onChange={(e) =>
                                            handleDraftChange(e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                            if (
                                                e.key === 'Enter' &&
                                                !e.shiftKey &&
                                                !e.nativeEvent.isComposing &&
                                                e.keyCode !== 229
                                            ) {
                                                e.preventDefault();
                                                void handleSend();
                                            }
                                        }}
                                        placeholder="Tulis pesan… (Enter untuk kirim, Shift+Enter baris baru)"
                                        className="max-h-32 min-h-9 flex-1 resize-none bg-[var(--ground)]/60 text-[13px]"
                                    />
                                    <Button
                                        type="button"
                                        size="icon"
                                        aria-label="Kirim pesan"
                                        disabled={sending || !draft.trim()}
                                        onClick={() => void handleSend()}
                                    >
                                        {sending ? (
                                            <Loader2 className="size-4 animate-spin" />
                                        ) : (
                                            <Send className="size-4" />
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </section>
            </div>

            {/* New Conversation Modal */}
            <Dialog open={newOpen} onOpenChange={setNewOpen}>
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
                        {peers.length > 6 && (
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
                            <Label
                                htmlFor="chat-peer"
                                className="text-[12.5px]"
                            >
                                Kepada
                            </Label>
                            <Select
                                value={selectedPeerId}
                                onValueChange={setSelectedPeerId}
                            >
                                <SelectTrigger
                                    id="chat-peer"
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
                        <Label htmlFor="chat-first" className="text-[12.5px]">
                            Pesan pertama
                        </Label>
                        <Textarea
                            id="chat-first"
                            rows={3}
                            maxLength={4000}
                            value={firstBody}
                            placeholder="Tulis pesan koordinasi surveilans…"
                            onChange={(e) => setFirstBody(e.target.value)}
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={creating}
                            onClick={() => setNewOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            disabled={
                                creating || !selectedPeerId || !firstBody.trim()
                            }
                            onClick={() => void handleCreateConversation()}
                            className="gap-1.5"
                        >
                            {creating && (
                                <Loader2 className="size-3.5 animate-spin" />
                            )}
                            Kirim
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Modal */}
            <Dialog
                open={Boolean(deleteTargetId)}
                onOpenChange={(v) => {
                    if (!v) setDeleteTargetId(null);
                }}
            >
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            Hapus percakapan?
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            Percakapan hilang dari kotak masuk Anda. Pesan tetap
                            ada untuk peserta lain.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={deleting}
                            onClick={() => setDeleteTargetId(null)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={deleting}
                            onClick={() => void handleConfirmDelete()}
                        >
                            {deleting ? 'Menghapus…' : 'Hapus'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
