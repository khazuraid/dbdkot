'use client';

import {
    Building2,
    CheckCircle2,
    ExternalLink,
    Loader2,
    MapPin,
    PawPrint,
    Pencil,
    ShieldCheck,
    Star,
    XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    createInitialRevisedDomicileDraft,
    type RevisedDomicileDraft,
    RevisedDomicileFields,
    validateRevisedDomicileDraft,
} from '@/components/geo/revised-domicile-fields';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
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
import { formatDate } from '@/lib/format';
import {
    acceptGhprAction,
    disposeCrossBorderGhprAction,
    reassignGhprAction,
    rejectGhprAction,
    updateGhprRabiesCenterAction,
    verifyGhprAction,
} from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
) => void;

export function GhprWorkflowSidebar({
    detail,
    puskesmasOptions,
    kelurahanOptions = [],
    rabiesCenters,
    canAcceptOrReject,
    canReferRabiesCenter,
    canVerify,
    canViewAnimalMonitoring = false,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    puskesmasOptions: PuskesmasWithCoverageOption[];
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    rabiesCenters: Array<{ id: string; name: string; isRabiesCenter: boolean }>;
    canAcceptOrReject: boolean;
    canReferRabiesCenter: boolean;
    canVerify: boolean;
    canViewAnimalMonitoring?: boolean;
    pending: boolean;
    runAction: RunActionFn;
}) {
    const distinctRcId =
        detail.rabiesCenterInstitutionId &&
        detail.rabiesCenterInstitutionId !== detail.assignedPuskesmasId
            ? detail.rabiesCenterInstitutionId
            : '';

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

    const [showEditRc, setShowEditRc] = useState(false);
    const [editRcId, setEditRcId] = useState(distinctRcId);
    const [editRcNotes, setEditRcNotes] = useState('');

    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectCategory, setRejectCategory] =
        useState<RejectionCategory>('OUT_OF_AREA');
    const [addressUnknown, setAddressUnknown] = useState(false);
    const [rejectError, setRejectError] = useState<string | null>(null);
    const [rejectDraft, setRejectDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'DALAM_KOTA',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );

    const [targetPkmId, setTargetPkmId] = useState(
        () =>
            detail.assignedPuskesmasId ||
            findMatchingPuskesmasIdByKelurahan(
                detail.kelurahan,
                puskesmasOptions,
            ),
    );
    const [targetRcId, setTargetRcId] = useState(distinctRcId);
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

    const [cbTargetCity, setCbTargetCity] = useState(
        detail.crossBorderTargetCity ?? detail.kota ?? '',
    );
    const [cbNotes, setCbNotes] = useState('');
    const [reviseCbAddress, setReviseCbAddress] = useState(false);
    const [cbDraft, setCbDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'LUAR_WILAYAH',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );

    const [verifyNotes, setVerifyNotes] = useState('');

    const needsAccept = canAcceptOrReject && detail.status === 'ASSIGNED';
    const canRejectNow =
        canAcceptOrReject &&
        (detail.status === 'ASSIGNED' || detail.status === 'ACCEPTED');
    const needsDisposisi =
        canVerify &&
        ['CROSS_BORDER_PENDING', 'PUSKESMAS_REJECTED', 'SUBMITTED'].includes(
            detail.status,
        );
    const needsVerify =
        canVerify &&
        [
            'FOLLOW_UP_COMPLETED',
            'VERIFIED',
            'IN_FOLLOW_UP',
            'ACCEPTED',
        ].includes(detail.status);
    const hasWorkflowActions =
        needsAccept || canRejectNow || needsDisposisi || needsVerify;

    const currentRcName =
        detail.rabiesCenterName ??
        detail.assignedPuskesmasName ??
        'Belum ditetapkan';
    const animalCompleted = isGhprAnimalMonitoringCompleted(
        detail.observationResult,
    );

    function openRejectDialog() {
        setRejectReason('');
        setRejectCategory('OUT_OF_AREA');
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
            const res = await rejectGhprAction({
                id: detail.id,
                reason: rejectReason.trim(),
                category: rejectCategory,
                revisedDomicile,
            });
            if (res.ok) {
                setRejectOpen(false);
                setRejectReason('');
            }
            return res;
        }, revisedDomicile?.scope === 'LUAR_WILAYAH' ? 'Laporan ditolak & dialihkan ke Lintas Wilayah.' : 'Laporan dikembalikan ke Dinkes.');
    }

    function submitReassign() {
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (reviseReassignAddress) {
            const validated = validateRevisedDomicileDraft(reassignDraft);
            if (!validated.ok) {
                toast.error(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        runAction(
            () =>
                reassignGhprAction({
                    id: detail.id,
                    puskesmasId: targetPkmId,
                    rabiesCenterInstitutionId: targetRcId || undefined,
                    revisedDomicile,
                }),
            'Kasus GHPR berhasil didisposisikan.',
        );
    }

    function submitCrossBorder() {
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (reviseCbAddress) {
            const validated = validateRevisedDomicileDraft(cbDraft);
            if (!validated.ok) {
                toast.error(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }
        runAction(
            () =>
                disposeCrossBorderGhprAction({
                    id: detail.id,
                    notes: cbNotes,
                    targetCity:
                        revisedDomicile?.kota || cbTargetCity || undefined,
                    revisedDomicile,
                }).then((res) => {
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
                    return res;
                }),
            'Kasus lintas wilayah diarsipkan.',
        );
    }

    return (
        <aside className="space-y-4 lg:self-start">
            {/* Card 1: Rujukan & Pemetaan (3-step vertical routing chain) */}
            <Panel padded title="Alur & Rujukan">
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

                    <li className="relative">
                        <span
                            className="absolute top-1 -left-[25px] grid size-2.5 place-items-center rounded-full bg-[var(--accent)] ring-4 ring-[var(--surface)]"
                            aria-hidden
                        />
                        <div className="flex items-center justify-between gap-2">
                            <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                                <Star
                                    className="size-3 text-[var(--warning)]"
                                    aria-hidden
                                />
                                3. Rujukan Rabies Center
                            </p>
                            {canReferRabiesCenter && (
                                <button
                                    type="button"
                                    onClick={() => setShowEditRc((v) => !v)}
                                    className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                                >
                                    <Pencil className="size-3" aria-hidden />
                                    {showEditRc ? 'Tutup' : 'Ubah / Alihkan'}
                                </button>
                            )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-foreground">
                                {currentRcName}
                            </span>
                            {detail.rabiesCenterName && (
                                <Badge
                                    variant="outline"
                                    className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-1.5 py-0 text-[10px] text-[var(--pill-warning-ink)]"
                                >
                                    RC ★
                                </Badge>
                            )}
                        </div>
                    </li>
                </ol>

                {canReferRabiesCenter && showEditRc && (
                    <div className="mt-3 space-y-2 border-t border-[var(--rule)] pt-3">
                        <select
                            aria-label="Pilih rujukan Rabies Center"
                            value={editRcId}
                            onChange={(e) => setEditRcId(e.target.value)}
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                        >
                            <option value="">
                                Ikut Puskesmas Domisili (
                                {detail.assignedPuskesmasName ??
                                    'Belum dipetakan'}
                                )
                            </option>
                            {rabiesCenters.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.name}
                                    {r.isRabiesCenter ? ' ★' : ''}
                                </option>
                            ))}
                        </select>
                        <Input
                            aria-label="Alasan pengalihan Rabies Center"
                            value={editRcNotes}
                            onChange={(e) => setEditRcNotes(e.target.value)}
                            placeholder="Alasan pengalihan (opsional)"
                        />
                        <Button
                            type="button"
                            size="sm"
                            className="w-full"
                            disabled={pending}
                            onClick={() =>
                                runAction(async () => {
                                    const res =
                                        await updateGhprRabiesCenterAction({
                                            id: detail.id,
                                            rabiesCenterInstitutionId:
                                                editRcId || null,
                                            notes: editRcNotes || undefined,
                                        });
                                    if (res.ok) {
                                        setShowEditRc(false);
                                        setEditRcNotes('');
                                    }
                                    return res;
                                }, 'Rujukan Rabies Center berhasil diperbarui.')
                            }
                        >
                            {pending && (
                                <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden
                                />
                            )}
                            Simpan Rabies Center
                        </Button>
                    </div>
                )}
            </Panel>

            {/* Card 2: Aksi Workflow Per Role */}
            {(hasWorkflowActions || Boolean(detail.rejectionReason)) && (
                <Panel padded title="Tindakan Kasus">
                    <div className="space-y-4">
                        {detail.rejectionReason && (
                            <div className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-3 text-[12px] text-[var(--pill-negative-ink)]">
                                <p className="font-semibold">
                                    Alasan Penolakan (
                                    {detail.rejectionCategory ?? '-'})
                                </p>
                                <p className="mt-1 leading-relaxed whitespace-pre-line">
                                    {detail.rejectionReason}
                                </p>
                            </div>
                        )}

                        {(needsAccept || canRejectNow) && (
                            <div className="space-y-2.5">
                                {needsAccept && (
                                    <Button
                                        type="button"
                                        className="w-full active:scale-[0.97]"
                                        disabled={pending}
                                        onClick={() =>
                                            runAction(
                                                () =>
                                                    acceptGhprAction(detail.id),
                                                'Penugasan GHPR diterima.',
                                            )
                                        }
                                    >
                                        <CheckCircle2
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Terima Kasus GHPR
                                    </Button>
                                )}
                                {canRejectNow && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-full border-[var(--pill-negative-border)] text-[var(--negative)] hover:bg-[var(--pill-negative-bg)] active:scale-[0.97]"
                                        disabled={pending}
                                        onClick={openRejectDialog}
                                    >
                                        <XCircle
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Tolak / Kembalikan
                                    </Button>
                                )}
                            </div>
                        )}

                        {needsDisposisi && (
                            <div className="space-y-3">
                                <div className="space-y-2">
                                    <p className="text-[12px] font-semibold">
                                        Disposisi ke Puskesmas / RC
                                    </p>
                                    <select
                                        aria-label="Pilih Puskesmas Domisili"
                                        value={targetPkmId}
                                        onChange={(e) =>
                                            setTargetPkmId(e.target.value)
                                        }
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    >
                                        <option value="">
                                            Pilih Puskesmas Domisili…
                                        </option>
                                        {puskesmasOptions.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.name}
                                            </option>
                                        ))}
                                    </select>
                                    <select
                                        aria-label="Pilih Rabies Center"
                                        value={targetRcId}
                                        onChange={(e) =>
                                            setTargetRcId(e.target.value)
                                        }
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    >
                                        <option value="">
                                            RC ikut Puskesmas domisili
                                        </option>
                                        {rabiesCenters.map((r) => (
                                            <option key={r.id} value={r.id}>
                                                {r.name}
                                                {r.isRabiesCenter ? ' ★' : ''}
                                            </option>
                                        ))}
                                    </select>

                                    {hasGeoMaster && (
                                        <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-2.5 py-2 text-[11.5px]">
                                            <input
                                                type="checkbox"
                                                checked={reviseReassignAddress}
                                                disabled={pending}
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
                                                                },
                                                            ),
                                                        );
                                                    }
                                                }}
                                                className="size-3.5 rounded border-[var(--border)] accent-[var(--accent)]"
                                            />
                                            <span className="font-medium text-foreground">
                                                Perbarui alamat domisili (Dalam
                                                Kota)
                                            </span>
                                        </label>
                                    )}

                                    {hasGeoMaster && reviseReassignAddress && (
                                        <RevisedDomicileFields
                                            value={reassignDraft}
                                            onChange={(next) => {
                                                setReassignDraft(next);
                                                if (next.puskesmasId) {
                                                    setTargetPkmId(
                                                        next.puskesmasId,
                                                    );
                                                }
                                            }}
                                            kelurahanOptions={kelurahanOptions}
                                            puskesmasOptions={puskesmasOptions}
                                            lockedScope="DALAM_KOTA"
                                            disabled={pending}
                                            idPrefix={`ghpr-reassign-${detail.id}`}
                                        />
                                    )}

                                    <Button
                                        type="button"
                                        size="sm"
                                        className="w-full"
                                        disabled={pending || !targetPkmId}
                                        onClick={submitReassign}
                                    >
                                        Tugaskan ke Puskesmas
                                    </Button>
                                </div>

                                {(detail.status === 'CROSS_BORDER_PENDING' ||
                                    detail.status === 'PUSKESMAS_REJECTED' ||
                                    detail.status === 'SUBMITTED') && (
                                    <div className="space-y-2 border-t border-[var(--rule)] pt-3">
                                        <p className="text-[12px] font-semibold">
                                            Arsipkan / Teruskan Lintas Wilayah
                                        </p>
                                        <Input
                                            aria-label="Kota atau Kabupaten tujuan"
                                            value={cbTargetCity}
                                            readOnly={reviseCbAddress}
                                            onChange={(e) =>
                                                setCbTargetCity(e.target.value)
                                            }
                                            placeholder="Kota / Kabupaten tujuan (mis. Kab. Cirebon)"
                                        />

                                        {hasGeoMaster && (
                                            <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-2.5 py-2 text-[11.5px]">
                                                <input
                                                    type="checkbox"
                                                    checked={reviseCbAddress}
                                                    disabled={pending}
                                                    onChange={(e) => {
                                                        setReviseCbAddress(
                                                            e.target.checked,
                                                        );
                                                        if (e.target.checked) {
                                                            setCbDraft(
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

                                        {hasGeoMaster && reviseCbAddress && (
                                            <RevisedDomicileFields
                                                value={cbDraft}
                                                onChange={(next) => {
                                                    setCbDraft(next);
                                                    if (next.kota) {
                                                        setCbTargetCity(
                                                            next.kota,
                                                        );
                                                    }
                                                }}
                                                kelurahanOptions={
                                                    kelurahanOptions
                                                }
                                                puskesmasOptions={
                                                    puskesmasOptions
                                                }
                                                lockedScope="LUAR_WILAYAH"
                                                disabled={pending}
                                                idPrefix={`ghpr-cb-${detail.id}`}
                                            />
                                        )}

                                        <Textarea
                                            rows={2}
                                            value={cbNotes}
                                            onChange={(e) =>
                                                setCbNotes(e.target.value)
                                            }
                                            placeholder="Catatan koordinasi dengan Dinkes luar wilayah..."
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            Saat diverifikasi &amp; diteruskan,
                                            PDF resmi + tautan terenkripsi (3
                                            hari) &amp; PIN otomatis dikirim via
                                            WA ke kontak di menu{' '}
                                            <strong>
                                                Rujukan Luar Wilayah
                                            </strong>
                                            .
                                        </p>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="w-full"
                                            disabled={pending}
                                            onClick={submitCrossBorder}
                                        >
                                            Teruskan Lintas Wilayah
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}

                        {needsVerify && (
                            <div className="space-y-2.5">
                                <p className="text-[12px] font-semibold">
                                    Verifikasi &amp; Penutupan (Dinkes)
                                </p>
                                <Input
                                    value={verifyNotes}
                                    onChange={(e) =>
                                        setVerifyNotes(e.target.value)
                                    }
                                    placeholder="Catatan verifikasi (opsional)..."
                                />
                                <div className="flex flex-col gap-2">
                                    {detail.status !== 'VERIFIED' &&
                                        detail.status !== 'CLOSED' && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={pending}
                                                onClick={() =>
                                                    runAction(
                                                        () =>
                                                            verifyGhprAction({
                                                                id: detail.id,
                                                                decision:
                                                                    'VERIFY',
                                                                notes: verifyNotes,
                                                            }),
                                                        'Kasus GHPR terverifikasi Dinkes.',
                                                    )
                                                }
                                            >
                                                <ShieldCheck
                                                    className="size-4"
                                                    aria-hidden
                                                />
                                                Verifikasi Dinkes
                                            </Button>
                                        )}
                                    {detail.status !== 'CLOSED' && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={pending}
                                            onClick={() =>
                                                runAction(
                                                    () =>
                                                        verifyGhprAction({
                                                            id: detail.id,
                                                            decision: 'CLOSE',
                                                            notes: verifyNotes,
                                                        }),
                                                    'Kasus GHPR ditutup & diarsipkan.',
                                                )
                                            }
                                        >
                                            Tutup &amp; Arsipkan Kasus
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </Panel>
            )}

            {/* Card 3: Ringkasan Pemantauan Hewan */}
            {canViewAnimalMonitoring && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <PawPrint
                                className="size-4 text-[var(--positive)]"
                                aria-hidden
                            />
                            <span>Ringkasan Pemantauan Hewan</span>
                        </span>
                    }
                >
                    <div className="space-y-2.5 text-[12.5px]">
                        <StatusText
                            tone={
                                GHPR_OBSERVATION_TONE[detail.observationResult]
                            }
                        >
                            {GHPR_OBSERVATION_LABEL[detail.observationResult]}
                        </StatusText>

                        <div className="space-y-1 text-[12px] text-muted-foreground">
                            {detail.disnakOfficerName && (
                                <p>
                                    Petugas:{' '}
                                    <strong className="text-foreground">
                                        {detail.disnakOfficerName}
                                    </strong>
                                </p>
                            )}
                            <p>
                                {animalCompleted &&
                                detail.animalMonitoringCompletedAt
                                    ? `Selesai: ${formatDate(detail.animalMonitoringCompletedAt)}`
                                    : detail.observationTargetEndDate
                                      ? `Target H-14: ${formatDate(detail.observationTargetEndDate)}`
                                      : `Kejadian: ${formatDate(detail.incidentAt)}`}
                            </p>
                        </div>

                        {detail.observationNotes && (
                            <p className="line-clamp-3 border-t border-[var(--rule)] pt-2.5 text-[12px] text-muted-foreground">
                                {detail.observationNotes}
                            </p>
                        )}

                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="w-full active:scale-[0.97]"
                        >
                            <Link href={`/ghpr/pemantauan/${detail.id}`}>
                                <ExternalLink
                                    className="size-3.5"
                                    aria-hidden
                                />
                                Buka Pemantauan Hewan (DKPPP)
                            </Link>
                        </Button>
                    </div>
                </Panel>
            )}

            <Dialog
                open={rejectOpen}
                onOpenChange={(next) => {
                    if (!pending) setRejectOpen(next);
                }}
            >
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Tolak / Kembalikan Kasus GHPR</DialogTitle>
                        <DialogDescription>
                            Cantumkan kategori, alasan penolakan, dan alamat
                            domisili revisian (Dalam Kota atau Luar Wilayah)
                            agar Dinkes dapat mendisposisi kasus dengan tepat.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-1">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor={`ghpr-reject-cat-${detail.id}`}
                                className="text-[12.5px]"
                            >
                                Kategori penolakan
                            </Label>
                            <select
                                id={`ghpr-reject-cat-${detail.id}`}
                                value={rejectCategory}
                                disabled={pending}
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
                                    htmlFor={`ghpr-reject-unknown-${detail.id}`}
                                    className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-3 py-2 text-[12px]"
                                >
                                    <input
                                        id={`ghpr-reject-unknown-${detail.id}`}
                                        type="checkbox"
                                        checked={addressUnknown}
                                        disabled={pending}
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
                                        disabled={pending}
                                        idPrefix={`ghpr-reject-${detail.id}`}
                                    />
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label
                                htmlFor={`ghpr-reject-reason-${detail.id}`}
                                className="text-[12.5px]"
                            >
                                Alasan penolakan{' '}
                                <span className="text-[var(--negative)]">
                                    *
                                </span>
                            </Label>
                            <Textarea
                                id={`ghpr-reject-reason-${detail.id}`}
                                rows={3}
                                value={rejectReason}
                                disabled={pending}
                                onChange={(e) => {
                                    setRejectReason(e.target.value);
                                    if (
                                        rejectError &&
                                        e.target.value.trim().length >= 5
                                    ) {
                                        setRejectError(null);
                                    }
                                }}
                                placeholder="Alasan penolakan (min. 5 karakter)…"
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
                            disabled={pending}
                            onClick={() => setRejectOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={pending}
                            onClick={submitReject}
                        >
                            {pending
                                ? 'Memproses…'
                                : hasGeoMaster &&
                                    rejectCategory === 'OUT_OF_AREA' &&
                                    !addressUnknown &&
                                    rejectDraft.scope === 'LUAR_WILAYAH'
                                  ? 'Tolak & Alihkan ke Lintas Wilayah'
                                  : 'Kirim Penolakan'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </aside>
    );
}
