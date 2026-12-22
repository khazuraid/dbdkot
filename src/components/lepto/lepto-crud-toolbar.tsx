'use client';

import {
    Check,
    Loader2,
    RotateCcw,
    Send,
    Share2,
    Trash2,
    X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    acceptLeptoAction,
    deleteLeptoAction,
    disposeCrossBorderLeptoAction,
    reassignLeptoAction,
    rejectLeptoAction,
    submitLeptoDraftAction,
    verifyLeptoAction,
} from '@/app/(dashboard)/lepto/actions';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { LeptoReportStatus } from '@/lib/domain/lepto-labels';

export function LeptoCrudToolbar({
    reportId,
    status,
    assignedPuskesmasId,
    canAccept,
    canReject,
    canSubmitDraft,
    canDelete,
    canVerify,
    canEditCase,
    puskesmasOptions,
}: {
    reportId: string;
    status: LeptoReportStatus;
    assignedPuskesmasId: string | null;
    canAccept: boolean;
    canReject: boolean;
    canSubmitDraft: boolean;
    canDelete: boolean;
    canVerify: boolean;
    canEditCase: boolean;
    puskesmasOptions?: Array<{ id: string; name: string }>;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [dialog, setDialog] = useState<
        'reject' | 'verify' | 'reassign' | 'dispose' | 'delete' | null
    >(null);
    const [reason, setReason] = useState('');
    const [notes, setNotes] = useState('');
    const [targetPkm, setTargetPkm] = useState('');
    const [busy, setBusy] = useState(false);

    function closeDialog() {
        setDialog(null);
        setReason('');
        setNotes('');
        setTargetPkm('');
    }

    function runAction(
        fn: () => Promise<{ ok: boolean; error?: string }>,
        options?: { redirectTo?: string; successMessage?: string },
    ) {
        setBusy(true);
        startTransition(async () => {
            const res = await fn();
            setBusy(false);
            if (res.ok) {
                toast.success(options?.successMessage ?? 'Berhasil.');
                closeDialog();
                if (options?.redirectTo) {
                    router.push(options.redirectTo);
                }
                router.refresh();
            } else {
                toast.error(res.error ?? 'Gagal.');
            }
        });
    }

    const showSubmitDraft = canSubmitDraft && status === 'DRAFT';
    const showAccept =
        canAccept && status === 'ASSIGNED' && Boolean(assignedPuskesmasId);
    const showReject =
        canReject &&
        (status === 'ASSIGNED' || status === 'ACCEPTED') &&
        Boolean(assignedPuskesmasId);
    const showVerify =
        canVerify &&
        (status === 'FOLLOW_UP_COMPLETED' ||
            status === 'VERIFIED' ||
            status === 'IN_FOLLOW_UP');
    const showDelete = canDelete && canEditCase;

    if (
        !showSubmitDraft &&
        !showAccept &&
        !showReject &&
        !showVerify &&
        !canVerify &&
        !showDelete
    ) {
        return null;
    }

    return (
        <>
            <div className="flex flex-wrap items-center gap-2">
                {showSubmitDraft && (
                    <Button
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                            runAction(
                                async () => {
                                    const res =
                                        await submitLeptoDraftAction(reportId);
                                    return res.ok
                                        ? { ok: true }
                                        : { ok: false, error: res.error };
                                },
                                {
                                    successMessage:
                                        'Draf laporan berhasil dikirim.',
                                },
                            )
                        }
                    >
                        {pending ? (
                            <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                            <Send className="size-3.5" aria-hidden />
                        )}
                        Kirim Draf
                    </Button>
                )}
                {showAccept && (
                    <Button
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                            runAction(async () => {
                                const res = await acceptLeptoAction(reportId);
                                return res.ok
                                    ? { ok: true }
                                    : { ok: false, error: res.error };
                            })
                        }
                    >
                        {pending ? (
                            <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                            <Check className="size-3.5" aria-hidden />
                        )}
                        Terima Penugasan
                    </Button>
                )}
                {showReject && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setDialog('reject')}
                    >
                        <X className="size-3.5" aria-hidden />
                        Kembalikan
                    </Button>
                )}
                {canVerify && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setDialog('reassign')}
                    >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Disposisi Ulang
                    </Button>
                )}
                {canVerify && status === 'CROSS_BORDER_PENDING' && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setDialog('dispose')}
                    >
                        <Share2 className="size-3.5" aria-hidden />
                        Teruskan Dinkes Daerah
                    </Button>
                )}
                {showVerify && (
                    <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => setDialog('verify')}
                    >
                        <Check className="size-3.5" aria-hidden />
                        Verifikasi / Tutup
                    </Button>
                )}
                {showDelete && (
                    <Button
                        size="sm"
                        variant="outline"
                        className="text-[var(--negative)]"
                        disabled={pending}
                        onClick={() => setDialog('delete')}
                    >
                        <Trash2 className="size-3.5" aria-hidden />
                        Hapus
                    </Button>
                )}
            </div>

            <Dialog
                open={dialog !== null}
                onOpenChange={(o) => !o && closeDialog()}
            >
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {dialog === 'reject'
                                ? 'Kembalikan Laporan'
                                : dialog === 'verify'
                                  ? 'Verifikasi Hasil PE'
                                  : dialog === 'reassign'
                                    ? 'Disposisi Ulang ke Puskesmas'
                                    : dialog === 'dispose'
                                      ? 'Teruskan ke Dinkes Daerah'
                                      : 'Hapus Laporan'}
                        </DialogTitle>
                        <DialogDescription>
                            {dialog === 'reject'
                                ? 'Kasus dikembalikan ke Dinkes untuk disposisi ulang.'
                                : dialog === 'verify'
                                  ? 'Pilih VERIFIED (terverifikasi), CLOSE (tuntas & arsip), atau kembalikan ke Puskesmas.'
                                  : dialog === 'dispose'
                                    ? 'Laporan diarsipkan sebagai terus-terusan ke Dinkes daerah domisili.'
                                    : dialog === 'reassign'
                                      ? 'Pilih Puskesmas wilayah tujuan penugasan.'
                                      : 'Tindakan permanen — laporan dan PE terkait terhapus.'}
                        </DialogDescription>
                    </DialogHeader>

                    {dialog === 'reject' && (
                        <div className="space-y-2">
                            <Label htmlFor="lepto-reject-reason">
                                Alasan *
                            </Label>
                            <Textarea
                                id="lepto-reject-reason"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Contoh: di luar wilayah kerja Puskesmas"
                                className="min-h-[72px]"
                            />
                        </div>
                    )}
                    {dialog === 'verify' && (
                        <div className="space-y-2">
                            <Label htmlFor="lepto-verify-notes">
                                Catatan (opsional)
                            </Label>
                            <Textarea
                                id="lepto-verify-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                className="min-h-[72px]"
                            />
                        </div>
                    )}
                    {dialog === 'dispose' && (
                        <div className="space-y-2">
                            <Label htmlFor="lepto-dispose-notes">
                                Catatan disposisi *
                            </Label>
                            <Textarea
                                id="lepto-dispose-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                className="min-h-[72px]"
                            />
                        </div>
                    )}
                    {dialog === 'reassign' && (
                        <div className="space-y-2">
                            <Label>Puskesmas Tujuan *</Label>
                            <Select
                                value={targetPkm}
                                onValueChange={setTargetPkm}
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Pilih Puskesmas" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(puskesmasOptions ?? []).map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={closeDialog}
                        >
                            Batal
                        </Button>
                        {dialog === 'reject' && (
                            <Button
                                size="sm"
                                variant="destructive"
                                disabled={busy || reason.trim().length < 3}
                                onClick={() =>
                                    runAction(async () => {
                                        const res = await rejectLeptoAction({
                                            id: reportId,
                                            reason: reason.trim(),
                                            category: 'OUT_OF_AREA',
                                        });
                                        return res.ok
                                            ? { ok: true }
                                            : { ok: false, error: res.error };
                                    })
                                }
                            >
                                Kembalikan
                            </Button>
                        )}
                        {dialog === 'verify' && (
                            <div className="flex gap-2">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() =>
                                        runAction(async () => {
                                            const res = await verifyLeptoAction(
                                                {
                                                    id: reportId,
                                                    decision: 'REJECT',
                                                    notes: notes.trim(),
                                                },
                                            );
                                            return res.ok
                                                ? { ok: true }
                                                : {
                                                      ok: false,
                                                      error: res.error,
                                                  };
                                        })
                                    }
                                >
                                    Kembalikan
                                </Button>
                                <Button
                                    size="sm"
                                    disabled={busy}
                                    onClick={() =>
                                        runAction(async () => {
                                            const res = await verifyLeptoAction(
                                                {
                                                    id: reportId,
                                                    decision: 'VERIFY',
                                                    notes: notes.trim(),
                                                },
                                            );
                                            return res.ok
                                                ? { ok: true }
                                                : {
                                                      ok: false,
                                                      error: res.error,
                                                  };
                                        })
                                    }
                                >
                                    Verifikasi
                                </Button>
                                <Button
                                    size="sm"
                                    disabled={busy}
                                    onClick={() =>
                                        runAction(async () => {
                                            const res = await verifyLeptoAction(
                                                {
                                                    id: reportId,
                                                    decision: 'CLOSE',
                                                    notes: notes.trim(),
                                                },
                                            );
                                            return res.ok
                                                ? { ok: true }
                                                : {
                                                      ok: false,
                                                      error: res.error,
                                                  };
                                        })
                                    }
                                >
                                    Tutup
                                </Button>
                            </div>
                        )}
                        {dialog === 'reassign' && (
                            <Button
                                size="sm"
                                disabled={busy || !targetPkm}
                                onClick={() =>
                                    runAction(async () => {
                                        const res = await reassignLeptoAction({
                                            id: reportId,
                                            puskesmasId: targetPkm,
                                        });
                                        return res.ok
                                            ? { ok: true }
                                            : { ok: false, error: res.error };
                                    })
                                }
                            >
                                Disposisikan
                            </Button>
                        )}
                        {dialog === 'dispose' && (
                            <Button
                                size="sm"
                                disabled={busy || notes.trim().length < 3}
                                onClick={() =>
                                    runAction(async () => {
                                        const res =
                                            await disposeCrossBorderLeptoAction(
                                                {
                                                    id: reportId,
                                                    notes: notes.trim(),
                                                },
                                            );
                                        return res.ok
                                            ? { ok: true }
                                            : { ok: false, error: res.error };
                                    })
                                }
                            >
                                Teruskan
                            </Button>
                        )}
                        {dialog === 'delete' && (
                            <Button
                                size="sm"
                                variant="destructive"
                                disabled={busy}
                                onClick={() =>
                                    runAction(
                                        async () => {
                                            const res =
                                                await deleteLeptoAction(
                                                    reportId,
                                                );
                                            return res.ok
                                                ? { ok: true }
                                                : {
                                                      ok: false,
                                                      error: res.error,
                                                  };
                                        },
                                        {
                                            redirectTo: '/lepto',
                                            successMessage:
                                                'Laporan berhasil dihapus.',
                                        },
                                    )
                                }
                            >
                                Hapus Permanen
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
