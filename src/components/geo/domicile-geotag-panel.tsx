'use client';

import { CheckCircle2, Compass, Loader2, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { geocodeDomicileAddress } from '@/lib/actions/geocode';
import { cn } from '@/lib/utils';

const PatientLocationMap = dynamic(
    () => import('@/components/reports/patient-location-map'),
    {
        ssr: false,
        loading: () => (
            <div
                className="flex h-[250px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 text-sm text-muted-foreground"
                aria-busy
                role="status"
            >
                <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
                <span>Memuat peta interaktif domisili…</span>
            </div>
        ),
    },
);

function parseCoord(raw?: string): number | null {
    if (!raw) return null;
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
}

export function DomicileGeotagPanel({
    idPrefix,
    latitude,
    longitude,
    onChange,
    address,
    kelurahan,
    kecamatan,
    kota,
    latitudeError,
    longitudeError,
    subtitle = 'Untuk pemetaan sebaran kasus & penentuan radius tindak lanjut wilayah.',
    className,
}: {
    idPrefix: string;
    latitude: string;
    longitude: string;
    onChange: (lat: string, lng: string) => void;
    address?: string;
    kelurahan?: string;
    kecamatan?: string;
    kota?: string;
    latitudeError?: string;
    longitudeError?: string;
    subtitle?: string;
    className?: string;
}) {
    const [gpsBusy, setGpsBusy] = useState(false);
    const [geocodingBusy, setGeocodingBusy] = useState(false);
    const [geocodeNotice, setGeocodeNotice] = useState<string | null>(null);
    const [skipGeotag, setSkipGeotag] = useState(false);

    const parsedLat = parseCoord(latitude);
    const parsedLng = parseCoord(longitude);

    const handleGetLocation = () => {
        if (!navigator.geolocation) {
            toast.error('Perangkat Anda tidak mendukung geolokasi GPS.');
            return;
        }
        setGpsBusy(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setSkipGeotag(false);
                onChange(
                    pos.coords.latitude.toFixed(6),
                    pos.coords.longitude.toFixed(6),
                );
                setGpsBusy(false);
                setGeocodeNotice(
                    'Koordinat GPS perangkat berhasil disematkan.',
                );
                toast.success('Koordinat GPS berhasil diambil dari perangkat.');
            },
            (err) => {
                setGpsBusy(false);
                toast.error(`Gagal mengambil koordinat: ${err.message}`);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
        );
    };

    const handleSearchAddressCoords = async () => {
        const addr = (address ?? '').trim();
        const kel = (kelurahan ?? '').trim();
        const kec = (kecamatan ?? '').trim();
        const city = (kota ?? '').trim();

        if (!addr && !kel && !kec && !city) {
            toast.error(
                'Mohon isi alamat atau pilih kelurahan/kecamatan terlebih dahulu.',
            );
            return;
        }

        setGeocodingBusy(true);
        setGeocodeNotice(null);

        try {
            const res = await geocodeDomicileAddress({
                address: addr,
                kelurahan: kel,
                kecamatan: kec,
                kota: city,
            });
            if (res.ok && res.lat !== undefined && res.lng !== undefined) {
                setSkipGeotag(false);
                onChange(String(res.lat), String(res.lng));
                setGeocodeNotice(
                    res.isFallback
                        ? `Perkiraan wilayah: ${res.displayName}`
                        : `Alamat terverifikasi: ${res.displayName}`,
                );
                toast.success(
                    'Koordinat geospasial berhasil ditemukan dari wilayah domisili.',
                );
            } else {
                toast.error(
                    res.error ??
                        'Koordinat tidak ditemukan. Anda dapat menggunakan opsi Lewati geotag di bawah.',
                );
            }
        } catch {
            toast.error('Terjadi gangguan saat mencari koordinat alamat.');
        } finally {
            setGeocodingBusy(false);
        }
    };

    const handleToggleSkipGeotag = (checked: boolean) => {
        setSkipGeotag(checked);
        if (checked) {
            onChange('', '');
            setGeocodeNotice(null);
            toast.info(
                'Geotag dilewati. Koordinat dapat dilengkapi saat kunjungan lapangan.',
            );
        }
    };

    const handleMapLocationSelect = (lat: number, lng: number) => {
        onChange(lat.toFixed(6), lng.toFixed(6));
        setSkipGeotag(false);
        setGeocodeNotice('Titik koordinat ditentukan dari peta interaktif.');
        toast.success('Koordinat diperbarui dari titik peta.');
    };

    const latId = `${idPrefix}-latitude`;
    const lngId = `${idPrefix}-longitude`;
    const skipId = `${idPrefix}-skip-geotag`;

    return (
        <div
            className={cn(
                'space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/35 p-4',
                className,
            )}
        >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-[13px] font-semibold text-foreground">
                        Koordinat Geospasial Domisili Pasien
                    </p>
                    <p className="text-[11.5px] text-muted-foreground">
                        {subtitle}
                    </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleSearchAddressCoords}
                        disabled={geocodingBusy || skipGeotag}
                        className="h-[var(--control-height)] gap-1.5 text-[12px]"
                    >
                        {geocodingBusy ? (
                            <Loader2
                                className="size-3.5 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Search className="size-3.5" aria-hidden />
                        )}
                        {geocodingBusy ? 'Mencari…' : 'Cari dari Alamat'}
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleGetLocation}
                        disabled={gpsBusy || skipGeotag}
                        className="h-[var(--control-height)] gap-1.5 text-[12px]"
                    >
                        {gpsBusy ? (
                            <Loader2
                                className="size-3.5 animate-spin text-[var(--accent)]"
                                aria-hidden
                            />
                        ) : (
                            <Compass
                                className="size-3.5 text-[var(--accent)]"
                                aria-hidden
                            />
                        )}
                        {gpsBusy ? 'GPS Aktif…' : 'Gunakan GPS'}
                    </Button>
                </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]">
                <label
                    htmlFor={skipId}
                    className="flex cursor-pointer items-center gap-2 select-none"
                >
                    <input
                        id={skipId}
                        type="checkbox"
                        checked={skipGeotag}
                        onChange={(e) =>
                            handleToggleSkipGeotag(e.target.checked)
                        }
                        className="size-4 accent-[var(--accent)]"
                    />
                    <span className="font-medium text-foreground">
                        Lewati geotag / Tanpa koordinat saat ini
                    </span>
                </label>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                    Bisa dilengkapi saat PE lapangan
                </span>
            </div>

            {skipGeotag ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)]/60 px-3.5 py-2.5 text-[12px] text-muted-foreground">
                    Geotag dilewati. Petugas dapat melakukan geotagging rumah
                    pasien saat kunjungan atau tindak lanjut lapangan.
                </div>
            ) : (
                <>
                    {geocodeNotice && (
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-3 py-2 text-[11.5px] text-[var(--pill-positive-ink)]">
                            <CheckCircle2
                                className="size-3.5 shrink-0"
                                aria-hidden
                            />
                            <span className="truncate">{geocodeNotice}</span>
                        </div>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={latId}
                                className="text-[12.5px] font-medium"
                            >
                                Latitude
                            </Label>
                            <Input
                                id={latId}
                                type="text"
                                inputMode="decimal"
                                value={latitude}
                                onChange={(e) =>
                                    onChange(e.target.value, longitude)
                                }
                                placeholder="-6.720000"
                                aria-invalid={
                                    Boolean(latitudeError) || undefined
                                }
                                aria-describedby={
                                    latitudeError ? `${latId}-err` : undefined
                                }
                                className="font-mono text-base tabular-nums sm:text-[13.5px]"
                            />
                            {latitudeError && (
                                <p
                                    id={`${latId}-err`}
                                    role="alert"
                                    className="text-[12px] font-medium text-[var(--negative)]"
                                >
                                    {latitudeError}
                                </p>
                            )}
                        </div>
                        <div className="min-w-0 space-y-1.5">
                            <Label
                                htmlFor={lngId}
                                className="text-[12.5px] font-medium"
                            >
                                Longitude
                            </Label>
                            <Input
                                id={lngId}
                                type="text"
                                inputMode="decimal"
                                value={longitude}
                                onChange={(e) =>
                                    onChange(latitude, e.target.value)
                                }
                                placeholder="108.550000"
                                aria-invalid={
                                    Boolean(longitudeError) || undefined
                                }
                                aria-describedby={
                                    longitudeError ? `${lngId}-err` : undefined
                                }
                                className="font-mono text-base tabular-nums sm:text-[13.5px]"
                            />
                            {longitudeError && (
                                <p
                                    id={`${lngId}-err`}
                                    role="alert"
                                    className="text-[12px] font-medium text-[var(--negative)]"
                                >
                                    {longitudeError}
                                </p>
                            )}
                        </div>
                    </div>
                    <PatientLocationMap
                        lat={parsedLat}
                        lng={parsedLng}
                        onLocationSelect={handleMapLocationSelect}
                        height="250px"
                    />
                </>
            )}
        </div>
    );
}
