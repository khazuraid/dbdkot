'use client';

import { useMemo, useState } from 'react';
import {
    Calendar,
    Download,
    FileSpreadsheet,
    MapPin,
    RotateCcw,
    Search,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SpringSheet } from '@/components/ui/drawer';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    getIsoWeekJakarta,
    getIsoWeeksInYear,
    MONTH_NAMES_ID,
    PERIOD_LABEL,
    PERIOD_TYPES,
    todayJakartaParts,
    wibMidnight,
    type PeriodSpec,
    type PeriodType,
} from '@/lib/domain/report-period';
import {
    DIAGNOSIS_FILTER_OPTIONS,
    formatRtRwLabel,
    parseRtRwNumber,
    type DiagnosisKey,
    type WilayahKelurahanOption,
    type WilayahScope,
} from '@/lib/domain/surveillance-types';
import { cn } from '@/lib/utils';

type Props = {
    activeTab?: 'age' | 'faskes' | 'epiweek' | 'daily' | 'endemicity' | 'pe_compliance';
    periodSpec: PeriodSpec;
    periodShortLabel: string;
    referenceMonth?: number;
    availableYears: number[];
    scope: WilayahScope;
    diagnosis?: DiagnosisKey;
    kelurahanOptions: WilayahKelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    userRole: string;
    searchQuery: string;
    downloading: boolean;
    onPeriodChange: (next: PeriodSpec) => void;
    onScopeChange: (next: WilayahScope) => void;
    onDiagnosisChange: (next: DiagnosisKey | '') => void;
    onSearchChange: (q: string) => void;
    onExportExcel: () => void;
};

const selectCls =
    'h-9 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:text-muted-foreground';

export function RekapToolbar({
    activeTab = 'age',
    periodSpec,
    periodShortLabel,
    referenceMonth,
    availableYears,
    scope,
    diagnosis,
    kelurahanOptions,
    puskesmasOptions,
    userRole,
    searchQuery,
    downloading,
    onPeriodChange,
    onScopeChange,
    onDiagnosisChange,
    onSearchChange,
    onExportExcel,
}: Props) {
    const [wilayahOpen, setWilayahOpen] = useState(false);
    const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

    const isRs = userRole === 'RUMAH_SAKIT';
    const isPuskesmas = userRole === 'PUSKESMAS';
    const isDinkesOrAdmin = userRole === 'DINKES' || userRole === 'ADMIN';

    const kecamatanOptions = useMemo(() => {
        return Array.from(
            new Set(kelurahanOptions.map((k) => k.kecamatan)),
        ).sort((a, b) => a.localeCompare(b, 'id'));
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

    const selectedPuskesmas = useMemo(() => {
        if (!scope.puskesmasId) return null;
        return puskesmasOptions.find((p) => p.id === scope.puskesmasId) ?? null;
    }, [puskesmasOptions, scope.puskesmasId]);

    const selectedRwNum = parseRtRwNumber(scope.rw);
    const rwNumbers = useMemo(() => {
        if (!selectedKelurahan) return [];
        const set = new Set<number>();
        const configuredLen = selectedKelurahan.rtCountsByRw?.length ?? 0;
        for (let i = 1; i <= configuredLen; i++) {
            set.add(i);
        }
        for (const k of Object.keys(selectedKelurahan.observedRtByRw ?? {})) {
            const rwNum = parseRtRwNumber(k);
            if (rwNum) set.add(rwNum);
        }
        if (selectedRwNum) set.add(selectedRwNum);
        return Array.from(set).sort((a, b) => a - b);
    }, [selectedKelurahan, selectedRwNum]);

    const selectedRtNum = parseRtRwNumber(scope.rt);
    const rtNumbers = useMemo(() => {
        if (!selectedKelurahan || !selectedRwNum) return [];
        const set = new Set<number>();
        const configuredRt =
            selectedKelurahan.rtCountsByRw?.[selectedRwNum - 1] ?? 0;
        for (let i = 1; i <= configuredRt; i++) {
            set.add(i);
        }
        for (const rtNum of selectedKelurahan.observedRtByRw?.[
            String(selectedRwNum)
        ] ?? []) {
            if (rtNum >= 1) set.add(rtNum);
        }
        if (selectedRtNum) set.add(selectedRtNum);
        return Array.from(set).sort((a, b) => a - b);
    }, [selectedKelurahan, selectedRwNum, selectedRtNum]);

    const maxWeeks = getIsoWeeksInYear(periodSpec.year);

    const activeWilayahChips: Array<{
        key: string;
        label: string;
        onRemove: () => void;
    }> = [];

    if (isDinkesOrAdmin && scope.puskesmasId) {
        activeWilayahChips.push({
            key: 'puskesmas',
            label: selectedPuskesmas?.name ?? 'Puskesmas',
            onRemove: () => onScopeChange({}),
        });
    }
    if (!isPuskesmas && scope.kecamatan) {
        activeWilayahChips.push({
            key: 'kecamatan',
            label: `Kec. ${scope.kecamatan}`,
            onRemove: () => onScopeChange({ puskesmasId: scope.puskesmasId }),
        });
    }
    if (scope.kelurahanId) {
        activeWilayahChips.push({
            key: 'kelurahan',
            label: `Kel. ${selectedKelurahan?.name ?? scope.kelurahanId}`,
            onRemove: () =>
                onScopeChange({
                    puskesmasId: scope.puskesmasId,
                    kecamatan: scope.kecamatan,
                }),
        });
    }
    if (scope.rw) {
        const rwNum = parseRtRwNumber(scope.rw);
        activeWilayahChips.push({
            key: 'rw',
            label: rwNum ? formatRtRwLabel('RW', rwNum) : `RW ${scope.rw}`,
            onRemove: () =>
                onScopeChange({
                    puskesmasId: scope.puskesmasId,
                    kecamatan: scope.kecamatan,
                    kelurahanId: scope.kelurahanId,
                }),
        });
    }
    if (scope.rt) {
        const rtNum = parseRtRwNumber(scope.rt);
        activeWilayahChips.push({
            key: 'rt',
            label: rtNum ? formatRtRwLabel('RT', rtNum) : `RT ${scope.rt}`,
            onRemove: () =>
                onScopeChange({
                    puskesmasId: scope.puskesmasId,
                    kecamatan: scope.kecamatan,
                    kelurahanId: scope.kelurahanId,
                    rw: scope.rw,
                }),
        });
    }

    const today = todayJakartaParts();
    const effectiveRefMonth = referenceMonth ?? today.month;
    const wilayahFilterCount = activeWilayahChips.length;
    const activeFilterCount = wilayahFilterCount + (diagnosis ? 1 : 0);
    const activeMonthValue =
        periodSpec.type === 'bulanan'
            ? (periodSpec.value ?? effectiveRefMonth)
            : periodSpec.type === 'harian' && periodSpec.date
              ? parseInt(periodSpec.date.slice(5, 7), 10) || effectiveRefMonth
              : effectiveRefMonth;
    const showSearch = !isRs && activeTab !== 'daily';
    const searchPlaceholder =
        activeTab === 'faskes'
            ? 'Cari RS / Puskesmas…'
            : activeTab === 'pe_compliance'
              ? 'Cari Puskesmas…'
              : activeTab === 'endemicity'
                ? 'Cari kelurahan / kecamatan…'
                : 'Cari wilayah / faskes di tabel…';

    const handlePeriodTypeClick = (type: PeriodType) => {
        if (type === periodSpec.type) return;
        const year = periodSpec.year;
        const isCurrentYear = year === today.year;
        const refMonth = Math.min(12, Math.max(1, effectiveRefMonth));

        if (type === 'harian') {
            const month = String(
                periodSpec.type === 'bulanan'
                    ? (periodSpec.value ?? refMonth)
                    : refMonth,
            ).padStart(2, '0');
            const fallbackDate = isCurrentYear
                ? today.isoDate
                : `${year}-${month}-01`;
            onPeriodChange({
                type: 'harian',
                year,
                date:
                    periodSpec.date && periodSpec.date.startsWith(`${year}-`)
                        ? periodSpec.date
                        : fallbackDate,
            });
        } else if (type === 'mingguan') {
            const week = isCurrentYear
                ? today.isoWeek
                : Math.min(
                      getIsoWeeksInYear(year),
                      Math.max(
                          1,
                          getIsoWeekJakarta(wibMidnight(year, refMonth, 1)).week,
                      ),
                  );
            onPeriodChange({ type: 'mingguan', year, value: week });
        } else if (type === 'bulanan') {
            onPeriodChange({
                type: 'bulanan',
                year,
                value: isCurrentYear ? today.month : refMonth,
            });
        } else if (type === 'triwulan') {
            onPeriodChange({
                type: 'triwulan',
                year,
                value: isCurrentYear ? today.quarter : Math.ceil(refMonth / 3),
            });
        } else if (type === 'semester') {
            onPeriodChange({
                type: 'semester',
                year,
                value: isCurrentYear
                    ? today.semester
                    : refMonth <= 6
                      ? 1
                      : 2,
            });
        } else {
            onPeriodChange({ type: 'tahunan', year });
        }
    };

    const periodPickerControls =
        activeTab === 'epiweek' || activeTab === 'endemicity' ? (
            <div className="flex flex-wrap items-center gap-2">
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
                <span className="text-[11.5px] text-muted-foreground">
                    {activeTab === 'epiweek'
                        ? `SKDR Mingguan W1–W${maxWeeks}`
                        : `Analisis 3 Tahun (${periodSpec.year - 2}–${periodSpec.year})`}
                </span>
            </div>
        ) : activeTab === 'daily' ? (
            <div className="flex flex-wrap items-center gap-2">
                <select
                    aria-label="Bulan"
                    value={activeMonthValue}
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
                <select
                    aria-label="Tahun"
                    value={periodSpec.year}
                    onChange={(e) =>
                        onPeriodChange({
                            type: 'bulanan',
                            year: Number(e.target.value),
                            value: activeMonthValue,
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
                <span className="text-[11.5px] text-muted-foreground">
                    Matriks tgl 1–31
                </span>
            </div>
        ) : (
            <div className="flex flex-wrap items-center gap-2">
                <div
                    role="group"
                    aria-label="Jenis periode"
                    className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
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
                                    'h-7 shrink-0 cursor-pointer rounded-[6px] px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors active:scale-[0.98]',
                                    active
                                        ? 'bg-[var(--surface)] text-foreground shadow-2xs ring-1 ring-[var(--border)]'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {PERIOD_LABEL[pt]}
                            </button>
                        );
                    })}
                </div>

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
            </div>
        );

    const diagnosisControls = (
        <div
            role="group"
            aria-label="Filter diagnosa kasus"
            className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
        >
            <button
                type="button"
                aria-pressed={!diagnosis}
                onClick={() => onDiagnosisChange('')}
                className={cn(
                    'h-7 shrink-0 cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors active:scale-[0.98]',
                    !diagnosis
                        ? 'bg-[var(--surface)] font-semibold text-foreground shadow-2xs ring-1 ring-[var(--border)]'
                        : 'text-muted-foreground hover:text-foreground',
                )}
            >
                TOTAL
            </button>
            {DIAGNOSIS_FILTER_OPTIONS.map((opt) => {
                const active = diagnosis === opt.key;
                return (
                    <button
                        key={opt.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                            onDiagnosisChange(active ? '' : opt.key)
                        }
                        className={cn(
                            'h-7 shrink-0 cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors active:scale-[0.98]',
                            active
                                ? 'bg-[var(--surface)] font-semibold text-[var(--accent)] shadow-2xs ring-1 ring-[var(--accent)]/40'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {opt.shortLabel}
                    </button>
                );
            })}
        </div>
    );

    const wilayahFields = (
        <div className="space-y-3">
            {isDinkesOrAdmin && (
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-muted-foreground">
                        Puskesmas Wilayah
                    </span>
                    <select
                        aria-label="Filter Puskesmas"
                        value={scope.puskesmasId ?? ''}
                        onChange={(e) =>
                            onScopeChange({
                                puskesmasId: e.target.value || undefined,
                            })
                        }
                        className={cn(selectCls, 'w-full')}
                    >
                        <option value="">Semua Puskesmas (Kota)</option>
                        {puskesmasOptions.map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {!isPuskesmas && (
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            Kecamatan
                        </span>
                        <select
                            aria-label="Filter Kecamatan"
                            value={scope.kecamatan ?? ''}
                            onChange={(e) =>
                                onScopeChange({
                                    puskesmasId: scope.puskesmasId,
                                    kecamatan: e.target.value || undefined,
                                })
                            }
                            className={cn(selectCls, 'w-full')}
                        >
                            <option value="">Semua Kecamatan</option>
                            {kecamatanOptions.map((kec) => (
                                <option key={kec} value={kec}>
                                    Kec. {kec}
                                </option>
                            ))}
                        </select>
                    </label>
                )}

                <label
                    className={cn(
                        'flex flex-col gap-1',
                        isPuskesmas && 'sm:col-span-2',
                    )}
                >
                    <span className="text-[11px] font-medium text-muted-foreground">
                        Kelurahan
                    </span>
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
                        className={cn(selectCls, 'w-full')}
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
                </label>
            </div>

            {selectedKelurahan && (
                <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-2.5">
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            RW
                        </span>
                        <select
                            aria-label="Filter RW"
                            value={scope.rw ?? ''}
                            disabled={rwNumbers.length === 0}
                            onChange={(e) =>
                                onScopeChange({
                                    puskesmasId: scope.puskesmasId,
                                    kecamatan: scope.kecamatan,
                                    kelurahanId: scope.kelurahanId,
                                    rw: e.target.value || undefined,
                                })
                            }
                            className={cn(
                                selectCls,
                                'w-full font-mono tabular-nums',
                            )}
                        >
                            <option value="">
                                {rwNumbers.length === 0
                                    ? 'Belum ada data RW'
                                    : 'Semua RW'}
                            </option>
                            {rwNumbers.map((rwNum) => (
                                <option key={rwNum} value={String(rwNum)}>
                                    {formatRtRwLabel('RW', rwNum)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                            RT
                        </span>
                        <select
                            aria-label="Filter RT"
                            value={scope.rt ?? ''}
                            disabled={!selectedRwNum || rtNumbers.length === 0}
                            onChange={(e) =>
                                onScopeChange({
                                    puskesmasId: scope.puskesmasId,
                                    kecamatan: scope.kecamatan,
                                    kelurahanId: scope.kelurahanId,
                                    rw: scope.rw,
                                    rt: e.target.value || undefined,
                                })
                            }
                            className={cn(
                                selectCls,
                                'w-full font-mono tabular-nums',
                            )}
                        >
                            <option value="">
                                {!selectedRwNum
                                    ? 'Pilih RW dulu'
                                    : rtNumbers.length === 0
                                      ? 'Belum ada data RT'
                                      : 'Semua RT'}
                            </option>
                            {rtNumbers.map((rtNum) => (
                                <option key={rtNum} value={String(rtNum)}>
                                    {formatRtRwLabel('RT', rtNum)}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            )}
        </div>
    );

    return (
        <div className="print:hidden min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)]">
            {/* Desktop Clean Single-Row Command Bar */}
            <div className="hidden flex-wrap items-center justify-between gap-2.5 lg:flex">
                {periodPickerControls}

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        aria-label="Filter diagnosa kasus"
                        value={diagnosis ?? ''}
                        onChange={(e) =>
                            onDiagnosisChange(
                                (e.target.value as DiagnosisKey) || '',
                            )
                        }
                        className={cn(
                            selectCls,
                            diagnosis &&
                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                        )}
                    >
                        <option value="">Diagnosa: Semua (TOTAL)</option>
                        {DIAGNOSIS_FILTER_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                                Diagnosa: {opt.label}
                            </option>
                        ))}
                    </select>

                    {showSearch && (
                        <div className="relative w-48 xl:w-56">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <input
                                type="search"
                                placeholder={searchPlaceholder}
                                aria-label="Cari baris di tabel"
                                value={searchQuery}
                                onChange={(e) =>
                                    onSearchChange(e.target.value)
                                }
                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 pr-7 pl-8 text-xs text-foreground transition-colors outline-none placeholder:text-muted-foreground/80 focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--accent)]/15"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    aria-label="Hapus pencarian"
                                    onClick={() => onSearchChange('')}
                                    className="absolute top-1/2 right-2 grid size-4 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
                                >
                                    <X className="size-3" aria-hidden />
                                </button>
                            )}
                        </div>
                    )}

                    {!isRs && (
                        <>

                            <Popover
                                open={wilayahOpen}
                                onOpenChange={setWilayahOpen}
                            >
                                <PopoverTrigger asChild>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className={cn(
                                            'h-9 gap-1.5 text-xs',
                                            wilayahFilterCount > 0 &&
                                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft)]',
                                        )}
                                    >
                                        <MapPin
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        <span>Wilayah</span>
                                        {wilayahFilterCount > 0 && (
                                            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                                                {wilayahFilterCount}
                                            </span>
                                        )}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                    align="end"
                                    sideOffset={8}
                                    collisionPadding={12}
                                    className="w-[360px] max-w-[calc(100vw-1.5rem)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--elev-pop)] ring-0"
                                >
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                                            <p className="text-xs font-semibold text-foreground">
                                                Filter Cakupan Wilayah
                                            </p>
                                            {wilayahFilterCount > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onScopeChange({})
                                                    }
                                                    className="text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                                                >
                                                    Reset semua
                                                </button>
                                            )}
                                        </div>
                                        {wilayahFields}
                                    </div>
                                </PopoverContent>
                            </Popover>
                        </>
                    )}

                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={onExportExcel}
                        disabled={downloading}
                        className="h-9 gap-1.5 border-emerald-600/30 text-xs font-medium text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 active:scale-[0.97] dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                    >
                        {downloading ? (
                            <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : (
                            <FileSpreadsheet
                                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden
                            />
                        )}
                        Export Excel
                        <Download className="size-3 opacity-75" aria-hidden />
                    </Button>
                </div>
            </div>

            {/* Active Wilayah Filter Chips (only shown when filtered) */}
            {!isRs && activeWilayahChips.length > 0 && (
                <div className="mt-2.5 hidden flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5 lg:flex">
                    <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                        Wilayah aktif:
                    </span>
                    {activeWilayahChips.map((chip) => (
                        <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] py-0.5 pr-1.5 pl-2.5 text-[11.5px] font-medium text-[var(--accent)]"
                        >
                            <span>{chip.label}</span>
                            <button
                                type="button"
                                aria-label={`Hapus filter ${chip.label}`}
                                onClick={chip.onRemove}
                                className="grid size-4 place-items-center rounded-full hover:bg-[var(--accent)]/15"
                            >
                                <X className="size-3" aria-hidden />
                            </button>
                        </span>
                    ))}
                    <button
                        type="button"
                        onClick={() => onScopeChange({})}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                    >
                        <RotateCcw className="size-3" aria-hidden />
                        Reset
                    </button>
                </div>
            )}

            {/* Mobile Compact Bar + SpringSheet */}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Calendar
                        className="size-4 shrink-0 text-[var(--accent)]"
                        aria-hidden
                    />
                    <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                            {periodShortLabel}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                            {wilayahFilterCount > 0
                                ? `${wilayahFilterCount} filter wilayah aktif`
                                : isRs
                                  ? 'Rekap Rumah Sakit'
                                  : isPuskesmas
                                    ? 'Wilayah kerja Puskesmas'
                                    : 'Semua Kecamatan · Wilayah Kota'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setMobileFilterOpen(true)}
                        className="h-9 gap-1.5 text-xs active:scale-[0.97]"
                    >
                        <SlidersHorizontal className="size-3.5" aria-hidden />
                        Filter
                        {activeFilterCount > 0 && (
                            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold text-white">
                                {activeFilterCount}
                            </span>
                        )}
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={onExportExcel}
                        disabled={downloading}
                        className="h-9 gap-1.5 border-emerald-600/30 text-xs text-emerald-700 active:scale-[0.97] dark:text-emerald-400"
                    >
                        <FileSpreadsheet className="size-3.5" aria-hidden />
                        Excel
                    </Button>
                </div>

                <SpringSheet
                    open={mobileFilterOpen}
                    onOpenChange={setMobileFilterOpen}
                    title="Filter Periode & Wilayah"
                    description="Atur rentang waktu dan cakupan wilayah rekapitulasi."
                >
                    <div className="space-y-4 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                        <div className="space-y-2">
                            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Periode
                            </p>
                            {periodPickerControls}
                        </div>

                        <div className="space-y-2 border-t border-[var(--border)] pt-3">
                            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Diagnosa Kasus
                            </p>
                            {diagnosisControls}
                        </div>

                        {!isRs && (
                            <>
                                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                                    <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                        Cakupan Wilayah
                                    </p>
                                    {wilayahFields}
                                </div>
                                {showSearch && (
                                    <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                                        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                            Cari di Tabel
                                        </p>
                                        <div className="relative">
                                            <Search
                                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                                                aria-hidden
                                            />
                                            <input
                                                type="search"
                                                placeholder={searchPlaceholder}
                                                value={searchQuery}
                                                onChange={(e) =>
                                                    onSearchChange(e.target.value)
                                                }
                                                className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] pr-3 pl-8 text-xs text-foreground outline-none focus:border-[var(--accent)]"
                                            />
                                        </div>
                                    </div>
                                )}
                            </>
                        )}

                        <div className="flex items-center gap-2 pt-2">
                            {wilayahFilterCount > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => onScopeChange({})}
                                    className="flex-1"
                                >
                                    Reset Wilayah
                                </Button>
                            )}
                            <Button
                                type="button"
                                className="flex-1"
                                onClick={() => setMobileFilterOpen(false)}
                            >
                                Terapkan
                            </Button>
                        </div>
                    </div>
                </SpringSheet>
            </div>
        </div>
    );
}
