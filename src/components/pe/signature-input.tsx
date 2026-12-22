'use client';

import { Eraser, PenTool, Trash2, Upload } from 'lucide-react';
import type * as React from 'react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PE_IMAGE_MAX_LENGTH } from '@/lib/domain/form-contracts';

const MAX_FILE_BYTES = 3 * 1024 * 1024;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () =>
                reject(new Error('Format gambar tidak didukung browser.'));
            img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
    });
}

async function resizeFileToDataUrl(
    file: File,
    maxWidth: number,
    maxHeight: number,
    maxLength: number = PE_IMAGE_MAX_LENGTH,
): Promise<string> {
    if (!file.type.startsWith('image/')) {
        throw new Error('Silakan pilih file gambar (PNG, JPG, WEBP).');
    }
    if (file.size > MAX_FILE_BYTES) {
        throw new Error('Ukuran file gambar maksimal 3 MB.');
    }

    const img = await loadImageFromFile(file);
    const scale = Math.min(
        1,
        maxWidth / Math.max(1, img.naturalWidth || maxWidth),
        maxHeight / Math.max(1, img.naturalHeight || maxHeight),
    );
    const targetW = Math.max(
        1,
        Math.round((img.naturalWidth || maxWidth) * scale),
    );
    const targetH = Math.max(
        1,
        Math.round((img.naturalHeight || maxHeight) * scale),
    );

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas browser tidak tersedia.');
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > maxLength) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
    if (dataUrl.length > maxLength) {
        throw new Error(
            'Hasil kompresi gambar masih terlalu besar. Gunakan gambar beresolusi lebih kecil.',
        );
    }
    return dataUrl;
}

export interface SignatureInputProps {
    id: string;
    label: string;
    value: string;
    onChange: (next: string) => void;
    allowDraw?: boolean;
    maxWidth?: number;
    maxHeight?: number;
    maxLength?: number;
    widePreview?: boolean;
    hint?: string;
}

export function SignatureInput({
    id,
    label,
    value,
    onChange,
    allowDraw = true,
    maxWidth = 360,
    maxHeight = 140,
    maxLength = PE_IMAGE_MAX_LENGTH,
    widePreview = false,
    hint,
}: SignatureInputProps) {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const drawingRef = useRef(false);
    const [drawOpen, setDrawOpen] = useState(false);
    const [hasInk, setHasInk] = useState(false);

    async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const dataUrl = await resizeFileToDataUrl(
                file,
                maxWidth,
                maxHeight,
                maxLength,
            );
            onChange(dataUrl);
            setDrawOpen(false);
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : 'Gagal memproses gambar.',
            );
        }
    }

    function getCanvasPoint(
        canvas: HTMLCanvasElement,
        e: React.PointerEvent<HTMLCanvasElement>,
    ) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    }

    function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.setPointerCapture(e.pointerId);
        const pt = getCanvasPoint(canvas, e);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        drawingRef.current = true;
        setHasInk(true);
    }

    function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
        if (!drawingRef.current) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const pt = getCanvasPoint(canvas, e);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
    }

    function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        const canvas = canvasRef.current;
        if (canvas?.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
    }

    function clearCanvas() {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setHasInk(false);
    }

    function applyCanvas() {
        const canvas = canvasRef.current;
        if (!canvas || !hasInk) {
            toast.error('Silakan goreskan tanda tangan terlebih dahulu.');
            return;
        }
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > maxLength) {
            toast.error('Gambar TTD terlalu besar.');
            return;
        }
        onChange(dataUrl);
        setDrawOpen(false);
        setHasInk(false);
    }

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <Label htmlFor={id} className="text-[12px]">
                    {label}
                </Label>
                {hint && (
                    <span className="text-[10.5px] text-muted-foreground">
                        {hint}
                    </span>
                )}
            </div>

            <input
                ref={fileInputRef}
                id={id}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={handleFileChange}
            />

            {value && !drawOpen && (
                <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-slate-200 bg-white px-2.5 py-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={value}
                        alt={label}
                        className={
                            widePreview
                                ? 'max-h-24 w-full flex-1 object-contain'
                                : 'h-12 max-w-[160px] object-contain'
                        }
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => onChange('')}
                        className="text-destructive hover:text-destructive"
                    >
                        <Trash2 className="size-3.5" aria-hidden />
                        Hapus
                    </Button>
                </div>
            )}

            {drawOpen && allowDraw && (
                <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-white p-2">
                    <canvas
                        ref={canvasRef}
                        width={360}
                        height={130}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        className="h-28 w-full cursor-crosshair touch-none rounded border border-dashed border-slate-300 bg-slate-50/40"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={clearCanvas}
                        >
                            <Eraser className="size-3.5" aria-hidden />
                            Bersihkan
                        </Button>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => {
                                    setDrawOpen(false);
                                    setHasInk(false);
                                }}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                size="xs"
                                onClick={applyCanvas}
                            >
                                Pakai TTD
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {!drawOpen && (
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <Upload className="size-3.5" aria-hidden />
                        {value ? 'Ganti Gambar' : 'Upload Gambar'}
                    </Button>
                    {allowDraw && (
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                                setHasInk(false);
                                setDrawOpen(true);
                            }}
                        >
                            <PenTool className="size-3.5" aria-hidden />
                            Gambar TTD
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
