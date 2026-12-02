'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, MapPin, RotateCcw } from 'lucide-react';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
    disposeCrossBorderQueueAction,
    reassignReportAction,
} from '@/app/(dashboard)/actions';
import type { ReportStatus } from '@/lib/domain/report-labels';

export type PuskesmasOption = { id: string; name: string };

/**
 * Control for a report in the Koreksi Wilayah queue:
 * - Auto-match by stored kelurahan coverage
 * - Assign manually to a chosen Puskesmas
 * - For CROSS_BORDER_PENDING: archive as out-of-region with mandatory notes
 */
export function ReassignControl({
    reportId,
    reportNumber,
    status,
    kelurahan,
    kota,
    options,
}: {
    reportId: string;
    reportNumber: string;
    status?: ReportStatus;
    kelurahan: string | null;
    kota?: string | null;
    options: PuskesmasOption[];
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [archiveOpen, setArchiveOpen] = useState(false);
    const [target, setTarget] = useState('');
    const [targetCity, setTargetCity] = useState(kota ?? '');
    const [archiveNotes, setArchiveNotes] = useState('');
    const [pending, startTransition] = useTransition();

    const isArchived = status === 'ARCHIVED_CROSS_BORDER';
    const isCrossBorder = status === 'CROSS_BORDER_PENDING';
    const canDisposeCrossBorder =
        !isArchived &&
        (status === 'CROSS_BORDER_PENDING' ||
            status === 'PUSKESMAS_REJECTED' ||
            status === 'SUBMITTED' ||
            status === 'ASSIGNED');

    function submit(puskesmasId: string) {
        startTransition(async () => {
            const result = await reassignReportAction(reportId, puskesmasId);
            if (!result.ok) {
                toast.error(result.error ?? 'Gagal menugaskan.');
                return;
            }
            toast.success(
                puskesmasId
                    ? `${reportNumber} berhasil ditugaskan ke Puskesmas.`
                    : `Pencocokan otomatis ${reportNumber} berhasil.`,
                {
                    action: {
                        label: 'Lihat laporan',
                        onClick: () => router.push(`/laporan/${reportId}`),
                    },
                },
            );
            setOpen(false);
            router.refresh();
        });
    }

    function submitArchive() {
        const clean = archiveNotes.trim();
        if (clean.length < 5) {
            toast.error('Alasan arsip wajib diisi minimal 5 karakter.');
            return;
        }
        startTransition(async () => {
            const result = await disposeCrossBorderQueueAction(
                reportId,
                clean,
                targetCity.trim() || undefined,
            );
            if (!result.ok) {
                toast.error(result.error ?? 'Gagal mengarsipkan laporan.');
                return;
            }
            toast.success(
                `${reportNumber} didisposisikan & diarsipkan sebagai kasus luar wilayah.`,
                {
                    action: {
                        label: 'Lihat laporan',
                        onClick: () => router.push(`/laporan/${reportId}`),
                    },
                },
            );
            setArchiveOpen(false);
            setArchiveNotes('');
            router.refresh();
        });
    }

    if (isArchived) {
        return (
            <span className="text-[12px] text-muted-foreground">
                Diarsipkan
            </span>
        );
    }

    return (
        <>
            <div className="flex flex-wrap justify-end gap-1.5">
                {!isCrossBorder && (
                    <Button
                        size="xs"
                        variant="outline"
                        disabled={pending}
                        onClick={() => submit('')}
                    >
                        <RotateCcw aria-hidden /> Cocokkan
                    </Button>
                )}
                <Button
                    size="xs"
                    disabled={pending || options.length === 0}
                    onClick={() => setOpen(true)}
                >
                    <MapPin aria-hidden /> Pilih puskesmas
                </Button>
                {canDisposeCrossBorder && (
                    <Button
                        size="xs"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setArchiveOpen(true)}
                    >
                        <Archive aria-hidden /> Disposisi luar kota
                    </Button>
                )}
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle className="text-[16px]">
                            Tugaskan {reportNumber}
                        </DialogTitle>
                        <DialogDescription className="text-[12.5px]">
                            {isCrossBorder
                                ? 'Laporan lintas batas ini akan dialihkan langsung ke Puskesmas terpilih di Kota Cirebon.'
                                : 'Puskesmas terpilih akan mendapat cakupan kelurahan ini bila belum dimiliki Puskesmas lain, lalu laporan langsung dialihkan ke sana.'}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/55 px-3.5 py-2.5 text-[12.5px]">
                            <div>
                                <dt className="text-muted-foreground">
                                    No. laporan
                                </dt>
                                <dd className="mt-0.5 font-mono font-medium text-foreground">
                                    {reportNumber}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    Kelurahan / Kota
                                </dt>
                                <dd className="mt-0.5 font-medium text-foreground">
                                    {kelurahan ?? '—'}
                                    {kota ? ` · ${kota}` : ''}
                                </dd>
                            </div>
                        </dl>

                        <div className="space-y-1.5">
                            <label
                                htmlFor={`puskesmas-${reportId}`}
                                className="block text-[12.5px] font-medium text-foreground"
                            >
                                Puskesmas tujuan
                            </label>
                            <Select value={target} onValueChange={setTarget}>
                                <SelectTrigger
                                    id={`puskesmas-${reportId}`}
                                    aria-label="Puskesmas tujuan"
                                    className="w-full"
                                >
                                    <SelectValue placeholder="Pilih puskesmas…" />
                                </SelectTrigger>
                                <SelectContent>
                                    {options.map((o) => (
                                        <SelectItem key={o.id} value={o.id}>
                                            {o.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setOpen(false)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        <Button
                            disabled={pending || !target}
                            onClick={() => submit(target)}
                        >
                            {pending ? 'Menugaskan…' : 'Tugaskan'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {canDisposeCrossBorder && (
                <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
                    <DialogContent className="sm:max-w-[460px]">
                        <DialogHeader>
                            <DialogTitle className="text-[16px]">
                                Disposisi &amp; arsipkan kasus luar wilayah
                            </DialogTitle>
                            <DialogDescription className="text-[12.5px]">
                                Kasus {reportNumber} ({kota ?? 'luar kota'}) akan
                                ditandai selesai diteruskan ke Dinas Kesehatan
                                Kota/Kabupaten tujuan dan dipindahkan ke tab
                                Diarsipkan.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <label
                                    htmlFor={`archive-city-${reportId}`}
                                    className="block text-[12.5px] font-medium text-foreground"
                                >
                                    Dinkes Kota / Kabupaten tujuan
                                </label>
                                <Input
                                    id={`archive-city-${reportId}`}
                                    value={targetCity}
                                    onChange={(e) =>
                                        setTargetCity(e.target.value)
                                    }
                                    placeholder="Contoh: Kabupaten Cirebon"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label
                                    htmlFor={`archive-notes-${reportId}`}
                                    className="block text-[12.5px] font-medium text-foreground"
                                >
                                    Catatan disposisi / nomor surat rujukan{' '}
                                    <span className="text-rose-600">*</span>
                                </label>
                                <Textarea
                                    id={`archive-notes-${reportId}`}
                                    value={archiveNotes}
                                    onChange={(e) =>
                                        setArchiveNotes(e.target.value)
                                    }
                                    placeholder="Contoh: Diteruskan ke Dinkes Kabupaten Cirebon via WA/surat resmi tanggal …"
                                    rows={3}
                                />
                                <p className="text-[11.5px] text-muted-foreground">
                                    Minimal 5 karakter. Dicatat ke audit log
                                    sistem.
                                </p>
                            </div>
                        </div>

                        <DialogFooter>
                            <Button
                                variant="outline"
                                onClick={() => setArchiveOpen(false)}
                                disabled={pending}
                            >
                                Batal
                            </Button>
                            <Button
                                variant="destructive"
                                disabled={
                                    pending || archiveNotes.trim().length < 5
                                }
                                onClick={submitArchive}
                            >
                                {pending ? 'Mengarsipkan…' : 'Arsipkan kasus'}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
