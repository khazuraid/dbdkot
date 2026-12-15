'use client';

import { useState } from 'react';
import { Syringe } from 'lucide-react';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_DOSE_DAY_DISPLAY,
    GHPR_DOSE_STATUS_LABEL,
} from '@/lib/domain/ghpr-labels';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import { formatDate } from '@/lib/format';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { recordVarDoseAction, stopVarHealthyHprAction } from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
) => void;

export function GhprVarTab({
    detail,
    actorName,
    canRecordDose,
    canManageObservation,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    actorName: string;
    canRecordDose: boolean;
    canManageObservation: boolean;
    pending: boolean;
    runAction: RunActionFn;
}) {
    const [editingDoseId, setEditingDoseId] = useState<string | null>(null);
    const [doseDate, setDoseDate] = useState(toDateIsoJakarta(new Date()));
    const [doseOfficer, setDoseOfficer] = useState(actorName);
    const [doseBrand, setDoseBrand] = useState('');
    const [doseBatch, setDoseBatch] = useState('');
    const [doseRoute, setDoseRoute] = useState<'IM' | 'ID'>('IM');
    const [doseNotes, setDoseNotes] = useState('');

    const [showStopBox, setShowStopBox] = useState(false);
    const [disnakOfficer, setDisnakOfficer] = useState(
        detail.disnakOfficerName ?? '',
    );
    const [stopNotes, setStopNotes] = useState(
        'HPR tampak sehat selama 14 hari observasi bersama Dinas Peternakan.',
    );

    const scheduledDosesCount = detail.doses.filter(
        (d) => d.status === 'SCHEDULED',
    ).length;

    const rujukanName =
        detail.rabiesCenterName ??
        detail.assignedPuskesmasName ??
        'Puskesmas Domisili';

    return (
        <Panel
            title="Jadwal & Realisasi VAR"
            subtitle={`Rabies Center rujukan: ${rujukanName}`}
            aside={
                canManageObservation && scheduledDosesCount > 0 ? (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowStopBox((v) => !v)}
                    >
                        Hentikan Sisa VAR (HPR Sehat 14H)
                    </Button>
                ) : undefined
            }
        >
            <div className="space-y-4 p-4">
                {showStopBox && (
                    <div className="space-y-2.5 rounded-[var(--radius-control)] border border-emerald-500/40 bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                        <p className="text-[12.5px] font-semibold text-foreground">
                            Konfirmasi Penghentian Sisa Dosis VAR (Kemenkes RI)
                        </p>
                        <Input
                            value={disnakOfficer}
                            onChange={(e) => setDisnakOfficer(e.target.value)}
                            placeholder="Nama petugas Dinas Peternakan / Puskeswan"
                            aria-label="Nama petugas Dinas Peternakan"
                        />
                        <Textarea
                            rows={2}
                            value={stopNotes}
                            onChange={(e) => setStopNotes(e.target.value)}
                            aria-label="Catatan penghentian VAR"
                        />
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setShowStopBox(false)}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={pending}
                                onClick={() =>
                                    runAction(async () => {
                                        const r =
                                            await stopVarHealthyHprAction({
                                                reportId: detail.id,
                                                disnakOfficerName:
                                                    disnakOfficer,
                                                notes: stopNotes,
                                            });
                                        if (r.ok) setShowStopBox(false);
                                        return r;
                                    }, 'Sisa dosis VAR dihentikan & observasi ditandai sehat 14 hari.')
                                }
                            >
                                Konfirmasi Hentikan Sisa VAR
                            </Button>
                        </div>
                    </div>
                )}

                {detail.doses.length === 0 ? (
                    <p className="py-6 text-center text-[13px] text-muted-foreground">
                        Tidak ada jadwal dosis VAR aktif untuk kasus ini.
                    </p>
                ) : (
                    <div className="divide-y divide-[var(--rule)] rounded-[var(--radius-control)] border border-[var(--border)]">
                        {detail.doses.map((dose) => (
                            <div key={dose.id} className="p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Syringe
                                            className="size-4 text-[var(--accent)]"
                                            aria-hidden
                                        />
                                        <span className="text-[13px] font-semibold">
                                            {
                                                GHPR_DOSE_DAY_DISPLAY[
                                                    dose.dayLabel
                                                ]
                                            }
                                        </span>
                                        <Badge variant="outline">
                                            {dose.doseType} · {dose.doseCount}{' '}
                                            dosis
                                        </Badge>
                                        <StatusText
                                            tone={
                                                dose.status === 'COMPLETED' ||
                                                dose.status ===
                                                    'STOPPED_HEALTHY_HPR'
                                                    ? 'good'
                                                    : dose.status ===
                                                        'SCHEDULED'
                                                      ? 'warn'
                                                      : 'neutral'
                                            }
                                        >
                                            {GHPR_DOSE_STATUS_LABEL[dose.status]}
                                        </StatusText>
                                    </div>

                                    {canRecordDose &&
                                        dose.status === 'SCHEDULED' && (
                                            <Button
                                                type="button"
                                                size="xs"
                                                variant={
                                                    editingDoseId === dose.id
                                                        ? 'secondary'
                                                        : 'default'
                                                }
                                                onClick={() =>
                                                    setEditingDoseId(
                                                        editingDoseId ===
                                                            dose.id
                                                            ? null
                                                            : dose.id,
                                                    )
                                                }
                                            >
                                                {editingDoseId === dose.id
                                                    ? 'Tutup'
                                                    : 'Catat Suntikan'}
                                            </Button>
                                        )}
                                </div>

                                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                                    {dose.scheduledDate && (
                                        <span>
                                            Jadwal:{' '}
                                            <strong className="font-mono text-foreground">
                                                {formatDate(dose.scheduledDate)}
                                            </strong>
                                        </span>
                                    )}
                                    {dose.administeredAt && (
                                        <span>
                                            Diberikan:{' '}
                                            <strong className="font-mono text-foreground">
                                                {formatDate(
                                                    dose.administeredAt,
                                                )}
                                            </strong>{' '}
                                            di{' '}
                                            {dose.administeredFacilityName ??
                                                '-'}{' '}
                                            (Petugas:{' '}
                                            {dose.administeredByName ?? '-'}
                                            {dose.batchNumber
                                                ? ` · Batch ${dose.batchNumber}`
                                                : ''}
                                            )
                                        </span>
                                    )}
                                </div>

                                {editingDoseId === dose.id && (
                                    <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/50 p-3 sm:grid-cols-2">
                                        <Input
                                            type="date"
                                            aria-label="Tanggal pemberian dosis"
                                            value={doseDate}
                                            onChange={(e) =>
                                                setDoseDate(e.target.value)
                                            }
                                        />
                                        <Input
                                            aria-label="Nama petugas pemberi"
                                            value={doseOfficer}
                                            onChange={(e) =>
                                                setDoseOfficer(e.target.value)
                                            }
                                            placeholder="Nama petugas pemberi"
                                        />
                                        <Input
                                            aria-label="Merek vaksin"
                                            value={doseBrand}
                                            onChange={(e) =>
                                                setDoseBrand(e.target.value)
                                            }
                                            placeholder="Merek vaksin (mis. Verorab)"
                                        />
                                        <div className="grid grid-cols-2 gap-1.5">
                                            <Input
                                                aria-label="Nomor batch"
                                                value={doseBatch}
                                                onChange={(e) =>
                                                    setDoseBatch(e.target.value)
                                                }
                                                placeholder="No. Batch"
                                            />
                                            <select
                                                aria-label="Rute pemberian"
                                                value={doseRoute}
                                                onChange={(e) =>
                                                    setDoseRoute(
                                                        e.target.value as
                                                            | 'IM'
                                                            | 'ID',
                                                    )
                                                }
                                                className="h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                            >
                                                <option value="IM">IM</option>
                                                <option value="ID">ID</option>
                                            </select>
                                        </div>
                                        <Input
                                            className="sm:col-span-2"
                                            aria-label="Catatan suntikan"
                                            value={doseNotes}
                                            onChange={(e) =>
                                                setDoseNotes(e.target.value)
                                            }
                                            placeholder="Catatan tambahan (opsional)"
                                        />
                                        <div className="flex justify-end gap-2 sm:col-span-2">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() =>
                                                    setEditingDoseId(null)
                                                }
                                            >
                                                Batal
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={pending}
                                                onClick={() =>
                                                    runAction(async () => {
                                                        const r =
                                                            await recordVarDoseAction(
                                                                {
                                                                    reportId:
                                                                        detail.id,
                                                                    doseId: dose.id,
                                                                    administeredAt:
                                                                        doseDate,
                                                                    administeredByName:
                                                                        doseOfficer,
                                                                    vaccineBrand:
                                                                        doseBrand,
                                                                    batchNumber:
                                                                        doseBatch,
                                                                    route: doseRoute,
                                                                    notes: doseNotes,
                                                                },
                                                            );
                                                        if (r.ok)
                                                            setEditingDoseId(
                                                                null,
                                                            );
                                                        return r;
                                                    }, `Dosis ${GHPR_DOSE_DAY_DISPLAY[dose.dayLabel]} berhasil dicatat.`)
                                                }
                                            >
                                                Simpan Suntikan
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </Panel>
    );
}
