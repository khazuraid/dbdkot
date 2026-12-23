'use client';

import { Bug, CheckCircle2, ImageUp, ShieldAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    classifyVenomousAnimal,
    type ColorHint,
    type HabitatHint,
    inferDominantColorHint,
    type PatternHint,
    type SyndromeHint,
} from '@/lib/ai/venomous-classifier';

/**
 * 100% browser-side Canvas + Bayesian venomous animal identifier for PAGHBTB.
 */
export function VenomousIdentifier({
    onSelect,
}: {
    onSelect: (result: {
        agentType: string;
        agentDetail: string;
        envenomationHint?: string;
    }) => void;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const [color, setColor] = useState<ColorHint>('BROWN_TAN');
    const [pattern, setPattern] = useState<PatternHint>('UNKNOWN');
    const [habitat, setHabitat] = useState<HabitatHint>('HOUSE_YARD');
    const [syndrome, setSyndrome] = useState<SyndromeHint>('LOCAL_CYTOTOXIC');
    const [photoInfo, setPhotoInfo] = useState<string | null>(null);

    const analysis = useMemo(
        () =>
            classifyVenomousAnimal({
                dominantColor: color,
                pattern,
                habitat,
                syndrome,
            }),
        [color, pattern, habitat, syndrome],
    );

    const analyzePhoto = async (file: File) => {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = url;
            });
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 64, 64);
            const { data } = ctx.getImageData(0, 0, 64, 64);
            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let darkPx = 0;
            let brightPx = 0;
            const total = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
                sumR += data[i];
                sumG += data[i + 1];
                sumB += data[i + 2];
                const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                if (lum < 70) darkPx++;
                else if (lum > 185) brightPx++;
            }
            const hasHighContrast = darkPx / total > 0.2 && brightPx / total > 0.2;
            const inferred = inferDominantColorHint(
                sumR / total,
                sumG / total,
                sumB / total,
                hasHighContrast,
            );
            setColor(inferred);
            setPhotoInfo(`Warna dominan terdeteksi: ${inferred}${hasHighContrast ? ' (kontras belang tinggi)' : ''}`);
        } finally {
            URL.revokeObjectURL(url);
        }
    };

    return (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-3.5 text-[12.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                    <Bug className="size-4 text-[var(--accent)]" />
                    Asisten Identifikasi Hewan Berbisa (100% Lokal di Browser)
                </p>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void analyzePhoto(f);
                        e.target.value = '';
                    }}
                />
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileRef.current?.click()}
                >
                    <ImageUp className="mr-1.5 size-3.5" />
                    Analisis Foto
                </Button>
            </div>

            {photoInfo && (
                <p className="text-[11.5px] font-medium text-[var(--accent)]">
                    {photoInfo}
                </p>
            )}

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                <select
                    value={color}
                    onChange={(e) => setColor(e.target.value as ColorHint)}
                    className="h-9 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-[12px]"
                >
                    <option value="GREEN">Hijau</option>
                    <option value="BROWN_TAN">Cokelat / Tanah</option>
                    <option value="BLACK">Hitam Gelap</option>
                    <option value="BANDED_BLACK_WHITE">Belang Hitam-Putih</option>
                    <option value="YELLOW_ORANGE">Kuning / Oranye</option>
                    <option value="OTHER">Lainnya</option>
                </select>
                <select
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value as PatternHint)}
                    className="h-9 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-[12px]"
                >
                    <option value="UNKNOWN">Corak: Tidak yakin</option>
                    <option value="SOLID">Polos</option>
                    <option value="STRIPED">Belang / Garis</option>
                    <option value="DIAMOND_BLOTCH">Segitiga / Berlian</option>
                    <option value="SPOTTED">Bintik</option>
                </select>
                <select
                    value={habitat}
                    onChange={(e) => setHabitat(e.target.value as HabitatHint)}
                    className="h-9 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-[12px]"
                >
                    <option value="HOUSE_YARD">Rumah / Pekarangan</option>
                    <option value="RICEFIELD_BUSH">Sawah / Semak</option>
                    <option value="TREE_BUSH">Pohon / Ranting</option>
                    <option value="WATER_EDGE">Tepi Air / Selokan</option>
                    <option value="UNKNOWN">Habitat: Tidak yakin</option>
                </select>
                <select
                    value={syndrome}
                    onChange={(e) => setSyndrome(e.target.value as SyndromeHint)}
                    className="h-9 rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-2.5 text-[12px]"
                >
                    <option value="LOCAL_CYTOTOXIC">Gejala: Nyeri/Bengkak Lokal</option>
                    <option value="HEMOTOXIC">Gejala: Perdarahan / Hemotoksik</option>
                    <option value="NEUROTOXIC">Gejala: Ptosis / Neurotoksik</option>
                    <option value="NONE">Belum ada gejala berat</option>
                </select>
            </div>

            <div className="space-y-2">
                {analysis.candidates.map((c, idx) => (
                    <div
                        key={c.species}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-2.5"
                    >
                        <div className="min-w-0 space-y-0.5">
                            <p className="font-medium text-[var(--text)]">
                                #{idx + 1} {c.commonNameId}{' '}
                                <span className="italic text-[var(--muted)]">
                                    ({c.species})
                                </span>{' '}
                                <span className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                                    {c.probabilityPercent}%
                                </span>
                                {c.sabuBiosaveCovered && (
                                    <span className="ml-1.5 rounded-full bg-[#ecfdf5] px-1.5 py-0.5 text-[10px] font-medium text-[#065f46]">
                                        SABU Biosave ✓
                                    </span>
                                )}
                            </p>
                            <p className="text-[11.5px] text-[var(--muted)]">
                                {c.firstAid}
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                                onSelect({
                                    agentType: c.agentType,
                                    agentDetail: `${c.commonNameId} (${c.species})`,
                                    envenomationHint:
                                        syndrome === 'NEUROTOXIC' || syndrome === 'HEMOTOXIC'
                                            ? 'SISTEMIK'
                                            : undefined,
                                })
                            }
                            className="shrink-0 gap-1"
                        >
                            <CheckCircle2 className="size-3.5" />
                            Isi ke Form
                        </Button>
                    </div>
                ))}
            </div>

            <p className="flex items-start gap-1.5 rounded-[var(--radius-sm)] border border-[#fde68a] bg-[#fffbeb] p-2 text-[11px] text-[#92400e]">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                {analysis.disclaimer}
            </p>
        </div>
    );
}
