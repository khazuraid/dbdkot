'use client';

import { useMemo, useState } from 'react';
import {
    Download,
    FileSpreadsheet,
    RotateCcw,
    Search,
    SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SpringSheet } from '@/components/ui/drawer';
import {
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    PERIOD_TYPES,
    type PeriodSpec,
    type PeriodType,
} from '@/lib/domain/report-period';
import {
    formatRtRwLabel,
    parseRtRwNumber,
    type WilayahKelurahanOption,
    type WilayahScope,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

type Props = {
    periodSpec: PeriodSpec;
    periodShortLabel: string;
    availableYears: number[];
    scope: WilayahScope;
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    userRole: string;
    searchQuery: string;
    downloading: boolean;
    onPeriodChange: (next: PeriodSpec) => void;
    onScopeChange: (next: WilayahScope) => void;
    onSearchChange: (q: string) => void;
    onExportExcel: () => void;
};

const selectCls =
    'h-8 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-xs text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:text-muted-foreground';

export function RekapToolbar({
    periodSpec,
    periodShortLabel,
    availableYears,
    scope,
    kelurahanOptions,
    puskesmasOptions,
    userRole,
    searchQuery,
    downloading,
    onPeriodChange,
    onScopeChange,
    onSearchChange,
    onExportExcel,
}: Props) {
    const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

    const isRs = userRole === 'RUMAH_SAKIT';
    const isPuskesmas = userRole === 'PUSKESMAS';
    const isDinkesOrAdmin = userRole === 'DINKES' || userRole === 'ADMIN';

    const kecamatanOptions = useMemo(() => {
        return Array.from(new Set(kelurahanOptions.map((k) => k.kecamatan))).sort(
            (a, b) => a.localeCompare(b, 'id'),
        );
    }, [kelurahanOptions]);

    const filteredKelurahan = useMemo(() => {
        if (!scope.kecamatan) return kelurahanOptions;
        const norm = scope.kecamatan.toLowerCase();
        return kelurahanOptions.filter(
            (k) => k.kecamatan.toLowerCase() === norm,
        );
    }, [kelurahanOptions, scope.kecamatan]);

    const selectedKelurahan = useMemo(() => {
        if (!scope.kelurahanId) return null;
        return (
            kelurahanOptions.find(
                (k) =>
                    k.id === scope.kelurahanId ||
                    k.name.toLowerCase() === scope.kelurahanId!.toLowerCase(),
            ) ?? null
        );
    }, [kelurahanOptions, scope.kelurahanId]);

    const rwCount = selectedKelurahan?.rtCountsByRw?.length ?? 0;
    const selectedRwNum = parseRtRwNumber(scope.rw);
    const rtCount =
        selectedKelurahan?.rtCountsByRw && selectedRwNum
            ? (selectedKelurahan.rtCountsByRw[selectedRwNum - 1] ?? 0)
            : 0;

    const maxWeeks = getIsoWeeksInYear(periodSpec.year);
    const hasWilayahFilter = Boolean(
        scope.kecamatan ||
            scope.kelurahanId ||
            scope.rw ||
            scope.rt ||
            (!isPuskesmas && scope.puskesmasId),
    );

    const handlePeriodTypeClick = (type: PeriodType) => {
        if (type === periodSpec.type) return;
        const year = periodSpec.year;
        if (type === 'harian') {
            const month = String(
                periodSpec.type === 'bulanan' ? (periodSpec.value ?? 1) : 1,
            ).padStart(2, '0');
            onPeriodChange({
                type: 'harian',
                year,
                date: periodSpec.date ?? `${year}-${month}-01`,
            });
        } else if (type === 'mingguan') {
            onPeriodChange({ type: 'mingguan', year, value: 1 });
        } else if (type === 'bulanan') {
            onPeriodChange({ type: 'bulanan', year, value: 1 });
        } else if (type === 'triwulan') {
            onPeriodChange({ type: 'triwulan', year, value: 1 });
        } else if (type === 'semester') {
            onPeriodChange({ type: 'semester', year, value: 1 });
        } else {
            onPeriodChange({ type: 'tahunan', year });
        }
    };

    const filterControls = (
        <div className="space-y-3">
            {/* Row 1: Period segmented + contextual picker + Year */}
            <div className="flex flex-wrap items-center gap-2">
                <div
                    role="group"
                    aria-label="Jenis periode"
                    className="inline-flex flex-wrap rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                >
                    {PERIOD_TYPES.map((pt) => {
                        const active = periodSpec.type === pt;
                        return (
                            <button
                                key={pt}
                                type="button"
                                aria-pressed={active}
                                onClick={() => handlePeriodTypeClick(pt)}
                                className={cn(
                                    'rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors active:scale-[0.97]',
                                    active
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground',
                                )}
                            >
                                {PERIOD_LABEL[pt]}
                            </button>
                        );
                    })}
                </div>

                {/* Contextual Period Value */}
                {periodSpec.type === 'harian' && (
                    <input
                        type="date"
                        aria-label="Tanggal laporan"
                        value={periodSpec.date ?? ''}
                        onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            const y = parseInt(val.slice(0, 4), 10);
                            onPeriodChange({
                                type: 'harian',
                                year: Number.isInteger(y) ? y : periodSpec.year,
                                date: val,
                            });
                        }}
                        className={cn(selectCls, 'font-mono tabular-nums')}
                    />
                )}

                {periodSpec.type === 'mingguan' && (
                    <select
                        aria-label="Minggu ISO"
                        value={periodSpec.value ?? 1}
                        onChange={(e) =>
                            onPeriodChange({
                                type: 'mingguan',
                                year: periodSpec.year,
                                value: Number(e.target.value),
                            })
                        }
                        className={cn(selectCls, 'font-mono tabular-nums')}
                    >
                        {Array.from({ length: maxWeeks }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                                Minggu W{i + 1}
                            </option>
                        ))}
                    </select>
                )}

                {periodSpec.type === 'bulanan' && (
                    <select
                        aria-label="Bulan"
                        value={periodSpec.value ?? 1}
                        onChange={(e) =>
                            onPeriodChange({
                                type: 'bulanan',
                                year: periodSpec.year,
                                value: Number(e.target.value),
                            })
                        }
                        className={selectCls}
                    >
                        {MONTH_NAMES_ID.slice(1).map((label, idx) => (
                            <option key={idx + 1} value={idx + 1}>
                                {label}
                            </option>
                        ))}
                    </select>
                )}

                {periodSpec.type === 'triwulan' && (
                    <select
                        aria-label="Triwulan"
                        value={periodSpec.value ?? 1}
                        onChange={(e) =>
                            onPeriodChange({
                                type: 'triwulan',
                                year: periodSpec.year,
                                value: Number(e.target.value),
                            })
                        }
                        className={selectCls}
                    >
                        <option value={1}>Triwulan 1 (Jan–Mar)</option>
                        <option value={2}>Triwulan 2 (Apr–Jun)</option>
                        <option value={3}>Triwulan 3 (Jul–Sep)</option>
                        <option value={4}>Triwulan 4 (Okt–Des)</option>
                    </select>
                )}

                {periodSpec.type === 'semester' && (
                    <select
                        aria-label="Semester"
                        value={periodSpec.value ?? 1}
                        onChange={(e) =>
                            onPeriodChange({
                                type: 'semester',
                                year: periodSpec.year,
                                value: Number(e.target.value),
                            })
                        }
                        className={selectCls}
                    >
                        <option value={1}>Semester 1 (Jan–Jun)</option>
                        <option value={2}>Semester 2 (Jul–Des)</option>
                    </select>
                )}

                {periodSpec.type !== 'harian' && (
                    <select
                        aria-label="Tahun"
                        value={periodSpec.year}
                        onChange={(e) =>
                            onPeriodChange({
                                ...periodSpec,
                                year: Number(e.target.value),
                            })
                        }
                        className={cn(selectCls, 'font-mono tabular-nums')}
                    >
                        {availableYears.map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>
                )}

                {/* Desktop Export Button */}
                <div className="ml-auto hidden lg:block">
                    <Button
                        type="button"
                        size="sm"
                        onClick={onExportExcel}
                        disabled={downloading}
                        className="h-8 gap-1.5 text-xs font-medium active:scale-[0.97]"
                    >
                        {downloading ? (
                            <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : (
                            <FileSpreadsheet className="size-3.5" aria-hidden />
                        )}
                        Unduh Excel
                        <Download className="size-3 opacity-80" aria-hidden />
                    </Button>
                </div>
            </div>

            {/* Row 2: Cascading Wilayah Dropdowns + Puskesmas + Search */}
            {!isRs && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2.5">
                    {isDinkesOrAdmin && (
                        <select
                            aria-label="Filter Puskesmas"
                            value={scope.puskesmasId ?? ''}
                            onChange={(e) =>
                                onScopeChange({
                                    puskesmasId: e.target.value || undefined,
                                })
                            }
                            className={selectCls}
                        >
                            <option value="">Semua Puskesmas (Kota)</option>
                            {puskesmasOptions.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    )}

                    {!isPuskesmas && (
                        <select
                            aria-label="Filter Kecamatan"
                            value={scope.kecamatan ?? ''}
                            onChange={(e) =>
                                onScopeChange({
                                    puskesmasId: scope.puskesmasId,
                                    kecamatan: e.target.value || undefined,
                                })
                            }
                            className={selectCls}
                        >
                            <option value="">Semua Kecamatan</option>
                            {kecamatanOptions.map((kec) => (
                                <option key={kec} value={kec}>
                                    Kec. {kec}
                                </option>
                            ))}
                        </select>
                    )}

                    <select
                        aria-label="Filter Kelurahan"
                        value={scope.kelurahanId ?? ''}
                        onChange={(e) => {
                            const val = e.target.value || undefined;
                            const found = val
                                ? kelurahanOptions.find((k) => k.id === val)
                                : null;
                            onScopeChange({
                                puskesmasId: scope.puskesmasId,
                                kecamatan: found?.kecamatan ?? scope.kecamatan,
                                kelurahanId: val,
                            });
                        }}
                        className={selectCls}
                    >
                        <option value="">
                            {isPuskesmas
                                ? 'Semua Kelurahan Binaan'
                                : 'Semua Kelurahan'}
                        </option>
                        {filteredKelurahan.map((k) => (
                            <option key={k.id} value={k.id}>
                                {k.name}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Filter RW"
                        value={scope.rw ?? ''}
                        disabled={!selectedKelurahan || rwCount === 0}
                        onChange={(e) =>
                            onScopeChange({
                                puskesmasId: scope.puskesmasId,
                                kecamatan: scope.kecamatan,
                                kelurahanId: scope.kelurahanId,
                                rw: e.target.value || undefined,
                            })
                        }
                        className={cn(selectCls, 'font-mono tabular-nums')}
                    >
                        <option value="">
                            {!selectedKelurahan
                                ? 'RW (pilih kelurahan)'
                                : rwCount === 0
                                  ? 'RW belum diatur'
                                  : 'Semua RW'}
                        </option>
                        {Array.from({ length: rwCount }, (_, idx) => (
                            <option key={idx + 1} value={String(idx + 1)}>
                                {formatRtRwLabel('RW', idx + 1)}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Filter RT"
                        value={scope.rt ?? ''}
                        disabled={!selectedRwNum || rtCount === 0}
                        onChange={(e) =>
                            onScopeChange({
                                puskesmasId: scope.puskesmasId,
                                kecamatan: scope.kecamatan,
                                kelurahanId: scope.kelurahanId,
                                rw: scope.rw,
                                rt: e.target.value || undefined,
                            })
                        }
                        className={cn(selectCls, 'font-mono tabular-nums')}
                    >
                        <option value="">
                            {!selectedRwNum ? 'RT (pilih RW)' : 'Semua RT'}
                        </option>
                        {Array.from({ length: rtCount }, (_, idx) => (
                            <option key={idx + 1} value={String(idx + 1)}>
                                {formatRtRwLabel('RT', idx + 1)}
                            </option>
                        ))}
                    </select>

                    {hasWilayahFilter && (
                        <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => onScopeChange({})}
                            className="h-8 gap-1 text-xs active:scale-[0.97]"
                        >
                            <RotateCcw className="size-3" aria-hidden />
                            Reset wilayah
                        </Button>
                    )}

                    <div className="relative min-w-[180px] flex-1 lg:ml-auto lg:max-w-[240px]">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <input
                            type="search"
                            placeholder="Cari baris di tabel…"
                            aria-label="Cari baris di tabel"
                            value={searchQuery}
                            onChange={(e) => onSearchChange(e.target.value)}
                            className="h-8 w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--ground)] pr-2.5 pl-8 text-xs text-foreground outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
                        />
                    </div>
                </div>
            )}
        </div>
    );

    return (
        <div className="print:hidden sticky top-0 z-30 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--elev-soft)]">
            {/* Desktop filter bar */}
            <div className="hidden lg:block">{filterControls}</div>

            {/* Mobile compact bar + SpringSheet */}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
                <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">
                        {periodShortLabel}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                        {hasWilayahFilter
                            ? 'Filter wilayah aktif'
                            : isRs
                              ? 'Rekap Rumah Sakit'
                              : isPuskesmas
                                ? 'Wilayah kerja Puskesmas'
                                : 'Semua Kecamatan · Kota Cirebon'}
                    </p>
                </div>
                <div className="flex items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setMobileFilterOpen(true)}
                        className="h-8 gap-1.5 text-xs active:scale-[0.97]"
                    >
                        <SlidersHorizontal className="size-3.5" aria-hidden />
                        Filter
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={onExportExcel}
                        disabled={downloading}
                        className="h-8 gap-1.5 text-xs active:scale-[0.97]"
                    >
                        <FileSpreadsheet className="size-3.5" aria-hidden />
                        Excel
                    </Button>
                </div>

                <SpringSheet
                    open={mobileFilterOpen}
                    onOpenChange={setMobileFilterOpen}
                    title="Filter Periode & Wilayah"
                    description="Pilih rentang waktu dan cakupan wilayah rekap."
                >
                    <div className="space-y-4 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                        {filterControls}
                        <Button
                            type="button"
                            className="w-full"
                            onClick={() => setMobileFilterOpen(false)}
                        >
                            Terapkan & Tutup
                        </Button>
                    </div>
                </SpringSheet>
            </div>
        </div>
    );
}
