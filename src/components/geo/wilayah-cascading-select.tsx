'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
    SumopodProvince,
    SumopodRegencyCity,
    SumopodDistrict,
    SumopodVillage,
} from '@/lib/services/sumopod';

export type WilayahSelection = {
    provinsi?: string;
    provinsiKode?: string;
    kota?: string;
    kotaKode?: string;
    kecamatan?: string;
    kecamatanKode?: string;
    kelurahan?: string;
    kelurahanKode?: string;
};

function normalizeAreaName(val: string): string {
    return val
        .trim()
        .toLowerCase()
        .replace(/^kab\.\s*/i, 'kabupaten ')
        .replace(/\s+/g, ' ');
}

export function WilayahCascadingSelect({
    initialSelection,
    onSelect,
    disabled = false,
    maxLevel = 'kota',
    required = false,
    idPrefix = 'wilayah',
    provinsiError,
    kotaError,
    kecamatanError,
    kelurahanError,
}: {
    initialSelection?: WilayahSelection;
    onSelect?: (selection: WilayahSelection) => void;
    disabled?: boolean;
    maxLevel?: 'kota' | 'kelurahan';
    required?: boolean;
    idPrefix?: string;
    provinsiError?: string;
    kotaError?: string;
    kecamatanError?: string;
    kelurahanError?: string;
}) {
    const [provinces, setProvinces] = useState<SumopodProvince[]>([]);
    const [cities, setCities] = useState<SumopodRegencyCity[]>([]);
    const [districts, setDistricts] = useState<SumopodDistrict[]>([]);
    const [villages, setVillages] = useState<SumopodVillage[]>([]);
    const districtsRef = useRef<SumopodDistrict[]>([]);
    const initialSelectionRef = useRef(initialSelection);
    const appliedInitialProvRef = useRef(false);
    const appliedInitialKotaRef = useRef(false);

    useEffect(() => {
        initialSelectionRef.current = initialSelection;
    }, [initialSelection]);

    const [selectedProv, setSelectedProv] = useState<string>(
        initialSelection?.provinsiKode || '',
    );
    const [selectedKota, setSelectedKota] = useState<string>(
        initialSelection?.kotaKode || '',
    );
    const [selectedKec, setSelectedKec] = useState<string>(
        initialSelection?.kecamatanKode || '',
    );
    const [selectedKel, setSelectedKel] = useState<string>(
        initialSelection?.kelurahanKode || '',
    );

    const [loadingProv, setLoadingProv] = useState(true);
    const [loadingKota, setLoadingKota] = useState(false);
    const [loadingKec, setLoadingKec] = useState(false);
    const [loadingKel, setLoadingKel] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        districtsRef.current = districts;
    }, [districts]);

    // 1. Load Provinces
    useEffect(() => {
        let ignore = false;
        Promise.resolve()
            .then(() => {
                if (ignore) return;
                setLoadingProv(true);
                setError(null);
                return fetch('/api/wilayah?level=provinsi');
            })
            .then(async (r) => {
                if (!r) return null;
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((res) => {
                if (!ignore && Array.isArray(res?.data)) {
                    setProvinces(res.data);
                    const initProv = initialSelectionRef.current?.provinsi;
                    if (!appliedInitialProvRef.current && initProv) {
                        appliedInitialProvRef.current = true;
                        const target = normalizeAreaName(initProv);
                        const match = res.data.find(
                            (p: SumopodProvince) =>
                                normalizeAreaName(p.nama) === target,
                        );
                        if (match) {
                            setSelectedProv((prev) => prev || match.kode);
                        }
                    }
                }
            })
            .catch(() => {
                if (!ignore) {
                    setError(
                        'Gagal memuat daftar provinsi dari server wilayah.',
                    );
                }
            })
            .finally(() => {
                if (!ignore) setLoadingProv(false);
            });
        return () => {
            ignore = true;
        };
    }, [reloadTick]);

    // 2. Load Cities when Province changes
    useEffect(() => {
        if (!selectedProv) return;
        let ignore = false;
        Promise.resolve()
            .then(() => {
                if (ignore) return;
                setLoadingKota(true);
                setError(null);
                return fetch(
                    `/api/wilayah?level=kota&provinsi=${encodeURIComponent(selectedProv)}`,
                );
            })
            .then(async (r) => {
                if (!r) return null;
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((res) => {
                if (!ignore && Array.isArray(res?.data)) {
                    setCities(res.data);
                    const initKota = initialSelectionRef.current?.kota;
                    if (!appliedInitialKotaRef.current && initKota) {
                        appliedInitialKotaRef.current = true;
                        const target = normalizeAreaName(initKota);
                        const match = res.data.find(
                            (c: SumopodRegencyCity) =>
                                normalizeAreaName(c.nama) === target,
                        );
                        if (match) {
                            setSelectedKota((prev) => prev || match.kode);
                        }
                    }
                }
            })
            .catch(() => {
                if (!ignore) {
                    setError('Gagal memuat daftar kabupaten/kota.');
                }
            })
            .finally(() => {
                if (!ignore) setLoadingKota(false);
            });
        return () => {
            ignore = true;
        };
    }, [selectedProv, reloadTick]);

    // 3. Load Districts when City changes
    useEffect(() => {
        if (maxLevel !== 'kelurahan' || !selectedKota) return;
        let ignore = false;
        Promise.resolve()
            .then(() => {
                if (ignore) return;
                setLoadingKec(true);
                setError(null);
                return fetch(
                    `/api/wilayah?level=kecamatan&kota=${encodeURIComponent(selectedKota)}`,
                );
            })
            .then(async (r) => {
                if (!r) return null;
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((res) => {
                if (!ignore && Array.isArray(res?.data)) {
                    setDistricts(res.data);
                }
            })
            .catch(() => {
                if (!ignore) {
                    setError('Gagal memuat daftar kecamatan.');
                }
            })
            .finally(() => {
                if (!ignore) setLoadingKec(false);
            });
        return () => {
            ignore = true;
        };
    }, [maxLevel, selectedKota, reloadTick]);

    // 4. Load Villages when District changes
    useEffect(() => {
        if (maxLevel !== 'kelurahan' || !selectedKec) return;
        let ignore = false;
        const kecObj = districtsRef.current.find((d) => d.kode === selectedKec);
        const nameParam = kecObj
            ? `&kecamatanName=${encodeURIComponent(kecObj.nama)}`
            : '';

        Promise.resolve()
            .then(() => {
                if (ignore) return;
                setLoadingKel(true);
                setError(null);
                return fetch(
                    `/api/wilayah?level=kelurahan&kecamatan=${encodeURIComponent(selectedKec)}${nameParam}`,
                );
            })
            .then(async (r) => {
                if (!r) return null;
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((res) => {
                if (!ignore && Array.isArray(res?.data)) {
                    setVillages(res.data);
                }
            })
            .catch(() => {
                if (!ignore) {
                    setError('Gagal memuat daftar kelurahan/desa.');
                }
            })
            .finally(() => {
                if (!ignore) setLoadingKel(false);
            });
        return () => {
            ignore = true;
        };
    }, [maxLevel, selectedKec, reloadTick]);

    function notifyChange(
        provKode: string,
        kotaKode: string,
        kecKode: string,
        kelKode: string,
    ) {
        if (!onSelect) return;
        const pObj = provinces.find((p) => p.kode === provKode);
        const cObj = cities.find((c) => c.kode === kotaKode);
        if (maxLevel === 'kota') {
            onSelect({
                provinsi: pObj?.nama,
                provinsiKode: provKode || undefined,
                kota: cObj?.nama,
                kotaKode: kotaKode || undefined,
            });
            return;
        }
        const dObj = districts.find((d) => d.kode === kecKode);
        const vObj = villages.find((v) => v.kode === kelKode);

        onSelect({
            provinsi: pObj?.nama,
            provinsiKode: provKode || undefined,
            kota: cObj?.nama,
            kotaKode: kotaKode || undefined,
            kecamatan: dObj?.nama,
            kecamatanKode: kecKode || undefined,
            kelurahan: vObj?.nama,
            kelurahanKode: kelKode || undefined,
        });
    }

    const selectCls =
        'block h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50';
    const selectErrorCls =
        'block h-9 w-full rounded-md border border-[var(--negative)] bg-[var(--surface)] px-2 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-[var(--negative)]/40 disabled:opacity-50';

    return (
        <div className="space-y-2.5">
            {error && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--negative)]/35 bg-[var(--negative-soft)] px-3 py-2 text-[12px] text-[var(--negative)]"
                >
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={() => setReloadTick((t) => t + 1)}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold underline-offset-2 hover:underline"
                    >
                        <RefreshCw className="size-3" aria-hidden />
                        Coba lagi
                    </button>
                </div>
            )}

            <div
                className={
                    maxLevel === 'kota'
                        ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                        : 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'
                }
            >
                {/* Provinsi */}
                <div className="space-y-1">
                    <label
                        htmlFor={`${idPrefix}-provinsi`}
                        className="text-[11.5px] font-medium text-muted-foreground"
                    >
                        Provinsi
                        {required && (
                            <span className="text-[var(--negative)]"> *</span>
                        )}
                    </label>
                    <select
                        id={`${idPrefix}-provinsi`}
                        aria-label="Provinsi"
                        aria-invalid={Boolean(provinsiError) || undefined}
                        value={selectedProv}
                        disabled={disabled || loadingProv}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedProv(val);
                            setSelectedKota('');
                            setSelectedKec('');
                            setSelectedKel('');
                            setCities([]);
                            setDistricts([]);
                            setVillages([]);
                            notifyChange(val, '', '', '');
                        }}
                        className={provinsiError ? selectErrorCls : selectCls}
                    >
                        <option value="">
                            {loadingProv
                                ? 'Memuat provinsi…'
                                : 'Pilih Provinsi…'}
                        </option>
                        {provinces.map((p) => (
                            <option key={p.kode} value={p.kode}>
                                {p.nama}
                            </option>
                        ))}
                    </select>
                    {provinsiError && (
                        <p className="text-[11.5px] font-medium text-[var(--negative)]">
                            {provinsiError}
                        </p>
                    )}
                </div>

                {/* Kota / Kabupaten */}
                <div className="space-y-1">
                    <label
                        htmlFor={`${idPrefix}-kota`}
                        className="text-[11.5px] font-medium text-muted-foreground"
                    >
                        Kota / Kabupaten
                        {required && (
                            <span className="text-[var(--negative)]"> *</span>
                        )}
                    </label>
                    <select
                        id={`${idPrefix}-kota`}
                        aria-label="Kota atau Kabupaten"
                        aria-invalid={Boolean(kotaError) || undefined}
                        value={selectedKota}
                        disabled={disabled || loadingKota || !selectedProv}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedKota(val);
                            setSelectedKec('');
                            setSelectedKel('');
                            setDistricts([]);
                            setVillages([]);
                            notifyChange(selectedProv, val, '', '');
                        }}
                        className={kotaError ? selectErrorCls : selectCls}
                    >
                        <option value="">
                            {loadingKota
                                ? 'Memuat kota/kab…'
                                : 'Pilih Kota/Kab…'}
                        </option>
                        {cities.map((c) => (
                            <option key={c.kode} value={c.kode}>
                                {c.nama}
                            </option>
                        ))}
                    </select>
                    {kotaError && (
                        <p className="text-[11.5px] font-medium text-[var(--negative)]">
                            {kotaError}
                        </p>
                    )}
                </div>

                {maxLevel === 'kelurahan' && (
                    <>
                        {/* Kecamatan */}
                        <div className="space-y-1">
                            <label
                                htmlFor={`${idPrefix}-kecamatan`}
                                className="text-[11.5px] font-medium text-muted-foreground"
                            >
                                Kecamatan
                                {required && (
                                    <span className="text-[var(--negative)]">
                                        {' '}
                                        *
                                    </span>
                                )}
                            </label>
                            <select
                                id={`${idPrefix}-kecamatan`}
                                aria-label="Kecamatan"
                                aria-invalid={
                                    Boolean(kecamatanError) || undefined
                                }
                                value={selectedKec}
                                disabled={
                                    disabled || loadingKec || !selectedKota
                                }
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedKec(val);
                                    setSelectedKel('');
                                    setVillages([]);
                                    notifyChange(
                                        selectedProv,
                                        selectedKota,
                                        val,
                                        '',
                                    );
                                }}
                                className={
                                    kecamatanError ? selectErrorCls : selectCls
                                }
                            >
                                <option value="">
                                    {loadingKec
                                        ? 'Memuat kecamatan…'
                                        : 'Pilih Kecamatan…'}
                                </option>
                                {districts.map((d) => (
                                    <option key={d.kode} value={d.kode}>
                                        {d.nama}
                                    </option>
                                ))}
                            </select>
                            {kecamatanError && (
                                <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                    {kecamatanError}
                                </p>
                            )}
                        </div>

                        {/* Kelurahan / Desa */}
                        <div className="space-y-1">
                            <label
                                htmlFor={`${idPrefix}-kelurahan`}
                                className="text-[11.5px] font-medium text-muted-foreground"
                            >
                                Kelurahan / Desa
                                {required && (
                                    <span className="text-[var(--negative)]">
                                        {' '}
                                        *
                                    </span>
                                )}
                            </label>
                            <select
                                id={`${idPrefix}-kelurahan`}
                                aria-label="Kelurahan atau Desa"
                                aria-invalid={
                                    Boolean(kelurahanError) || undefined
                                }
                                value={selectedKel}
                                disabled={
                                    disabled || loadingKel || !selectedKec
                                }
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedKel(val);
                                    notifyChange(
                                        selectedProv,
                                        selectedKota,
                                        selectedKec,
                                        val,
                                    );
                                }}
                                className={
                                    kelurahanError ? selectErrorCls : selectCls
                                }
                            >
                                <option value="">
                                    {loadingKel
                                        ? 'Memuat kelurahan…'
                                        : 'Pilih Kelurahan…'}
                                </option>
                                {villages.map((v) => (
                                    <option key={v.kode} value={v.kode}>
                                        {v.nama}
                                    </option>
                                ))}
                            </select>
                            {kelurahanError && (
                                <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                    {kelurahanError}
                                </p>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
