'use client';

import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    CopyCheck,
    Loader2,
    MapPin,
    Save,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PuskesmasRtRwStatus } from '@/lib/domain/master';
import { savePuskesmasRtRwAction } from './actions';

type KelurahanDraft = {
    id: string;
    name: string;
    kecamatan: string;
    rwCountInput: string;
    rtCounts: string[];
    uniformRt: string;
};

export function PuskesmasRtRwSettings({
    initialStatus,
    fromGate = false,
}: {
    initialStatus: PuskesmasRtRwStatus;
    fromGate?: boolean;
}) {
    const router = useRouter();
    const [saving, startTransition] = useTransition();
    const [savedComplete, setSavedComplete] = useState(
        initialStatus.isComplete,
    );

    const [drafts, setDrafts] = useState<KelurahanDraft[]>(() =>
        initialStatus.kelurahanItems.map((item) => {
            const existing = item.rtCountsByRw;
            return {
                id: item.id,
                name: item.name,
                kecamatan: item.kecamatan,
                rwCountInput:
                    existing.length > 0 ? String(existing.length) : '',
                rtCounts: existing.map((n) => String(n)),
                uniformRt: '',
            };
        }),
    );

    const handleRwCountChange = (kelId: string, rawVal: string) => {
        const cleaned = rawVal.replace(/\D/g, '');
        const count = cleaned === '' ? 0 : parseInt(cleaned, 10);

        setDrafts((prev) =>
            prev.map((d) => {
                if (d.id !== kelId) return d;
                const nextRt = Array.from({ length: count }, (_, idx) => {
                    return d.rtCounts[idx] ?? '';
                });
                return {
                    ...d,
                    rwCountInput: count > 0 ? String(count) : cleaned,
                    rtCounts: nextRt,
                };
            }),
        );
    };

    const handleRtChange = (kelId: string, rwIdx: number, rawVal: string) => {
        const cleaned = rawVal.replace(/\D/g, '');
        setDrafts((prev) =>
            prev.map((d) => {
                if (d.id !== kelId) return d;
                const next = [...d.rtCounts];
                next[rwIdx] = cleaned;
                return { ...d, rtCounts: next };
            }),
        );
    };

    const handleUniformChange = (kelId: string, rawVal: string) => {
        const cleaned = rawVal.replace(/\D/g, '');
        setDrafts((prev) =>
            prev.map((d) =>
                d.id === kelId ? { ...d, uniformRt: cleaned } : d,
            ),
        );
    };

    const applyUniformRt = (kelId: string) => {
        setDrafts((prev) =>
            prev.map((d) => {
                if (d.id !== kelId) return d;
                const val = parseInt(d.uniformRt, 10);
                if (!val || val < 1) {
                    toast.error('Masukkan angka RT minimal 1 terlebih dahulu.');
                    return d;
                }
                if (d.rtCounts.length === 0) {
                    toast.error('Isi Jumlah RW terlebih dahulu.');
                    return d;
                }
                return {
                    ...d,
                    rtCounts: d.rtCounts.map(() => String(val)),
                };
            }),
        );
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();

        const payloadItems: { kelurahanId: string; rtCountsByRw: number[] }[] =
            [];

        for (const d of drafts) {
            const rwCount = parseInt(d.rwCountInput, 10);
            if (!rwCount || rwCount < 1 || d.rtCounts.length !== rwCount) {
                toast.error(
                    `Kelurahan ${d.name}: Jumlah RW wajib diisi minimal 1.`,
                );
                return;
            }

            const parsedRts: number[] = [];
            for (let i = 0; i < d.rtCounts.length; i++) {
                const rtNum = parseInt(d.rtCounts[i] ?? '', 10);
                if (!rtNum || rtNum < 1) {
                    const rwLabel = String(i + 1).padStart(3, '0');
                    toast.error(
                        `Kelurahan ${d.name}: Jumlah RT pada RW ${rwLabel} wajib diisi minimal 1.`,
                    );
                    return;
                }
                parsedRts.push(rtNum);
            }

            payloadItems.push({
                kelurahanId: d.id,
                rtCountsByRw: parsedRts,
            });
        }

        startTransition(async () => {
            const res = await savePuskesmasRtRwAction({ items: payloadItems });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setSavedComplete(true);
            toast.success(
                'Data jumlah RW & RT wilayah kerja berhasil disimpan.',
            );
            router.refresh();
        });
    };

    if (!initialStatus.hasCoverage) {
        return (
            <Panel
                padded
                title="Wilayah Kerja RT / RW Puskesmas"
                subtitle="Diperlukan sebelum membuat laporan kasus baru"
            >
                <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-4 text-[13px] text-[var(--pill-warning-ink)]">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                    <div className="space-y-1">
                        <p className="font-semibold text-foreground">
                            Kelurahan Wilayah Kerja Belum Terpetakan
                        </p>
                        <p className="leading-relaxed">
                            Institusi{' '}
                            <strong>
                                {initialStatus.institutionName ??
                                    'Puskesmas Anda'}
                            </strong>{' '}
                            belum memiliki daftar kelurahan wilayah kerja di
                            master institusi. Mohon hubungi Administrator atau
                            Dinas Kesehatan untuk memetakan kelurahan cakupan
                            Puskesmas Anda terlebih dahulu.
                        </p>
                    </div>
                </div>
            </Panel>
        );
    }

    return (
        <form onSubmit={handleSave} className="space-y-5">
            {(fromGate || !savedComplete) && (
                <div
                    role="status"
                    className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] p-4 text-[13px] text-[var(--pill-warning-ink)] sm:flex-row sm:items-center sm:justify-between"
                >
                    <div className="flex items-start gap-3">
                        <AlertTriangle
                            className="mt-0.5 size-5 shrink-0"
                            aria-hidden
                        />
                        <div className="space-y-1">
                            <p className="font-semibold text-foreground">
                                {fromGate
                                    ? 'Wajib Dilengkapi Sebelum Lapor Kasus Baru'
                                    : 'Data Jumlah RW & RT Wilayah Kerja Belum Lengkap'}
                            </p>
                            <p className="leading-relaxed">
                                Masukkan jumlah RW beserta jumlah RT pada
                                masing-masing RW untuk seluruh kelurahan wilayah
                                kerja{' '}
                                <strong>
                                    {initialStatus.institutionName ??
                                        'Puskesmas Anda'}
                                </strong>
                                . Data ini akan otomatis muncul sebagai pilihan
                                dropdown pada bagian{' '}
                                <em>Domisili &amp; Wilayah Penugasan PE</em>{' '}
                                saat melapor kasus.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {initialStatus.unmatchedNames.length > 0 && (
                <div className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-3.5 text-[12.5px] text-[var(--pill-negative-ink)]">
                    Terdapat nama kelurahan di wilayah kerja Puskesmas yang
                    belum terdaftar pada Master Kelurahan:{' '}
                    <strong>{initialStatus.unmatchedNames.join(', ')}</strong>.
                    Hubungi Dinkes/Admin untuk menyelaraskan nama kelurahan.
                </div>
            )}

            {drafts.map((kel) => {
                const rwCount = kel.rtCounts.length;
                const totalRt = kel.rtCounts.reduce((acc, v) => {
                    const n = parseInt(v, 10);
                    return acc + (Number.isNaN(n) ? 0 : n);
                }, 0);
                const isKelValid =
                    rwCount >= 1 &&
                    kel.rtCounts.every((v) => {
                        const n = parseInt(v, 10);
                        return !Number.isNaN(n) && n >= 1;
                    });

                return (
                    <Panel
                        key={kel.id}
                        padded
                        title={
                            <span className="flex items-center gap-2">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <MapPin className="size-4" aria-hidden />
                                </span>
                                <span>Kelurahan {kel.name}</span>
                                <span className="text-[12px] font-normal text-muted-foreground">
                                    · Kec. {kel.kecamatan}
                                </span>
                            </span>
                        }
                        aside={
                            isKelValid ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--pill-positive-ink)] tabular-nums">
                                    <CheckCircle2 className="size-3.5" />
                                    {rwCount} RW · {totalRt} RT
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--pill-warning-ink)]">
                                    Belum lengkap
                                </span>
                            )
                        }
                    >
                        <div className="space-y-4">
                            <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/40 p-3.5 sm:flex-row sm:items-end sm:justify-between">
                                <div className="w-full sm:max-w-[220px]">
                                    <Label htmlFor={`rw-count-${kel.id}`}>
                                        Jumlah RW di Kel. {kel.name}{' '}
                                        <span className="text-[var(--negative)]">
                                            *
                                        </span>
                                    </Label>
                                    <div className="relative mt-1.5">
                                        <Input
                                            id={`rw-count-${kel.id}`}
                                            inputMode="numeric"
                                            value={kel.rwCountInput}
                                            onChange={(e) =>
                                                handleRwCountChange(
                                                    kel.id,
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Contoh: 8"
                                            className="pr-12 font-mono tabular-nums"
                                        />
                                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] text-muted-foreground">
                                            RW
                                        </span>
                                    </div>
                                </div>

                                {rwCount > 0 && (
                                    <div className="flex flex-wrap items-end gap-2">
                                        <div className="w-36">
                                            <Label
                                                htmlFor={`uniform-rt-${kel.id}`}
                                                className="text-[11.5px] text-muted-foreground"
                                            >
                                                Isi cepat RT seragam
                                            </Label>
                                            <Input
                                                id={`uniform-rt-${kel.id}`}
                                                inputMode="numeric"
                                                value={kel.uniformRt}
                                                onChange={(e) =>
                                                    handleUniformChange(
                                                        kel.id,
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Mis. 5"
                                                className="mt-1 h-9 font-mono text-[12.5px] tabular-nums"
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                applyUniformRt(kel.id)
                                            }
                                            className="h-9 gap-1.5 text-[12px]"
                                        >
                                            <CopyCheck className="size-3.5 text-[var(--accent)]" />
                                            Samakan ke Semua RW
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {rwCount > 0 ? (
                                <div className="space-y-2">
                                    <p className="text-[12px] font-medium text-muted-foreground">
                                        Masukkan jumlah RT untuk masing-masing
                                        RW (RW 001 s/d RW{' '}
                                        {String(rwCount).padStart(3, '0')}):
                                    </p>
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                        {kel.rtCounts.map((rtVal, idx) => {
                                            const rwLabel = String(
                                                idx + 1,
                                            ).padStart(3, '0');
                                            const fieldId = `rt-${kel.id}-${idx}`;
                                            return (
                                                <div
                                                    key={fieldId}
                                                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
                                                >
                                                    <Label
                                                        htmlFor={fieldId}
                                                        className="font-mono text-[11.5px] font-semibold text-foreground tabular-nums"
                                                    >
                                                        RW {rwLabel}
                                                    </Label>
                                                    <div className="relative mt-1">
                                                        <Input
                                                            id={fieldId}
                                                            inputMode="numeric"
                                                            value={rtVal}
                                                            onChange={(e) =>
                                                                handleRtChange(
                                                                    kel.id,
                                                                    idx,
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder="Jml RT"
                                                            className="h-8 pr-9 font-mono text-[13px] tabular-nums"
                                                        />
                                                        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[11px] text-muted-foreground">
                                                            RT
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <p className="text-[12.5px] text-muted-foreground">
                                    Isi angka <strong>Jumlah RW</strong> di atas
                                    untuk memunculkan kolom jumlah RT per RW.
                                </p>
                            )}
                        </div>
                    </Panel>
                );
            })}

            <div className="flex flex-col items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row">
                <p className="text-[12.5px] text-muted-foreground">
                    Perubahan jumlah RW &amp; RT langsung berlaku pada formulir
                    Laporan Kasus Baru dan Edit Laporan untuk kelurahan terkait.
                </p>
                <div className="flex w-full flex-wrap items-center justify-end gap-2.5 sm:w-auto">
                    {savedComplete &&
                        initialStatus.unmatchedNames.length === 0 && (
                            <Button asChild variant="outline">
                                <Link href="/laporan/baru" className="gap-1.5">
                                    <span>Lanjut Lapor Kasus Baru</span>
                                    <ArrowRight className="size-4" />
                                </Link>
                            </Button>
                        )}
                    <Button type="submit" disabled={saving} className="gap-2">
                        {saving ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                <span>Menyimpan…</span>
                            </>
                        ) : (
                            <>
                                <Save className="size-4" />
                                <span>Simpan Jumlah RT &amp; RW</span>
                            </>
                        )}
                    </Button>
                </div>
            </div>
        </form>
    );
}
