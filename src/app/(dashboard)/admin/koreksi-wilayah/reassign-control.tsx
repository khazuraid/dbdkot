'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, MapPin, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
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
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import type { ReportStatus } from '@/lib/domain/report-labels';
import {
    type CurrentDomicileSnapshot,
    findMatchingPuskesmasIdByKelurahan,
    type PuskesmasWithCoverageOption,
    type RevisedDomicileInput,
} from '@/lib/domain/revised-domicile-contracts';

export type PuskesmasOption = PuskesmasWithCoverageOption;

/**
 * Control for a report in the Koreksi Wilayah queue:
 * - Auto-match by stored kelurahan coverage
 * - Assign manually to a chosen Puskesmas (with optional revised Dalam Kota address)
 * - Dispose out-of-region with mandatory notes (and optional revised Luar Wilayah address)
 */
export function ReassignControl({
    reportId,
    reportNumber,
    status,
    kelurahan,
    kota,
    currentDomicile,
    kelurahanOptions = [],
    options,
}: {
    reportId: string;
    reportNumber: string;
    status?: ReportStatus;
    kelurahan: string | null;
    kota?: string | null;
    currentDomicile?: CurrentDomicileSnapshot;
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    options: PuskesmasOption[];
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [archiveOpen, setArchiveOpen] = useState(false);
    const [target, setTarget] = useState('');
    const [targetCity, setTargetCity] = useState(kota ?? '');
    const [archiveNotes, setArchiveNotes] = useState('');
    const [updateDalamKotaAddress, setUpdateDalamKotaAddress] = useState(false);
    const [dalamKotaDraft, setDalamKotaDraft] = useState<RevisedDomicileDraft>(
        () =>
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile: currentDomicile ?? { kelurahan, kota },
                kelurahanOptions,
                puskesmasOptions: options,
                seedFromCurrent: true,
            }),
    );
    const [updateLuarAddress, setUpdateLuarAddress] = useState(false);
    const [luarDraft, setLuarDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'LUAR_WILAYAH',
            currentDomicile: currentDomicile ?? { kelurahan, kota },
            kelurahanOptions,
            puskesmasOptions: options,
        }),
    );
    const [pending, startTransition] = useTransition();

    const effectiveCurrentDomicile: CurrentDomicileSnapshot =
        currentDomicile ?? { kelurahan, kota };
    const hasGeoMaster = kelurahanOptions.length > 0;
    const isArchived = status === 'ARCHIVED_CROSS_BORDER';
    const isCrossBorder = status === 'CROSS_BORDER_PENDING';
    const canDisposeCrossBorder =
        !isArchived &&
        (status === 'CROSS_BORDER_PENDING' ||
            status === 'PUSKESMAS_REJECTED' ||
            status === 'SUBMITTED' ||
            status === 'ASSIGNED');

    function openAssignDialog() {
        const prefilled = findMatchingPuskesmasIdByKelurahan(
            effectiveCurrentDomicile.kelurahan ?? kelurahan,
            options,
        );
        setTarget(prefilled);
        setUpdateDalamKotaAddress(false);
        setDalamKotaDraft(
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile: effectiveCurrentDomicile,
                kelurahanOptions,
                puskesmasOptions: options,
                seedFromCurrent: true,
            }),
        );
        setOpen(true);
    }

    function openArchiveDialog() {
        setTargetCity(kota ?? '');
        setUpdateLuarAddress(false);
        setLuarDraft(
            createInitialRevisedDomicileDraft({
                scope: 'LUAR_WILAYAH',
                currentDomicile: effectiveCurrentDomicile,
                kelurahanOptions,
                puskesmasOptions: options,
            }),
        );
        setArchiveOpen(true);
    }

    function submit(puskesmasId: string) {
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (puskesmasId && updateDalamKotaAddress) {
            const validated = validateRevisedDomicileDraft(dalamKotaDraft);
            if (!validated.ok) {
                toast.error(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }

        startTransition(async () => {
            const result = await reassignReportAction(
                reportId,
                puskesmasId,
                revisedDomicile,
            );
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
        let revisedDomicile: RevisedDomicileInput | undefined;
        if (updateLuarAddress) {
            const validated = validateRevisedDomicileDraft(luarDraft);
            if (!validated.ok) {
                toast.error(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }

        startTransition(async () => {
            const result = await disposeCrossBorderQueueAction(
                reportId,
                clean,
                revisedDomicile?.kota || targetCity.trim() || undefined,
                revisedDomicile,
            );
            if (!result.ok) {
                toast.error(result.error ?? 'Gagal mengarsipkan laporan.');
                return;
            }
            const base = `${reportNumber} didisposisikan & diarsipkan sebagai kasus luar wilayah.`;
            const cb = result.crossBorderReferral;
            if (cb?.waStatus === 'SENT_WITH_PDF') {
                toast.success(
                    `${base} · PDF + tautan terenkripsi otomatis dikirim via WA ke ${cb.pdfSentCount} kontak Dinkes tujuan.`,
                    {
                        action: {
                            label: 'Lihat laporan',
                            onClick: () => router.push(`/laporan/${reportId}`),
                        },
                    },
                );
            } else if (cb?.waStatus === 'SENT_TEXT_ONLY') {
                toast.success(
                    `${base} · Tautan terenkripsi & PIN otomatis dikirim via WA ke ${cb.sentCount} kontak Dinkes tujuan.`,
                    {
                        action: {
                            label: 'Lihat laporan',
                            onClick: () => router.push(`/laporan/${reportId}`),
                        },
                    },
                );
            } else if (cb?.waStatus === 'NO_CONTACT') {
                toast.warning(
                    `${base} · Belum ada kontak WA cocok untuk ${cb.targetCity}; tambahkan di menu Rujukan Luar Wilayah.`,
                    {
                        action: {
                            label: 'Buka kontak WA',
                            onClick: () =>
                                router.push('/admin/rujukan-luar-wilayah'),
                        },
                    },
                );
            } else if (cb?.waStatus === 'FAILED') {
                toast.warning(
                    `${base} · Pengiriman WA gagal; kirim ulang melalui menu Rujukan Luar Wilayah.`,
                    {
                        action: {
                            label: 'Buka rujukan',
                            onClick: () =>
                                router.push('/admin/rujukan-luar-wilayah'),
                        },
                    },
                );
            } else {
                toast.success(base, {
                    action: {
                        label: 'Lihat laporan',
                        onClick: () => router.push(`/laporan/${reportId}`),
                    },
                });
            }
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
                    onClick={openAssignDialog}
                >
                    <MapPin aria-hidden /> Pilih puskesmas
                </Button>
                {canDisposeCrossBorder && (
                    <Button
                        size="xs"
                        variant="outline"
                        disabled={pending}
                        onClick={openArchiveDialog}
                    >
                        <Archive aria-hidden /> Disposisi luar kota
                    </Button>
                )}
            </div>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    className={
                        updateDalamKotaAddress
                            ? 'max-h-[90vh] overflow-y-auto sm:max-w-2xl'
                            : 'sm:max-w-[440px]'
                    }
                >
                    <DialogHeader>
                        <DialogTitle className="text-[16px]">
                            Tugaskan {reportNumber}
                        </DialogTitle>
                        <DialogDescription className="text-[12.5px]">
                            {isCrossBorder
                                ? 'Laporan lintas batas ini akan dialihkan langsung ke Puskesmas terpilih.'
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

                        {hasGeoMaster && (
                            <div className="space-y-2.5">
                                <label
                                    htmlFor={`revise-local-${reportId}`}
                                    className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-3 py-2 text-[12px]"
                                >
                                    <input
                                        id={`revise-local-${reportId}`}
                                        type="checkbox"
                                        checked={updateDalamKotaAddress}
                                        disabled={pending}
                                        onChange={(e) =>
                                            setUpdateDalamKotaAddress(
                                                e.target.checked,
                                            )
                                        }
                                        className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span className="font-medium text-foreground">
                                        Perbarui alamat domisili pasien (Dalam
                                        Kota)
                                    </span>
                                </label>

                                {updateDalamKotaAddress && (
                                    <RevisedDomicileFields
                                        value={dalamKotaDraft}
                                        onChange={(next) => {
                                            setDalamKotaDraft(next);
                                            if (next.puskesmasId) {
                                                setTarget(next.puskesmasId);
                                            }
                                        }}
                                        currentDomicile={
                                            effectiveCurrentDomicile
                                        }
                                        kelurahanOptions={kelurahanOptions}
                                        puskesmasOptions={options}
                                        lockedScope="DALAM_KOTA"
                                        disabled={pending}
                                        idPrefix={`dbd-reassign-${reportId}`}
                                    />
                                )}
                            </div>
                        )}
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
                    <DialogContent
                        className={
                            updateLuarAddress
                                ? 'max-h-[90vh] overflow-y-auto sm:max-w-2xl'
                                : 'sm:max-w-[460px]'
                        }
                    >
                        <DialogHeader>
                            <DialogTitle className="text-[16px]">
                                Disposisi &amp; arsipkan kasus luar wilayah
                            </DialogTitle>
                            <DialogDescription className="text-[12.5px]">
                                Kasus {reportNumber} ({kota ?? 'luar kota'})
                                akan ditandai selesai diteruskan ke Dinas
                                Kesehatan Kota/Kabupaten tujuan dan dipindahkan
                                ke tab Diarsipkan.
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
                                    readOnly={updateLuarAddress}
                                    onChange={(e) =>
                                        setTargetCity(e.target.value)
                                    }
                                    placeholder="Contoh: Kabupaten Cirebon"
                                />
                            </div>

                            {hasGeoMaster && (
                                <div className="space-y-2.5">
                                    <label
                                        htmlFor={`revise-luar-${reportId}`}
                                        className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 px-3 py-2 text-[12px]"
                                    >
                                        <input
                                            id={`revise-luar-${reportId}`}
                                            type="checkbox"
                                            checked={updateLuarAddress}
                                            disabled={pending}
                                            onChange={(e) =>
                                                setUpdateLuarAddress(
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

                                    {updateLuarAddress && (
                                        <RevisedDomicileFields
                                            value={luarDraft}
                                            onChange={(next) => {
                                                setLuarDraft(next);
                                                if (next.kota) {
                                                    setTargetCity(next.kota);
                                                }
                                            }}
                                            currentDomicile={
                                                effectiveCurrentDomicile
                                            }
                                            kelurahanOptions={kelurahanOptions}
                                            puskesmasOptions={options}
                                            lockedScope="LUAR_WILAYAH"
                                            disabled={pending}
                                            idPrefix={`dbd-dispose-${reportId}`}
                                        />
                                    )}
                                </div>
                            )}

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
                                    Minimal 5 karakter. Saat diverifikasi &amp;
                                    diarsipkan, PDF resmi + tautan terenkripsi
                                    (3 hari) &amp; PIN otomatis dikirim via WA
                                    ke kontak di menu{' '}
                                    <strong>Rujukan Luar Wilayah</strong>.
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
