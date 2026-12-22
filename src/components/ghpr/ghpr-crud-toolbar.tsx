'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Edit3, Loader2, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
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
import {
    deleteGhprReportAction,
    submitDraftGhprAction,
} from '@/app/(dashboard)/ghpr/actions';

/**
 * Toolbar aksi CRUD laporan GHPR (Kirim Draf, Ubah, Hapus).
 */
export function GhprCrudToolbar({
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
            const res = await deleteGhprReportAction(reportId);
            if (res.ok) {
                toast.success(
                    isDraft
                        ? `Draf GHPR ${reportNumber} berhasil dihapus`
                        : `Laporan GHPR ${reportNumber} berhasil dihapus`,
                );
                setDeleteOpen(false);
                router.push('/ghpr');
                router.refresh();
            } else {
                toast.error(res.error || 'Gagal menghapus laporan GHPR.');
            }
        });
    };

    const handleSubmitNow = () => {
        startSubmitTransition(async () => {
            const res = await submitDraftGhprAction(reportId);
            if (res.ok) {
                toast.success(
                    `Laporan GHPR ${reportNumber} berhasil dikirim!`,
                    {
                        description:
                            'Notifikasi WhatsApp & in-app otomatis dikirim sesuai wilayah dan Rabies Center.',
                    },
                );
                setSubmitOpen(false);
                router.refresh();
            } else {
                toast.error(res.error || 'Gagal mengirim draf laporan GHPR.');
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
                            className="active:scale-[0.97]"
                        >
                            <Send className="size-3.5" aria-hidden />
                            Kirim Laporan
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                Kirim Draf Laporan GHPR {reportNumber}?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                Setelah dikirim, kasus akan diteruskan ke
                                Puskesmas wilayah domisili, Rabies Center
                                (jika ada), dan Dinas Kesehatan disertai
                                notifikasi WhatsApp otomatis.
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
                                className="bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent)]/90"
                            >
                                {isSubmitting && (
                                    <Loader2
                                        className="mr-1.5 size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                )}
                                Kirim Sekarang
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}

            <Button asChild size="sm" variant="outline">
                <Link href={`/ghpr/${reportId}/edit`}>
                    <Edit3 className="size-3.5" aria-hidden />
                    Ubah Data
                </Link>
            </Button>

            <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <AlertDialogTrigger asChild>
                    <Button
                        size="sm"
                        variant="outline"
                        className="border-[var(--pill-negative-border)] text-[var(--negative)] hover:bg-[var(--pill-negative-bg)] active:scale-[0.97]"
                    >
                        <Trash2 className="size-3.5" aria-hidden />
                        Hapus
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Hapus Laporan GHPR {reportNumber}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Tindakan ini menghapus data kasus, jadwal VAR, dan
                            riwayat tindak lanjut terkait secara permanen dari
                            daftar aktif.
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
                            className="bg-[var(--negative)] text-white hover:bg-[var(--negative)]/90"
                        >
                            {isDeleting && (
                                <Loader2
                                    className="mr-1.5 size-3.5 animate-spin"
                                    aria-hidden
                                />
                            )}
                            Ya, Hapus Laporan
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
