'use client';

import {
    AlertTriangle,
    ArrowDownCircle,
    ArrowUpCircle,
    CheckCircle2,
    Loader2,
    Minus,
    Pencil,
    Plus,
    Search,
    Send,
    Syringe,
    Trash2,
    X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import type {
    SerumMovementRow,
    SerumStockListResult,
    SerumStockRow,
} from '@/lib/domain/ghpr-serum';
import {
    adjustGhprSerumStockSchema,
    createGhprSerumStockSchema,
    GHPR_SAR_SUBTYPE_LABEL,
    GHPR_SAR_SUBTYPES,
    GHPR_SERUM_MOVEMENT_LABEL,
    GHPR_SERUM_PRODUCT_LABEL,
    GHPR_SERUM_PRODUCT_TYPES,
    type GhprSarSubtype,
    type GhprSerumProductType,
    getSerumExpiryStatus,
    transferGhprSerumStockSchema,
    updateGhprSerumStockSchema,
} from '@/lib/domain/ghpr-serum-contracts';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    adjustSerumStockAction,
    createSerumStockAction,
    deleteSerumStockAction,
    transferSerumStockAction,
    updateSerumStockAction,
} from './actions';

type InstitutionChoice = {
    id: string;
    name: string;
    type: string;
    isRabiesCenter?: boolean;
};

const SELECT_CLS =
    'h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[13px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

type FormMode =
    | { kind: 'closed' }
    | { kind: 'create' }
    | { kind: 'edit'; item: SerumStockRow };

type AdjustMode =
    | { kind: 'closed' }
    | { kind: 'open'; item: SerumStockRow; direction: 'IN' | 'OUT' };

type TransferMode = { kind: 'closed' } | { kind: 'open'; item: SerumStockRow };

export function SerumStockClient({
    initialData,
    institutions,
    defaultInstitutionId,
}: {
    initialData: SerumStockListResult;
    institutions: InstitutionChoice[];
    defaultInstitutionId: string;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();

    const [search, setSearch] = useState('');
    const [filterType, setFilterType] = useState<'ALL' | GhprSerumProductType>(
        'ALL',
    );
    const [filterInst, setFilterInst] = useState('');

    // CRUD Form State
    const [formMode, setFormMode] = useState<FormMode>({ kind: 'closed' });
    const [fCode, setFCode] = useState('');
    const [fName, setFName] = useState('');
    const [fType, setFType] = useState<GhprSerumProductType>('SAR');
    const [fSarSubtype, setFSarSubtype] =
        useState<GhprSarSubtype>('HETEROLOG_KUDA');
    const [fBrand, setFBrand] = useState('');
    const [fBatch, setFBatch] = useState('');
    const [fExpiry, setFExpiry] = useState('');
    const [fUnit, setFUnit] = useState('vial');
    const [fCurrentStock, setFCurrentStock] = useState('10');
    const [fMinStock, setFMinStock] = useState('5');
    const [fInstId, setFInstId] = useState(defaultInstitutionId);
    const [fNotes, setFNotes] = useState('');
    const [fActive, setFActive] = useState(true);
    const [formErrors, setFormErrors] = useState<Record<string, string>>({});

    // Quick +/- Adjustment State
    const [adjustMode, setAdjustMode] = useState<AdjustMode>({
        kind: 'closed',
    });
    const [adjQty, setAdjQty] = useState('1');
    const [adjReason, setAdjReason] = useState('');
    const [adjErrors, setAdjErrors] = useState<Record<string, string>>({});

    // 1-Step Transfer to Puskesmas RC / RS RC State
    const [transferMode, setTransferMode] = useState<TransferMode>({
        kind: 'closed',
    });
    const [transferTargetId, setTransferTargetId] = useState('');
    const [transferQty, setTransferQty] = useState('1');
    const [transferReason, setTransferReason] = useState('');
    const [transferErrors, setTransferErrors] = useState<
        Record<string, string>
    >({});

    const rabiesCenterTargets = useMemo(
        () =>
            institutions.filter(
                (inst) =>
                    inst.isRabiesCenter === true &&
                    (inst.type === 'PUSKESMAS' || inst.type === 'RUMAH_SAKIT'),
            ),
        [institutions],
    );

    // Tab Switcher State
    const [activeTab, setActiveTab] = useState<'stok' | 'mutasi'>('stok');

    // Confirm Delete State
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    function openCreateForm() {
        setFormErrors({});
        setFCode('');
        setFName('');
        setFType('SAR');
        setFSarSubtype('HETEROLOG_KUDA');
        setFBrand('');
        setFBatch('');
        setFExpiry('');
        setFUnit('vial');
        setFCurrentStock('10');
        setFMinStock('5');
        setFInstId(defaultInstitutionId || institutions[0]?.id || '');
        setFNotes('');
        setFActive(true);
        setAdjustMode({ kind: 'closed' });
        setTransferMode({ kind: 'closed' });
        setFormMode({ kind: 'create' });
    }

    function openEditForm(item: SerumStockRow) {
        setFormErrors({});
        setFCode(item.code);
        setFName(item.name);
        setFType(item.productType);
        setFSarSubtype((item.sarSubtype as GhprSarSubtype) || 'HETEROLOG_KUDA');
        setFBrand(item.brand ?? '');
        setFBatch(item.batchNumber);
        setFExpiry(toDateIsoJakarta(item.expiryDate));
        setFUnit(item.unit);
        setFCurrentStock(String(item.currentStock));
        setFMinStock(String(item.minimumStock));
        setFInstId(item.institutionId);
        setFNotes(item.notes ?? '');
        setFActive(item.isActive);
        setAdjustMode({ kind: 'closed' });
        setFormMode({ kind: 'edit', item });
    }

    function openAdjust(item: SerumStockRow, direction: 'IN' | 'OUT') {
        setAdjErrors({});
        setAdjQty('1');
        setAdjReason(
            direction === 'IN'
                ? 'Penambahan stok / dropping Dinkes'
                : item.productType === 'SABU'
                  ? 'Distribusi / pemakaian kasus PAGHBTB'
                  : 'Distribusi / pemakaian kasus GHPR',
        );
        setFormMode({ kind: 'closed' });
        setTransferMode({ kind: 'closed' });
        setAdjustMode({ kind: 'open', item, direction });
    }

    function openTransfer(item: SerumStockRow) {
        const availableTargets = rabiesCenterTargets.filter(
            (t) => t.id !== item.institutionId,
        );
        setTransferErrors({});
        setTransferTargetId(availableTargets[0]?.id ?? '');
        setTransferQty('1');
        setTransferReason(`Distribusi rutin ${item.productType} dari gudang`);
        setFormMode({ kind: 'closed' });
        setAdjustMode({ kind: 'closed' });
        setTransferMode({ kind: 'open', item });
    }

    function handleTransferSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (transferMode.kind !== 'open') return;
        setTransferErrors({});

        const payload = {
            sourceStockId: transferMode.item.id,
            targetInstitutionId: transferTargetId,
            quantity: Number(transferQty),
            reason: transferReason,
        };
        const parsed = transferGhprSerumStockSchema.safeParse(payload);
        if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const iss of parsed.error.issues) {
                const k = String(iss.path[0] ?? 'form');
                errs[k] ??= iss.message;
            }
            setTransferErrors(errs);
            toast.error(
                parsed.error.issues[0]?.message ??
                    'Data distribusi stok tidak valid.',
            );
            return;
        }

        if (parsed.data.quantity > transferMode.item.currentStock) {
            const msg = `Jumlah kirim melebihi stok asal (${transferMode.item.currentStock} ${transferMode.item.unit}).`;
            setTransferErrors({ quantity: msg });
            toast.error(msg);
            return;
        }

        startTransition(async () => {
            const res = await transferSerumStockAction(parsed.data);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(res.message);
            setTransferMode({ kind: 'closed' });
            router.refresh();
        });
    }

    function handleSaveItem(e: React.FormEvent) {
        e.preventDefault();
        setFormErrors({});

        if (formMode.kind === 'create') {
            const payload = {
                code: fCode,
                name: fName,
                productType: fType,
                sarSubtype: fType === 'SAR' ? fSarSubtype : null,
                brand: fBrand,
                batchNumber: fBatch,
                expiryDate: fExpiry,
                unit: fUnit,
                currentStock: Number(fCurrentStock),
                minimumStock: Number(fMinStock),
                institutionId: fInstId,
                notes: fNotes,
            };
            const parsed = createGhprSerumStockSchema.safeParse(payload);
            if (!parsed.success) {
                const errs: Record<string, string> = {};
                for (const iss of parsed.error.issues) {
                    const k = String(iss.path[0] ?? 'form');
                    errs[k] ??= iss.message;
                }
                setFormErrors(errs);
                toast.error(
                    parsed.error.issues[0]?.message ??
                        'Periksa kembali kolom yang masih kurang.',
                );
                return;
            }
            startTransition(async () => {
                const res = await createSerumStockAction(parsed.data);
                if (!res.ok) {
                    toast.error(res.error);
                    return;
                }
                toast.success('Item serum/vaksin rabies berhasil ditambahkan.');
                setFormMode({ kind: 'closed' });
                router.refresh();
            });
            return;
        }

        if (formMode.kind === 'edit') {
            const payload = {
                id: formMode.item.id,
                code: fCode,
                name: fName,
                productType: fType,
                sarSubtype: fType === 'SAR' ? fSarSubtype : null,
                brand: fBrand,
                batchNumber: fBatch,
                expiryDate: fExpiry,
                unit: fUnit,
                minimumStock: Number(fMinStock),
                institutionId: fInstId,
                notes: fNotes,
                isActive: fActive,
            };
            const parsed = updateGhprSerumStockSchema.safeParse(payload);
            if (!parsed.success) {
                const errs: Record<string, string> = {};
                for (const iss of parsed.error.issues) {
                    const k = String(iss.path[0] ?? 'form');
                    errs[k] ??= iss.message;
                }
                setFormErrors(errs);
                toast.error(
                    parsed.error.issues[0]?.message ??
                        'Periksa kembali kolom yang masih kurang.',
                );
                return;
            }
            startTransition(async () => {
                const res = await updateSerumStockAction(parsed.data);
                if (!res.ok) {
                    toast.error(res.error);
                    return;
                }
                toast.success('Data item serum/vaksin diperbarui.');
                setFormMode({ kind: 'closed' });
                router.refresh();
            });
        }
    }

    function handleAdjustSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (adjustMode.kind !== 'open') return;
        setAdjErrors({});

        const payload = {
            id: adjustMode.item.id,
            direction: adjustMode.direction,
            quantity: Number(adjQty),
            reason: adjReason,
        };
        const parsed = adjustGhprSerumStockSchema.safeParse(payload);
        if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const iss of parsed.error.issues) {
                const k = String(iss.path[0] ?? 'form');
                errs[k] ??= iss.message;
            }
            setAdjErrors(errs);
            toast.error(
                parsed.error.issues[0]?.message ?? 'Input mutasi tidak valid.',
            );
            return;
        }

        if (
            adjustMode.direction === 'OUT' &&
            parsed.data.quantity > adjustMode.item.currentStock
        ) {
            const msg = `Jumlah pengurangan melebihi stok tersedia (${adjustMode.item.currentStock} ${adjustMode.item.unit}).`;
            setAdjErrors({ quantity: msg });
            toast.error(msg);
            return;
        }

        startTransition(async () => {
            const res = await adjustSerumStockAction(parsed.data);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                adjustMode.direction === 'IN'
                    ? `Stok ditambahkan menjadi ${res.stockAfter} ${adjustMode.item.unit}.`
                    : `Stok dikurangi menjadi ${res.stockAfter} ${adjustMode.item.unit}.`,
            );
            setAdjustMode({ kind: 'closed' });
            router.refresh();
        });
    }

    function handleDelete(id: string) {
        startTransition(async () => {
            const res = await deleteSerumStockAction(id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Item stok berhasil dihapus.');
            setConfirmDeleteId(null);
            router.refresh();
        });
    }

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return initialData.rows.filter((r) => {
            if (filterType !== 'ALL' && r.productType !== filterType) {
                return false;
            }
            if (filterInst && r.institutionId !== filterInst) {
                return false;
            }
            if (q) {
                const hay = [
                    r.name,
                    r.code,
                    r.batchNumber,
                    r.brand ?? '',
                    r.institutionName,
                ]
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [initialData.rows, search, filterType, filterInst]);

    return (
        <div className="space-y-5">
            {/* KPI Strip */}
            <StatRow className="grid-cols-2 lg:grid-cols-5">
                <Stat
                    label="Total Stok SAR"
                    value={initialData.summary.totalSarStock}
                    unit="vial/amp"
                    hint="Serum Anti Rabies aktif"
                />
                <Stat
                    label="Total Stok VAR"
                    value={initialData.summary.totalVarStock}
                    unit="vial/dosis"
                    hint="Vaksin Anti Rabies aktif"
                />
                <Stat
                    label="Total Stok SABU"
                    value={initialData.summary.totalSabuStock}
                    unit="vial"
                    hint="Anti Bisa Ular (PAGHBTB)"
                />
                <Stat
                    label="Stok Di Bawah Minimum"
                    value={initialData.summary.lowStockCount}
                    signal={
                        initialData.summary.lowStockCount > 0 ? 'warn' : 'good'
                    }
                    hint="Segera lakukan restok / dropping"
                />
                <Stat
                    label="Kedaluwarsa / ≤ 90 Hari"
                    value={initialData.summary.expiringOrExpiredCount}
                    signal={
                        initialData.summary.expiringOrExpiredCount > 0
                            ? 'bad'
                            : 'good'
                    }
                    hint="Periksa batch menjelang expired"
                />
            </StatRow>

            {/* Tab Switcher + Primary Action */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                    role="tablist"
                    aria-label="Tampilan stok serum rabies"
                    className="inline-flex items-center gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'stok'}
                        onClick={() => setActiveTab('stok')}
                        className={cn(
                            'inline-flex cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                            activeTab === 'stok'
                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <span>Daftar Stok</span>
                        <span className="py-0.2 rounded-full bg-[var(--raised)] px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                            {initialData.rows.length}
                        </span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'mutasi'}
                        onClick={() => setActiveTab('mutasi')}
                        className={cn(
                            'inline-flex cursor-pointer items-center gap-1.5 rounded-[calc(var(--radius-card)-4px)] px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                            activeTab === 'mutasi'
                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <span>Riwayat Mutasi</span>
                        <span className="py-0.2 rounded-full bg-[var(--raised)] px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                            {initialData.recentMovements.length}
                        </span>
                    </button>
                </div>

                <Button type="button" size="sm" onClick={openCreateForm}>
                    <Plus className="size-4" aria-hidden />
                    Tambah Stok
                </Button>
            </div>

            {/* Quick Adjust (+/-) Inline Panel */}
            {adjustMode.kind === 'open' && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            {adjustMode.direction === 'IN' ? (
                                <ArrowUpCircle className="size-4 text-[var(--positive)]" />
                            ) : (
                                <ArrowDownCircle className="size-4 text-rose-600" />
                            )}
                            <span>
                                {adjustMode.direction === 'IN'
                                    ? 'Tambah Stok (+)'
                                    : 'Kurangi Stok (-)'}
                                : {adjustMode.item.name}
                            </span>
                        </span>
                    }
                    subtitle={`Batch ${adjustMode.item.batchNumber} · ${adjustMode.item.institutionName} · Stok saat ini: ${adjustMode.item.currentStock} ${adjustMode.item.unit}`}
                    aside={
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setAdjustMode({ kind: 'closed' })}
                            aria-label="Tutup form mutasi"
                        >
                            <X className="size-4" />
                        </Button>
                    }
                >
                    <form
                        onSubmit={handleAdjustSubmit}
                        className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr_auto]"
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="adj-qty">
                                Jumlah ({adjustMode.item.unit}) *
                            </Label>
                            <Input
                                id="adj-qty"
                                type="number"
                                min={1}
                                max={
                                    adjustMode.direction === 'OUT'
                                        ? Math.max(
                                              1,
                                              adjustMode.item.currentStock,
                                          )
                                        : 100000
                                }
                                value={adjQty}
                                onChange={(e) => setAdjQty(e.target.value)}
                                aria-invalid={
                                    Boolean(adjErrors.quantity) || undefined
                                }
                            />
                            {adjErrors.quantity && (
                                <p className="text-[11.5px] text-[var(--negative)]">
                                    {adjErrors.quantity}
                                </p>
                            )}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="adj-reason">
                                Keterangan / Tujuan Distribusi *
                            </Label>
                            <Input
                                id="adj-reason"
                                value={adjReason}
                                onChange={(e) => setAdjReason(e.target.value)}
                                placeholder="Mis. Dropping Kemenkes / Distribusi ke Puskesmas Jalan Kembang"
                                aria-invalid={
                                    Boolean(adjErrors.reason) || undefined
                                }
                            />
                            {adjErrors.reason && (
                                <p className="text-[11.5px] text-[var(--negative)]">
                                    {adjErrors.reason}
                                </p>
                            )}
                        </div>
                        <div className="flex items-end gap-2">
                            <Button
                                type="submit"
                                disabled={pending}
                                variant={
                                    adjustMode.direction === 'OUT'
                                        ? 'destructive'
                                        : 'default'
                                }
                            >
                                {pending ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : adjustMode.direction === 'IN' ? (
                                    <Plus className="size-4" />
                                ) : (
                                    <Minus className="size-4" />
                                )}
                                {adjustMode.direction === 'IN'
                                    ? 'Simpan Penambahan'
                                    : 'Simpan Pengurangan'}
                            </Button>
                        </div>
                    </form>
                </Panel>
            )}

            {/* 1-Step Transfer Panel to Puskesmas RC / RS RC */}
            {transferMode.kind === 'open' && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <Send className="size-4 text-[var(--accent)]" />
                            <span>
                                Kirim / Distribusi Stok ke Rabies Center:{' '}
                                {transferMode.item.name}
                            </span>
                        </span>
                    }
                    subtitle={`Asal: ${transferMode.item.institutionName} · Batch ${transferMode.item.batchNumber} · Tersedia: ${transferMode.item.currentStock} ${transferMode.item.unit}`}
                    aside={
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setTransferMode({ kind: 'closed' })}
                            aria-label="Tutup form kirim stok"
                        >
                            <X className="size-4" />
                        </Button>
                    }
                >
                    {rabiesCenterTargets.filter(
                        (t) => t.id !== transferMode.item.institutionId,
                    ).length === 0 ? (
                        <div className="rounded-[var(--radius-control)] border border-amber-500/40 bg-amber-50/70 p-3 text-[12.5px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                            Belum ada Puskesmas Rabies Center atau RS Rabies
                            Center aktif yang terdaftar di Master Institusi.
                        </div>
                    ) : (
                        <form
                            onSubmit={handleTransferSubmit}
                            className="grid grid-cols-1 gap-4 sm:grid-cols-[1.3fr_140px_1.2fr_auto]"
                        >
                            <div className="space-y-1.5">
                                <Label htmlFor="trf-target">
                                    Rabies Center Tujuan (Puskesmas / RS) *
                                </Label>
                                <select
                                    id="trf-target"
                                    value={transferTargetId}
                                    onChange={(e) =>
                                        setTransferTargetId(e.target.value)
                                    }
                                    className={SELECT_CLS}
                                >
                                    {rabiesCenterTargets
                                        .filter(
                                            (t) =>
                                                t.id !==
                                                transferMode.item.institutionId,
                                        )
                                        .map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.name} ★ (
                                                {t.type === 'RUMAH_SAKIT'
                                                    ? 'RS RC'
                                                    : 'PKM RC'}
                                                )
                                            </option>
                                        ))}
                                </select>
                                {transferErrors.targetInstitutionId && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {transferErrors.targetInstitutionId}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="trf-qty">
                                    Jumlah ({transferMode.item.unit}) *
                                </Label>
                                <Input
                                    id="trf-qty"
                                    type="number"
                                    min={1}
                                    max={Math.max(
                                        1,
                                        transferMode.item.currentStock,
                                    )}
                                    value={transferQty}
                                    onChange={(e) =>
                                        setTransferQty(e.target.value)
                                    }
                                />
                                {transferErrors.quantity && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {transferErrors.quantity}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="trf-reason">
                                    Keterangan / No. SBBK *
                                </Label>
                                <Input
                                    id="trf-reason"
                                    value={transferReason}
                                    onChange={(e) =>
                                        setTransferReason(e.target.value)
                                    }
                                    placeholder="Mis. SBBK No. 12 / dropping bulanan"
                                />
                                {transferErrors.reason && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {transferErrors.reason}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-end">
                                <Button type="submit" disabled={pending}>
                                    {pending ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Send className="size-4" />
                                    )}
                                    Kirim ke RC
                                </Button>
                            </div>
                        </form>
                    )}
                </Panel>
            )}

            {/* Create / Edit CRUD Panel */}
            {formMode.kind !== 'closed' && (
                <Panel
                    padded
                    title={
                        <span className="flex items-center gap-2">
                            <Syringe className="size-4 text-[var(--accent)]" />
                            <span>
                                {formMode.kind === 'create'
                                    ? 'Tambah Item Serum / Vaksin / SABU Baru'
                                    : `Edit Item: ${formMode.item.name}`}
                            </span>
                        </span>
                    }
                    aside={
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setFormMode({ kind: 'closed' })}
                            aria-label="Tutup form"
                        >
                            <X className="size-4" />
                        </Button>
                    }
                >
                    <form onSubmit={handleSaveItem} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="ss-name">
                                    Nama Produk Serum / Vaksin *
                                </Label>
                                <Input
                                    id="ss-name"
                                    value={fName}
                                    onChange={(e) => setFName(e.target.value)}
                                    placeholder="Mis. Equirab SAR Heterolog / Verorab VAR / Biosave SABU Polivalen"
                                    aria-invalid={
                                        Boolean(formErrors.name) || undefined
                                    }
                                />
                                {formErrors.name && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {formErrors.name}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ss-code">
                                    Kode Item{' '}
                                    {formMode.kind === 'create'
                                        ? '(Opsional/Auto)'
                                        : '*'}
                                </Label>
                                <Input
                                    id="ss-code"
                                    value={fCode}
                                    onChange={(e) => setFCode(e.target.value)}
                                    placeholder="Otomatis jika dikosongkan"
                                    className="font-mono"
                                    aria-invalid={
                                        Boolean(formErrors.code) || undefined
                                    }
                                />
                                {formErrors.code && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {formErrors.code}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="ss-type">Jenis Produk *</Label>
                                <select
                                    id="ss-type"
                                    value={fType}
                                    onChange={(e) =>
                                        setFType(
                                            e.target
                                                .value as GhprSerumProductType,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    {GHPR_SERUM_PRODUCT_TYPES.map((t) => (
                                        <option key={t} value={t}>
                                            {GHPR_SERUM_PRODUCT_LABEL[t]}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {fType === 'SAR' ? (
                                <div className="space-y-1.5">
                                    <Label htmlFor="ss-subtype">
                                        Subtipe SAR
                                    </Label>
                                    <select
                                        id="ss-subtype"
                                        value={fSarSubtype}
                                        onChange={(e) =>
                                            setFSarSubtype(
                                                e.target
                                                    .value as GhprSarSubtype,
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        {GHPR_SAR_SUBTYPES.map((s) => (
                                            <option key={s} value={s}>
                                                {GHPR_SAR_SUBTYPE_LABEL[s]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ) : (
                                <div className="space-y-1.5">
                                    <Label htmlFor="ss-brand">
                                        Merek / Pabrikan
                                    </Label>
                                    <Input
                                        id="ss-brand"
                                        value={fBrand}
                                        onChange={(e) =>
                                            setFBrand(e.target.value)
                                        }
                                        placeholder="Sanofi / Bio Farma / Bharat"
                                    />
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label htmlFor="ss-batch">Nomor Batch *</Label>
                                <Input
                                    id="ss-batch"
                                    value={fBatch}
                                    onChange={(e) => setFBatch(e.target.value)}
                                    placeholder="Mis. BTH-2026-01"
                                    className="font-mono"
                                    aria-invalid={
                                        Boolean(formErrors.batchNumber) ||
                                        undefined
                                    }
                                />
                                {formErrors.batchNumber && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {formErrors.batchNumber}
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="ss-expiry">
                                    Tanggal Kedaluwarsa *
                                </Label>
                                <Input
                                    id="ss-expiry"
                                    type="date"
                                    value={fExpiry}
                                    onChange={(e) => setFExpiry(e.target.value)}
                                    aria-invalid={
                                        Boolean(formErrors.expiryDate) ||
                                        undefined
                                    }
                                />
                                {formErrors.expiryDate && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {formErrors.expiryDate}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="ss-inst">
                                    Gudang / Fasilitas Penyimpanan *
                                </Label>
                                <select
                                    id="ss-inst"
                                    value={fInstId}
                                    onChange={(e) => setFInstId(e.target.value)}
                                    className={SELECT_CLS}
                                    aria-invalid={
                                        Boolean(formErrors.institutionId) ||
                                        undefined
                                    }
                                >
                                    <option value="">Pilih Institusi…</option>
                                    {institutions.map((inst) => (
                                        <option key={inst.id} value={inst.id}>
                                            {inst.name}
                                        </option>
                                    ))}
                                </select>
                                {formErrors.institutionId && (
                                    <p className="text-[11.5px] text-[var(--negative)]">
                                        {formErrors.institutionId}
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="ss-unit">Satuan *</Label>
                                <Input
                                    id="ss-unit"
                                    value={fUnit}
                                    onChange={(e) => setFUnit(e.target.value)}
                                    placeholder="vial / ampul / dosis"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                {formMode.kind === 'create' && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="ss-stock">
                                            Stok Awal *
                                        </Label>
                                        <Input
                                            id="ss-stock"
                                            type="number"
                                            min={0}
                                            value={fCurrentStock}
                                            onChange={(e) =>
                                                setFCurrentStock(e.target.value)
                                            }
                                        />
                                    </div>
                                )}
                                <div
                                    className={cn(
                                        'space-y-1.5',
                                        formMode.kind === 'edit' &&
                                            'col-span-2',
                                    )}
                                >
                                    <Label htmlFor="ss-min">Stok Min. *</Label>
                                    <Input
                                        id="ss-min"
                                        type="number"
                                        min={0}
                                        value={fMinStock}
                                        onChange={(e) =>
                                            setFMinStock(e.target.value)
                                        }
                                    />
                                </div>
                            </div>
                        </div>

                        {fType === 'SAR' && (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="ss-brand-sar">
                                        Merek / Pabrikan (Opsional)
                                    </Label>
                                    <Input
                                        id="ss-brand-sar"
                                        value={fBrand}
                                        onChange={(e) =>
                                            setFBrand(e.target.value)
                                        }
                                        placeholder="Equirab / Berirab / Favirab"
                                    />
                                </div>
                                {formMode.kind === 'edit' && (
                                    <div className="flex items-end pb-2">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium">
                                            <input
                                                type="checkbox"
                                                checked={fActive}
                                                onChange={(e) =>
                                                    setFActive(e.target.checked)
                                                }
                                                className="size-4 accent-[var(--accent)]"
                                            />
                                            <span>Item Aktif Digunakan</span>
                                        </label>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="ss-notes">Catatan (Opsional)</Label>
                            <Textarea
                                id="ss-notes"
                                rows={2}
                                value={fNotes}
                                onChange={(e) => setFNotes(e.target.value)}
                                placeholder="Catatan penyimpanan cold chain (2–8°C) atau keterangan tambahan…"
                            />
                        </div>

                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setFormMode({ kind: 'closed' })}
                            >
                                Batal
                            </Button>
                            <Button type="submit" disabled={pending}>
                                {pending && (
                                    <Loader2 className="size-4 animate-spin" />
                                )}
                                {formMode.kind === 'create'
                                    ? 'Simpan Item Baru'
                                    : 'Simpan Perubahan'}
                            </Button>
                        </div>
                    </form>
                </Panel>
            )}

            {/* Main Stock Table */}
            {activeTab === 'stok' && (
                <Panel
                    title={`Daftar Stok Serum (SAR, VAR & SABU) — ${filteredRows.length} item`}
                >
                    <div className="border-b border-[var(--rule)] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Cari nama, kode, batch, merek…"
                                    className="h-9 pl-8 text-[12.5px]"
                                />
                            </div>
                            <select
                                aria-label="Filter jenis produk"
                                value={filterType}
                                onChange={(e) =>
                                    setFilterType(
                                        e.target.value as
                                            'ALL' | GhprSerumProductType,
                                    )
                                }
                                className="h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                            >
                                <option value="ALL">
                                    Semua Jenis (SAR, VAR &amp; SABU)
                                </option>
                                <option value="SAR">
                                    Hanya SAR (Serum Rabies)
                                </option>
                                <option value="VAR">
                                    Hanya VAR (Vaksin Rabies)
                                </option>
                                <option value="SABU">
                                    Hanya SABU (Anti Bisa Ular)
                                </option>
                            </select>
                            <select
                                aria-label="Filter institusi"
                                value={filterInst}
                                onChange={(e) => setFilterInst(e.target.value)}
                                className="h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px]"
                            >
                                <option value="">
                                    Semua Fasilitas / Gudang
                                </option>
                                {institutions.map((i) => (
                                    <option key={i.id} value={i.id}>
                                        {i.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[980px] border-collapse text-[12.5px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11.5px] font-semibold text-muted-foreground">
                                    <th className="px-3.5 py-2.5">
                                        Kode &amp; Batch
                                    </th>
                                    <th className="px-3.5 py-2.5">
                                        Produk &amp; Merek
                                    </th>
                                    <th className="px-3.5 py-2.5">Jenis</th>
                                    <th className="px-3.5 py-2.5">
                                        Lokasi Gudang
                                    </th>
                                    <th className="px-3.5 py-2.5">
                                        Kedaluwarsa
                                    </th>
                                    <th className="px-3.5 py-2.5 text-right">
                                        Stok / Min
                                    </th>
                                    <th className="px-3.5 py-2.5 text-right">
                                        Mutasi &amp; CRUD
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {filteredRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={7}
                                            className="px-4 py-8 text-center text-muted-foreground"
                                        >
                                            Belum ada data stok serum atau
                                            vaksin rabies. Klik &ldquo;Tambah
                                            Item Serum / Vaksin&rdquo; untuk
                                            mencatat stok awal.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRows.map((row) => {
                                        const expStatus = getSerumExpiryStatus(
                                            row.expiryDate,
                                        );
                                        const isLow =
                                            row.currentStock <=
                                            row.minimumStock;
                                        const isOut = row.currentStock <= 0;
                                        return (
                                            <tr
                                                key={row.id}
                                                className={cn(
                                                    'hover:bg-[var(--raised)]/60',
                                                    !row.isActive &&
                                                        'opacity-60',
                                                )}
                                            >
                                                <td className="px-3.5 py-2.5">
                                                    <div className="font-mono text-[12px] font-semibold text-foreground">
                                                        {row.code}
                                                    </div>
                                                    <div className="font-mono text-[11px] text-muted-foreground">
                                                        Batch: {row.batchNumber}
                                                    </div>
                                                </td>
                                                <td className="px-3.5 py-2.5">
                                                    <div className="font-medium text-foreground">
                                                        {row.name}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {row.brand ||
                                                            'Tanpa merek'}
                                                        {row.productType ===
                                                            'SAR' &&
                                                        row.sarSubtype
                                                            ? ` · ${GHPR_SAR_SUBTYPE_LABEL[row.sarSubtype as GhprSarSubtype] ?? row.sarSubtype}`
                                                            : ''}
                                                    </div>
                                                </td>
                                                <td className="px-3.5 py-2.5">
                                                    <Badge
                                                        variant={
                                                            row.productType ===
                                                            'SAR'
                                                                ? 'destructive'
                                                                : row.productType ===
                                                                    'SABU'
                                                                  ? 'secondary'
                                                                  : 'outline'
                                                        }
                                                    >
                                                        {row.productType}
                                                    </Badge>
                                                </td>
                                                <td className="px-3.5 py-2.5 text-foreground">
                                                    {row.institutionName}
                                                </td>
                                                <td className="px-3.5 py-2.5">
                                                    <div className="font-mono text-[12px]">
                                                        {toDateIsoJakarta(
                                                            row.expiryDate,
                                                        )}
                                                    </div>
                                                    {expStatus === 'EXPIRED' ? (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                                                            <AlertTriangle className="size-3" />
                                                            Kedaluwarsa
                                                        </span>
                                                    ) : expStatus ===
                                                      'EXPIRING_SOON' ? (
                                                        <span className="text-[11px] font-medium text-amber-600">
                                                            ≤ 90 hari lagi
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--positive)]">
                                                            <CheckCircle2 className="size-3" />
                                                            Aman
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3.5 py-2.5 text-right">
                                                    <div
                                                        className={cn(
                                                            'font-mono text-[13px] font-semibold tabular-nums',
                                                            isOut
                                                                ? 'text-rose-600'
                                                                : isLow
                                                                  ? 'text-amber-600'
                                                                  : 'text-foreground',
                                                        )}
                                                    >
                                                        {formatNumber(
                                                            row.currentStock,
                                                        )}{' '}
                                                        {row.unit}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        Min. {row.minimumStock}{' '}
                                                        {row.unit}
                                                    </div>
                                                </td>
                                                <td className="px-3.5 py-2.5">
                                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                        <Button
                                                            type="button"
                                                            size="xs"
                                                            variant="outline"
                                                            disabled={pending}
                                                            onClick={() =>
                                                                openAdjust(
                                                                    row,
                                                                    'IN',
                                                                )
                                                            }
                                                        >
                                                            <Plus className="size-3" />
                                                            Tambah
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="xs"
                                                            variant="outline"
                                                            disabled={
                                                                pending ||
                                                                row.currentStock <=
                                                                    0
                                                            }
                                                            onClick={() =>
                                                                openAdjust(
                                                                    row,
                                                                    'OUT',
                                                                )
                                                            }
                                                        >
                                                            <Minus className="size-3" />
                                                            Kurangi
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="xs"
                                                            variant="secondary"
                                                            disabled={
                                                                pending ||
                                                                !row.isActive ||
                                                                row.currentStock <=
                                                                    0
                                                            }
                                                            onClick={() =>
                                                                openTransfer(
                                                                    row,
                                                                )
                                                            }
                                                            title="Kirim stok ke Puskesmas Rabies Center atau RS Rabies Center"
                                                        >
                                                            <Send className="size-3" />
                                                            Kirim
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="xs"
                                                            variant="ghost"
                                                            disabled={pending}
                                                            onClick={() =>
                                                                openEditForm(
                                                                    row,
                                                                )
                                                            }
                                                            aria-label={`Edit ${row.name}`}
                                                        >
                                                            <Pencil className="size-3.5" />
                                                        </Button>
                                                        {confirmDeleteId ===
                                                        row.id ? (
                                                            <div className="inline-flex items-center gap-1">
                                                                <Button
                                                                    type="button"
                                                                    size="xs"
                                                                    variant="destructive"
                                                                    disabled={
                                                                        pending
                                                                    }
                                                                    onClick={() =>
                                                                        handleDelete(
                                                                            row.id,
                                                                        )
                                                                    }
                                                                >
                                                                    Hapus?
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="xs"
                                                                    variant="ghost"
                                                                    onClick={() =>
                                                                        setConfirmDeleteId(
                                                                            null,
                                                                        )
                                                                    }
                                                                >
                                                                    Batal
                                                                </Button>
                                                            </div>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                size="xs"
                                                                variant="ghost"
                                                                disabled={
                                                                    pending
                                                                }
                                                                onClick={() =>
                                                                    setConfirmDeleteId(
                                                                        row.id,
                                                                    )
                                                                }
                                                                aria-label={`Hapus ${row.name}`}
                                                                className="text-rose-600 hover:text-rose-700"
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </Panel>
            )}

            {/* Recent Movement History */}
            {activeTab === 'mutasi' && (
                <Panel
                    title="Riwayat Mutasi Stok SAR, VAR & SABU Terbaru"
                    subtitle="20 catatan penambahan (+) dan pengurangan (-) terakhir"
                >
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] border-collapse text-[12px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-left text-[11px] font-semibold text-muted-foreground">
                                    <th className="px-3.5 py-2">Waktu</th>
                                    <th className="px-3.5 py-2">
                                        Produk &amp; Batch
                                    </th>
                                    <th className="px-3.5 py-2">Mutasi</th>
                                    <th className="px-3.5 py-2 text-right">
                                        Jumlah
                                    </th>
                                    <th className="px-3.5 py-2 text-right">
                                        Stok (Sebelum → Sesudah)
                                    </th>
                                    <th className="px-3.5 py-2">Keterangan</th>
                                    <th className="px-3.5 py-2">Petugas</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {initialData.recentMovements.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={7}
                                            className="px-4 py-6 text-center text-muted-foreground"
                                        >
                                            Belum ada riwayat mutasi stok.
                                        </td>
                                    </tr>
                                ) : (
                                    initialData.recentMovements.map(
                                        (m: SerumMovementRow) => (
                                            <tr
                                                key={m.id}
                                                className="hover:bg-[var(--raised)]/50"
                                            >
                                                <td className="px-3.5 py-2 font-mono text-[11.5px] whitespace-nowrap text-muted-foreground">
                                                    {new Date(
                                                        m.createdAt,
                                                    ).toLocaleString('id-ID', {
                                                        timeZone:
                                                            'Asia/Jakarta',
                                                        dateStyle: 'short',
                                                        timeStyle: 'short',
                                                    })}
                                                </td>
                                                <td className="px-3.5 py-2">
                                                    <span className="font-medium text-foreground">
                                                        {m.stockName}
                                                    </span>{' '}
                                                    <span className="font-mono text-[11px] text-muted-foreground">
                                                        ({m.batchNumber})
                                                    </span>
                                                </td>
                                                <td className="px-3.5 py-2">
                                                    <Badge
                                                        variant={
                                                            m.movementType ===
                                                            'OUT'
                                                                ? 'destructive'
                                                                : 'outline'
                                                        }
                                                    >
                                                        {
                                                            GHPR_SERUM_MOVEMENT_LABEL[
                                                                m.movementType
                                                            ]
                                                        }
                                                    </Badge>
                                                </td>
                                                <td className="px-3.5 py-2 text-right font-mono font-semibold tabular-nums">
                                                    {m.movementType === 'OUT'
                                                        ? `-${m.quantity}`
                                                        : `+${m.quantity}`}{' '}
                                                    {m.unit}
                                                </td>
                                                <td className="px-3.5 py-2 text-right font-mono text-muted-foreground tabular-nums">
                                                    {m.stockBefore} →{' '}
                                                    <strong className="text-foreground">
                                                        {m.stockAfter}
                                                    </strong>
                                                </td>
                                                <td className="px-3.5 py-2 text-foreground">
                                                    <span>{m.reason}</span>
                                                    {m.ghprReportId && (
                                                        <>
                                                            {' · '}
                                                            <Link
                                                                href={`/ghpr/${m.ghprReportId}`}
                                                                className="font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                                            >
                                                                Lihat Kasus
                                                            </Link>
                                                        </>
                                                    )}
                                                </td>
                                                <td className="px-3.5 py-2 text-muted-foreground">
                                                    {m.performedByName}
                                                </td>
                                            </tr>
                                        ),
                                    )
                                )}
                            </tbody>
                        </table>
                    </div>
                </Panel>
            )}
        </div>
    );
}
