'use client';

import { useMemo } from 'react';
import { Building2, Globe2, Lock, MapPin } from 'lucide-react';
import {
    WilayahCascadingSelect,
    type WilayahSelection,
} from '@/components/geo/wilayah-cascading-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { normalizeRtRw } from '@/lib/domain/form-contracts';
import type { KelurahanOptionWithRtRw } from '@/lib/domain/master';
import {
    type CurrentDomicileSnapshot,
    findMatchingPuskesmasIdByKelurahan,
    formatDomicileSummary,
    type PuskesmasWithCoverageOption,
    type RevisedDomicileInput,
    type RevisedDomicileScope,
    revisedDomicileSchema,
} from '@/lib/domain/revised-domicile-contracts';
import { cn } from '@/lib/utils';

export type RevisedDomicileDraft = {
    scope: RevisedDomicileScope;
    puskesmasId: string;
    provinsi: string;
    kota: string;
    kecamatan: string;
    kelurahan: string;
    rt: string;
    rw: string;
    patientAddress: string;
};

function normArea(val?: string | null): string {
    return (val ?? '').trim().toLowerCase();
}

function pad3(val: string | number | null | undefined): string {
    const str = String(val ?? '').trim();
    if (!str) return '';
    return /^\d+$/.test(str) ? str.padStart(3, '0') : str;
}

export function createInitialRevisedDomicileDraft(opts?: {
    scope?: RevisedDomicileScope;
    currentDomicile?: CurrentDomicileSnapshot;
    kelurahanOptions?: KelurahanOptionWithRtRw[];
    puskesmasOptions?: PuskesmasWithCoverageOption[];
}): RevisedDomicileDraft {
    const scope: RevisedDomicileScope = opts?.scope ?? 'DALAM_KOTA';
    const firstKel = opts?.kelurahanOptions?.[0];

    if (scope === 'DALAM_KOTA') {
        const curKel = opts?.currentDomicile?.kelurahan ?? '';
        const matchedKel = opts?.kelurahanOptions?.find(
            (k) => normArea(k.name) === normArea(curKel),
        );
        const seedKel = matchedKel ?? null;
        const matchedPkmId = seedKel
            ? findMatchingPuskesmasIdByKelurahan(
                  seedKel.name,
                  opts?.puskesmasOptions ?? [],
              )
            : '';
        return {
            scope: 'DALAM_KOTA',
            puskesmasId: matchedPkmId,
            provinsi: seedKel?.provinsi ?? firstKel?.provinsi ?? '',
            kota: seedKel?.kota ?? firstKel?.kota ?? '',
            kecamatan: seedKel?.kecamatan ?? '',
            kelurahan: seedKel?.name ?? '',
            rt: pad3(opts?.currentDomicile?.rt),
            rw: pad3(opts?.currentDomicile?.rw),
            patientAddress: '',
        };
    }

    return {
        scope: 'LUAR_WILAYAH',
        puskesmasId: '',
        provinsi: '',
        kota: '',
        kecamatan: '',
        kelurahan: '',
        rt: '',
        rw: '',
        patientAddress: '',
    };
}

export function validateRevisedDomicileDraft(
    draft: RevisedDomicileDraft,
): { ok: true; data: RevisedDomicileInput } | { ok: false; error: string } {
    const parsed = revisedDomicileSchema.safeParse({
        scope: draft.scope,
        puskesmasId:
            draft.scope === 'DALAM_KOTA' && draft.puskesmasId
                ? draft.puskesmasId
                : undefined,
        provinsi: draft.provinsi,
        kota: draft.kota,
        kecamatan: draft.kecamatan,
        kelurahan: draft.kelurahan,
        rt: draft.rt || undefined,
        rw: draft.rw || undefined,
        patientAddress: draft.patientAddress || undefined,
    });
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Lengkapi alamat domisili revisian terlebih dahulu.',
        };
    }
    return { ok: true, data: parsed.data };
}

const SELECT_CLS =
    'h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:cursor-not-allowed disabled:opacity-60';

const LOCKED_INPUT_CLS =
    'h-9 cursor-not-allowed border-[var(--border)] bg-[var(--raised)]/80 pr-8 text-[12.5px] text-muted-foreground';

export function RevisedDomicileFields({
    value,
    onChange,
    currentDomicile,
    kelurahanOptions,
    puskesmasOptions,
    lockedScope,
    disabled = false,
    idPrefix = 'revised-domicile',
}: {
    value: RevisedDomicileDraft;
    onChange: (next: RevisedDomicileDraft) => void;
    currentDomicile?: CurrentDomicileSnapshot;
    kelurahanOptions: KelurahanOptionWithRtRw[];
    puskesmasOptions: PuskesmasWithCoverageOption[];
    lockedScope?: RevisedDomicileScope;
    disabled?: boolean;
    idPrefix?: string;
}) {
    const effectiveScope = lockedScope ?? value.scope;

    const selectedPuskesmas = useMemo(
        () => puskesmasOptions.find((p) => p.id === value.puskesmasId) ?? null,
        [puskesmasOptions, value.puskesmasId],
    );

    const filteredKelurahanOptions = useMemo(() => {
        if (!selectedPuskesmas || !selectedPuskesmas.kelurahanList?.length) {
            return kelurahanOptions;
        }
        const allowed = new Set(
            selectedPuskesmas.kelurahanList.map((k) => normArea(k)),
        );
        const matches = kelurahanOptions.filter((k) =>
            allowed.has(normArea(k.name)),
        );
        return matches.length > 0 ? matches : kelurahanOptions;
    }, [kelurahanOptions, selectedPuskesmas]);

    const groupedByKecamatan = useMemo(() => {
        const map = new Map<string, KelurahanOptionWithRtRw[]>();
        for (const k of filteredKelurahanOptions) {
            const key = k.kecamatan?.trim() || 'Lainnya';
            const list = map.get(key) ?? [];
            list.push(k);
            map.set(key, list);
        }
        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [filteredKelurahanOptions]);

    const selectedKelurahan = useMemo(
        () =>
            kelurahanOptions.find(
                (k) => normArea(k.name) === normArea(value.kelurahan),
            ) ?? null,
        [kelurahanOptions, value.kelurahan],
    );

    const rtCountsByRw = selectedKelurahan?.rtCountsByRw ?? null;
    const rwOptions = useMemo(() => {
        if (!rtCountsByRw || rtCountsByRw.length === 0) return [];
        return rtCountsByRw.map((_, idx) => ({
            value: String(idx + 1).padStart(3, '0'),
            label: `RW ${String(idx + 1).padStart(3, '0')}`,
        }));
    }, [rtCountsByRw]);

    const selectedRwIndex = useMemo(() => {
        const parsed = parseInt((value.rw ?? '').trim(), 10);
        return Number.isInteger(parsed) && parsed >= 1 ? parsed : 0;
    }, [value.rw]);

    const rtOptions = useMemo(() => {
        if (!rtCountsByRw || !selectedRwIndex) return [];
        const maxRt = rtCountsByRw[selectedRwIndex - 1] ?? 0;
        if (maxRt < 1) return [];
        return Array.from({ length: maxRt }, (_, idx) => ({
            value: String(idx + 1).padStart(3, '0'),
            label: `RT ${String(idx + 1).padStart(3, '0')}`,
        }));
    }, [rtCountsByRw, selectedRwIndex]);

    const defaultLocalKel = kelurahanOptions[0];

    function handleScopeSwitch(nextScope: RevisedDomicileScope) {
        if (disabled || nextScope === effectiveScope) return;
        if (nextScope === 'DALAM_KOTA') {
            onChange({
                scope: 'DALAM_KOTA',
                puskesmasId: '',
                provinsi: defaultLocalKel?.provinsi ?? '',
                kota: defaultLocalKel?.kota ?? '',
                kecamatan: '',
                kelurahan: '',
                rt: '',
                rw: '',
                patientAddress: value.patientAddress,
            });
        } else {
            onChange({
                scope: 'LUAR_WILAYAH',
                puskesmasId: '',
                provinsi: '',
                kota: '',
                kecamatan: '',
                kelurahan: '',
                rt: '',
                rw: '',
                patientAddress: value.patientAddress,
            });
        }
    }

    function handlePuskesmasChange(nextPkmId: string) {
        const pkm = puskesmasOptions.find((p) => p.id === nextPkmId) ?? null;
        if (!pkm) {
            onChange({
                ...value,
                puskesmasId: '',
                kecamatan: '',
                kelurahan: '',
                rt: '',
                rw: '',
                kota: defaultLocalKel?.kota ?? value.kota,
                provinsi: defaultLocalKel?.provinsi ?? value.provinsi,
            });
            return;
        }
        const coverageSet = new Set(
            (pkm.kelurahanList ?? []).map((k) => normArea(k)),
        );
        const matches = kelurahanOptions.filter((k) =>
            coverageSet.has(normArea(k.name)),
        );
        const autoKel = matches.length === 1 ? matches[0] : null;
        const sampleKel = autoKel ?? matches[0] ?? defaultLocalKel;
        const keepCurrentKel = matches.some(
            (k) => normArea(k.name) === normArea(value.kelurahan),
        );
        const activeKel =
            autoKel ??
            (keepCurrentKel
                ? kelurahanOptions.find(
                      (k) => normArea(k.name) === normArea(value.kelurahan),
                  ) ?? null
                : null);

        onChange({
            ...value,
            scope: 'DALAM_KOTA',
            puskesmasId: nextPkmId,
            kelurahan: activeKel?.name ?? '',
            kecamatan: activeKel?.kecamatan ?? '',
            kota: activeKel?.kota ?? sampleKel?.kota ?? pkm.city ?? '',
            provinsi: activeKel?.provinsi ?? sampleKel?.provinsi ?? '',
            rt: keepCurrentKel ? value.rt : '',
            rw: keepCurrentKel ? value.rw : '',
        });
    }

    function handleKelurahanChange(kelName: string) {
        const found =
            kelurahanOptions.find((k) => normArea(k.name) === normArea(kelName)) ??
            null;
        if (!found) {
            onChange({
                ...value,
                kelurahan: '',
                kecamatan: '',
                rt: '',
                rw: '',
            });
            return;
        }
        const matchedPkmId = findMatchingPuskesmasIdByKelurahan(
            found.name,
            puskesmasOptions,
        );
        onChange({
            ...value,
            scope: 'DALAM_KOTA',
            puskesmasId: matchedPkmId || value.puskesmasId,
            kelurahan: found.name,
            kecamatan: found.kecamatan,
            kota: found.kota,
            provinsi: found.provinsi,
            rt: '',
            rw: '',
        });
    }

    function handleWilayahCascade(sel: WilayahSelection) {
        onChange({
            ...value,
            scope: 'LUAR_WILAYAH',
            puskesmasId: '',
            provinsi: sel.provinsi ?? '',
            kota: sel.kota ?? '',
        });
    }

    const currentSummary = currentDomicile
        ? formatDomicileSummary(currentDomicile)
        : null;
    const currentStreet =
        currentDomicile?.patientAddress &&
        currentDomicile.patientAddress.trim() !== '-' &&
        currentDomicile.patientAddress.trim() !== '—'
            ? currentDomicile.patientAddress.trim()
            : null;

    return (
        <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/35 p-3">
            {currentSummary && (
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11.5px]">
                    <p className="flex items-center gap-1 font-medium text-muted-foreground">
                        <MapPin className="size-3" aria-hidden />
                        Alamat tercatat saat ini
                    </p>
                    <p className="mt-0.5 font-medium text-foreground">
                        {currentSummary}
                    </p>
                    {currentStreet && (
                        <p className="text-muted-foreground">{currentStreet}</p>
                    )}
                </div>
            )}

            {!lockedScope && (
                <div className="space-y-1.5">
                    <span className="block text-[12px] font-medium text-foreground">
                        Jenis Alamat Revisian{' '}
                        <span className="text-[var(--negative)]">*</span>
                    </span>
                    <div
                        role="radiogroup"
                        aria-label="Jenis alamat revisian"
                        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                    >
                        <button
                            type="button"
                            role="radio"
                            aria-checked={effectiveScope === 'DALAM_KOTA'}
                            disabled={disabled}
                            onClick={() => handleScopeSwitch('DALAM_KOTA')}
                            className={cn(
                                'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-[12px] transition-colors',
                                effectiveScope === 'DALAM_KOTA'
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                            )}
                        >
                            <Building2 className="size-3.5 shrink-0" aria-hidden />
                            <span className="min-w-0">
                                <span className="block">Dalam Kota</span>
                                <span className="block text-[10.5px] font-normal text-muted-foreground">
                                    Kelurahan / Puskesmas lain
                                </span>
                            </span>
                        </button>
                        <button
                            type="button"
                            role="radio"
                            aria-checked={effectiveScope === 'LUAR_WILAYAH'}
                            disabled={disabled}
                            onClick={() => handleScopeSwitch('LUAR_WILAYAH')}
                            className={cn(
                                'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-[12px] transition-colors',
                                effectiveScope === 'LUAR_WILAYAH'
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                            )}
                        >
                            <Globe2 className="size-3.5 shrink-0" aria-hidden />
                            <span className="min-w-0">
                                <span className="block">Luar Wilayah</span>
                                <span className="block text-[10.5px] font-normal text-muted-foreground">
                                    Luar kota / kabupaten
                                </span>
                            </span>
                        </button>
                    </div>
                </div>
            )}

            {effectiveScope === 'DALAM_KOTA' ? (
                <div className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-pkm`}
                                className="text-[12px]"
                            >
                                Puskesmas Wilayah
                            </Label>
                            <select
                                id={`${idPrefix}-pkm`}
                                value={value.puskesmasId}
                                disabled={disabled}
                                onChange={(e) =>
                                    handlePuskesmasChange(e.target.value)
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">
                                    Semua Puskesmas / pilih kelurahan
                                </option>
                                {puskesmasOptions.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-kelurahan`}
                                className="text-[12px]"
                            >
                                Kelurahan Domisili{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <select
                                id={`${idPrefix}-kelurahan`}
                                value={value.kelurahan}
                                disabled={disabled}
                                onChange={(e) =>
                                    handleKelurahanChange(e.target.value)
                                }
                                className={SELECT_CLS}
                            >
                                <option value="">Pilih kelurahan…</option>
                                {groupedByKecamatan.map(([kec, list]) => (
                                    <optgroup key={kec} label={`Kec. ${kec}`}>
                                        {list.map((k) => (
                                            <option key={k.id} value={k.name}>
                                                {k.name}
                                            </option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-kecamatan`}
                                className="text-[12px]"
                            >
                                Kecamatan{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id={`${idPrefix}-kecamatan`}
                                    value={value.kecamatan}
                                    readOnly
                                    disabled={disabled}
                                    placeholder="Otomatis"
                                    className={LOCKED_INPUT_CLS}
                                />
                                <Lock
                                    className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-kota`}
                                className="text-[12px]"
                            >
                                Kota / Kabupaten{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id={`${idPrefix}-kota`}
                                    value={value.kota}
                                    readOnly
                                    disabled={disabled}
                                    placeholder="Terkunci otomatis"
                                    className={LOCKED_INPUT_CLS}
                                />
                                <Lock
                                    className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-provinsi`}
                                className="text-[12px]"
                            >
                                Provinsi{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id={`${idPrefix}-provinsi`}
                                    value={value.provinsi}
                                    readOnly
                                    disabled={disabled}
                                    placeholder="Terkunci otomatis"
                                    className={LOCKED_INPUT_CLS}
                                />
                                <Lock
                                    className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-rw`}
                                className="text-[12px]"
                            >
                                RW (opsional)
                            </Label>
                            {rwOptions.length > 0 ? (
                                <select
                                    id={`${idPrefix}-rw`}
                                    value={pad3(value.rw)}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rw: e.target.value,
                                            rt: '',
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="">Pilih RW…</option>
                                    {rwOptions.map((o) => (
                                        <option key={o.value} value={o.value}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <Input
                                    id={`${idPrefix}-rw`}
                                    value={value.rw}
                                    disabled={disabled}
                                    inputMode="numeric"
                                    placeholder="Contoh: 003"
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rw: e.target.value,
                                        })
                                    }
                                    onBlur={() => {
                                        const norm = normalizeRtRw(value.rw);
                                        if (norm && norm !== value.rw) {
                                            onChange({ ...value, rw: norm });
                                        }
                                    }}
                                    className="h-9 text-[12.5px]"
                                />
                            )}
                        </div>
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-rt`}
                                className="text-[12px]"
                            >
                                RT (opsional)
                            </Label>
                            {rtOptions.length > 0 ? (
                                <select
                                    id={`${idPrefix}-rt`}
                                    value={pad3(value.rt)}
                                    disabled={disabled || !selectedRwIndex}
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rt: e.target.value,
                                        })
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="">Pilih RT…</option>
                                    {rtOptions.map((o) => (
                                        <option key={o.value} value={o.value}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <Input
                                    id={`${idPrefix}-rt`}
                                    value={value.rt}
                                    disabled={disabled}
                                    inputMode="numeric"
                                    placeholder="Contoh: 005"
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rt: e.target.value,
                                        })
                                    }
                                    onBlur={() => {
                                        const norm = normalizeRtRw(value.rt);
                                        if (norm && norm !== value.rt) {
                                            onChange({ ...value, rt: norm });
                                        }
                                    }}
                                    className="h-9 text-[12.5px]"
                                />
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="space-y-2.5">
                    <WilayahCascadingSelect
                        maxLevel="kota"
                        required
                        disabled={disabled}
                        initialSelection={
                            value.provinsi || value.kota
                                ? {
                                      provinsi: value.provinsi || undefined,
                                      kota: value.kota || undefined,
                                  }
                                : undefined
                        }
                        onSelect={handleWilayahCascade}
                    />

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-kota`}
                                className="text-[12px]"
                            >
                                Kota / Kabupaten (terkunci){' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id={`${idPrefix}-luar-kota`}
                                    value={value.kota}
                                    readOnly
                                    disabled={disabled}
                                    placeholder="Pilih dari daftar di atas"
                                    className={LOCKED_INPUT_CLS}
                                />
                                <Lock
                                    className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-provinsi`}
                                className="text-[12px]"
                            >
                                Provinsi (terkunci){' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id={`${idPrefix}-luar-provinsi`}
                                    value={value.provinsi}
                                    readOnly
                                    disabled={disabled}
                                    placeholder="Pilih dari daftar di atas"
                                    className={LOCKED_INPUT_CLS}
                                />
                                <Lock
                                    className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-kecamatan`}
                                className="text-[12px]"
                            >
                                Kecamatan{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <Input
                                id={`${idPrefix}-luar-kecamatan`}
                                value={value.kecamatan}
                                disabled={disabled}
                                placeholder="Contoh: Kedawung"
                                onChange={(e) =>
                                    onChange({
                                        ...value,
                                        kecamatan: e.target.value,
                                    })
                                }
                                className="h-9 text-[12.5px]"
                            />
                        </div>

                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-kelurahan`}
                                className="text-[12px]"
                            >
                                Kelurahan / Desa{' '}
                                <span className="text-[var(--negative)]">*</span>
                            </Label>
                            <Input
                                id={`${idPrefix}-luar-kelurahan`}
                                value={value.kelurahan}
                                disabled={disabled}
                                placeholder="Contoh: Sutawinangun"
                                onChange={(e) =>
                                    onChange({
                                        ...value,
                                        kelurahan: e.target.value,
                                    })
                                }
                                className="h-9 text-[12.5px]"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-rw`}
                                className="text-[12px]"
                            >
                                RW (opsional)
                            </Label>
                            <Input
                                id={`${idPrefix}-luar-rw`}
                                value={value.rw}
                                disabled={disabled}
                                inputMode="numeric"
                                placeholder="Contoh: 003"
                                onChange={(e) =>
                                    onChange({ ...value, rw: e.target.value })
                                }
                                onBlur={() => {
                                    const norm = normalizeRtRw(value.rw);
                                    if (norm && norm !== value.rw) {
                                        onChange({ ...value, rw: norm });
                                    }
                                }}
                                className="h-9 text-[12.5px]"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label
                                htmlFor={`${idPrefix}-luar-rt`}
                                className="text-[12px]"
                            >
                                RT (opsional)
                            </Label>
                            <Input
                                id={`${idPrefix}-luar-rt`}
                                value={value.rt}
                                disabled={disabled}
                                inputMode="numeric"
                                placeholder="Contoh: 005"
                                onChange={(e) =>
                                    onChange({ ...value, rt: e.target.value })
                                }
                                onBlur={() => {
                                    const norm = normalizeRtRw(value.rt);
                                    if (norm && norm !== value.rt) {
                                        onChange({ ...value, rt: norm });
                                    }
                                }}
                                className="h-9 text-[12.5px]"
                            />
                        </div>
                    </div>
                </div>
            )}

            <div className="space-y-1">
                <Label
                    htmlFor={`${idPrefix}-address`}
                    className="text-[12px]"
                >
                    Alamat Jalan / Detail Rumah Revisian (opsional)
                </Label>
                <Input
                    id={`${idPrefix}-address`}
                    value={value.patientAddress}
                    disabled={disabled}
                    placeholder="Kosongkan jika alamat jalan tetap sama (min. 5 karakter bila diisi)"
                    onChange={(e) =>
                        onChange({ ...value, patientAddress: e.target.value })
                    }
                    className="h-9 text-[12.5px]"
                />
            </div>

            <p className="text-[11px] text-muted-foreground">
                Koordinat peta lama akan direset otomatis apabila wilayah
                domisili berubah.
            </p>
        </div>
    );
}
