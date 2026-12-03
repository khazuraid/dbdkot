'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { AbjSurveyListRow } from '@/lib/domain/abj';
import {
    ABJ_CATEGORY_SHORT,
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
} from '@/lib/domain/abj-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { verifyAbjSurveyAction } from '@/app/(dashboard)/abj/actions';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function AbjVerifyQueue({ rows }: { rows: AbjSurveyListRow[] }) {
    const router = useRouter();
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [notesById, setNotesById] = useState<Record<string, string>>({});
    const [, startTransition] = useTransition();

    function decide(id: string, decision: 'VERIFIED' | 'REJECTED') {
        const notes = (notesById[id] ?? '').trim();
        if (decision === 'REJECTED' && notes.length < 5) {
            toast.error('Isi alasan revisi minimal 5 karakter terlebih dahulu.');
            return;
        }
        setPendingId(id);
        startTransition(async () => {
            const res = await verifyAbjSurveyAction(id, { decision, notes });
            setPendingId(null);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                decision === 'VERIFIED'
                    ? 'Laporan ABJ disetujui.'
                    : 'Laporan ABJ dikembalikan ke Puskesmas.',
            );
            router.refresh();
        });
    }

    if (rows.length === 0) {
        return (
            <div className="px-6 py-12 text-center text-[13.5px] text-muted-foreground">
                Tidak ada laporan survei ABJ yang menunggu verifikasi saat ini.
            </div>
        );
    }

    return (
        <div className="divide-y divide-[var(--rule)]">
            {rows.map((row) => {
                const busy = pendingId === row.id;
                return (
                    <div
                        key={row.id}
                        className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
                    >
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <Link
                                    href={`/abj/${row.id}`}
                                    className="font-mono text-[13px] font-semibold text-[var(--accent)] hover:underline"
                                >
                                    {row.surveyNumber}
                                </Link>
                                <StatusText tone={ABJ_ZONE_TONE[row.abjZone]}>
                                    ABJ {row.abj.toFixed(1)}% ·{' '}
                                    {ABJ_ZONE_LABEL[row.abjZone]}
                                </StatusText>
                                <span className="text-[12px] text-muted-foreground">
                                    {ABJ_CATEGORY_SHORT[row.category]}
                                </span>
                            </div>
                            <p className="text-[13.5px] font-medium text-foreground">
                                Kel. {row.kelurahanName}, Kec. {row.kecamatan}
                                {row.rw || row.rt
                                    ? ` (RW ${row.rw ?? '-'}/RT ${row.rt ?? '-'})`
                                    : ''}
                            </p>
                            <p className="text-[12px] text-muted-foreground">
                                {row.institutionName} · Petugas:{' '}
                                {row.officerName} · {formatDate(row.surveyDate)}{' '}
                                · {formatNumber(row.housesInspected)} rumah (+
                                {row.housesPositive} pos) · HI{' '}
                                {row.houseIndex.toFixed(1)}% / CI{' '}
                                {row.containerIndex.toFixed(1)}%
                            </p>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <Input
                                value={notesById[row.id] ?? ''}
                                onChange={(e) =>
                                    setNotesById((prev) => ({
                                        ...prev,
                                        [row.id]: e.target.value,
                                    }))
                                }
                                placeholder="Catatan / alasan revisi..."
                                className="h-8 w-full text-[12.5px] sm:w-[220px]"
                            />
                            <div className="flex items-center gap-1.5">
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => decide(row.id, 'VERIFIED')}
                                >
                                    {busy ? (
                                        <Loader2 className="size-3.5 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="size-3.5" />
                                    )}
                                    Setujui
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => decide(row.id, 'REJECTED')}
                                    className="border-[var(--pill-negative-border)] text-[var(--pill-negative-ink)] hover:bg-[var(--pill-negative-bg)]"
                                >
                                    <XCircle className="size-3.5" />
                                    Revisi
                                </Button>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
