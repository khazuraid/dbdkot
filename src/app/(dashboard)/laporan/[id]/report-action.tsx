'use client';

import { useRef, useState, useTransition } from 'react';
import {
    createInitialRevisedDomicileDraft,
    type RevisedDomicileDraft,
    RevisedDomicileFields,
    validateRevisedDomicileDraft,
} from '@/components/geo/revised-domicile-fields';
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import type { Transition } from '@/lib/domain/report-detail';
import {
    type CurrentDomicileSnapshot,
    type PuskesmasWithCoverageOption,
    REJECTION_CATEGORIES,
    REJECTION_CATEGORY_LABEL,
    type RejectionCategory,
    type RevisedDomicileInput,
} from '@/lib/domain/revised-domicile-contracts';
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
import { reportAction } from './actions';

const MESSAGE: Record<string, string> = {
    NOT_FOUND: 'Laporan tidak ditemukan.',
    FORBIDDEN: 'Anda tidak berwenang untuk tindakan ini.',
    ILLEGAL_STATE: 'Status laporan sudah berubah. Muat ulang halaman.',
    NOTE_REQUIRED: 'Alasan penolakan wajib diisi minimal 5 karakter.',
    INVALID_REVISED_DOMICILE: 'Alamat revisian tidak valid.',
};

const REQUIRES_NOTE: Transition[] = ['REJECT', 'REJECT_BY_DINKES'];
const REQUIRES_DIALOG: Transition[] = [
    'REJECT',
    'REJECT_BY_DINKES',
    'REVERT_TO_ASSIGNED',
];

export function ReportAction({
    id,
    transition,
    label,
    primary,
    currentDomicile,
    kelurahanOptions = [],
    puskesmasOptions = [],
}: {
    id: string;
    transition: Transition;
    label: string;
    primary?: boolean;
    currentDomicile?: CurrentDomicileSnapshot;
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    puskesmasOptions?: PuskesmasWithCoverageOption[];
}) {
    const [pending, start] = useTransition();
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [note, setNote] = useState('');
    const [rejectionCategory, setRejectionCategory] =
        useState<RejectionCategory>('OUT_OF_AREA');
    const [addressUnknown, setAddressUnknown] = useState(false);
    const [revisedDraft, setRevisedDraft] = useState<RevisedDomicileDraft>(() =>
        createInitialRevisedDomicileDraft({
            scope: 'DALAM_KOTA',
            currentDomicile,
            kelurahanOptions,
            puskesmasOptions,
        }),
    );
    const noteRef = useRef<HTMLTextAreaElement>(null);

    const needsDialog = REQUIRES_DIALOG.includes(transition);
    const needsNote = REQUIRES_NOTE.includes(transition);
    const isRevert = transition === 'REVERT_TO_ASSIGNED';
    const isRejectTask = transition === 'REJECT';
    const hasGeoMaster =
        kelurahanOptions.length > 0 || puskesmasOptions.length > 0;
    const showRevisedDomicile =
        isRejectTask &&
        hasGeoMaster &&
        rejectionCategory === 'OUT_OF_AREA' &&
        !addressUnknown;

    const noteInputId = `reject-note-${id}-${transition}`;
    const noteHintId = `${noteInputId}-hint`;
    const noteErrorId = `${noteInputId}-error`;
    const categoryId = `reject-cat-${id}`;
    const unknownCheckId = `reject-unknown-${id}`;

    function resetRejectState() {
        setError(null);
        setNote('');
        setRejectionCategory('OUT_OF_AREA');
        setAddressUnknown(false);
        setRevisedDraft(
            createInitialRevisedDomicileDraft({
                scope: 'DALAM_KOTA',
                currentDomicile,
                kelurahanOptions,
                puskesmasOptions,
            }),
        );
    }

    function run(
        reasonNote?: string,
        options?: {
            rejectionCategory?: RejectionCategory;
            revisedDomicile?: RevisedDomicileInput;
        },
    ) {
        start(async () => {
            const result = await reportAction(
                id,
                transition,
                reasonNote,
                options,
            );

            if (result.ok) {
                resetRejectState();
                setOpen(false);
            } else {
                setError(
                    'error' in result && result.error
                        ? result.error
                        : 'reason' in result
                          ? (MESSAGE[result.reason] ?? 'Gagal.')
                          : 'Gagal.',
                );
            }
        });
    }

    function handleConfirmDialog() {
        const trimmed = note.trim();
        if (needsNote && trimmed.length < 5) {
            setError(MESSAGE.NOTE_REQUIRED);
            noteRef.current?.focus();
            return;
        }

        let revisedDomicile: RevisedDomicileInput | undefined;
        if (showRevisedDomicile) {
            const validated = validateRevisedDomicileDraft(revisedDraft);
            if (!validated.ok) {
                setError(validated.error);
                return;
            }
            revisedDomicile = validated.data;
        }

        setError(null);
        run(
            trimmed || undefined,
            isRejectTask ? { rejectionCategory, revisedDomicile } : undefined,
        );
    }

    return (
        <div className="flex flex-col items-end gap-1">
            <Button
                type="button"
                variant={primary ? 'default' : 'outline'}
                className="h-9 px-3 transition-[transform,background-color,border-color,color] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
                disabled={pending}
                onClick={() => {
                    if (needsDialog) {
                        resetRejectState();
                        setOpen(true);
                    } else {
                        run();
                    }
                }}
            >
                <span
                    className={
                        pending
                            ? 'opacity-70 blur-[1.5px] transition-[filter,opacity] duration-150 ease-out'
                            : 'blur-0 opacity-100 transition-[filter,opacity] duration-150 ease-out'
                    }
                >
                    {pending ? 'Memproses…' : label}
                </span>
            </Button>
            {error && !open && (
                <span
                    role="alert"
                    className="text-[12px] text-[var(--negative)]"
                >
                    {error}
                </span>
            )}

            {needsDialog && (
                <Dialog
                    open={open}
                    onOpenChange={(next) => {
                        if (!pending) setOpen(next);
                    }}
                >
                    <DialogContent
                        className={
                            isRejectTask && hasGeoMaster
                                ? 'max-h-[90vh] overflow-y-auto sm:max-w-2xl'
                                : 'sm:max-w-md'
                        }
                        onInteractOutside={(e) => {
                            if (pending || note.trim().length > 0) {
                                e.preventDefault();
                            }
                        }}
                        onEscapeKeyDown={(e) => {
                            if (pending) e.preventDefault();
                        }}
                    >
                        <DialogHeader>
                            <DialogTitle>
                                {isRevert
                                    ? 'Kembalikan ke Belum Diterima?'
                                    : isRejectTask
                                      ? 'Tolak Penugasan Kasus'
                                      : 'Tolak Hasil PE'}
                            </DialogTitle>
                            <DialogDescription>
                                {isRevert
                                    ? 'Status laporan akan dikembalikan ke "Menunggu respon Puskesmas" (ASSIGNED) dan SLA 24 jam dimulai ulang. Puskesmas dapat menerima atau menolak ulang melalui web maupun balasan WhatsApp TERIMA/TOLAK.'
                                    : isRejectTask
                                      ? 'Cantumkan kategori, alasan penolakan, dan alamat domisili revisian (Dalam Kota atau Luar Wilayah) agar Dinas Kesehatan dapat melakukan disposisi yang tepat.'
                                      : 'Cantumkan alasan penolakan hasil PE sebagai catatan perbaikan.'}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-3 py-2">
                            {isRejectTask && (
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor={categoryId}
                                        className="text-[12.5px]"
                                    >
                                        Kategori penolakan{' '}
                                        <span
                                            aria-hidden
                                            className="text-[var(--negative)]"
                                        >
                                            *
                                        </span>
                                    </Label>
                                    <select
                                        id={categoryId}
                                        value={rejectionCategory}
                                        disabled={pending}
                                        onChange={(e) => {
                                            setRejectionCategory(
                                                e.target
                                                    .value as RejectionCategory,
                                            );
                                            setError(null);
                                        }}
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20"
                                    >
                                        {REJECTION_CATEGORIES.map((cat) => (
                                            <option key={cat} value={cat}>
                                                {REJECTION_CATEGORY_LABEL[cat]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {isRejectTask &&
                                hasGeoMaster &&
                                rejectionCategory === 'OUT_OF_AREA' && (
                                    <div className="space-y-2.5">
                                        <label
                                            htmlFor={unknownCheckId}
                                            className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-3 py-2 text-[12px]"
                                        >
                                            <input
                                                id={unknownCheckId}
                                                type="checkbox"
                                                checked={addressUnknown}
                                                disabled={pending}
                                                onChange={(e) => {
                                                    setAddressUnknown(
                                                        e.target.checked,
                                                    );
                                                    setError(null);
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
                                                    atau tidak ada informasi
                                                    alamat pengganti.
                                                </span>
                                            </span>
                                        </label>

                                        {!addressUnknown && (
                                            <RevisedDomicileFields
                                                value={revisedDraft}
                                                onChange={(next) => {
                                                    setRevisedDraft(next);
                                                    setError(null);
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
                                                disabled={pending}
                                                idPrefix={`dbd-reject-${id}`}
                                            />
                                        )}
                                    </div>
                                )}

                            <div className="space-y-1.5">
                                <Label
                                    htmlFor={noteInputId}
                                    className="text-[12.5px]"
                                >
                                    {isRevert ? (
                                        'Catatan admin (opsional)'
                                    ) : (
                                        <>
                                            Alasan penolakan{' '}
                                            <span
                                                aria-hidden
                                                className="text-[var(--negative)]"
                                            >
                                                *
                                            </span>
                                        </>
                                    )}
                                </Label>
                                <p
                                    id={noteHintId}
                                    className="text-[11.5px] text-muted-foreground"
                                >
                                    {isRevert
                                        ? 'Opsional — dicatat pada audit log dan notifikasi Puskesmas (maksimal 1000 karakter).'
                                        : 'Wajib minimal 5 karakter (maksimal 1000 karakter).'}
                                </p>
                                <Textarea
                                    ref={noteRef}
                                    id={noteInputId}
                                    value={note}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setNote(next);
                                        if (
                                            error &&
                                            (!needsNote ||
                                                next.trim().length >= 5)
                                        ) {
                                            setError(null);
                                        }
                                    }}
                                    placeholder={
                                        isRevert
                                            ? 'Contoh: Penerimaan sebelumnya tidak sengaja / perlu konfirmasi ulang Puskesmas…'
                                            : 'Contoh: Alamat pasien berada di luar wilayah kerja kelurahan kami…'
                                    }
                                    rows={3}
                                    required={needsNote}
                                    disabled={pending}
                                    aria-invalid={Boolean(error)}
                                    aria-describedby={
                                        error
                                            ? `${noteHintId} ${noteErrorId}`
                                            : noteHintId
                                    }
                                />
                            </div>

                            {error && (
                                <p
                                    id={noteErrorId}
                                    role="alert"
                                    className="text-[12px] font-medium text-[var(--negative)]"
                                >
                                    {error}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={pending}
                                onClick={() => setOpen(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                variant={isRevert ? 'default' : 'destructive'}
                                disabled={pending}
                                onClick={handleConfirmDialog}
                            >
                                {pending
                                    ? 'Memproses…'
                                    : isRevert
                                      ? 'Kembalikan ke Belum Diterima'
                                      : showRevisedDomicile &&
                                          revisedDraft.scope === 'LUAR_WILAYAH'
                                        ? 'Tolak & Alihkan ke Lintas Wilayah'
                                        : 'Konfirmasi Penolakan'}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
