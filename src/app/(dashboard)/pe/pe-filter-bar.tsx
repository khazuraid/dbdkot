'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin, RotateCcw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PeListFilters } from '@/lib/domain/queries';
import { cn } from '@/lib/utils';

type KelurahanOption = {
    id: string;
    name: string;
    kecamatan: string;
};

const selectCls =
    'h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';

const STATUS_LABELS: Record<string, string> = {
    SUBMITTED: 'Menunggu Verifikasi',
    VERIFIED: 'Terverifikasi',
    REJECTED: 'Perlu Revisi / Ditolak',
    DRAFT: 'Draf',
};

export function PeFilterBar({
    filters,
    kelurahanOptions,
    puskesmasOptions,
    showPuskesmasFilter,
}: {
    filters: PeListFilters;
    kelurahanOptions: KelurahanOption[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    showPuskesmasFilter: boolean;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [qInput, setQInput] = useState(filters.q ?? '');

    const kecamatanOptions = useMemo(() => {
        return Array.from(
            new Set(kelurahanOptions.map((k) => k.kecamatan).filter(Boolean)),
        ).sort((a, b) => a.localeCompare(b, 'id'));
    }, [kelurahanOptions]);

    const filteredKelurahan = useMemo(() => {
        if (!filters.kecamatan) return kelurahanOptions;
        const normKec = filters.kecamatan.trim().toLowerCase();
        return kelurahanOptions.filter(
            (k) => k.kecamatan.trim().toLowerCase() === normKec,
        );
    }, [kelurahanOptions, filters.kecamatan]);

    const navigateWith = (next: PeListFilters) => {
        const params = new URLSearchParams();
        if (next.q?.trim()) params.set('q', next.q.trim());
        if (next.kecamatan) params.set('kecamatan', next.kecamatan);
        if (next.kelurahan) params.set('kelurahan', next.kelurahan);
        if (next.puskesmasId) params.set('puskesmasId', next.puskesmasId);
        if (next.status) params.set('status', next.status);
        if (next.fogging) params.set('fogging', next.fogging);
        const qs = params.toString();
        startTransition(() => {
            router.push(qs ? `/pe?${qs}` : '/pe');
        });
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        navigateWith({ ...filters, q: qInput.trim() || undefined });
    };

    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
    if (filters.q) {
        chips.push({
            key: 'q',
            label: `Cari: "${filters.q}"`,
            onRemove: () => {
                setQInput('');
                navigateWith({ ...filters, q: undefined });
            },
        });
    }
    if (filters.puskesmasId) {
        const pkm = puskesmasOptions.find((p) => p.id === filters.puskesmasId);
        chips.push({
            key: 'puskesmasId',
            label: pkm ? pkm.name : 'Puskesmas dipilih',
            onRemove: () => navigateWith({ ...filters, puskesmasId: undefined }),
        });
    }
    if (filters.kecamatan) {
        chips.push({
            key: 'kecamatan',
            label: `Kec. ${filters.kecamatan}`,
            onRemove: () =>
                navigateWith({
                    ...filters,
                    kecamatan: undefined,
                    kelurahan: undefined,
                }),
        });
    }
    if (filters.kelurahan) {
        chips.push({
            key: 'kelurahan',
            label: `Kel. ${filters.kelurahan}`,
            onRemove: () => navigateWith({ ...filters, kelurahan: undefined }),
        });
    }
    if (filters.status) {
        chips.push({
            key: 'status',
            label: `Status: ${STATUS_LABELS[filters.status] ?? filters.status}`,
            onRemove: () => navigateWith({ ...filters, status: undefined }),
        });
    }
    if (filters.fogging) {
        chips.push({
            key: 'fogging',
            label:
                filters.fogging === 'YA'
                    ? 'Fogging: Wajib / Positif'
                    : 'Fogging: Bebas Jentik / Aman',
            onRemove: () => navigateWith({ ...filters, fogging: undefined }),
        });
    }

    return (
        <div
            className={cn(
                'space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-card)] transition-opacity',
                isPending && 'opacity-70',
            )}
        >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                {/* Search input */}
                <form
                    onSubmit={handleSearchSubmit}
                    className={cn(
                        'flex items-center gap-1.5',
                        showPuskesmasFilter
                            ? 'sm:col-span-2 lg:col-span-4'
                            : 'sm:col-span-2 lg:col-span-4',
                    )}
                >
                    <div className="relative flex-1">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <input
                            type="search"
                            value={qInput}
                            onChange={(e) => setQInput(e.target.value)}
                            placeholder="Cari no. laporan, petugas, kelurahan, kecamatan…"
                            aria-label="Cari laporan PE"
                            className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 pr-7 pl-8 text-xs text-foreground transition-colors outline-none placeholder:text-muted-foreground/80 focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--accent)]/15"
                        />
                        {qInput && (
                            <button
                                type="button"
                                aria-label="Hapus kata kunci"
                                onClick={() => {
                                    setQInput('');
                                    if (filters.q) {
                                        navigateWith({
                                            ...filters,
                                            q: undefined,
                                        });
                                    }
                                }}
                                className="absolute top-1/2 right-2 grid size-4 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
                            >
                                <X className="size-3" aria-hidden />
                            </button>
                        )}
                    </div>
                    <Button type="submit" size="sm" className="h-9 shrink-0">
                        Cari
                    </Button>
                </form>

                {/* Wilayah: Kecamatan */}
                <div
                    className={cn(
                        showPuskesmasFilter
                            ? 'lg:col-span-2'
                            : 'lg:col-span-2',
                    )}
                >
                    <select
                        aria-label="Filter Kecamatan"
                        value={filters.kecamatan ?? ''}
                        onChange={(e) => {
                            const nextKec = e.target.value || undefined;
                            navigateWith({
                                ...filters,
                                kecamatan: nextKec,
                                kelurahan: undefined,
                            });
                        }}
                        className={cn(
                            selectCls,
                            filters.kecamatan &&
                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                        )}
                    >
                        <option value="">Semua Kecamatan</option>
                        {kecamatanOptions.map((kec) => (
                            <option key={kec} value={kec}>
                                Kec. {kec}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Wilayah: Kelurahan */}
                <div
                    className={cn(
                        showPuskesmasFilter
                            ? 'lg:col-span-2'
                            : 'lg:col-span-2',
                    )}
                >
                    <select
                        aria-label="Filter Kelurahan"
                        value={filters.kelurahan ?? ''}
                        onChange={(e) => {
                            const nextKel = e.target.value || undefined;
                            const matched = nextKel
                                ? kelurahanOptions.find(
                                      (k) => k.name === nextKel,
                                  )
                                : undefined;
                            navigateWith({
                                ...filters,
                                kecamatan:
                                    matched?.kecamatan ?? filters.kecamatan,
                                kelurahan: nextKel,
                            });
                        }}
                        className={cn(
                            selectCls,
                            filters.kelurahan &&
                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                        )}
                    >
                        <option value="">Semua Kelurahan</option>
                        {filteredKelurahan.map((kel) => (
                            <option key={kel.id} value={kel.name}>
                                {kel.name}
                                {!filters.kecamatan ? ` (${kel.kecamatan})` : ''}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Puskesmas (Dinkes/Admin) */}
                {showPuskesmasFilter && (
                    <div className="lg:col-span-2">
                        <select
                            aria-label="Filter Puskesmas"
                            value={filters.puskesmasId ?? ''}
                            onChange={(e) =>
                                navigateWith({
                                    ...filters,
                                    puskesmasId: e.target.value || undefined,
                                })
                            }
                            className={cn(
                                selectCls,
                                filters.puskesmasId &&
                                    'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                            )}
                        >
                            <option value="">Semua Puskesmas</option>
                            {puskesmasOptions.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                {/* Status PE + Fogging */}
                <div
                    className={cn(
                        'grid grid-cols-2 gap-2',
                        showPuskesmasFilter
                            ? 'sm:col-span-2 lg:col-span-2'
                            : 'sm:col-span-2 lg:col-span-4',
                    )}
                >
                    <select
                        aria-label="Filter Status PE"
                        value={filters.status ?? ''}
                        onChange={(e) =>
                            navigateWith({
                                ...filters,
                                status: e.target.value || undefined,
                            })
                        }
                        className={cn(
                            selectCls,
                            filters.status &&
                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                        )}
                    >
                        <option value="">Semua Status</option>
                        <option value="SUBMITTED">Menunggu Verif</option>
                        <option value="VERIFIED">Terverifikasi</option>
                        <option value="REJECTED">Ditolak</option>
                        <option value="DRAFT">Draf</option>
                    </select>

                    <select
                        aria-label="Filter Hasil Fogging"
                        value={filters.fogging ?? ''}
                        onChange={(e) =>
                            navigateWith({
                                ...filters,
                                fogging:
                                    (e.target.value as 'YA' | 'TIDAK') ||
                                    undefined,
                            })
                        }
                        className={cn(
                            selectCls,
                            filters.fogging &&
                                'border-[var(--accent)]/60 bg-[var(--accent-soft)] font-semibold text-[var(--accent)]',
                        )}
                    >
                        <option value="">Hasil Fogging</option>
                        <option value="YA">Positif Fogging</option>
                        <option value="TIDAK">Bebas Jentik</option>
                    </select>
                </div>
            </div>

            {chips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <MapPin className="size-3 text-[var(--accent)]" aria-hidden />
                        Filter aktif:
                    </span>
                    {chips.map((chip) => (
                        <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] py-0.5 pr-1.5 pl-2.5 text-[11.5px] font-medium text-[var(--accent)]"
                        >
                            <span>{chip.label}</span>
                            <button
                                type="button"
                                aria-label={`Hapus ${chip.label}`}
                                onClick={chip.onRemove}
                                className="grid size-4 place-items-center rounded-full hover:bg-[var(--accent)]/15"
                            >
                                <X className="size-3" aria-hidden />
                            </button>
                        </span>
                    ))}
                    <button
                        type="button"
                        onClick={() => {
                            setQInput('');
                            navigateWith({});
                        }}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                    >
                        <RotateCcw className="size-3" aria-hidden />
                        Reset semua
                    </button>
                </div>
            )}
        </div>
    );
}
