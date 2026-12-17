'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Edit3, Loader2, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
    deletePaghbtbAction,
    submitDraftPaghbtbAction,
} from '@/app/(dashboard)/paghbtb/actions';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

/**
 * Toolbar aksi CRUD laporan PAGHBTB (Kirim Draf, Ubah, Hapus).
 */
export function PaghbtbCrudToolbar({
    reportId,
    reportNumber,
    canManage,
    isDraft,
}: {
    reportId: string;
    reportNumber: string;
    canManage: boolean;
    isDraft: boolean;
}) {
    const router = useRouter();
    const [isDeleting, startDeleteTransition] = useTransition();
    const [isSubmitting, startSubmitTransition] = useTransition();
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [submitOpen, setSubmitOpen] = useState(false);

    if (!canManage) return null;

    const handleDelete = () => {
        startDeleteTransition(async () => {
            const res = await deletePaghbtbAction(reportId);
            if (res.ok) {
                toast.success(
                    isDraft
                        ? `Draf PAGHBTB ${reportNumber} berhasil dihapus`
                        : `Laporan PAGHBTB ${reportNumber} berhasil dihapus`,
                );
                setDeleteOpen(false);
                router.push('/paghbtb');
                router.refresh();
            } else {
                toast.error(res.error || 'Gagal menghapus laporan PAGHBTB.');
            }
        });
    };

    const handleSubmitNow = () => {
        startSubmitTransition(async () => {
            const res = await submitDraftPaghbtbAction(reportId);
            if (res.ok) {
                toast.success(
                    `Laporan PAGHBTB ${reportNumber} berhasil dikirim!`,
                    {
                        description:
                            'Notifikasi WhatsApp & in-app otomatis dikirim sesuai wilayah Puskesmas domisili.',
                    },
                );
                setSubmitOpen(false);
                router.refresh();
            } else {
                toast.error(
                    res.error || 'Gagal mengirim draf laporan PAGHBTB.',
                );
            }
        });
    };

    return (
        <div className="flex flex-wrap items-center gap-2">
            {isDraft && (
                <AlertDialog open={submitOpen} onOpenChange={setSubmitOpen}>
                    <AlertDialogTrigger asChild>
                        <Button
                            size="sm"
                            className="bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
                        >
                            <Send className="size-3.5" aria-hidden />
                            Kirim Laporan
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                Kirim Draf Laporan PAGHBTB {reportNumber}?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                Setelah dikirim, kasus akan otomatis didisposisi
                                ke Puskesmas domisili (atau Dinkes bila lintas
                                wilayah) dan memicu notifikasi WhatsApp &amp;
                                in-app.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isSubmitting}>
                                Batal
                            </AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => {
                                    e.preventDefault();
                                    handleSubmitNow();
                                }}
                                disabled={isSubmitting}
                                className="bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2
                                            className="size-3.5 animate-spin"
                                            aria-hidden
                                        />
                                        Mengirim…
                                    </>
                                ) : (
                                    <>
                                        <Send className="size-3.5" aria-hidden />
                                        Ya, Kirim Sekarang
                                    </>
                                )}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}

            <Button asChild size="sm" variant="outline">
                <Link href={`/paghbtb/${reportId}/edit`}>
                    <Edit3 className="size-3.5" aria-hidden />
                    {isDraft ? 'Lanjutkan Draf / Ubah' : 'Ubah Laporan'}
                </Link>
            </Button>

            <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <AlertDialogTrigger asChild>
                    <Button
                        size="sm"
                        variant="outline"
                        className="border-[var(--bad)]/40 text-[var(--bad)] hover:bg-[var(--bad)]/10"
                    >
                        <Trash2 className="size-3.5" aria-hidden />
                        Hapus
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Hapus Laporan PAGHBTB {reportNumber}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Data pasien dan rincian pencatatan pada laporan ini
                            akan dihapus permanen. Tindakan ini dicatat dalam
                            audit log dan tidak dapat dibatalkan.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isDeleting}>
                            Batal
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleDelete();
                            }}
                            disabled={isDeleting}
                            className="bg-[var(--bad)] text-white hover:bg-[var(--bad)]/90"
                        >
                            {isDeleting ? (
                                <>
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                    Menghapus…
                                </>
                            ) : (
                                'Ya, Hapus Laporan'
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
