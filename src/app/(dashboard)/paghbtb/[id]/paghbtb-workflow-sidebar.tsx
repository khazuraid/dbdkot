'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    CheckCircle2,
    Loader2,
    RefreshCw,
    ShieldCheck,
    XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    acceptPaghbtbAction,
    disposeCrossBorderPaghbtbAction,
    reassignPaghbtbAction,
    rejectPaghbtbAction,
    verifyPaghbtbAction,
} from '@/app/(dashboard)/paghbtb/actions';
import { Button } from '@/components/ui/button';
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
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { PAGHBTB_STATUS_LABEL } from '@/lib/domain/paghbtb-labels';

export function PaghbtbWorkflowSidebar({
    detail,
    puskesmasOptions,
}: {
    detail: PaghbtbReportDetail;
    puskesmasOptions: Array<{ id: string; name: string }>;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const [rejectCategory, setRejectCategory] = useState<
        'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER'
    >('OUT_OF_AREA');
    const [rejectReason, setRejectReason] = useState('');
    const [showRejectBox, setShowRejectBox] = useState(false);

    const [reassignPkmId, setReassignPkmId] = useState(
        detail.assignedPuskesmasId ?? puskesmasOptions[0]?.id ?? '',
    );
    const [crossCity, setCrossCity] = useState(
        detail.crossBorderTargetCity ?? detail.kota ?? '',
    );
    const [crossNotes, setCrossNotes] = useState('');
    const [verifyNotes, setVerifyNotes] = useState('');

    const runAction = (fn: () => Promise<void>) => {
        startTransition(async () => {
            await fn();
        });
    };

    return (
        <aside className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                    Status &amp; Alur Disposisi Wilayah
                </h3>
                <dl className="mt-3 space-y-2 text-[12px]">
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Status Saat Ini</dt>
                        <dd className="font-semibold text-[var(--ink)]">
                            {PAGHBTB_STATUS_LABEL[detail.status]}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">Faskes Pelapor</dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {detail.sourceFacilityName ?? '-'}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                        <dt className="text-[var(--ink-3)]">
                            Puskesmas Domisili
                        </dt>
                        <dd className="text-right font-medium text-[var(--ink)]">
                            {detail.assignedPuskesmasName ?? 'Belum ditetapkan'}
                        </dd>
                    </div>
                </dl>

                {detail.rejectionReason && (
                    <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--negative)]/40 bg-[var(--pill-negative-bg)] p-2.5 text-[11.5px] text-[var(--pill-negative-ink)]">
                        <p className="font-semibold">
                            Alasan Penolakan ({detail.rejectionCategory ?? '-'})
                        </p>
                        <p className="mt-0.5">{detail.rejectionReason}</p>
                    </div>
                )}

                {detail.permissions.canAccept && (
                    <div className="mt-4">
                        <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            className="w-full bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
                            onClick={() =>
                                runAction(async () => {
                                    const res = await acceptPaghbtbAction(
                                        detail.id,
                                    );
                                    if (!res.ok) {
                                        toast.error(res.error);
                                        return;
                                    }
                                    toast.success(
                                        'Penugasan kasus PAGHBTB diterima',
                                    );
                                    router.refresh();
                                })
                            }
                        >
                            {isPending ? (
                                <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <CheckCircle2
                                    className="size-3.5"
                                    aria-hidden
                                />
                            )}
                            Terima Kasus (Wilayah Kerja Kami)
                        </Button>
                    </div>
                )}

                {detail.permissions.canReject && (
                    <div className="mt-3 border-t border-[var(--border)] pt-3">
                        {!showRejectBox ? (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="w-full border-[var(--negative)]/40 text-[var(--negative)] hover:bg-[var(--pill-negative-bg)]"
                                onClick={() => setShowRejectBox(true)}
                            >
                                <XCircle className="size-3.5" aria-hidden />
                                Tolak Alamat / Bukan Wilayah Kerja
                            </Button>
                        ) : (
                            <div className="space-y-2.5">
                                <Label className="text-[12px]">
                                    Kategori Penolakan
                                </Label>
                                <Select
                                    value={rejectCategory}
                                    onValueChange={(v) =>
                                        setRejectCategory(
                                            v as
                                                | 'OUT_OF_AREA'
                                                | 'WRONG_DATA'
                                                | 'OTHER',
                                        )
                                    }
                                >
                                    <SelectTrigger className="w-full min-w-0">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="OUT_OF_AREA">
                                            Bukan Wilayah Kerja / Alamat Berbeda
                                        </SelectItem>
                                        <SelectItem value="WRONG_DATA">
                                            Data Alamat Tidak Jelas / Keliru
                                        </SelectItem>
                                        <SelectItem value="OTHER">
                                            Lainnya
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                <Textarea
                                    rows={2}
                                    value={rejectReason}
                                    onChange={(e) =>
                                        setRejectReason(e.target.value)
                                    }
                                    placeholder="Jelaskan alasan penolakan (min. 5 karakter)…"
                                />
                                <div className="flex gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setShowRejectBox(false)}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="destructive"
                                        disabled={isPending}
                                        onClick={() =>
                                            runAction(async () => {
                                                const res =
                                                    await rejectPaghbtbAction({
                                                        id: detail.id,
                                                        reason: rejectReason,
                                                        category:
                                                            rejectCategory,
                                                    });
                                                if (!res.ok) {
                                                    toast.error(res.error);
                                                    return;
                                                }
                                                toast.success(
                                                    'Kasus dikembalikan untuk disposisi ulang',
                                                );
                                                setShowRejectBox(false);
                                                router.refresh();
                                            })
                                        }
                                    >
                                        Konfirmasi Tolak
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {detail.permissions.canVerify &&
                    puskesmasOptions.length > 0 &&
                    (detail.status === 'SUBMITTED' ||
                        detail.status === 'PUSKESMAS_REJECTED' ||
                        detail.status === 'ASSIGNED' ||
                        detail.status === 'CROSS_BORDER_PENDING') && (
                        <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                            <Label className="text-[12px] font-semibold">
                                Disposisi / Alihkan ke Puskesmas
                            </Label>
                            <Select
                                value={reassignPkmId}
                                onValueChange={setReassignPkmId}
                            >
                                <SelectTrigger className="w-full min-w-0">
                                    <SelectValue placeholder="Pilih Puskesmas" />
                                </SelectTrigger>
                                <SelectContent>
                                    {puskesmasOptions.map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="w-full"
                                disabled={isPending || !reassignPkmId}
                                onClick={() =>
                                    runAction(async () => {
                                        const res =
                                            await reassignPaghbtbAction({
                                                id: detail.id,
                                                puskesmasId: reassignPkmId,
                                            });
                                        if (!res.ok) {
                                            toast.error(res.error);
                                            return;
                                        }
                                        toast.success(
                                            'Disposisi ulang ke Puskesmas berhasil',
                                        );
                                        router.refresh();
                                    })
                                }
                            >
                                <RefreshCw className="size-3.5" aria-hidden />
                                Tetapkan Puskesmas
                            </Button>
                        </div>
                    )}

                {detail.permissions.canVerify &&
                    detail.status === 'CROSS_BORDER_PENDING' && (
                        <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--warning)]">
                                <AlertTriangle
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Disposisi Lintas Wilayah (Dinkes Daerah)
                            </p>
                            <Input
                                value={crossCity}
                                onChange={(e) => setCrossCity(e.target.value)}
                                placeholder="Kota/Kab tujuan"
                            />
                            <Textarea
                                rows={2}
                                value={crossNotes}
                                onChange={(e) => setCrossNotes(e.target.value)}
                                placeholder="Catatan koordinasi Dinkes daerah asal..."
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="w-full"
                                disabled={isPending}
                                onClick={() =>
                                    runAction(async () => {
                                        const res =
                                            await disposeCrossBorderPaghbtbAction(
                                                {
                                                    id: detail.id,
                                                    targetCity:
                                                        crossCity || undefined,
                                                    notes: crossNotes,
                                                },
                                            );
                                        if (!res.ok) {
                                            toast.error(res.error);
                                            return;
                                        }
                                        toast.success(
                                            'Kasus diarsipkan sebagai disposisi lintas wilayah',
                                        );
                                        router.refresh();
                                    })
                                }
                            >
                                Arsipkan Lintas Wilayah
                            </Button>
                        </div>
                    )}

                {detail.permissions.canVerify && (
                    <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                        <Label className="text-[12px] font-semibold">
                            Verifikasi &amp; Penutupan Dinkes
                        </Label>
                        <Textarea
                            rows={2}
                            value={verifyNotes}
                            onChange={(e) => setVerifyNotes(e.target.value)}
                            placeholder="Catatan verifikasi Dinkes (opsional)..."
                        />
                        <div className="grid grid-cols-2 gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() =>
                                    runAction(async () => {
                                        const res = await verifyPaghbtbAction({
                                            id: detail.id,
                                            decision: 'VERIFY',
                                            notes: verifyNotes || undefined,
                                        });
                                        if (!res.ok) {
                                            toast.error(res.error);
                                            return;
                                        }
                                        toast.success(
                                            'Laporan PAGHBTB terverifikasi',
                                        );
                                        router.refresh();
                                    })
                                }
                            >
                                <ShieldCheck
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Verifikasi
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                className="bg-[var(--positive)] text-white hover:bg-[var(--positive)]/90"
                                disabled={isPending}
                                onClick={() =>
                                    runAction(async () => {
                                        const res = await verifyPaghbtbAction({
                                            id: detail.id,
                                            decision: 'CLOSE',
                                            notes: verifyNotes || undefined,
                                        });
                                        if (!res.ok) {
                                            toast.error(res.error);
                                            return;
                                        }
                                        toast.success(
                                            'Kasus PAGHBTB ditutup (Tuntas)',
                                        );
                                        router.refresh();
                                    })
                                }
                            >
                                Tutup Kasus
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </aside>
    );
}
