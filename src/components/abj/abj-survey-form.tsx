'use client';

import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Crosshair,
    Home,
    Loader2,
    MapPin,
    Plus,
    Save,
    Send,
    Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    createAbjSurveyAction,
    updateAbjSurveyAction,
} from '@/app/(dashboard)/abj/actions';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    ABJ_TARGET_PERCENT,
    CONTAINER_TYPES,
    type ContainerBreakdownMap,
    type ContainerTypeKey,
    calculateAbjIndices,
    type PremiseContainerDetail,
    rollupPremisesToSummary,
} from '@/lib/abj-calculator';
import type { AbjFormOptions, AbjSurveyDetail } from '@/lib/domain/abj';
import {
    ABJ_BUILDING_TYPE_LABEL,
    ABJ_CATEGORY_LABEL,
    ABJ_LOCATION_NAME_LABEL,
    ABJ_LOCATION_PLACEHOLDER,
    ABJ_SUBTYPES_BY_CATEGORY,
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
    type AbjBuildingType,
    type AbjInputMode,
    type AbjSurveyCategory,
    defaultBuildingTypeForCategory,
    getSubtypeLabel,
    isNonResidentialCategory,
} from '@/lib/domain/abj-labels';
import { toDateIsoJakarta, todayJakartaIso } from '@/lib/domain/form-contracts';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

type PremiseDraft = {
    localId: string;
    buildingType: AbjBuildingType;
    ownerOrPlaceName: string;
    addressDetail: string;
    rw: string;
    rt: string;
    latitude: string;
    longitude: string;
    insideContainersInspected: number;
    insideContainersPositive: number;
    outsideContainersInspected: number;
    outsideContainersPositive: number;
    containerDetails: PremiseContainerDetail[];
    abateGiven: boolean;
    notes: string;
    showTpa: boolean;
};

const SELECT_CLS =
    'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-base text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/15 sm:text-[13.5px]';

function IntegerInput({
    value,
    onValueChange,
    min = 0,
    max,
    emptyWhenZero = false,
    className,
    id,
    placeholder,
    'aria-label': ariaLabel,
}: {
    value: number;
    onValueChange: (next: number) => void;
    min?: number;
    max?: number;
    emptyWhenZero?: boolean;
    className?: string;
    id?: string;
    placeholder?: string;
    'aria-label'?: string;
}) {
    const safeValue = Number.isFinite(value) ? Math.trunc(value) : 0;
    const displayValue =
        emptyWhenZero && safeValue === 0 ? '' : String(safeValue);

    return (
        <Input
            id={id}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={ariaLabel}
            placeholder={placeholder}
            className={cn('font-mono tabular-nums', className)}
            value={displayValue}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '');
                let parsed = digits === '' ? 0 : Number.parseInt(digits, 10);
                if (min !== undefined && parsed < min) parsed = min;
                if (max !== undefined && parsed > max) parsed = max;
                onValueChange(parsed);
            }}
        />
    );
}

function makeEmptyPremise(
    index: number,
    buildingType: AbjBuildingType = 'RUMAH',
    defaultRw = '',
    defaultRt = '',
): PremiseDraft {
    return {
        localId: `p-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        buildingType,
        ownerOrPlaceName: '',
        addressDetail: '',
        rw: defaultRw,
        rt: defaultRt,
        latitude: '',
        longitude: '',
        insideContainersInspected: 2,
        insideContainersPositive: 0,
        outsideContainersInspected: 1,
        outsideContainersPositive: 0,
        containerDetails: [],
        abateGiven: false,
        notes: '',
        showTpa: false,
    };
}

export function AbjSurveyForm({
    role,
    options,
    initial,
}: {
    role: Role;
    options: AbjFormOptions;
    initial?: AbjSurveyDetail;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [submitIntent, setSubmitIntent] = useState<'submit' | 'draft' | null>(
        null,
    );

    const isEdit = Boolean(initial);
    const isPuskesmas = role === 'PUSKESMAS';
    const lockedPuskesmas = isPuskesmas
        ? (options.puskesmasList[0] ?? null)
        : null;
    const [institutionId, setInstitutionId] = useState(
        isPuskesmas
            ? (lockedPuskesmas?.id ?? options.defaultInstitutionId ?? '')
            : (initial?.institutionId ?? options.defaultInstitutionId ?? ''),
    );
    const [kelurahanId, setKelurahanId] = useState(
        initial?.kelurahanId ?? options.kelurahanList[0]?.id ?? '',
    );
    const [rw, setRw] = useState(initial?.rw ?? '');
    const [rt, setRt] = useState(initial?.rt ?? '');
    const [category, setCategory] = useState<AbjSurveyCategory>(
        initial?.category ?? 'PJB_RUTIN',
    );
    const [locationName, setLocationName] = useState(
        initial?.locationName ?? '',
    );
    const [locationSubtype, setLocationSubtype] = useState(
        initial?.locationSubtype ??
            (initial?.category && isNonResidentialCategory(initial.category)
                ? defaultBuildingTypeForCategory(initial.category)
                : ''),
    );
    const [showLocationSuggestions, setShowLocationSuggestions] =
        useState(false);

    const [surveyDate, setSurveyDate] = useState(
        initial ? toDateIsoJakarta(initial.surveyDate) : todayJakartaIso(),
    );
    const [inputMode, setInputMode] = useState<AbjInputMode>(
        initial?.inputMode ?? 'REKAP',
    );
    const [officerName, setOfficerName] = useState(
        initial?.officerName ?? options.defaultOfficerName ?? '',
    );
    const [jumantikCount, setJumantikCount] = useState(
        initial?.jumantikCount ?? 1,
    );

    const isNonRes = isNonResidentialCategory(category);
    const unitLabel = isNonRes ? 'Bangunan / Lokasi' : 'Rumah / Bangunan';
    const unitShort = isNonRes ? 'bangunan' : 'rumah';
    const subtypeOptions = ABJ_SUBTYPES_BY_CATEGORY[category];

    // REKAP counts
    const [housesInspected, setHousesInspected] = useState(
        initial?.housesInspected ?? 20,
    );
    const [housesPositive, setHousesPositive] = useState(
        initial?.housesPositive ?? 0,
    );
    const [containersInsideInspected, setContainersInsideInspected] = useState(
        initial?.containersInsideInspected ?? 40,
    );
    const [containersInsidePositive, setContainersInsidePositive] = useState(
        initial?.containersInsidePositive ?? 0,
    );
    const [containersOutsideInspected, setContainersOutsideInspected] =
        useState(initial?.containersOutsideInspected ?? 15);
    const [containersOutsidePositive, setContainersOutsidePositive] = useState(
        initial?.containersOutsidePositive ?? 0,
    );
    const [showRekapTpa, setShowRekapTpa] = useState(
        Boolean(
            initial?.containerBreakdown &&
            Object.keys(initial.containerBreakdown).length > 0,
        ),
    );
    const [rekapBreakdown, setRekapBreakdown] = useState<ContainerBreakdownMap>(
        initial?.containerBreakdown ?? {},
    );

    // DETAIL premises
    const [premises, setPremises] = useState<PremiseDraft[]>(() => {
        if (initial && initial.premises.length > 0) {
            return initial.premises.map((p, idx) => ({
                localId: p.id || `init-${idx}`,
                buildingType: p.buildingType,
                ownerOrPlaceName: p.ownerOrPlaceName,
                addressDetail: p.addressDetail ?? '',
                rw: p.rw ?? '',
                rt: p.rt ?? '',
                latitude: p.latitude !== null ? String(p.latitude) : '',
                longitude: p.longitude !== null ? String(p.longitude) : '',
                insideContainersInspected: p.insideContainersInspected,
                insideContainersPositive: p.insideContainersPositive,
                outsideContainersInspected: p.outsideContainersInspected,
                outsideContainersPositive: p.outsideContainersPositive,
                containerDetails: p.containerDetails ?? [],
                abateGiven: p.abateGiven,
                notes: p.notes ?? '',
                showTpa: (p.containerDetails ?? []).length > 0,
            }));
        }
        return [
            makeEmptyPremise(
                1,
                defaultBuildingTypeForCategory(
                    initial?.category ?? 'PJB_RUTIN',
                ),
            ),
        ];
    });

    // Interventions & notes
    const [psnDone, setPsnDone] = useState(initial?.psnDone ?? true);
    const [abateDistributed, setAbateDistributed] = useState(
        initial?.abateDistributed ?? false,
    );
    const [abateGram, setAbateGram] = useState(
        initial?.abateGram ? String(initial.abateGram) : '0',
    );
    const [notes, setNotes] = useState(initial?.notes ?? '');

    const visibleKelurahanList = useMemo(() => {
        if (isPuskesmas || !institutionId) return options.kelurahanList;
        const selectedInst = options.puskesmasList.find(
            (p) => p.id === institutionId,
        );
        const list = (selectedInst?.kelurahanList ?? [])
            .map((n) => n.trim().toLowerCase())
            .filter(Boolean);
        if (list.length === 0) return options.kelurahanList;
        const allowed = new Set(list);
        const matched = options.kelurahanList.filter((k) =>
            allowed.has(k.name.trim().toLowerCase()),
        );
        return matched.length > 0 ? matched : options.kelurahanList;
    }, [
        isPuskesmas,
        institutionId,
        options.puskesmasList,
        options.kelurahanList,
    ]);

    const selectedKelurahan = useMemo(
        () =>
            visibleKelurahanList.find((k) => k.id === kelurahanId) ??
            options.kelurahanList.find((k) => k.id === kelurahanId) ??
            null,
        [visibleKelurahanList, options.kelurahanList, kelurahanId],
    );

    // Filtered autocomplete suggestions for current kelurahan + category
    const matchingSuggestions = useMemo(() => {
        const q = locationName.trim().toLowerCase();
        return options.locationSuggestions
            .filter((s) => {
                if (s.category !== category) return false;
                if (
                    kelurahanId &&
                    s.kelurahanId &&
                    s.kelurahanId !== kelurahanId
                ) {
                    return false;
                }
                if (q && !s.locationName.toLowerCase().includes(q)) {
                    return false;
                }
                return true;
            })
            .slice(0, 8);
    }, [options.locationSuggestions, category, kelurahanId, locationName]);

    // RW / RT options from kelurahan.rtCountsByRw if configured
    const rwOptions = useMemo(() => {
        const counts = selectedKelurahan?.rtCountsByRw;
        if (!counts || counts.length === 0) return [];
        return counts.map((rtCount, idx) => ({
            rw: String(idx + 1).padStart(3, '0'),
            rtCount,
        }));
    }, [selectedKelurahan]);

    const rtOptions = useMemo(() => {
        if (!rw || rwOptions.length === 0) return [];
        const matched = rwOptions.find((x) => x.rw === rw);
        if (!matched) return [];
        return Array.from({ length: matched.rtCount }, (_, i) =>
            String(i + 1).padStart(3, '0'),
        );
    }, [rw, rwOptions]);

    // Live entomology preview
    const livePreview = useMemo(() => {
        if (inputMode === 'DETAIL') {
            return rollupPremisesToSummary(
                premises.map((p) => ({
                    insideContainersInspected: p.insideContainersInspected,
                    insideContainersPositive: p.insideContainersPositive,
                    outsideContainersInspected: p.outsideContainersInspected,
                    outsideContainersPositive: p.outsideContainersPositive,
                    containerDetails: p.containerDetails,
                })),
            );
        }
        return calculateAbjIndices({
            housesInspected,
            housesPositive,
            containersInspected:
                containersInsideInspected + containersOutsideInspected,
            containersPositive:
                containersInsidePositive + containersOutsidePositive,
        });
    }, [
        inputMode,
        premises,
        housesInspected,
        housesPositive,
        containersInsideInspected,
        containersInsidePositive,
        containersOutsideInspected,
        containersOutsidePositive,
    ]);

    function handleCategoryChange(nextCat: AbjSurveyCategory) {
        setCategory(nextCat);
        const nextNonRes = isNonResidentialCategory(nextCat);
        const nextDefaultType = defaultBuildingTypeForCategory(nextCat);

        if (nextNonRes) {
            setRw('');
            setRt('');
            setLocationSubtype(nextDefaultType);
            if (!isEdit && housesInspected === 20) {
                setHousesInspected(1);
            }
        } else {
            setLocationSubtype('');
            if (!isEdit && housesInspected === 1) {
                setHousesInspected(20);
            }
        }

        const allowedTypes = ABJ_SUBTYPES_BY_CATEGORY[nextCat];
        setPremises((prev) =>
            prev.map((p) => ({
                ...p,
                buildingType: allowedTypes.includes(p.buildingType)
                    ? p.buildingType
                    : nextDefaultType,
                ...(nextNonRes ? { rw: '', rt: '' } : {}),
            })),
        );
    }

    function updatePremise(localId: string, patch: Partial<PremiseDraft>) {
        setPremises((prev) =>
            prev.map((p) => (p.localId === localId ? { ...p, ...patch } : p)),
        );
    }

    function updatePremiseTpa(
        localId: string,
        type: ContainerTypeKey,
        location: 'IN' | 'OUT',
        field: 'inspected' | 'positive',
        value: number,
    ) {
        setPremises((prev) =>
            prev.map((p) => {
                if (p.localId !== localId) return p;
                const nextDetails = [...p.containerDetails];
                const idx = nextDetails.findIndex(
                    (d) => d.type === type && d.location === location,
                );
                if (idx >= 0) {
                    nextDetails[idx] = {
                        ...nextDetails[idx],
                        [field]: Math.max(0, value),
                    };
                    if (
                        nextDetails[idx].inspected === 0 &&
                        nextDetails[idx].positive === 0
                    ) {
                        nextDetails.splice(idx, 1);
                    }
                } else if (value > 0) {
                    nextDetails.push({
                        type,
                        location,
                        inspected: value,
                        positive: field === 'positive' ? value : 0,
                    });
                }

                let inInsp = 0;
                let inPos = 0;
                let outInsp = 0;
                let outPos = 0;
                for (const d of nextDetails) {
                    if (d.location === 'IN') {
                        inInsp += d.inspected;
                        inPos += Math.min(d.inspected, d.positive);
                    } else {
                        outInsp += d.inspected;
                        outPos += Math.min(d.inspected, d.positive);
                    }
                }

                return {
                    ...p,
                    containerDetails: nextDetails,
                    ...(nextDetails.length > 0
                        ? {
                              insideContainersInspected: inInsp,
                              insideContainersPositive: inPos,
                              outsideContainersInspected: outInsp,
                              outsideContainersPositive: outPos,
                          }
                        : {}),
                };
            }),
        );
    }

    function captureGps(localId: string) {
        if (!navigator.geolocation) {
            toast.error('Browser tidak mendukung pengambilan lokasi GPS.');
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                updatePremise(localId, {
                    latitude: pos.coords.latitude.toFixed(6),
                    longitude: pos.coords.longitude.toFixed(6),
                });
                toast.success('Koordinat GPS berhasil diambil.');
            },
            () => {
                toast.error(
                    'Gagal mengambil koordinat GPS. Pastikan izin lokasi aktif.',
                );
            },
            { enableHighAccuracy: true, timeout: 8000 },
        );
    }

    function handleSubmit(submitImmediately: boolean) {
        if (!kelurahanId) {
            toast.error('Silakan pilih kelurahan terlebih dahulu.');
            return;
        }
        if (
            isNonRes &&
            inputMode === 'REKAP' &&
            locationName.trim().length < 2
        ) {
            toast.error(
                `${ABJ_LOCATION_NAME_LABEL[category]} wajib diisi minimal 2 karakter.`,
            );
            return;
        }

        const payload = {
            institutionId: institutionId || undefined,
            kelurahanId,
            rw: isNonRes ? undefined : rw || undefined,
            rt: isNonRes ? undefined : rt || undefined,
            locationName: locationName.trim(),
            locationSubtype: isNonRes ? locationSubtype : '',
            surveyDate,
            category,
            inputMode,
            officerName: officerName.trim(),
            jumantikCount,
            housesInspected,
            housesPositive,
            containersInsideInspected,
            containersInsidePositive,
            containersOutsideInspected,
            containersOutsidePositive,
            containerBreakdown:
                inputMode === 'REKAP' ? rekapBreakdown : undefined,
            premises:
                inputMode === 'DETAIL'
                    ? premises.map((p) => ({
                          buildingType: p.buildingType,
                          ownerOrPlaceName: p.ownerOrPlaceName.trim(),
                          addressDetail: p.addressDetail.trim(),
                          rw: isNonRes ? undefined : p.rw || rw || undefined,
                          rt: isNonRes ? undefined : p.rt || rt || undefined,
                          latitude: p.latitude ? Number(p.latitude) : undefined,
                          longitude: p.longitude
                              ? Number(p.longitude)
                              : undefined,
                          insideContainersInspected:
                              p.insideContainersInspected,
                          insideContainersPositive: p.insideContainersPositive,
                          outsideContainersInspected:
                              p.outsideContainersInspected,
                          outsideContainersPositive:
                              p.outsideContainersPositive,
                          containerDetails: p.containerDetails,
                          abateGiven: p.abateGiven,
                          notes: p.notes.trim(),
                      }))
                    : [],
            abateDistributed,
            abateGram: abateDistributed ? Number(abateGram || 0) : 0,
            psnDone,
            notes: notes.trim(),
            submitImmediately,
        };

        startTransition(async () => {
            const res =
                isEdit && initial
                    ? await updateAbjSurveyAction(initial.id, payload)
                    : await createAbjSurveyAction(payload);

            if (!res.ok) {
                toast.error(res.error);
                return;
            }

            toast.success(
                submitImmediately
                    ? 'Laporan ABJ berhasil disimpan & dikirim ke Dinas Kesehatan.'
                    : 'Draft survei ABJ berhasil disimpan.',
            );
            router.push(`/abj/${res.id}`);
            router.refresh();
        });
    }

    if (options.isPuskesmasUncovered) {
        return (
            <div className="surface border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-5 text-[13.5px] text-[var(--pill-warning-ink)]">
                <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                    <div>
                        <p className="font-semibold">
                            Wilayah kerja kelurahan Puskesmas belum diatur
                        </p>
                        <p className="mt-1">
                            Hubungi Dinas Kesehatan atau Administrator untuk
                            mengisi daftar kelurahan binaan Puskesmas Anda pada
                            menu <strong>Master Institusi</strong> sebelum
                            menginput laporan ABJ.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <form
            noValidate
            onSubmit={(e) => {
                e.preventDefault();
                setSubmitIntent('submit');
                handleSubmit(true);
            }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
        >
            {/* Left Column: Main Form */}
            <div className="space-y-6">
                <InputErrorBanner
                    module="ABJ"
                    entityId={initial?.id}
                    values={{
                        housesInspected,
                        housesPositive,
                        containersInspected:
                            containersInsideInspected + containersOutsideInspected,
                        containersPositive:
                            containersInsidePositive + containersOutsidePositive,
                        abateDistributed,
                        abateGram,
                    }}
                />
                {/* Section 1: Identitas Wilayah & Kegiatan */}
                <section className="surface p-5">
                    <h2 className="text-[14px] font-semibold text-foreground">
                        1. Identitas Wilayah &amp; Kategori Lokasi
                    </h2>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {isNonRes
                            ? 'Objek non-pemukiman (TTU / PT / TPP) dicatat berdasarkan Nama Tempat & Sub-Jenis tanpa RW/RT.'
                            : 'Pilih Puskesmas, kelurahan, kategori kegiatan, RW/RT (untuk pemukiman), dan identitas petugas.'}
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {/* Puskesmas / Institusi Pelapor */}
                        <div className="space-y-1.5 sm:col-span-2">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="abj-inst">
                                    Puskesmas / Institusi Pelapor *
                                </Label>
                                {isPuskesmas ? (
                                    <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                        Otomatis sesuai akun Puskesmas
                                    </span>
                                ) : null}
                            </div>
                            {isPuskesmas ? (
                                <select
                                    id="abj-inst"
                                    className={cn(
                                        SELECT_CLS,
                                        'cursor-not-allowed bg-[var(--raised)] font-medium text-foreground opacity-90',
                                    )}
                                    value={institutionId}
                                    disabled
                                    aria-readonly="true"
                                >
                                    <option value={institutionId}>
                                        {lockedPuskesmas?.name ??
                                            'Puskesmas Anda'}
                                    </option>
                                </select>
                            ) : (
                                <select
                                    id="abj-inst"
                                    className={SELECT_CLS}
                                    value={institutionId}
                                    onChange={(e) => {
                                        const nextInstId = e.target.value;
                                        setInstitutionId(nextInstId);
                                        const inst = options.puskesmasList.find(
                                            (p) => p.id === nextInstId,
                                        );
                                        const allowed = new Set(
                                            (inst?.kelurahanList ?? [])
                                                .map((n) =>
                                                    n.trim().toLowerCase(),
                                                )
                                                .filter(Boolean),
                                        );
                                        if (allowed.size > 0) {
                                            const firstMatch =
                                                options.kelurahanList.find(
                                                    (k) =>
                                                        allowed.has(
                                                            k.name
                                                                .trim()
                                                                .toLowerCase(),
                                                        ),
                                                );
                                            if (firstMatch) {
                                                setKelurahanId(firstMatch.id);
                                                setRw('');
                                                setRt('');
                                            }
                                        }
                                    }}
                                >
                                    <option value="">
                                        Otomatis sesuai Puskesmas pembina
                                        kelurahan
                                    </option>
                                    {options.puskesmasList.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>

                        {/* Kategori Kegiatan (placed prominently so form adapts immediately) */}
                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="abj-cat">
                                Kategori Objek / Kegiatan Survei *
                            </Label>
                            <select
                                id="abj-cat"
                                className={SELECT_CLS}
                                value={category}
                                onChange={(e) =>
                                    handleCategoryChange(
                                        e.target.value as AbjSurveyCategory,
                                    )
                                }
                            >
                                {(
                                    Object.keys(
                                        ABJ_CATEGORY_LABEL,
                                    ) as AbjSurveyCategory[]
                                ).map((key) => (
                                    <option key={key} value={key}>
                                        {ABJ_CATEGORY_LABEL[key]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Kelurahan & Tanggal */}
                        <div className="space-y-1.5">
                            <Label htmlFor="abj-kel">Kelurahan *</Label>
                            <select
                                id="abj-kel"
                                className={SELECT_CLS}
                                value={kelurahanId}
                                onChange={(e) => {
                                    setKelurahanId(e.target.value);
                                    setRw('');
                                    setRt('');
                                }}
                                required
                            >
                                <option value="">Pilih kelurahan...</option>
                                {visibleKelurahanList.map((k) => (
                                    <option key={k.id} value={k.id}>
                                        {k.name} — Kec. {k.kecamatan}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-date">Tanggal Survei *</Label>
                            <Input
                                id="abj-date"
                                type="date"
                                max={todayJakartaIso()}
                                value={surveyDate}
                                onChange={(e) => setSurveyDate(e.target.value)}
                                required
                            />
                        </div>

                        {/* ADAPTIVE LOCATION BLOCK:
                            - Non-residential (TTU / PT / TPP): Nama Tempat + Autocomplete + Sub-Jenis (NO RW/RT!)
                            - Residential (PJB_RUTIN / G1R1J / SURVEI_KHUSUS): RW & RT */}
                        {isNonRes ? (
                            <>
                                <div className="relative space-y-1.5">
                                    <Label htmlFor="abj-loc-name">
                                        {ABJ_LOCATION_NAME_LABEL[category]}
                                        {inputMode === 'REKAP'
                                            ? ' *'
                                            : ' (Opsional)'}
                                    </Label>
                                    <Input
                                        id="abj-loc-name"
                                        autoComplete="off"
                                        placeholder={
                                            ABJ_LOCATION_PLACEHOLDER[category]
                                        }
                                        value={locationName}
                                        onFocus={() =>
                                            setShowLocationSuggestions(true)
                                        }
                                        onBlur={() =>
                                            setTimeout(
                                                () =>
                                                    setShowLocationSuggestions(
                                                        false,
                                                    ),
                                                160,
                                            )
                                        }
                                        onChange={(e) => {
                                            setLocationName(e.target.value);
                                            setShowLocationSuggestions(true);
                                        }}
                                        required={inputMode === 'REKAP'}
                                    />
                                    {showLocationSuggestions &&
                                    matchingSuggestions.length > 0 ? (
                                        <div className="absolute top-full right-0 left-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-md">
                                            <p className="px-2 py-1 text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                                                Riwayat lokasi di kelurahan ini
                                            </p>
                                            {matchingSuggestions.map((s) => (
                                                <button
                                                    key={`${s.locationName}-${s.locationSubtype ?? ''}`}
                                                    type="button"
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        setLocationName(
                                                            s.locationName,
                                                        );
                                                        if (s.locationSubtype) {
                                                            setLocationSubtype(
                                                                s.locationSubtype,
                                                            );
                                                        }
                                                        setShowLocationSuggestions(
                                                            false,
                                                        );
                                                    }}
                                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[var(--raised)]"
                                                >
                                                    <span className="min-w-0 truncate">
                                                        <span className="font-medium text-foreground">
                                                            {s.locationName}
                                                        </span>
                                                        {s.locationSubtype ? (
                                                            <span className="ml-1.5 text-[11px] text-muted-foreground">
                                                                ·{' '}
                                                                {getSubtypeLabel(
                                                                    s.locationSubtype,
                                                                )}
                                                            </span>
                                                        ) : null}
                                                    </span>
                                                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                                        {s.lastAbj !== null
                                                            ? `ABJ ${s.lastAbj.toFixed(0)}%`
                                                            : `${s.surveyCount}x`}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-loc-subtype">
                                        Sub-Jenis Lokasi
                                    </Label>
                                    <select
                                        id="abj-loc-subtype"
                                        className={SELECT_CLS}
                                        value={locationSubtype}
                                        onChange={(e) =>
                                            setLocationSubtype(e.target.value)
                                        }
                                    >
                                        {subtypeOptions.map((st) => (
                                            <option key={st} value={st}>
                                                {ABJ_BUILDING_TYPE_LABEL[st]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-rw">
                                        RW (Opsional)
                                    </Label>
                                    {rwOptions.length > 0 ? (
                                        <select
                                            id="abj-rw"
                                            className={SELECT_CLS}
                                            value={rw}
                                            onChange={(e) => {
                                                setRw(e.target.value);
                                                setRt('');
                                            }}
                                        >
                                            <option value="">
                                                Semua RW (Rekap Kelurahan)
                                            </option>
                                            {rwOptions.map((o) => (
                                                <option key={o.rw} value={o.rw}>
                                                    RW {o.rw}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <Input
                                            id="abj-rw"
                                            placeholder="Mis. 001 (kosongkan bila se-kelurahan)"
                                            value={rw}
                                            onChange={(e) =>
                                                setRw(e.target.value)
                                            }
                                        />
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-rt">
                                        RT (Opsional)
                                    </Label>
                                    {rtOptions.length > 0 ? (
                                        <select
                                            id="abj-rt"
                                            className={SELECT_CLS}
                                            value={rt}
                                            onChange={(e) =>
                                                setRt(e.target.value)
                                            }
                                        >
                                            <option value="">
                                                Semua RT di RW ini
                                            </option>
                                            {rtOptions.map((r) => (
                                                <option key={r} value={r}>
                                                    RT {r}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <Input
                                            id="abj-rt"
                                            placeholder="Mis. 002"
                                            value={rt}
                                            onChange={(e) =>
                                                setRt(e.target.value)
                                            }
                                        />
                                    )}
                                </div>

                                {category === 'SURVEI_KHUSUS' ? (
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="abj-special-loc">
                                            {ABJ_LOCATION_NAME_LABEL[category]}
                                        </Label>
                                        <Input
                                            id="abj-special-loc"
                                            placeholder={
                                                ABJ_LOCATION_PLACEHOLDER[
                                                    category
                                                ]
                                            }
                                            value={locationName}
                                            onChange={(e) =>
                                                setLocationName(e.target.value)
                                            }
                                        />
                                    </div>
                                ) : null}
                            </>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-officer">
                                Petugas / Koordinator Jumantik *
                            </Label>
                            <Input
                                id="abj-officer"
                                value={officerName}
                                onChange={(e) => setOfficerName(e.target.value)}
                                placeholder="Nama petugas lapangan"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-jumantik">
                                Jumlah Kader Jumantik Terlibat
                            </Label>
                            <IntegerInput
                                id="abj-jumantik"
                                min={0}
                                max={1000}
                                value={jumantikCount}
                                onValueChange={setJumantikCount}
                            />
                        </div>
                    </div>
                </section>

                {/* Section 2: Mode Input Switcher */}
                <section className="surface p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-[14px] font-semibold text-foreground">
                                2. Data Pemeriksaan Jentik (Mode Hybrid)
                            </h2>
                            <p className="mt-0.5 text-[12px] text-muted-foreground">
                                {isNonRes
                                    ? 'Catat rekap cepat untuk lokasi ini atau rincian tiap gedung/unit/tempat yang diperiksa.'
                                    : 'Pilih input cepat rekap wilayah (Catpor SILANTOR) atau input rinci per rumah/bangunan & wadah TPA.'}
                            </p>
                        </div>
                        <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-1">
                            <button
                                type="button"
                                onClick={() => setInputMode('REKAP')}
                                className={cn(
                                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12.5px] font-medium transition-colors',
                                    inputMode === 'REKAP'
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Building2 className="size-3.5" />
                                {isNonRes ? 'Rekap Lokasi' : 'Rekap Wilayah'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setInputMode('DETAIL')}
                                className={cn(
                                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[12.5px] font-medium transition-colors',
                                    inputMode === 'DETAIL'
                                        ? 'bg-[var(--surface)] text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {isNonRes ? (
                                    <MapPin className="size-3.5" />
                                ) : (
                                    <Home className="size-3.5" />
                                )}
                                {isNonRes
                                    ? `Rinci Per Lokasi/Unit (${premises.length})`
                                    : `Rinci Per Rumah (${premises.length})`}
                            </button>
                        </div>
                    </div>

                    {inputMode === 'REKAP' ? (
                        <div className="mt-5 space-y-5">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-houses-insp">
                                        Jumlah {unitLabel} Diperiksa *
                                    </Label>
                                    <IntegerInput
                                        id="abj-houses-insp"
                                        min={0}
                                        value={housesInspected}
                                        onValueChange={(v) => {
                                            setHousesInspected(v);
                                            setHousesPositive((prev) =>
                                                Math.min(prev, v),
                                            );
                                        }}
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Total {isNonRes ? 'bangunan' : 'rumah'}{' '}
                                        yang disurvei pada kegiatan ini.
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-houses-pos">
                                        {unitLabel} Positif Jentik *
                                    </Label>
                                    <IntegerInput
                                        id="abj-houses-pos"
                                        min={0}
                                        max={housesInspected}
                                        value={housesPositive}
                                        onValueChange={(v) =>
                                            setHousesPositive(
                                                Math.min(v, housesInspected),
                                            )
                                        }
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Jumlah {isNonRes ? 'bangunan' : 'rumah'}{' '}
                                        dengan minimal 1 wadah positif jentik.
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cin-insp">
                                        Kontainer Dalam{' '}
                                        {isNonRes ? 'Bangunan' : 'Rumah'}{' '}
                                        Diperiksa
                                    </Label>
                                    <IntegerInput
                                        id="abj-cin-insp"
                                        min={0}
                                        value={containersInsideInspected}
                                        onValueChange={(v) => {
                                            setContainersInsideInspected(v);
                                            setContainersInsidePositive(
                                                (prev) => Math.min(prev, v),
                                            );
                                        }}
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Wadah/TPA di dalam ruangan (bak mandi,
                                        ember, tatakan dispenser, vas, dll.).
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cin-pos">
                                        Kontainer Dalam{' '}
                                        {isNonRes ? 'Bangunan' : 'Rumah'}{' '}
                                        Positif
                                    </Label>
                                    <IntegerInput
                                        id="abj-cin-pos"
                                        min={0}
                                        max={containersInsideInspected}
                                        value={containersInsidePositive}
                                        onValueChange={(v) =>
                                            setContainersInsidePositive(
                                                Math.min(
                                                    v,
                                                    containersInsideInspected,
                                                ),
                                            )
                                        }
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Jumlah wadah di dalam ruangan yang
                                        ditemukan jentik.
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cout-insp">
                                        Kontainer Luar{' '}
                                        {isNonRes ? 'Bangunan' : 'Rumah'}{' '}
                                        Diperiksa
                                    </Label>
                                    <IntegerInput
                                        id="abj-cout-insp"
                                        min={0}
                                        value={containersOutsideInspected}
                                        onValueChange={(v) => {
                                            setContainersOutsideInspected(v);
                                            setContainersOutsidePositive(
                                                (prev) => Math.min(prev, v),
                                            );
                                        }}
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Wadah/TPA di luar/halaman (drum, pot,
                                        ban/kaleng bekas, tempat minum hewan,
                                        dll.).
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cout-pos">
                                        Kontainer Luar{' '}
                                        {isNonRes ? 'Bangunan' : 'Rumah'}{' '}
                                        Positif
                                    </Label>
                                    <IntegerInput
                                        id="abj-cout-pos"
                                        min={0}
                                        max={containersOutsideInspected}
                                        value={containersOutsidePositive}
                                        onValueChange={(v) =>
                                            setContainersOutsidePositive(
                                                Math.min(
                                                    v,
                                                    containersOutsideInspected,
                                                ),
                                            )
                                        }
                                    />
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Jumlah wadah di luar ruangan yang
                                        ditemukan jentik.
                                    </p>
                                </div>
                            </div>

                            {/* Optional TPA Breakdown Accordion */}
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)]">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowRekapTpa((prev) => !prev)
                                    }
                                    className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground hover:bg-[var(--raised)]"
                                >
                                    <span>
                                        Rincian Jenis Wadah / TPA (Opsional —
                                        Analitik Habitat Jentik)
                                    </span>
                                    {showRekapTpa ? (
                                        <ChevronUp className="size-4 text-muted-foreground" />
                                    ) : (
                                        <ChevronDown className="size-4 text-muted-foreground" />
                                    )}
                                </button>
                                {showRekapTpa ? (
                                    <div className="space-y-2.5 border-t border-[var(--border)] p-3.5">
                                        <p className="text-[11.5px] text-muted-foreground">
                                            <strong>Tot</strong> = Jumlah wadah
                                            diperiksa · <strong>Pos</strong> =
                                            Jumlah wadah positif jentik
                                        </p>
                                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                            {CONTAINER_TYPES.map((ct) => {
                                                const entry = rekapBreakdown[
                                                    ct.key
                                                ] ?? {
                                                    inspected: 0,
                                                    positive: 0,
                                                };
                                                return (
                                                    <div
                                                        key={ct.key}
                                                        className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--rule)] bg-[var(--ground)] px-3 py-2"
                                                    >
                                                        <span className="truncate text-[12.5px] font-medium">
                                                            {ct.label}
                                                        </span>
                                                        <div className="flex shrink-0 items-center gap-1.5">
                                                            <IntegerInput
                                                                emptyWhenZero
                                                                aria-label={`${ct.label} diperiksa`}
                                                                className="h-8 w-[68px] px-2 text-center text-[12px]"
                                                                placeholder="Tot"
                                                                value={
                                                                    entry.inspected
                                                                }
                                                                onValueChange={(
                                                                    v,
                                                                ) =>
                                                                    setRekapBreakdown(
                                                                        (
                                                                            prev,
                                                                        ) => ({
                                                                            ...prev,
                                                                            [ct.key]:
                                                                                {
                                                                                    inspected:
                                                                                        v,
                                                                                    positive:
                                                                                        Math.min(
                                                                                            v,
                                                                                            entry.positive,
                                                                                        ),
                                                                                },
                                                                        }),
                                                                    )
                                                                }
                                                            />
                                                            <span className="text-[11px] text-muted-foreground">
                                                                /
                                                            </span>
                                                            <IntegerInput
                                                                emptyWhenZero
                                                                aria-label={`${ct.label} positif`}
                                                                className="h-8 w-[68px] px-2 text-center text-[12px]"
                                                                placeholder="Pos"
                                                                value={
                                                                    entry.positive
                                                                }
                                                                onValueChange={(
                                                                    v,
                                                                ) =>
                                                                    setRekapBreakdown(
                                                                        (
                                                                            prev,
                                                                        ) => ({
                                                                            ...prev,
                                                                            [ct.key]:
                                                                                {
                                                                                    inspected:
                                                                                        Math.max(
                                                                                            entry.inspected,
                                                                                            v,
                                                                                        ),
                                                                                    positive:
                                                                                        v,
                                                                                },
                                                                        }),
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    ) : (
                        /* DETAIL MODE: Per-House / Per-Location Dynamic Cards */
                        <div className="mt-5 space-y-4">
                            {premises.map((p, idx) => {
                                const isPos =
                                    p.insideContainersPositive +
                                        p.outsideContainersPositive >
                                    0;
                                return (
                                    <div
                                        key={p.localId}
                                        className={cn(
                                            'rounded-[var(--radius-card)] border p-4',
                                            isPos
                                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)]/30'
                                                : 'border-[var(--border)] bg-[var(--ground)]/60',
                                        )}
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--raised)] font-mono text-[12px] font-semibold">
                                                    {idx + 1}
                                                </span>
                                                <StatusText
                                                    tone={
                                                        isPos ? 'bad' : 'good'
                                                    }
                                                >
                                                    {isPos
                                                        ? 'Positif Jentik (+)'
                                                        : 'Bebas Jentik (-)'}
                                                </StatusText>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() =>
                                                        captureGps(p.localId)
                                                    }
                                                >
                                                    <Crosshair className="size-3" />
                                                    GPS
                                                </Button>
                                                {premises.length > 1 ? (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="xs"
                                                        onClick={() =>
                                                            setPremises(
                                                                (prev) =>
                                                                    prev.filter(
                                                                        (x) =>
                                                                            x.localId !==
                                                                            p.localId,
                                                                    ),
                                                            )
                                                        }
                                                        aria-label="Hapus baris"
                                                    >
                                                        <Trash2 className="size-3.5 text-[var(--negative)]" />
                                                    </Button>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                            <div className="space-y-1">
                                                <Label className="text-[12px]">
                                                    {isNonRes
                                                        ? 'Sub-Jenis Lokasi'
                                                        : 'Jenis Bangunan'}
                                                </Label>
                                                <select
                                                    className={SELECT_CLS}
                                                    value={p.buildingType}
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                buildingType: e
                                                                    .target
                                                                    .value as AbjBuildingType,
                                                            },
                                                        )
                                                    }
                                                >
                                                    {subtypeOptions.map(
                                                        (bt) => (
                                                            <option
                                                                key={bt}
                                                                value={bt}
                                                            >
                                                                {
                                                                    ABJ_BUILDING_TYPE_LABEL[
                                                                        bt
                                                                    ]
                                                                }
                                                            </option>
                                                        ),
                                                    )}
                                                </select>
                                            </div>

                                            <div className="space-y-1 sm:col-span-2">
                                                <Label className="text-[12px]">
                                                    {isNonRes
                                                        ? 'Nama Tempat / Gedung / Unit *'
                                                        : 'Nama Kepala Keluarga (KK) *'}
                                                </Label>
                                                <Input
                                                    placeholder={
                                                        isNonRes
                                                            ? ABJ_LOCATION_PLACEHOLDER[
                                                                  category
                                                              ]
                                                            : 'Mis. Bpk. Ahmad / Ibu Sari'
                                                    }
                                                    value={p.ownerOrPlaceName}
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                ownerOrPlaceName:
                                                                    e.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>

                                            <div
                                                className={cn(
                                                    'space-y-1',
                                                    isNonRes
                                                        ? 'sm:col-span-3'
                                                        : 'sm:col-span-2',
                                                )}
                                            >
                                                <Label className="text-[12px]">
                                                    {isNonRes
                                                        ? 'Alamat / Area Gedung (Opsional)'
                                                        : 'Alamat / Blok / No. Rumah'}
                                                </Label>
                                                <Input
                                                    placeholder={
                                                        isNonRes
                                                            ? 'Mis. Jl. Sudirman No. 12 / Gedung B Lt. 1'
                                                            : 'Jl. / Gang / Nomor'
                                                    }
                                                    value={p.addressDetail}
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                addressDetail:
                                                                    e.target
                                                                        .value,
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>

                                            {/* RW/RT strictly hidden for TTU / PT / TPP */}
                                            {!isNonRes ? (
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div className="space-y-1">
                                                        <Label className="text-[12px]">
                                                            RW
                                                        </Label>
                                                        <Input
                                                            placeholder={
                                                                rw || '001'
                                                            }
                                                            value={p.rw}
                                                            onChange={(e) =>
                                                                updatePremise(
                                                                    p.localId,
                                                                    {
                                                                        rw: e
                                                                            .target
                                                                            .value,
                                                                    },
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-[12px]">
                                                            RT
                                                        </Label>
                                                        <Input
                                                            placeholder={
                                                                rt || '001'
                                                            }
                                                            value={p.rt}
                                                            onChange={(e) =>
                                                                updatePremise(
                                                                    p.localId,
                                                                    {
                                                                        rt: e
                                                                            .target
                                                                            .value,
                                                                    },
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            ) : null}
                                        </div>

                                        {/* Container counts inside/outside */}
                                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                                            <div className="space-y-1">
                                                <Label className="text-[11.5px]">
                                                    Wadah Dalam (Tot)
                                                </Label>
                                                <IntegerInput
                                                    value={
                                                        p.insideContainersInspected
                                                    }
                                                    onValueChange={(nextInsp) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                insideContainersInspected:
                                                                    nextInsp,
                                                                insideContainersPositive:
                                                                    Math.min(
                                                                        nextInsp,
                                                                        p.insideContainersPositive,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-[11.5px]">
                                                    Wadah Dalam (+)
                                                </Label>
                                                <IntegerInput
                                                    max={
                                                        p.insideContainersInspected
                                                    }
                                                    value={
                                                        p.insideContainersPositive
                                                    }
                                                    onValueChange={(nextPos) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                insideContainersPositive:
                                                                    Math.min(
                                                                        p.insideContainersInspected,
                                                                        nextPos,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-[11.5px]">
                                                    Wadah Luar (Tot)
                                                </Label>
                                                <IntegerInput
                                                    value={
                                                        p.outsideContainersInspected
                                                    }
                                                    onValueChange={(nextInsp) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                outsideContainersInspected:
                                                                    nextInsp,
                                                                outsideContainersPositive:
                                                                    Math.min(
                                                                        nextInsp,
                                                                        p.outsideContainersPositive,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-[11.5px]">
                                                    Wadah Luar (+)
                                                </Label>
                                                <IntegerInput
                                                    max={
                                                        p.outsideContainersInspected
                                                    }
                                                    value={
                                                        p.outsideContainersPositive
                                                    }
                                                    onValueChange={(nextPos) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                outsideContainersPositive:
                                                                    Math.min(
                                                                        p.outsideContainersInspected,
                                                                        nextPos,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>
                                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                                            <strong>Tot</strong> = jumlah wadah
                                            diperiksa · <strong>(+)</strong> =
                                            jumlah wadah ditemukan jentik.
                                        </p>

                                        <div className="mt-3 space-y-1">
                                            <Label className="text-[11.5px]">
                                                Keterangan Rumah / Lokasi
                                                (Opsional)
                                            </Label>
                                            <Input
                                                placeholder="Mis. jentik ditemukan di bak mandi, pemilik sudah diberi edukasi 3M+"
                                                value={p.notes}
                                                onChange={(e) =>
                                                    updatePremise(p.localId, {
                                                        notes: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>

                                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                            <label className="inline-flex cursor-pointer items-center gap-2">
                                                <input
                                                    type="checkbox"
                                                    className="size-4 accent-[var(--accent)]"
                                                    checked={p.abateGiven}
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                abateGiven:
                                                                    e.target
                                                                        .checked,
                                                            },
                                                        )
                                                    }
                                                />
                                                <span>
                                                    Diberi larvasida / abate
                                                </span>
                                            </label>
                                            <div className="flex items-center gap-3">
                                                {p.latitude && p.longitude ? (
                                                    <span className="font-mono text-[11px] text-muted-foreground">
                                                        GPS: {p.latitude},{' '}
                                                        {p.longitude}
                                                    </span>
                                                ) : null}
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                showTpa:
                                                                    !p.showTpa,
                                                            },
                                                        )
                                                    }
                                                    className="cursor-pointer font-medium text-[var(--accent)] hover:underline"
                                                >
                                                    {p.showTpa
                                                        ? 'Sembunyikan Rincian TPA'
                                                        : 'Rincian Jenis TPA'}
                                                </button>
                                            </div>
                                        </div>

                                        {p.showTpa ? (
                                            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--rule)] pt-3 sm:grid-cols-2">
                                                {CONTAINER_TYPES.slice(
                                                    0,
                                                    6,
                                                ).map((ct) => {
                                                    const det =
                                                        p.containerDetails.find(
                                                            (d) =>
                                                                d.type ===
                                                                ct.key,
                                                        );
                                                    return (
                                                        <div
                                                            key={ct.key}
                                                            className="flex items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px]"
                                                        >
                                                            <span className="truncate">
                                                                {ct.label}
                                                            </span>
                                                            <div className="flex items-center gap-1">
                                                                <IntegerInput
                                                                    emptyWhenZero
                                                                    aria-label={`${ct.label} diperiksa`}
                                                                    className="h-7 w-14 px-1.5 text-center text-[11.5px]"
                                                                    placeholder="Tot"
                                                                    value={
                                                                        det?.inspected ??
                                                                        0
                                                                    }
                                                                    onValueChange={(
                                                                        v,
                                                                    ) =>
                                                                        updatePremiseTpa(
                                                                            p.localId,
                                                                            ct.key,
                                                                            'IN',
                                                                            'inspected',
                                                                            v,
                                                                        )
                                                                    }
                                                                />
                                                                <IntegerInput
                                                                    emptyWhenZero
                                                                    aria-label={`${ct.label} positif`}
                                                                    className="h-7 w-14 px-1.5 text-center text-[11.5px]"
                                                                    placeholder="Pos"
                                                                    value={
                                                                        det?.positive ??
                                                                        0
                                                                    }
                                                                    onValueChange={(
                                                                        v,
                                                                    ) =>
                                                                        updatePremiseTpa(
                                                                            p.localId,
                                                                            ct.key,
                                                                            'IN',
                                                                            'positive',
                                                                            v,
                                                                        )
                                                                    }
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}

                            <Button
                                type="button"
                                variant="outline"
                                className="w-full"
                                onClick={() =>
                                    setPremises((prev) => [
                                        ...prev,
                                        makeEmptyPremise(
                                            prev.length + 1,
                                            (locationSubtype as AbjBuildingType) ||
                                                defaultBuildingTypeForCategory(
                                                    category,
                                                ),
                                            isNonRes ? '' : rw,
                                            isNonRes ? '' : rt,
                                        ),
                                    ])
                                }
                            >
                                <Plus className="size-4" />
                                {isNonRes
                                    ? 'Tambah Lokasi / Gedung Berikutnya'
                                    : 'Tambah Rumah Berikutnya'}
                            </Button>
                        </div>
                    )}
                </section>

                {/* Section 3: Intervensi & Catatan Lapangan */}
                <section className="surface p-5">
                    <h2 className="text-[14px] font-semibold text-foreground">
                        3. Intervensi PSN 3M+ &amp; Keterangan Lapangan
                    </h2>

                    <div className="mt-4 space-y-4">
                        <div className="flex flex-wrap gap-6">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[13.5px]">
                                <input
                                    type="checkbox"
                                    className="size-4 accent-[var(--accent)]"
                                    checked={psnDone}
                                    onChange={(e) =>
                                        setPsnDone(e.target.checked)
                                    }
                                />
                                <span>
                                    PSN 3M Plus / Edukasi pengelola dilaksanakan
                                </span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[13.5px]">
                                <input
                                    type="checkbox"
                                    className="size-4 accent-[var(--accent)]"
                                    checked={abateDistributed}
                                    onChange={(e) =>
                                        setAbateDistributed(e.target.checked)
                                    }
                                />
                                <span>Pembagian larvasida / abate</span>
                            </label>
                        </div>

                        {abateDistributed ? (
                            <div className="max-w-[240px] space-y-1.5">
                                <Label htmlFor="abj-abate-gr">
                                    Jumlah Abate Digunakan (gram)
                                </Label>
                                <Input
                                    id="abj-abate-gr"
                                    type="number"
                                    min={0}
                                    step="0.5"
                                    value={abateGram}
                                    onChange={(e) =>
                                        setAbateGram(e.target.value)
                                    }
                                />
                            </div>
                        ) : null}

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-notes">
                                Keterangan / Catatan Lapangan
                            </Label>
                            <Textarea
                                id="abj-notes"
                                rows={3}
                                placeholder="Temuan dominan, hambatan akses, atau rencana tindak lanjut PSN..."
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                            />
                        </div>
                    </div>
                </section>
            </div>

            {/* Right Column: Sticky Live Entomology Preview */}
            <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                <div className="surface p-5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="eyebrow">
                            Pratinjau Indeks SILANTOR
                        </span>
                        <StatusText
                            tone={
                                livePreview.housesInspected === 0
                                    ? 'neutral'
                                    : ABJ_ZONE_TONE[livePreview.zone]
                            }
                        >
                            {livePreview.housesInspected === 0
                                ? 'Belum dihitung'
                                : ABJ_ZONE_LABEL[livePreview.zone]}
                        </StatusText>
                    </div>

                    <div className="mt-3">
                        <p className="text-[12px] text-muted-foreground">
                            Angka Bebas Jentik (ABJ)
                        </p>
                        <p
                            data-numeric
                            className={cn(
                                'mt-1 font-mono text-[38px] leading-none font-semibold tracking-[-0.02em] tabular-nums',
                                livePreview.housesInspected === 0
                                    ? 'text-muted-foreground'
                                    : livePreview.zone === 'AMAN'
                                      ? 'text-[var(--positive)]'
                                      : livePreview.zone === 'WASPADA'
                                        ? 'text-[var(--warning)]'
                                        : 'text-[var(--negative)]',
                            )}
                        >
                            {livePreview.housesInspected === 0
                                ? '—'
                                : `${livePreview.abj.toFixed(1)}%`}
                        </p>
                        <p className="mt-1.5 text-[12px] text-muted-foreground">
                            {livePreview.housesInspected === 0 ? (
                                <span>
                                    Masukkan jumlah{' '}
                                    {isNonRes ? 'bangunan' : 'rumah'} diperiksa
                                </span>
                            ) : livePreview.meetsTarget ? (
                                <span className="inline-flex items-center gap-1 text-[var(--positive)]">
                                    <CheckCircle2 className="size-3.5" />
                                    Memenuhi baku mutu Kemenkes ≥{' '}
                                    {ABJ_TARGET_PERCENT}%
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 text-[var(--negative)]">
                                    <AlertTriangle className="size-3.5" />
                                    Di bawah target nasional{' '}
                                    {ABJ_TARGET_PERCENT}%
                                </span>
                            )}
                        </p>
                    </div>

                    <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--rule)] pt-4">
                        <div className="rounded-[var(--radius-control)] bg-[var(--raised)] p-2.5 text-center">
                            <dt className="text-[11px] font-medium text-muted-foreground">
                                HI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.housesInspected === 0
                                    ? '—'
                                    : `${livePreview.hi.toFixed(1)}%`}
                            </dd>
                            <dd className="mt-0.5 text-[10px] text-muted-foreground">
                                House Index
                            </dd>
                        </div>
                        <div className="rounded-[var(--radius-control)] bg-[var(--raised)] p-2.5 text-center">
                            <dt className="text-[11px] font-medium text-muted-foreground">
                                CI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.containersInspected === 0
                                    ? '—'
                                    : `${livePreview.ci.toFixed(1)}%`}
                            </dd>
                            <dd className="mt-0.5 text-[10px] text-muted-foreground">
                                Container Index
                            </dd>
                        </div>
                        <div className="rounded-[var(--radius-control)] bg-[var(--raised)] p-2.5 text-center">
                            <dt className="text-[11px] font-medium text-muted-foreground">
                                BI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.housesInspected === 0
                                    ? '—'
                                    : `${livePreview.bi.toFixed(1)}`}
                            </dd>
                            <dd className="mt-0.5 text-[10px] text-muted-foreground">
                                Breteau Index
                            </dd>
                        </div>
                    </dl>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                        ABJ = (Bebas ÷ Diperiksa) × 100% · HI = % rumah (+) · CI
                        = % wadah (+) · BI = wadah (+) per 100 rumah.
                    </p>

                    <div className="mt-4 space-y-1.5 border-t border-[var(--rule)] pt-3 text-[12.5px] text-muted-foreground">
                        <div className="flex justify-between">
                            <span>
                                {isNonRes ? 'Bangunan' : 'Rumah'} diperiksa
                            </span>
                            <span className="font-mono font-medium text-foreground tabular-nums">
                                {livePreview.housesInspected} {unitShort}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span>
                                {isNonRes ? 'Bangunan' : 'Rumah'} bebas /
                                positif
                            </span>
                            <span className="font-mono font-medium text-foreground tabular-nums">
                                {livePreview.housesFree} /{' '}
                                {livePreview.housesPositive}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span>Kontainer diperiksa / positif</span>
                            <span className="font-mono font-medium text-foreground tabular-nums">
                                {livePreview.containersInspected} /{' '}
                                {livePreview.containersPositive}
                            </span>
                        </div>
                    </div>

                    <div className="mt-5 flex flex-col gap-2">
                        <Button
                            type="submit"
                            disabled={pending}
                            className="w-full"
                        >
                            {pending && submitIntent === 'submit' ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Send className="size-4" />
                            )}
                            Simpan &amp; Kirim ke Dinkes
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() => {
                                setSubmitIntent('draft');
                                handleSubmit(false);
                            }}
                            className="w-full"
                        >
                            {pending && submitIntent === 'draft' ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Save className="size-4" />
                            )}
                            Simpan Sebagai Draft
                        </Button>
                    </div>
                </div>
            </aside>
        </form>
    );
}
