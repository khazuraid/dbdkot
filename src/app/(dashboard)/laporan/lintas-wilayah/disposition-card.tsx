'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, ChevronDown, ChevronUp, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { StatusText } from '@/components/shell/status-text';
import { formatDate } from '@/lib/format';
import { crossBorderDispositionSchema } from '@/lib/domain/form-contracts';
import type {
    CrossBorderCategory,
    ReportStatus,
} from '@/lib/domain/report-labels';
import {
    ReassignControl,
    type PuskesmasOption,
} from '@/app/(dashboard)/admin/koreksi-wilayah/reassign-control';
import { disposeCrossBorderAction } from './actions';

export type CrossBorderRow = {
    id: string;
    reportNumber: string;
    kota: string | null;
    provinsi: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    rejectionReason?: string | null;
    rejectionCategory?: string | null;
    assignedPuskesmasId?: string | null;
    assignedPuskesmasName?: string | null;
    reporterName?: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    caseType: string;
    status: ReportStatus;
    category: CrossBorderCategory;
    createdAt: Date | string;
};

export function DispositionCard({
    row,
    puskesmasOptions,
}: {
    row: CrossBorderRow;
    puskesmasOptions: PuskesmasOption[];
}) {
    const router = useRouter();
    const [targetCity, setTargetCity] = useState(
        row.crossBorderTargetCity ?? row.kota ?? '',
    );
    const [notes, setNotes] = useState(row.crossBorderNotes ?? '');
    const [errors, setErrors] = useState<{
        targetCity?: string;
        notes?: string;
    }>({});
    const [showDisposeForm, setShowDisposeForm] = useState(
        row.category === 'OUT_OF_CITY' || row.category === 'ARCHIVED',
    );
    const [pending, start] = useTransition();

    const isArchived = row.category === 'ARCHIVED';
    const isRejected = row.status === 'PUSKESMAS_REJECTED';
    const isCrossPuskesmas = row.category === 'CROSS_PUSKESMAS';

    const statusBadge = isArchived
        ? { tone: 'good' as const, label: 'Sudah Didisposisikan' }
        : isRejected
          ? { tone: 'bad' as const, label: 'Ditolak Puskesmas' }
          : isCrossPuskesmas
            ? { tone: 'warn' as const, label: 'Belum Dipetakan Puskesmas' }
            : { tone: 'warn' as const, label: 'Luar Kota / Kabupaten' };

    function handleDispose(e: React.FormEvent) {
        e.preventDefault();
        setErrors({});

        const parsed = crossBorderDispositionSchema.safeParse({
            reportId: row.id,
            targetCity,
            notes,
        });

        if (!parsed.success) {
            const errMap: { targetCity?: string; notes?: string } = {};
            for (const issue of parsed.error.issues) {
                if (issue.path[0] === 'targetCity')
                    errMap.targetCity = issue.message;
                if (issue.path[0] === 'notes') errMap.notes = issue.message;
            }
            setErrors(errMap);
            toast.error(
                parsed.error.issues[0]?.message ??
                    'Data disposisi belum lengkap.',
            );
            return;
        }

        start(async () => {
            const res = await disposeCrossBorderAction({
                reportId: parsed.data.reportId,
                targetCity: parsed.data.targetCity,
                notes: parsed.data.notes,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                `Disposisi ${row.reportNumber} dikirim & diarsipkan.`,
            );
            router.refresh();
        });
    }

    return (
        <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href={`/laporan/${row.id}`}
                            className="font-mono text-[13.5px] font-semibold text-[var(--accent)] hover:underline"
                        >
                            {row.reportNumber}
                        </Link>
                        <StatusText tone={statusBadge.tone}>
                            {statusBadge.label}
                        </StatusText>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                        Domisili: {row.kelurahan ?? '-'},{' '}
                        {row.kecamatan ?? '-'}, {row.kota ?? '-'}
                        {row.provinsi ? `, ${row.provinsi}` : ''} · Dilaporkan:{' '}
                        {formatDate(row.createdAt)}
                    </p>
                    {(row.reporterName || row.assignedPuskesmasName) && (
                        <p className="text-[12px] text-muted-foreground">
                            {row.reporterName
                                ? `Sumber: ${row.reporterName}`
                                : ''}
                            {row.reporterName && row.assignedPuskesmasName
                                ? ' · '
                                : ''}
                            {row.assignedPuskesmasName
                                ? `Puskesmas sebelumnya: ${row.assignedPuskesmasName}`
                                : ''}
                        </p>
                    )}
                </div>

                {!isArchived && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <ReassignControl
                            reportId={row.id}
                            reportNumber={row.reportNumber}
                            status={row.status}
                            kelurahan={row.kelurahan}
                            kota={row.kota}
                            options={puskesmasOptions}
                        />
                        {isCrossPuskesmas && (
                            <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                onClick={() =>
                                    setShowDisposeForm((prev) => !prev)
                                }
                            >
                                {showDisposeForm ? (
                                    <ChevronUp aria-hidden />
                                ) : (
                                    <ChevronDown aria-hidden />
                                )}
                                Disposisi Luar Kota
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {isRejected && (
                <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--negative)]/25 bg-[var(--pill-negative-bg)] px-3 py-2 text-[12.5px] text-[var(--negative)]">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <div>
                        <span className="font-medium">
                            Alasan Penolakan Puskesmas:
                        </span>{' '}
                        {row.rejectionReason?.trim() ||
                            'Tidak ada catatan penolakan.'}
                    </div>
                </div>
            )}

            {showDisposeForm && (
                <form onSubmit={handleDispose} className="flex flex-col gap-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`city-${row.id}`}>
                                Dinkes Kota/Kab Tujuan
                            </Label>
                            <Input
                                id={`city-${row.id}`}
                                value={targetCity}
                                onChange={(e) => {
                                    setTargetCity(e.target.value);
                                    if (errors.targetCity)
                                        setErrors((prev) => ({
                                            ...prev,
                                            targetCity: undefined,
                                        }));
                                }}
                                placeholder="Contoh: Kabupaten Cirebon"
                                disabled={isArchived}
                                aria-invalid={Boolean(errors.targetCity)}
                                required
                            />
                            {errors.targetCity && (
                                <p className="text-[11.5px] text-[var(--negative)]">
                                    {errors.targetCity}
                                </p>
                            )}
                        </div>
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                            <Label htmlFor={`notes-${row.id}`}>
                                Catatan Disposisi / Nomor Surat Rujukan
                            </Label>
                            <Textarea
                                id={`notes-${row.id}`}
                                rows={1}
                                value={notes}
                                onChange={(e) => {
                                    setNotes(e.target.value);
                                    if (errors.notes)
                                        setErrors((prev) => ({
                                            ...prev,
                                            notes: undefined,
                                        }));
                                }}
                                placeholder="Diteruskan ke Dinkes Kota/Kab tujuan via surat / WA resmi..."
                                disabled={isArchived}
                                aria-invalid={Boolean(errors.notes)}
                                required
                            />
                            {errors.notes && (
                                <p className="text-[11.5px] text-[var(--negative)]">
                                    {errors.notes}
                                </p>
                            )}
                        </div>
                    </div>

                    {!isArchived && (
                        <div className="flex justify-end">
                            <Button type="submit" size="sm" disabled={pending}>
                                <Send data-icon="inline-start" />
                                {pending
                                    ? 'Memproses...'
                                    : 'Kirim Disposisi & Arsipkan'}
                            </Button>
                        </div>
                    )}
                </form>
            )}
        </div>
    );
}
