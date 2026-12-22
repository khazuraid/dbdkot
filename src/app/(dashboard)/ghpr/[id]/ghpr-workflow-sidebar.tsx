'use client';

import {
    Building2,
    CheckCircle2,
    Loader2,
    MapPin,
    PawPrint,
    Pencil,
    ShieldCheck,
    Star,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
    isGhprAnimalMonitoringCompleted,
} from '@/lib/domain/ghpr-labels';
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
    rabiesCenters,
    canAcceptOrReject,
    canReferRabiesCenter,
    canVerify,
    canViewAnimalMonitoring = false,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    puskesmasOptions: Array<{ id: string; name: string }>;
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

    const [showEditRc, setShowEditRc] = useState(false);
    const [editRcId, setEditRcId] = useState(distinctRcId);
    const [editRcNotes, setEditRcNotes] = useState('');

    const [showRejectBox, setShowRejectBox] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectCategory, setRejectCategory] = useState<
        'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER'
    >('OUT_OF_AREA');

    const [targetPkmId, setTargetPkmId] = useState(
        detail.assignedPuskesmasId ?? '',
    );
    const [targetRcId, setTargetRcId] = useState(distinctRcId);
    const [cbTargetCity, setCbTargetCity] = useState(
        detail.crossBorderTargetCity ?? detail.kota ?? '',
    );
    const [cbNotes, setCbNotes] = useState('');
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

    return (
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            {/* Card 1: Rujukan & Pemetaan (3-step vertical routing chain) */}
            <Panel padded title="Alur & Rujukan">
                <ol className="relative ml-2 space-y-4 border-l border-[var(--border)] pl-5 text-[12.5px]">
                    <li className="relative">
                        <span
                            className="absolute top-1 -left-[25px] grid size-2.5 place-items-center rounded-full bg-sky-500 ring-4 ring-[var(--surface)]"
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
                            className="absolute top-1 -left-[25px] grid size-2.5 place-items-center rounded-full bg-emerald-500 ring-4 ring-[var(--surface)]"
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
                                    className="size-3 text-amber-500"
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
                                    className="border-amber-500/40 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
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
            {hasWorkflowActions && (
                <Panel padded title="Tindakan Kasus">
                    <div className="space-y-4">
                        {(needsAccept || canRejectNow) && (
                            <div className="space-y-2.5">
                                {needsAccept && (
                                    <Button
                                        type="button"
                                        className="w-full"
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
                                        className="w-full text-rose-600 hover:text-rose-700"
                                        disabled={pending}
                                        onClick={() =>
                                            setShowRejectBox((v) => !v)
                                        }
                                    >
                                        <XCircle
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Tolak / Kembalikan
                                    </Button>
                                )}

                                {canRejectNow && showRejectBox && (
                                    <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-2.5">
                                        <select
                                            aria-label="Kategori alasan penolakan"
                                            value={rejectCategory}
                                            onChange={(e) =>
                                                setRejectCategory(
                                                    e.target.value as
                                                        | 'OUT_OF_AREA'
                                                        | 'WRONG_DATA'
                                                        | 'OTHER',
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                        >
                                            <option value="OUT_OF_AREA">
                                                Bukan Wilayah Kerja
                                            </option>
                                            <option value="WRONG_DATA">
                                                Data Tidak Sesuai
                                            </option>
                                            <option value="OTHER">
                                                Alasan Lainnya
                                            </option>
                                        </select>
                                        <Textarea
                                            rows={2}
                                            value={rejectReason}
                                            onChange={(e) =>
                                                setRejectReason(e.target.value)
                                            }
                                            placeholder="Alasan penolakan (min. 5 karakter)..."
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="destructive"
                                            className="w-full"
                                            disabled={pending}
                                            onClick={() =>
                                                runAction(
                                                    () =>
                                                        rejectGhprAction({
                                                            id: detail.id,
                                                            reason: rejectReason,
                                                            category:
                                                                rejectCategory,
                                                        }),
                                                    'Laporan dikembalikan ke Dinkes.',
                                                )
                                            }
                                        >
                                            Kirim Penolakan
                                        </Button>
                                    </div>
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
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="w-full"
                                        disabled={pending || !targetPkmId}
                                        onClick={() =>
                                            runAction(
                                                () =>
                                                    reassignGhprAction({
                                                        id: detail.id,
                                                        puskesmasId:
                                                            targetPkmId,
                                                        rabiesCenterInstitutionId:
                                                            targetRcId ||
                                                            undefined,
                                                    }),
                                                'Kasus GHPR berhasil didisposisikan.',
                                            )
                                        }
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
                                            onChange={(e) =>
                                                setCbTargetCity(e.target.value)
                                            }
                                            placeholder="Kota / Kabupaten tujuan (mis. Kab. Cirebon)"
                                        />
                                        <Textarea
                                            rows={2}
                                            value={cbNotes}
                                            onChange={(e) =>
                                                setCbNotes(e.target.value)
                                            }
                                            placeholder="Catatan koordinasi dengan Dinkes luar wilayah..."
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="w-full"
                                            disabled={pending}
                                            onClick={() =>
                                                runAction(
                                                    () =>
                                                        disposeCrossBorderGhprAction(
                                                            {
                                                                id: detail.id,
                                                                notes: cbNotes,
                                                                targetCity:
                                                                    cbTargetCity ||
                                                                    undefined,
                                                            },
                                                        ),
                                                    'Kasus lintas wilayah diarsipkan.',
                                                )
                                            }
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
                                    Verifikasi & Penutupan (Dinkes)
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
                                            Tutup & Arsipkan Kasus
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
                                className="size-4 text-emerald-600"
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
                            <p className="line-clamp-3 rounded-lg border border-[var(--border)] bg-[var(--ground)]/60 p-2.5 text-[12px] text-muted-foreground">
                                {detail.observationNotes}
                            </p>
                        )}
                    </div>
                </Panel>
            )}
        </aside>
    );
}
