'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Info, Lock, MapPin } from 'lucide-react';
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
    seedFromCurrent?: boolean;
}): RevisedDomicileDraft {
    const scope: RevisedDomicileScope = opts?.scope ?? 'DALAM_KOTA';
    const firstKel = opts?.kelurahanOptions?.[0];
    const seedFromCurrent = opts?.seedFromCurrent ?? false;

    if (scope === 'DALAM_KOTA') {
        const curKel = opts?.currentDomicile?.kelurahan ?? '';
        const matchedKel = opts?.kelurahanOptions?.find(
            (k) => normArea(k.name) === normArea(curKel),
        );
        const kota = matchedKel?.kota ?? firstKel?.kota ?? '';
        const provinsi = matchedKel?.provinsi ?? firstKel?.provinsi ?? '';

        if (!seedFromCurrent) {
            return {
                scope: 'DALAM_KOTA',
                puskesmasId: '',
                provinsi,
                kota,
                kecamatan: '',
                kelurahan: '',
                rt: '',
                rw: '',
                patientAddress: '',
            };
        }

        const matchedPkmId = matchedKel
            ? findMatchingPuskesmasIdByKelurahan(
                  matchedKel.name,
                  opts?.puskesmasOptions ?? [],
              )
            : '';
        return {
            scope: 'DALAM_KOTA',
            puskesmasId: matchedPkmId,
            provinsi,
            kota,
            kecamatan: matchedKel?.kecamatan ?? '',
            kelurahan: matchedKel?.name ?? '',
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

const NATIVE_SELECT_CLS =
    'h-10 w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] pr-9 pl-3 text-[13px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:cursor-not-allowed disabled:bg-[var(--raised)]/60 disabled:text-muted-foreground';

const LOCKED_INPUT_CLS =
    'h-10 cursor-default border-[var(--border)] bg-[var(--raised)]/70 text-[13px] text-muted-foreground focus-visible:border-[var(--border)] focus-visible:ring-0';

function DomicileFieldLabel({
    htmlFor,
    label,
    required = false,
    locked = false,
}: {
    htmlFor: string;
    label: string;
    required?: boolean;
    locked?: boolean;
}) {
    return (
        <Label
            htmlFor={htmlFor}
            className="inline-flex min-h-5 items-center gap-1.5 text-[12.5px] font-medium text-foreground"
        >
            <span>
                {label}
                {required && (
                    <span
                        className="ml-0.5 text-[var(--negative)]"
                        aria-hidden="true"
                    >
                        *
                    </span>
                )}
            </span>
            {locked && (
                <Lock
                    className="size-3 shrink-0 text-muted-foreground"
                    aria-hidden
                />
            )}
        </Label>
    );
}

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
    const [manualRtRwOverride, setManualRtRwOverride] = useState(false);

    const defaultLocalKel = kelurahanOptions[0];
    const homeCity = defaultLocalKel?.kota || 'Kota';

    const selectedPuskesmas = useMemo(
        () => puskesmasOptions.find((p) => p.id === value.puskesmasId) ?? null,
        [puskesmasOptions, value.puskesmasId],
    );

    const kelurahansByPuskesmasId = useMemo(() => {
        const map = new Map<string, KelurahanOptionWithRtRw[]>();
        for (const p of puskesmasOptions) {
            const coverageSet = new Set(
                (p.kelurahanList ?? []).map((k) => normArea(k)),
            );
            const matches =
                coverageSet.size > 0
                    ? kelurahanOptions.filter((k) =>
                          coverageSet.has(normArea(k.name)),
                      )
                    : [];
            map.set(p.id, matches);
        }
        return map;
    }, [puskesmasOptions, kelurahanOptions]);

    const selectedPkmKelurahans = useMemo(
        () =>
            value.puskesmasId
                ? (kelurahansByPuskesmasId.get(value.puskesmasId) ?? [])
                : [],
        [kelurahansByPuskesmasId, value.puskesmasId],
    );

    const otherKelurahans = useMemo(() => {
        if (selectedPkmKelurahans.length === 0) return kelurahanOptions;
        const allowed = new Set(
            selectedPkmKelurahans.map((k) => normArea(k.name)),
        );
        return kelurahanOptions.filter((k) => !allowed.has(normArea(k.name)));
    }, [kelurahanOptions, selectedPkmKelurahans]);

    const groupedByKecamatan = useMemo(() => {
        const map = new Map<string, KelurahanOptionWithRtRw[]>();
        for (const k of kelurahanOptions) {
            const key = k.kecamatan?.trim() || 'Lainnya';
            const list = map.get(key) ?? [];
            list.push(k);
            map.set(key, list);
        }
        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [kelurahanOptions]);

    const selectedKelurahan = useMemo(
        () =>
            kelurahanOptions.find(
                (k) => normArea(k.name) === normArea(value.kelurahan),
            ) ?? null,
        [kelurahanOptions, value.kelurahan],
    );

    const activeRtCounts = selectedKelurahan?.rtCountsByRw ?? null;
    const useStructuredRtRw =
        effectiveScope === 'DALAM_KOTA' &&
        Boolean(activeRtCounts && activeRtCounts.length > 0) &&
        !manualRtRwOverride;

    const selectedRwIndex = useMemo(() => {
        const parsed = parseInt((value.rw ?? '').trim(), 10);
        return Number.isInteger(parsed) && parsed >= 1 ? parsed : 0;
    }, [value.rw]);

    const maxRtForSelectedRw =
        activeRtCounts && selectedRwIndex
            ? (activeRtCounts[selectedRwIndex - 1] ?? 0)
            : 0;

    function handleScopeSwitch(nextScope: RevisedDomicileScope) {
        if (disabled || nextScope === effectiveScope) return;
        setManualRtRwOverride(false);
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
        setManualRtRwOverride(false);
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
        const matches = kelurahansByPuskesmasId.get(nextPkmId) ?? [];
        const sampleKel = matches[0] ?? defaultLocalKel;
        const nextKota = sampleKel?.kota ?? pkm.city ?? value.kota;
        const nextProv = sampleKel?.provinsi ?? value.provinsi;

        if (matches.length === 1) {
            const single = matches[0];
            onChange({
                ...value,
                scope: 'DALAM_KOTA',
                puskesmasId: nextPkmId,
                kelurahan: single.name,
                kecamatan: single.kecamatan,
                kota: nextKota,
                provinsi: nextProv,
                rt: '',
                rw: '',
            });
            return;
        }

        const uniqueKecs = new Set(matches.map((k) => normArea(k.kecamatan)));
        onChange({
            ...value,
            scope: 'DALAM_KOTA',
            puskesmasId: nextPkmId,
            kelurahan: '',
            kecamatan: uniqueKecs.size === 1 ? matches[0].kecamatan : '',
            kota: nextKota,
            provinsi: nextProv,
            rt: '',
            rw: '',
        });
    }

    function handleKelurahanChange(kelName: string) {
        setManualRtRwOverride(false);
        const found =
            kelurahanOptions.find(
                (k) => normArea(k.name) === normArea(kelName),
            ) ?? null;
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

    const lockLocalFields = effectiveScope === 'DALAM_KOTA';

    return (
        <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--ground)]/50 p-4">
            {currentSummary && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11.5px]">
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

            {/* Header Row with MapPin badge + segmented Dalam Wilayah / Luar Wilayah toggle */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                        <MapPin className="size-4" aria-hidden />
                    </span>
                    <div>
                        <p className="text-[13.5px] leading-tight font-semibold text-foreground">
                            Domisili &amp; RT/RW
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {effectiveScope === 'LUAR_WILAYAH'
                                ? 'Pilih Provinsi & Kabupaten/Kota luar wilayah agar sinkron otomatis dengan kontak WA Dinkes tujuan.'
                                : 'Pilih Puskesmas atau kelurahan untuk mengisi wilayah & opsi RT/RW otomatis.'}
                        </p>
                    </div>
                </div>

                {!lockedScope && (
                    <div
                        role="group"
                        aria-label="Cakupan wilayah domisili"
                        className="inline-grid shrink-0 grid-cols-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
                    >
                        <button
                            type="button"
                            aria-pressed={effectiveScope === 'DALAM_KOTA'}
                            disabled={disabled}
                            onClick={() => handleScopeSwitch('DALAM_KOTA')}
                            className={cn(
                                'h-8 cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-3 text-[12px] font-medium whitespace-nowrap transition-colors',
                                effectiveScope === 'DALAM_KOTA'
                                    ? 'bg-[var(--accent)] text-white shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Dalam Wilayah
                        </button>
                        <button
                            type="button"
                            aria-pressed={effectiveScope === 'LUAR_WILAYAH'}
                            disabled={disabled}
                            onClick={() => handleScopeSwitch('LUAR_WILAYAH')}
                            className={cn(
                                'h-8 cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-3 text-[12px] font-medium whitespace-nowrap transition-colors',
                                effectiveScope === 'LUAR_WILAYAH'
                                    ? 'bg-[var(--accent)] text-white shadow-2xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Luar Wilayah
                        </button>
                    </div>
                )}
            </div>

            {/* Inner bordered picker box */}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                {effectiveScope === 'DALAM_KOTA' ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-pkm`}
                                className="text-[12.5px] font-medium"
                            >
                                Puskesmas Wilayah
                            </Label>
                            <div className="relative">
                                <select
                                    id={`${idPrefix}-pkm`}
                                    value={value.puskesmasId}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        handlePuskesmasChange(e.target.value)
                                    }
                                    className={NATIVE_SELECT_CLS}
                                >
                                    <option value="">
                                        — Pilih Puskesmas ({homeCity}) —
                                    </option>
                                    {puskesmasOptions.map((p) => {
                                        const count =
                                            kelurahansByPuskesmasId.get(p.id)
                                                ?.length ?? 0;
                                        return (
                                            <option key={p.id} value={p.id}>
                                                {p.name}
                                                {count > 0
                                                    ? ` (${count} kel.)`
                                                    : ''}
                                            </option>
                                        );
                                    })}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                        </div>

                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-kelurahan-select`}
                                className="text-[12.5px] font-medium"
                            >
                                Kelurahan / Desa Domisili
                                <span
                                    className="ml-0.5 text-[var(--negative)]"
                                    aria-hidden="true"
                                >
                                    *
                                </span>
                            </Label>
                            <div className="relative">
                                <select
                                    id={`${idPrefix}-kelurahan-select`}
                                    value={value.kelurahan}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        handleKelurahanChange(e.target.value)
                                    }
                                    className={NATIVE_SELECT_CLS}
                                >
                                    <option value="">
                                        — Pilih kelurahan terdaftar —
                                    </option>
                                    {selectedPkmKelurahans.length > 0 ? (
                                        <>
                                            <optgroup
                                                label={`Wilayah kerja ${selectedPuskesmas?.name ?? 'Puskesmas'}`}
                                            >
                                                {selectedPkmKelurahans.map(
                                                    (opt) => (
                                                        <option
                                                            key={opt.id}
                                                            value={opt.name}
                                                        >
                                                            {opt.name} · Kec.{' '}
                                                            {opt.kecamatan}
                                                        </option>
                                                    ),
                                                )}
                                            </optgroup>
                                            {otherKelurahans.length > 0 && (
                                                <optgroup label="Kelurahan Lainnya">
                                                    {otherKelurahans.map(
                                                        (opt) => (
                                                            <option
                                                                key={opt.id}
                                                                value={opt.name}
                                                            >
                                                                {opt.name} ·
                                                                Kec.{' '}
                                                                {opt.kecamatan}
                                                            </option>
                                                        ),
                                                    )}
                                                </optgroup>
                                            )}
                                        </>
                                    ) : (
                                        groupedByKecamatan.map(
                                            ([kec, list]) => (
                                                <optgroup
                                                    key={kec}
                                                    label={`Kec. ${kec}`}
                                                >
                                                    {list.map((opt) => (
                                                        <option
                                                            key={opt.id}
                                                            value={opt.name}
                                                        >
                                                            {opt.name} · Kec.{' '}
                                                            {opt.kecamatan}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            ),
                                        )
                                    )}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-2">
                        <Label className="text-[12px] font-semibold">
                            Pilih Provinsi &amp; Kota/Kabupaten (Luar Wilayah)
                            <span
                                className="ml-0.5 text-[var(--negative)]"
                                aria-hidden="true"
                            >
                                *
                            </span>
                        </Label>
                        <WilayahCascadingSelect
                            idPrefix={`${idPrefix}-wilayah`}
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
                    </div>
                )}
            </div>

            {/* 2x2 Grid of Domicile Fields */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                    <DomicileFieldLabel
                        htmlFor={`${idPrefix}-kelurahan`}
                        label="Kelurahan / Desa"
                        required
                        locked={lockLocalFields}
                    />
                    <Input
                        id={`${idPrefix}-kelurahan`}
                        value={value.kelurahan}
                        readOnly={lockLocalFields}
                        disabled={disabled}
                        placeholder={
                            lockLocalFields
                                ? 'Otomatis dari pilihan kelurahan'
                                : 'Ketik nama kelurahan / desa'
                        }
                        onChange={(e) =>
                            onChange({ ...value, kelurahan: e.target.value })
                        }
                        className={
                            lockLocalFields
                                ? LOCKED_INPUT_CLS
                                : 'h-10 bg-[var(--surface)] text-[13px]'
                        }
                    />
                </div>

                <div className="min-w-0 space-y-1.5">
                    <DomicileFieldLabel
                        htmlFor={`${idPrefix}-kecamatan`}
                        label="Kecamatan"
                        required
                        locked={lockLocalFields}
                    />
                    <Input
                        id={`${idPrefix}-kecamatan`}
                        value={value.kecamatan}
                        readOnly={lockLocalFields}
                        disabled={disabled}
                        placeholder={
                            lockLocalFields
                                ? 'Otomatis dari Puskesmas / kelurahan'
                                : 'Ketik nama kecamatan'
                        }
                        onChange={(e) =>
                            onChange({ ...value, kecamatan: e.target.value })
                        }
                        className={
                            lockLocalFields
                                ? LOCKED_INPUT_CLS
                                : 'h-10 bg-[var(--surface)] text-[13px]'
                        }
                    />
                </div>

                <div className="min-w-0 space-y-1.5">
                    <DomicileFieldLabel
                        htmlFor={`${idPrefix}-kota`}
                        label="Kota / Kabupaten"
                        required
                        locked
                    />
                    <Input
                        id={`${idPrefix}-kota`}
                        value={value.kota}
                        readOnly
                        disabled={disabled}
                        placeholder={
                            effectiveScope === 'LUAR_WILAYAH'
                                ? 'Otomatis dari pilihan wilayah'
                                : 'Otomatis dari pilihan Puskesmas'
                        }
                        className={LOCKED_INPUT_CLS}
                    />
                </div>

                <div className="min-w-0 space-y-1.5">
                    <DomicileFieldLabel
                        htmlFor={`${idPrefix}-provinsi`}
                        label="Provinsi"
                        required
                        locked
                    />
                    <Input
                        id={`${idPrefix}-provinsi`}
                        value={value.provinsi}
                        readOnly
                        disabled={disabled}
                        placeholder={
                            effectiveScope === 'LUAR_WILAYAH'
                                ? 'Otomatis dari pilihan wilayah'
                                : 'Otomatis dari pilihan Puskesmas'
                        }
                        className={LOCKED_INPUT_CLS}
                    />
                </div>
            </div>

            {/* Bottom RW & RT (Opsional) bordered box */}
            <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-muted-foreground">
                        {useStructuredRtRw && activeRtCounts ? (
                            <>
                                RW &amp; RT terdaftar untuk Kel.{' '}
                                <strong className="text-foreground">
                                    {selectedKelurahan?.name}
                                </strong>{' '}
                                ({activeRtCounts.length} RW)
                            </>
                        ) : (
                            'RW & RT (Opsional)'
                        )}
                    </span>
                    {effectiveScope === 'DALAM_KOTA' &&
                        activeRtCounts &&
                        activeRtCounts.length > 0 && (
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => {
                                    if (useStructuredRtRw) {
                                        setManualRtRwOverride(true);
                                    } else {
                                        setManualRtRwOverride(false);
                                        onChange({ ...value, rw: '', rt: '' });
                                    }
                                }}
                                className="cursor-pointer text-[11.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                            >
                                {useStructuredRtRw
                                    ? 'Ketik manual / tidak tercatat'
                                    : 'Gunakan dropdown RW/RT'}
                            </button>
                        )}
                </div>

                {useStructuredRtRw && activeRtCounts ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-rw-select`}
                                className="text-[12.5px] font-medium"
                            >
                                RW
                            </Label>
                            <div className="relative">
                                <select
                                    id={`${idPrefix}-rw-select`}
                                    value={pad3(value.rw)}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rw: e.target.value,
                                            rt: '',
                                        })
                                    }
                                    className={cn(
                                        NATIVE_SELECT_CLS,
                                        'font-mono tabular-nums',
                                    )}
                                >
                                    <option value="">— Pilih RW —</option>
                                    {activeRtCounts.map((rtMax, i) => {
                                        const code = String(i + 1).padStart(
                                            3,
                                            '0',
                                        );
                                        return (
                                            <option key={code} value={code}>
                                                RW {code} ({rtMax} RT)
                                            </option>
                                        );
                                    })}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                        </div>

                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-rt-select`}
                                className="text-[12.5px] font-medium"
                            >
                                RT
                            </Label>
                            <div className="relative">
                                <select
                                    id={`${idPrefix}-rt-select`}
                                    value={pad3(value.rt)}
                                    disabled={
                                        disabled || maxRtForSelectedRw <= 0
                                    }
                                    onChange={(e) =>
                                        onChange({
                                            ...value,
                                            rt: e.target.value,
                                        })
                                    }
                                    className={cn(
                                        NATIVE_SELECT_CLS,
                                        'font-mono tabular-nums',
                                    )}
                                >
                                    <option value="">
                                        {maxRtForSelectedRw > 0
                                            ? '— Pilih RT —'
                                            : '— Pilih RW terlebih dahulu —'}
                                    </option>
                                    {Array.from(
                                        { length: maxRtForSelectedRw },
                                        (_, i) => {
                                            const code = String(i + 1).padStart(
                                                3,
                                                '0',
                                            );
                                            return (
                                                <option key={code} value={code}>
                                                    RT {code}
                                                </option>
                                            );
                                        },
                                    )}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-rw`}
                                className="text-[12.5px] font-medium"
                            >
                                RW
                            </Label>
                            <Input
                                id={`${idPrefix}-rw`}
                                value={value.rw}
                                disabled={disabled}
                                inputMode="numeric"
                                placeholder="005"
                                onChange={(e) =>
                                    onChange({ ...value, rw: e.target.value })
                                }
                                onBlur={() => {
                                    const norm = normalizeRtRw(value.rw);
                                    if (norm && norm !== value.rw) {
                                        onChange({ ...value, rw: norm });
                                    }
                                }}
                                className="h-10 font-mono text-[13px] tabular-nums"
                            />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={`${idPrefix}-rt`}
                                className="text-[12.5px] font-medium"
                            >
                                RT
                            </Label>
                            <Input
                                id={`${idPrefix}-rt`}
                                value={value.rt}
                                disabled={disabled}
                                inputMode="numeric"
                                placeholder="003"
                                onChange={(e) =>
                                    onChange({ ...value, rt: e.target.value })
                                }
                                onBlur={() => {
                                    const norm = normalizeRtRw(value.rt);
                                    if (norm && norm !== value.rt) {
                                        onChange({ ...value, rt: norm });
                                    }
                                }}
                                className="h-10 font-mono text-[13px] tabular-nums"
                            />
                        </div>
                    </div>
                )}
            </div>

            <div className="space-y-1.5">
                <Label
                    htmlFor={`${idPrefix}-address`}
                    className="text-[12.5px] font-medium"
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
                    className="h-10 bg-[var(--surface)] text-[13px]"
                />
            </div>

            {effectiveScope === 'LUAR_WILAYAH' && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-3 py-2.5 text-[11.5px] text-[var(--pill-info-ink)]">
                    <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                        Setelah kasus luar wilayah ini diverifikasi Dinkes,
                        dokumen <strong>PDF resmi</strong>, tautan terenkripsi
                        (3 hari), dan <strong>PIN 6 digit</strong> akan otomatis
                        dikirim via WhatsApp ke kontak Dinkes{' '}
                        {value.kota ? (
                            <strong>{value.kota}</strong>
                        ) : (
                            'kota/kabupaten tujuan'
                        )}{' '}
                        yang terdaftar di menu{' '}
                        <strong>Rujukan Luar Wilayah</strong>.
                    </span>
                </div>
            )}

            <p className="text-[11px] text-muted-foreground">
                Koordinat peta lama akan direset otomatis apabila wilayah
                domisili berubah.
            </p>
        </div>
    );
}
