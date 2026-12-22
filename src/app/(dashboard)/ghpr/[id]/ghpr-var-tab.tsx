'use client';

import { Syringe } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_DOSE_DAY_DISPLAY,
    GHPR_DOSE_STATUS_LABEL,
    GHPR_VAR_REGIMEN_LABEL,
    GHPR_VAR_REGIMENS,
    type GhprVarRegimen,
} from '@/lib/domain/ghpr-labels';
import type { VarStockInstitutionSummary } from '@/lib/domain/ghpr-serum';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    initiateGhprVarScheduleAction,
    recordVarDoseAction,
    stopVarHealthyHprAction,
} from '../actions';

type RunActionFn = (
    fn: () => Promise<{ ok: boolean; error?: string; stockNote?: string }>,
    okMsg: string,
) => void;

export function GhprVarTab({
    detail,
    actorName,
    actorInstitutionId = null,
    actorInstitutionName,
    rabiesCenters,
    varStockSources = [],
    canRecordDose,
    canManageObservation,
    pending,
    runAction,
}: {
    detail: GhprReportDetail;
    actorName: string;
    actorInstitutionId?: string | null;
    actorInstitutionName: string | null;
    rabiesCenters: Array<{ id: string; name: string; isRabiesCenter: boolean }>;
    varStockSources?: VarStockInstitutionSummary[];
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
    const [facilityMode, setFacilityMode] = useState<
        'SELF' | 'REGISTERED' | 'EXTERNAL'
    >('SELF');
    const [administeredInstitutionId, setAdministeredInstitutionId] =
        useState('');
    const [administeredFacilityName, setAdministeredFacilityName] =
        useState('');
    const [stockSourceInstitutionId, setStockSourceInstitutionId] =
        useState('');

    const [showInitiateBox, setShowInitiateBox] = useState(false);
    const [initActionType, setInitActionType] = useState<'VAR' | 'BOOSTER'>(
        'VAR',
    );
    const [initRegimen, setInitRegimen] =
        useState<GhprVarRegimen>('ZAGREB_211');
    const [initDay0Date, setInitDay0Date] = useState(
        toDateIsoJakarta(new Date()),
    );
    const [initRoute, setInitRoute] = useState<'IM' | 'ID'>('IM');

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
    const hasActiveSchedule = detail.doses.some(
        (d) =>
            d.status === 'SCHEDULED' ||
            d.status === 'COMPLETED' ||
            d.status === 'STOPPED_HEALTHY_HPR',
    );
    const canInitiateVar =
        !hasActiveSchedule &&
        canRecordDose &&
        detail.status !== 'DRAFT' &&
        detail.status !== 'CLOSED' &&
        detail.status !== 'ARCHIVED_CROSS_BORDER';

    const rujukanName =
        detail.rabiesCenterName ??
        detail.assignedPuskesmasName ??
        'Puskesmas Domisili';

    function openDoseEditor(doseId: string) {
        if (editingDoseId === doseId) {
            setEditingDoseId(null);
            return;
        }
        setEditingDoseId(doseId);
        setDoseDate(toDateIsoJakarta(new Date()));
        setDoseOfficer(actorName);
        setDoseBrand('');
        setDoseBatch('');
        setDoseRoute('IM');
        setDoseNotes('');
        setFacilityMode('SELF');
        setAdministeredInstitutionId('');
        setAdministeredFacilityName('');
        setStockSourceInstitutionId('');
    }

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
                {canInitiateVar && (
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] p-3.5 text-[var(--pill-info-ink)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-[12.5px] font-semibold">
                                    Belum ada jadwal VAR aktif (sebelumnya
                                    ditunda / belum diberikan)
                                </p>
                                <p className="text-[11.5px] opacity-85">
                                    Jika pasien sekarang memerlukan vaksinasi,
                                    mulai jadwal VAR H-0 langsung dari sini
                                    tanpa perlu mengedit laporan pelapor.
                                </p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                className="active:scale-[0.97]"
                                variant={
                                    showInitiateBox ? 'secondary' : 'default'
                                }
                                onClick={() => setShowInitiateBox((v) => !v)}
                            >
                                {showInitiateBox
                                    ? 'Tutup Form'
                                    : 'Mulai Jadwal VAR'}
                            </Button>
                        </div>

                        {showInitiateBox && (
                            <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--pill-info-border)] pt-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <label
                                        htmlFor="init-var-type"
                                        className="text-[11.5px] font-medium text-muted-foreground"
                                    >
                                        Jenis Tindakan
                                    </label>
                                    <select
                                        id="init-var-type"
                                        value={initActionType}
                                        onChange={(e) => {
                                            const next = e.target.value as
                                                'VAR' | 'BOOSTER';
                                            setInitActionType(next);
                                            if (next === 'BOOSTER') {
                                                setInitRegimen('BOOSTER');
                                            } else if (
                                                initRegimen === 'BOOSTER'
                                            ) {
                                                setInitRegimen('ZAGREB_211');
                                            }
                                        }}
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    >
                                        <option value="VAR">Regimen VAR</option>
                                        <option value="BOOSTER">BOOSTER</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label
                                        htmlFor="init-var-regimen"
                                        className="text-[11.5px] font-medium text-muted-foreground"
                                    >
                                        Regimen Jadwal
                                    </label>
                                    <select
                                        id="init-var-regimen"
                                        value={initRegimen}
                                        onChange={(e) =>
                                            setInitRegimen(
                                                e.target
                                                    .value as GhprVarRegimen,
                                            )
                                        }
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    >
                                        {GHPR_VAR_REGIMENS.filter(
                                            (r) => r !== 'NONE',
                                        ).map((reg) => (
                                            <option key={reg} value={reg}>
                                                {GHPR_VAR_REGIMEN_LABEL[reg]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label
                                        htmlFor="init-var-day0"
                                        className="text-[11.5px] font-medium text-muted-foreground"
                                    >
                                        Tanggal Mulai H-0
                                    </label>
                                    <Input
                                        id="init-var-day0"
                                        type="date"
                                        value={initDay0Date}
                                        onChange={(e) =>
                                            setInitDay0Date(e.target.value)
                                        }
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label
                                        htmlFor="init-var-route"
                                        className="text-[11.5px] font-medium text-muted-foreground"
                                    >
                                        Rute Pemberian
                                    </label>
                                    <select
                                        id="init-var-route"
                                        value={initRoute}
                                        onChange={(e) =>
                                            setInitRoute(
                                                e.target.value as 'IM' | 'ID',
                                            )
                                        }
                                        className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                    >
                                        <option value="IM">IM</option>
                                        <option value="ID">ID</option>
                                    </select>
                                </div>
                                <div className="flex justify-end gap-2 sm:col-span-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() =>
                                            setShowInitiateBox(false)
                                        }
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={pending || !initDay0Date}
                                        onClick={() =>
                                            runAction(async () => {
                                                const r =
                                                    await initiateGhprVarScheduleAction(
                                                        {
                                                            reportId: detail.id,
                                                            varActionType:
                                                                initActionType,
                                                            varRegimen:
                                                                initRegimen,
                                                            day0Date:
                                                                initDay0Date,
                                                            route: initRoute,
                                                        },
                                                    );
                                                if (r.ok) {
                                                    setShowInitiateBox(false);
                                                }
                                                return r;
                                            }, 'Jadwal VAR berhasil dibuat. Silakan catat suntikan H-0.')
                                        }
                                    >
                                        Simpan &amp; Buat Jadwal VAR
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {showStopBox && (
                    <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] p-3 text-[var(--pill-positive-ink)]">
                        <p className="text-[12.5px] font-semibold">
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
                                        const r = await stopVarHealthyHprAction(
                                            {
                                                reportId: detail.id,
                                                disnakOfficerName:
                                                    disnakOfficer,
                                                notes: stopNotes,
                                            },
                                        );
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
                    <div className="flex flex-col items-center gap-2 py-8 text-center">
                        <span className="grid size-10 place-items-center rounded-full border border-[var(--border)] bg-[var(--raised)] text-muted-foreground">
                            <Syringe className="size-4" aria-hidden />
                        </span>
                        <p className="text-[13px] font-medium text-foreground">
                            Belum ada jadwal dosis VAR
                        </p>
                        <p className="max-w-[40ch] text-[12px] text-muted-foreground">
                            Tidak ada jadwal vaksinasi aktif untuk kasus ini.
                            {canInitiateVar
                                ? ' Gunakan tombol Mulai Jadwal VAR di atas bila pasien memerlukan vaksinasi.'
                                : ''}
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                        {detail.doses.map((dose) => {
                            const shortDay = dose.dayLabel.replace('DAY_', 'H');
                            return (
                                <div key={dose.id} className="py-3.5 first:pt-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span
                                                className={cn(
                                                    'inline-flex h-7 min-w-[36px] items-center justify-center rounded-[var(--radius-sm)] border px-1.5 font-mono text-[11px] font-semibold tabular-nums',
                                                    dose.status ===
                                                        'COMPLETED' ||
                                                        dose.status ===
                                                            'STOPPED_HEALTHY_HPR'
                                                        ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                        : dose.status ===
                                                            'SCHEDULED'
                                                          ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                          : 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
                                                )}
                                            >
                                                {shortDay}
                                            </span>
                                            <span className="text-[13px] font-semibold text-foreground">
                                                {
                                                    GHPR_DOSE_DAY_DISPLAY[
                                                        dose.dayLabel
                                                    ]
                                                }
                                            </span>
                                            <Badge
                                                variant="outline"
                                                className="font-mono text-[11px] tabular-nums"
                                            >
                                                {dose.doseType} ·{' '}
                                                {dose.doseCount} dosis
                                            </Badge>
                                            <StatusText
                                                tone={
                                                    dose.status ===
                                                        'COMPLETED' ||
                                                    dose.status ===
                                                        'STOPPED_HEALTHY_HPR'
                                                        ? 'good'
                                                        : dose.status ===
                                                            'SCHEDULED'
                                                          ? 'warn'
                                                          : 'neutral'
                                                }
                                            >
                                                {
                                                    GHPR_DOSE_STATUS_LABEL[
                                                        dose.status
                                                    ]
                                                }
                                            </StatusText>
                                        </div>

                                        {canRecordDose &&
                                            dose.status === 'SCHEDULED' && (
                                                <Button
                                                    type="button"
                                                    size="xs"
                                                    className="active:scale-[0.97]"
                                                    variant={
                                                        editingDoseId ===
                                                        dose.id
                                                            ? 'secondary'
                                                            : 'default'
                                                    }
                                                    onClick={() =>
                                                        openDoseEditor(dose.id)
                                                    }
                                                >
                                                    {editingDoseId === dose.id
                                                        ? 'Tutup'
                                                        : 'Catat Suntikan'}
                                                </Button>
                                            )}
                                    </div>

                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 pl-0 text-[12px] text-muted-foreground sm:pl-[46px]">
                                        {dose.scheduledDate && (
                                            <span>
                                                Jadwal:{' '}
                                                <strong className="font-mono text-foreground tabular-nums">
                                                    {formatDate(
                                                        dose.scheduledDate,
                                                    )}
                                                </strong>
                                            </span>
                                        )}
                                        {dose.administeredAt && (
                                            <span className="inline-flex flex-wrap items-center gap-1.5">
                                                <span>
                                                    Diberikan:{' '}
                                                    <strong className="font-mono text-foreground tabular-nums">
                                                        {formatDate(
                                                            dose.administeredAt,
                                                        )}
                                                    </strong>{' '}
                                                    di{' '}
                                                    {dose.administeredFacilityName ??
                                                        '-'}{' '}
                                                    (Petugas:{' '}
                                                    {dose.administeredByName ??
                                                        '-'}
                                                    {dose.batchNumber
                                                        ? ` · Batch ${dose.batchNumber}`
                                                        : ''}
                                                    )
                                                </span>
                                                {dose.status === 'COMPLETED' &&
                                                    dose.administeredInstitutionId ===
                                                        null && (
                                                        <Badge
                                                            variant="outline"
                                                            className="text-[10.5px]"
                                                        >
                                                            Faskes Luar
                                                        </Badge>
                                                    )}
                                                {dose.status === 'COMPLETED' &&
                                                    dose.stockDeductedQty >
                                                        0 && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[10.5px] text-[var(--pill-positive-ink)] tabular-nums"
                                                        >
                                                            Stok terpotong:{' '}
                                                            {
                                                                dose.stockDeductedQty
                                                            }{' '}
                                                            vial
                                                        </Badge>
                                                    )}
                                            </span>
                                        )}
                                    </div>

                                {editingDoseId === dose.id && (
                                    <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/50 p-3 sm:grid-cols-2">
                                        <div className="space-y-1 sm:col-span-2">
                                            <label
                                                htmlFor={`dose-loc-${dose.id}`}
                                                className="text-[11.5px] font-medium text-muted-foreground"
                                            >
                                                Lokasi Pemberian VAR
                                            </label>
                                            <select
                                                id={`dose-loc-${dose.id}`}
                                                value={facilityMode}
                                                onChange={(e) => {
                                                    const next = e.target
                                                        .value as
                                                        | 'SELF'
                                                        | 'REGISTERED'
                                                        | 'EXTERNAL';
                                                    setFacilityMode(next);
                                                    if (next !== 'REGISTERED') {
                                                        setAdministeredInstitutionId(
                                                            '',
                                                        );
                                                    }
                                                    if (next !== 'EXTERNAL') {
                                                        setAdministeredFacilityName(
                                                            '',
                                                        );
                                                    }
                                                }}
                                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                            >
                                                <option value="SELF">
                                                    Faskes saya (
                                                    {actorInstitutionName ??
                                                        'Institusi akun'}
                                                    )
                                                </option>
                                                <option value="REGISTERED">
                                                    RS / Puskesmas lain di
                                                    sistem
                                                </option>
                                                <option value="EXTERNAL">
                                                    Faskes luar / Klinik swasta
                                                </option>
                                            </select>
                                        </div>

                                        {facilityMode === 'REGISTERED' && (
                                            <div className="sm:col-span-2">
                                                <select
                                                    aria-label="Pilih RS atau Puskesmas pemberi VAR"
                                                    value={
                                                        administeredInstitutionId
                                                    }
                                                    onChange={(e) =>
                                                        setAdministeredInstitutionId(
                                                            e.target.value,
                                                        )
                                                    }
                                                    className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                                >
                                                    <option value="">
                                                        Pilih RS / Puskesmas
                                                        pemberi VAR…
                                                    </option>
                                                    {rabiesCenters.map((rc) => {
                                                        const stockCount =
                                                            varStockSources.find(
                                                                (s) =>
                                                                    s.institutionId ===
                                                                    rc.id,
                                                            )?.availableVarStock;
                                                        return (
                                                            <option
                                                                key={rc.id}
                                                                value={rc.id}
                                                            >
                                                                {rc.name}
                                                                {rc.isRabiesCenter
                                                                    ? ' ★'
                                                                    : ''}
                                                                {stockCount !==
                                                                undefined
                                                                    ? ` · Stok VAR: ${stockCount} vial`
                                                                    : ''}
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            </div>
                                        )}

                                        {facilityMode === 'EXTERNAL' && (
                                            <div className="sm:col-span-2">
                                                <Input
                                                    aria-label="Nama faskes luar pemberi VAR"
                                                    value={
                                                        administeredFacilityName
                                                    }
                                                    onChange={(e) =>
                                                        setAdministeredFacilityName(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="Contoh: RSUD Waled / Klinik Mitra Sehat"
                                                />
                                            </div>
                                        )}

                                        {facilityMode !== 'EXTERNAL' &&
                                            dose.stockDeductedQty === 0 &&
                                            varStockSources.length > 0 &&
                                            (() => {
                                                const stockByInst = new Map(
                                                    varStockSources.map((s) => [
                                                        s.institutionId,
                                                        s.availableVarStock,
                                                    ]),
                                                );
                                                const targetFacilityId =
                                                    facilityMode ===
                                                    'REGISTERED'
                                                        ? administeredInstitutionId
                                                        : actorInstitutionId;
                                                const avail =
                                                    stockSourceInstitutionId
                                                        ? (stockByInst.get(
                                                              stockSourceInstitutionId,
                                                          ) ?? 0)
                                                        : (targetFacilityId
                                                              ? (stockByInst.get(
                                                                    targetFacilityId,
                                                                ) ?? 0)
                                                              : 0) ||
                                                          (detail.rabiesCenterInstitutionId
                                                              ? (stockByInst.get(
                                                                    detail.rabiesCenterInstitutionId,
                                                                ) ?? 0)
                                                              : 0) ||
                                                          varStockSources
                                                              .filter(
                                                                  (s) =>
                                                                      s.institutionType ===
                                                                      'DINAS_KESEHATAN',
                                                              )
                                                              .reduce(
                                                                  (acc, s) =>
                                                                      acc +
                                                                      s.availableVarStock,
                                                                  0,
                                                              );
                                                const isShort =
                                                    avail < dose.doseCount;
                                                return (
                                                    <div className="space-y-1.5 sm:col-span-2">
                                                        <label
                                                            htmlFor={`dose-src-${dose.id}`}
                                                            className="text-[11.5px] font-medium text-muted-foreground"
                                                        >
                                                            Asal Stok VAR
                                                            (Potong Otomatis)
                                                        </label>
                                                        <select
                                                            id={`dose-src-${dose.id}`}
                                                            value={
                                                                stockSourceInstitutionId
                                                            }
                                                            onChange={(e) =>
                                                                setStockSourceInstitutionId(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                                        >
                                                            <option value="">
                                                                Otomatis (Faskes
                                                                Pemberi / RC
                                                                Rujukan → Gudang
                                                                Dinkes)
                                                            </option>
                                                            {varStockSources.map(
                                                                (src) => (
                                                                    <option
                                                                        key={
                                                                            src.institutionId
                                                                        }
                                                                        value={
                                                                            src.institutionId
                                                                        }
                                                                    >
                                                                        {
                                                                            src.institutionName
                                                                        }
                                                                        {src.isRabiesCenter
                                                                            ? ' ★'
                                                                            : ''}
                                                                        {' · '}
                                                                        Stok
                                                                        VAR:{' '}
                                                                        {
                                                                            src.availableVarStock
                                                                        }{' '}
                                                                        vial
                                                                    </option>
                                                                ),
                                                            )}
                                                        </select>
                                                        {isShort && (
                                                            <p className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-1.5 text-[11.5px] text-[var(--pill-negative-ink)]">
                                                                Stok VAR aktif
                                                                tidak mencukupi
                                                                (tersedia{' '}
                                                                <strong>
                                                                    {avail} vial
                                                                </strong>
                                                                , butuh{' '}
                                                                <strong>
                                                                    {
                                                                        dose.doseCount
                                                                    }{' '}
                                                                    vial
                                                                </strong>
                                                                ). Wajib isi
                                                                atau
                                                                distribusikan
                                                                stok dulu di
                                                                menu Stok VAR,
                                                                atau pilih asal
                                                                stok Rabies
                                                                Center lain yang
                                                                tersedia.
                                                            </p>
                                                        )}
                                                    </div>
                                                );
                                            })()}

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
                                                            'IM' | 'ID',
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
                                                                    facilityMode,
                                                                    administeredInstitutionId:
                                                                        facilityMode ===
                                                                        'REGISTERED'
                                                                            ? administeredInstitutionId ||
                                                                              undefined
                                                                            : undefined,
                                                                    administeredFacilityName:
                                                                        facilityMode ===
                                                                        'EXTERNAL'
                                                                            ? administeredFacilityName
                                                                            : undefined,
                                                                    stockSourceInstitutionId:
                                                                        facilityMode !==
                                                                            'EXTERNAL' &&
                                                                        stockSourceInstitutionId
                                                                            ? stockSourceInstitutionId
                                                                            : undefined,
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
                            );
                        })}
                    </div>
                )}
            </div>
        </Panel>
    );
}
