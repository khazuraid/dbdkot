'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
    AlertTriangle,
    Building2,
    ClipboardList,
    FileCheck2,
    Loader2,
    Paperclip,
    Save,
    Send,
    ShieldCheck,
    Stethoscope,
    User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
    Controller,
    type FieldErrors,
    useFieldArray,
    useForm,
    useWatch,
} from 'react-hook-form';
import { PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import {
    WilayahCascadingSelect,
    type WilayahSelection,
} from '@/components/geo/wilayah-cascading-select';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import {
    FormSection,
    FormSummaryPanel,
    StepNavigator,
    type FormStep,
} from '@/components/forms/step-navigator';
import {
    type StagedAttachment,
    StagedAttachmentPicker,
    uploadStagedAttachment,
} from '@/components/reports/staged-attachment-picker';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { calculateAgeFromBirthDate } from '@/lib/domain/form-contracts';
import {
    type CreateLeptoReportInput,
    createLeptoReportSchema,
    type LeptoReportFormValues,
    updateLeptoReportSchema,
} from '@/lib/domain/lepto-contracts';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASSES,
    LEPTO_OCCUPATION_LABEL,
    LEPTO_OCCUPATIONS,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOMES,
    type LeptoCaseClass,
} from '@/lib/domain/lepto-labels';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { createLeptoReportAction, updateLeptoReportAction } from '../actions';

export type KelurahanOptionLite = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
};

export type HospitalOptionLite = {
    id: string;
    name: string;
    city: string | null;
};

/**
 * Prefill for edit mode. Every value is already a display string (dates as
 * `YYYY-MM-DD`), so the form never has to know how the record was stored.
 */
export type LeptoFormInitial = {
    sourceType: 'RS' | 'PUSKESMAS' | 'MANUAL';
    sourceInstitutionId: string;
    sourceFacilityName: string;
    medicalRecordNumber?: string;
    patientName: string;
    patientNik: string;
    patientBirthDate?: string;
    patientAge: string;
    patientAgeMonths: string;
    patientGender: 'L' | 'P' | '';
    parentOrKKName: string;
    phone: string;
    patientAddress: string;
    rt?: string;
    rw?: string;
    occupation: string;
    occupationOther: string;
    workAddress: string;
    relativeName: string;
    relativeAddress: string;
    relativePhone: string;
    provinsi?: string;
    kota?: string;
    kecamatan?: string;
    kelurahan?: string;
    onsetDate: string;
    admissionDate: string;
    wardName: string;
    hospitalHistory: Array<{
        name: string;
        address: string;
        admissionDate: string;
    }>;
    outcome: string;
    outcomeDate: string;
    medicationDate: string;
    symptoms: Record<string, boolean>;
    labLeukocyte: string;
    labPlateletMin: string;
    labBilirubin: string;
    labSgotSgptMax: string;
    labChestXray: string;
    labCreatinine: string;
    caseClass: string;
    isKlbAlert: boolean;
    clinicalNotes: string;
};

const BIRTH_START_MONTH = new Date(1900, 0);

type SymptomFieldKey =
    | 'symFever'
    | 'symHeadache'
    | 'symMyalgia'
    | 'symMalaise'
    | 'symConjunctivalSuffusion'
    | 'symCalfPain'
    | 'symJaundice'
    | 'symCoughBlood'
    | 'symHemorrhage'
    | 'symAnuriaAlogoria'
    | 'symArrhythmia'
    | 'symRenalFailure';

const SYMPTOM_CHECKS: Array<{ key: SymptomFieldKey; label: string }> = [
    { key: 'symFever', label: 'Demam Akut' },
    { key: 'symHeadache', label: 'Nyeri Kepala' },
    { key: 'symMyalgia', label: 'Myalgia (Nyeri Otot)' },
    { key: 'symMalaise', label: 'Malaise / Lemah' },
    { key: 'symConjunctivalSuffusion', label: 'Conjunctival Suffusion' },
    { key: 'symCalfPain', label: 'Nyeri Betis' },
    { key: 'symJaundice', label: 'Jaundice / Ikterik' },
    { key: 'symCoughBlood', label: 'Batuk dengan/tanpa Darah' },
    { key: 'symHemorrhage', label: 'Manifestasi Pendarahan' },
    { key: 'symAnuriaAlogoria', label: 'Anuria-Alogoria' },
    { key: 'symArrhythmia', label: 'Aritmia Jantung' },
    { key: 'symRenalFailure', label: 'Gagal Ginjal' },
];

const FIELD_ORDER: Array<keyof LeptoReportFormValues> = [
    'sourceType',
    'sourceInstitutionId',
    'sourceFacilityName',
    'patientName',
    'patientNik',
    'patientBirthDate',
    'patientAge',
    'patientGender',
    'parentOrKKName',
    'phone',
    'occupation',
    'occupationOther',
    'workAddress',
    'medicalRecordNumber',
    'patientAddress',
    'rt',
    'rw',
    'provinsi',
    'kota',
    'kecamatan',
    'kelurahan',
    'relativeName',
    'relativeAddress',
    'relativePhone',
    'onsetDate',
    'admissionDate',
    'wardName',
    'outcome',
    'outcomeDate',
    'medicationDate',
    'caseClass',
    'clinicalNotes',
];

function FieldError({
    id,
    message,
}: {
    id: string;
    message?: string | null;
}) {
    if (!message) return null;
    return (
        <p
            id={id}
            role="alert"
            className="mt-1 text-[12px] text-[var(--negative)]"
        >
            {message}
        </p>
    );
}

export function LeptoForm({
    kelurahanOptions,
    hospitalOptions,
    puskesmasOptions,
    actorRole,
    actorInstitutionName,
    actorInstitutionCity,
    reportId,
    initial,
}: {
    kelurahanOptions: KelurahanOptionLite[];
    hospitalOptions: HospitalOptionLite[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    actorRole: Role;
    actorInstitutionName: string | null;
    actorInstitutionCity: string | null;
    /** Present in edit mode: switches the form from create to update. */
    reportId?: string;
    initial?: LeptoFormInitial | null;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [formError, setFormError] = useState<string | null>(null);
    const [stagedAttachments, setStagedAttachments] = useState<
        StagedAttachment[]
    >([]);
    const [uploadingAttachments, setUploadingAttachments] = useState(false);

    const isCity = actorRole === 'DINKES' || actorRole === 'ADMIN';
    const isPuskesmas = actorRole === 'PUSKESMAS';
    const isRs = actorRole === 'RUMAH_SAKIT';
    const isEdit = Boolean(reportId);

    const birthEndMonth = useMemo(() => new Date(), []);

    const initialWilayah = useMemo<WilayahSelection>(
        () => ({
            provinsi: initial?.provinsi ?? 'Jawa Barat',
            kota: initial?.kota ?? actorInstitutionCity ?? 'Kota Cirebon',
            kecamatan: initial?.kecamatan ?? '',
            kelurahan: initial?.kelurahan ?? '',
        }),
        [
            actorInstitutionCity,
            initial?.kecamatan,
            initial?.kelurahan,
            initial?.kota,
            initial?.provinsi,
        ],
    );

    const schema = useMemo(
        () => (reportId ? updateLeptoReportSchema : createLeptoReportSchema),
        [reportId],
    );

    const {
        register,
        control,
        setValue,
        setError,
        clearErrors,
        handleSubmit,
        formState: { errors },
    } = useForm<LeptoReportFormValues, unknown, CreateLeptoReportInput>({
        resolver: zodResolver(schema),
        mode: 'onTouched',
        defaultValues: {
            submitMode: 'SUBMIT',
            sourceType:
                initial?.sourceType ??
                (isRs ? 'RS' : isPuskesmas ? 'PUSKESMAS' : 'RS'),
            sourceInstitutionId: initial?.sourceInstitutionId ?? '',
            sourceFacilityName: initial?.sourceFacilityName ?? '',
            medicalRecordNumber: initial?.medicalRecordNumber ?? '',
            patientName: initial?.patientName ?? '',
            patientNik: initial?.patientNik ?? '',
            patientBirthDate: initial?.patientBirthDate ?? '',
            patientAge:
                initial?.patientAge && initial.patientAge !== ''
                    ? Number(initial.patientAge)
                    : undefined,
            patientAgeMonths:
                initial?.patientAgeMonths && initial.patientAgeMonths !== ''
                    ? Number(initial.patientAgeMonths)
                    : undefined,
            patientGender:
                initial?.patientGender === 'P' ? 'P' : 'L',
            parentOrKKName: initial?.parentOrKKName ?? '',
            phone: initial?.phone ?? '',
            patientAddress: initial?.patientAddress ?? '',
            rt: initial?.rt ?? '',
            rw: initial?.rw ?? '',
            occupation:
                (initial?.occupation as LeptoReportFormValues['occupation']) ??
                'PETANI',
            occupationOther: initial?.occupationOther ?? '',
            workAddress: initial?.workAddress ?? '',
            relativeName: initial?.relativeName ?? '',
            relativeAddress: initial?.relativeAddress ?? '',
            relativePhone: initial?.relativePhone ?? '',
            provinsi: initialWilayah.provinsi ?? 'Jawa Barat',
            kota: initialWilayah.kota ?? 'Kota Cirebon',
            kecamatan: initialWilayah.kecamatan ?? '',
            kelurahan: initialWilayah.kelurahan ?? '',
            onsetDate: initial?.onsetDate ?? '',
            admissionDate: initial?.admissionDate ?? '',
            wardName: initial?.wardName ?? '',
            hospitalHistory: initial?.hospitalHistory ?? [],
            outcome:
                (initial?.outcome as LeptoReportFormValues['outcome']) ??
                'MASIH_DIRAWAT',
            outcomeDate: initial?.outcomeDate ?? '',
            medicationDate: initial?.medicationDate ?? '',
            symFever: Boolean(initial?.symptoms?.symFever),
            symHeadache: Boolean(initial?.symptoms?.symHeadache),
            symMyalgia: Boolean(initial?.symptoms?.symMyalgia),
            symMalaise: Boolean(initial?.symptoms?.symMalaise),
            symConjunctivalSuffusion: Boolean(
                initial?.symptoms?.symConjunctivalSuffusion,
            ),
            symCalfPain: Boolean(initial?.symptoms?.symCalfPain),
            symJaundice: Boolean(initial?.symptoms?.symJaundice),
            symCoughBlood: Boolean(initial?.symptoms?.symCoughBlood),
            symHemorrhage: Boolean(initial?.symptoms?.symHemorrhage),
            symAnuriaAlogoria: Boolean(initial?.symptoms?.symAnuriaAlogoria),
            symArrhythmia: Boolean(initial?.symptoms?.symArrhythmia),
            symRenalFailure: Boolean(initial?.symptoms?.symRenalFailure),
            labLeukocyte: initial?.labLeukocyte ?? '',
            labPlateletMin: initial?.labPlateletMin ?? '',
            labBilirubin: initial?.labBilirubin ?? '',
            labSgotSgptMax: initial?.labSgotSgptMax ?? '',
            labChestXray: initial?.labChestXray ?? '',
            labCreatinine: initial?.labCreatinine ?? '',
            caseClass:
                (initial?.caseClass as LeptoReportFormValues['caseClass']) ??
                'SUSPEK',
            isKlbAlert: Boolean(initial?.isKlbAlert),
            clinicalNotes: initial?.clinicalNotes ?? '',
        },
    });

    const { fields: historyFields, append: appendHistory, remove: removeHistory } =
        useFieldArray({ control, name: 'hospitalHistory' });

    const watched = useWatch({ control });
    const sourceType = watched.sourceType ?? 'RS';
    const sourceInstitutionId = watched.sourceInstitutionId ?? '';
    const occupation = watched.occupation ?? 'PETANI';
    const outcome = watched.outcome ?? 'MASIH_DIRAWAT';
    const birthDateVal =
        typeof watched.patientBirthDate === 'string'
            ? watched.patientBirthDate
            : '';

    const cleanedNik = String(watched.patientNik ?? '').replace(/\D/g, '');
    const nikDigits = cleanedNik.length;
    const isValid16Nik = /^\d{16}$/.test(cleanedNik);

    // Auto-calculate patientAge and patientAgeMonths whenever patientBirthDate changes
    const calculatedAge = useMemo(() => {
        if (!birthDateVal || !birthDateVal.trim()) return null;
        return calculateAgeFromBirthDate(birthDateVal);
    }, [birthDateVal]);

    useEffect(() => {
        if (calculatedAge !== null) {
            setValue('patientAge', calculatedAge.years, {
                shouldValidate: true,
            });
            const derivedMonths =
                calculatedAge.years === 0
                    ? calculatedAge.months
                    : calculatedAge.years < 5 && calculatedAge.months > 0
                      ? calculatedAge.months
                      : undefined;
            setValue('patientAgeMonths', derivedMonths, {
                shouldValidate: true,
            });
        } else if (!isEdit) {
            setValue('patientAge', undefined);
            setValue('patientAgeMonths', undefined);
        }
    }, [calculatedAge, isEdit, setValue]);

    const activeKelurahan = useMemo(
        () =>
            kelurahanOptions.find(
                (k) =>
                    k.name.trim().toLowerCase() ===
                    (watched.kelurahan ?? '').trim().toLowerCase(),
            ),
        [kelurahanOptions, watched.kelurahan],
    );

    const displayedAge =
        calculatedAge !== null
            ? String(calculatedAge.years)
            : isEdit && initial?.patientAge
              ? initial.patientAge
              : '';

    function handleWilayahSelect(sel: WilayahSelection) {
        setValue('provinsi', sel.provinsi ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kota', sel.kota ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kecamatan', sel.kecamatan ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kelurahan', sel.kelurahan ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
    }

    function onValid(data: CreateLeptoReportInput) {
        setFormError(null);
        const mode = data.submitMode;
        const payload: CreateLeptoReportInput = {
            ...data,
            hospitalHistory: (data.hospitalHistory ?? []).filter((h) =>
                Boolean(h.name?.trim()),
            ),
            sourceInstitutionId:
                data.sourceInstitutionId &&
                data.sourceInstitutionId !== 'none' &&
                data.sourceInstitutionId !== 'MANUAL'
                    ? data.sourceInstitutionId
                    : undefined,
            sourceFacilityName: data.sourceFacilityName?.trim() || undefined,
        };

        startTransition(async () => {
            const res = reportId
                ? await updateLeptoReportAction(reportId, payload)
                : await createLeptoReportAction(payload);

            if (res.ok) {
                if (!reportId) {
                    const pendingFiles = stagedAttachments.filter(
                        (item) => item.status !== 'done',
                    );
                    let failedUploads = 0;

                    if (pendingFiles.length > 0 && res.id) {
                        setUploadingAttachments(true);
                        for (const item of pendingFiles) {
                            setStagedAttachments((prev) =>
                                prev.map((x) =>
                                    x.id === item.id
                                        ? {
                                              ...x,
                                              status: 'uploading',
                                              progress: 5,
                                          }
                                        : x,
                                ),
                            );
                            const uploadRes = await uploadStagedAttachment(
                                item.file,
                                { leptoReportId: res.id },
                                (pctValue) => {
                                    setStagedAttachments((prev) =>
                                        prev.map((x) =>
                                            x.id === item.id
                                                ? { ...x, progress: pctValue }
                                                : x,
                                        ),
                                    );
                                },
                            );
                            if (uploadRes.ok) {
                                setStagedAttachments((prev) =>
                                    prev.map((x) =>
                                        x.id === item.id
                                            ? {
                                                  ...x,
                                                  status: 'done',
                                                  progress: 100,
                                              }
                                            : x,
                                    ),
                                );
                            } else {
                                failedUploads += 1;
                                setStagedAttachments((prev) =>
                                    prev.map((x) =>
                                        x.id === item.id
                                            ? {
                                                  ...x,
                                                  status: 'error',
                                                  error:
                                                      uploadRes.error ??
                                                      'Gagal unggah',
                                              }
                                            : x,
                                    ),
                                );
                            }
                        }
                        setUploadingAttachments(false);
                    }

                    if (failedUploads > 0) {
                        toast.warning(
                            `Laporan ${res.reportNumber} tersimpan, namun ${failedUploads} lampiran gagal diunggah. Anda bisa mengunggah ulang dari halaman detail laporan.`,
                        );
                    } else {
                        toast.success(
                            mode === 'DRAFT'
                                ? 'Draf kasus Leptospirosis tersimpan.'
                                : `Laporan ${res.reportNumber} terkirim. Notifikasi sedang diproses.`,
                        );
                    }
                } else {
                    toast.success('Perubahan data kasus tersimpan.');
                }
                router.push(`/lepto/${res.id}`);
                return;
            }

            if ('fieldErrors' in res && res.fieldErrors) {
                for (const [key, msg] of Object.entries(res.fieldErrors)) {
                    if (key !== 'form' && msg) {
                        setError(key as keyof LeptoReportFormValues, {
                            type: 'server',
                            message: msg,
                        });
                    }
                }
            }
            setFormError(res.error);
            toast.error(res.error);
        });
    }

    function onInvalid(invalidErrors: FieldErrors<LeptoReportFormValues>) {
        const firstKey =
            FIELD_ORDER.find((k) => Boolean(invalidErrors[k])) ??
            (Object.keys(invalidErrors)[0] as
                | keyof LeptoReportFormValues
                | undefined);
        const firstMessage =
            (firstKey && invalidErrors[firstKey]?.message) ||
            'Periksa kembali isian formulir yang ditandai merah.';
        setFormError(String(firstMessage));
        toast.error(String(firstMessage));

        if (firstKey && typeof document !== 'undefined') {
            const el =
                document.getElementById(String(firstKey)) ??
                document.querySelector(`[name="${String(firstKey)}"]`);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if ('focus' in el && typeof el.focus === 'function') {
                    el.focus({ preventScroll: true });
                }
            }
        }
    }

    function submitWithMode(mode: 'DRAFT' | 'SUBMIT') {
        clearErrors();
        setFormError(null);
        setValue('submitMode', mode, { shouldValidate: false });
        void handleSubmit(onValid, onInvalid)();
    }

    const patientNameVal = String(watched.patientName ?? '').trim();
    const caseClassVal = (watched.caseClass ?? 'SUSPEK') as LeptoCaseClass;
    const hasSevereSign =
        Boolean(watched.symRenalFailure) ||
        Boolean(watched.symHemorrhage) ||
        Boolean(watched.symJaundice) ||
        Boolean(watched.symAnuriaAlogoria);

    // Completion mirrors the form's own required fields so the navigator never
    // reports "done" for a section that save still rejects.
    const steps = useMemo<FormStep[]>(
        () => [
            {
                id: 'sec-sumber',
                num: 1,
                label: 'Sumber Laporan',
                done: Boolean(watched.sourceType),
            },
            {
                id: 'sec-identitas',
                num: 2,
                label: 'Identitas Penderita',
                done:
                    patientNameVal.length >= 3 &&
                    (isValid16Nik || Boolean(birthDateVal)),
            },
            {
                id: 'sec-riwayat',
                num: 3,
                label: 'Riwayat Sakit',
                done: Boolean(watched.onsetDate),
            },
            {
                id: 'sec-gejala',
                num: 4,
                label: 'Gejala & Penunjang',
                done: SYMPTOM_CHECKS.some((s) => Boolean(watched[s.key])),
            },
            {
                id: 'sec-klasifikasi',
                num: 5,
                label: 'Klasifikasi',
                done: Boolean(watched.caseClass),
            },
            {
                id: 'sec-lampiran',
                num: 6,
                label: 'Lampiran',
                done: stagedAttachments.length > 0,
            },
        ],
        [
            patientNameVal,
            isValid16Nik,
            birthDateVal,
            stagedAttachments,
            watched,
        ],
    );

    const guidanceTone: 'bad' | 'warn' | 'positive' = hasSevereSign
        ? 'bad'
        : caseClassVal === 'KONFIRMASI'
          ? 'positive'
          : 'warn';
    const guidanceText = hasSevereSign
        ? 'Terdapat tanda berat (gagal ginjal, perdarahan, ikterik, atau anuria). Pastikan rujukan dan tatalaksana segera terdokumentasi.'
        : caseClassVal === 'KONFIRMASI'
          ? 'Klasifikasi konfirmasi: lengkapi hasil laboratorium/RDT dan riwayat paparan sebagai dasar bukti.'
          : 'Belum ada tanda berat. Lengkapi riwayat paparan (air/genangan, hewan, pekerjaan) dan hasil pemeriksaan penunjang.';

    return (
        <form
            noValidate
            onSubmit={(e) => {
                e.preventDefault();
                submitWithMode(isEdit ? 'SUBMIT' : 'SUBMIT');
            }}
            className="space-y-5 pb-20 sm:pb-6"
        >
            <StepNavigator steps={steps} />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
            <div className="min-w-0 space-y-4 lg:col-start-1">
            {formError && (
                <div
                    role="alert"
                    className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                >
                    {formError}
                </div>
            )}

            {/* Sumber laporan */}
            <FormSection
                id="sec-sumber"
                title="1. Sumber Laporan"
                icon={<Building2 className="size-4" aria-hidden />}
            >
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <Label htmlFor="sourceType">Sumber Kasus</Label>
                        <Controller
                            control={control}
                            name="sourceType"
                            render={({ field }) => (
                                <Select
                                    value={field.value ?? 'RS'}
                                    onValueChange={(v) =>
                                        field.onChange(
                                            v as 'RS' | 'PUSKESMAS' | 'MANUAL',
                                        )
                                    }
                                >
                                    <SelectTrigger
                                        id="sourceType"
                                        className="mt-1 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="RS">
                                            Rujukan / Laporan Rumah Sakit
                                        </SelectItem>
                                        <SelectItem value="PUSKESMAS">
                                            Temuan Poli Puskesmas
                                        </SelectItem>
                                        <SelectItem value="MANUAL">
                                            Laporan Warga / Manual
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                    {sourceType === 'RS' && (
                        <div>
                            <Label htmlFor="sourceInstitutionId">
                                Rumah Sakit Sumber
                            </Label>
                            <Controller
                                control={control}
                                name="sourceInstitutionId"
                                render={({ field }) => (
                                    <Select
                                        value={field.value ?? ''}
                                        onValueChange={field.onChange}
                                    >
                                        <SelectTrigger
                                            id="sourceInstitutionId"
                                            className="mt-1 w-full"
                                        >
                                            <SelectValue placeholder="Pilih RS (opsional)" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                Ketik manual
                                            </SelectItem>
                                            {hospitalOptions.map((h) => (
                                                <SelectItem
                                                    key={h.id}
                                                    value={h.id}
                                                >
                                                    {h.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {sourceInstitutionId === 'none' ||
                            sourceInstitutionId === '' ? (
                                <Input
                                    className="mt-1.5"
                                    placeholder="Nama RS sumber (jika tidak ada di daftar)"
                                    {...register('sourceFacilityName')}
                                />
                            ) : null}
                        </div>
                    )}
                    {sourceType !== 'RS' && (
                        <div>
                            <Label>Instansi Pelapor</Label>
                            <Input
                                className="mt-1"
                                value={
                                    isCity
                                        ? watched.sourceFacilityName ||
                                          actorInstitutionName ||
                                          'Dinas Kesehatan'
                                        : (actorInstitutionName ?? '')
                                }
                                disabled
                            />
                        </div>
                    )}
                    {isCity && sourceType !== 'RS' && (
                        <div>
                            <Label htmlFor="sourceInstitutionId">
                                Atas Nama Faskes (opsional)
                            </Label>
                            <Controller
                                control={control}
                                name="sourceInstitutionId"
                                render={({ field }) => (
                                    <Select
                                        value={field.value ?? ''}
                                        onValueChange={field.onChange}
                                    >
                                        <SelectTrigger
                                            id="sourceInstitutionId"
                                            className="mt-1 w-full"
                                        >
                                            <SelectValue placeholder="Pilih Puskesmas" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">
                                                Dinas Kesehatan
                                            </SelectItem>
                                            {puskesmasOptions.map((p) => (
                                                <SelectItem
                                                    key={p.id}
                                                    value={p.id}
                                                >
                                                    {p.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>
                    )}
                </div>
            </FormSection>

            {/* Identitas penderita */}
            <FormSection
                id="sec-identitas"
                title="2. Identitas Penderita"
                icon={<User className="size-4" aria-hidden />}
            >
                <div className="grid gap-3 md:grid-cols-3">
                    <div className="md:col-span-2">
                        <Label htmlFor="patientName">Nama Pasien *</Label>
                        <Input
                            id="patientName"
                            className={cn(
                                'mt-1',
                                errors.patientName &&
                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                            )}
                            placeholder="Sesuai KTP / KK / Rekam Medis"
                            aria-describedby={
                                errors.patientName
                                    ? 'patientNameError'
                                    : undefined
                            }
                            aria-invalid={Boolean(errors.patientName)}
                            {...register('patientName')}
                        />
                        <FieldError
                            id="patientNameError"
                            message={errors.patientName?.message}
                        />
                    </div>
                    <div>
                        <div className="flex items-center justify-between">
                            <Label htmlFor="patientNik">NIK (Opsional)</Label>
                            {nikDigits > 0 && (
                                <span
                                    className={cn(
                                        'rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums',
                                        isValid16Nik
                                            ? 'bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {isValid16Nik
                                        ? '16/16 Valid'
                                        : `${nikDigits}/16 digit`}
                                </span>
                            )}
                        </div>
                        <Controller
                            control={control}
                            name="patientNik"
                            render={({ field }) => (
                                <PatternFormat
                                    id="patientNik"
                                    value={
                                        typeof field.value === 'string'
                                            ? field.value
                                            : ''
                                    }
                                    onValueChange={(val) =>
                                        field.onChange(val.value)
                                    }
                                    onBlur={field.onBlur}
                                    format="#### #### #### ####"
                                    mask="_"
                                    placeholder="3274 0123 4567 8901"
                                    aria-describedby={
                                        errors.patientNik
                                            ? 'patientNikError'
                                            : undefined
                                    }
                                    aria-invalid={Boolean(errors.patientNik)}
                                    className={cn(
                                        'mt-1 h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-[13.5px] text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                        errors.patientNik &&
                                            'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                    )}
                                />
                            )}
                        />
                        <FieldError
                            id="patientNikError"
                            message={errors.patientNik?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="patientGender">Jenis Kelamin *</Label>
                        <Controller
                            control={control}
                            name="patientGender"
                            render={({ field }) => (
                                <Select
                                    value={field.value ?? 'L'}
                                    onValueChange={(v) =>
                                        field.onChange(v as 'L' | 'P')
                                    }
                                >
                                    <SelectTrigger
                                        id="patientGender"
                                        aria-invalid={Boolean(
                                            errors.patientGender,
                                        )}
                                        aria-describedby={
                                            errors.patientGender
                                                ? 'patientGenderError'
                                                : undefined
                                        }
                                        className={cn(
                                            'mt-1 w-full',
                                            errors.patientGender &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    >
                                        <SelectValue placeholder="Pilih" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="L">
                                            Laki-laki
                                        </SelectItem>
                                        <SelectItem value="P">
                                            Perempuan
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        />
                        <FieldError
                            id="patientGenderError"
                            message={errors.patientGender?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="patientBirthDate">
                            Tanggal Lahir {!isEdit ? '*' : ''}
                        </Label>
                        <Controller
                            control={control}
                            name="patientBirthDate"
                            render={({ field }) => (
                                <DateField
                                    id="patientBirthDate"
                                    value={
                                        typeof field.value === 'string'
                                            ? field.value
                                            : ''
                                    }
                                    onChange={(v) => field.onChange(v)}
                                    captionLayout="dropdown"
                                    startMonth={BIRTH_START_MONTH}
                                    endMonth={birthEndMonth}
                                    placeholder="Pilih tgl lahir"
                                    className="mt-1"
                                    aria-invalid={
                                        errors.patientBirthDate
                                            ? true
                                            : undefined
                                    }
                                    aria-describedby={
                                        errors.patientBirthDate
                                            ? 'patientBirthDateError'
                                            : undefined
                                    }
                                />
                            )}
                        />
                        {isEdit && !birthDateVal && initial?.patientAge && (
                            <p className="mt-1 text-[11.5px] text-muted-foreground">
                                Data lama belum memiliki tanggal lahir (isi
                                untuk menghitung ulang otomatis).
                            </p>
                        )}
                        <FieldError
                            id="patientBirthDateError"
                            message={errors.patientBirthDate?.message}
                        />
                    </div>
                    <div>
                        <div className="flex items-center justify-between">
                            <Label htmlFor="patientAge">
                                Umur (Otomatis)
                            </Label>
                            {calculatedAge !== null &&
                                calculatedAge.years === 0 && (
                                    <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                        Bayi ({calculatedAge.months} bln)
                                    </span>
                                )}
                            {calculatedAge !== null &&
                                calculatedAge.years > 0 &&
                                calculatedAge.years < 5 &&
                                calculatedAge.months > 0 && (
                                    <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                        {calculatedAge.years} th{' '}
                                        {calculatedAge.months} bln
                                    </span>
                                )}
                        </div>
                        <div className="relative mt-1">
                            <Input
                                id="patientAge"
                                readOnly
                                tabIndex={-1}
                                value={displayedAge}
                                placeholder="Otomatis"
                                className="cursor-not-allowed bg-[var(--raised)]/65 pr-16 font-mono tabular-nums"
                            />
                            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] font-medium text-muted-foreground">
                                Tahun
                            </span>
                        </div>
                        <FieldError
                            id="patientAgeError"
                            message={errors.patientAge?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="parentOrKKName">
                            Nama Orang Tua / KK
                        </Label>
                        <Input
                            id="parentOrKKName"
                            className="mt-1"
                            {...register('parentOrKKName')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="phone">Telp/HP (Opsional)</Label>
                        <Input
                            id="phone"
                            type="tel"
                            className={cn(
                                'mt-1 font-mono text-[13px]',
                                errors.phone &&
                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                            )}
                            inputMode="tel"
                            placeholder="0812-3456-7890"
                            aria-invalid={Boolean(errors.phone)}
                            aria-describedby={
                                errors.phone ? 'phoneError' : undefined
                            }
                            {...register('phone')}
                        />
                        <FieldError
                            id="phoneError"
                            message={errors.phone?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="occupation">Pekerjaan</Label>
                        <Controller
                            control={control}
                            name="occupation"
                            render={({ field }) => (
                                <Select
                                    value={field.value ?? 'PETANI'}
                                    onValueChange={field.onChange}
                                >
                                    <SelectTrigger
                                        id="occupation"
                                        className="mt-1 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {LEPTO_OCCUPATIONS.map((o) => (
                                            <SelectItem key={o} value={o}>
                                                {LEPTO_OCCUPATION_LABEL[o]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                    {occupation === 'LAINNYA' && (
                        <div>
                            <Label htmlFor="occupationOther">
                                Sebutkan Pekerjaan *
                            </Label>
                            <Input
                                id="occupationOther"
                                className={cn(
                                    'mt-1',
                                    errors.occupationOther &&
                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                )}
                                aria-invalid={Boolean(errors.occupationOther)}
                                aria-describedby={
                                    errors.occupationOther
                                        ? 'occupationOtherError'
                                        : undefined
                                }
                                {...register('occupationOther')}
                            />
                            <FieldError
                                id="occupationOtherError"
                                message={errors.occupationOther?.message}
                            />
                        </div>
                    )}
                    <div className="md:col-span-2">
                        <Label htmlFor="workAddress">Alamat Tempat Kerja</Label>
                        <Input
                            id="workAddress"
                            className="mt-1"
                            {...register('workAddress')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="medicalRecordNumber">
                            No. Rekam Medis (RM)
                        </Label>
                        <Input
                            id="medicalRecordNumber"
                            className="mt-1"
                            placeholder="Opsional"
                            {...register('medicalRecordNumber')}
                        />
                    </div>
                    <div className="md:col-span-3 grid gap-3 sm:grid-cols-[1fr_110px_110px]">
                        <div>
                            <Label htmlFor="patientAddress">
                                Alamat (Jalan, Blok, Pemukiman) *
                            </Label>
                            <Textarea
                                id="patientAddress"
                                className={cn(
                                    'mt-1 min-h-[64px]',
                                    errors.patientAddress &&
                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                )}
                                placeholder="Minimal 5 karakter (nama jalan, blok, nomor rumah)"
                                aria-describedby={
                                    errors.patientAddress
                                        ? 'patientAddressError'
                                        : undefined
                                }
                                aria-invalid={Boolean(errors.patientAddress)}
                                {...register('patientAddress')}
                            />
                            <FieldError
                                id="patientAddressError"
                                message={errors.patientAddress?.message}
                            />
                        </div>
                        <div>
                            <Label htmlFor="rt">RT</Label>
                            <Input
                                id="rt"
                                className="mt-1"
                                inputMode="numeric"
                                maxLength={8}
                                placeholder="001"
                                {...register('rt')}
                            />
                        </div>
                        <div>
                            <Label htmlFor="rw">RW</Label>
                            <Input
                                id="rw"
                                className="mt-1"
                                inputMode="numeric"
                                maxLength={8}
                                placeholder="002"
                                {...register('rw')}
                            />
                        </div>
                    </div>
                    <div className="md:col-span-3">
                        <Label>Wilayah Domisili (Provinsi → Kelurahan) *</Label>
                        <div className="mt-1">
                            <WilayahCascadingSelect
                                initialSelection={initialWilayah}
                                onSelect={handleWilayahSelect}
                                maxLevel="kelurahan"
                                required
                                provinsiError={errors.provinsi?.message}
                                kotaError={errors.kota?.message}
                                kecamatanError={errors.kecamatan?.message}
                                kelurahanError={errors.kelurahan?.message}
                            />
                        </div>
                    </div>
                    {activeKelurahan && (
                        <p className="text-[12px] text-muted-foreground md:col-span-3">
                            Terpilih: Kel. {activeKelurahan.name}, Kec.{' '}
                            {activeKelurahan.kecamatan}, {activeKelurahan.kota}
                        </p>
                    )}
                    <div>
                        <Label htmlFor="relativeName">
                            Saudara Dekat yang Dapat Dihubungi
                        </Label>
                        <Input
                            id="relativeName"
                            className="mt-1"
                            {...register('relativeName')}
                        />
                    </div>
                    <div className="md:col-span-2">
                        <Label htmlFor="relativeAddress">
                            Alamat Saudara (Desa/Kel, Kecamatan)
                        </Label>
                        <Input
                            id="relativeAddress"
                            className="mt-1"
                            {...register('relativeAddress')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="relativePhone">
                            No. HP Saudara (Opsional)
                        </Label>
                        <Input
                            id="relativePhone"
                            type="tel"
                            className={cn(
                                'mt-1 font-mono text-[13px]',
                                errors.relativePhone &&
                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                            )}
                            inputMode="tel"
                            placeholder="0812-3456-7890"
                            aria-invalid={Boolean(errors.relativePhone)}
                            aria-describedby={
                                errors.relativePhone
                                    ? 'relativePhoneError'
                                    : undefined
                            }
                            {...register('relativePhone')}
                        />
                        <FieldError
                            id="relativePhoneError"
                            message={errors.relativePhone?.message}
                        />
                    </div>
                </div>
            </FormSection>

            {/* Riwayat sakit */}
            <FormSection
                id="sec-riwayat"
                title="3. Riwayat Sakit"
                icon={<ClipboardList className="size-4" aria-hidden />}
            >
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label htmlFor="onsetDate">
                            Tanggal Mulai Sakit (Demam) *
                        </Label>
                        <Controller
                            control={control}
                            name="onsetDate"
                            render={({ field }) => (
                                <DateField
                                    id="onsetDate"
                                    value={
                                        typeof field.value === 'string'
                                            ? field.value
                                            : ''
                                    }
                                    onChange={(v) => field.onChange(v)}
                                    className="mt-1"
                                    aria-invalid={
                                        errors.onsetDate ? true : undefined
                                    }
                                    aria-describedby={
                                        errors.onsetDate
                                            ? 'onsetDateError'
                                            : undefined
                                    }
                                />
                            )}
                        />
                        <FieldError
                            id="onsetDateError"
                            message={errors.onsetDate?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="admissionDate">
                            Tanggal Masuk RS / Klinik
                        </Label>
                        <Controller
                            control={control}
                            name="admissionDate"
                            render={({ field }) => (
                                <DateField
                                    id="admissionDate"
                                    value={
                                        typeof field.value === 'string'
                                            ? field.value
                                            : ''
                                    }
                                    onChange={(v) => field.onChange(v)}
                                    className="mt-1"
                                    aria-invalid={
                                        errors.admissionDate ? true : undefined
                                    }
                                    aria-describedby={
                                        errors.admissionDate
                                            ? 'admissionDateError'
                                            : undefined
                                    }
                                />
                            )}
                        />
                        <FieldError
                            id="admissionDateError"
                            message={errors.admissionDate?.message}
                        />
                    </div>
                    <div>
                        <Label htmlFor="wardName">Ruang Rawat Inap</Label>
                        <Input
                            id="wardName"
                            className="mt-1"
                            {...register('wardName')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="outcome">
                            Keadaan Penderita Saat Ini
                        </Label>
                        <Controller
                            control={control}
                            name="outcome"
                            render={({ field }) => (
                                <Select
                                    value={field.value ?? 'MASIH_DIRAWAT'}
                                    onValueChange={field.onChange}
                                >
                                    <SelectTrigger
                                        id="outcome"
                                        className="mt-1 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {LEPTO_OUTCOMES.map((o) => (
                                            <SelectItem key={o} value={o}>
                                                {LEPTO_OUTCOME_LABEL[o]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                    {outcome !== 'MASIH_DIRAWAT' && (
                        <div>
                            <Label htmlFor="outcomeDate">
                                Tanggal Keadaan *
                            </Label>
                            <Controller
                                control={control}
                                name="outcomeDate"
                                render={({ field }) => (
                                    <DateField
                                        id="outcomeDate"
                                        value={
                                            typeof field.value === 'string'
                                                ? field.value
                                                : ''
                                        }
                                        onChange={(v) => field.onChange(v)}
                                        className="mt-1"
                                        aria-invalid={
                                            errors.outcomeDate
                                                ? true
                                                : undefined
                                        }
                                        aria-describedby={
                                            errors.outcomeDate
                                                ? 'outcomeDateError'
                                                : undefined
                                        }
                                    />
                                )}
                            />
                            <FieldError
                                id="outcomeDateError"
                                message={errors.outcomeDate?.message}
                            />
                        </div>
                    )}
                    <div>
                        <Label htmlFor="medicationDate">
                            Tanggal Pemberian Obat
                        </Label>
                        <Controller
                            control={control}
                            name="medicationDate"
                            render={({ field }) => (
                                <DateField
                                    id="medicationDate"
                                    value={
                                        typeof field.value === 'string'
                                            ? field.value
                                            : ''
                                    }
                                    onChange={(v) => field.onChange(v)}
                                    className="mt-1"
                                    aria-invalid={
                                        errors.medicationDate
                                            ? true
                                            : undefined
                                    }
                                    aria-describedby={
                                        errors.medicationDate
                                            ? 'medicationDateError'
                                            : undefined
                                    }
                                />
                            )}
                        />
                        <FieldError
                            id="medicationDateError"
                            message={errors.medicationDate?.message}
                        />
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>
                        Klinik / RS yang Pernah Memeriksa atau Merawat
                    </Label>
                    {historyFields.map((item, i) => (
                        <div
                            key={item.id}
                            className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border)] p-2 md:grid-cols-[1fr_1fr_auto]"
                        >
                            <Input
                                placeholder="Nama Klinik/RS"
                                {...register(`hospitalHistory.${i}.name`)}
                            />
                            <Input
                                placeholder="Alamat"
                                {...register(`hospitalHistory.${i}.address`)}
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => removeHistory(i)}
                            >
                                Hapus
                            </Button>
                        </div>
                    ))}
                    <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                            appendHistory({
                                name: '',
                                address: '',
                                admissionDate: '',
                            })
                        }
                    >
                        + Tambah Klinik/RS
                    </Button>
                </div>
            </FormSection>

            {/* Gejala & penunjang */}
            <FormSection
                id="sec-gejala"
                title="4. Gejala dan Hasil Pemeriksaan Penunjang"
                icon={<Stethoscope className="size-4" aria-hidden />}
            >
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {SYMPTOM_CHECKS.map((s) => {
                        const checked = Boolean(watched[s.key]);
                        return (
                            <label
                                key={s.key}
                                className={cn(
                                    'flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-[12.5px] transition-colors',
                                    checked
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-foreground'
                                        : 'border-[var(--border)] text-muted-foreground',
                                )}
                            >
                                <input
                                    type="checkbox"
                                    className="size-3.5 accent-[var(--accent)]"
                                    {...register(s.key)}
                                />
                                {s.label}
                            </label>
                        );
                    })}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label htmlFor="labLeukocyte">Leukosit</Label>
                        <Input
                            id="labLeukocyte"
                            className="mt-1"
                            {...register('labLeukocyte')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labPlateletMin">
                            Trombosit Terendah
                        </Label>
                        <Input
                            id="labPlateletMin"
                            className="mt-1"
                            {...register('labPlateletMin')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labBilirubin">Bilirubin</Label>
                        <Input
                            id="labBilirubin"
                            className="mt-1"
                            {...register('labBilirubin')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labSgotSgptMax">
                            SGOT/SGPT Tertinggi
                        </Label>
                        <Input
                            id="labSgotSgptMax"
                            className="mt-1"
                            {...register('labSgotSgptMax')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labChestXray">Foto Paru</Label>
                        <Input
                            id="labChestXray"
                            className="mt-1"
                            {...register('labChestXray')}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labCreatinine">Creatinin</Label>
                        <Input
                            id="labCreatinine"
                            className="mt-1"
                            {...register('labCreatinine')}
                        />
                    </div>
                </div>
            </FormSection>

            {/* Klasifikasi */}
            <FormSection
                id="sec-klasifikasi"
                title="5. Klasifikasi & Catatan"
                icon={<FileCheck2 className="size-4" aria-hidden />}
            >
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label htmlFor="caseClass">Klasifikasi Kasus</Label>
                        <Controller
                            control={control}
                            name="caseClass"
                            render={({ field }) => (
                                <Select
                                    value={field.value ?? 'SUSPEK'}
                                    onValueChange={field.onChange}
                                >
                                    <SelectTrigger
                                        id="caseClass"
                                        className="mt-1 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {LEPTO_CASE_CLASSES.map((c) => (
                                            <SelectItem key={c} value={c}>
                                                {LEPTO_CASE_CLASS_LABEL[c]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                    </div>
                    <label className="flex items-center gap-2 self-end rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2.5 text-[12.5px]">
                        <input
                            type="checkbox"
                            className="size-3.5 accent-[var(--accent)]"
                            {...register('isKlbAlert')}
                        />
                        Tandai KLB / Bencana (Alert WA 24 jam)
                    </label>
                    <div className="md:col-span-3">
                        <Label htmlFor="clinicalNotes">
                            Catatan Klinis / Konfirmasi Diagnosis
                        </Label>
                        <Textarea
                            id="clinicalNotes"
                            className={cn(
                                'mt-1 min-h-[72px]',
                                errors.clinicalNotes &&
                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                            )}
                            aria-invalid={Boolean(errors.clinicalNotes)}
                            aria-describedby={
                                errors.clinicalNotes
                                    ? 'clinicalNotesError'
                                    : undefined
                            }
                            {...register('clinicalNotes')}
                        />
                        <FieldError
                            id="clinicalNotesError"
                            message={errors.clinicalNotes?.message}
                        />
                    </div>
                </div>
            </FormSection>

            {/* Lampiran berkas */}
            <FormSection
                id="sec-lampiran"
                title="6. Lampiran Berkas (Opsional)"
                icon={<Paperclip className="size-4" aria-hidden />}
            >
                <p className="text-[12.5px] text-muted-foreground">
                    Unggah hasil lab/RDT, foto rontgen paru, surat rujukan, atau
                    dokumentasi PE (PDF/JPG/PNG/WEBP, maks. 10 MB).
                </p>
                {reportId ? (
                    <AttachmentDropzone
                        leptoReportId={reportId}
                        title="Unggah atau kelola lampiran kasus Leptospirosis"
                        subtitle="PDF, JPG, PNG, WEBP (maks 10 MB)"
                    />
                ) : (
                    <StagedAttachmentPicker
                        items={stagedAttachments}
                        onChange={setStagedAttachments}
                        disabled={pending || uploadingAttachments}
                        description="Seret & lepas hasil lab/RDT, rontgen paru, atau surat rujukan (PDF/JPG/PNG)"
                    />
                )}
            </FormSection>

            <div className="flex flex-wrap items-center justify-end gap-2 pb-4">
                {reportId ? (
                    <Button
                        type="button"
                        disabled={pending || uploadingAttachments}
                        onClick={() => submitWithMode('SUBMIT')}
                    >
                        {pending || uploadingAttachments ? (
                            <Loader2
                                className="size-4 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Save className="size-4" aria-hidden />
                        )}
                        {uploadingAttachments
                            ? 'Mengunggah lampiran…'
                            : 'Simpan Perubahan'}
                    </Button>
                ) : (
                    <>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending || uploadingAttachments}
                            onClick={() => submitWithMode('DRAFT')}
                        >
                            {pending || uploadingAttachments ? (
                                <Loader2
                                    className="size-4 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <Save className="size-4" aria-hidden />
                            )}
                            {uploadingAttachments
                                ? 'Mengunggah lampiran…'
                                : 'Simpan Draf'}
                        </Button>
                        <Button
                            type="button"
                            disabled={pending || uploadingAttachments}
                            onClick={() => submitWithMode('SUBMIT')}
                        >
                            {pending || uploadingAttachments ? (
                                <Loader2
                                    className="size-4 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <Send className="size-4" aria-hidden />
                            )}
                            {uploadingAttachments
                                ? 'Mengunggah lampiran…'
                                : 'Kirim Laporan'}
                        </Button>
                    </>
                )}
            </div>
            </div>

            <FormSummaryPanel
                headline={patientNameVal || null}
                subheadline={LEPTO_CASE_CLASS_LABEL[caseClassVal]}
                badge={
                    hasSevereSign
                        ? 'Tanda berat'
                        : LEPTO_CASE_CLASS_LABEL[caseClassVal]
                }
                badgeTone={guidanceTone}
                checklist={steps.map((s) => ({
                    key: s.id,
                    label: s.label,
                    done: s.done,
                    sectionId: s.id,
                    optional: s.id === 'sec-lampiran',
                }))}
                extra={
                    <div
                        className={cn(
                            'space-y-1.5 rounded-lg border p-3 text-[12px]',
                            hasSevereSign
                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                : caseClassVal === 'KONFIRMASI'
                                  ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                  : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                        )}
                    >
                        <div className="flex items-center gap-2 font-semibold">
                            {hasSevereSign ? (
                                <AlertTriangle
                                    className="size-3.5 shrink-0"
                                    aria-hidden
                                />
                            ) : (
                                <ShieldCheck
                                    className="size-3.5 shrink-0"
                                    aria-hidden
                                />
                            )}
                            <span>Panduan Klinis</span>
                        </div>
                        <p className="leading-relaxed">{guidanceText}</p>
                    </div>
                }
            />
            </div>
        </form>
    );
}
