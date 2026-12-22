'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Download,
    ExternalLink,
    Eye,
    FileText,
    Image as ImageIcon,
    Trash2,
} from 'lucide-react';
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
import type { AdminUploadedFileRow } from '@/lib/domain/attachments';
import { deleteAttachmentAction } from './actions';

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadedFileRowActions({
    row,
}: {
    row: Omit<AdminUploadedFileRow, 'createdAt'> & { createdAtLabel: string };
}) {
    const router = useRouter();
    const [previewOpen, setPreviewOpen] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [pending, startTransition] = useTransition();

    const isImage = row.fileType.startsWith('image/');

    function handleDelete() {
        startTransition(async () => {
            const res = await deleteAttachmentAction(row.id);
            if (!res.ok) {
                toast.error(res.error ?? 'Gagal menghapus berkas.');
                return;
            }
            toast.success(`Berkas "${row.fileName}" berhasil dihapus.`);
            setConfirmOpen(false);
            router.refresh();
        });
    }

    return (
        <>
            <div className="inline-flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setPreviewOpen(true)}
                    title={`Lihat detail ${row.fileName}`}
                    aria-label={`Lihat detail ${row.fileName}`}
                    className="text-foreground hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                >
                    <Eye className="size-3" aria-hidden />
                    <span>Detail</span>
                </Button>
                <Button
                    asChild
                    variant="outline"
                    size="xs"
                    className="text-foreground hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                >
                    <a
                        href={row.href}
                        title={`Unduh ${row.fileName}`}
                        aria-label={`Unduh ${row.fileName}`}
                    >
                        <Download className="size-3" aria-hidden />
                        <span>Unduh</span>
                    </a>
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setConfirmOpen(true)}
                    title={`Hapus ${row.fileName}`}
                    aria-label={`Hapus ${row.fileName}`}
                    className="text-muted-foreground hover:border-[var(--pill-negative-border)] hover:bg-[var(--pill-negative-bg)] hover:text-[var(--negative)]"
                >
                    <Trash2 className="size-3" aria-hidden />
                    <span>Hapus</span>
                </Button>
            </div>

            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                    <DialogHeader className="min-w-0 border-b border-[var(--rule)] bg-[var(--raised)]/45 px-5 py-4 pr-12">
                        <div className="flex items-center gap-2">
                            <span
                                className={
                                    isImage
                                        ? 'inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pill-positive-ink)]'
                                        : 'inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pill-warning-ink)]'
                                }
                            >
                                {isImage ? (
                                    <ImageIcon
                                        className="size-3"
                                        aria-hidden
                                    />
                                ) : (
                                    <FileText
                                        className="size-3"
                                        aria-hidden
                                    />
                                )}
                                {isImage ? 'Gambar Terverifikasi' : 'Dokumen PDF'}
                            </span>
                        </div>
                        <DialogTitle className="mt-1.5 flex min-w-0 items-center gap-2 text-[15.5px] font-semibold">
                            <span className="truncate">{row.fileName}</span>
                        </DialogTitle>
                        <DialogDescription className="text-[12.5px]">
                            {formatBytes(row.fileSize)} · Diunggah{' '}
                            {row.createdAtLabel}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="max-h-[min(68dvh,560px)] space-y-4 overflow-y-auto px-5 py-4">
                        {isImage ? (
                            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-3">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={row.href}
                                    alt={row.fileName}
                                    className="mx-auto max-h-72 w-auto rounded-[var(--radius-control)] object-contain"
                                />
                            </div>
                        ) : (
                            <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-4 text-[13px] text-muted-foreground">
                                <span
                                    aria-hidden
                                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]"
                                >
                                    <FileText className="size-5" />
                                </span>
                                <div className="min-w-0">
                                    <p className="font-medium text-foreground">
                                        Dokumen PDF terproteksi sandbox CSP
                                    </p>
                                    <p className="mt-0.5 text-[12px]">
                                        Unduh berkas untuk membukanya dengan
                                        aman di penampil PDF lokal.
                                    </p>
                                </div>
                            </div>
                        )}

                        <dl className="grid min-w-0 grid-cols-1 gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 p-3.5 text-[12.5px] sm:grid-cols-2">
                            <div className="min-w-0">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    Tipe MIME &amp; Ukuran
                                </dt>
                                <dd className="mt-0.5 font-mono break-words text-foreground tabular-nums">
                                    {row.fileType} · {formatBytes(row.fileSize)}
                                </dd>
                            </div>
                            <div className="min-w-0">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    Laporan Terkait
                                </dt>
                                <dd className="mt-0.5">
                                    {row.reportHref ? (
                                        <Link
                                            href={row.reportHref}
                                            onClick={() =>
                                                setPreviewOpen(false)
                                            }
                                            className="inline-flex items-center gap-1 font-mono font-medium text-[var(--accent)] hover:underline"
                                        >
                                            {row.reportModule &&
                                                row.reportModule !== 'DBD' && (
                                                    <span className="rounded bg-[var(--raised)] px-1 py-0 text-[10px] font-semibold text-muted-foreground">
                                                        {row.reportModule}
                                                    </span>
                                                )}
                                            <span>
                                                {row.reportNumber ??
                                                    (
                                                        row.reportRSId ??
                                                        row.ghprReportId ??
                                                        row.paghbtbReportId ??
                                                        row.leptoReportId ??
                                                        ''
                                                    ).slice(0, 8)}
                                            </span>
                                            <ExternalLink
                                                className="size-3 shrink-0"
                                                aria-hidden
                                            />
                                        </Link>
                                    ) : (
                                        <span className="text-muted-foreground">
                                            Tidak tertaut laporan
                                        </span>
                                    )}
                                </dd>
                            </div>
                            <div className="min-w-0">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    Pengunggah
                                </dt>
                                <dd className="mt-0.5 break-words text-foreground">
                                    {row.uploaderName || 'Pengguna'}{' '}
                                    {row.uploaderEmail
                                        ? `(${row.uploaderEmail})`
                                        : ''}
                                </dd>
                            </div>
                            <div className="min-w-0">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    Waktu Unggah
                                </dt>
                                <dd className="mt-0.5 font-mono text-foreground tabular-nums">
                                    {row.createdAtLabel}
                                </dd>
                            </div>
                            <div className="min-w-0 sm:col-span-2">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    ID Berkas
                                </dt>
                                <dd className="mt-0.5 font-mono text-[11.5px] break-all text-foreground">
                                    {row.id}
                                </dd>
                            </div>
                            <div className="min-w-0 sm:col-span-2">
                                <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                                    Lokasi Penyimpanan Server
                                </dt>
                                <dd className="mt-0.5 font-mono text-[11.5px] break-all text-muted-foreground">
                                    PostgreSQL (persisten) · cache: uploads/
                                    {row.filePath}
                                </dd>
                            </div>
                        </dl>
                    </div>

                    <DialogFooter className="mx-0 mb-0 gap-2 rounded-b-[var(--radius-card)] border-t border-[var(--rule)] bg-[var(--raised)]/65 px-5 py-3.5">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setPreviewOpen(false)}
                        >
                            Tutup
                        </Button>
                        <Button asChild>
                            <a href={row.href}>
                                <Download className="size-4" aria-hidden />
                                Unduh Berkas
                            </a>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
                    <DialogHeader className="min-w-0 border-b border-[var(--rule)] bg-[var(--raised)]/45 px-5 py-4 pr-12">
                        <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pill-negative-ink)]">
                                <AlertTriangle
                                    className="size-3"
                                    aria-hidden
                                />
                                Hapus Permanen
                            </span>
                        </div>
                        <DialogTitle className="mt-1.5 text-[15.5px] font-semibold">
                            Hapus berkas unggahan?
                        </DialogTitle>
                        <DialogDescription className="text-[12.5px]">
                            Tindakan ini tidak dapat dibatalkan dan dicatat di
                            Audit Log.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4 text-[13px] leading-relaxed text-muted-foreground">
                        Berkas{' '}
                        <strong className="break-words text-foreground">
                            {row.fileName}
                        </strong>{' '}
                        ({formatBytes(row.fileSize)}) akan dihapus permanen dari
                        penyimpanan server dan database.
                    </div>

                    <DialogFooter className="mx-0 mb-0 gap-2 rounded-b-[var(--radius-card)] border-t border-[var(--rule)] bg-[var(--raised)]/65 px-5 py-3.5">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setConfirmOpen(false)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={handleDelete}
                            disabled={pending}
                        >
                            {pending ? 'Menghapus…' : 'Ya, Hapus Permanen'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
