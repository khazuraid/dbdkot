'use client';

import {
    AlignCenter,
    AlignLeft,
    CheckCircle2,
    FileDown,
    FileSpreadsheet,
    FileText,
    Image as ImageIcon,
    RotateCcw,
    Save,
    Sparkles,
    Type,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import type * as React from 'react';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    savePuskesmasPeDefaultsAction,
    updatePeDocumentMetaAction,
} from '@/app/(dashboard)/pe/actions';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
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
    DEFAULT_KEPADA_PREFIX,
    DEFAULT_PE_BLANKO_SUBTITLE,
    DEFAULT_PE_FOOTER_TEXT,
    DEFAULT_PE_FORM_SUBTITLE,
    DEFAULT_PE_FORM_TITLE,
    DEFAULT_PE_HEAD_PREFIX,
    DEFAULT_PE_LAMPIRAN_FOOTNOTE,
    DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
    DEFAULT_PE_LAMPIRAN_SUBTITLE,
    DEFAULT_PE_LAMPIRAN_TAG,
    DEFAULT_PE_LAMPIRAN_TITLE,
    DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
    DEFAULT_SRIKANDI_HAL,
    DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
    DEFAULT_SRIKANDI_KEPADA_PREFIX,
    DEFAULT_SRIKANDI_LAMPIRAN,
    DEFAULT_SRIKANDI_NAMA_PENGIRIM,
    DEFAULT_SRIKANDI_NIP_PENGIRIM,
    DEFAULT_SRIKANDI_NOMOR,
    DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
    DEFAULT_SRIKANDI_PEMBUKA,
    DEFAULT_SRIKANDI_PENUTUP,
    DEFAULT_SRIKANDI_SALAM,
    DEFAULT_SRIKANDI_SIFAT,
    DEFAULT_SRIKANDI_TANGGAL,
    DEFAULT_SRIKANDI_TEMBUSAN_TITLE,
    DEFAULT_SRIKANDI_TL_TITLE,
    DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
    DEFAULT_SRIKANDI_TUJUAN,
    DEFAULT_TEMBUSAN_TITLE,
    interpolatePeLetterTemplate,
    PE_BANNER_MAX_LENGTH,
    PE_LETTER_VARIABLES,
    type PeBodyFontSize,
    type PeDocFontFamily,
    type PeKopAlign,
    type PeKopBorderStyle,
    type PeKopFontScale,
    type PeKopLogoSize,
    type PeKopMode,
    type PeKopWeight,
    type PeSignerMode,
    SRIKANDI_TTE_VARIABLES,
} from '@/lib/domain/form-contracts';
import { SignatureInput } from './signature-input';

export interface PeLetterEditorValues {
    kopMode: PeKopMode;
    kopBannerDataUrl: string;
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
    kopLogoDataUrl: string;
    kopLogoRightDataUrl: string;
    kopLogoSize: PeKopLogoSize;
    kopLine12Weight: PeKopWeight;
    kopAlign: PeKopAlign;
    kopBorderStyle: PeKopBorderStyle;
    kopFontScale: PeKopFontScale;
    docFontFamily: PeDocFontFamily;
    bodyFontSize: PeBodyFontSize;
    showFooter: boolean;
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
    peFormTitle: string;
    peFormSubtitle: string;
    peBlankoSubtitle: string;
    peLampiranTag: string;
    peLampiranTitle: string;
    peLampiranSubtitle: string;
    peLampiranFootnote: string;
    peCustomNotes: string;
    kadinkesNomor: string;
    kadinkesLampiran: string;
    kadinkesSifat: string;
    kadinkesPerihal: string;
    kadinkesKepadaPrefix: string;
    kadinkesKepada: string;
    kadinkesSalam: string;
    kadinkesPembuka: string;
    kadinkesShowTable: boolean;
    kadinkesShowTindakLanjutBox: boolean;
    kadinkesTindakLanjutTitle: string;
    kadinkesTindakLanjutBody: string;
    kadinkesIsiTambahan: string;
    kadinkesPenutup: string;
    kadinkesTembusanTitle: string;
    kadinkesTembusan: string;
    kadinkesSignerMode: PeSignerMode;
    camatNomor: string;
    camatSifat: string;
    camatLampiran: string;
    camatPerihal: string;
    camatKepadaPrefix: string;
    camatKepada: string;
    camatSalam: string;
    camatPembuka: string;
    camatShowTable: boolean;
    camatShowDukunganBox: boolean;
    camatDukunganTitle: string;
    camatDukunganBody: string;
    camatIsiTambahan: string;
    camatPenutup: string;
    camatTembusanTitle: string;
    camatTembusan: string;
    camatSignerMode: PeSignerMode;
    srikandiTanggalText: string;
    srikandiNomor: string;
    srikandiSifat: string;
    srikandiLampiran: string;
    srikandiHal: string;
    srikandiKepadaPrefix: string;
    srikandiTujuan: string;
    srikandiTujuanKota: string;
    srikandiSalam: string;
    srikandiPembuka: string;
    srikandiShowCaseDetails: boolean;
    srikandiFoggingDateText: string;
    srikandiIncludeLampiranJentik: boolean;
    srikandiShowTable: boolean;
    srikandiShowTindakLanjutBox: boolean;
    srikandiTindakLanjutTitle: string;
    srikandiTindakLanjutBody: string;
    srikandiIsiTambahan: string;
    srikandiPenutup: string;
    srikandiJabatanPengirim: string;
    srikandiTtdPlaceholder: string;
    srikandiNamaPengirim: string;
    srikandiPangkatPengirim: string;
    srikandiNipPengirim: string;
    srikandiTembusanTitle: string;
    srikandiTembusan: string;
    srikandiShowElectronicFooter: boolean;
    srikandiElectronicFooterText: string;
}

export interface PeLetterPreviewContext {
    nomor_laporan: string;
    faskes: string;
    nama_pasien: string;
    umur: string | number;
    nik?: string;
    jenis_kelamin?: string;
    nama_kk?: string;
    alamat: string;
    rt?: string;
    rw?: string;
    rt_rw?: string;
    kelurahan: string;
    kecamatan: string;
    kota: string;
    puskesmas: string;
    tanggal_pe: string;
    tanggal_fogging?: string;
    fogging_recommended?: boolean;
    abj: string;
    hi: string;
    ci: string;
    bi: string;
    rumah_diperiksa?: string | number;
    rumah_positif?: string | number;
    status_risiko: string;
    recommendation?: string;
    lampiran_households_count?: number;
    lampiran_sample_rows?: Array<{
        address: string;
        population: number;
        positive: boolean;
        abateUsed: boolean;
        tpaLabel: string;
    }>;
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

type EditorTab = 'kop' | 'ttd' | 'formulir' | 'kadinkes' | 'camat' | 'srikandi';
type PreviewTab = 'formulir' | 'kadinkes' | 'camat' | 'srikandi';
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
            TextFieldKey | undefined;
        if (key) {
            activeFieldRef.current = { key, el: e.currentTarget };
        }
    }

    function insertVariable(token: string) {
        const target = activeFieldRef.current;
        if (!target) {
            toast.info(
                'Klik salah satu kolom teks terlebih dahulu sebelum menyisipkan variabel.',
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
            const next = current.slice(0, start) + token + current.slice(end);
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
        else if (tab === 'srikandi') setPreviewTab('srikandi');
        else if (tab === 'formulir' || tab === 'kop' || tab === 'ttd') {
            setPreviewTab('formulir');
        }
    }

    function resetFormulirTemplates() {
        setValues((prev) => ({
            ...prev,
            peFormTitle: DEFAULT_PE_FORM_TITLE,
            peFormSubtitle: DEFAULT_PE_FORM_SUBTITLE,
            peBlankoSubtitle: DEFAULT_PE_BLANKO_SUBTITLE,
            peLampiranTag: DEFAULT_PE_LAMPIRAN_TAG,
            peLampiranTitle: DEFAULT_PE_LAMPIRAN_TITLE,
            peLampiranSubtitle: DEFAULT_PE_LAMPIRAN_SUBTITLE,
            peLampiranFootnote: DEFAULT_PE_LAMPIRAN_FOOTNOTE,
            peCustomNotes: '',
        }));
        toast.success('Teks Formulir & Lampiran PE dikembalikan ke standar.');
    }

    function resetKadinkesTemplates() {
        setValues((prev) => ({
            ...prev,
            kadinkesNomor: DEFAULT_KADINKES_NOMOR,
            kadinkesSifat: DEFAULT_KADINKES_SIFAT,
            kadinkesLampiran: DEFAULT_KADINKES_LAMPIRAN,
            kadinkesPerihal: DEFAULT_KADINKES_PERIHAL,
            kadinkesKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            kadinkesKepada: DEFAULT_KADINKES_KEPADA,
            kadinkesSalam: DEFAULT_KADINKES_SALAM,
            kadinkesPembuka: DEFAULT_KADINKES_PEMBUKA,
            kadinkesShowTable: true,
            kadinkesShowTindakLanjutBox: true,
            kadinkesTindakLanjutTitle: DEFAULT_KADINKES_TL_TITLE,
            kadinkesTindakLanjutBody: '',
            kadinkesIsiTambahan: '',
            kadinkesPenutup: DEFAULT_KADINKES_PENUTUP,
            kadinkesTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            kadinkesTembusan: '',
            kadinkesSignerMode: 'head_only',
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
            camatKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            camatKepada: DEFAULT_CAMAT_KEPADA,
            camatSalam: DEFAULT_CAMAT_SALAM,
            camatPembuka: DEFAULT_CAMAT_PEMBUKA,
            camatShowTable: true,
            camatShowDukunganBox: true,
            camatDukunganTitle: DEFAULT_CAMAT_DUKUNGAN_TITLE,
            camatDukunganBody: DEFAULT_CAMAT_DUKUNGAN_BODY,
            camatIsiTambahan: '',
            camatPenutup: DEFAULT_CAMAT_PENUTUP,
            camatTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            camatTembusan: '',
            camatSignerMode: 'both',
        }));
        toast.success('Teks Surat Camat & Lurah dikembalikan ke standar.');
    }

    function resetSrikandiTemplates() {
        setValues((prev) => ({
            ...prev,
            srikandiTanggalText: DEFAULT_SRIKANDI_TANGGAL,
            srikandiNomor: DEFAULT_SRIKANDI_NOMOR,
            srikandiSifat: DEFAULT_SRIKANDI_SIFAT,
            srikandiLampiran: DEFAULT_SRIKANDI_LAMPIRAN,
            srikandiHal: DEFAULT_SRIKANDI_HAL,
            srikandiKepadaPrefix: DEFAULT_SRIKANDI_KEPADA_PREFIX,
            srikandiTujuan: DEFAULT_SRIKANDI_TUJUAN,
            srikandiTujuanKota: '',
            srikandiSalam: DEFAULT_SRIKANDI_SALAM,
            srikandiPembuka: DEFAULT_SRIKANDI_PEMBUKA,
            srikandiShowCaseDetails: true,
            srikandiFoggingDateText: '',
            srikandiIncludeLampiranJentik: true,
            srikandiShowTable: false,
            srikandiShowTindakLanjutBox: false,
            srikandiTindakLanjutTitle: DEFAULT_SRIKANDI_TL_TITLE,
            srikandiTindakLanjutBody: '',
            srikandiIsiTambahan: '',
            srikandiPenutup: DEFAULT_SRIKANDI_PENUTUP,
            srikandiJabatanPengirim: DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
            srikandiTtdPlaceholder: DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
            srikandiNamaPengirim: DEFAULT_SRIKANDI_NAMA_PENGIRIM,
            srikandiPangkatPengirim: DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
            srikandiNipPengirim: DEFAULT_SRIKANDI_NIP_PENGIRIM,
            srikandiTembusanTitle: DEFAULT_SRIKANDI_TEMBUSAN_TITLE,
            srikandiTembusan: '',
            srikandiShowElectronicFooter: false,
            srikandiElectronicFooterText: DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
        }));
        toast.success('Format Surat SRIKANDI TTE dikembalikan ke standar.');
    }

    function resetAllToStandard() {
        setValues((prev) => ({
            ...prev,
            kopMode: 'text',
            kopLine1: placeholders.kopLine1,
            kopLine2: placeholders.kopLine2,
            kopLine3: placeholders.kopLine3,
            kopSub: placeholders.kopSub,
            kopLogoSize: 'md',
            kopLine12Weight: 'bold',
            kopAlign: 'center',
            kopBorderStyle: 'double',
            kopFontScale: 'md',
            docFontFamily: 'Helvetica',
            bodyFontSize: 'md',
            showFooter: true,
            footerText: DEFAULT_PE_FOOTER_TEXT,
            signatureCity: placeholders.signatureCity,
            letterDateText: '',
            headPrefix: DEFAULT_PE_HEAD_PREFIX,
            headTitle: placeholders.headTitle,
            officerTitle: placeholders.officerTitle,
            lampiranOfficerTitle: DEFAULT_PE_LAMPIRAN_OFFICER_TITLE,
            peFormTitle: DEFAULT_PE_FORM_TITLE,
            peFormSubtitle: DEFAULT_PE_FORM_SUBTITLE,
            peBlankoSubtitle: DEFAULT_PE_BLANKO_SUBTITLE,
            peLampiranTag: DEFAULT_PE_LAMPIRAN_TAG,
            peLampiranTitle: DEFAULT_PE_LAMPIRAN_TITLE,
            peLampiranSubtitle: DEFAULT_PE_LAMPIRAN_SUBTITLE,
            peLampiranFootnote: DEFAULT_PE_LAMPIRAN_FOOTNOTE,
            peCustomNotes: '',
            kadinkesNomor: DEFAULT_KADINKES_NOMOR,
            kadinkesSifat: DEFAULT_KADINKES_SIFAT,
            kadinkesLampiran: DEFAULT_KADINKES_LAMPIRAN,
            kadinkesPerihal: DEFAULT_KADINKES_PERIHAL,
            kadinkesKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            kadinkesKepada: DEFAULT_KADINKES_KEPADA,
            kadinkesSalam: DEFAULT_KADINKES_SALAM,
            kadinkesPembuka: DEFAULT_KADINKES_PEMBUKA,
            kadinkesShowTable: true,
            kadinkesShowTindakLanjutBox: true,
            kadinkesTindakLanjutTitle: DEFAULT_KADINKES_TL_TITLE,
            kadinkesTindakLanjutBody: '',
            kadinkesIsiTambahan: '',
            kadinkesPenutup: DEFAULT_KADINKES_PENUTUP,
            kadinkesTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            kadinkesTembusan: '',
            kadinkesSignerMode: 'head_only',
            camatNomor: DEFAULT_CAMAT_NOMOR,
            camatSifat: DEFAULT_CAMAT_SIFAT,
            camatLampiran: DEFAULT_CAMAT_LAMPIRAN,
            camatPerihal: DEFAULT_CAMAT_PERIHAL,
            camatKepadaPrefix: DEFAULT_KEPADA_PREFIX,
            camatKepada: DEFAULT_CAMAT_KEPADA,
            camatSalam: DEFAULT_CAMAT_SALAM,
            camatPembuka: DEFAULT_CAMAT_PEMBUKA,
            camatShowTable: true,
            camatShowDukunganBox: true,
            camatDukunganTitle: DEFAULT_CAMAT_DUKUNGAN_TITLE,
            camatDukunganBody: DEFAULT_CAMAT_DUKUNGAN_BODY,
            camatIsiTambahan: '',
            camatPenutup: DEFAULT_CAMAT_PENUTUP,
            camatTembusanTitle: DEFAULT_TEMBUSAN_TITLE,
            camatTembusan: '',
            camatSignerMode: 'both',
            srikandiTanggalText: DEFAULT_SRIKANDI_TANGGAL,
            srikandiNomor: DEFAULT_SRIKANDI_NOMOR,
            srikandiSifat: DEFAULT_SRIKANDI_SIFAT,
            srikandiLampiran: DEFAULT_SRIKANDI_LAMPIRAN,
            srikandiHal: DEFAULT_SRIKANDI_HAL,
            srikandiKepadaPrefix: DEFAULT_SRIKANDI_KEPADA_PREFIX,
            srikandiTujuan: DEFAULT_SRIKANDI_TUJUAN,
            srikandiTujuanKota: '',
            srikandiSalam: DEFAULT_SRIKANDI_SALAM,
            srikandiPembuka: DEFAULT_SRIKANDI_PEMBUKA,
            srikandiShowCaseDetails: true,
            srikandiFoggingDateText: '',
            srikandiIncludeLampiranJentik: true,
            srikandiShowTable: false,
            srikandiShowTindakLanjutBox: false,
            srikandiTindakLanjutTitle: DEFAULT_SRIKANDI_TL_TITLE,
            srikandiTindakLanjutBody: '',
            srikandiIsiTambahan: '',
            srikandiPenutup: DEFAULT_SRIKANDI_PENUTUP,
            srikandiJabatanPengirim: DEFAULT_SRIKANDI_JABATAN_PENGIRIM,
            srikandiTtdPlaceholder: DEFAULT_SRIKANDI_TTD_PLACEHOLDER,
            srikandiNamaPengirim: DEFAULT_SRIKANDI_NAMA_PENGIRIM,
            srikandiPangkatPengirim: DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
            srikandiNipPengirim: DEFAULT_SRIKANDI_NIP_PENGIRIM,
            srikandiTembusanTitle: DEFAULT_SRIKANDI_TEMBUSAN_TITLE,
            srikandiTembusan: '',
            srikandiShowElectronicFooter: false,
            srikandiElectronicFooterText: DEFAULT_SRIKANDI_ELECTRONIC_FOOTER,
        }));
        toast.success(
            'Seluruh gaya, kop, dan redaksi surat dikembalikan ke standar (gambar & TTD dipertahankan).',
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
        nik: previewContext.nik ?? '-',
        jenis_kelamin: previewContext.jenis_kelamin ?? '-',
        nama_kk: previewContext.nama_kk ?? '-',
        alamat: previewContext.alamat,
        rt: previewContext.rt ?? '-',
        rw: previewContext.rw ?? '-',
        rt_rw: previewContext.rt_rw ?? '-',
        kelurahan: previewContext.kelurahan,
        kecamatan: previewContext.kecamatan,
        kota: previewContext.kota,
        puskesmas: previewContext.puskesmas,
        tanggal_pe: previewContext.tanggal_pe,
        tanggal_fogging:
            values.srikandiFoggingDateText.trim() ||
            previewContext.tanggal_fogging ||
            '........................................',
        abj: previewContext.abj,
        hi: previewContext.hi,
        ci: previewContext.ci,
        bi: previewContext.bi,
        rumah_diperiksa: previewContext.rumah_diperiksa ?? 40,
        rumah_positif: previewContext.rumah_positif ?? 0,
        status_risiko: previewContext.status_risiko,
        petugas_pe: values.officerName.trim() || '-',
        kepala_puskesmas: values.headOfPuskesmasName.trim() || '-',
    };
    const interp = (tpl: string) => interpolatePeLetterTemplate(tpl, varsMap);

    const previewLine1 = values.kopLine1.trim() || placeholders.kopLine1;
    const previewLine2 = values.kopLine2.trim() || placeholders.kopLine2;
    const previewLine3 = values.kopLine3.trim() || placeholders.kopLine3;
    const previewSubLines = (values.kopSub.trim() || placeholders.kopSub)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    const previewCity =
        values.signatureCity.trim() || placeholders.signatureCity;
    const previewDate =
        values.letterDateText.trim() || previewContext.tanggal_pe;
    const previewHeadPrefix =
        values.headPrefix.trim() || DEFAULT_PE_HEAD_PREFIX;
    const previewHeadTitle = values.headTitle.trim() || placeholders.headTitle;
    const previewOfficerTitle =
        values.officerTitle.trim() || placeholders.officerTitle;
    const previewFooter = values.footerText.trim() || DEFAULT_PE_FOOTER_TEXT;

    const kopScaleClass =
        values.kopFontScale === 'sm'
            ? {
                  l1: 'text-[9.5px]',
                  l2: 'text-[11px]',
                  l3: 'text-[10px]',
                  sub: 'text-[8px]',
              }
            : values.kopFontScale === 'lg'
              ? {
                    l1: 'text-[11.5px]',
                    l2: 'text-[13px]',
                    l3: 'text-[12px]',
                    sub: 'text-[9.5px]',
                }
              : {
                    l1: 'text-[10.5px]',
                    l2: 'text-[12px]',
                    l3: 'text-[11px]',
                    sub: 'text-[8.5px]',
                };

    const logoBoxClass =
        values.kopLogoSize === 'sm'
            ? 'size-9'
            : values.kopLogoSize === 'lg'
              ? 'size-14'
              : 'size-11';

    const previewBodySizeClass =
        values.bodyFontSize === 'sm'
            ? 'text-[9.5px]'
            : values.bodyFontSize === 'lg'
              ? 'text-[11.5px]'
              : 'text-[10.5px]';

    const previewFontClass =
        values.docFontFamily === 'Times-Roman' ? 'font-serif' : 'font-sans';

    const variableChipBar = (
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-foreground">
                <Sparkles
                    className="size-3.5 text-[var(--accent)]"
                    aria-hidden
                />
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

    const srikandiChipBar = (
        <div className="space-y-3">
            <div className="rounded-[var(--radius-control)] border border-sky-500/30 bg-sky-500/5 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                    <Sparkles className="size-3.5 text-sky-600" aria-hidden />
                    Placeholder SRIKANDI TTE (otomatis diisi oleh sistem
                    SRIKANDI saat unggah DOCX):
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {SRIKANDI_TTE_VARIABLES.map((v) => (
                        <button
                            key={v.token}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => insertVariable(v.token)}
                            title={`Sisipkan ${v.token} (${v.label})`}
                            className="rounded border border-sky-500/35 bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-sky-700 transition-colors hover:border-sky-600 hover:bg-sky-500/10 dark:text-sky-300"
                        >
                            {v.token}
                        </button>
                    ))}
                </div>
            </div>
            {variableChipBar}
        </div>
    );

    const renderDualSigners = () => (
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
                    {values.officerName.trim() || '( ___________________ )'}
                </p>
                <p className="text-[9px] text-slate-600">
                    NIP. {values.officerNip.trim() || '......................'}
                </p>
            </div>
        </div>
    );

    const renderSingleHeadSigner = () => (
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
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* Top Bar */}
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
                                    <FileText
                                        className="size-3.5 text-rose-600"
                                        aria-hidden
                                    />
                                    Pratinjau Blanko PDF
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/srikandi-template${qs}${qs ? '&' : '?'}preview=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText
                                        className="size-3.5 text-sky-600"
                                        aria-hidden
                                    />
                                    PDF SRIKANDI TTE
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/template/docx${qs}`}
                                    download
                                >
                                    <FileDown
                                        className="size-3.5 text-sky-600"
                                        aria-hidden
                                    />
                                    DOCX SRIKANDI (.docx)
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/template/excel${qs}`}
                                    download
                                >
                                    <FileSpreadsheet
                                        className="size-3.5 text-emerald-600"
                                        aria-hidden
                                    />
                                    Template Excel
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
                                    <FileDown
                                        className="size-3.5 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    Berkas Lengkap PDF
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-srikandi/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText
                                        className="size-3.5 text-sky-600"
                                        aria-hidden
                                    />
                                    PDF SRIKANDI TTE
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/${peId}/docx?kind=surat-srikandi`}
                                    download
                                >
                                    <FileDown
                                        className="size-3.5 text-sky-600"
                                        aria-hidden
                                    />
                                    DOCX SRIKANDI
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-kadinkes/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText
                                        className="size-3.5 text-rose-600"
                                        aria-hidden
                                    />
                                    PDF Kadinkes
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/${peId}/docx?kind=surat-kadinkes`}
                                    download
                                >
                                    <FileDown
                                        className="size-3.5 text-rose-600"
                                        aria-hidden
                                    />
                                    DOCX Kadinkes
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/pdf/surat-camat-lurah/${peId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <FileText
                                        className="size-3.5 text-amber-600"
                                        aria-hidden
                                    />
                                    PDF Camat
                                </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                                <a
                                    href={`/api/export/pe/${peId}/docx?kind=surat-camat-lurah`}
                                    download
                                >
                                    <FileDown
                                        className="size-3.5 text-amber-600"
                                        aria-hidden
                                    />
                                    DOCX Camat
                                </a>
                            </Button>
                        </>
                    ) : null}
                </div>
            </div>

            {/* Main 2-column Editor + Sticky Live Preview */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="xl:col-span-7">
                    <Panel padded>
                        <Tabs
                            value={editorTab}
                            onValueChange={handleEditorTabChange}
                            className="space-y-4"
                        >
                            <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-6">
                                <TabsTrigger
                                    value="kop"
                                    className="py-1.5 text-xs"
                                >
                                    1. Kop &amp; Gaya
                                </TabsTrigger>
                                <TabsTrigger
                                    value="ttd"
                                    className="py-1.5 text-xs"
                                >
                                    2. Penandatangan
                                </TabsTrigger>
                                <TabsTrigger
                                    value="formulir"
                                    className="py-1.5 text-xs"
                                >
                                    3. Formulir PE
                                </TabsTrigger>
                                <TabsTrigger
                                    value="kadinkes"
                                    className="py-1.5 text-xs"
                                >
                                    4. Kadinkes
                                </TabsTrigger>
                                <TabsTrigger
                                    value="camat"
                                    className="py-1.5 text-xs"
                                >
                                    5. Camat/Lurah
                                </TabsTrigger>
                                <TabsTrigger
                                    value="srikandi"
                                    className="py-1.5 text-xs"
                                >
                                    6. SRIKANDI TTE
                                </TabsTrigger>
                            </TabsList>

                            {/* TAB 1: Kop & Gaya */}
                            <TabsContent value="kop" className="space-y-4">
                                <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                                    <Label className="text-[12.5px] font-semibold">
                                        Mode Kop Surat Dokumen
                                    </Label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={
                                                values.kopMode === 'text'
                                                    ? 'default'
                                                    : 'outline'
                                            }
                                            onClick={() =>
                                                setField('kopMode', 'text')
                                            }
                                        >
                                            <Type
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            Teks &amp; Logo Terpisah
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={
                                                values.kopMode === 'banner'
                                                    ? 'default'
                                                    : 'outline'
                                            }
                                            onClick={() =>
                                                setField('kopMode', 'banner')
                                            }
                                        >
                                            <ImageIcon
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                            Upload Gambar Kop Utuh
                                        </Button>
                                    </div>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Pilih &quot;Upload Gambar Kop Utuh&quot;
                                        jika instansi sudah memiliki file gambar
                                        kop surat siap pakai.
                                    </p>
                                </div>

                                {values.kopMode === 'banner' ? (
                                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                        <SignatureInput
                                            id="kopBanner"
                                            label="Gambar Banner Kop Surat Utuh (PNG / JPG)"
                                            value={values.kopBannerDataUrl}
                                            onChange={(val) =>
                                                setField(
                                                    'kopBannerDataUrl',
                                                    val,
                                                )
                                            }
                                            allowDraw={false}
                                            widePreview
                                            maxWidth={1200}
                                            maxHeight={300}
                                            maxLength={PE_BANNER_MAX_LENGTH}
                                            hint="Lebar penuh, proporsional (mis. 1200×250px)"
                                        />
                                    </div>
                                ) : (
                                    <>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="kopLine1">
                                                    Baris 1 (Instansi
                                                    Pemerintah)
                                                </Label>
                                                <Input
                                                    id="kopLine1"
                                                    value={values.kopLine1}
                                                    onChange={(e) =>
                                                        setField(
                                                            'kopLine1',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder={
                                                        placeholders.kopLine1
                                                    }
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
                                                        setField(
                                                            'kopLine2',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder={
                                                        placeholders.kopLine2
                                                    }
                                                    maxLength={160}
                                                />
                                            </div>
                                            <div className="space-y-1.5 sm:col-span-2">
                                                <Label htmlFor="kopLine3">
                                                    Baris 3 (Nama UPTD /
                                                    Puskesmas)
                                                </Label>
                                                <Input
                                                    id="kopLine3"
                                                    value={values.kopLine3}
                                                    onChange={(e) =>
                                                        setField(
                                                            'kopLine3',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder={
                                                        placeholders.kopLine3
                                                    }
                                                    maxLength={160}
                                                />
                                            </div>
                                            <div className="space-y-1.5 sm:col-span-2">
                                                <Label htmlFor="kopSub">
                                                    Baris 4+ (Alamat, Telepon,
                                                    Email, Website — tekan Enter
                                                    untuk baris baru)
                                                </Label>
                                                <Textarea
                                                    id="kopSub"
                                                    rows={3}
                                                    value={values.kopSub}
                                                    onChange={(e) =>
                                                        setField(
                                                            'kopSub',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder={
                                                        'Jl. Sudarsono No 04 Telp. (0231) 211548\nEmail: puskesmaskesambi@cirebonkota.go.id Website: puskesmaskesambi.cirebonkota.go.id'
                                                    }
                                                    maxLength={600}
                                                />
                                            </div>
                                        </div>

                                        <div className="grid gap-4 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
                                            <SignatureInput
                                                id="kopLogoLeft"
                                                label="Logo Kop Kiri (Pemda / Daerah)"
                                                value={values.kopLogoDataUrl}
                                                onChange={(val) =>
                                                    setField(
                                                        'kopLogoDataUrl',
                                                        val,
                                                    )
                                                }
                                                allowDraw={false}
                                                maxWidth={260}
                                                maxHeight={260}
                                                hint="PNG/JPG, sisi kiri kop"
                                            />
                                            <SignatureInput
                                                id="kopLogoRight"
                                                label="Logo Kop Kanan (Bakti Husada / Opsional)"
                                                value={
                                                    values.kopLogoRightDataUrl
                                                }
                                                onChange={(val) =>
                                                    setField(
                                                        'kopLogoRightDataUrl',
                                                        val,
                                                    )
                                                }
                                                allowDraw={false}
                                                maxWidth={260}
                                                maxHeight={260}
                                                hint="PNG/JPG, sisi kanan kop"
                                            />
                                        </div>

                                        <div className="grid gap-3 border-t border-[var(--rule)] pt-4 sm:grid-cols-3">
                                            <div className="space-y-1.5">
                                                <Label>Perataan Teks Kop</Label>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant={
                                                            values.kopAlign ===
                                                            'center'
                                                                ? 'default'
                                                                : 'outline'
                                                        }
                                                        onClick={() =>
                                                            setField(
                                                                'kopAlign',
                                                                'center',
                                                            )
                                                        }
                                                    >
                                                        <AlignCenter
                                                            className="size-3.5"
                                                            aria-hidden
                                                        />
                                                        Tengah
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant={
                                                            values.kopAlign ===
                                                            'left'
                                                                ? 'default'
                                                                : 'outline'
                                                        }
                                                        onClick={() =>
                                                            setField(
                                                                'kopAlign',
                                                                'left',
                                                            )
                                                        }
                                                    >
                                                        <AlignLeft
                                                            className="size-3.5"
                                                            aria-hidden
                                                        />
                                                        Kiri
                                                    </Button>
                                                </div>
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="kopLogoSize">
                                                    Ukuran Logo Kop
                                                </Label>
                                                <select
                                                    id="kopLogoSize"
                                                    value={values.kopLogoSize}
                                                    onChange={(e) =>
                                                        setField(
                                                            'kopLogoSize',
                                                            e.target
                                                                .value as PeKopLogoSize,
                                                        )
                                                    }
                                                    className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                                >
                                                    <option value="sm">
                                                        Kecil (36px)
                                                    </option>
                                                    <option value="md">
                                                        Sedang (48px)
                                                    </option>
                                                    <option value="lg">
                                                        Besar (62px)
                                                    </option>
                                                </select>
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="kopLine12Weight">
                                                    Ketebalan Baris 1–2
                                                </Label>
                                                <select
                                                    id="kopLine12Weight"
                                                    value={
                                                        values.kopLine12Weight
                                                    }
                                                    onChange={(e) =>
                                                        setField(
                                                            'kopLine12Weight',
                                                            e.target
                                                                .value as PeKopWeight,
                                                        )
                                                    }
                                                    className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                                >
                                                    <option value="bold">
                                                        Tebal (Bold)
                                                    </option>
                                                    <option value="normal">
                                                        Normal (Baris 3 tetap
                                                        Bold)
                                                    </option>
                                                </select>
                                            </div>
                                        </div>
                                    </>
                                )}

                                {/* Global Document Typography & Border */}
                                <div className="grid gap-3 border-t border-[var(--rule)] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kopBorderStyle">
                                            Garis Pembatas Kop
                                        </Label>
                                        <select
                                            id="kopBorderStyle"
                                            value={values.kopBorderStyle}
                                            onChange={(e) =>
                                                setField(
                                                    'kopBorderStyle',
                                                    e.target
                                                        .value as PeKopBorderStyle,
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
                                            <option value="none">
                                                Tanpa Garis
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
                                                    e.target
                                                        .value as PeKopFontScale,
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                        >
                                            <option value="sm">Ringkas</option>
                                            <option value="md">Standar</option>
                                            <option value="lg">Besar</option>
                                        </select>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="docFontFamily">
                                            Jenis Huruf PDF
                                        </Label>
                                        <select
                                            id="docFontFamily"
                                            value={values.docFontFamily}
                                            onChange={(e) =>
                                                setField(
                                                    'docFontFamily',
                                                    e.target
                                                        .value as PeDocFontFamily,
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                        >
                                            <option value="Helvetica">
                                                Sans-Serif (Modern)
                                            </option>
                                            <option value="Times-Roman">
                                                Times (Resmi Dinas)
                                            </option>
                                        </select>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="bodyFontSize">
                                            Ukuran Huruf Isi
                                        </Label>
                                        <select
                                            id="bodyFontSize"
                                            value={values.bodyFontSize}
                                            onChange={(e) =>
                                                setField(
                                                    'bodyFontSize',
                                                    e.target
                                                        .value as PeBodyFontSize,
                                                )
                                            }
                                            className="h-9 w-full rounded-[var(--radius-control)] border border-border bg-[var(--raised)] px-2.5 text-[13px] text-foreground"
                                        >
                                            <option value="sm">
                                                Kecil (8.8pt)
                                            </option>
                                            <option value="md">
                                                Standar (9.5pt)
                                            </option>
                                            <option value="lg">
                                                Besar (10.5pt)
                                            </option>
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="showFooter"
                                            checked={values.showFooter}
                                            onCheckedChange={(checked) =>
                                                setField(
                                                    'showFooter',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="showFooter"
                                            className="cursor-pointer text-[13px]"
                                        >
                                            Tampilkan Footer Halaman &amp; Nomor
                                            Halaman PDF
                                        </Label>
                                    </div>
                                    {values.showFooter && (
                                        <div className="space-y-1.5">
                                            <Label htmlFor="footerText">
                                                Teks Footer Halaman PDF
                                            </Label>
                                            <Input
                                                id="footerText"
                                                value={values.footerText}
                                                onChange={(e) =>
                                                    setField(
                                                        'footerText',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={
                                                    DEFAULT_PE_FOOTER_TEXT
                                                }
                                                maxLength={180}
                                            />
                                        </div>
                                    )}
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
                                            placeholder={
                                                placeholders.signatureCity
                                            }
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
                                                placeholder={
                                                    DEFAULT_PE_HEAD_PREFIX
                                                }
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
                                                placeholder={
                                                    placeholders.headTitle
                                                }
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="headOfPuskesmasName">
                                                Nama Kepala Puskesmas
                                            </Label>
                                            <Input
                                                id="headOfPuskesmasName"
                                                value={
                                                    values.headOfPuskesmasName
                                                }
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
                                                value={
                                                    values.headOfPuskesmasNip
                                                }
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

                                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                        <p className="text-[12.5px] font-semibold text-foreground">
                                            Penandatangan 2 (Petugas PE)
                                        </p>
                                        <div className="space-y-1">
                                            <Label htmlFor="officerTitle">
                                                Jabatan pada Formulir &amp;
                                                Surat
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
                                                placeholder={
                                                    placeholders.officerTitle
                                                }
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="lampiranOfficerTitle">
                                                Jabatan pada Lampiran 1 (40
                                                Rumah)
                                            </Label>
                                            <Input
                                                id="lampiranOfficerTitle"
                                                value={
                                                    values.lampiranOfficerTitle
                                                }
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
                                            value={
                                                values.officerSignatureDataUrl
                                            }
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

                            {/* TAB 3: Formulir & Lampiran PE */}
                            <TabsContent value="formulir" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Ubah judul, sub-judul, catatan kaki,
                                        serta kotak catatan khusus pada Formulir
                                        PE, Blanko Offline, dan Lampiran 1.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={resetFormulirTemplates}
                                    >
                                        <RotateCcw
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Reset Teks Formulir PE
                                    </Button>
                                </div>

                                {variableChipBar}

                                <div className="space-y-1.5">
                                    <Label htmlFor="peFormTitle">
                                        Judul Utama Formulir PE
                                    </Label>
                                    <Input
                                        id="peFormTitle"
                                        data-field-key="peFormTitle"
                                        value={values.peFormTitle}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'peFormTitle',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={200}
                                    />
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="peFormSubtitle">
                                            Sub-judul Formulir PE (Hasil Kasus)
                                        </Label>
                                        <Input
                                            id="peFormSubtitle"
                                            data-field-key="peFormSubtitle"
                                            value={values.peFormSubtitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peFormSubtitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={240}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="peBlankoSubtitle">
                                            Sub-judul Blanko Offline
                                        </Label>
                                        <Input
                                            id="peBlankoSubtitle"
                                            data-field-key="peBlankoSubtitle"
                                            value={values.peBlankoSubtitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peBlankoSubtitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={240}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3 border-t border-[var(--rule)] pt-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="peLampiranTag">
                                            Label Sudut Kiri Lampiran 1
                                        </Label>
                                        <Input
                                            id="peLampiranTag"
                                            data-field-key="peLampiranTag"
                                            value={values.peLampiranTag}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peLampiranTag',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="peLampiranTitle">
                                            Judul Utama Lampiran 1
                                        </Label>
                                        <Input
                                            id="peLampiranTitle"
                                            data-field-key="peLampiranTitle"
                                            value={values.peLampiranTitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peLampiranTitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={200}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="peLampiranSubtitle">
                                            Sub-judul Lampiran 1
                                        </Label>
                                        <Input
                                            id="peLampiranSubtitle"
                                            data-field-key="peLampiranSubtitle"
                                            value={values.peLampiranSubtitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peLampiranSubtitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={240}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="peLampiranFootnote">
                                            Catatan Kaki Kriteria Positif (**)
                                            pada Lampiran 1
                                        </Label>
                                        <Textarea
                                            id="peLampiranFootnote"
                                            data-field-key="peLampiranFootnote"
                                            rows={2}
                                            value={values.peLampiranFootnote}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'peLampiranFootnote',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={400}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5 border-t border-[var(--rule)] pt-4">
                                    <Label htmlFor="peCustomNotes">
                                        Kotak Catatan Khusus / Tambahan
                                        (Opsional, tampil di Formulir PE sebelum
                                        TTD)
                                    </Label>
                                    <Textarea
                                        id="peCustomNotes"
                                        data-field-key="peCustomNotes"
                                        rows={3}
                                        value={values.peCustomNotes}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'peCustomNotes',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Tambahkan catatan khusus puskesmas/tim surveilans bila diperlukan..."
                                        maxLength={1500}
                                    />
                                </div>
                            </TabsContent>

                            {/* TAB 4: Surat Kadinkes */}
                            <TabsContent value="kadinkes" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Kustomisasi penuh redaksi, tabel, kotak
                                        tindak lanjut, paragraf tambahan, &amp;
                                        penandatangan Surat Kadinkes.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={resetKadinkesTemplates}
                                    >
                                        <RotateCcw
                                            className="size-3.5"
                                            aria-hidden
                                        />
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
                                            Lampiran (kosongkan untuk
                                            sembunyikan)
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

                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesKepadaPrefix">
                                            Awalan Tujuan
                                        </Label>
                                        <Input
                                            id="kadinkesKepadaPrefix"
                                            data-field-key="kadinkesKepadaPrefix"
                                            value={values.kadinkesKepadaPrefix}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesKepadaPrefix',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Kepada Yth. (atau kosong)"
                                            maxLength={80}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kadinkesSalam">
                                            Salam Pembuka (atau kosong)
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
                                    <Label htmlFor="kadinkesKepada">
                                        Tujuan Surat
                                    </Label>
                                    <Textarea
                                        id="kadinkesKepada"
                                        data-field-key="kadinkesKepada"
                                        rows={2}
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

                                <div className="grid gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3 sm:grid-cols-3">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="kadinkesShowTable"
                                            checked={values.kadinkesShowTable}
                                            onCheckedChange={(checked) =>
                                                setField(
                                                    'kadinkesShowTable',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="kadinkesShowTable"
                                            className="cursor-pointer text-xs"
                                        >
                                            Tampilkan Tabel Indikator
                                        </Label>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="kadinkesShowTindakLanjutBox"
                                            checked={
                                                values.kadinkesShowTindakLanjutBox
                                            }
                                            onCheckedChange={(checked) =>
                                                setField(
                                                    'kadinkesShowTindakLanjutBox',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="kadinkesShowTindakLanjutBox"
                                            className="cursor-pointer text-xs"
                                        >
                                            Tampilkan Kotak Tindak Lanjut
                                        </Label>
                                    </div>
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="kadinkesSignerMode"
                                            className="text-xs"
                                        >
                                            Penandatangan Surat
                                        </Label>
                                        <select
                                            id="kadinkesSignerMode"
                                            value={values.kadinkesSignerMode}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesSignerMode',
                                                    e.target
                                                        .value as PeSignerMode,
                                                )
                                            }
                                            className="h-8 w-full rounded-[var(--radius-control)] border border-border bg-[var(--surface)] px-2 text-xs text-foreground"
                                        >
                                            <option value="head_only">
                                                Kepala Puskesmas Saja
                                            </option>
                                            <option value="both">
                                                2 Kolom (Kepala &amp; Petugas)
                                            </option>
                                        </select>
                                    </div>
                                </div>

                                {values.kadinkesShowTindakLanjutBox && (
                                    <div className="grid gap-3">
                                        <div className="space-y-1.5">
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
                                        <div className="space-y-1.5">
                                            <Label htmlFor="kadinkesTindakLanjutBody">
                                                Isi Tindak Lanjut Khusus
                                                (kosongkan untuk rekomendasi
                                                otomatis PE)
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
                                )}

                                <div className="space-y-1.5">
                                    <Label htmlFor="kadinkesIsiTambahan">
                                        Paragraf Isi Bebas / Tambahan (Opsional,
                                        cocok jika tabel disembunyikan atau
                                        butuh penjelasan ekstra)
                                    </Label>
                                    <Textarea
                                        id="kadinkesIsiTambahan"
                                        data-field-key="kadinkesIsiTambahan"
                                        rows={3}
                                        value={values.kadinkesIsiTambahan}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'kadinkesIsiTambahan',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Tulis paragraf tambahan bebas (mendukung variabel seperti {{abj}}, {{alamat}}, {{petugas_pe}})..."
                                        maxLength={3000}
                                    />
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

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="kadinkesTembusanTitle">
                                            Judul Tembusan
                                        </Label>
                                        <Input
                                            id="kadinkesTembusanTitle"
                                            data-field-key="kadinkesTembusanTitle"
                                            value={values.kadinkesTembusanTitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'kadinkesTembusanTitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="kadinkesTembusan">
                                            Daftar Tembusan (Opsional, 1 baris
                                            per tujuan)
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
                                </div>
                            </TabsContent>

                            {/* TAB 5: Surat Camat & Lurah */}
                            <TabsContent value="camat" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Kustomisasi penuh redaksi, tabel, kotak
                                        dukungan, paragraf tambahan, &amp;
                                        penandatangan Surat Camat &amp; Lurah.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={resetCamatTemplates}
                                    >
                                        <RotateCcw
                                            className="size-3.5"
                                            aria-hidden
                                        />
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
                                            Sifat (atau kosong)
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

                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatKepadaPrefix">
                                            Awalan Tujuan
                                        </Label>
                                        <Input
                                            id="camatKepadaPrefix"
                                            data-field-key="camatKepadaPrefix"
                                            value={values.camatKepadaPrefix}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatKepadaPrefix',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Kepada Yth. (atau kosong)"
                                            maxLength={80}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="camatSalam">
                                            Salam Pembuka (atau kosong)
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
                                    <Label htmlFor="camatKepada">
                                        Tujuan Surat
                                    </Label>
                                    <Textarea
                                        id="camatKepada"
                                        data-field-key="camatKepada"
                                        rows={2}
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

                                <div className="grid gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3 sm:grid-cols-3">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="camatShowTable"
                                            checked={values.camatShowTable}
                                            onCheckedChange={(checked) =>
                                                setField(
                                                    'camatShowTable',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="camatShowTable"
                                            className="cursor-pointer text-xs"
                                        >
                                            Tampilkan Tabel Parameter
                                        </Label>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="camatShowDukunganBox"
                                            checked={
                                                values.camatShowDukunganBox
                                            }
                                            onCheckedChange={(checked) =>
                                                setField(
                                                    'camatShowDukunganBox',
                                                    Boolean(checked),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="camatShowDukunganBox"
                                            className="cursor-pointer text-xs"
                                        >
                                            Tampilkan Kotak Dukungan
                                        </Label>
                                    </div>
                                    <div className="space-y-1">
                                        <Label
                                            htmlFor="camatSignerMode"
                                            className="text-xs"
                                        >
                                            Penandatangan Surat
                                        </Label>
                                        <select
                                            id="camatSignerMode"
                                            value={values.camatSignerMode}
                                            onChange={(e) =>
                                                setField(
                                                    'camatSignerMode',
                                                    e.target
                                                        .value as PeSignerMode,
                                                )
                                            }
                                            className="h-8 w-full rounded-[var(--radius-control)] border border-border bg-[var(--surface)] px-2 text-xs text-foreground"
                                        >
                                            <option value="both">
                                                2 Kolom (Kepala &amp; Petugas)
                                            </option>
                                            <option value="head_only">
                                                Kepala Puskesmas Saja
                                            </option>
                                        </select>
                                    </div>
                                </div>

                                {values.camatShowDukunganBox && (
                                    <div className="grid gap-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="camatDukunganTitle">
                                                Judul Kotak Permohonan Dukungan
                                            </Label>
                                            <Input
                                                id="camatDukunganTitle"
                                                data-field-key="camatDukunganTitle"
                                                value={
                                                    values.camatDukunganTitle
                                                }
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
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <Label htmlFor="camatIsiTambahan">
                                        Paragraf Isi Bebas / Tambahan (Opsional)
                                    </Label>
                                    <Textarea
                                        id="camatIsiTambahan"
                                        data-field-key="camatIsiTambahan"
                                        rows={3}
                                        value={values.camatIsiTambahan}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'camatIsiTambahan',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Tulis paragraf tambahan bebas (misal jadwal fogging detail atau imbauan khusus)..."
                                        maxLength={3000}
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

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="camatTembusanTitle">
                                            Judul Tembusan
                                        </Label>
                                        <Input
                                            id="camatTembusanTitle"
                                            data-field-key="camatTembusanTitle"
                                            value={values.camatTembusanTitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'camatTembusanTitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="camatTembusan">
                                            Daftar Tembusan (Opsional, 1 baris
                                            per tujuan)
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
                                </div>
                            </TabsContent>

                            {/* TAB 6: Format SRIKANDI TTE */}
                            <TabsContent value="srikandi" className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Format naskah dinas siap unggah ke
                                        aplikasi SRIKANDI (ANRI) — placeholder{' '}
                                        <span className="font-mono font-semibold text-foreground">
                                            {/* biome-ignore lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value */}
                                            {'${...}'}
                                        </span>{' '}
                                        dipertahankan utuh pada file PDF &amp;
                                        DOCX agar otomatis diisi TTE oleh
                                        SRIKANDI.
                                    </p>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={resetSrikandiTemplates}
                                    >
                                        <RotateCcw
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Reset Format SRIKANDI
                                    </Button>
                                </div>

                                {srikandiChipBar}

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiTanggalText">
                                            Placeholder / Teks Tanggal Surat
                                        </Label>
                                        <Input
                                            id="srikandiTanggalText"
                                            data-field-key="srikandiTanggalText"
                                            value={values.srikandiTanggalText}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiTanggalText',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${tanggal_naskah}"
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiNomor">
                                            Nomor Naskah
                                        </Label>
                                        <Input
                                            id="srikandiNomor"
                                            data-field-key="srikandiNomor"
                                            value={values.srikandiNomor}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiNomor',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${nomor_naskah}"
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiSifat">
                                            Sifat Surat (kosongkan untuk
                                            sembunyi)
                                        </Label>
                                        <Input
                                            id="srikandiSifat"
                                            data-field-key="srikandiSifat"
                                            value={values.srikandiSifat}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiSifat',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${sifat}"
                                            maxLength={80}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiLampiran">
                                            Lampiran (contoh: - atau{' '}
                                            {/* biome-ignore lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value */}
                                            {'${lampiran}'})
                                        </Label>
                                        <Input
                                            id="srikandiLampiran"
                                            data-field-key="srikandiLampiran"
                                            value={values.srikandiLampiran}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiLampiran',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="-"
                                            maxLength={160}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiHal">
                                            Hal / Perihal
                                        </Label>
                                        <Input
                                            id="srikandiHal"
                                            data-field-key="srikandiHal"
                                            value={values.srikandiHal}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiHal',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${hal}"
                                            maxLength={200}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiKepadaPrefix">
                                            Awalan Tujuan (standar: Yth.)
                                        </Label>
                                        <Input
                                            id="srikandiKepadaPrefix"
                                            data-field-key="srikandiKepadaPrefix"
                                            value={values.srikandiKepadaPrefix}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiKepadaPrefix',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Yth."
                                            maxLength={80}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="srikandiTujuanKota">
                                            Kota Tujuan di Bawah &quot;di&quot;
                                            (opsional)
                                        </Label>
                                        <Input
                                            id="srikandiTujuanKota"
                                            data-field-key="srikandiTujuanKota"
                                            value={values.srikandiTujuanKota}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiTujuanKota',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder={`Kosong = ikuti kota (${placeholders.signatureCity})`}
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiTujuan">
                                            Jabatan / Tujuan Surat
                                        </Label>
                                        <Textarea
                                            id="srikandiTujuan"
                                            data-field-key="srikandiTujuan"
                                            rows={2}
                                            value={values.srikandiTujuan}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiTujuan',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${jabatan_tujuan}"
                                            maxLength={300}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiSalam">
                                            Salam Pembuka (opsional)
                                        </Label>
                                        <Input
                                            id="srikandiSalam"
                                            data-field-key="srikandiSalam"
                                            value={values.srikandiSalam}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiSalam',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Dengan hormat,"
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiPembuka">
                                            Paragraf Pembuka / Isi Utama
                                        </Label>
                                        <Textarea
                                            id="srikandiPembuka"
                                            data-field-key="srikandiPembuka"
                                            rows={4}
                                            value={values.srikandiPembuka}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiPembuka',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={2500}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                    <div className="flex flex-wrap items-center gap-6">
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="srikandiIncludeLampiranJentik"
                                                checked={
                                                    values.srikandiIncludeLampiranJentik
                                                }
                                                onCheckedChange={(c) =>
                                                    setField(
                                                        'srikandiIncludeLampiranJentik',
                                                        Boolean(c),
                                                    )
                                                }
                                            />
                                            <Label
                                                htmlFor="srikandiIncludeLampiranJentik"
                                                className="cursor-pointer text-[12.5px]"
                                            >
                                                Sertakan Lampiran 1: Formulir
                                                Pemeriksaan Jentik (Halaman 2)
                                            </Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="srikandiShowCaseDetails"
                                                checked={
                                                    values.srikandiShowCaseDetails
                                                }
                                                onCheckedChange={(c) =>
                                                    setField(
                                                        'srikandiShowCaseDetails',
                                                        Boolean(c),
                                                    )
                                                }
                                            />
                                            <Label
                                                htmlFor="srikandiShowCaseDetails"
                                                className="cursor-pointer text-[12.5px]"
                                            >
                                                Sertakan Blok Identitas
                                                Penderita, Kesimpulan &amp;
                                                Ceklis 4 Tindakan Dinas
                                            </Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="srikandiShowTable"
                                                checked={
                                                    values.srikandiShowTable
                                                }
                                                onCheckedChange={(c) =>
                                                    setField(
                                                        'srikandiShowTable',
                                                        Boolean(c),
                                                    )
                                                }
                                            />
                                            <Label
                                                htmlFor="srikandiShowTable"
                                                className="cursor-pointer text-[12.5px]"
                                            >
                                                Sertakan Tabel Indikator
                                                Entomologi (saat ekspor kasus
                                                PE)
                                            </Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="srikandiShowTindakLanjutBox"
                                                checked={
                                                    values.srikandiShowTindakLanjutBox
                                                }
                                                onCheckedChange={(c) =>
                                                    setField(
                                                        'srikandiShowTindakLanjutBox',
                                                        Boolean(c),
                                                    )
                                                }
                                            />
                                            <Label
                                                htmlFor="srikandiShowTindakLanjutBox"
                                                className="cursor-pointer text-[12.5px]"
                                            >
                                                Sertakan Kotak Kesimpulan &amp;
                                                Tindak Lanjut
                                            </Label>
                                        </div>
                                    </div>
                                    {values.srikandiShowCaseDetails && (
                                        <div className="space-y-1.5 pt-1">
                                            <Label htmlFor="srikandiFoggingDateText">
                                                Tanggal Rencana Fogging
                                                (opsional, kosong = otomatis
                                                dari jadwal fogging /
                                                titik-titik)
                                            </Label>
                                            <Input
                                                id="srikandiFoggingDateText"
                                                data-field-key="srikandiFoggingDateText"
                                                value={
                                                    values.srikandiFoggingDateText
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiFoggingDateText',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Contoh: 15 Desember 2026"
                                                maxLength={120}
                                            />
                                        </div>
                                    )}
                                    {values.srikandiShowTindakLanjutBox && (
                                        <div className="grid grid-cols-1 gap-3 pt-1">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="srikandiTindakLanjutTitle">
                                                    Judul Kotak Kesimpulan
                                                </Label>
                                                <Input
                                                    id="srikandiTindakLanjutTitle"
                                                    data-field-key="srikandiTindakLanjutTitle"
                                                    value={
                                                        values.srikandiTindakLanjutTitle
                                                    }
                                                    onFocus={handleFieldFocus}
                                                    onChange={(e) =>
                                                        setField(
                                                            'srikandiTindakLanjutTitle',
                                                            e.target.value,
                                                        )
                                                    }
                                                    maxLength={160}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor="srikandiTindakLanjutBody">
                                                    Isi Tindak Lanjut Khusus
                                                    (kosongkan = ikuti
                                                    rekomendasi PE)
                                                </Label>
                                                <Textarea
                                                    id="srikandiTindakLanjutBody"
                                                    data-field-key="srikandiTindakLanjutBody"
                                                    rows={2}
                                                    value={
                                                        values.srikandiTindakLanjutBody
                                                    }
                                                    onFocus={handleFieldFocus}
                                                    onChange={(e) =>
                                                        setField(
                                                            'srikandiTindakLanjutBody',
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="Kosongkan untuk memakai rekomendasi otomatis hasil PE..."
                                                    maxLength={1500}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="srikandiIsiTambahan">
                                        Paragraf Tambahan / Uraian Bebas
                                        (opsional)
                                    </Label>
                                    <Textarea
                                        id="srikandiIsiTambahan"
                                        data-field-key="srikandiIsiTambahan"
                                        rows={3}
                                        value={values.srikandiIsiTambahan}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'srikandiIsiTambahan',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Tambahkan poin rincian atau catatan khusus bila perlu..."
                                        maxLength={3000}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="srikandiPenutup">
                                        Paragraf Penutup
                                    </Label>
                                    <Textarea
                                        id="srikandiPenutup"
                                        data-field-key="srikandiPenutup"
                                        rows={2}
                                        value={values.srikandiPenutup}
                                        onFocus={handleFieldFocus}
                                        onChange={(e) =>
                                            setField(
                                                'srikandiPenutup',
                                                e.target.value,
                                            )
                                        }
                                        maxLength={1000}
                                    />
                                </div>

                                {/* Blok TTE SRIKANDI */}
                                <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                    <p className="text-[12.5px] font-semibold text-foreground">
                                        Blok Tanda Tangan Elektronik (TTE)
                                        SRIKANDI
                                    </p>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="srikandiJabatanPengirim">
                                                Jabatan Pengirim
                                            </Label>
                                            <Input
                                                id="srikandiJabatanPengirim"
                                                data-field-key="srikandiJabatanPengirim"
                                                value={
                                                    values.srikandiJabatanPengirim
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiJabatanPengirim',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="${jabatan_pengirim},"
                                                maxLength={160}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="srikandiTtdPlaceholder">
                                                Placeholder TTD QR
                                            </Label>
                                            <Input
                                                id="srikandiTtdPlaceholder"
                                                data-field-key="srikandiTtdPlaceholder"
                                                value={
                                                    values.srikandiTtdPlaceholder
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiTtdPlaceholder',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="${ttd_pengirim}"
                                                maxLength={120}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="srikandiNamaPengirim">
                                                Nama Pengirim
                                            </Label>
                                            <Input
                                                id="srikandiNamaPengirim"
                                                data-field-key="srikandiNamaPengirim"
                                                value={
                                                    values.srikandiNamaPengirim
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiNamaPengirim',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="${nama_pengirim}"
                                                maxLength={160}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="srikandiPangkatPengirim">
                                                Pangkat / Golongan (kosongkan
                                                jika tidak perlu)
                                            </Label>
                                            <Input
                                                id="srikandiPangkatPengirim"
                                                data-field-key="srikandiPangkatPengirim"
                                                value={
                                                    values.srikandiPangkatPengirim
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiPangkatPengirim',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="${pangkat_pengirim}"
                                                maxLength={160}
                                            />
                                        </div>
                                        <div className="space-y-1.5 sm:col-span-2">
                                            <Label htmlFor="srikandiNipPengirim">
                                                NIP Pengirim (kosongkan untuk
                                                sembunyi)
                                            </Label>
                                            <Input
                                                id="srikandiNipPengirim"
                                                data-field-key="srikandiNipPengirim"
                                                value={
                                                    values.srikandiNipPengirim
                                                }
                                                onFocus={handleFieldFocus}
                                                onChange={(e) =>
                                                    setField(
                                                        'srikandiNipPengirim',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="NIP. ${nip_pengirim}"
                                                maxLength={120}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Tembusan & Footer BSrE */}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiTembusanTitle">
                                            Judul Tembusan
                                        </Label>
                                        <Input
                                            id="srikandiTembusanTitle"
                                            data-field-key="srikandiTembusanTitle"
                                            value={values.srikandiTembusanTitle}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiTembusanTitle',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={120}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="srikandiTembusan">
                                            Daftar Tembusan (opsional, contoh:{' '}
                                            {/* biome-ignore lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value */}
                                            {'${tembusan}'})
                                        </Label>
                                        <Textarea
                                            id="srikandiTembusan"
                                            data-field-key="srikandiTembusan"
                                            rows={2}
                                            value={values.srikandiTembusan}
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiTembusan',
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="${tembusan}"
                                            maxLength={500}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="srikandiShowElectronicFooter"
                                            checked={
                                                values.srikandiShowElectronicFooter
                                            }
                                            onCheckedChange={(c) =>
                                                setField(
                                                    'srikandiShowElectronicFooter',
                                                    Boolean(c),
                                                )
                                            }
                                        />
                                        <Label
                                            htmlFor="srikandiShowElectronicFooter"
                                            className="cursor-pointer text-[12.5px]"
                                        >
                                            Tampilkan catatan kaki sertifikat
                                            elektronik BSrE (BSSN)
                                        </Label>
                                    </div>
                                    {values.srikandiShowElectronicFooter && (
                                        <Textarea
                                            id="srikandiElectronicFooterText"
                                            data-field-key="srikandiElectronicFooterText"
                                            rows={2}
                                            value={
                                                values.srikandiElectronicFooterText
                                            }
                                            onFocus={handleFieldFocus}
                                            onChange={(e) =>
                                                setField(
                                                    'srikandiElectronicFooterText',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={300}
                                        />
                                    )}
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
                                        {
                                            id: 'formulir',
                                            label: 'Formulir PE',
                                        },
                                        { id: 'kadinkes', label: 'Kadinkes' },
                                        { id: 'camat', label: 'Camat/Lurah' },
                                        { id: 'srikandi', label: 'SRIKANDI' },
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
                        <div
                            className={`rounded-[var(--radius-card)] border border-slate-300 bg-white p-5 leading-relaxed text-slate-900 shadow-sm ${previewFontClass} ${previewBodySizeClass}`}
                        >
                            {/* Live Kop Surat */}
                            <div
                                className={`${
                                    values.kopBorderStyle === 'none'
                                        ? 'mb-3 pb-1'
                                        : values.kopBorderStyle === 'thick'
                                          ? 'mb-3 border-b-[2.5px] border-slate-900 pb-2'
                                          : values.kopBorderStyle === 'single'
                                            ? 'mb-3 border-b border-slate-900 pb-2'
                                            : 'border-b-2 border-slate-900 pb-2'
                                }`}
                            >
                                {values.kopMode === 'banner' &&
                                values.kopBannerDataUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={values.kopBannerDataUrl}
                                        alt="Banner Kop Surat"
                                        className="mx-auto max-h-24 w-full object-contain"
                                    />
                                ) : (
                                    <div className="flex items-center gap-2.5">
                                        {values.kopLogoDataUrl ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={values.kopLogoDataUrl}
                                                alt="Logo Kiri"
                                                className={`${logoBoxClass} shrink-0 object-contain`}
                                            />
                                        ) : values.kopAlign === 'center' &&
                                          values.kopLogoRightDataUrl ? (
                                            <div
                                                className={`${logoBoxClass} shrink-0`}
                                            />
                                        ) : null}

                                        <div
                                            className={`flex-1 ${
                                                values.kopAlign === 'left'
                                                    ? 'text-left'
                                                    : 'text-center'
                                            }`}
                                        >
                                            <p
                                                className={`tracking-wide ${
                                                    values.kopLine12Weight ===
                                                    'normal'
                                                        ? 'font-normal'
                                                        : 'font-bold'
                                                } ${kopScaleClass.l1}`}
                                            >
                                                {previewLine1}
                                            </p>
                                            <p
                                                className={`tracking-wide ${
                                                    values.kopLine12Weight ===
                                                    'normal'
                                                        ? 'font-normal'
                                                        : 'font-bold'
                                                } ${kopScaleClass.l2}`}
                                            >
                                                {previewLine2}
                                            </p>
                                            <p
                                                className={`font-bold tracking-wide ${kopScaleClass.l3}`}
                                            >
                                                {previewLine3}
                                            </p>
                                            <div className="mt-0.5 space-y-0.5 text-slate-700">
                                                {previewSubLines.map(
                                                    (line, idx) => (
                                                        <p
                                                            key={idx}
                                                            className={
                                                                kopScaleClass.sub
                                                            }
                                                        >
                                                            {line}
                                                        </p>
                                                    ),
                                                )}
                                            </div>
                                        </div>

                                        {values.kopLogoRightDataUrl ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={values.kopLogoRightDataUrl}
                                                alt="Logo Kanan"
                                                className={`${logoBoxClass} shrink-0 object-contain`}
                                            />
                                        ) : values.kopAlign === 'center' &&
                                          values.kopLogoDataUrl ? (
                                            <div
                                                className={`${logoBoxClass} shrink-0`}
                                            />
                                        ) : null}
                                    </div>
                                )}
                            </div>
                            {values.kopBorderStyle === 'double' && (
                                <div className="mt-[2px] mb-3 border-b border-slate-900" />
                            )}

                            {/* Preview Body by Tab */}
                            {previewTab === 'formulir' && (
                                <div className="space-y-3 py-1">
                                    <div className="text-center">
                                        <p className="text-[11px] font-bold uppercase">
                                            {interp(values.peFormTitle)}
                                        </p>
                                        <p className="text-[9.5px] text-slate-600">
                                            {interp(values.peFormSubtitle)}
                                        </p>
                                    </div>
                                    <div className="rounded border border-dashed border-slate-300 bg-slate-50/70 p-2.5 text-center text-[9.5px] text-slate-600">
                                        Bagian I–VI (Identitas Responden,
                                        Pasien, Klinis, Lab, Rekap Jentik) &amp;{' '}
                                        <span className="font-semibold">
                                            {interp(values.peLampiranTag)}:{' '}
                                            {interp(values.peLampiranTitle)}
                                        </span>
                                    </div>
                                    {values.peCustomNotes.trim() && (
                                        <div className="border border-slate-900 p-2">
                                            <p className="font-bold">
                                                Catatan Khusus / Tambahan:
                                            </p>
                                            <p className="mt-0.5 whitespace-pre-line">
                                                {interp(values.peCustomNotes)}
                                            </p>
                                        </div>
                                    )}
                                    {renderDualSigners()}
                                    <p className="text-[8.5px] text-slate-500 italic">
                                        {interp(values.peLampiranFootnote)}
                                    </p>
                                </div>
                            )}

                            {previewTab === 'kadinkes' && (
                                <div className="space-y-2.5">
                                    <div className="space-y-0.5 text-[10px]">
                                        <div className="flex justify-between gap-2">
                                            <span>
                                                Nomor :{' '}
                                                {interp(values.kadinkesNomor)}
                                            </span>
                                            <span className="shrink-0">
                                                {previewCity}, {previewDate}
                                            </span>
                                        </div>
                                        {values.kadinkesSifat.trim() && (
                                            <p>
                                                Sifat :{' '}
                                                <span className="font-bold">
                                                    {interp(
                                                        values.kadinkesSifat,
                                                    )}
                                                </span>
                                            </p>
                                        )}
                                        {values.kadinkesLampiran.trim() && (
                                            <p>
                                                Lampiran :{' '}
                                                {interp(
                                                    values.kadinkesLampiran,
                                                )}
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
                                        {values.kadinkesKepadaPrefix.trim() && (
                                            <p>
                                                {interp(
                                                    values.kadinkesKepadaPrefix,
                                                )}
                                            </p>
                                        )}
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

                                    {values.kadinkesShowTable && (
                                        <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9.5px]">
                                            Tabel Ringkasan: ABJ{' '}
                                            {previewContext.abj}% · HI{' '}
                                            {previewContext.hi}% · CI{' '}
                                            {previewContext.ci}% · BI{' '}
                                            {previewContext.bi}% ·{' '}
                                            <span className="font-bold">
                                                {previewContext.status_risiko}
                                            </span>
                                        </div>
                                    )}

                                    {values.kadinkesShowTindakLanjutBox && (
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
                                    )}

                                    {values.kadinkesIsiTambahan.trim() && (
                                        <p className="text-justify whitespace-pre-line">
                                            {interp(values.kadinkesIsiTambahan)}
                                        </p>
                                    )}

                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.kadinkesPenutup)}
                                    </p>

                                    {values.kadinkesSignerMode === 'both'
                                        ? renderDualSigners()
                                        : renderSingleHeadSigner()}

                                    {values.kadinkesTembusan.trim() && (
                                        <div className="pt-1 text-[9.5px]">
                                            <p className="font-bold">
                                                {interp(
                                                    values.kadinkesTembusanTitle,
                                                )}
                                            </p>
                                            <p className="whitespace-pre-line">
                                                {interp(
                                                    values.kadinkesTembusan,
                                                )}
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
                                                Nomor :{' '}
                                                {interp(values.camatNomor)}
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
                                        {values.camatKepadaPrefix.trim() && (
                                            <p>
                                                {interp(
                                                    values.camatKepadaPrefix,
                                                )}
                                            </p>
                                        )}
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

                                    {values.camatShowTable && (
                                        <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9.5px]">
                                            Parameter Lapangan:{' '}
                                            {previewContext.status_risiko} · ABJ{' '}
                                            {previewContext.abj}% · HI{' '}
                                            {previewContext.hi}%
                                        </div>
                                    )}

                                    {values.camatShowDukunganBox && (
                                        <div className="border border-slate-900 p-2">
                                            <p className="font-bold">
                                                {interp(
                                                    values.camatDukunganTitle,
                                                )}
                                            </p>
                                            <p className="mt-0.5 whitespace-pre-line">
                                                {interp(
                                                    values.camatDukunganBody,
                                                )}
                                            </p>
                                        </div>
                                    )}

                                    {values.camatIsiTambahan.trim() && (
                                        <p className="text-justify whitespace-pre-line">
                                            {interp(values.camatIsiTambahan)}
                                        </p>
                                    )}

                                    <p className="text-justify whitespace-pre-line">
                                        {interp(values.camatPenutup)}
                                    </p>

                                    {values.camatSignerMode === 'head_only'
                                        ? renderSingleHeadSigner()
                                        : renderDualSigners()}

                                    {values.camatTembusan.trim() && (
                                        <div className="pt-1 text-[9.5px]">
                                            <p className="font-bold">
                                                {interp(
                                                    values.camatTembusanTitle,
                                                )}
                                            </p>
                                            <p className="whitespace-pre-line">
                                                {interp(values.camatTembusan)}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {previewTab === 'srikandi' && (
                                <div className="space-y-2.5">
                                    <p className="text-right text-[10px]">
                                        {previewCity},{' '}
                                        {interp(values.srikandiTanggalText)}
                                    </p>

                                    <div className="space-y-0.5 text-[10px]">
                                        <div className="flex">
                                            <span className="w-16 shrink-0">
                                                Nomor
                                            </span>
                                            <span className="w-3 shrink-0">
                                                :
                                            </span>
                                            <span className="font-mono text-[9.5px] text-sky-700">
                                                {interp(values.srikandiNomor)}
                                            </span>
                                        </div>
                                        {values.srikandiSifat.trim() && (
                                            <div className="flex">
                                                <span className="w-16 shrink-0">
                                                    Sifat
                                                </span>
                                                <span className="w-3 shrink-0">
                                                    :
                                                </span>
                                                <span className="font-mono text-[9.5px] text-sky-700">
                                                    {interp(
                                                        values.srikandiSifat,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        {values.srikandiLampiran.trim() && (
                                            <div className="flex">
                                                <span className="w-16 shrink-0">
                                                    Lampiran
                                                </span>
                                                <span className="w-3 shrink-0">
                                                    :
                                                </span>
                                                <span>
                                                    {interp(
                                                        values.srikandiLampiran,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        <div className="flex">
                                            <span className="w-16 shrink-0">
                                                Hal
                                            </span>
                                            <span className="w-3 shrink-0">
                                                :
                                            </span>
                                            <span className="font-mono text-[9.5px] text-sky-700">
                                                {interp(values.srikandiHal)}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="pt-1 text-[10px]">
                                        {interp(values.srikandiTujuan)
                                            .split('\n')
                                            .filter(Boolean)
                                            .map((line, i) => (
                                                <p key={i}>
                                                    {i === 0 &&
                                                    values.srikandiKepadaPrefix.trim()
                                                        ? `${interp(values.srikandiKepadaPrefix)} ${line}`
                                                        : line}
                                                </p>
                                            ))}
                                        <p className="pl-5">di</p>
                                        <p className="pl-5">
                                            {interp(
                                                values.srikandiTujuanKota,
                                            ).trim() || previewCity}
                                        </p>
                                    </div>

                                    {values.srikandiSalam.trim() && (
                                        <p>{interp(values.srikandiSalam)}</p>
                                    )}

                                    <div className="space-y-1.5">
                                        {interp(values.srikandiPembuka)
                                            .split('\n')
                                            .filter(Boolean)
                                            .map((para, i) => (
                                                <p
                                                    key={i}
                                                    className="text-justify indent-7"
                                                >
                                                    {para}
                                                </p>
                                            ))}
                                    </div>

                                    {values.srikandiShowCaseDetails &&
                                        (() => {
                                            const isPrevPositif =
                                                previewContext.status_risiko ===
                                                'POSITIF PENULARAN';
                                            const prevFoggingDate =
                                                values.srikandiFoggingDateText.trim() ||
                                                previewContext.tanggal_fogging ||
                                                '........................................';
                                            const prevHasPosLarva =
                                                !isDefaultsMode &&
                                                (Number(
                                                    previewContext.rumah_positif ??
                                                        0,
                                                ) > 0 ||
                                                    isPrevPositif ||
                                                    Boolean(
                                                        previewContext.fogging_recommended,
                                                    ));
                                            const prevHasFogging =
                                                !isDefaultsMode &&
                                                (isPrevPositif ||
                                                    Boolean(
                                                        previewContext.fogging_recommended,
                                                    ));
                                            return (
                                                <div className="space-y-2 text-[10px]">
                                                    <div className="space-y-0.5 pl-7">
                                                        <div className="flex">
                                                            <span className="w-28 shrink-0">
                                                                Nama Penderita
                                                            </span>
                                                            <span className="w-3 shrink-0">
                                                                :
                                                            </span>
                                                            <span className="font-semibold">
                                                                {isDefaultsMode
                                                                    ? '........................................................'
                                                                    : previewContext.nama_pasien}
                                                            </span>
                                                        </div>
                                                        <div className="flex">
                                                            <span className="w-28 shrink-0">
                                                                Umur
                                                            </span>
                                                            <span className="w-3 shrink-0">
                                                                :
                                                            </span>
                                                            <span>
                                                                {isDefaultsMode
                                                                    ? '........................................................'
                                                                    : `${previewContext.umur} tahun`}
                                                            </span>
                                                        </div>
                                                        <div className="flex">
                                                            <span className="w-28 shrink-0">
                                                                Nama KK
                                                            </span>
                                                            <span className="w-3 shrink-0">
                                                                :
                                                            </span>
                                                            <span>
                                                                {isDefaultsMode
                                                                    ? '........................................................'
                                                                    : previewContext.nama_kk ||
                                                                      '-'}
                                                            </span>
                                                        </div>
                                                        <div className="flex">
                                                            <span className="w-28 shrink-0">
                                                                Alamat
                                                            </span>
                                                            <span className="w-3 shrink-0">
                                                                :
                                                            </span>
                                                            <span>
                                                                {isDefaultsMode
                                                                    ? '........................................................'
                                                                    : previewContext.alamat}
                                                            </span>
                                                        </div>
                                                        <div className="flex">
                                                            <span className="w-31 shrink-0" />
                                                            <span>
                                                                {isDefaultsMode
                                                                    ? 'RT : .......  RW : .......  Kel/Desa : ....................'
                                                                    : `RT : ${previewContext.rt || '....'}  RW : ${previewContext.rw || '....'}  Kel/Desa : ${previewContext.kelurahan}`}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <p className="text-justify">
                                                        dapat disimpulkan bahwa{' '}
                                                        {isDefaultsMode ? (
                                                            <strong>
                                                                terdapat / tidak
                                                                terdapat
                                                            </strong>
                                                        ) : isPrevPositif ? (
                                                            <>
                                                                <strong>
                                                                    terdapat
                                                                </strong>{' '}
                                                                /{' '}
                                                                <span className="line-through">
                                                                    tidak
                                                                    terdapat
                                                                </span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <span className="line-through">
                                                                    terdapat
                                                                </span>{' '}
                                                                /{' '}
                                                                <strong>
                                                                    tidak
                                                                    terdapat
                                                                </strong>
                                                            </>
                                                        )}
                                                        *) tanda-tanda penularan
                                                        demam berdarah di
                                                        wilayah tersebut.
                                                    </p>

                                                    <p className="text-justify">
                                                        {isDefaultsMode
                                                            ? 'Oleh karena itu di wilayah RT/RW ............... Kel/Desa .................... perlu dilakukan:'
                                                            : `Oleh karena itu di wilayah RT/RW ${previewContext.rt || '....'}/${previewContext.rw || '....'} Kel/Desa ${previewContext.kelurahan} perlu dilakukan:`}
                                                    </p>

                                                    <div className="space-y-1 pl-7">
                                                        {[
                                                            {
                                                                checked:
                                                                    !isDefaultsMode,
                                                                text: 'Penyuluhan kepada masyarakat.',
                                                            },
                                                            {
                                                                checked:
                                                                    !isDefaultsMode,
                                                                text: 'Penggerakan masyarakat untuk melakukan Pemberantasan Sarang Nyamuk (PSN 3M Plus).',
                                                            },
                                                            {
                                                                checked:
                                                                    prevHasPosLarva,
                                                                text: 'Larvasidasi.',
                                                            },
                                                            {
                                                                checked:
                                                                    prevHasFogging,
                                                                text: `Pengasapan (fogging), rencananya akan kami lakukan pada tanggal ${prevFoggingDate}.`,
                                                            },
                                                        ].map((act, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="flex items-start gap-2"
                                                            >
                                                                <span className="mt-0.5 inline-flex size-3.5 shrink-0 items-center justify-center border border-slate-900 text-[9px] leading-none font-bold">
                                                                    {act.checked
                                                                        ? '✓'
                                                                        : ''}
                                                                </span>
                                                                <span>
                                                                    {act.text}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>

                                                    <p className="text-[8.5px] text-slate-600 italic">
                                                        *) Coret yang tidak
                                                        perlu.
                                                    </p>
                                                </div>
                                            );
                                        })()}

                                    {!isDefaultsMode &&
                                        values.srikandiShowTable && (
                                            <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9.5px]">
                                                Tabel Indikator PE: ABJ{' '}
                                                {previewContext.abj}% · HI{' '}
                                                {previewContext.hi}% · CI{' '}
                                                {previewContext.ci}% · BI{' '}
                                                {previewContext.bi}% ·{' '}
                                                <span className="font-bold">
                                                    {
                                                        previewContext.status_risiko
                                                    }
                                                </span>
                                            </div>
                                        )}

                                    {values.srikandiShowTindakLanjutBox &&
                                        (values.srikandiTindakLanjutBody.trim() ||
                                            !isDefaultsMode) && (
                                            <div className="border border-slate-900 p-2">
                                                <p className="font-bold">
                                                    {interp(
                                                        values.srikandiTindakLanjutTitle,
                                                    )}
                                                </p>
                                                <p className="mt-0.5 whitespace-pre-line">
                                                    {values.srikandiTindakLanjutBody.trim()
                                                        ? interp(
                                                              values.srikandiTindakLanjutBody,
                                                          )
                                                        : previewContext.recommendation ||
                                                          'Mengikuti rekomendasi otomatis hasil PE.'}
                                                </p>
                                            </div>
                                        )}

                                    {values.srikandiIsiTambahan.trim() && (
                                        <div className="space-y-1.5">
                                            {interp(values.srikandiIsiTambahan)
                                                .split('\n')
                                                .filter(Boolean)
                                                .map((para, i) => (
                                                    <p
                                                        key={i}
                                                        className="text-justify indent-7"
                                                    >
                                                        {para}
                                                    </p>
                                                ))}
                                        </div>
                                    )}

                                    <div className="space-y-1.5">
                                        {interp(values.srikandiPenutup)
                                            .split('\n')
                                            .filter(Boolean)
                                            .map((para, i) => (
                                                <p
                                                    key={i}
                                                    className="text-justify"
                                                >
                                                    {para}
                                                </p>
                                            ))}
                                    </div>

                                    {/* Preview Blok TTE SRIKANDI */}
                                    <div className="grid grid-cols-12 pt-4 text-[10px]">
                                        <div className="col-span-6" />
                                        <div className="col-span-6 space-y-0.5 text-center">
                                            <p className="font-mono text-[9.5px] text-sky-700">
                                                {interp(
                                                    values.srikandiJabatanPengirim,
                                                )}
                                            </p>
                                            <p className="py-4 font-mono text-[9.5px] text-sky-700">
                                                {interp(
                                                    values.srikandiTtdPlaceholder,
                                                )}
                                            </p>
                                            {values.srikandiNamaPengirim.trim() && (
                                                <p className="font-mono text-[9.5px] text-sky-700">
                                                    {interp(
                                                        values.srikandiNamaPengirim,
                                                    )}
                                                </p>
                                            )}
                                            {values.srikandiPangkatPengirim.trim() && (
                                                <p className="font-mono text-[9.5px] text-sky-700">
                                                    {interp(
                                                        values.srikandiPangkatPengirim,
                                                    )}
                                                </p>
                                            )}
                                            {values.srikandiNipPengirim.trim() && (
                                                <p className="font-mono text-[9.5px] text-sky-700">
                                                    {interp(
                                                        values.srikandiNipPengirim,
                                                    )}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {values.srikandiTembusan.trim() && (
                                        <div className="pt-2 text-[9.5px]">
                                            <p className="font-bold">
                                                {interp(
                                                    values.srikandiTembusanTitle,
                                                )}
                                            </p>
                                            <p className="whitespace-pre-line">
                                                {interp(
                                                    values.srikandiTembusan,
                                                )}
                                            </p>
                                        </div>
                                    )}

                                    {values.srikandiShowElectronicFooter &&
                                        values.srikandiElectronicFooterText.trim() && (
                                            <div className="mt-3 border-t border-slate-300 pt-1.5 text-center text-[8px] text-slate-500 italic">
                                                {interp(
                                                    values.srikandiElectronicFooterText,
                                                )}
                                            </div>
                                        )}

                                    {values.srikandiIncludeLampiranJentik && (
                                        <div className="mt-5 border-t-2 border-dashed border-slate-300 pt-4">
                                            <div className="mb-2 flex items-center justify-between">
                                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-semibold tracking-wide text-slate-600 uppercase">
                                                    Halaman 2 — Lampiran 1:
                                                    Formulir Pemeriksaan Jentik
                                                </span>
                                                <span className="text-[8.5px] text-slate-500 italic">
                                                    {interp(
                                                        values.peLampiranTag,
                                                    )}
                                                </span>
                                            </div>
                                            <div className="text-center">
                                                <p className="text-[10.5px] font-bold uppercase">
                                                    {interp(
                                                        values.peLampiranTitle,
                                                    )}
                                                </p>
                                                <p className="text-[8.5px] text-slate-600">
                                                    {interp(
                                                        values.peLampiranSubtitle,
                                                    )}
                                                </p>
                                            </div>
                                            <div className="mt-2 overflow-hidden rounded border border-slate-300 text-[8.5px]">
                                                <div className="grid grid-cols-12 border-b border-slate-300 bg-slate-100 px-1.5 py-1 font-bold">
                                                    <span className="col-span-1 text-center">
                                                        No
                                                    </span>
                                                    <span className="col-span-5">
                                                        Nama KK / Alamat Rumah
                                                    </span>
                                                    <span className="col-span-2 text-right">
                                                        Jiwa
                                                    </span>
                                                    <span className="col-span-2 text-center">
                                                        TPA (P/+)
                                                    </span>
                                                    <span className="col-span-2 text-center">
                                                        Jentik / Abate
                                                    </span>
                                                </div>
                                                {isDefaultsMode ? (
                                                    Array.from(
                                                        { length: 5 },
                                                        (_, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="grid grid-cols-12 border-b border-slate-200 px-1.5 py-1 text-slate-500 last:border-b-0"
                                                            >
                                                                <span className="col-span-1 text-center">
                                                                    {idx + 1}
                                                                </span>
                                                                <span className="col-span-5">
                                                                    .................................
                                                                </span>
                                                                <span className="col-span-2 text-right">
                                                                    ....
                                                                </span>
                                                                <span className="col-span-2 text-center">
                                                                    .... / ....
                                                                </span>
                                                                <span className="col-span-2 text-center">
                                                                    .... / ....
                                                                </span>
                                                            </div>
                                                        ),
                                                    )
                                                ) : (previewContext
                                                      .lampiran_sample_rows
                                                      ?.length ?? 0) > 0 ? (
                                                    previewContext.lampiran_sample_rows!.map(
                                                        (row, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="grid grid-cols-12 border-b border-slate-200 px-1.5 py-1 last:border-b-0"
                                                            >
                                                                <span className="col-span-1 text-center">
                                                                    {idx + 1}
                                                                </span>
                                                                <span className="col-span-5 truncate">
                                                                    {
                                                                        row.address
                                                                    }
                                                                </span>
                                                                <span className="col-span-2 text-right">
                                                                    {
                                                                        row.population
                                                                    }
                                                                </span>
                                                                <span className="col-span-2 text-center">
                                                                    {
                                                                        row.tpaLabel
                                                                    }
                                                                </span>
                                                                <span className="col-span-2 text-center font-medium">
                                                                    {row.positive
                                                                        ? '+'
                                                                        : '-'}{' '}
                                                                    /{' '}
                                                                    {row.abateUsed
                                                                        ? 'Ya'
                                                                        : 'Tdk'}
                                                                </span>
                                                            </div>
                                                        ),
                                                    )
                                                ) : (
                                                    <div className="px-2 py-2 text-center text-slate-500 italic">
                                                        Belum ada baris rumah
                                                        pemeriksaan jentik
                                                        tercatat.
                                                    </div>
                                                )}
                                            </div>
                                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[8.5px] text-slate-600">
                                                <span>
                                                    {isDefaultsMode
                                                        ? 'Template 20 baris rumah · Hasil PE: ............ (Positif ** / Negatif)'
                                                        : `Total tercatat: ${previewContext.lampiran_households_count ?? 0} rumah · Hasil PE: ${previewContext.status_risiko}`}
                                                </span>
                                                <span>
                                                    {
                                                        values.lampiranOfficerTitle
                                                    }
                                                    :{' '}
                                                    <strong>
                                                        {values.officerName ||
                                                            'Petugas PE'}
                                                    </strong>
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Live Page Footer */}
                            {values.showFooter &&
                                !(
                                    previewTab === 'srikandi' &&
                                    values.srikandiShowElectronicFooter
                                ) && (
                                    <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-1.5 text-[8.5px] text-slate-500">
                                        <span className="truncate">
                                            {previewFooter}
                                        </span>
                                        <span className="shrink-0">
                                            {previewTab === 'srikandi' &&
                                            values.srikandiIncludeLampiranJentik
                                                ? 'Halaman 1 dari 2'
                                                : 'Halaman 1 dari 1'}
                                        </span>
                                    </div>
                                )}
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
                                    akan otomatis dipakai untuk PE &amp; format
                                    offline berikutnya.
                                </p>
                            </div>
                        </div>
                    )}
                    {isDefaultsMode && (
                        <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                            <CheckCircle2
                                className="size-4 text-[var(--accent)]"
                                aria-hidden
                            />
                            Berlaku otomatis untuk Blanko PDF/Excel offline dan
                            seluruh laporan PE baru.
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
