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
import {
    createInitialRevisedDomicileDraft,
    type RevisedDomicileDraft,
    RevisedDomicileFields,
    validateRevisedDomicileDraft,
} from '@/components/geo/revised-domicile-fields';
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
import type { LeptoReportStatus } from '@/lib/domain/lepto-labels';
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import {
    type CurrentDomicileSnapshot,
    findMatchingPuskesmasIdByKelurahan,
    type PuskesmasWithCoverageOption,
    REJECTION_CATEGORIES,
    REJECTION_CATEGORY_LABEL,
    type RejectionCategory,
    type RevisedDomicileInput,
} from '@/lib/domain/revised-domicile-contracts';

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
    currentDomicile,
    kelurahanOptions = [],
    puskesmasOptions = [],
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
    currentDomicile?: CurrentDomicileSnapshot;
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    puskesmasOptions?: PuskesmasWithCoverageOption[];
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [dialog, setDialog] = useState<
        'reject' | 'verify' | 'reassign' | 'dispose' | 'delete' | null
    >(null);
    const [reason, setReason] = useState('');
    const [rejectCategory, setRejectCategory] =
        useState<RejectionCategory>('OUT_OF_AREA');
    const [addressUnknown, setAddressUnknown] = useState(false);
    const [dialogError, setDialogError] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    const [targetCity, setTargetCity] = useState(currentDomicile?.kota ?? '');
    const [targetPkm, setTargetPkm] = useState('');
    const [reviseAddress, setReviseAddress] = useState(false);
    const [revisedDraft, setRevisedDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'DALAM_KOTA',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );
    const [busy, setBusy] = useState(false);

    const hasGeoMaster = kelurahanOptions.length > 0;

    function openRejectDialog() {
        setReason('');
        setRejectCategory('OUT_OF_AREA');
        setAddressUnknown(false);
        setDialogError(null);
        setRevisedDraft(
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
            }),
        );
        setDialog('reject');
    }

    function openReassignDialog() {
        setTargetPkm(
            findMatchingPuskesmasIdByKelurahan(
                currentDomicile?.kelurahan,
                puskesmasOptions,
            ),
        );
        setReviseAddress(false);
        setDialogError(null);
        setRevisedDraft(
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
                seedFromCurrent: true,
            }),
        );
        setDialog('reassign');
    }

    function openDisposeDialog() {
        setNotes('');
        setTargetCity(currentDomicile?.kota ?? '');
        setReviseAddress(false);
        setDialogError(null);
        setRevisedDraft(
            createInitialRevisedDomicileDraft({
                scope: 'LUAR_WILAYAH',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
            }),
        );
        setDialog('dispose');
    }

    function closeDialog() {
        setDialog(null);
        setReason('');
        setNotes('');
        setTargetPkm('');
        setDialogError(null);
        setReviseAddress(false);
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
                setDialogError(res.error ?? 'Gagal.');
                toast.error(res.error ?? 'Gagal.');
            }
        });
    }

    function handleRejectConfirm() {
        if (reason.trim().length < 5) {
            setDialogError('Alasan penolakan minimal 5 karakter.');
            return;
        }
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (
            hasGeoMaster &&
            rejectCategory === 'OUT_OF_AREA' &&
            !addressUnknown
        ) {
            const validated = validateRevisedDomicileDraft(revisedDraft);
            if (!validated.ok) {
                setDialogError(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        setDialogError(null);
        runAction(
            async () => {
                const res = await rejectLeptoAction({
                    id: reportId,
                    reason: reason.trim(),
                    category: rejectCategory,
                    revisedDomicile,
                });
                return res.ok ? { ok: true } : { ok: false, error: res.error };
            },
            {
                successMessage:
                    revisedDomicile?.scope === 'LUAR_WILAYAH'
                        ? 'Kasus dikembalikan & dialihkan ke Lintas Wilayah.'
                        : 'Kasus dikembalikan ke Dinkes.',
            },
        );
    }

    function handleReassignConfirm() {
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (reviseAddress) {
            const validated = validateRevisedDomicileDraft(revisedDraft);
            if (!validated.ok) {
                setDialogError(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        setDialogError(null);
        runAction(async () => {
            const res = await reassignLeptoAction({
                id: reportId,
                puskesmasId: targetPkm,
                revisedDomicile,
            });
            return res.ok ? { ok: true } : { ok: false, error: res.error };
        });
    }

    function handleDisposeConfirm() {
        if (notes.trim().length < 3) {
            setDialogError('Catatan disposisi minimal 3 karakter.');
            return;
        }
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (reviseAddress) {
            const validated = validateRevisedDomicileDraft(revisedDraft);
            if (!validated.ok) {
                setDialogError(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        setDialogError(null);
        runAction(async () => {
            const res = await disposeCrossBorderLeptoAction({
                id: reportId,
                notes: notes.trim(),
                targetCity: revisedDomicile?.kota || targetCity.trim() || undefined,
                revisedDomicile,
            });
            if (res.ok) {
                const cb = res.crossBorderReferral;
                if (cb?.waStatus === 'SENT_WITH_PDF') {
                    toast.info(
                        `PDF + tautan terenkripsi otomatis dikirim via WA ke ${cb.pdfSentCount} kontak Dinkes tujuan.`,
                    );
                } else if (cb?.waStatus === 'SENT_TEXT_ONLY') {
                    toast.info(
                        `Tautan terenkripsi & PIN otomatis dikirim via WA ke ${cb.sentCount} kontak Dinkes tujuan.`,
                    );
                } else if (cb?.waStatus === 'NO_CONTACT') {
                    toast.warning(
                        `Belum ada kontak WA cocok untuk ${cb.targetCity}; tambahkan di menu Rujukan Luar Wilayah.`,
                    );
                } else if (cb?.waStatus === 'FAILED') {
                    toast.warning(
                        'Pengiriman WA gagal; kirim ulang melalui menu Rujukan Luar Wilayah.',
                    );
                }
            }
            return res.ok ? { ok: true } : { ok: false, error: res.error };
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
    const showDisposeCrossBorder =
        canVerify &&
        (status === 'CROSS_BORDER_PENDING' ||
            status === 'PUSKESMAS_REJECTED' ||
            status === 'SUBMITTED');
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

    const useWideDialog =
        (dialog === 'reject' && hasGeoMaster) ||
        ((dialog === 'reassign' || dialog === 'dispose') && reviseAddress);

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
                        onClick={openRejectDialog}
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
                        onClick={openReassignDialog}
                    >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Disposisi Ulang
                    </Button>
                )}
                {showDisposeCrossBorder && (
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={openDisposeDialog}
                    >
                        <Share2 className="size-3.5" aria-hidden />
                        Teruskan Dinkes Daerah
                    </Button>
                )}
                {showVerify && (
                    <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => {
                            setDialogError(null);
                            setDialog('verify');
                        }}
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
                        onClick={() => {
                            setDialogError(null);
                            setDialog('delete');
                        }}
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
                <DialogContent
                    className={
                        useWideDialog
                            ? 'max-h-[90vh] overflow-y-auto sm:max-w-2xl'
                            : 'max-w-md'
                    }
                >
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
                                ? 'Cantumkan kategori, alasan, dan alamat domisili revisian (Dalam Kota atau Luar Wilayah) agar Dinkes dapat mendisposisi kasus dengan tepat.'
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
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="lepto-reject-cat">
                                    Kategori Penolakan
                                </Label>
                                <select
                                    id="lepto-reject-cat"
                                    value={rejectCategory}
                                    disabled={busy}
                                    onChange={(e) => {
                                        setRejectCategory(
                                            e.target.value as RejectionCategory,
                                        );
                                        setDialogError(null);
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

                            {hasGeoMaster &&
                                rejectCategory === 'OUT_OF_AREA' && (
                                    <div className="space-y-2.5">
                                        <label
                                            htmlFor="lepto-reject-unknown"
                                            className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-3 py-2 text-[12px]"
                                        >
                                            <input
                                                id="lepto-reject-unknown"
                                                type="checkbox"
                                                checked={addressUnknown}
                                                disabled={busy}
                                                onChange={(e) => {
                                                    setAddressUnknown(
                                                        e.target.checked,
                                                    );
                                                    setDialogError(null);
                                                }}
                                                className="mt-0.5 size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                            />
                                            <span>
                                                <span className="font-medium text-foreground">
                                                    Alamat sebenarnya belum
                                                    diketahui / pasien tidak
                                                    ditemukan
                                                </span>
                                                <span className="block text-[11px] text-muted-foreground">
                                                    Centang jika alamat fiktif
                                                    atau tidak ada alamat
                                                    pengganti.
                                                </span>
                                            </span>
                                        </label>

                                        {!addressUnknown && (
                                            <RevisedDomicileFields
                                                value={revisedDraft}
                                                onChange={(next) => {
                                                    setRevisedDraft(next);
                                                    setDialogError(null);
                                                }}
                                                currentDomicile={
                                                    currentDomicile
                                                }
                                                kelurahanOptions={
                                                    kelurahanOptions
                                                }
                                                puskesmasOptions={
                                                    puskesmasOptions
                                                }
                                                disabled={busy}
                                                idPrefix={`lepto-reject-${reportId}`}
                                            />
                                        )}
                                    </div>
                                )}

                            <div className="space-y-1.5">
                                <Label htmlFor="lepto-reject-reason">
                                    Alasan *
                                </Label>
                                <Textarea
                                    id="lepto-reject-reason"
                                    value={reason}
                                    onChange={(e) => {
                                        setReason(e.target.value);
                                        if (
                                            dialogError &&
                                            e.target.value.trim().length >= 5
                                        ) {
                                            setDialogError(null);
                                        }
                                    }}
                                    placeholder="Contoh: di luar wilayah kerja Puskesmas (min. 5 karakter)"
                                    className="min-h-[72px]"
                                />
                            </div>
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
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="lepto-dispose-city">
                                    Kota / Kabupaten Tujuan
                                </Label>
                                <Input
                                    id="lepto-dispose-city"
                                    value={targetCity}
                                    readOnly={reviseAddress}
                                    onChange={(e) =>
                                        setTargetCity(e.target.value)
                                    }
                                    placeholder="Contoh: Kabupaten Cirebon"
                                />
                            </div>
                            {hasGeoMaster && (
                                <div className="space-y-2.5">
                                    <label
                                        htmlFor="lepto-dispose-revise"
                                        className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-3 py-2 text-[12px]"
                                    >
                                        <input
                                            id="lepto-dispose-revise"
                                            type="checkbox"
                                            checked={reviseAddress}
                                            disabled={busy}
                                            onChange={(e) =>
                                                setReviseAddress(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                        />
                                        <span className="font-medium text-foreground">
                                            Perbarui alamat domisili luar
                                            wilayah
                                        </span>
                                    </label>
                                    {reviseAddress && (
                                        <RevisedDomicileFields
                                            value={revisedDraft}
                                            onChange={(next) => {
                                                setRevisedDraft(next);
                                                if (next.kota) {
                                                    setTargetCity(next.kota);
                                                }
                                            }}
                                            currentDomicile={currentDomicile}
                                            kelurahanOptions={kelurahanOptions}
                                            puskesmasOptions={puskesmasOptions}
                                            lockedScope="LUAR_WILAYAH"
                                            disabled={busy}
                                            idPrefix={`lepto-dispose-${reportId}`}
                                        />
                                    )}
                                </div>
                            )}
                            <div className="space-y-1.5">
                                <Label htmlFor="lepto-dispose-notes">
                                    Catatan disposisi *
                                </Label>
                                <Textarea
                                    id="lepto-dispose-notes"
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    className="min-h-[72px]"
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    Saat diverifikasi &amp; diteruskan, PDF
                                    resmi + tautan terenkripsi (3 hari) &amp;
                                    PIN otomatis dikirim via WA ke kontak di
                                    menu <strong>Rujukan Luar Wilayah</strong>.
                                </p>
                            </div>
                        </div>
                    )}
                    {dialog === 'reassign' && (
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label>Puskesmas Tujuan *</Label>
                                <Select
                                    value={targetPkm}
                                    onValueChange={setTargetPkm}
                                >
                                    <SelectTrigger className="w-full">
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
                            </div>
                            {hasGeoMaster && (
                                <div className="space-y-2.5">
                                    <label
                                        htmlFor="lepto-reassign-revise"
                                        className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-3 py-2 text-[12px]"
                                    >
                                        <input
                                            id="lepto-reassign-revise"
                                            type="checkbox"
                                            checked={reviseAddress}
                                            disabled={busy}
                                            onChange={(e) =>
                                                setReviseAddress(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                        />
                                        <span className="font-medium text-foreground">
                                            Perbarui alamat domisili pasien
                                            (Dalam Kota)
                                        </span>
                                    </label>
                                    {reviseAddress && (
                                        <RevisedDomicileFields
                                            value={revisedDraft}
                                            onChange={(next) => {
                                                setRevisedDraft(next);
                                                if (next.puskesmasId) {
                                                    setTargetPkm(
                                                        next.puskesmasId,
                                                    );
                                                }
                                            }}
                                            currentDomicile={currentDomicile}
                                            kelurahanOptions={kelurahanOptions}
                                            puskesmasOptions={puskesmasOptions}
                                            lockedScope="DALAM_KOTA"
                                            disabled={busy}
                                            idPrefix={`lepto-reassign-${reportId}`}
                                        />
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {dialogError && (
                        <p
                            role="alert"
                            className="text-[12px] font-medium text-[var(--negative)]"
                        >
                            {dialogError}
                        </p>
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
                                disabled={busy}
                                onClick={handleRejectConfirm}
                            >
                                {hasGeoMaster &&
                                rejectCategory === 'OUT_OF_AREA' &&
                                !addressUnknown &&
                                revisedDraft.scope === 'LUAR_WILAYAH'
                                    ? 'Kembalikan & Alihkan Lintas Wilayah'
                                    : 'Kembalikan'}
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
                                onClick={handleReassignConfirm}
                            >
                                Disposisikan
                            </Button>
                        )}
                        {dialog === 'dispose' && (
                            <Button
                                size="sm"
                                disabled={busy || notes.trim().length < 3}
                                onClick={handleDisposeConfirm}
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
