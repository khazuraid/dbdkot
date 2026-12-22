'use client';

import { Edit3, Eye, Loader2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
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
import { deletePeAction } from './actions';

export function PeActionToolbar({
    peId,
    reportNumber,
    canManage = true,
    size = 'sm',
    showDetail = false,
    compactLabels = false,
    redirectTo,
}: {
    peId: string;
    reportNumber?: string;
    canManage?: boolean;
    size?: 'sm' | 'default';
    showDetail?: boolean;
    compactLabels?: boolean;
    redirectTo?: string;
}) {
    const router = useRouter();
    const [isDeleting, startDeleteTransition] = useTransition();
    const [deleteOpen, setDeleteOpen] = useState(false);

    if (!canManage && !showDetail) return null;

    const handleDelete = () => {
        startDeleteTransition(async () => {
            const res = await deletePeAction(peId);
            if (res.ok) {
                toast.success(
                    reportNumber
                        ? `Data PE untuk ${reportNumber} berhasil dihapus`
                        : 'Data PE berhasil dihapus',
                );
                setDeleteOpen(false);
                if (redirectTo) {
                    router.push(redirectTo);
                } else {
                    router.refresh();
                }
            } else {
                toast.error(res.error || 'Gagal menghapus data PE');
            }
        });
    };

    return (
        <div
            className={
                compactLabels
                    ? 'flex items-center gap-1'
                    : 'flex items-center gap-1.5'
            }
        >
            {showDetail && (
                <Button
                    asChild
                    variant="outline"
                    size={size}
                    className="h-7 gap-1 border-[var(--border)] px-2 text-xs font-medium hover:bg-[var(--raised)]"
                >
                    <Link href={`/pe/${peId}`} title="Detail PE">
                        <Eye className="size-3 text-foreground" />
                        <span>{compactLabels ? 'Detail' : 'Detail PE'}</span>
                    </Link>
                </Button>
            )}

            {canManage && (
                <>
                    <Button
                        asChild
                        variant="outline"
                        size={size}
                        className="h-7 gap-1 border-[var(--border)] px-2 text-xs font-medium hover:bg-[var(--raised)]"
                    >
                        <Link href={`/pe/${peId}/edit`} title="Edit PE">
                            <Edit3 className="size-3 text-foreground" />
                            <span>{compactLabels ? 'Edit' : 'Edit PE'}</span>
                        </Link>
                    </Button>

                    <AlertDialog
                        open={deleteOpen}
                        onOpenChange={(open) => {
                            if (!isDeleting) setDeleteOpen(open);
                        }}
                    >
                        <AlertDialogTrigger asChild>
                            <Button
                                variant="outline"
                                size={size}
                                disabled={isDeleting}
                                title="Hapus PE"
                                aria-label="Hapus PE"
                                className="h-7 gap-1 border-rose-300 px-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800/40 dark:text-rose-400 dark:hover:bg-rose-950/20"
                            >
                                <Trash2 className="size-3" />
                                <span>
                                    {compactLabels ? 'Hapus' : 'Hapus PE'}
                                </span>
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>
                                    Hapus Data Penyelidikan Epidemiologi (PE)?
                                </AlertDialogTitle>
                                <AlertDialogDescription className="text-xs leading-relaxed text-muted-foreground">
                                    Apakah Anda yakin ingin menghapus data hasil
                                    PE{' '}
                                    {reportNumber && (
                                        <span>
                                            untuk laporan{' '}
                                            <strong>{reportNumber}</strong>
                                        </span>
                                    )}
                                    ? Data survei jentik rumah tangga dan
                                    rekomendasi terkait akan dihapus, dan status
                                    laporan kasus akan dikembalikan ke antrian
                                    siap diselidiki.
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
                                    className="gap-1.5 bg-rose-600 font-medium text-white hover:bg-rose-700"
                                >
                                    {isDeleting ? (
                                        <>
                                            <Loader2 className="size-3.5 animate-spin" />
                                            <span>Menghapus…</span>
                                        </>
                                    ) : (
                                        <>
                                            <Trash2 className="size-3.5" />
                                            <span>Ya, Hapus Data PE</span>
                                        </>
                                    )}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </>
            )}
        </div>
    );
}
