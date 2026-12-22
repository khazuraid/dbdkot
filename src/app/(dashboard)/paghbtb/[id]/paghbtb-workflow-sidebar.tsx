'use client';

import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    Loader2,
    MapPin,
    RefreshCw,
    ShieldCheck,
    XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    acceptPaghbtbAction,
    disposeCrossBorderPaghbtbAction,
    reassignPaghbtbAction,
    rejectPaghbtbAction,
    verifyPaghbtbAction,
} from '@/app/(dashboard)/paghbtb/actions';
import {
    createInitialRevisedDomicileDraft,
    type RevisedDomicileDraft,
    RevisedDomicileFields,
    validateRevisedDomicileDraft,
} from '@/components/geo/revised-domicile-fields';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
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
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    PAGHBTB_STATUS_LABEL,
    PAGHBTB_STATUS_TONE,
} from '@/lib/domain/paghbtb-labels';
import {
    type CurrentDomicileSnapshot,
    findMatchingPuskesmasIdByKelurahan,
    type PuskesmasWithCoverageOption,
    REJECTION_CATEGORIES,
    REJECTION_CATEGORY_LABEL,
    type RejectionCategory,
    type RevisedDomicileInput,
} from '@/lib/domain/revised-domicile-contracts';

export function PaghbtbWorkflowSidebar({
    detail,
    puskesmasOptions,
    kelurahanOptions = [],
}: {
    detail: PaghbtbReportDetail;
    puskesmasOptions: PuskesmasWithCoverageOption[];
    kelurahanOptions?: KelurahanOptionWithRtRw[];
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const currentDomicile: CurrentDomicileSnapshot = {
        patientAddress: detail.patientAddress,
        kelurahan: detail.kelurahan,
        kecamatan: detail.kecamatan,
        kota: detail.kota,
        provinsi: detail.provinsi,
        rt: detail.rt,
        rw: detail.rw,
    };
    const hasGeoMaster = kelurahanOptions.length > 0;

    const [rejectCategory, setRejectCategory] =
        useState<RejectionCategory>('OUT_OF_AREA');
    const [rejectReason, setRejectReason] = useState('');
    const [addressUnknown, setAddressUnknown] = useState(false);
    const [rejectError, setRejectError] = useState<string | null>(null);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectDraft, setRejectDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'DALAM_KOTA',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );

    const [reassignPkmId, setReassignPkmId] = useState(
        () =>
            detail.assignedPuskesmasId ||
            findMatchingPuskesmasIdByKelurahan(
                detail.kelurahan,
                puskesmasOptions,
            ) ||
            puskesmasOptions[0]?.id ||
            '',
    );
    const [reviseReassignAddress, setReviseReassignAddress] = useState(false);
    const [reassignDraft, setReassignDraft] = useState<RevisedDomicileDraft>(
        () =>
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
                seedFromCurrent: true,
            }),
    );

    const [crossCity, setCrossCity] = useState(
        detail.crossBorderTargetCity ?? detail.kota ?? '',
    );
    const [crossNotes, setCrossNotes] = useState('');
    const [reviseCrossAddress, setReviseCrossAddress] = useState(false);
    const [crossDraft, setCrossDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'LUAR_WILAYAH',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );

    const [verifyNotes, setVerifyNotes] = useState('');

    const runAction = (fn: () => Promise<void>) => {
        startTransition(async () => {
            await fn();
        });
    };

    function openRejectDialog() {
        setRejectCategory('OUT_OF_AREA');
        setRejectReason('');
        setAddressUnknown(false);
        setRejectError(null);
        setRejectDraft(
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
            }),
        );
        setRejectOpen(true);
    }

    function submitReject() {
        if (rejectReason.trim().length < 5) {
            setRejectError('Alasan penolakan wajib diisi minimal 5 karakter.');
            return;
        }
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (
            hasGeoMaster &&
            rejectCategory === 'OUT_OF_AREA' &&
            !addressUnknown
        ) {
            const validated = validateRevisedDomicileDraft(rejectDraft);
            if (!validated.ok) {
                setRejectError(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        setRejectError(null);
        runAction(async () => {
            const res = await rejectPaghbtbAction({
                id: detail.id,
                reason: rejectReason.trim(),
                category: rejectCategory,
                revisedDomicile,
            });
            if (!res.ok) {
                setRejectError(res.error);
                toast.error(res.error);
                return;
            }
            toast.success(
                revisedDomicile?.scope === 'LUAR_WILAYAH'
                    ? 'Kasus ditolak & dialihkan ke Lintas Wilayah'
                    : 'Kasus dikembalikan untuk disposisi ulang',
            );
            setRejectOpen(false);
            router.refresh();
        });
    }

    const canDisposeCrossBorder =
        detail.permissions.canVerify &&
        (detail.status === 'CROSS_BORDER_PENDING' ||
            detail.status === 'PUSKESMAS_REJECTED' ||
            detail.status === 'SUBMITTED');

    const needsDisposisi =
        detail.permissions.canVerify &&
        puskesmasOptions.length > 0 &&
        (detail.status === 'SUBMITTED' ||
            detail.status === 'PUSKESMAS_REJECTED' ||
            detail.status === 'ASSIGNED' ||
            detail.status === 'CROSS_BORDER_PENDING');
    const hasWorkflowActions =
        Boolean(detail.rejectionReason) ||
        detail.permissions.canAccept ||
        detail.permissions.canReject ||
        needsDisposisi ||
        canDisposeCrossBorder ||
        detail.permissions.canVerify;

    return (
        <aside className="space-y-4 lg:self-start">
            {/* Panel 1: Alur & Disposisi Wilayah */}
            <Panel
                padded
                title="Alur & Disposisi Wilayah"
                aside={
                    <StatusText
                        tone={PAGHBTB_STATUS_TONE[detail.status] ?? 'neutral'}
                    >
                        {PAGHBTB_STATUS_LABEL[detail.status] ?? detail.status}
                    </StatusText>
                }
            >
                <ol className="relative ml-2 space-y-4 border-l border-[var(--border)] pl-5 text-[12.5px]">
                    <li className="relative">
                        <span
                            className="absolute top-1 -left-[25px] grid size-2.5 place-items-center rounded-full bg-[var(--info)] ring-4 ring-[var(--surface)]"
                            aria-hidden
                        />
                        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <Building2 className="size-3" aria-hidden />
                            1. Fasilitas Pelapor
                        </p>
                        <p className="mt-0.5 font-medium text-foreground">
                            {detail.sourceFacilityName ??
                                detail.institutionName ??
                                '—'}
                        </p>
                    </li>

                    <li className="relative">
                        <span
                            className="absolute top-1 -left-[25px] grid size-2.5 place-items-center rounded-full bg-[var(--positive)] ring-4 ring-[var(--surface)]"
                            aria-hidden
                        />
                        <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <MapPin className="size-3" aria-hidden />
                            2. Puskesmas Domisili
                        </p>
                        <p className="mt-0.5 font-medium text-foreground">
                            {detail.assignedPuskesmasName ?? 'Belum dipetakan'}
                        </p>
                    </li>
                </ol>
            </Panel>

            {/* Panel 2: Tindakan Kasus */}
            {hasWorkflowActions && (
                <Panel padded title="Tindakan Kasus">
                    <div className="space-y-4">
                        {detail.rejectionReason && (
                            <div className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-3 text-[12px] text-[var(--pill-negative-ink)]">
                                <p className="font-semibold">
                                    Alasan Penolakan (
                                    {detail.rejectionCategory ?? '-'})
                                </p>
                                <p className="mt-0.5 whitespace-pre-line">
                                    {detail.rejectionReason}
                                </p>
                            </div>
                        )}

                        {detail.permissions.canAccept && (
                            <div>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={isPending}
                                    className="w-full active:scale-[0.97]"
                                    onClick={() =>
                                        runAction(async () => {
                                            const res =
                                                await acceptPaghbtbAction(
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
                            <div className="border-t border-[var(--rule)] pt-3">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="w-full border-[var(--pill-negative-border)] text-[var(--pill-negative-ink)] hover:bg-[var(--pill-negative-bg)] active:scale-[0.97]"
                                    onClick={openRejectDialog}
                                >
                                    <XCircle
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Tolak Alamat / Bukan Wilayah Kerja
                                </Button>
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

                            {hasGeoMaster && (
                                <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-2.5 py-2 text-[11.5px]">
                                    <input
                                        type="checkbox"
                                        checked={reviseReassignAddress}
                                        disabled={isPending}
                                        onChange={(e) => {
                                            setReviseReassignAddress(
                                                e.target.checked,
                                            );
                                            if (e.target.checked) {
                                                setReassignDraft(
                                                    createInitialRevisedDomicileDraft(
                                                        {
                                                            scope: 'DALAM_KOTA',
                                                            currentDomicile,
                                                            kelurahanOptions,
                                                            puskesmasOptions,
                                                            seedFromCurrent: true,
                                                        },
                                                    ),
                                                );
                                            }
                                        }}
                                        className="size-3.5 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span className="font-medium text-foreground">
                                        Perbarui alamat domisili (Dalam Kota)
                                    </span>
                                </label>
                            )}

                            {hasGeoMaster && reviseReassignAddress && (
                                <RevisedDomicileFields
                                    value={reassignDraft}
                                    onChange={(next) => {
                                        setReassignDraft(next);
                                        if (next.puskesmasId) {
                                            setReassignPkmId(next.puskesmasId);
                                        }
                                    }}
                                    kelurahanOptions={kelurahanOptions}
                                    puskesmasOptions={puskesmasOptions}
                                    lockedScope="DALAM_KOTA"
                                    disabled={isPending}
                                    idPrefix={`paghbtb-reassign-${detail.id}`}
                                />
                            )}

                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="w-full"
                                disabled={isPending || !reassignPkmId}
                                onClick={() => {
                                    let revisedDomicile:
                                        | RevisedDomicileInput
                                        | undefined;
                                    if (reviseReassignAddress) {
                                        const validated =
                                            validateRevisedDomicileDraft(
                                                reassignDraft,
                                            );
                                        if (!validated.ok) {
                                            toast.error(validated.error);
                                            return;
                                        }
                                        revisedDomicile = validated.data;
                                    }
                                    runAction(async () => {
                                        const res = await reassignPaghbtbAction(
                                            {
                                                id: detail.id,
                                                puskesmasId: reassignPkmId,
                                                revisedDomicile,
                                            },
                                        );
                                        if (!res.ok) {
                                            toast.error(res.error);
                                            return;
                                        }
                                        toast.success(
                                            'Disposisi ulang ke Puskesmas berhasil',
                                        );
                                        router.refresh();
                                    });
                                }}
                            >
                                <RefreshCw className="size-3.5" aria-hidden />
                                Tetapkan Puskesmas
                            </Button>
                        </div>
                    )}

                {canDisposeCrossBorder && (
                    <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--warning)]">
                            <AlertTriangle className="size-3.5" aria-hidden />
                            Disposisi Lintas Wilayah (Dinkes Daerah)
                        </p>
                        <Input
                            value={crossCity}
                            readOnly={reviseCrossAddress}
                            onChange={(e) => setCrossCity(e.target.value)}
                            placeholder="Kota/Kab tujuan"
                        />

                        {hasGeoMaster && (
                            <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-2.5 py-2 text-[11.5px]">
                                <input
                                    type="checkbox"
                                    checked={reviseCrossAddress}
                                    disabled={isPending}
                                    onChange={(e) => {
                                        setReviseCrossAddress(e.target.checked);
                                        if (e.target.checked) {
                                            setCrossDraft(
                                                createInitialRevisedDomicileDraft(
                                                    {
                                                        scope: 'LUAR_WILAYAH',
                                                        currentDomicile,
                                                        kelurahanOptions,
                                                        puskesmasOptions,
                                                    },
                                                ),
                                            );
                                        }
                                    }}
                                    className="size-3.5 rounded border-[var(--border)] accent-[var(--accent)]"
                                />
                                <span className="font-medium text-foreground">
                                    Perbarui alamat luar wilayah
                                </span>
                            </label>
                        )}

                        {hasGeoMaster && reviseCrossAddress && (
                            <RevisedDomicileFields
                                value={crossDraft}
                                onChange={(next) => {
                                    setCrossDraft(next);
                                    if (next.kota) {
                                        setCrossCity(next.kota);
                                    }
                                }}
                                kelurahanOptions={kelurahanOptions}
                                puskesmasOptions={puskesmasOptions}
                                lockedScope="LUAR_WILAYAH"
                                disabled={isPending}
                                idPrefix={`paghbtb-cb-${detail.id}`}
                            />
                        )}

                        <Textarea
                            rows={2}
                            value={crossNotes}
                            onChange={(e) => setCrossNotes(e.target.value)}
                            placeholder="Catatan koordinasi Dinkes daerah asal..."
                        />
                        <p className="text-[11px] text-muted-foreground">
                            Saat diverifikasi &amp; diarsipkan, PDF resmi +
                            tautan terenkripsi (3 hari) &amp; PIN otomatis
                            dikirim via WA ke kontak di menu{' '}
                            <strong>Rujukan Luar Wilayah</strong>.
                        </p>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="w-full"
                            disabled={isPending}
                            onClick={() => {
                                let revisedDomicile:
                                    | RevisedDomicileInput
                                    | undefined;
                                if (reviseCrossAddress) {
                                    const validated =
                                        validateRevisedDomicileDraft(
                                            crossDraft,
                                        );
                                    if (!validated.ok) {
                                        toast.error(validated.error);
                                        return;
                                    }
                                    revisedDomicile = validated.data;
                                }
                                runAction(async () => {
                                    const res =
                                        await disposeCrossBorderPaghbtbAction({
                                            id: detail.id,
                                            targetCity:
                                                revisedDomicile?.kota ||
                                                crossCity ||
                                                undefined,
                                            notes: crossNotes,
                                            revisedDomicile,
                                        });
                                    if (!res.ok) {
                                        toast.error(res.error);
                                        return;
                                    }
                                    const cb = res.data.crossBorderReferral;
                                    const base =
                                        'Kasus diarsipkan sebagai disposisi lintas wilayah';
                                    if (cb?.waStatus === 'SENT_WITH_PDF') {
                                        toast.success(
                                            `${base} · PDF + tautan terenkripsi otomatis dikirim via WA ke ${cb.pdfSentCount} kontak Dinkes tujuan.`,
                                        );
                                    } else if (
                                        cb?.waStatus === 'SENT_TEXT_ONLY'
                                    ) {
                                        toast.success(
                                            `${base} · Tautan terenkripsi & PIN otomatis dikirim via WA ke ${cb.sentCount} kontak Dinkes tujuan.`,
                                        );
                                    } else if (cb?.waStatus === 'NO_CONTACT') {
                                        toast.warning(
                                            `${base} · Belum ada kontak WA cocok untuk ${cb.targetCity}; tambahkan di menu Rujukan Luar Wilayah.`,
                                        );
                                    } else if (cb?.waStatus === 'FAILED') {
                                        toast.warning(
                                            `${base} · Pengiriman WA gagal; kirim ulang melalui menu Rujukan Luar Wilayah.`,
                                        );
                                    } else {
                                        toast.success(base);
                                    }
                                    router.refresh();
                                });
                            }}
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
                                <ShieldCheck className="size-3.5" aria-hidden />
                                Verifikasi
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="default"
                                className="active:scale-[0.97]"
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
                </Panel>
            )}

            <Dialog
                open={rejectOpen}
                onOpenChange={(next) => {
                    if (!isPending) setRejectOpen(next);
                }}
            >
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>
                            Tolak Alamat / Kembalikan Kasus PAGHBTB
                        </DialogTitle>
                        <DialogDescription>
                            Cantumkan kategori, alasan penolakan, dan alamat
                            domisili revisian (Dalam Kota atau Luar Wilayah)
                            agar Dinas Kesehatan dapat mendisposisi kasus dengan
                            tepat.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-1">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor={`paghbtb-reject-cat-${detail.id}`}
                                className="text-[12.5px]"
                            >
                                Kategori Penolakan
                            </Label>
                            <select
                                id={`paghbtb-reject-cat-${detail.id}`}
                                value={rejectCategory}
                                disabled={isPending}
                                onChange={(e) => {
                                    setRejectCategory(
                                        e.target.value as RejectionCategory,
                                    );
                                    setRejectError(null);
                                }}
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                            >
                                {REJECTION_CATEGORIES.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {REJECTION_CATEGORY_LABEL[cat]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {hasGeoMaster && rejectCategory === 'OUT_OF_AREA' && (
                            <div className="space-y-2.5">
                                <label
                                    htmlFor={`paghbtb-reject-unknown-${detail.id}`}
                                    className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-3 py-2 text-[12px]"
                                >
                                    <input
                                        id={`paghbtb-reject-unknown-${detail.id}`}
                                        type="checkbox"
                                        checked={addressUnknown}
                                        disabled={isPending}
                                        onChange={(e) => {
                                            setAddressUnknown(e.target.checked);
                                            setRejectError(null);
                                        }}
                                        className="mt-0.5 size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span>
                                        <span className="font-medium text-foreground">
                                            Alamat sebenarnya belum diketahui /
                                            pasien tidak ditemukan
                                        </span>
                                        <span className="block text-[11px] text-muted-foreground">
                                            Centang jika alamat fiktif atau
                                            belum ada informasi alamat
                                            pengganti.
                                        </span>
                                    </span>
                                </label>

                                {!addressUnknown && (
                                    <RevisedDomicileFields
                                        value={rejectDraft}
                                        onChange={(next) => {
                                            setRejectDraft(next);
                                            setRejectError(null);
                                        }}
                                        currentDomicile={currentDomicile}
                                        kelurahanOptions={kelurahanOptions}
                                        puskesmasOptions={puskesmasOptions}
                                        disabled={isPending}
                                        idPrefix={`paghbtb-reject-${detail.id}`}
                                    />
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label
                                htmlFor={`paghbtb-reject-reason-${detail.id}`}
                                className="text-[12.5px]"
                            >
                                Alasan Penolakan{' '}
                                <span className="text-[var(--negative)]">
                                    *
                                </span>
                            </Label>
                            <Textarea
                                id={`paghbtb-reject-reason-${detail.id}`}
                                rows={3}
                                value={rejectReason}
                                disabled={isPending}
                                onChange={(e) => {
                                    setRejectReason(e.target.value);
                                    if (
                                        rejectError &&
                                        e.target.value.trim().length >= 5
                                    ) {
                                        setRejectError(null);
                                    }
                                }}
                                placeholder="Jelaskan alasan penolakan (min. 5 karakter)…"
                            />
                        </div>

                        {rejectError && (
                            <p
                                role="alert"
                                className="text-[12px] font-medium text-[var(--negative)]"
                            >
                                {rejectError}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => setRejectOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={isPending}
                            onClick={submitReject}
                        >
                            {isPending
                                ? 'Memproses…'
                                : hasGeoMaster &&
                                    rejectCategory === 'OUT_OF_AREA' &&
                                    !addressUnknown &&
                                    rejectDraft.scope === 'LUAR_WILAYAH'
                                  ? 'Tolak & Alihkan ke Lintas Wilayah'
                                  : 'Konfirmasi Tolak'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </aside>
    );
}
