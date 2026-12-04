'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Crosshair,
    Home,
    Loader2,
    Plus,
    Save,
    Send,
    Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    ABJ_TARGET_PERCENT,
    calculateAbjIndices,
    CONTAINER_TYPES,
    rollupPremisesToSummary,
    type ContainerBreakdownMap,
    type ContainerTypeKey,
    type PremiseContainerDetail,
} from '@/lib/abj-calculator';
import type { AbjFormOptions, AbjSurveyDetail } from '@/lib/domain/abj';
import {
    ABJ_BUILDING_TYPE_LABEL,
    ABJ_CATEGORY_LABEL,
    ABJ_ZONE_LABEL,
    ABJ_ZONE_TONE,
    type AbjBuildingType,
    type AbjInputMode,
    type AbjSurveyCategory,
} from '@/lib/domain/abj-labels';
import { todayJakartaIso, toDateIsoJakarta } from '@/lib/domain/form-contracts';
import type { Role } from '@/lib/roles';
import {
    createAbjSurveyAction,
    updateAbjSurveyAction,
} from '@/app/(dashboard)/abj/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { StatusText } from '@/components/shell/status-text';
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
    'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13.5px] text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/15';

function makeEmptyPremise(index: number, defaultRw = '', defaultRt = ''): PremiseDraft {
    return {
        localId: `p-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        buildingType: 'RUMAH',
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
    const [surveyDate, setSurveyDate] = useState(
        initial ? toDateIsoJakarta(initial.surveyDate) : todayJakartaIso(),
    );
    const [category, setCategory] = useState<AbjSurveyCategory>(
        initial?.category ?? 'PJB_RUTIN',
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
        return [makeEmptyPremise(1)];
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
    }, [isPuskesmas, institutionId, options.puskesmasList, options.kelurahanList]);

    const selectedKelurahan = useMemo(
        () =>
            visibleKelurahanList.find((k) => k.id === kelurahanId) ??
            options.kelurahanList.find((k) => k.id === kelurahanId) ??
            null,
        [visibleKelurahanList, options.kelurahanList, kelurahanId],
    );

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
                        inspected: field === 'inspected' ? value : value,
                        positive: field === 'positive' ? value : 0,
                    });
                }

                // Sync total in/out counters automatically when TPA details are used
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

        const payload = {
            institutionId: institutionId || undefined,
            kelurahanId,
            rw: rw || undefined,
            rt: rt || undefined,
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
                          rw: p.rw || rw || undefined,
                          rt: p.rt || rt || undefined,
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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Column: Main Form */}
            <div className="space-y-6">
                {/* Section 1: Identitas Wilayah & Kegiatan */}
                <section className="surface p-5">
                    <h2 className="text-[14px] font-semibold text-foreground">
                        1. Identitas Wilayah &amp; Kegiatan Survei
                    </h2>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                        Pilih kelurahan, periode pelaksanaan, kategori kegiatan
                        SILANTOR, dan identitas petugas lapangan.
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                                                options.kelurahanList.find((k) =>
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

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-rw">RW (Opsional)</Label>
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
                                    onChange={(e) => setRw(e.target.value)}
                                />
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-rt">RT (Opsional)</Label>
                            {rtOptions.length > 0 ? (
                                <select
                                    id="abj-rt"
                                    className={SELECT_CLS}
                                    value={rt}
                                    onChange={(e) => setRt(e.target.value)}
                                >
                                    <option value="">Semua RT di RW ini</option>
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
                                    onChange={(e) => setRt(e.target.value)}
                                />
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abj-cat">Kategori Kegiatan *</Label>
                            <select
                                id="abj-cat"
                                className={SELECT_CLS}
                                value={category}
                                onChange={(e) =>
                                    setCategory(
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
                            <Input
                                id="abj-jumantik"
                                type="number"
                                min={0}
                                max={1000}
                                value={jumantikCount}
                                onChange={(e) =>
                                    setJumantikCount(
                                        Math.max(0, Number(e.target.value) || 0),
                                    )
                                }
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
                                Pilih input cepat rekap wilayah (Catpor SILANTOR)
                                atau input rinci per rumah/bangunan &amp; wadah TPA.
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
                                Rekap Wilayah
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
                                <Home className="size-3.5" />
                                Rinci Per Rumah/TTU ({premises.length})
                            </button>
                        </div>
                    </div>

                    {inputMode === 'REKAP' ? (
                        <div className="mt-5 space-y-5">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-houses-insp">
                                        Jumlah Rumah / Bangunan Diperiksa *
                                    </Label>
                                    <Input
                                        id="abj-houses-insp"
                                        type="number"
                                        min={1}
                                        value={housesInspected}
                                        onChange={(e) =>
                                            setHousesInspected(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-houses-pos">
                                        Rumah / Bangunan Positif Jentik *
                                    </Label>
                                    <Input
                                        id="abj-houses-pos"
                                        type="number"
                                        min={0}
                                        max={housesInspected}
                                        value={housesPositive}
                                        onChange={(e) =>
                                            setHousesPositive(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cin-insp">
                                        Kontainer Dalam Rumah Diperiksa
                                    </Label>
                                    <Input
                                        id="abj-cin-insp"
                                        type="number"
                                        min={0}
                                        value={containersInsideInspected}
                                        onChange={(e) =>
                                            setContainersInsideInspected(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cin-pos">
                                        Kontainer Dalam Rumah Positif
                                    </Label>
                                    <Input
                                        id="abj-cin-pos"
                                        type="number"
                                        min={0}
                                        max={containersInsideInspected}
                                        value={containersInsidePositive}
                                        onChange={(e) =>
                                            setContainersInsidePositive(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cout-insp">
                                        Kontainer Luar Rumah Diperiksa
                                    </Label>
                                    <Input
                                        id="abj-cout-insp"
                                        type="number"
                                        min={0}
                                        value={containersOutsideInspected}
                                        onChange={(e) =>
                                            setContainersOutsideInspected(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="abj-cout-pos">
                                        Kontainer Luar Rumah Positif
                                    </Label>
                                    <Input
                                        id="abj-cout-pos"
                                        type="number"
                                        min={0}
                                        max={containersOutsideInspected}
                                        value={containersOutsidePositive}
                                        onChange={(e) =>
                                            setContainersOutsidePositive(
                                                Math.max(
                                                    0,
                                                    Number(e.target.value) || 0,
                                                ),
                                            )
                                        }
                                    />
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
                                    <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border)] p-3.5 sm:grid-cols-2">
                                        {CONTAINER_TYPES.map((ct) => {
                                            const entry =
                                                rekapBreakdown[ct.key] ?? {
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
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            aria-label={`${ct.label} diperiksa`}
                                                            className="h-8 w-16 px-2 text-right font-mono text-[12px]"
                                                            placeholder="Tot"
                                                            value={
                                                                entry.inspected ||
                                                                ''
                                                            }
                                                            onChange={(e) => {
                                                                const v =
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
                                                                    );
                                                                setRekapBreakdown(
                                                                    (prev) => ({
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
                                                                );
                                                            }}
                                                        />
                                                        <span className="text-[11px] text-muted-foreground">
                                                            /
                                                        </span>
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            max={entry.inspected}
                                                            aria-label={`${ct.label} positif`}
                                                            className="h-8 w-16 px-2 text-right font-mono text-[12px]"
                                                            placeholder="Pos"
                                                            value={
                                                                entry.positive ||
                                                                ''
                                                            }
                                                            onChange={(e) => {
                                                                const v =
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
                                                                    );
                                                                setRekapBreakdown(
                                                                    (prev) => ({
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
                                                                );
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    ) : (
                        /* DETAIL MODE: Per-House / Per-TTU Dynamic Cards */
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
                                                            setPremises((prev) =>
                                                                prev.filter(
                                                                    (x) =>
                                                                        x.localId !==
                                                                        p.localId,
                                                                ),
                                                            )
                                                        }
                                                        aria-label="Hapus baris bangunan"
                                                    >
                                                        <Trash2 className="size-3.5 text-[var(--negative)]" />
                                                    </Button>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                            <div className="space-y-1">
                                                <Label className="text-[12px]">
                                                    Jenis Bangunan
                                                </Label>
                                                <select
                                                    className={SELECT_CLS}
                                                    value={p.buildingType}
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                buildingType:
                                                                    e.target
                                                                        .value as AbjBuildingType,
                                                            },
                                                        )
                                                    }
                                                >
                                                    {(
                                                        Object.keys(
                                                            ABJ_BUILDING_TYPE_LABEL,
                                                        ) as AbjBuildingType[]
                                                    ).map((bt) => (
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
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="space-y-1 sm:col-span-2">
                                                <Label className="text-[12px]">
                                                    Nama KK / Nama Tempat TTU *
                                                </Label>
                                                <Input
                                                    placeholder="Mis. Bpk. Ahmad / SDN 01 Kejaksan"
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

                                            <div className="space-y-1 sm:col-span-2">
                                                <Label className="text-[12px]">
                                                    Alamat / Blok / No. Rumah
                                                </Label>
                                                <Input
                                                    placeholder="Jl. / Gang / Nomor"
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
                                                                    rw: e.target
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
                                                                    rt: e.target
                                                                        .value,
                                                                },
                                                            )
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Container counts inside/outside */}
                                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                                            <div className="space-y-1">
                                                <Label className="text-[11.5px]">
                                                    Wadah Dalam (Tot)
                                                </Label>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    value={
                                                        p.insideContainersInspected
                                                    }
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                insideContainersInspected:
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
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
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={
                                                        p.insideContainersInspected
                                                    }
                                                    value={
                                                        p.insideContainersPositive
                                                    }
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                insideContainersPositive:
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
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
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    value={
                                                        p.outsideContainersInspected
                                                    }
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                outsideContainersInspected:
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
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
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    max={
                                                        p.outsideContainersInspected
                                                    }
                                                    value={
                                                        p.outsideContainersPositive
                                                    }
                                                    onChange={(e) =>
                                                        updatePremise(
                                                            p.localId,
                                                            {
                                                                outsideContainersPositive:
                                                                    Math.max(
                                                                        0,
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) || 0,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                />
                                            </div>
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
                                                <span>Diberi larvasida / abate</span>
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
                                                {CONTAINER_TYPES.slice(0, 6).map(
                                                    (ct) => {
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
                                                                    <Input
                                                                        type="number"
                                                                        min={0}
                                                                        className="h-7 w-12 px-1.5 text-right font-mono text-[11.5px]"
                                                                        placeholder="Tot"
                                                                        value={
                                                                            det?.inspected ??
                                                                            ''
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) =>
                                                                            updatePremiseTpa(
                                                                                p.localId,
                                                                                ct.key,
                                                                                'IN',
                                                                                'inspected',
                                                                                Number(
                                                                                    e
                                                                                        .target
                                                                                        .value,
                                                                                ) ||
                                                                                    0,
                                                                            )
                                                                        }
                                                                    />
                                                                    <Input
                                                                        type="number"
                                                                        min={0}
                                                                        className="h-7 w-12 px-1.5 text-right font-mono text-[11.5px]"
                                                                        placeholder="+"
                                                                        value={
                                                                            det?.positive ??
                                                                            ''
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) =>
                                                                            updatePremiseTpa(
                                                                                p.localId,
                                                                                ct.key,
                                                                                'IN',
                                                                                'positive',
                                                                                Number(
                                                                                    e
                                                                                        .target
                                                                                        .value,
                                                                                ) ||
                                                                                    0,
                                                                            )
                                                                        }
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    },
                                                )}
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
                                            rw,
                                            rt,
                                        ),
                                    ])
                                }
                            >
                                <Plus className="size-4" />
                                Tambah Rumah / Bangunan Berikutnya
                            </Button>
                        </div>
                    )}
                </section>

                {/* Section 3: Intervensi & Catatan Lapangan */}
                <section className="surface p-5">
                    <h2 className="text-[14px] font-semibold text-foreground">
                        3. Intervensi PSN 3M+ &amp; Catatan Lapangan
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
                                    PSN 3M Plus / Edukasi warga dilaksanakan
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
                            <Label htmlFor="abj-notes">Catatan Lapangan</Label>
                            <Textarea
                                id="abj-notes"
                                rows={3}
                                placeholder="Temuan dominan, hambatan akses rumah, atau rencana tindak lanjut PSN..."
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
                        <StatusText tone={ABJ_ZONE_TONE[livePreview.zone]}>
                            {ABJ_ZONE_LABEL[livePreview.zone]}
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
                                livePreview.zone === 'AMAN'
                                    ? 'text-[var(--positive)]'
                                    : livePreview.zone === 'WASPADA'
                                      ? 'text-[var(--warning)]'
                                      : 'text-[var(--negative)]',
                            )}
                        >
                            {livePreview.abj.toFixed(1)}%
                        </p>
                        <p className="mt-1.5 text-[12px] text-muted-foreground">
                            {livePreview.meetsTarget ? (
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
                            <dt className="text-[11px] text-muted-foreground">
                                HI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.hi.toFixed(1)}%
                            </dd>
                        </div>
                        <div className="rounded-[var(--radius-control)] bg-[var(--raised)] p-2.5 text-center">
                            <dt className="text-[11px] text-muted-foreground">
                                CI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.ci.toFixed(1)}%
                            </dd>
                        </div>
                        <div className="rounded-[var(--radius-control)] bg-[var(--raised)] p-2.5 text-center">
                            <dt className="text-[11px] text-muted-foreground">
                                BI
                            </dt>
                            <dd className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums">
                                {livePreview.bi.toFixed(1)}%
                            </dd>
                        </div>
                    </dl>

                    <div className="mt-4 space-y-1.5 border-t border-[var(--rule)] pt-3 text-[12.5px] text-muted-foreground">
                        <div className="flex justify-between">
                            <span>Rumah diperiksa</span>
                            <span className="font-mono font-medium text-foreground tabular-nums">
                                {livePreview.housesInspected}
                            </span>
                        </div>
                        <div className="flex justify-between">
                            <span>Rumah bebas / positif</span>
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
                            type="button"
                            disabled={pending}
                            onClick={() => handleSubmit(true)}
                            className="w-full"
                        >
                            {pending ? (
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
                            onClick={() => handleSubmit(false)}
                            className="w-full"
                        >
                            <Save className="size-4" />
                            Simpan Sebagai Draft
                        </Button>
                    </div>
                </div>
            </aside>
        </div>
    );
}
