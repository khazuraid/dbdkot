'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
    AlertCircle,
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    Eye,
    FileCheck2,
    FileDown,
    FileText,
    Loader2,
    ShieldCheck,
    Trash2,
    UploadCloud,
    X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useCompressedUpload } from '@/hooks/use-compressed-upload';
import type { AttachmentRow } from '@/lib/domain/attachments';
import { cn } from '@/lib/utils';

type UploadStage =
    'validating' | 'compressing' | 'uploading' | 'done' | 'error';

type UploadItem = {
    id: string;
    name: string;
    size: number;
    stage: UploadStage;
    progress: number;
    error?: string;
};

/** Bytes as the size a person expects to read, not a raw count. */
function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function checkClientMagicBytes(
    file: File,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    const expected: Record<string, string> = {
        '.pdf': 'application/pdf',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp',
    };
    const expectedMime = expected[ext];
    if (!expectedMime) {
        return { ok: false, error: 'Ekstensi file tidak diizinkan.' };
    }

    const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    let detected: string | null = null;
    if (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        detected = 'image/png';
    } else if (
        buf.length >= 3 &&
        buf[0] === 0xff &&
        buf[1] === 0xd8 &&
        buf[2] === 0xff
    ) {
        detected = 'image/jpeg';
    } else if (
        buf.length >= 5 &&
        buf[0] === 0x25 &&
        buf[1] === 0x50 &&
        buf[2] === 0x44 &&
        buf[3] === 0x46 &&
        buf[4] === 0x2d
    ) {
        detected = 'application/pdf';
    } else if (
        buf.length >= 12 &&
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x45 &&
        buf[10] === 0x42 &&
        buf[11] === 0x50
    ) {
        detected = 'image/webp';
    }

    if (!detected || detected !== expectedMime) {
        return {
            ok: false,
            error: 'Signature file (magic bytes) tidak sesuai dengan ekstensi.',
        };
    }

    return { ok: true };
}

function uploadWithProgress(
    body: FormData,
    onProgress: (pct: number) => void,
): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/attachments');
        xhr.timeout = 30_000;
        xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
                onProgress(
                    Math.min(98, Math.round((ev.loaded / ev.total) * 100)),
                );
            }
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress(100);
                resolve({ ok: true });
                return;
            }
            try {
                const parsed = JSON.parse(xhr.responseText) as {
                    error?: string;
                };
                resolve({
                    ok: false,
                    error: parsed.error || 'Unggahan ditolak server.',
                });
            } catch {
                resolve({ ok: false, error: 'Unggahan ditolak server.' });
            }
        };
        xhr.ontimeout = () =>
            resolve({
                ok: false,
                error: 'Unggahan melebihi batas waktu (30 detik). Silakan coba lagi.',
            });
        xhr.onerror = () =>
            resolve({ ok: false, error: 'Koneksi jaringan terputus.' });
        xhr.send(body);
    });
}

type AttachmentTarget = {
    reportRSId?: string;
    reportPEId?: string;
    ghprReportId?: string;
    paghbtbReportId?: string;
    leptoReportId?: string;
};

async function fetchAttachments({
    reportRSId,
    reportPEId,
    ghprReportId,
    paghbtbReportId,
    leptoReportId,
}: AttachmentTarget): Promise<AttachmentRow[]> {
    let query: string;
    if (ghprReportId) {
        query = `ghprReportId=${encodeURIComponent(ghprReportId)}`;
    } else if (paghbtbReportId) {
        query = `paghbtbReportId=${encodeURIComponent(paghbtbReportId)}`;
    } else if (leptoReportId) {
        query = `leptoReportId=${encodeURIComponent(leptoReportId)}`;
    } else if (reportPEId) {
        query = `reportPEId=${encodeURIComponent(reportPEId)}`;
    } else {
        query = `reportRSId=${encodeURIComponent(reportRSId ?? '')}`;
    }
    const res = await fetch(`/api/attachments?${query}`);
    if (!res.ok) throw new Error('Gagal memuat lampiran.');
    const { rows } = (await res.json()) as { rows: AttachmentRow[] };
    return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt) }));
}

export function AttachmentDropzone({
    reportRSId,
    reportPEId,
    ghprReportId,
    paghbtbReportId,
    leptoReportId,
    title,
    subtitle,
    readOnly = false,
}: AttachmentTarget & {
    title?: string;
    subtitle?: string;
    readOnly?: boolean;
}) {
    const queryClient = useQueryClient();
    const reduceMotion = useReducedMotion();
    const [busy, setBusy] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
    const [queue, setQueue] = useState<UploadItem[]>([]);
    const [previewItem, setPreviewItem] = useState<AttachmentRow | null>(null);
    const { compressing, lastStats, compressIfImage } = useCompressedUpload();

    const targetKey = ghprReportId
        ? `ghpr-${ghprReportId}`
        : paghbtbReportId
          ? `paghbtb-${paghbtbReportId}`
          : leptoReportId
            ? `lepto-${leptoReportId}`
            : reportPEId
              ? `pe-${reportPEId}`
              : (reportRSId ?? 'default');

    const {
        data: uploaded = [],
        isPending,
        isError,
        refetch,
    } = useQuery({
        queryKey: ['attachments', targetKey],
        queryFn: () =>
            fetchAttachments({
                reportRSId,
                reportPEId,
                ghprReportId,
                paghbtbReportId,
                leptoReportId,
            }),
    });

    const updateQueueItem = useCallback(
        (id: string, patch: Partial<UploadItem>) => {
            setQueue((prev) =>
                prev.map((item) =>
                    item.id === id ? { ...item, ...patch } : item,
                ),
            );
        },
        [],
    );

    const onDrop = useCallback(
        async (accepted: File[]) => {
            if (accepted.length === 0) return;
            setBusy(true);

            const batch: UploadItem[] = accepted.map((file, idx) => ({
                id: `${Date.now()}-${idx}-${file.name}`,
                name: file.name,
                size: file.size,
                stage: 'validating',
                progress: 8,
            }));
            setQueue((prev) => [...batch, ...prev]);

            try {
                for (let i = 0; i < accepted.length; i++) {
                    const rawFile = accepted[i];
                    const itemId = batch[i].id;

                    const magic = await checkClientMagicBytes(rawFile);
                    if (!magic.ok) {
                        updateQueueItem(itemId, {
                            stage: 'error',
                            progress: 100,
                            error: magic.error,
                        });
                        toast.error(`Berkas ditolak: ${rawFile.name}`, {
                            description: magic.error,
                        });
                        continue;
                    }

                    updateQueueItem(itemId, {
                        stage: rawFile.type.startsWith('image/')
                            ? 'compressing'
                            : 'uploading',
                        progress: 22,
                    });

                    const file = await compressIfImage(rawFile);
                    updateQueueItem(itemId, {
                        stage: 'uploading',
                        size: file.size,
                        progress: 30,
                    });

                    const body = new FormData();
                    body.set('file', file);
                    if (ghprReportId) body.set('ghprReportId', ghprReportId);
                    else if (paghbtbReportId)
                        body.set('paghbtbReportId', paghbtbReportId);
                    else if (leptoReportId)
                        body.set('leptoReportId', leptoReportId);
                    else {
                        if (reportPEId) body.set('reportPEId', reportPEId);
                        if (reportRSId) body.set('reportRSId', reportRSId);
                    }

                    const result = await uploadWithProgress(body, (pct) => {
                        updateQueueItem(itemId, {
                            progress: Math.max(30, pct),
                        });
                    });

                    if (!result.ok) {
                        updateQueueItem(itemId, {
                            stage: 'error',
                            progress: 100,
                            error: result.error,
                        });
                        toast.error(`Gagal mengunggah ${file.name}`, {
                            description: result.error,
                        });
                    } else {
                        updateQueueItem(itemId, {
                            stage: 'done',
                            progress: 100,
                        });
                        toast.success(`${file.name} berhasil diunggah.`);
                        setTimeout(() => {
                            setQueue((prev) =>
                                prev.filter((q) => q.id !== itemId),
                            );
                        }, 2400);
                    }
                }

                await queryClient.invalidateQueries({
                    queryKey: ['attachments', targetKey],
                });
            } finally {
                setBusy(false);
            }
        },
        [
            reportRSId,
            reportPEId,
            ghprReportId,
            paghbtbReportId,
            leptoReportId,
            targetKey,
            queryClient,
            compressIfImage,
            updateQueueItem,
        ],
    );

    const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
        onDrop,
        multiple: true,
        maxSize: 10 * 1024 * 1024,
        accept: {
            'application/pdf': ['.pdf'],
            'image/jpeg': ['.jpg', '.jpeg'],
            'image/png': ['.png'],
            'image/webp': ['.webp'],
        },
        noClick: true,
    });

    const stageLabel = (item: UploadItem) => {
        switch (item.stage) {
            case 'validating':
                return 'Memvalidasi magic bytes…';
            case 'compressing':
                return 'Mengompresi gambar…';
            case 'uploading':
                return `Mengunggah ${item.progress}%`;
            case 'done':
                return 'Terverifikasi & tersimpan';
            case 'error':
                return item.error || 'Gagal mengunggah';
        }
    };

    const handleDeleteMissing = useCallback(
        async (item: AttachmentRow) => {
            setDeletingId(item.id);
            try {
                const res = await fetch(
                    `/api/attachments?id=${encodeURIComponent(item.id)}`,
                    { method: 'DELETE' },
                );
                const payload = (await res.json().catch(() => ({}))) as {
                    error?: string;
                };
                if (!res.ok) {
                    toast.error(
                        payload.error || 'Gagal menghapus catatan berkas.',
                    );
                    return;
                }
                toast.success(`Catatan "${item.fileName}" berhasil dihapus.`);
                await queryClient.invalidateQueries({
                    queryKey: ['attachments', targetKey],
                });
            } catch {
                toast.error('Koneksi jaringan terputus saat menghapus berkas.');
            } finally {
                setDeletingId(null);
            }
        },
        [queryClient, targetKey],
    );

    return (
        <div className="space-y-3">
            {!readOnly && (
                <div
                    {...getRootProps()}
                    className={cn(
                        'relative overflow-hidden rounded-[var(--radius-card)] border border-dashed p-4 text-[13px] transition-colors duration-200',
                        isDragActive
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                            : 'border-border bg-[var(--surface)]/50 hover:border-border/90',
                    )}
                >
                    <input {...getInputProps()} />

                    {isDragActive && !reduceMotion && (
                        <motion.div
                            aria-hidden="true"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,var(--accent-soft),transparent_70%)]"
                        />
                    )}

                    <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <motion.div
                                animate={
                                    reduceMotion
                                        ? undefined
                                        : isDragActive
                                          ? { y: [-2, 2, -2], scale: 1.06 }
                                          : busy
                                            ? { scale: [1, 1.04, 1] }
                                            : { y: 0, scale: 1 }
                                }
                                transition={{
                                    repeat: isDragActive || busy ? Infinity : 0,
                                    duration: 1.2,
                                    ease: 'easeInOut',
                                }}
                                className={cn(
                                    'flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors',
                                    isDragActive
                                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                        : 'border-border bg-[var(--raised)] text-muted-foreground',
                                )}
                            >
                                {busy ? (
                                    <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
                                ) : (
                                    <UploadCloud
                                        className="size-4"
                                        strokeWidth={1.75}
                                    />
                                )}
                            </motion.div>
                            <div className="space-y-0.5">
                                <p className="font-medium text-foreground">
                                    {isDragActive
                                        ? 'Lepaskan berkas untuk memulai validasi & unggahan'
                                        : title ||
                                          'Tarik & letakkan berkas di sini, atau klik pilih'}
                                </p>
                                <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
                                    <span>
                                        {subtitle ||
                                            'PDF, JPG, PNG, WEBP (maks 10 MB)'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-[var(--positive)]">
                                        <ShieldCheck className="size-3.5" />
                                        Magic Byte Validator aktif
                                    </span>
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={open}
                                disabled={busy || compressing}
                            >
                                {compressing
                                    ? 'Mengompresi…'
                                    : busy
                                      ? 'Mengunggah…'
                                      : 'Pilih berkas'}
                            </Button>
                            {lastStats && (
                                <span className="font-mono text-[11px] text-muted-foreground">
                                    {lastStats.originalKb} KB →{' '}
                                    {lastStats.compressedKb} KB
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <AnimatePresence initial={false}>
                {queue.length > 0 && (
                    <motion.ul
                        aria-label="Antrean unggahan"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="space-y-2 overflow-hidden"
                    >
                        {queue.map((item) => (
                            <motion.li
                                key={item.id}
                                layout
                                initial={
                                    reduceMotion
                                        ? { opacity: 0 }
                                        : { opacity: 0, y: -6, scale: 0.98 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={
                                    reduceMotion
                                        ? { opacity: 0 }
                                        : { opacity: 0, x: 16, scale: 0.98 }
                                }
                                transition={{
                                    duration: 0.22,
                                    ease: [0.22, 1, 0.36, 1],
                                }}
                                className={cn(
                                    'rounded-[var(--radius-control)] border p-2.5 text-[12.5px]',
                                    item.stage === 'error'
                                        ? 'border-[var(--negative)]/40 bg-[var(--pill-negative-bg)]'
                                        : item.stage === 'done'
                                          ? 'border-[var(--positive)]/40 bg-[var(--pill-positive-bg)]'
                                          : 'border-border bg-[var(--raised)]',
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        {item.stage === 'done' ? (
                                            <CheckCircle2 className="size-4 shrink-0 text-[var(--positive)]" />
                                        ) : item.stage === 'error' ? (
                                            <AlertCircle className="size-4 shrink-0 text-[var(--negative)]" />
                                        ) : item.stage === 'validating' ? (
                                            <FileCheck2 className="size-4 shrink-0 animate-pulse text-[var(--accent)]" />
                                        ) : (
                                            <Loader2 className="size-4 shrink-0 animate-spin text-[var(--accent)]" />
                                        )}
                                        <span className="truncate font-medium text-foreground">
                                            {item.name}
                                        </span>
                                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                            {formatSize(item.size)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span
                                            className={cn(
                                                'text-[11.5px] font-medium tabular-nums',
                                                item.stage === 'error'
                                                    ? 'text-[var(--negative)]'
                                                    : item.stage === 'done'
                                                      ? 'text-[var(--positive)]'
                                                      : 'text-muted-foreground',
                                            )}
                                        >
                                            {stageLabel(item)}
                                        </span>
                                        {item.stage === 'error' && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setQueue((prev) =>
                                                        prev.filter(
                                                            (q) =>
                                                                q.id !==
                                                                item.id,
                                                        ),
                                                    )
                                                }
                                                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                                                aria-label="Tutup pesan gagal"
                                            >
                                                <X className="size-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {item.stage !== 'error' && (
                                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                                        <motion.div
                                            className={cn(
                                                'h-full rounded-full',
                                                item.stage === 'done'
                                                    ? 'bg-[var(--positive)]'
                                                    : 'bg-[var(--accent)]',
                                            )}
                                            initial={{ width: '0%' }}
                                            animate={{
                                                width: `${item.progress}%`,
                                            }}
                                            transition={{
                                                duration: 0.2,
                                                ease: 'easeOut',
                                            }}
                                        />
                                    </div>
                                )}
                            </motion.li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>

            {isPending ? (
                <div className="mt-3 flex flex-col gap-2">
                    <Skeleton className="h-4 w-56" />
                    <Skeleton className="h-4 w-40" />
                </div>
            ) : uploaded.length > 0 ? (
                <div className="mt-3 space-y-2">
                    <p className="text-[11px] font-medium text-muted-foreground">
                        {uploaded.length} berkas terlampir (klik &quot;Lihat
                        Berkas&quot; untuk pratinjau langsung):
                    </p>
                    <ul
                        aria-live="polite"
                        className="flex flex-col gap-2 text-[13px]"
                    >
                        <AnimatePresence initial={false}>
                            {uploaded.map((u) => {
                                const isImg = u.fileType.startsWith('image/');
                                const isPdf = u.fileType === 'application/pdf';
                                const isMissing =
                                    u.exists === false || brokenIds.has(u.id);
                                const inlineUrl = `${u.href}&inline=true`;

                                return (
                                    <motion.li
                                        key={u.id}
                                        initial={
                                            reduceMotion
                                                ? false
                                                : { opacity: 0, y: 4 }
                                        }
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.18 }}
                                        className={cn(
                                            'flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border p-2.5 transition-colors',
                                            isMissing
                                                ? 'border-amber-500/40 bg-amber-500/5'
                                                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]/50',
                                        )}
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            {isMissing ? (
                                                <div
                                                    className="flex size-11 shrink-0 items-center justify-center rounded-md border border-amber-500/30 bg-amber-500/10"
                                                    title="File tidak ditemukan di penyimpanan server"
                                                >
                                                    <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400" />
                                                </div>
                                            ) : isImg ? (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setPreviewItem(u)
                                                    }
                                                    className="group relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-md border border-[var(--border)] bg-muted/40"
                                                    title="Klik untuk melihat foto"
                                                >
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img
                                                        src={inlineUrl}
                                                        alt={u.fileName}
                                                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                                        loading="lazy"
                                                        onError={() =>
                                                            setBrokenIds(
                                                                (prev) =>
                                                                    new Set(
                                                                        prev,
                                                                    ).add(u.id),
                                                            )
                                                        }
                                                    />
                                                </button>
                                            ) : (
                                                <div className="flex size-11 shrink-0 items-center justify-center rounded-md border border-rose-500/20 bg-rose-500/10">
                                                    <FileText className="size-5 text-rose-600 dark:text-rose-400" />
                                                </div>
                                            )}

                                            <div className="min-w-0 space-y-0.5">
                                                <p
                                                    className="max-w-[220px] truncate text-xs font-medium text-foreground sm:max-w-[340px]"
                                                    title={u.fileName}
                                                >
                                                    {u.fileName}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                                    <span className="font-mono tabular-nums">
                                                        {formatSize(u.fileSize)}
                                                    </span>
                                                    <span>·</span>
                                                    {isMissing ? (
                                                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
                                                            File tidak ada di
                                                            server
                                                        </span>
                                                    ) : (
                                                        <span>
                                                            {isPdf
                                                                ? 'Dokumen PDF'
                                                                : isImg
                                                                  ? 'Foto / Gambar'
                                                                  : 'Lampiran Berkas'}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:ml-0">
                                            {isMissing ? (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={
                                                        deletingId === u.id
                                                    }
                                                    onClick={() =>
                                                        void handleDeleteMissing(
                                                            u,
                                                        )
                                                    }
                                                    className="h-7 gap-1 border-destructive/40 px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                >
                                                    {deletingId === u.id ? (
                                                        <Loader2 className="size-3.5 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="size-3.5" />
                                                    )}
                                                    <span>
                                                        {deletingId === u.id
                                                            ? 'Menghapus…'
                                                            : 'Hapus'}
                                                    </span>
                                                </Button>
                                            ) : (
                                                <>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            setPreviewItem(u)
                                                        }
                                                        className="h-7 gap-1 border-[var(--border)] px-2.5 text-xs font-medium shadow-2xs hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                    >
                                                        <Eye className="size-3.5" />
                                                        <span>
                                                            Lihat Berkas
                                                        </span>
                                                    </Button>

                                                    <Button
                                                        asChild
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-7 gap-1 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                                                    >
                                                        <a
                                                            href={u.href}
                                                            download={
                                                                u.fileName
                                                            }
                                                            title="Unduh berkas ke perangkat"
                                                        >
                                                            <FileDown className="size-3.5" />
                                                            <span className="sr-only sm:not-sr-only">
                                                                Unduh
                                                            </span>
                                                        </a>
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    </motion.li>
                                );
                            })}
                        </AnimatePresence>
                    </ul>
                </div>
            ) : isError ? (
                <div
                    role="alert"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3 py-2 text-[12.5px] text-[var(--pill-negative-ink)]"
                >
                    <span>Gagal memuat daftar lampiran.</span>
                    <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => void refetch()}
                    >
                        Coba lagi
                    </Button>
                </div>
            ) : (
                <p className="mt-3 text-[12.5px] text-muted-foreground">
                    Belum ada lampiran.
                </p>
            )}

            {/* Preview Modal (Lightbox for Images & Embedded PDF Viewer) */}
            <Dialog
                open={Boolean(previewItem)}
                onOpenChange={(open) => !open && setPreviewItem(null)}
            >
                <DialogContent className="max-w-full p-4 sm:max-w-4xl md:p-6">
                    {previewItem && (
                        <div className="space-y-4">
                            <DialogHeader>
                                <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                                    <div>
                                        <DialogTitle className="max-w-[320px] truncate text-sm font-semibold sm:max-w-[480px]">
                                            {previewItem.fileName}
                                        </DialogTitle>
                                        <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                                            Ukuran:{' '}
                                            {formatSize(previewItem.fileSize)} ·
                                            Tipe: {previewItem.fileType}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-7 gap-1 text-xs"
                                        >
                                            <a
                                                href={`${previewItem.href}&inline=true`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <ExternalLink className="size-3" />
                                                <span>Buka Tab Penuh</span>
                                            </a>
                                        </Button>
                                        <Button
                                            asChild
                                            size="sm"
                                            className="h-7 gap-1 bg-[var(--accent)] text-xs text-[var(--accent-ink)] hover:opacity-90"
                                        >
                                            <a
                                                href={previewItem.href}
                                                download={previewItem.fileName}
                                            >
                                                <FileDown className="size-3" />
                                                <span>Unduh</span>
                                            </a>
                                        </Button>
                                    </div>
                                </div>
                            </DialogHeader>

                            <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-muted/20">
                                {previewItem.fileType.startsWith('image/') ? (
                                    <div className="flex max-h-[72vh] items-center justify-center bg-black/5 p-2 dark:bg-black/20">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={`${previewItem.href}&inline=true`}
                                            alt={previewItem.fileName}
                                            className="max-h-[70vh] w-auto max-w-full rounded object-contain"
                                        />
                                    </div>
                                ) : previewItem.fileType ===
                                  'application/pdf' ? (
                                    <iframe
                                        src={`${previewItem.href}&inline=true`}
                                        title={previewItem.fileName}
                                        className="h-[70vh] w-full border-0 bg-white"
                                    />
                                ) : (
                                    <div className="flex h-48 flex-col items-center justify-center gap-2 p-6 text-center">
                                        <FileText className="size-10 text-muted-foreground" />
                                        <p className="text-xs text-muted-foreground">
                                            Pratinjau langsung tidak didukung
                                            untuk tipe file ini. Silakan unduh
                                            atau buka tab penuh.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
