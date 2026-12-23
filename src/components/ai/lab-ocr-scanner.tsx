'use client';

import {
    AlertTriangle,
    CheckCircle2,
    Loader2,
    ScanLine,
    Wand2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { evaluateInputErrors } from '@/lib/ai/input-error-guard';
import {
    parseIndonesianLabText,
    type ParsedLabOcrResult,
} from '@/lib/ai/lab-ocr-parser';
import type { InputErrorFinding } from '@/lib/ai/types';

async function preprocessImageToBlob(file: File): Promise<Blob> {
    const imgUrl = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = imgUrl;
        });

        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        // Grayscale + mild contrast boost for sharper lab print OCR
        for (let i = 0; i < d.length; i += 4) {
            const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
            d[i] = boosted;
            d[i + 1] = boosted;
            d[i + 2] = boosted;
        }
        ctx.putImageData(imgData, 0, 0);

        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
                (blob) => (blob ? resolve(blob) : reject(new Error('Canvas blob failed'))),
                'image/png',
            );
        });
    } finally {
        URL.revokeObjectURL(imgUrl);
    }
}

/**
 * 100% browser-side Lab / KDRS OCR Scanner using lazy-loaded `tesseract.js` WASM
 * with local `/ai/tesseract` and `/ai/tessdata` assets (0 external network requests).
 * ALL extracted values are validated through `input-error-guard.ts` before applying!
 */
export function LabOcrScanner({
    module,
    onApply,
}: {
    module: 'DBD' | 'LEPTO';
    onApply: (data: ParsedLabOcrResult) => void;
}) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [scanning, setScanning] = useState(false);
    const [parsed, setParsed] = useState<ParsedLabOcrResult | null>(null);
    const [guardFindings, setGuardFindings] = useState<InputErrorFinding[]>([]);

    const runScan = async (file: File) => {
        setScanning(true);
        setParsed(null);
        setGuardFindings([]);
        try {
            const preprocessed = await preprocessImageToBlob(file);
            // Strictly dynamic import so tesseract.js never enters initial page/server bundles
            const { createWorker } = await import('tesseract.js');
            const worker = await createWorker(['ind', 'eng'], 1, {
                workerPath: '/ai/tesseract/worker.min.js',
                corePath: '/ai/tesseract',
                langPath: '/ai/tessdata',
                cacheMethod: 'none',
            });
            try {
                const { data } = await worker.recognize(preprocessed);
                const result = parseIndonesianLabText(data.text);
                const errors = evaluateInputErrors({
                    module,
                    values: {
                        patientNik: result.nik ?? undefined,
                        patientName: result.patientName ?? undefined,
                        plateletCount: result.plateletCount ?? undefined,
                        hematocrit: result.hematocrit ?? undefined,
                        labPlateletMin:
                            result.plateletCount !== null
                                ? String(result.plateletCount)
                                : undefined,
                        labLeukocyte:
                            result.leukocyte !== null
                                ? String(result.leukocyte)
                                : undefined,
                    },
                });
                setParsed(result);
                setGuardFindings(errors);
                toast.success(
                    `OCR lokal selesai (keyakinan ${result.confidenceScore}%).`,
                );
            } finally {
                await worker.terminate();
            }
        } catch {
            toast.error(
                'Gagal menjalankan OCR lokal. Pastikan foto jelas & aset tessdata lokal tersedia.',
            );
        } finally {
            setScanning(false);
        }
    };

    const applyAutoFix = (field: string, value: unknown) => {
        if (!parsed) return;
        const next: ParsedLabOcrResult = { ...parsed };
        if (field === 'plateletCount' || field === 'labPlateletMin') {
            next.plateletCount = Number(value);
        } else if (field === 'hematocrit') {
            next.hematocrit = Number(value);
        }
        const recheck = evaluateInputErrors({
            module,
            values: {
                patientNik: next.nik ?? undefined,
                patientName: next.patientName ?? undefined,
                plateletCount: next.plateletCount ?? undefined,
                hematocrit: next.hematocrit ?? undefined,
                labPlateletMin:
                    next.plateletCount !== null
                        ? String(next.plateletCount)
                        : undefined,
                labLeukocyte:
                    next.leukocyte !== null
                        ? String(next.leukocyte)
                        : undefined,
            },
        });
        setParsed(next);
        setGuardFindings(recheck);
    };

    const hasCritical = guardFindings.some(
        (f) => f.severity === 'CRITICAL_ERROR',
    );

    return (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-3.5 text-[12.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                        <ScanLine className="size-4 text-[var(--accent)]" />
                        AI OCR Scan Hasil Lab / Form KDRS (100% Lokal di Browser)
                    </p>
                    <p className="text-[11.5px] text-[var(--muted)]">
                        Diproses di perangkat Anda tanpa mengunggah foto ke AI
                        eksternal (0 MB beban server).
                    </p>
                </div>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void runScan(f);
                        e.target.value = '';
                    }}
                />
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={scanning}
                    onClick={() => fileInputRef.current?.click()}
                >
                    {scanning ? (
                        <>
                            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            Memindai OCR…
                        </>
                    ) : (
                        <>
                            <ScanLine className="mr-1.5 size-3.5" />
                            Scan Foto Hasil Lab
                        </>
                    )}
                </Button>
            </div>

            {parsed && (
                <div className="space-y-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-3">
                    <div className="flex flex-wrap items-center gap-3 text-[12px]">
                        <span>
                            <strong>NIK:</strong> {parsed.nik ?? '-'}
                        </span>
                        <span>
                            <strong>Nama:</strong> {parsed.patientName ?? '-'}
                        </span>
                        <span>
                            <strong>Tgl:</strong> {parsed.testDateIso ?? '-'}
                        </span>
                        <span>
                            <strong>Trombosit:</strong>{' '}
                            {parsed.plateletCount !== null
                                ? parsed.plateletCount.toLocaleString('id-ID')
                                : '-'}
                        </span>
                        <span>
                            <strong>Hematokrit:</strong>{' '}
                            {parsed.hematocrit !== null
                                ? `${parsed.hematocrit}%`
                                : '-'}
                        </span>
                        {parsed.ns1Result && (
                            <span>
                                <strong>NS1:</strong> {parsed.ns1Result}
                            </span>
                        )}
                        {parsed.rdtLeptoResult && (
                            <span>
                                <strong>RDT Lepto:</strong>{' '}
                                {parsed.rdtLeptoResult}
                            </span>
                        )}
                    </div>

                    {guardFindings.length > 0 && (
                        <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[#fecdd3] bg-[#fff1f2] p-2.5 text-[11.5px] text-[#9f1239]">
                            <p className="flex items-center gap-1 font-semibold">
                                <AlertTriangle className="size-3.5" />
                                Gerbang Validasi Pasca-OCR mendeteksi potensi
                                salah baca angka:
                            </p>
                            {guardFindings.map((f, i) => (
                                <div
                                    key={i}
                                    className="flex flex-wrap items-center justify-between gap-2"
                                >
                                    <span>• {f.message}</span>
                                    {f.autoFix && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                applyAutoFix(
                                                    f.autoFix!.field,
                                                    f.autoFix!.value,
                                                )
                                            }
                                            className="h-7 gap-1 bg-white px-2 text-[11px]"
                                        >
                                            <Wand2 className="size-3" />
                                            {f.autoFix.label}
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="flex justify-end">
                        <Button
                            type="button"
                            size="sm"
                            disabled={hasCritical}
                            onClick={() => {
                                onApply(parsed);
                                setParsed(null);
                                toast.success('Hasil OCR diterapkan ke formulir.');
                            }}
                        >
                            <CheckCircle2 className="mr-1.5 size-3.5" />
                            Terapkan ke Formulir
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
