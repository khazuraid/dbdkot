'use client';

import * as React from 'react';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlignCenter,
    AlignLeft,
    CheckCircle2,
    FileDown,
    FileSpreadsheet,
    FileText,
    RotateCcw,
    Save,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/shell/page';
import {
    DEFAULT_CAMAT_DUKUNGAN_BODY,
    DEFAULT_CAMAT_DUKUNGAN_TITLE,
    DEFAULT_CAMAT_KEPADA,
    DEFAULT_CAMAT_LAMPIRAN,
    DEFAULT_CAMAT_NOMOR,
    DEFAULT_CAMAT_PEMBUKA,
    DEFAULT_CAMAT_PENUTUP,
    DEFAULT_CAMAT_PERIHAL,
    DEFAULT_CAMAT_SALAM,
    DEFAULT_CAMAT_SIFAT,
    DEFAULT_KADINKES_KEPADA,
    DEFAULT_KADINKES_LAMPIRAN,
    DEFAULT_KADINKES_NOMOR,
    DEFAULT_KADINKES_PEMBUKA,
    DEFAULT_KADINKES_PENUTUP,
    DEFAULT_KADINKES_PERIHAL,
    DEFAULT_KADINKES_SALAM,
    DEFAULT_KADINKES_SIFAT,
    DEFAULT_KADINKES_TL_TITLE,
    DEFAULT_PE_FOOTER_TEXT,
    DEFAULT_PE_HEAD_PREFIX,
    DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
    PE_LETTER_VARIABLES,
    interpolatePeLetterTemplate,
    type PeKopAlign,
    type PeKopBorderStyle,
    type PeKopFontScale,
} from '@/lib/domain/form-contracts';
import {
    savePuskesmasPeDefaultsAction,
    updatePeDocumentMetaAction,
} from '@/app/(dashboard)/pe/actions';
import { SignatureInput } from './signature-input';

export interface PeLetterEditorValues {
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
    kopLogoDataUrl: string;
    kopLogoRightDataUrl: string;
    kopAlign: PeKopAlign;
    kopBorderStyle: PeKopBorderStyle;
    kopFontScale: PeKopFontScale;
    footerText: string;
    signatureCity: string;
    letterDateText: string;
    headPrefix: string;
    headTitle: string;
    officerTitle: string;
    lampiranOfficerTitle: string;
    officerName: string;
    officerNip: string;
    headOfPuskesmasName: string;
    headOfPuskesmasNip: string;
    headSignatureDataUrl: string;
    officerSignatureDataUrl: string;
    kadinkesNomor: string;
    kadinkesLampiran: string;
    kadinkesSifat: string;
    kadinkesPerihal: string;
    kadinkesKepada: string;
    kadinkesSalam: string;
    kadinkesPembuka: string;
    kadinkesTindakLanjutTitle: string;
    kadinkesTindakLanjutBody: string;
    kadinkesPenutup: string;
    kadinkesTembusan: string;
    camatNomor: string;
    camatSifat: string;
    camatLampiran: string;
    camatPerihal: string;
    camatKepada: string;
    camatSalam: string;
    camatPembuka: string;
    camatDukunganTitle: string;
    camatDukunganBody: string;
    camatPenutup: string;
    camatTembusan: string;
}

export interface PeLetterPreviewContext {
    nomor_laporan: string;
    faskes: string;
    nama_pasien: string;
    umur: string | number;
    alamat: string;
    kelurahan: string;
    kecamatan: string;
    kota: string;
    puskesmas: string;
    tanggal_pe: string;
    abj: string;
    hi: string;
    ci: string;
    bi: string;
    status_risiko: string;
    recommendation?: string;
}

export interface PeLetterEditorProps {
    mode: 'defaults' | 'pe';
    peId?: string;
    reportRSId?: string;
    institutionId?: string | null;
    puskesmasName?: string | null;
    puskesmasOptions?: Array<{ id: string; name: string }>;
    canSwitchInstitution?: boolean;
    initialValues: PeLetterEditorValues;
    placeholders: {
        kopLine1: string;
        kopLine2: string;
        kopLine3: string;
        kopSub: string;
        signatureCity: string;
        headTitle: string;
        officerTitle: string;
    };
    previewContext: PeLetterPreviewContext;
}

type EditorTab = 'kop' | 'ttd' | 'kadinkes' | 'camat';
type PreviewTab = 'kop' | 'kadinkes' | 'camat';
type TextFieldKey = {
    [K in keyof PeLetterEditorValues]: PeLetterEditorValues[K] extends string
        ? K
        : never;
}[keyof PeLetterEditorValues];

export function PeLetterEditor({
    mode,
    peId,
    institutionId,
    puskesmasName,
    puskesmasOptions = [],
    canSwitchInstitution = false,
    initialValues,
    placeholders,
    previewContext,
}: PeLetterEditorProps) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [values, setValues] = useState<PeLetterEditorValues>(initialValues);
    const [saveAsDefault, setSaveAsDefault] = useState(false);
    const [editorTab, setEditorTab] = useState<EditorTab>('kop');
    const [previewTab, setPreviewTab] = useState<PreviewTab>('kadinkes');

    const activeFieldRef = useRef<{
        key: TextFieldKey;
        el: HTMLInputElement | HTMLTextAreaElement | null;
    } | null>(null);

    const isDefaultsMode = mode === 'defaults';
    const qs = institutionId
        ? `?puskesmasId=${encodeURIComponent(institutionId)}`
        : '';

    function setField<K extends keyof PeLetterEditorValues>(
        key: K,
        val: PeLetterEditorValues[K],
    ) {
        setValues((prev) => ({ ...prev, [key]: val }));
    }

    function handleFieldFocus(
        e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) {
        const key = e.currentTarget.dataset.fieldKey as
            | TextFieldKey
            | undefined;
        if (key) {
            activeFieldRef.current = { key, el: e.currentTarget };
        }
    }

    function insertVariable(token: string) {
        const target = activeFieldRef.current;
        if (!target) {
            toast.info(
                'Klik salah satu kolom teks surat terlebih dahulu sebelum menyisipkan variabel.',
            );
            return;
        }
        const { key, el } = target;
        const current = String(values[key] ?? '');
        if (
            el &&
            typeof el.selectionStart === 'number' &&
            typeof el.selectionEnd === 'number'
        ) {
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const next =
                current.slice(0, start) + token + current.slice(end);
            setField(key, next as PeLetterEditorValues[typeof key]);
            requestAnimationFrame(() => {
                el.focus();
                const pos = start + token.length;
                el.setSelectionRange(pos, pos);
            });
        } else {
            const spacer =
                current.length > 0 && !current.endsWith(' ') ? ' ' : '';
            setField(
                key,
                (current + spacer + token) as PeLetterEditorValues[typeof key],
            );
        }
    }

    function handleEditorTabChange(next: string) {
        const tab = next as EditorTab;
        setEditorTab(tab);
        if (tab === 'kadinkes') setPreviewTab('kadinkes');
        else if (tab === 'camat') setPreviewTab('camat');
        else if (tab === 'kop' || tab === 'ttd') setPreviewTab('kop');
    }

    function resetKadinkesTemplates() {
        setValues((prev) => ({
            ...prev,
            kadinkesNomor: DEFAULT_KADINKES_NOMOR,
            kadinkesSifat: DEFAULT_KADINKES_SIFAT,
            kadinkesLampiran: DEFAULT_KADINKES_LAMPIRAN,
            kadinkesPerihal: DEFAULT_KADINKES_PERIHAL,
            kadinkesKepada: DEFAULT_KADINKES_KEPADA,
            kadinkesSalam: DEFAULT_KADINKES_SALAM,
            kadinkesPembuka: DEFAULT_KADINKES_PEMBUKA,
            kadinkesTindakLanjutTitle: DEFAULT_KADINKES_TL_TITLE,
            kadinkesTindakLanjutBody: '',
            kadinkesPenutup: DEFAULT_KADINKES_PENUTUP,
            kadinkesTembusan: '',
        }));
        toast.success('Teks Surat Kadinkes dikembalikan ke standar.');
    }

    function resetCamatTemplates() {
        setValues((prev) => ({
            ...prev,
            camatNomor: DEFAULT_CAMAT_NOMOR,
            camatSifat: DEFAULT_CAMAT_SIFAT,
            camatLampiran: DEFAULT_CAMAT_LAMPIRAN,
            camatPerihal: DEFAULT_CAMAT_PERIHAL,
            camatKepada: DEFAULT_CAMAT_KEPADA,
            camatSalam: DEFAULT_CAMAT_SALAM,
            camatPembuka: DEFAULT_CAMAT_PEMBUKA,
            camatDukunganTitle: DEFAULT_CAMAT_DUKUNGAN_TITLE,
            camatDukunganBody: DEFAULT_CAMAT_DUKUNGAN_BODY,
            camatPenutup: DEFAULT_CAMAT_PENUTUP,
            camatTembusan: '',
        }));
        toast.success('Teks Surat Camat & Lurah dikembalikan ke standar.');
    }

    function resetAllToStandard() {
        setValues((prev) => ({
            ...prev,
            kopLine1: placeholders.kopLine1,
            kopLine2: placeholders.kopLine2,
            kopLine3: placeholders.kopLine3,
            kopSub: placeholders.kopSub,
            kopAlign: 'center',
            kopBorderStyle: 'double',
            kopFontScale: 'md',
            footerText: DEFAULT_PE_FOOTER_TEXT,
            signatureCity: placeholders.signatureCity,
            letterDateText: '',
            headPrefix: DEFAULT_PE_HEAD_PREFIX,
            headTitle: placeholders.headTitle,
            officerTitle: placeholders.officerTitle,
            lampiranOfficerTitle: DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
            kadinkesNomor: DEFAULT_KADINKES_NOMOR,
            kadinkesSifat: DEFAULT_KADINKES_SIFAT,
            kadinkesLampiran: DEFAULT_KADINKES_LAMPIRAN,
            kadinkesPerihal: DEFAULT_KADINKES_PERIHAL,
            kadinkesKepada: DEFAULT_KADINKES_KEPADA,
            kadinkesSalam: DEFAULT_KADINKES_SALAM,
            kadinkesPembuka: DEFAULT_KADINKES_PEMBUKA,
            kadinkesTindakLanjutTitle: DEFAULT_KADINKES_TL_TITLE,
            kadinkesTindakLanjutBody: '',
            kadinkesPenutup: DEFAULT_KADINKES_PENUTUP,
            kadinkesTembusan: '',
            camatNomor: DEFAULT_CAMAT_NOMOR,
            camatSifat: DEFAULT_CAMAT_SIFAT,
            camatLampiran: DEFAULT_CAMAT_LAMPIRAN,
            camatPerihal: DEFAULT_CAMAT_PERIHAL,
            camatKepada: DEFAULT_CAMAT_KEPADA,
            camatSalam: DEFAULT_CAMAT_SALAM,
            camatPembuka: DEFAULT_CAMAT_PEMBUKA,
            camatDukunganTitle: DEFAULT_CAMAT_DUKUNGAN_TITLE,
            camatDukunganBody: DEFAULT_CAMAT_DUKUNGAN_BODY,
            camatPenutup: DEFAULT_CAMAT_PENUTUP,
            camatTembusan: '',
        }));
        toast.success(
            'Kop, tata letak, dan teks surat dikembalikan ke pengaturan standar (nama & TTD dipertahankan).',
        );
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!isDefaultsMode && values.officerName.trim().length < 2) {
            toast.error('Nama petugas PE minimal 2 karakter.');
            setEditorTab('ttd');
            return;
        }
        startTransition(async () => {
            const res = isDefaultsMode
                ? await savePuskesmasPeDefaultsAction({
                      ...values,
                      institutionId: institutionId ?? null,
                  })
                : await updatePeDocumentMetaAction(peId ?? '', {
                      ...values,
                      saveAsDefault,
                  });

            if (!res.ok) {
                toast.error(
                    res.error ?? 'Gagal menyimpan pengaturan custom surat.',
                );
                return;
            }
            toast.success(
                isDefaultsMode || saveAsDefault
                    ? 'Pengaturan custom surat & default Puskesmas berhasil disimpan.'
                    : 'Pengaturan custom surat untuk PE ini berhasil disimpan.',
            );
            router.refresh();
        });
    }

    const varsMap: Record<string, string | number> = {
        nomor_laporan: previewContext.nomor_laporan,
        faskes: previewContext.faskes,
        nama_pasien: previewContext.nama_pasien,
        umur: previewContext.umur,
        alamat: previewContext.alamat,
        kelurahan: previewContext.kelurahan,
        kecamatan: previewContext.kecamatan,
        kota: previewContext.kota,
        puskesmas: previewContext.puskesmas,
        tanggal_pe: previewContext.tanggal_pe,
        abj: previewContext.abj,
        hi: previewContext.hi,
        ci: previewContext.ci,
        bi: previewContext.bi,
        status_risiko: previewContext.status_risiko,
    };
    const interp = (tpl: string) => interpolatePeLetterTemplate(tpl, varsMap);

    const previewLine1 = values.kopLine1.trim() || placeholders.kopLine1;
    const previewLine2 = values.kopLine2.trim() || placeholders.kopLine2;
    const previewLine3 = values.kopLine3.trim() || placeholders.kopLine3;
    const previewSub = values.kopSub.trim() || placeholders.kopSub;
    const previewCity =
        values.signatureCity.trim() || placeholders.signatureCity;
    const previewDate =
        values.letterDateText.trim() || previewContext.tanggal_pe;
    const previewHeadPrefix =
        values.headPrefix.trim() || DEFAULT_PE_HEAD_PREFIX;
    const previewHeadTitle =
        values.headTitle.trim() || placeholders.headTitle;
    const previewOfficerTitle =
        values.officerTitle.trim() || placeholders.officerTitle;
    const previewFooter = values.footerText.trim() || DEFAULT_PE_FOOTER_TEXT;

    const kopScaleClass =
        values.kopFontScale === 'sm'
            ? { l1: 'text-[9.5px]', l2: 'text-[11px]', l3: 'text-[10px]', sub: 'text-[8px]' }
            : values.kopFontScale === 'lg'
              ? { l1: 'text-[11.5px]', l2: 'text-[13px]', l3: 'text-[12px]', sub: 'text-[9.5px]' }
              : { l1: 'text-[10.5px]', l2: 'text-[12px]', l3: 'text-[11px]', sub: 'text-[8.5px]' };

    const variableChipBar = (
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-foreground">
                <Sparkles className="size-3.5 text-[var(--accent)]" aria-hidden />
                Sisipkan Variabel Otomatis (klik kolom teks lalu klik chip):
            </div>
            <div className="flex flex-wrap gap-1.5">
                {PE_LETTER_VARIABLES.map((v) => (
                    <button
                        key={v.token}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insertVariable(v.token)}
                        title={`Sisipkan ${v.token} (${v.label})`}
                        className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:border-[var(--accent)] hover:bg-[var(--active)] hover:text-[var(--accent)]"
                    >
                        {v.label}
                    </button>
                ))}
            </div>
        </div>
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* Top Bar: Institution switcher or PDF quick download links */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-center gap-3">
                    {isDefaultsMode && canSwitchInstitution ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <Label
                                htmlFor="switch-puskesmas"
                                className="text-[12.5px] font-medium whitespace-nowrap"
                            >
                                Wilayah / Puskesmas:
                            </Label>
                            <select
                                id="switch-puskesmas"
                                value={institutionId ?? ''}
                                onChange={(e) => {
                                    const nextId = e.target.value;
                                    router.push(
                                        nextId
                                            ? `/pe/surat?puskesmasId=${encodeURIComponent(nextId)}`
                                            : '/pe/surat',
                                    );
                                }}
                                className="h-9 rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-3 text-[13px] text-foreground"
                            >
                                <option value="">
                                    Default Global (Semua Puskesmas)
                                </option>
                                {puskesmasOptions.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    ) : (
                        <div className="text-[13px]">
                            <span className="text-muted-foreground">
                                Unit / Puskesmas:{' '}
                            </span>
                            <span className="font-semibold text-foreground">
                                {puskesmasName ?? 'Puskesmas Wilayah'}
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {isDefaultsMode ? (
                        <>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/pe-blanko${qs}${qs ? '&' : '?'}preview=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-3.5 text-rose-600" aria-hidden />
                                    Pratinjau Blanko PDF
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/template/excel${qs}`}
                                    download
                                >
                                    <FileSpreadsheet className="size-3.5 text-emerald-600" aria-hidden />
                                    Unduh Template Excel
                                </a>
                            </Button>
                        </>
                    ) : peId ? (
                        <>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/pe-lengkap/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileDown className="size-3.5 text-[var(--accent)]" aria-hidden />
                                    Berkas Lengkap PDF
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-kadinkes/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-3.5 text-rose-600" aria-hidden />
                                    PDF Surat Kadinkes
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-camat-lurah/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText className="size-3.5 text-amber-600" aria-hidden />
                                    PDF Surat Camat &amp; Lurah
                                </a>
                            </Button>
                        </>
                    ) : null}
                </div>
            </div>

            {/* Main 2-column Editor + Sticky Live Preview */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Editor Left Column */}
                <div className="xl:col-span-7">
                    <Panel padded>
                        <Tabs
                            value={editorTab}
                            onValueChange={handleEditorTabChange}
                            className="space-y-4"
                        >
                            <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                                <TabsTrigger value="kop" className="py-1.5 text-xs">
                                    1. Kop &amp; Tata Letak
                                </TabsTrigger>
                                <TabsTrigger value="ttd" className="py-1.5 text-xs">
                                    2. Penandatangan &amp; TTD
                                </TabsTrigger>
                                <TabsTrigger value="kadinkes" className="py-1.5 text-xs">
                                    3. Surat Kadinkes
                                </TabsTrigger>
                                <TabsTrigger value="camat" className="py-1.5 text-xs">
                                    4. Surat Camat &amp; Lurah
                                </TabsTrigger>
                            </TabsList>

                            {/* TAB 1: Kop & Tata Letak */}
                            <TabsContent value="kop" className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kopLine1">
                                            Baris 1 (Instansi Pemerintah)
                                        </Label>
                                        <Input
                                            id="kopLine1"
                                            value={values.kopLine1}
                                            onChange={(e) =>
                                                setField('kopLine1', e.target.value)
                                            }
                                            placeholder={placeholders.kopLine1}
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kopLine2">
                                            Baris 2 (Dinas / Instansi)
                                        </Label>
                                        <Input
                                            id="kopLine2"
                                            value={values.kopLine2}
                                            onChange={(e) =>
                                                setField('kopLine2', e.target.value)
                                            }
                                            placeholder={placeholders.kopLine2}
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kopLine3">
                                            Baris 3 (Nama UPTD / Puskesmas)
                                        </Label>
                                        <Input
                                            id="kopLine3"
                                            value={values.kopLine3}
                                            onChange={(e) =>
                                                setField('kopLine3', e.target.value)
                                            }
                                            placeholder={placeholders.kopLine3}
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kopSub">
                                            Baris 4 (Alamat / Telepon / Email / Sub-judul)
                                        </Label>
                                        <Input
                                            id="kopSub"
                                            value={values.kopSub}
                                            onChange={(e) =>
                                                setField('kopSub', e.target.value)
                                            }
                                            placeholder={placeholders.kopSub}
                                            maxLength={240}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
                                    <SignatureInput
                                        id="kopLogoLeft"
                                        label="Logo Kop Kiri (Pemda / Dinas)"
                                        value={values.kopLogoDataUrl}
                                        onChange={(val) =>
                                            setField('kopLogoDataUrl', val)
                                        }
                                        allowDraw={false}
                                        maxWidth={220}
                                        maxHeight={220}
                                        hint="PNG/JPG, tampil di kiri kop"
                                    />
                                    <SignatureInput
                                        id="kopLogoRight"
                                        label="Logo Kop Kanan (Bakti Husada / Opsional)"
                                        value={values.kopLogoRightDataUrl}
                                        onChange={(val) =>
                                            setField('kopLogoRightDataUrl', val)
                                        }
                                        allowDraw={false}
                                        maxWidth={220}
                                        maxHeight={220}
                                        hint="PNG/JPG, tampil di kanan kop"
                                    />
                                </div>

                                <div className="grid gap-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-3">
                                    <div className="space-y-1.5">
                                        <Label>Perataan Teks Kop</Label>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={
                                                    values.kopAlign === 'center'
                                                        ? 'default'
                                                        : 'outline'
                                                }
                                                onClick={() =>
                                                    setField('kopAlign', 'center')
                                                }
                                            >
                                                <AlignCenter className="size-3.5" aria-hidden />
                                                Tengah
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={
                                                    values.kopAlign === 'left'
                                                        ? 'default'
                                                        : 'outline'
                                                }
                                                onClick={() =>
                                                    setField('kopAlign', 'left')
                                                }
                                            >
                                                <AlignLeft className="size-3.5" aria-hidden />
                                                Kiri
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="kopBorderStyle">
                                            Gaya Garis Pembatas Kop
                                        </Label>
                                        <select
                                            id="kopBorderStyle"
                                            value={values.kopBorderStyle}
                                            onChange={(e) =>
                                                setField(
                                                    'kopBorderStyle',
                                                    e.target.value as PeKopBorderStyle,
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                        >
                                            <option value="double">
                                                Garis Ganda Resmi
                                            </option>
                                            <option value="single">
                                                Garis Tunggal Tipis
                                            </option>
                                            <option value="thick">
                                                Garis Tunggal Tebal
                                            </option>
                                        </select>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="kopFontScale">
                                            Skala Huruf Kop
                                        </Label>
                                        <select
                                            id="kopFontScale"
                                            value={values.kopFontScale}
                                            onChange={(e) =>
                                                setField(
                                                    'kopFontScale',
                                                    e.target.value as PeKopFontScale,
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                        >
                                            <option value="sm">Ringkas (Kecil)</option>
                                            <option value="md">Standar</option>
                                            <option value="lg">Tegas (Besar)</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-1.5 border-t border-[var(--rule)] pt-4">
                                    <Label htmlFor="footerText">
                                        Teks Footer Halaman PDF
                                    </Label>
                                    <Input
                                        id="footerText"
                                        value={values.footerText}
                                        onChange={(e) =>
                                            setField('footerText', e.target.value)
                                        }
                                        placeholder={DEFAULT_PE_FOOTER_TEXT}
                                        maxLength={180}
                                    />
                                </div>
                            </TabsContent>

                            {/* TAB 2: Penandatangan & TTD */}
                            <TabsContent value="ttd" className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="signatureCity">
                                            Kota / Tempat Penandatanganan
                                        </Label>
                                        <Input
                                            id="signatureCity"
                                            value={values.signatureCity}
                                            onChange={(e) =>
                                                setField(
                                                    'signatureCity',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder={placeholders.signatureCity}
                                            maxLength={80}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="letterDateText">
                                            Tanggal Surat Khusus (Opsional)
                                        </Label>
                                        <Input
                                            id="letterDateText"
                                            value={values.letterDateText}
                                            onChange={(e) =>
                                                setField(
                                                    'letterDateText',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Kosongkan untuk tanggal PE otomatis"
                                            maxLength={80}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
                                    {/* Kepala Puskesmas */}
                                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                        <p className="text-[12.5px] font-semibold text-foreground">
                                            Penandatangan 1 (Kepala Puskesmas)
                                        </p>
                                        <div className="space-y-1">
                                            <Label htmlFor="headPrefix">
                                                Label Pengesahan
                                            </Label>
                                            <Input
                                                id="headPrefix"
                                                value={values.headPrefix}
                                                onChange={(e) =>
                                                    setField(
                                                        'headPrefix',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={DEFAULT_PE_HEAD_PREFIX}
                                                maxLength={80}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="headTitle">
                                                Jabatan pada Blok TTD
                                            </Label>
                                            <Input
                                                id="headTitle"
                                                value={values.headTitle}
                                                onChange={(e) =>
                                                    setField(
                                                        'headTitle',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={placeholders.headTitle}
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="headOfPuskesmasName">
                                                Nama Kepala Puskesmas
                                            </Label>
                                            <Input
                                                id="headOfPuskesmasName"
                                                value={values.headOfPuskesmasName}
                                                onChange={(e) =>
                                                    setField(
                                                        'headOfPuskesmasName',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="dr. Siti Aminah, M.Kes"
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="headOfPuskesmasNip">
                                                NIP Kepala Puskesmas
                                            </Label>
                                            <Input
                                                id="headOfPuskesmasNip"
                                                value={values.headOfPuskesmasNip}
                                                onChange={(e) =>
                                                    setField(
                                                        'headOfPuskesmasNip',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="19780101 200501 2 002"
                                                maxLength={40}
                                            />
                                        </div>
                                        <SignatureInput
                                            id="headSignature"
                                            label="Gambar / Goresan TTD Kepala"
                                            value={values.headSignatureDataUrl}
                                            onChange={(val) =>
                                                setField(
                                                    'headSignatureDataUrl',
                                                    val,
                                                )
                                            }
                                            allowDraw
                                            maxWidth={360}
                                            maxHeight={140}
                                        />
                                    </div>

                                    {/* Petugas PE */}
                                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                        <p className="text-[12.5px] font-semibold text-foreground">
                                            Penandatangan 2 (Petugas PE)
                                        </p>
                                        <div className="space-y-1">
                                            <Label htmlFor="officerTitle">
                                                Jabatan pada Formulir &amp; Surat
                                            </Label>
                                            <Input
                                                id="officerTitle"
                                                value={values.officerTitle}
                                                onChange={(e) =>
                                                    setField(
                                                        'officerTitle',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={placeholders.officerTitle}
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="lampiranOfficerTitle">
                                                Jabatan pada Lampiran 1 (40 Rumah)
                                            </Label>
                                            <Input
                                                id="lampiranOfficerTitle"
                                                value={values.lampiranOfficerTitle}
                                                onChange={(e) =>
                                                    setField(
                                                        'lampiranOfficerTitle',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={
                                                    DEFAULT_PE_LAMPIRAN_OFFICER_TITLE
                                                }
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="officerName">
                                                Nama Petugas PE{' '}
                                                {isDefaultsMode
                                                    ? '(Opsional)'
                                                    : '*'}
                                            </Label>
                                            <Input
                                                id="officerName"
                                                value={values.officerName}
                                                onChange={(e) =>
                                                    setField(
                                                        'officerName',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Nama lengkap petugas"
                                                maxLength={120}
                                                required={!isDefaultsMode}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="officerNip">
                                                NIP Petugas PE
                                            </Label>
                                            <Input
                                                id="officerNip"
                                                value={values.officerNip}
                                                onChange={(e) =>
                                                    setField(
                                                        'officerNip',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="19850101 201001 1 001"
                                                maxLength={40}
                                            />
                                        </div>
                                        <SignatureInput
                                            id="officerSignature"
                                            label="Gambar / Goresan TTD Petugas"
                                            value={values.officerSignatureDataUrl}
                                            onChange={(val) =>
                                                setField(
                                                    'officerSignatureDataUrl',
                                                    val,
                                                )
                                            }
                                            allowDraw
                                            maxWidth={360}
                                            maxHeight={140}
                                        />
                                    </div>
                                </div>
                            </TabsContent>

                            {/* TAB 3: Surat Kadinkes */}
                            <TabsContent value="kadinkes" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Kustomisasi penuh redaksi Surat Laporan Hasil PE ke Kepala Dinas Kesehatan.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={resetKadinkesTemplates}
                                    >
                                        <RotateCcw className="size-3.5" aria-hidden />
                                        Reset Teks Kadinkes
                                    </Button>
                                </div>

                                {variableChipBar}

                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kadinkesNomor">
                                            Nomor Surat
                                        </Label>
                                        <Input
                                            id="kadinkesNomor"
                                            data-field-key="kadinkesNomor"
                                            value={values.kadinkesNomor}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesNomor',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesSifat">
                                            Sifat (Opsional)
                                        </Label>
                                        <Input
                                            id="kadinkesSifat"
                                            data-field-key="kadinkesSifat"
                                            value={values.kadinkesSifat}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesSifat',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Penting / Segera"
                                            maxLength={80}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesLampiran">
                                            Lampiran (Opsional)
                                        </Label>
                                        <Input
                                            id="kadinkesLampiran"
                                            data-field-key="kadinkesLampiran"
                                            value={values.kadinkesLampiran}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesLampiran',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesPerihal">
                                            Perihal
                                        </Label>
                                        <Input
                                            id="kadinkesPerihal"
                                            data-field-key="kadinkesPerihal"
                                            value={values.kadinkesPerihal}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesPerihal',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={200}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesKepada">
                                            Tujuan Surat (Kepada Yth.)
                                        </Label>
                                        <Textarea
                                            id="kadinkesKepada"
                                            data-field-key="kadinkesKepada"
                                            rows={3}
                                            value={values.kadinkesKepada}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesKepada',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={300}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesSalam">
                                            Salam Pembuka
                                        </Label>
                                        <Input
                                            id="kadinkesSalam"
                                            data-field-key="kadinkesSalam"
                                            value={values.kadinkesSalam}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesSalam',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="kadinkesPembuka">
                                        Paragraf Pembuka
                                    </Label>
                                    <Textarea
                                        id="kadinkesPembuka"
                                        data-field-key="kadinkesPembuka"
                                        rows={4}
                                        value={values.kadinkesPembuka}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'kadinkesPembuka',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={1500}
                                    />
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kadinkesTindakLanjutTitle">
                                            Judul Kotak Tindak Lanjut
                                        </Label>
                                        <Input
                                            id="kadinkesTindakLanjutTitle"
                                            data-field-key="kadinkesTindakLanjutTitle"
                                            value={
                                                values.kadinkesTindakLanjutTitle
                                            }
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesTindakLanjutTitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kadinkesTindakLanjutBody">
                                            Isi Tindak Lanjut Khusus (Opsional — kosongkan untuk pakai rekomendasi otomatis hasil PE)
                                        </Label>
                                        <Textarea
                                            id="kadinkesTindakLanjutBody"
                                            data-field-key="kadinkesTindakLanjutBody"
                                            rows={3}
                                            value={
                                                values.kadinkesTindakLanjutBody
                                            }
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesTindakLanjutBody',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Kosongkan agar otomatis mengikuti rekomendasi hasil PE atau isi teks khusus di sini..."
                                            maxLength={1500}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="kadinkesPenutup">
                                        Paragraf Penutup
                                    </Label>
                                    <Textarea
                                        id="kadinkesPenutup"
                                        data-field-key="kadinkesPenutup"
                                        rows={2}
                                        value={values.kadinkesPenutup}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'kadinkesPenutup',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={1000}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="kadinkesTembusan">
                                        Tembusan (Opsional, 1 baris per tujuan)
                                    </Label>
                                    <Textarea
                                        id="kadinkesTembusan"
                                        data-field-key="kadinkesTembusan"
                                        rows={2}
                                        value={values.kadinkesTembusan}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'kadinkesTembusan',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="1. Arsip&#10;2. Kepala Bidang P2P Dinas Kesehatan"
                                        maxLength={500}
                                    />
                                </div>
                            </TabsContent>

                            {/* TAB 4: Surat Camat & Lurah */}
                            <TabsContent value="camat" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Kustomisasi penuh redaksi Surat Pemberitahuan ke Camat &amp; Lurah/Kepala Desa.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={resetCamatTemplates}
                                    >
                                        <RotateCcw className="size-3.5" aria-hidden />
                                        Reset Teks Camat &amp; Lurah
                                    </Button>
                                </div>

                                {variableChipBar}

                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="camatNomor">
                                            Nomor Surat
                                        </Label>
                                        <Input
                                            id="camatNomor"
                                            data-field-key="camatNomor"
                                            value={values.camatNomor}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatNomor',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatSifat">
                                            Sifat Surat
                                        </Label>
                                        <Input
                                            id="camatSifat"
                                            data-field-key="camatSifat"
                                            value={values.camatSifat}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatSifat',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={80}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatLampiran">
                                            Lampiran (Opsional)
                                        </Label>
                                        <Input
                                            id="camatLampiran"
                                            data-field-key="camatLampiran"
                                            value={values.camatLampiran}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatLampiran',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="1 (satu) lembar peta/jadwal"
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatPerihal">
                                            Perihal
                                        </Label>
                                        <Input
                                            id="camatPerihal"
                                            data-field-key="camatPerihal"
                                            value={values.camatPerihal}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatPerihal',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={200}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatKepada">
                                            Tujuan Surat (Kepada Yth.)
                                        </Label>
                                        <Textarea
                                            id="camatKepada"
                                            data-field-key="camatKepada"
                                            rows={3}
                                            value={values.camatKepada}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatKepada',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={300}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatSalam">
                                            Salam Pembuka
                                        </Label>
                                        <Input
                                            id="camatSalam"
                                            data-field-key="camatSalam"
                                            value={values.camatSalam}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatSalam',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatPembuka">
                                        Paragraf Pembuka
                                    </Label>
                                    <Textarea
                                        id="camatPembuka"
                                        data-field-key="camatPembuka"
                                        rows={4}
                                        value={values.camatPembuka}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatPembuka',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={1500}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatDukunganTitle">
                                        Judul Kotak Permohonan Dukungan
                                    </Label>
                                    <Input
                                        id="camatDukunganTitle"
                                        data-field-key="camatDukunganTitle"
                                        value={values.camatDukunganTitle}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatDukunganTitle',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={200}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatDukunganBody">
                                        Poin-poin Permohonan Dukungan
                                    </Label>
                                    <Textarea
                                        id="camatDukunganBody"
                                        data-field-key="camatDukunganBody"
                                        rows={4}
                                        value={values.camatDukunganBody}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatDukunganBody',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={2000}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatPenutup">
                                        Paragraf Penutup
                                    </Label>
                                    <Textarea
                                        id="camatPenutup"
                                        data-field-key="camatPenutup"
                                        rows={2}
                                        value={values.camatPenutup}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatPenutup',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={1000}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatTembusan">
                                        Tembusan (Opsional, 1 baris per tujuan)
                                    </Label>
                                    <Textarea
                                        id="camatTembusan"
                                        data-field-key="camatTembusan"
                                        rows={2}
                                        value={values.camatTembusan}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatTembusan',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="1. Kepala Dinas Kesehatan&#10;2. Ketua RW/RT setempat"
                                        maxLength={500}
                                    />
                                </div>
                            </TabsContent>
                        </Tabs>
                    </Panel>
                </div>

                {/* Sticky Live Preview Right Column */}
                <div className="xl:col-span-5">
                    <div className="space-y-3 xl:sticky xl:top-6">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                            <span className="text-[12px] font-semibold text-foreground">
                                Pratinjau Dokumen A4
                            </span>
                            <div className="flex items-center gap-1">
                                {(
                                    [
                                        { id: 'kop', label: 'Kop & TTD' },
                                        { id: 'kadinkes', label: 'Kadinkes' },
                                        { id: 'camat', label: 'Camat/Lurah' },
                                    ] as const
                                ).map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setPreviewTab(item.id)}
                                        className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                            previewTab === item.id
                                                ? 'bg-[var(--active)] text-[var(--accent)]'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Simulated A4 Paper */}
                        <div className="rounded-[var(--radius-card)] border border-slate-300 bg-white p-5 text-[10.5px] leading-relaxed text-slate-900 shadow-sm">
                            {/* Live Kop Surat */}
                            <div
                                className={`pb-2 ${
                                    values.kopBorderStyle === 'thick'
                                        ? 'border-b-[2.5px] border-slate-900 mb-3'
                                        : values.kopBorderStyle === 'single'
                                          ? 'border-b border-slate-900 mb-3'
                                          : 'border-b-2 border-slate-900'
                                }`}
                            >
                                <div className="flex items-center gap-2.5">
                                    {values.kopLogoDataUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={values.kopLogoDataUrl}
                                            alt="Logo Kiri"
                                            className="size-11 shrink-0 object-contain"
                                        />
                                    ) : values.kopAlign === 'center' &&
                                      values.kopLogoRightDataUrl ? (
                                        <div className="size-11 shrink-0" />
                                    ) : null}

                                    <div
                                        className={`flex-1 ${
                                            values.kopAlign === 'left'
                                                ? 'text-left'
                                                : 'text-center'
                                        }`}
                                    >
                                        <p
                                            className={`font-bold tracking-wide uppercase ${kopScaleClass.l1}`}
                                        >
                                            {previewLine1}
                                        </p>
                                        <p
                                            className={`font-bold tracking-wide uppercase ${kopScaleClass.l2}`}
                                        >
                                            {previewLine2}
                                        </p>
                                        <p
                                            className={`font-bold tracking-wide uppercase ${kopScaleClass.l3}`}
                                        >
                                            {previewLine3}
                                        </p>
                                        <p
                                            className={`mt-0.5 text-slate-600 ${kopScaleClass.sub}`}
                                        >
                                            {previewSub}
                                        </p>
                                    </div>

                                    {values.kopLogoRightDataUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={values.kopLogoRightDataUrl}
                                            alt="Logo Kanan"
                                            className="size-11 shrink-0 object-contain"
                                        />
                                    ) : values.kopAlign === 'center' &&
                                      values.kopLogoDataUrl ? (
                                        <div className="size-11 shrink-0" />
                                    ) : null}
                                </div>
                            </div>
                            {values.kopBorderStyle === 'double' && (
                                <div className="mt-[2px] mb-3 border-b border-slate-900" />
                            )}

                            {/* Preview Body by Tab */}
                            {previewTab === 'kop' && (
                                <div className="space-y-4 py-2">
                                    <div className="text-center">
                                        <p className="text-[11px] font-bold uppercase">
                                            FORMAT PENYELIDIKAN EPIDEMIOLOGI KASUS DBD
                                        </p>
                                        <p className="text-[9.5px] text-slate-600">
                                            Nomor Kasus: {previewContext.nomor_laporan} · Tanggal PE: {previewDate}
                                        </p>
                                    </div>
                                    <div className="rounded border border-dashed border-slate-300 bg-slate-50/70 p-3 text-center text-[9.5px] text-slate-500">
                                        Isi formulir PE (Identitas, Gejala, Hasil Lab, Rekap Jentik &amp; Lampiran 1) dirender di antara kop dan blok tanda tangan ini.
                                    </div>
                                    <div className="grid grid-cols-2 gap-4 pt-2 text-center text-[10px]">
                                        <div className="flex flex-col items-center">
                                            <p>{previewHeadPrefix}</p>
                                            <p>{previewHeadTitle}</p>
                                            <div className="my-1 flex h-10 items-center justify-center">
                                                {values.headSignatureDataUrl && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={values.headSignatureDataUrl}
                                                        alt="TTD Kepala"
                                                        className="max-h-10 max-w-[110px] object-contain"
                                                    />
                                                )}
                                            </div>
                                            <p className="font-bold underline">
                                                {values.headOfPuskesmasName.trim() ||
                                                    '( ___________________ )'}
                                            </p>
                                            <p className="text-[9px] text-slate-600">
                                                NIP.{' '}
                                                {values.headOfPuskesmasNip.trim() ||
                                                    '......................'}
                                            </p>
                                        </div>
                                        <div className="flex flex-col items-center">
                                            <p>
                                                {previewCity}, {previewDate}
                                            </p>
                                            <p>{previewOfficerTitle}</p>
                                            <div className="my-1 flex h-10 items-center justify-center">
                                                {values.officerSignatureDataUrl && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={values.officerSignatureDataUrl}
                                                        alt="TTD Petugas"
                                                        className="max-h-10 max-w-[110px] object-contain"
                                                    />
                                                )}
                                            </div>
                                            <p className="font-bold underline">
                                                {values.officerName.trim() ||
                                                    '( ___________________ )'}
                                            </p>
                                            <p className="text-[9px] text-slate-600">
                                                NIP.{' '}
                                                {values.officerNip.trim() ||
                                                    '......................'}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {previewTab === 'kadinkes' && (
                                <div className="space-y-2.5">
                                    <div className="space-y-0.5 text-[10px]">
                                        <div className="flex justify-between gap-2">
                                            <span>
                                                Nomor : {interp(values.kadinkesNomor)}
                                            </span>
                                            <span className="shrink-0">
                                                {previewCity}, {previewDate}
                                            </span>
                                        </div>
                                        {values.kadinkesSifat.trim() && (
                                            <p>
                                                Sifat :{' '}
                                                <span className="font-bold">
                                                    {interp(values.kadinkesSifat)}
                                                </span>
                                            </p>
                                        )}
                                        {values.kadinkesLampiran.trim() && (
                                            <p>
                                                Lampiran :{' '}
                                                {interp(values.kadinkesLampiran)}
                                            </p>
                                        )}
                                        <p>
                                            Perihal :{' '}
                                            <span className="font-bold">
                                                {interp(values.kadinkesPerihal)}
                                            </span>
                                        </p>
                                    </div>

                                    <div className="text-[10px]">
                                        <p>Kepada Yth.</p>
                                        {interp(values.kadinkesKepada)
                                            .split('\n')
                                            .filter(Boolean)
                                            .map((line, i) => (
                                                <p
                                                    key={i}
                                                    className={
                                                        /^di\s+tempat$/i.test(
                                                            line.trim(),
                                                        )
                                                            ? ''
                                                            : 'font-bold'
                                                    }
                                                >
                                                    {line}
                                                </p>
                                            ))}
                                    </div>

                                    {values.kadinkesSalam.trim() && (
                                        <p>{interp(values.kadinkesSalam)}</p>
                                    )}
                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.kadinkesPembuka)}
                                    </p>

                                    <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9.5px]">
                                        Tabel Ringkasan: ABJ {previewContext.abj}% · HI {previewContext.hi}% · CI {previewContext.ci}% · BI {previewContext.bi}% ·{' '}
                                        <span className="font-bold">
                                            {previewContext.status_risiko}
                                        </span>
                                    </div>

                                    <div className="border border-slate-900 p-2">
                                        <p className="font-bold">
                                            {interp(
                                                values.kadinkesTindakLanjutTitle,
                                            )}
                                        </p>
                                        <p className="mt-0.5 whitespace-pre-line">
                                            {values.kadinkesTindakLanjutBody.trim()
                                                ? interp(
                                                      values.kadinkesTindakLanjutBody,
                                                  )
                                                : previewContext.recommendation ||
                                                  'Mengikuti rekomendasi otomatis hasil PE.'}
                                        </p>
                                    </div>

                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.kadinkesPenutup)}
                                    </p>

                                    <div className="flex justify-end pt-2 text-center text-[10px]">
                                        <div className="flex w-1/2 flex-col items-center">
                                            <p>{previewHeadPrefix}</p>
                                            <p>{previewHeadTitle}</p>
                                            <div className="my-1 flex h-9 items-center justify-center">
                                                {values.headSignatureDataUrl && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={values.headSignatureDataUrl}
                                                        alt="TTD Kepala"
                                                        className="max-h-9 max-w-[100px] object-contain"
                                                    />
                                                )}
                                            </div>
                                            <p className="font-bold underline">
                                                {values.headOfPuskesmasName.trim() ||
                                                    '( ___________________ )'}
                                            </p>
                                            <p className="text-[9px] text-slate-600">
                                                NIP.{' '}
                                                {values.headOfPuskesmasNip.trim() ||
                                                    '......................'}
                                            </p>
                                        </div>
                                    </div>

                                    {values.kadinkesTembusan.trim() && (
                                        <div className="pt-1 text-[9.5px]">
                                            <p className="font-bold">
                                                Tembusan disampaikan kepada Yth.:
                                            </p>
                                            <p className="whitespace-pre-line">
                                                {interp(values.kadinkesTembusan)}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {previewTab === 'camat' && (
                                <div className="space-y-2.5">
                                    <div className="space-y-0.5 text-[10px]">
                                        <div className="flex justify-between gap-2">
                                            <span>
                                                Nomor : {interp(values.camatNomor)}
                                            </span>
                                            <span className="shrink-0">
                                                {previewCity}, {previewDate}
                                            </span>
                                        </div>
                                        {values.camatSifat.trim() && (
                                            <p>
                                                Sifat :{' '}
                                                <span className="font-bold">
                                                    {interp(values.camatSifat)}
                                                </span>
                                            </p>
                                        )}
                                        {values.camatLampiran.trim() && (
                                            <p>
                                                Lampiran :{' '}
                                                {interp(values.camatLampiran)}
                                            </p>
                                        )}
                                        <p>
                                            Perihal :{' '}
                                            <span className="font-bold">
                                                {interp(values.camatPerihal)}
                                            </span>
                                        </p>
                                    </div>

                                    <div className="text-[10px]">
                                        <p>Kepada Yth.</p>
                                        {interp(values.camatKepada)
                                            .split('\n')
                                            .filter(Boolean)
                                            .map((line, i) => (
                                                <p
                                                    key={i}
                                                    className={
                                                        /^di\s+tempat$/i.test(
                                                            line.trim(),
                                                        )
                                                            ? ''
                                                            : 'font-bold'
                                                    }
                                                >
                                                    {line}
                                                </p>
                                            ))}
                                    </div>

                                    {values.camatSalam.trim() && (
                                        <p>{interp(values.camatSalam)}</p>
                                    )}
                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.camatPembuka)}
                                    </p>

                                    <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9.5px]">
                                        Parameter Lapangan: {previewContext.status_risiko} · ABJ {previewContext.abj}% · HI {previewContext.hi}%
                                    </div>

                                    <div className="border border-slate-900 p-2">
                                        <p className="font-bold">
                                            {interp(values.camatDukunganTitle)}
                                        </p>
                                        <p className="mt-0.5 whitespace-pre-line">
                                            {interp(values.camatDukunganBody)}
                                        </p>
                                    </div>

                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.camatPenutup)}
                                    </p>

                                    <div className="grid grid-cols-2 gap-4 pt-2 text-center text-[10px]">
                                        <div className="flex flex-col items-center">
                                            <p>{previewHeadPrefix}</p>
                                            <p>{previewHeadTitle}</p>
                                            <div className="my-1 flex h-9 items-center justify-center">
                                                {values.headSignatureDataUrl && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={values.headSignatureDataUrl}
                                                        alt="TTD Kepala"
                                                        className="max-h-9 max-w-[100px] object-contain"
                                                    />
                                                )}
                                            </div>
                                            <p className="font-bold underline">
                                                {values.headOfPuskesmasName.trim() ||
                                                    '( ___________________ )'}
                                            </p>
                                            <p className="text-[9px] text-slate-600">
                                                NIP.{' '}
                                                {values.headOfPuskesmasNip.trim() ||
                                                    '......................'}
                                            </p>
                                        </div>
                                        <div className="flex flex-col items-center">
                                            <p>
                                                {previewCity}, {previewDate}
                                            </p>
                                            <p>{previewOfficerTitle}</p>
                                            <div className="my-1 flex h-9 items-center justify-center">
                                                {values.officerSignatureDataUrl && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={values.officerSignatureDataUrl}
                                                        alt="TTD Petugas"
                                                        className="max-h-9 max-w-[100px] object-contain"
                                                    />
                                                )}
                                            </div>
                                            <p className="font-bold underline">
                                                {values.officerName.trim() ||
                                                    '( ___________________ )'}
                                            </p>
                                            <p className="text-[9px] text-slate-600">
                                                NIP.{' '}
                                                {values.officerNip.trim() ||
                                                    '......................'}
                                            </p>
                                        </div>
                                    </div>

                                    {values.camatTembusan.trim() && (
                                        <div className="pt-1 text-[9.5px]">
                                            <p className="font-bold">
                                                Tembusan disampaikan kepada Yth.:
                                            </p>
                                            <p className="whitespace-pre-line">
                                                {interp(values.camatTembusan)}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Live Page Footer */}
                            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-1.5 text-[8.5px] text-slate-500">
                                <span className="truncate">{previewFooter}</span>
                                <span className="shrink-0">Halaman 1 dari 1</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-center gap-4">
                    {!isDefaultsMode && (
                        <div className="flex items-start gap-2.5">
                            <Checkbox
                                id="saveAsDefault"
                                checked={saveAsDefault}
                                onCheckedChange={(checked) =>
                                    setSaveAsDefault(Boolean(checked))
                                }
                                className="mt-0.5"
                            />
                            <div className="space-y-0.5 leading-snug">
                                <Label
                                    htmlFor="saveAsDefault"
                                    className="cursor-pointer text-[13px] font-medium"
                                >
                                    Simpan juga sebagai default{' '}
                                    {puskesmasName ?? 'Puskesmas'}
                                </Label>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Kop surat, gaya, redaksi surat, TTD, dan NIP
                                    akan otomatis dipakai untuk PE &amp; format offline berikutnya.
                                </p>
                            </div>
                        </div>
                    )}
                    {isDefaultsMode && (
                        <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                            <CheckCircle2 className="size-4 text-[var(--accent)]" aria-hidden />
                            Berlaku otomatis untuk Blanko PDF/Excel offline dan seluruh laporan PE baru.
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={resetAllToStandard}
                        disabled={pending}
                    >
                        <RotateCcw className="size-4" aria-hidden />
                        Reset Semua ke Standar
                    </Button>
                    <Button type="submit" disabled={pending}>
                        <Save className="size-4" aria-hidden />
                        {pending ? 'Menyimpan...' : 'Simpan Pengaturan Surat'}
                    </Button>
                </div>
            </div>
        </form>
    );
}
