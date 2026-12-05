'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    FileDown,
    Loader2,
    Pencil,
    Send,
    Trash2,
    XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { AbjSurveyStatus } from '@/lib/domain/abj-labels';
import {
    deleteAbjSurveyAction,
    submitAbjSurveyAction,
    verifyAbjSurveyAction,
} from '@/app/(dashboard)/abj/actions';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function AbjDetailActions({
    id,
    surveyNumber,
    status,
    canEdit,
    canSubmit,
    canVerify,
}: {
    id: string;
    surveyNumber: string;
    status: AbjSurveyStatus;
    canEdit: boolean;
    canSubmit: boolean;
    canVerify: boolean;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [pendingAction, setPendingAction] = useState<
        'submit' | 'delete' | 'verify' | 'reject' | null
    >(null);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [notes, setNotes] = useState('');
    const [noteError, setNoteError] = useState<string | null>(null);
    const notesRef = useRef<HTMLTextAreaElement>(null);

    function handleSubmit() {
        setPendingAction('submit');
        startTransition(async () => {
            try {
                const res = await submitAbjSurveyAction(id);
                if (!res.ok) toast.error(res.error);
                else {
                    toast.success('Laporan ABJ berhasil dikirim ke Dinkes.');
                    router.refresh();
                }
            } finally {
                setPendingAction(null);
            }
        });
    }

    function confirmDelete() {
        setPendingAction('delete');
        startTransition(async () => {
            try {
                const res = await deleteAbjSurveyAction(id);
                if (!res.ok) {
                    toast.error(res.error);
                    return;
                }
                setDeleteOpen(false);
                toast.success('Survei ABJ dihapus.');
                router.push('/abj');
                router.refresh();
            } finally {
                setPendingAction(null);
            }
        });
    }

    function handleVerify(decision: 'VERIFIED' | 'REJECTED') {
        if (decision === 'REJECTED' && notes.trim().length < 5) {
            setNoteError(
                'Masukkan catatan alasan revisi minimal 5 karakter sebelum mengembalikan laporan.',
            );
            notesRef.current?.focus();
            return;
        }
        setNoteError(null);
        setPendingAction(decision === 'VERIFIED' ? 'verify' : 'reject');
        startTransition(async () => {
            try {
                const res = await verifyAbjSurveyAction(id, {
                    decision,
                    notes: notes.trim(),
                });
                if (!res.ok) toast.error(res.error);
                else {
                    toast.success(
                        decision === 'VERIFIED'
                            ? 'Survei ABJ berhasil diverifikasi.'
                            : 'Survei ABJ dikembalikan ke Puskesmas untuk revisi.',
                    );
                    setNotes('');
                    router.refresh();
                }
            } finally {
                setPendingAction(null);
            }
        });
    }

    return (
        <div className="space-y-4">
            {/* Operational action buttons */}
            <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm">
                    <a
                        href={`/api/pdf/abj/${id}`}
                        target="_blank"
                        rel="noreferrer"
                    >
                        <FileDown className="size-3.5" />
                        Cetak PDF Lembar Survei
                    </a>
                </Button>
                {canEdit ? (
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/abj/${id}/edit`}>
                            <Pencil className="size-3.5" />
                            Edit Survei
                        </Link>
                    </Button>
                ) : null}
                {canSubmit ? (
                    <Button
                        type="button"
                        size="sm"
                        disabled={pending}
                        onClick={handleSubmit}
                    >
                        {pending && pendingAction === 'submit' ? (
                            <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                            <Send className="size-3.5" />
                        )}
                        Kirim ke Dinkes
                    </Button>
                ) : null}
                {canEdit ? (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => setDeleteOpen(true)}
                        className="text-[var(--negative)] hover:text-[var(--negative)]"
                    >
                        <Trash2 className="size-3.5" />
                        Hapus
                    </Button>
                ) : null}
            </div>

            <AlertDialog
                open={deleteOpen}
                onOpenChange={(open) => {
                    if (!pending) setDeleteOpen(open);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Hapus Survei ABJ?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Survei{' '}
                            <strong className="font-mono text-foreground">
                                {surveyNumber}
                            </strong>{' '}
                            akan dihapus permanen dan tidak dapat dikembalikan.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={pending}>
                            Batal
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            disabled={pending}
                            onClick={(e) => {
                                e.preventDefault();
                                confirmDelete();
                            }}
                        >
                            {pending && pendingAction === 'delete' ? (
                                <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                                <Trash2 className="size-3.5" />
                            )}
                            {pending && pendingAction === 'delete'
                                ? 'Menghapus…'
                                : 'Hapus Permanen'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Verification panel for Dinkes / Admin */}
            {canVerify && status !== 'DRAFT' ? (
                <div className="surface border-[var(--border)] p-4">
                    <h3 className="text-[13.5px] font-semibold text-foreground">
                        Panel Verifikasi Dinas Kesehatan
                    </h3>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        Setujui laporan untuk masuk ke data terverifikasi publik
                        &amp; rekap resmi, atau kembalikan dengan catatan jika
                        perlu perbaikan.
                    </p>
                    <div className="mt-3 space-y-1.5">
                        <Label htmlFor="abj-verify-notes" className="text-[12px]">
                            Catatan Verifikasi / Alasan Revisi
                        </Label>
                        <p
                            id="abj-verify-notes-hint"
                            className="text-[11.5px] text-muted-foreground"
                        >
                            Opsional saat menyetujui; wajib minimal 5 karakter
                            saat mengembalikan untuk revisi.
                        </p>
                        <Textarea
                            ref={notesRef}
                            id="abj-verify-notes"
                            rows={2}
                            placeholder="Tulis catatan verifikasi atau bagian yang perlu diperbaiki…"
                            value={notes}
                            aria-invalid={Boolean(noteError)}
                            aria-describedby={
                                noteError
                                    ? 'abj-verify-notes-hint abj-verify-notes-error'
                                    : 'abj-verify-notes-hint'
                            }
                            onChange={(e) => {
                                const next = e.target.value;
                                setNotes(next);
                                if (noteError && next.trim().length >= 5) {
                                    setNoteError(null);
                                }
                            }}
                        />
                        {noteError ? (
                            <p
                                id="abj-verify-notes-error"
                                role="alert"
                                className="text-[12px] font-medium text-[var(--negative)]"
                            >
                                {noteError}
                            </p>
                        ) : null}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            disabled={pending || status === 'VERIFIED'}
                            onClick={() => handleVerify('VERIFIED')}
                        >
                            {pending && pendingAction === 'verify' ? (
                                <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                                <CheckCircle2 className="size-3.5" />
                            )}
                            Verifikasi &amp; Setujui
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() => handleVerify('REJECTED')}
                            className="border-[var(--pill-negative-border)] text-[var(--pill-negative-ink)] hover:bg-[var(--pill-negative-bg)]"
                        >
                            {pending && pendingAction === 'reject' ? (
                                <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                                <XCircle className="size-3.5" />
                            )}
                            Kembalikan / Revisi
                        </Button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
