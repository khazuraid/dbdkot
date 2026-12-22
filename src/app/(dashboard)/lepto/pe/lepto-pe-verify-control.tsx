'use client';

import { Check, Loader2, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { verifyLeptoAction } from '@/app/(dashboard)/lepto/actions';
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
import { Textarea } from '@/components/ui/textarea';

export function LeptoPeVerifyControl({
    reportId,
    reportNumber,
}: {
    reportId: string;
    reportNumber: string;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [open, setOpen] = useState<'VERIFY' | 'CLOSE' | 'REJECT' | null>(
        null,
    );
    const [notes, setNotes] = useState('');

    function submitDecision(decision: 'VERIFY' | 'CLOSE' | 'REJECT') {
        if (decision === 'REJECT' && notes.trim().length < 3) {
            toast.error('Tulis alasan pengembalian minimal 3 karakter.');
            return;
        }
        startTransition(async () => {
            const res = await verifyLeptoAction({
                id: reportId,
                decision,
                notes: notes.trim() || undefined,
            });
            if (res.ok) {
                toast.success(
                    decision === 'VERIFY'
                        ? `PE ${reportNumber} terverifikasi.`
                        : decision === 'CLOSE'
                          ? `Kasus ${reportNumber} dinyatakan tuntas & ditutup.`
                          : `PE ${reportNumber} dikembalikan ke Puskesmas.`,
                );
                setOpen(null);
                setNotes('');
                router.refresh();
            } else {
                toast.error(res.error);
            }
        });
    }

    return (
        <>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
                <Button
                    type="button"
                    size="xs"
                    disabled={pending}
                    onClick={() => {
                        setNotes('');
                        setOpen('VERIFY');
                    }}
                >
                    <Check className="size-3" aria-hidden />
                    Verifikasi
                </Button>
                <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                        setNotes('');
                        setOpen('CLOSE');
                    }}
                >
                    Tutup
                </Button>
                <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="text-[var(--negative)]"
                    disabled={pending}
                    onClick={() => {
                        setNotes('');
                        setOpen('REJECT');
                    }}
                >
                    <RotateCcw className="size-3" aria-hidden />
                    Kembalikan
                </Button>
            </div>

            <Dialog
                open={open !== null}
                onOpenChange={(next) => !next && setOpen(null)}
            >
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {open === 'VERIFY'
                                ? `Verifikasi PE ${reportNumber}`
                                : open === 'CLOSE'
                                  ? `Tutup Kasus ${reportNumber}`
                                  : `Kembalikan PE ${reportNumber}`}
                        </DialogTitle>
                        <DialogDescription>
                            {open === 'VERIFY'
                                ? 'Hasil PE dinyatakan valid dan siap diarsipkan atau dipantau.'
                                : open === 'CLOSE'
                                  ? 'Kasus dinyatakan tuntas & diarsipkan.'
                                  : 'Hasil PE dikembalikan ke Puskesmas untuk dilengkapi.'}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor={`lepto-pe-verify-notes-${reportId}`}>
                            {open === 'REJECT'
                                ? 'Alasan pengembalian *'
                                : 'Catatan verifikasi (opsional)'}
                        </Label>
                        <Textarea
                            id={`lepto-pe-verify-notes-${reportId}`}
                            rows={3}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder={
                                open === 'REJECT'
                                    ? 'Contoh: lengkapi tabel pengambilan spesimen.'
                                    : 'Catatan tindak lanjut bila ada.'
                            }
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setOpen(null)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        {open && (
                            <Button
                                type="button"
                                size="sm"
                                variant={
                                    open === 'REJECT'
                                        ? 'destructive'
                                        : 'default'
                                }
                                disabled={pending}
                                onClick={() => submitDecision(open)}
                            >
                                {pending ? (
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                ) : null}
                                {open === 'VERIFY'
                                    ? 'Konfirmasi Verifikasi'
                                    : open === 'CLOSE'
                                      ? 'Tutup Kasus'
                                      : 'Kirim Pengembalian'}
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
