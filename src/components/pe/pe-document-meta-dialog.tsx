'use client';

import * as React from 'react';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileEdit } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    savePuskesmasPeDefaultsAction,
    updatePeDocumentMetaAction,
} from '@/app/(dashboard)/pe/actions';
import { SignatureInput } from './signature-input';

export interface PeDocumentMetaValues {
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
    kopLogoDataUrl: string;
    signatureCity: string;
    headTitle: string;
    officerTitle: string;
    officerName: string;
    officerNip: string;
    headOfPuskesmasName: string;
    headOfPuskesmasNip: string;
    headSignatureDataUrl: string;
    officerSignatureDataUrl: string;
}

export interface PeDocumentMetaDialogProps {
    mode?: 'pe' | 'defaults';
    peId?: string;
    institutionId?: string | null;
    initialValues: PeDocumentMetaValues;
    placeholders: {
        kopLine1: string;
        kopLine2: string;
        kopLine3: string;
        kopSub: string;
        signatureCity?: string;
        headTitle?: string;
        officerTitle?: string;
    };
    puskesmasName?: string | null;
    triggerLabel?: string;
    triggerVariant?: 'default' | 'outline' | 'secondary' | 'ghost';
    triggerSize?: 'default' | 'xs' | 'sm' | 'lg';
}

export function PeDocumentMetaDialog({
    mode = 'pe',
    peId,
    institutionId,
    initialValues,
    placeholders,
    puskesmasName,
    triggerLabel = 'Edit Kop & TTD',
    triggerVariant = 'outline',
    triggerSize = 'sm',
}: PeDocumentMetaDialogProps) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [pending, startTransition] = useTransition();

    const [kopLine1, setKopLine1] = useState(initialValues.kopLine1);
    const [kopLine2, setKopLine2] = useState(initialValues.kopLine2);
    const [kopLine3, setKopLine3] = useState(initialValues.kopLine3);
    const [kopSub, setKopSub] = useState(initialValues.kopSub);
    const [kopLogoDataUrl, setKopLogoDataUrl] = useState(
        initialValues.kopLogoDataUrl,
    );
    const [signatureCity, setSignatureCity] = useState(
        initialValues.signatureCity,
    );
    const [headTitle, setHeadTitle] = useState(initialValues.headTitle);
    const [officerTitle, setOfficerTitle] = useState(initialValues.officerTitle);
    const [officerName, setOfficerName] = useState(initialValues.officerName);
    const [officerNip, setOfficerNip] = useState(initialValues.officerNip);
    const [headOfPuskesmasName, setHeadOfPuskesmasName] = useState(
        initialValues.headOfPuskesmasName,
    );
    const [headOfPuskesmasNip, setHeadOfPuskesmasNip] = useState(
        initialValues.headOfPuskesmasNip,
    );
    const [headSignatureDataUrl, setHeadSignatureDataUrl] = useState(
        initialValues.headSignatureDataUrl,
    );
    const [officerSignatureDataUrl, setOfficerSignatureDataUrl] = useState(
        initialValues.officerSignatureDataUrl,
    );
    const [saveAsDefault, setSaveAsDefault] = useState(false);

    const fieldKey = peId ?? institutionId ?? 'global';
    const isDefaultsMode = mode === 'defaults';

    function handleOpenChange(next: boolean) {
        if (next) {
            setKopLine1(initialValues.kopLine1);
            setKopLine2(initialValues.kopLine2);
            setKopLine3(initialValues.kopLine3);
            setKopSub(initialValues.kopSub);
            setKopLogoDataUrl(initialValues.kopLogoDataUrl);
            setSignatureCity(initialValues.signatureCity);
            setHeadTitle(initialValues.headTitle);
            setOfficerTitle(initialValues.officerTitle);
            setOfficerName(initialValues.officerName);
            setOfficerNip(initialValues.officerNip);
            setHeadOfPuskesmasName(initialValues.headOfPuskesmasName);
            setHeadOfPuskesmasNip(initialValues.headOfPuskesmasNip);
            setHeadSignatureDataUrl(initialValues.headSignatureDataUrl);
            setOfficerSignatureDataUrl(initialValues.officerSignatureDataUrl);
            setSaveAsDefault(false);
        }
        setOpen(next);
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!isDefaultsMode && officerName.trim().length < 2) {
            toast.error('Nama petugas PE minimal 2 karakter.');
            return;
        }
        startTransition(async () => {
            const sharedPayload = {
                kopLine1,
                kopLine2,
                kopLine3,
                kopSub,
                kopLogoDataUrl,
                signatureCity,
                headTitle,
                officerTitle,
                officerName,
                officerNip,
                headOfPuskesmasName,
                headOfPuskesmasNip,
                headSignatureDataUrl,
                officerSignatureDataUrl,
            };

            const res = isDefaultsMode
                ? await savePuskesmasPeDefaultsAction({
                      ...sharedPayload,
                      institutionId: institutionId ?? null,
                  })
                : await updatePeDocumentMetaAction(peId ?? '', {
                      ...sharedPayload,
                      saveAsDefault,
                  });

            if (!res.ok) {
                toast.error(
                    res.error ?? 'Gagal memperbarui kop surat dan TTD PE.',
                );
                return;
            }
            toast.success(
                isDefaultsMode || saveAsDefault
                    ? 'Pengaturan kop surat & TTD default berhasil disimpan.'
                    : 'Kop surat dan tanda tangan hasil PE diperbarui.',
            );
            setOpen(false);
            router.refresh();
        });
    }

    const previewLine1 = kopLine1.trim() || placeholders.kopLine1;
    const previewLine2 = kopLine2.trim() || placeholders.kopLine2;
    const previewLine3 = kopLine3.trim() || placeholders.kopLine3;
    const previewSub = kopSub.trim() || placeholders.kopSub;
    const previewCity =
        signatureCity.trim() || placeholders.signatureCity || 'Setempat';
    const previewHeadTitle =
        headTitle.trim() ||
        placeholders.headTitle ||
        `Kepala ${previewLine3}`;
    const previewOfficerTitle =
        officerTitle.trim() ||
        placeholders.officerTitle ||
        'Pengelola Program Surveilans / DBD';

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button type="button" variant={triggerVariant} size={triggerSize}>
                    <FileEdit className="size-3.5" aria-hidden />
                    {triggerLabel}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>
                        {isDefaultsMode
                            ? `Atur Default Kop Surat & TTD (${puskesmasName ?? 'Wilayah'})`
                            : 'Edit Kop Surat & Tanda Tangan PE'}
                    </DialogTitle>
                    <DialogDescription>
                        {isDefaultsMode
                            ? 'Pengaturan ini dipakai otomatis pada template blanko PDF/Excel offline, form PE baru, dan hasil PE berikutnya.'
                            : 'Ubah kop surat resmi PDF, logo instansi, kota TTD, jabatan, NIP, serta gambar/goresan tanda tangan pada hasil PE ini.'}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Pratinjau Kop Surat */}
                    <div className="rounded-[var(--radius-control)] border border-slate-200 bg-white px-4 py-3 text-slate-900">
                        <div className="flex items-center gap-3">
                            {kopLogoDataUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={kopLogoDataUrl}
                                    alt="Logo Kop"
                                    className="size-12 shrink-0 object-contain"
                                />
                            )}
                            <div className="flex-1 text-center">
                                <p className="text-[11px] font-bold tracking-wide uppercase">
                                    {previewLine1}
                                </p>
                                <p className="text-[11.5px] font-bold tracking-wide uppercase">
                                    {previewLine2}
                                </p>
                                <p className="text-[12.5px] font-bold tracking-wide uppercase">
                                    {previewLine3}
                                </p>
                                <p className="mt-0.5 text-[10px] text-slate-600">
                                    {previewSub}
                                </p>
                            </div>
                            {kopLogoDataUrl && <div className="size-12 shrink-0" />}
                        </div>
                        <div className="mt-2 border-b-2 border-slate-900" />
                        <div className="mt-[2px] border-b border-slate-900" />
                    </div>

                    {/* Bagian Kop Surat */}
                    <div className="space-y-3">
                        <h4 className="text-[12px] font-semibold tracking-tight text-foreground">
                            Kop Surat Dokumen PDF &amp; Excel Offline
                        </h4>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor={`kop1-${fieldKey}`}>
                                    Baris 1 (Instansi Pemerintah)
                                </Label>
                                <Input
                                    id={`kop1-${fieldKey}`}
                                    value={kopLine1}
                                    onChange={(e) => setKopLine1(e.target.value)}
                                    placeholder={placeholders.kopLine1}
                                    maxLength={160}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`kop2-${fieldKey}`}>
                                    Baris 2 (Dinas / Instansi)
                                </Label>
                                <Input
                                    id={`kop2-${fieldKey}`}
                                    value={kopLine2}
                                    onChange={(e) => setKopLine2(e.target.value)}
                                    placeholder={placeholders.kopLine2}
                                    maxLength={160}
                                />
                            </div>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor={`kop3-${fieldKey}`}>
                                    Baris 3 (Nama UPTD / Puskesmas)
                                </Label>
                                <Input
                                    id={`kop3-${fieldKey}`}
                                    value={kopLine3}
                                    onChange={(e) => setKopLine3(e.target.value)}
                                    placeholder={placeholders.kopLine3}
                                    maxLength={160}
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`sigCity-${fieldKey}`}>
                                    Kota / Tempat Tanggal TTD
                                </Label>
                                <Input
                                    id={`sigCity-${fieldKey}`}
                                    value={signatureCity}
                                    onChange={(e) =>
                                        setSignatureCity(e.target.value)
                                    }
                                    placeholder={
                                        placeholders.signatureCity ?? 'Setempat'
                                    }
                                    maxLength={80}
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor={`kopSub-${fieldKey}`}>
                                Baris 4 (Alamat / Telepon / Email / Sub-judul)
                            </Label>
                            <Input
                                id={`kopSub-${fieldKey}`}
                                value={kopSub}
                                onChange={(e) => setKopSub(e.target.value)}
                                placeholder={placeholders.kopSub}
                                maxLength={240}
                            />
                        </div>
                        <SignatureInput
                            id={`kopLogo-${fieldKey}`}
                            label="Logo Kop Surat (Opsional)"
                            value={kopLogoDataUrl}
                            onChange={setKopLogoDataUrl}
                            allowDraw={false}
                            maxWidth={200}
                            maxHeight={200}
                            hint="PNG/JPG transparan, tampil di sisi kiri kop PDF"
                        />
                    </div>

                    {/* Bagian Penandatangan & TTD */}
                    <div className="space-y-3 border-t border-[var(--rule)] pt-3">
                        <h4 className="text-[12px] font-semibold tracking-tight text-foreground">
                            Blok Tanda Tangan (TTD) &amp; Pengesahan
                        </h4>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {/* Kolom Kiri: Kepala Puskesmas */}
                            <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                                <p className="text-[11.5px] font-semibold text-foreground">
                                    Penandatangan 1 (Kepala Puskesmas)
                                </p>
                                <div className="space-y-1">
                                    <Label htmlFor={`headTitle-${fieldKey}`}>
                                        Jabatan pada Blok TTD
                                    </Label>
                                    <Input
                                        id={`headTitle-${fieldKey}`}
                                        value={headTitle}
                                        onChange={(e) =>
                                            setHeadTitle(e.target.value)
                                        }
                                        placeholder={`Kepala ${previewLine3}`}
                                        maxLength={120}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor={`headName-${fieldKey}`}>
                                        Nama Kepala Puskesmas
                                    </Label>
                                    <Input
                                        id={`headName-${fieldKey}`}
                                        value={headOfPuskesmasName}
                                        onChange={(e) =>
                                            setHeadOfPuskesmasName(
                                                e.target.value,
                                            )
                                        }
                                        placeholder="dr. Siti Aminah, M.Kes"
                                        maxLength={120}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor={`headNip-${fieldKey}`}>
                                        NIP Kepala Puskesmas
                                    </Label>
                                    <Input
                                        id={`headNip-${fieldKey}`}
                                        value={headOfPuskesmasNip}
                                        onChange={(e) =>
                                            setHeadOfPuskesmasNip(
                                                e.target.value,
                                            )
                                        }
                                        placeholder="19780101 200501 2 002"
                                        maxLength={40}
                                    />
                                </div>
                                <SignatureInput
                                    id={`headSig-${fieldKey}`}
                                    label="Gambar / Goresan TTD Kepala"
                                    value={headSignatureDataUrl}
                                    onChange={setHeadSignatureDataUrl}
                                    allowDraw
                                    maxWidth={360}
                                    maxHeight={140}
                                />
                            </div>

                            {/* Kolom Kanan: Petugas PE */}
                            <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                                <p className="text-[11.5px] font-semibold text-foreground">
                                    Penandatangan 2 (Petugas PE)
                                </p>
                                <div className="space-y-1">
                                    <Label htmlFor={`officerTitle-${fieldKey}`}>
                                        Jabatan pada Blok TTD
                                    </Label>
                                    <Input
                                        id={`officerTitle-${fieldKey}`}
                                        value={officerTitle}
                                        onChange={(e) =>
                                            setOfficerTitle(e.target.value)
                                        }
                                        placeholder="Pengelola Program Surveilans / DBD"
                                        maxLength={120}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor={`officerName-${fieldKey}`}>
                                        Nama Petugas PE{' '}
                                        {isDefaultsMode ? '(Opsional)' : '*'}
                                    </Label>
                                    <Input
                                        id={`officerName-${fieldKey}`}
                                        value={officerName}
                                        onChange={(e) =>
                                            setOfficerName(e.target.value)
                                        }
                                        placeholder="Nama lengkap petugas"
                                        maxLength={120}
                                        required={!isDefaultsMode}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor={`officerNip-${fieldKey}`}>
                                        NIP Petugas PE
                                    </Label>
                                    <Input
                                        id={`officerNip-${fieldKey}`}
                                        value={officerNip}
                                        onChange={(e) =>
                                            setOfficerNip(e.target.value)
                                        }
                                        placeholder="19850101 201001 1 001"
                                        maxLength={40}
                                    />
                                </div>
                                <SignatureInput
                                    id={`officerSig-${fieldKey}`}
                                    label="Gambar / Goresan TTD Petugas"
                                    value={officerSignatureDataUrl}
                                    onChange={setOfficerSignatureDataUrl}
                                    allowDraw
                                    maxWidth={360}
                                    maxHeight={140}
                                />
                            </div>
                        </div>

                        {/* Pratinjau Mini Blok TTD */}
                        <div className="grid grid-cols-2 gap-4 rounded-[var(--radius-control)] border border-slate-200 bg-white px-4 py-3 text-center text-[11px] text-slate-900">
                            <div className="flex flex-col items-center">
                                <p>Mengetahui,</p>
                                <p>{previewHeadTitle}</p>
                                <div className="my-1 flex h-10 items-center justify-center">
                                    {headSignatureDataUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={headSignatureDataUrl}
                                            alt="Pratinjau TTD Kepala"
                                            className="max-h-10 max-w-[120px] object-contain"
                                        />
                                    )}
                                </div>
                                <p className="font-bold underline">
                                    {headOfPuskesmasName.trim() ||
                                        '( ___________________ )'}
                                </p>
                                <p className="text-[10px] text-slate-600">
                                    NIP.{' '}
                                    {headOfPuskesmasNip.trim() ||
                                        '......................'}
                                </p>
                            </div>
                            <div className="flex flex-col items-center">
                                <p>{previewCity}, ...</p>
                                <p>{previewOfficerTitle}</p>
                                <div className="my-1 flex h-10 items-center justify-center">
                                    {officerSignatureDataUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={officerSignatureDataUrl}
                                            alt="Pratinjau TTD Petugas"
                                            className="max-h-10 max-w-[120px] object-contain"
                                        />
                                    )}
                                </div>
                                <p className="font-bold underline">
                                    {officerName.trim() ||
                                        '( ___________________ )'}
                                </p>
                                <p className="text-[10px] text-slate-600">
                                    NIP.{' '}
                                    {officerNip.trim() ||
                                        '......................'}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Simpan sebagai default Puskesmas (hanya di mode pe) */}
                    {!isDefaultsMode && (
                        <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-3">
                            <Checkbox
                                id={`saveDefault-${fieldKey}`}
                                checked={saveAsDefault}
                                onCheckedChange={(checked) =>
                                    setSaveAsDefault(Boolean(checked))
                                }
                                className="mt-0.5"
                            />
                            <div className="space-y-0.5 leading-snug">
                                <Label
                                    htmlFor={`saveDefault-${fieldKey}`}
                                    className="cursor-pointer text-[12.5px] font-medium"
                                >
                                    Simpan sebagai default{' '}
                                    {puskesmasName ?? 'Puskesmas'}
                                </Label>
                                <p className="text-[11px] text-muted-foreground">
                                    Kop surat, logo, TTD, dan NIP penandatangan
                                    akan otomatis dipakai untuk format offline
                                    maupun PE berikutnya.
                                </p>
                            </div>
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setOpen(false)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={pending}>
                            {pending ? 'Menyimpan...' : 'Simpan Perubahan'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
