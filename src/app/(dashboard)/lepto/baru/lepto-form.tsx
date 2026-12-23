'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
    AlertTriangle,
    Building2,
    ChevronDown,
    ClipboardList,
    FileCheck2,
    Loader2,
    Lock,
    MapPin,
    Paperclip,
    Plus,
    Save,
    Send,
    ShieldCheck,
    Stethoscope,
    Trash2,
    User,
    Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
    Controller,
    type FieldErrors,
    useFieldArray,
    useForm,
    useWatch,
} from 'react-hook-form';
import { PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { LabOcrScanner } from '@/components/ai/lab-ocr-scanner';
import { SmartTriageBanner } from '@/components/ai/smart-triage-banner';
import { DomicileGeotagPanel } from '@/components/geo/domicile-geotag-panel';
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
    rtCountsByRw?: number[] | null;
};

export type PuskesmasOptionLite = {
    id: string;
    name: string;
    city?: string | null;
    kelurahanList?: string[] | null;
};

export type HospitalOptionLite = {
    id: string;
    name: string;
    city: string | null;
};

function normArea(val?: string | null): string {
    return (val ?? '').trim().toLowerCase();
}

function normalizeRtRwCode(val?: string | null): string {
    const trimmed = (val ?? '').trim();
    if (!trimmed) return '';
    if (/^\d+$/.test(trimmed)) {
        const parsed = parseInt(trimmed, 10);
        if (Number.isSafeInteger(parsed) && parsed >= 0) {
            return parsed < 1000
                ? String(parsed).padStart(3, '0')
                : String(parsed);
        }
    }
    return trimmed;
}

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
    latitude?: string;
    longitude?: string;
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

const SYMPTOM_CHECKS: Array<{
    key: SymptomFieldKey;
    label: string;
    severe?: boolean;
}> = [
    { key: 'symFever', label: 'Demam Akut' },
    { key: 'symHeadache', label: 'Nyeri Kepala' },
    { key: 'symMyalgia', label: 'Myalgia (Nyeri Otot)' },
    { key: 'symMalaise', label: 'Malaise / Lemah' },
    { key: 'symConjunctivalSuffusion', label: 'Conjunctival Suffusion' },
    { key: 'symCalfPain', label: 'Nyeri Betis' },
    { key: 'symJaundice', label: 'Jaundice / Ikterik', severe: true },
    { key: 'symCoughBlood', label: 'Batuk dengan/tanpa Darah' },
    { key: 'symHemorrhage', label: 'Manifestasi Pendarahan', severe: true },
    { key: 'symAnuriaAlogoria', label: 'Anuria-Alogoria', severe: true },
    { key: 'symArrhythmia', label: 'Aritmia Jantung' },
    { key: 'symRenalFailure', label: 'Gagal Ginjal', severe: true },
];

const CASE_CLASS_DESC: Record<LeptoCaseClass, string> = {
    SUSPEK: 'Gejala klinis sesuai kriteria awal.',
    PROBABLE: 'Suspek disertai hasil lab awal/RDT.',
    KONFIRMASI: 'Terkonfirmasi uji laboratorium definitif.',
};

const NATIVE_SELECT_CLS =
    'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-base text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:bg-[var(--raised)]/60 disabled:text-muted-foreground sm:text-[13.5px]';

const READONLY_INPUT_CLS =
    'cursor-default bg-[var(--raised)]/70 text-muted-foreground focus-visible:border-[var(--control)] focus-visible:ring-[var(--control)]/30';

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
    'latitude',
    'longitude',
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

const FIELD_LABELS: Partial<Record<keyof LeptoReportFormValues, string>> = {
    sourceType: 'Sumber Pelaporan Kasus',
    sourceInstitutionId: 'Fasilitas Kesehatan Penemu',
    sourceFacilityName: 'Nama Fasilitas / Sumber',
    patientName: 'Nama Lengkap Pasien',
    patientNik: 'NIK',
    patientBirthDate: 'Tanggal Lahir',
    patientAge: 'Umur',
    patientGender: 'Jenis Kelamin',
    parentOrKKName: 'Nama Orang Tua / KK',
    phone: 'No. Telepon / HP Pasien',
    occupation: 'Pekerjaan',
    occupationOther: 'Sebutkan Pekerjaan',
    workAddress: 'Alamat Tempat Kerja',
    medicalRecordNumber: 'No. Rekam Medis (RM)',
    patientAddress: 'Alamat Lengkap Pasien',
    rt: 'RT',
    rw: 'RW',
    provinsi: 'Provinsi',
    kota: 'Kota / Kabupaten',
    kecamatan: 'Kecamatan',
    kelurahan: 'Kelurahan / Desa',
    latitude: 'Latitude',
    longitude: 'Longitude',
    relativeName: 'Nama Saudara Dekat',
    relativeAddress: 'Alamat Saudara',
    relativePhone: 'No. HP Saudara',
    onsetDate: 'Tanggal Mulai Sakit (Demam)',
    admissionDate: 'Tanggal Masuk RS / Klinik',
    wardName: 'Ruang Rawat Inap',
    outcome: 'Keadaan Penderita Saat Ini',
    outcomeDate: 'Tanggal Keadaan Penderita',
    medicationDate: 'Tanggal Pemberian Obat',
    caseClass: 'Klasifikasi Kasus',
    clinicalNotes: 'Catatan Klinis / Konfirmasi Diagnosis',
};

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
            className="text-[12px] leading-snug font-medium text-[var(--negative)]"
        >
            {message}
        </p>
    );
}

function Field({
    label,
    htmlFor,
    required,
    locked,
    badge,
    hint,
    hintId,
    error,
    errorId,
    className,
    children,
}: {
    label: string;
    htmlFor?: string;
    required?: boolean;
    locked?: boolean;
    badge?: React.ReactNode;
    hint?: string;
    hintId?: string;
    error?: string | null;
    errorId?: string;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <div className={cn('min-w-0 space-y-1.5', className)}>
            <div className="flex min-h-5 items-center justify-between gap-2">
                <Label
                    htmlFor={htmlFor}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-foreground"
                >
                    <span>
                        {label}
                        {required && (
                            <span
                                className="ml-0.5 text-[var(--negative)]"
                                aria-hidden="true"
                            >
                                *
                            </span>
                        )}
                    </span>
                    {locked && (
                        <Lock
                            className="size-3 shrink-0 text-muted-foreground"
                            aria-hidden
                        />
                    )}
                </Label>
                {badge}
            </div>
            {hint && (
                <p
                    id={hintId}
                    className="text-[11.5px] leading-snug text-muted-foreground"
                >
                    {hint}
                </p>
            )}
            {children}
            {errorId && <FieldError id={errorId} message={error} />}
        </div>
    );
}

function SubBlockHeader({
    title,
    aside,
    className,
}: {
    title: string;
    aside?: React.ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-5',
                className,
            )}
        >
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {title}
            </h3>
            {aside}
        </div>
    );
}

export function LeptoForm({
    kelurahanOptions,
    hospitalOptions,
    puskesmasOptions,
    actorRole,
    actorInstitutionId,
    actorInstitutionName,
    actorInstitutionCity,
    reportId,
    initial,
}: {
    kelurahanOptions: KelurahanOptionLite[];
    hospitalOptions: HospitalOptionLite[];
    puskesmasOptions: PuskesmasOptionLite[];
    actorRole: Role;
    actorInstitutionId?: string | null;
    actorInstitutionName: string | null;
    actorInstitutionCity: string | null;
    /** Present in edit mode: switches the form from create to update. */
    reportId?: string;
    initial?: LeptoFormInitial | null;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [formError, setFormError] = useState<string | null>(null);
    const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
    const errorSummaryRef = useRef<HTMLDivElement>(null);
    const [stagedAttachments, setStagedAttachments] = useState<
        StagedAttachment[]
    >([]);
    const [uploadingAttachments, setUploadingAttachments] = useState(false);

    const isCity = actorRole === 'DINKES' || actorRole === 'ADMIN';
    const isPuskesmas = actorRole === 'PUSKESMAS';
    const isRs = actorRole === 'RUMAH_SAKIT';
    const isEdit = Boolean(reportId);

    const [hospitalSelectValue, setHospitalSelectValue] = useState<string>(
        () => {
            const initSourceType =
                initial?.sourceType ??
                (isRs ? 'RS' : isPuskesmas ? 'PUSKESMAS' : 'RS');
            if (initSourceType !== 'RS') return '';
            if (
                initial?.sourceInstitutionId &&
                hospitalOptions.some(
                    (h) => h.id === initial.sourceInstitutionId,
                )
            ) {
                return initial.sourceInstitutionId;
            }
            if (initial?.sourceFacilityName) return 'MANUAL';
            return hospitalOptions.length === 0 ? 'MANUAL' : '';
        },
    );

    const birthEndMonth = useMemo(() => new Date(), []);

    const homeCity =
        kelurahanOptions[0]?.kota || actorInstitutionCity || 'Kota Cirebon';
    const homeProvinsi = kelurahanOptions[0]?.provinsi || 'Jawa Barat';

    const puskesmasByKelurahanName = useMemo(() => {
        const map = new Map<string, PuskesmasOptionLite>();
        for (const p of puskesmasOptions) {
            for (const kelName of p.kelurahanList ?? []) {
                const key = normArea(kelName);
                if (key && !map.has(key)) map.set(key, p);
            }
        }
        return map;
    }, [puskesmasOptions]);

    const kelurahansByPuskesmasId = useMemo(() => {
        const map = new Map<string, KelurahanOptionLite[]>();
        for (const p of puskesmasOptions) {
            const set = new Set((p.kelurahanList ?? []).map(normArea));
            map.set(
                p.id,
                kelurahanOptions.filter((k) => set.has(normArea(k.name))),
            );
        }
        return map;
    }, [puskesmasOptions, kelurahanOptions]);

    const initialDomicileState = useMemo(() => {
        const normHomeCity = normArea(homeCity);
        const matchedInitKel = initial?.kelurahan
            ? kelurahanOptions.find(
                  (k) => normArea(k.name) === normArea(initial.kelurahan),
              )
            : undefined;
        const initKotaMatchesMaster =
            Boolean(initial?.kota) &&
            (normArea(initial?.kota) === normHomeCity ||
                kelurahanOptions.some(
                    (k) => normArea(k.kota) === normArea(initial?.kota),
                ));
        const outside = Boolean(
            isEdit &&
                initial?.kota &&
                !initKotaMatchesMaster &&
                !matchedInitKel,
        );

        let pkmId = '';
        if (isEdit) {
            if (matchedInitKel) {
                pkmId =
                    puskesmasByKelurahanName.get(normArea(matchedInitKel.name))
                        ?.id ?? '';
            }
            if (
                !pkmId &&
                initial?.sourceInstitutionId &&
                puskesmasOptions.some(
                    (p) => p.id === initial.sourceInstitutionId,
                )
            ) {
                pkmId = initial.sourceInstitutionId;
            }
        } else if (
            isPuskesmas &&
            actorInstitutionId &&
            puskesmasOptions.some((p) => p.id === actorInstitutionId)
        ) {
            pkmId = actorInstitutionId;
        }

        const pkmKels = pkmId
            ? (kelurahansByPuskesmasId.get(pkmId) ?? [])
            : [];
        let kelId = matchedInitKel?.id ?? '';
        let defaultKel = initial?.kelurahan ?? '';
        let defaultKec = initial?.kecamatan ?? '';
        let defaultKota = outside
            ? (initial?.kota ?? '')
            : (matchedInitKel?.kota ?? initial?.kota ?? homeCity);
        let defaultProv = outside
            ? (initial?.provinsi ?? '')
            : (matchedInitKel?.provinsi ?? initial?.provinsi ?? homeProvinsi);

        if (!isEdit && !outside && pkmId) {
            const pkm = puskesmasOptions.find((p) => p.id === pkmId);
            defaultKota = pkmKels[0]?.kota ?? pkm?.city ?? homeCity;
            defaultProv = pkmKels[0]?.provinsi ?? homeProvinsi;
            if (pkmKels.length === 1) {
                kelId = pkmKels[0].id;
                defaultKel = pkmKels[0].name;
                defaultKec = pkmKels[0].kecamatan;
            } else if (pkmKels.length > 1) {
                const uniqueKecs = new Set(
                    pkmKels.map((k) => normArea(k.kecamatan)),
                );
                if (uniqueKecs.size === 1) {
                    defaultKec = pkmKels[0].kecamatan;
                }
            }
        }

        const defaultRw = normalizeRtRwCode(initial?.rw);
        const defaultRt = normalizeRtRwCode(initial?.rt);
        const initCounts = matchedInitKel?.rtCountsByRw ?? null;
        let manualRtRw = outside;
        if (
            !outside &&
            initCounts &&
            initCounts.length > 0 &&
            (defaultRw || defaultRt)
        ) {
            const rwNum = parseInt(defaultRw, 10);
            const rtNum = parseInt(defaultRt, 10);
            const rwOutOfRange =
                Boolean(defaultRw) &&
                (!Number.isInteger(rwNum) ||
                    rwNum < 1 ||
                    rwNum > initCounts.length);
            const rtOutOfRange =
                Boolean(defaultRt) &&
                (rwOutOfRange ||
                    !defaultRw ||
                    !Number.isInteger(rtNum) ||
                    rtNum < 1 ||
                    rtNum > (initCounts[rwNum - 1] ?? 0));
            if (rwOutOfRange || rtOutOfRange) {
                manualRtRw = true;
            }
        }

        return {
            outside,
            pkmId,
            kelId,
            defaultKel,
            defaultKec,
            defaultKota,
            defaultProv,
            defaultRw,
            defaultRt,
            manualRtRw,
        };
    }, [
        actorInstitutionId,
        homeCity,
        homeProvinsi,
        initial,
        isEdit,
        isPuskesmas,
        kelurahanOptions,
        kelurahansByPuskesmasId,
        puskesmasByKelurahanName,
        puskesmasOptions,
    ]);

    const [isOutsideCity, setIsOutsideCity] = useState(
        initialDomicileState.outside,
    );
    const [selectedPuskesmasId, setSelectedPuskesmasId] = useState(
        initialDomicileState.pkmId,
    );
    const [selectedKelurahanId, setSelectedKelurahanId] = useState(
        initialDomicileState.kelId,
    );
    const [manualRtRwOverride, setManualRtRwOverride] = useState(
        initialDomicileState.manualRtRw,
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
        formState: { errors, isDirty },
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
            rt: initialDomicileState.defaultRt,
            rw: initialDomicileState.defaultRw,
            occupation:
                (initial?.occupation as LeptoReportFormValues['occupation']) ??
                'PETANI',
            occupationOther: initial?.occupationOther ?? '',
            workAddress: initial?.workAddress ?? '',
            relativeName: initial?.relativeName ?? '',
            relativeAddress: initial?.relativeAddress ?? '',
            relativePhone: initial?.relativePhone ?? '',
            provinsi: initialDomicileState.defaultProv,
            kota: initialDomicileState.defaultKota,
            kecamatan: initialDomicileState.defaultKec,
            kelurahan: initialDomicileState.defaultKel,
            latitude: initial?.latitude ?? '',
            longitude: initial?.longitude ?? '',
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
    const clinicalNotesLen = String(watched.clinicalNotes ?? '').length;
    const selectedSymptomCount = SYMPTOM_CHECKS.filter((s) =>
        Boolean(watched[s.key]),
    ).length;

    const errorEntries = useMemo(() => {
        const list: Array<{
            key: keyof LeptoReportFormValues;
            label: string;
            message: string;
        }> = [];
        const seen = new Set<string>();
        for (const k of FIELD_ORDER) {
            const msg = errors[k]?.message;
            if (msg) {
                seen.add(k);
                list.push({
                    key: k,
                    label: FIELD_LABELS[k] ?? String(k),
                    message: String(msg),
                });
            }
        }
        for (const k of Object.keys(errors) as Array<
            keyof LeptoReportFormValues
        >) {
            if (seen.has(k)) continue;
            const msg = errors[k]?.message;
            if (msg) {
                list.push({
                    key: k,
                    label: FIELD_LABELS[k] ?? String(k),
                    message: String(msg),
                });
            }
        }
        return list;
    }, [errors]);

    useEffect(() => {
        if (!isDirty || pending || uploadingAttachments) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [isDirty, pending, uploadingAttachments]);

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
            (selectedKelurahanId
                ? kelurahanOptions.find((k) => k.id === selectedKelurahanId)
                : undefined) ??
            kelurahanOptions.find(
                (k) => normArea(k.name) === normArea(watched.kelurahan),
            ),
        [kelurahanOptions, selectedKelurahanId, watched.kelurahan],
    );

    const activeRtCounts = useMemo(
        () =>
            activeKelurahan?.rtCountsByRw &&
            activeKelurahan.rtCountsByRw.length > 0
                ? activeKelurahan.rtCountsByRw
                : null,
        [activeKelurahan],
    );

    const selectedRwIndex = useMemo(() => {
        const parsed = parseInt(String(watched.rw ?? ''), 10);
        if (!Number.isInteger(parsed) || parsed < 1) return null;
        return parsed;
    }, [watched.rw]);

    const maxRtForSelectedRw =
        activeRtCounts &&
        selectedRwIndex !== null &&
        selectedRwIndex <= activeRtCounts.length
            ? activeRtCounts[selectedRwIndex - 1]
            : 0;

    const lockInCityDomicile = !isOutsideCity && kelurahanOptions.length > 0;
    const useStructuredRtRw =
        !isOutsideCity && !manualRtRwOverride && Boolean(activeRtCounts);

    const selectedPkmKelurahans = useMemo(
        () =>
            selectedPuskesmasId
                ? (kelurahansByPuskesmasId.get(selectedPuskesmasId) ?? [])
                : [],
        [kelurahansByPuskesmasId, selectedPuskesmasId],
    );

    const otherKelurahans = useMemo(() => {
        if (selectedPkmKelurahans.length === 0) return kelurahanOptions;
        const pkmKelIds = new Set(selectedPkmKelurahans.map((k) => k.id));
        return kelurahanOptions.filter((k) => !pkmKelIds.has(k.id));
    }, [kelurahanOptions, selectedPkmKelurahans]);

    const displayedAge =
        calculatedAge !== null
            ? String(calculatedAge.years)
            : isEdit && initial?.patientAge
              ? initial.patientAge
              : '';

    function applyPuskesmasSelection(pkmId: string) {
        setSelectedPuskesmasId(pkmId);
        setManualRtRwOverride(false);
        setValue('rw', '', { shouldValidate: true });
        setValue('rt', '', { shouldValidate: true });

        if (!pkmId) {
            setSelectedKelurahanId('');
            setValue('kelurahan', '', { shouldValidate: true });
            setValue('kecamatan', '', { shouldValidate: true });
            setValue('kota', homeCity, { shouldValidate: true });
            setValue('provinsi', homeProvinsi, { shouldValidate: true });
            return;
        }

        const pkm = puskesmasOptions.find((p) => p.id === pkmId);
        const matchedKels = kelurahansByPuskesmasId.get(pkmId) ?? [];
        const nextKota = matchedKels[0]?.kota ?? pkm?.city ?? homeCity;
        const nextProv = matchedKels[0]?.provinsi ?? homeProvinsi;
        setValue('kota', nextKota, { shouldValidate: true, shouldDirty: true });
        setValue('provinsi', nextProv, {
            shouldValidate: true,
            shouldDirty: true,
        });

        if (matchedKels.length === 1) {
            const single = matchedKels[0];
            setSelectedKelurahanId(single.id);
            setValue('kelurahan', single.name, {
                shouldValidate: true,
                shouldDirty: true,
            });
            setValue('kecamatan', single.kecamatan, {
                shouldValidate: true,
                shouldDirty: true,
            });
        } else if (matchedKels.length > 1) {
            setSelectedKelurahanId('');
            setValue('kelurahan', '', { shouldValidate: true });
            const uniqueKecs = new Set(
                matchedKels.map((k) => normArea(k.kecamatan)),
            );
            setValue(
                'kecamatan',
                uniqueKecs.size === 1 ? matchedKels[0].kecamatan : '',
                { shouldValidate: true },
            );
        } else {
            setSelectedKelurahanId('');
            setValue('kelurahan', '', { shouldValidate: true });
            setValue('kecamatan', '', { shouldValidate: true });
        }
    }

    function applyKelurahanSelection(kelId: string) {
        setSelectedKelurahanId(kelId);
        setManualRtRwOverride(false);
        setValue('rw', '', { shouldValidate: true });
        setValue('rt', '', { shouldValidate: true });

        if (!kelId) {
            setValue('kelurahan', '', { shouldValidate: true });
            setValue('kecamatan', '', { shouldValidate: true });
            setValue('kota', homeCity, { shouldValidate: true });
            setValue('provinsi', homeProvinsi, { shouldValidate: true });
            return;
        }

        const opt = kelurahanOptions.find((k) => k.id === kelId);
        if (!opt) return;

        setValue('kelurahan', opt.name, {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kecamatan', opt.kecamatan, {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kota', opt.kota, { shouldValidate: true, shouldDirty: true });
        setValue('provinsi', opt.provinsi, {
            shouldValidate: true,
            shouldDirty: true,
        });

        const ownerPkm = puskesmasByKelurahanName.get(normArea(opt.name));
        if (ownerPkm) {
            setSelectedPuskesmasId(ownerPkm.id);
        }
    }

    function handleOutsideWilayahSelect(sel: WilayahSelection) {
        setValue('provinsi', sel.provinsi ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
        setValue('kota', sel.kota ?? '', {
            shouldValidate: true,
            shouldDirty: true,
        });
    }

    function switchDomicileMode(nextOutside: boolean) {
        if (nextOutside === isOutsideCity) return;
        setIsOutsideCity(nextOutside);
        if (nextOutside) {
            setManualRtRwOverride(true);
            setSelectedKelurahanId('');
            setValue('kelurahan', '', { shouldValidate: false });
            setValue('kecamatan', '', { shouldValidate: false });
            setValue('kota', '', { shouldValidate: false });
            setValue('provinsi', '', { shouldValidate: false });
            setValue('rw', '', { shouldValidate: false });
            setValue('rt', '', { shouldValidate: false });
            clearErrors(['kelurahan', 'kecamatan', 'kota', 'provinsi']);
            return;
        }

        setManualRtRwOverride(false);
        const preferredPkm =
            selectedPuskesmasId ||
            (isCity &&
            sourceType !== 'RS' &&
            sourceInstitutionId &&
            sourceInstitutionId !== 'none'
                ? sourceInstitutionId
                : '') ||
            (isPuskesmas && actorInstitutionId ? actorInstitutionId : '');
        if (preferredPkm) {
            applyPuskesmasSelection(preferredPkm);
        } else {
            setSelectedKelurahanId('');
            setValue('kelurahan', '', { shouldValidate: false });
            setValue('kecamatan', '', { shouldValidate: false });
            setValue('kota', homeCity, { shouldValidate: true });
            setValue('provinsi', homeProvinsi, { shouldValidate: true });
            setValue('rw', '', { shouldValidate: false });
            setValue('rt', '', { shouldValidate: false });
        }
    }

    function selectSourceType(next: 'PUSKESMAS' | 'RS' | 'MANUAL') {
        setValue('sourceType', next, {
            shouldDirty: true,
            shouldValidate: true,
        });
        clearErrors(['sourceType', 'sourceInstitutionId', 'sourceFacilityName']);
        if (next === 'RS') {
            setHospitalSelectValue(hospitalOptions.length === 0 ? 'MANUAL' : '');
            setValue('sourceInstitutionId', '', { shouldDirty: true });
            setValue('sourceFacilityName', '', { shouldDirty: true });
        } else if (next === 'PUSKESMAS') {
            setHospitalSelectValue('');
            if (isPuskesmas && actorInstitutionId) {
                setValue('sourceInstitutionId', actorInstitutionId, {
                    shouldDirty: true,
                });
                setValue('sourceFacilityName', actorInstitutionName ?? '', {
                    shouldDirty: true,
                });
            } else {
                setValue('sourceInstitutionId', '', { shouldDirty: true });
                setValue('sourceFacilityName', '', { shouldDirty: true });
            }
        } else {
            setHospitalSelectValue('');
            setValue('sourceInstitutionId', '', { shouldDirty: true });
            setValue('sourceFacilityName', '', { shouldDirty: true });
        }
    }

    function focusFieldByKey(key: string) {
        if (typeof document === 'undefined') return;
        const targetId =
            key === 'kelurahan' && !isOutsideCity
                ? 'lepto-kelurahan-select'
                : key;
        const el =
            document.getElementById(targetId) ??
            document.getElementById(key) ??
            document.querySelector(`[name="${key}"]`);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if ('focus' in el && typeof el.focus === 'function') {
                el.focus({ preventScroll: true });
            }
        }
    }

    function onValid(data: CreateLeptoReportInput) {
        setFormError(null);
        setHasAttemptedSubmit(false);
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
        setHasAttemptedSubmit(true);
        const invalidKeys = Object.keys(invalidErrors);
        const firstKey =
            FIELD_ORDER.find((k) => Boolean(invalidErrors[k])) ??
            (invalidKeys[0] as keyof LeptoReportFormValues | undefined);
        const firstMessage =
            (firstKey && invalidErrors[firstKey]?.message) ||
            'Periksa kembali isian formulir yang ditandai merah.';
        setFormError(invalidKeys.length === 1 ? String(firstMessage) : null);
        toast.error(String(firstMessage));

        if (invalidKeys.length >= 2) {
            requestAnimationFrame(() => {
                errorSummaryRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                });
                errorSummaryRef.current?.focus({ preventScroll: true });
            });
            return;
        }

        if (firstKey) {
            focusFieldByKey(String(firstKey));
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
                    (isValid16Nik || Boolean(birthDateVal)) &&
                    String(watched.patientAddress ?? '').trim().length >= 5 &&
                    Boolean(String(watched.kelurahan ?? '').trim()) &&
                    Boolean(String(watched.kecamatan ?? '').trim()) &&
                    Boolean(String(watched.kota ?? '').trim()) &&
                    Boolean(String(watched.provinsi ?? '').trim()),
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
            data-submitted={hasAttemptedSubmit || undefined}
            onSubmit={(e) => {
                e.preventDefault();
                submitWithMode('SUBMIT');
            }}
            className="space-y-5 pb-20 sm:pb-6"
        >
            <StepNavigator
                steps={steps}
                className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-6"
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
            <div className="min-w-0 space-y-5 lg:col-start-1">
            <LabOcrScanner
                module="LEPTO"
                onApply={(ocr) => {
                    if (ocr.nik) setValue('patientNik', ocr.nik, { shouldValidate: true });
                    if (ocr.patientName) setValue('patientName', ocr.patientName, { shouldValidate: true });
                    if (ocr.testDateIso) setValue('admissionDate', ocr.testDateIso, { shouldValidate: true });
                    if (ocr.plateletCount !== null) setValue('labPlateletMin', String(ocr.plateletCount), { shouldValidate: true });
                    if (ocr.leukocyte !== null) setValue('labLeukocyte', String(ocr.leukocyte), { shouldValidate: true });
                }}
            />
            <InputErrorBanner
                module="LEPTO"
                values={watched as Record<string, unknown>}
                kelurahanOptions={kelurahanOptions}
                onApplyFix={(fix) => {
                    setValue(
                        fix.field as keyof LeptoReportFormValues,
                        String(fix.value) as never,
                        { shouldValidate: true },
                    );
                }}
            />
            <SmartTriageBanner
                module="LEPTO"
                values={watched as Record<string, unknown>}
            />
            {((hasAttemptedSubmit && errorEntries.length > 0) || formError) && (
                <div
                    ref={errorSummaryRef}
                    tabIndex={-1}
                    role="alert"
                    aria-labelledby="lepto-error-summary-title"
                    className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--pill-negative-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--negative)]/40"
                >
                    <p
                        id="lepto-error-summary-title"
                        className="flex items-center gap-2 font-semibold"
                    >
                        <AlertTriangle className="size-4 shrink-0" aria-hidden />
                        {hasAttemptedSubmit && errorEntries.length > 0
                            ? 'Periksa kembali isian berikut'
                            : 'Formulir belum dapat disimpan'}
                    </p>
                    {hasAttemptedSubmit && errorEntries.length > 0 ? (
                        <ul className="mt-2 space-y-1 pl-6">
                            {errorEntries.map((item) => (
                                <li key={item.key} className="list-disc">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            focusFieldByKey(String(item.key))
                                        }
                                        className="cursor-pointer text-left underline underline-offset-2 hover:opacity-80"
                                    >
                                        <span className="font-medium">
                                            {item.label}:
                                        </span>{' '}
                                        {item.message}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-1 pl-6">{formError}</p>
                    )}
                </div>
            )}

            {/* 1. Sumber pelaporan kasus (Faskes Penemu) */}
            <FormSection
                id="sec-sumber"
                title="1. Sumber Pelaporan Kasus (Faskes Penemu)"
                hint="Identitas fasilitas kesehatan penemu pertama kasus Leptospirosis."
                icon={<Building2 className="size-4" aria-hidden />}
                aside={
                    <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                        Peran: {actorRole}
                    </span>
                }
            >
                {isRs ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/8 p-4">
                        <div className="flex min-w-0 items-center gap-3.5">
                            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                <Building2 className="size-5" aria-hidden />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="truncate text-[14.5px] font-semibold text-foreground">
                                        {actorInstitutionName || 'Rumah Sakit'}
                                    </p>
                                    <span className="rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                        Faskes Rumah Sakit
                                    </span>
                                </div>
                                <p className="mt-0.5 text-[12px] text-muted-foreground">
                                    Sumber pelaporan otomatis sesuai akun Rumah
                                    Sakit Anda; kasus diteruskan ke Puskesmas
                                    domisili.
                                </p>
                            </div>
                        </div>
                        <Lock
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden
                        />
                    </div>
                ) : (
                    <div className="space-y-4">
                        <fieldset className="space-y-2">
                            <legend className="sr-only">
                                Pilih sumber pelaporan kasus
                            </legend>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <button
                                    type="button"
                                    aria-pressed={sourceType === 'PUSKESMAS'}
                                    onClick={() =>
                                        selectSourceType('PUSKESMAS')
                                    }
                                    className={cn(
                                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                        sourceType === 'PUSKESMAS'
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-2 ring-[var(--accent)]/25'
                                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                    )}
                                >
                                    <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
                                        <Stethoscope
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                            <span>Puskesmas (Poli / IGD)</span>
                                            {sourceType === 'PUSKESMAS' && (
                                                <span className="rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                                                    Aktif
                                                </span>
                                            )}
                                        </p>
                                        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                            {isCity
                                                ? 'Catat sebagai temuan langsung dari Puskesmas.'
                                                : `Temuan langsung ${actorInstitutionName || 'Puskesmas Anda'}.`}
                                        </p>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    aria-pressed={sourceType === 'RS'}
                                    onClick={() => selectSourceType('RS')}
                                    className={cn(
                                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                        sourceType === 'RS'
                                            ? 'border-sky-500 bg-sky-500/10 ring-2 ring-sky-500/25'
                                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                    )}
                                >
                                    <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                        <Building2
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                            <span>Sumber Rumah Sakit (RS)</span>
                                            {sourceType === 'RS' && (
                                                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                                    Aktif
                                                </span>
                                            )}
                                        </p>
                                        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                            Kasus ditemukan di RS terdaftar atau
                                            input manual.
                                        </p>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    aria-pressed={sourceType === 'MANUAL'}
                                    onClick={() => selectSourceType('MANUAL')}
                                    className={cn(
                                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                        sourceType === 'MANUAL'
                                            ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/25'
                                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                    )}
                                >
                                    <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                        <Users
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                            <span>Laporan Warga / Manual</span>
                                            {sourceType === 'MANUAL' && (
                                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                                    Aktif
                                                </span>
                                            )}
                                        </p>
                                        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                            Laporan masyarakat, kader, atau
                                            faskes lain.
                                        </p>
                                    </div>
                                </button>
                            </div>
                        </fieldset>

                        {sourceType === 'RS' && (
                            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                {hospitalOptions.length > 0 && (
                                    <Field
                                        label="Pilih Rumah Sakit Penemu"
                                        htmlFor="sourceInstitutionId"
                                        error={
                                            hospitalSelectValue !== 'MANUAL'
                                                ? errors.sourceInstitutionId
                                                      ?.message
                                                : undefined
                                        }
                                        errorId="sourceInstitutionIdError"
                                    >
                                        <div className="relative">
                                            <select
                                                id="sourceInstitutionId"
                                                value={hospitalSelectValue}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setHospitalSelectValue(val);
                                                    if (
                                                        !val ||
                                                        val === 'MANUAL'
                                                    ) {
                                                        setValue(
                                                            'sourceInstitutionId',
                                                            '',
                                                            {
                                                                shouldDirty: true,
                                                            },
                                                        );
                                                        if (val === 'MANUAL') {
                                                            setValue(
                                                                'sourceFacilityName',
                                                                '',
                                                                {
                                                                    shouldDirty: true,
                                                                },
                                                            );
                                                        }
                                                    } else {
                                                        const chosen =
                                                            hospitalOptions.find(
                                                                (h) =>
                                                                    h.id ===
                                                                    val,
                                                            );
                                                        setValue(
                                                            'sourceInstitutionId',
                                                            val,
                                                            {
                                                                shouldDirty: true,
                                                            },
                                                        );
                                                        setValue(
                                                            'sourceFacilityName',
                                                            chosen?.name ?? '',
                                                            {
                                                                shouldDirty: true,
                                                            },
                                                        );
                                                    }
                                                }}
                                                className={NATIVE_SELECT_CLS}
                                            >
                                                <option value="">
                                                    Pilih Rumah Sakit penemu…
                                                </option>
                                                {hospitalOptions.map((h) => (
                                                    <option
                                                        key={h.id}
                                                        value={h.id}
                                                    >
                                                        {h.name}
                                                        {h.city
                                                            ? ` · ${h.city}`
                                                            : ''}
                                                    </option>
                                                ))}
                                                <option value="MANUAL">
                                                    + Ketik manual nama Rumah
                                                    Sakit / Klinik lain…
                                                </option>
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </Field>
                                )}

                                {(hospitalSelectValue === 'MANUAL' ||
                                    hospitalOptions.length === 0) && (
                                    <Field
                                        label="Nama Rumah Sakit / Faskes Penemu (Manual)"
                                        htmlFor="sourceFacilityName"
                                        error={
                                            errors.sourceFacilityName?.message
                                        }
                                        errorId="sourceFacilityNameError"
                                    >
                                        <Input
                                            id="sourceFacilityName"
                                            placeholder="Contoh: RSUD Waled / Klinik Mitra Sehat"
                                            aria-invalid={Boolean(
                                                errors.sourceFacilityName,
                                            )}
                                            aria-describedby={
                                                errors.sourceFacilityName
                                                    ? 'sourceFacilityNameError'
                                                    : undefined
                                            }
                                            {...register('sourceFacilityName')}
                                        />
                                    </Field>
                                )}
                            </div>
                        )}

                        {sourceType === 'PUSKESMAS' && (
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                {isCity && puskesmasOptions.length > 0 ? (
                                    <Field
                                        label="Pilih Puskesmas Penemu (Opsional)"
                                        htmlFor="sourceInstitutionId"
                                        hint="Memilih Puskesmas akan mengisi wilayah domisili secara otomatis."
                                        hintId="sourceInstitutionIdHint"
                                    >
                                        <div className="relative">
                                            <select
                                                id="sourceInstitutionId"
                                                aria-describedby="sourceInstitutionIdHint"
                                                value={
                                                    sourceInstitutionId ===
                                                    'none'
                                                        ? ''
                                                        : sourceInstitutionId
                                                }
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    const chosen =
                                                        puskesmasOptions.find(
                                                            (p) => p.id === val,
                                                        );
                                                    setValue(
                                                        'sourceInstitutionId',
                                                        val,
                                                        { shouldDirty: true },
                                                    );
                                                    setValue(
                                                        'sourceFacilityName',
                                                        chosen?.name ?? '',
                                                        { shouldDirty: true },
                                                    );
                                                    if (
                                                        !isOutsideCity &&
                                                        val &&
                                                        val !== 'none'
                                                    ) {
                                                        applyPuskesmasSelection(
                                                            val,
                                                        );
                                                    }
                                                }}
                                                className={NATIVE_SELECT_CLS}
                                            >
                                                <option value="">
                                                    Gunakan{' '}
                                                    {actorInstitutionName ||
                                                        'Dinas Kesehatan'}
                                                </option>
                                                {puskesmasOptions.map((p) => (
                                                    <option
                                                        key={p.id}
                                                        value={p.id}
                                                    >
                                                        {p.name}
                                                    </option>
                                                ))}
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </Field>
                                ) : (
                                    <div className="flex items-center justify-between gap-3 text-[13px]">
                                        <div className="min-w-0">
                                            <span className="text-muted-foreground">
                                                Faskes pelapor:{' '}
                                            </span>
                                            <strong className="font-semibold text-foreground">
                                                {actorInstitutionName ||
                                                    'Puskesmas'}
                                            </strong>
                                        </div>
                                        <Lock
                                            className="size-4 shrink-0 text-muted-foreground"
                                            aria-hidden
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {sourceType === 'MANUAL' && (
                            <div
                                className={cn(
                                    'grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5',
                                    isCity && puskesmasOptions.length > 0
                                        ? 'grid-cols-1 sm:grid-cols-2'
                                        : 'grid-cols-1',
                                )}
                            >
                                <Field
                                    label="Nama Sumber / Pelapor / Faskes Lain"
                                    htmlFor="sourceFacilityName"
                                    error={errors.sourceFacilityName?.message}
                                    errorId="sourceFacilityNameError"
                                >
                                    <Input
                                        id="sourceFacilityName"
                                        placeholder="Contoh: Kader RW 03 / Klinik Pratama"
                                        aria-invalid={Boolean(
                                            errors.sourceFacilityName,
                                        )}
                                        aria-describedby={
                                            errors.sourceFacilityName
                                                ? 'sourceFacilityNameError'
                                                : undefined
                                        }
                                        {...register('sourceFacilityName')}
                                    />
                                </Field>

                                {isCity && puskesmasOptions.length > 0 && (
                                    <Field
                                        label="Puskesmas Wilayah / Atas Nama (Opsional)"
                                        htmlFor="sourceInstitutionId"
                                    >
                                        <div className="relative">
                                            <select
                                                id="sourceInstitutionId"
                                                value={
                                                    sourceInstitutionId ===
                                                    'none'
                                                        ? ''
                                                        : sourceInstitutionId
                                                }
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setValue(
                                                        'sourceInstitutionId',
                                                        val,
                                                        { shouldDirty: true },
                                                    );
                                                    if (
                                                        !isOutsideCity &&
                                                        val &&
                                                        val !== 'none'
                                                    ) {
                                                        applyPuskesmasSelection(
                                                            val,
                                                        );
                                                    }
                                                }}
                                                className={NATIVE_SELECT_CLS}
                                            >
                                                <option value="">
                                                    Dinas Kesehatan
                                                </option>
                                                {puskesmasOptions.map((p) => (
                                                    <option
                                                        key={p.id}
                                                        value={p.id}
                                                    >
                                                        {p.name}
                                                    </option>
                                                ))}
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </Field>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </FormSection>

            {/* 2. Identitas penderita */}
            <FormSection
                id="sec-identitas"
                title="2. Identitas Penderita"
                hint="Data kependudukan, pekerjaan, alamat domisili, dan kontak keluarga pasien."
                icon={<User className="size-4" aria-hidden />}
            >
                {/* Sub-block A: Data Pokok Pasien */}
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field
                            label="Nama Lengkap Pasien"
                            htmlFor="patientName"
                            required
                            error={errors.patientName?.message}
                            errorId="patientNameError"
                        >
                            <Input
                                id="patientName"
                                required
                                autoComplete="name"
                                spellCheck={false}
                                placeholder="Sesuai KTP / KK / Rekam Medis"
                                aria-describedby={
                                    errors.patientName
                                        ? 'patientNameError'
                                        : undefined
                                }
                                aria-invalid={Boolean(errors.patientName)}
                                {...register('patientName')}
                            />
                        </Field>

                        <Field
                            label="NIK (Opsional)"
                            htmlFor="patientNik"
                            badge={
                                <span
                                    className={cn(
                                        'rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums',
                                        isValid16Nik
                                            ? 'bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    {nikDigits > 0
                                        ? isValid16Nik
                                            ? '16/16 Valid'
                                            : `${nikDigits}/16 digit`
                                        : 'Boleh kosong'}
                                </span>
                            }
                            error={errors.patientNik?.message}
                            errorId="patientNikError"
                        >
                            <Controller
                                control={control}
                                name="patientNik"
                                render={({ field }) => (
                                    <PatternFormat
                                        id="patientNik"
                                        inputMode="numeric"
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
                                        placeholder="3274 0123 4567 8901"
                                        aria-describedby={
                                            errors.patientNik
                                                ? 'patientNikError'
                                                : undefined
                                        }
                                        aria-invalid={Boolean(
                                            errors.patientNik,
                                        )}
                                        className={cn(
                                            'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-base text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 sm:text-[13.5px]',
                                            errors.patientNik &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    />
                                )}
                            />
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <fieldset id="patientGender" className="min-w-0 space-y-1.5">
                            <legend className="flex min-h-5 items-center text-[12.5px] font-medium text-foreground">
                                Jenis Kelamin
                                <span
                                    className="ml-0.5 text-[var(--negative)]"
                                    aria-hidden="true"
                                >
                                    *
                                </span>
                            </legend>
                            <div className="grid grid-cols-2 gap-2">
                                {(
                                    [
                                        { value: 'L', label: 'Laki-laki' },
                                        { value: 'P', label: 'Perempuan' },
                                    ] as const
                                ).map((opt) => {
                                    const active =
                                        (watched.patientGender ?? 'L') ===
                                        opt.value;
                                    return (
                                        <label
                                            key={opt.value}
                                            className={cn(
                                                'flex h-[var(--control-height)] cursor-pointer items-center justify-center rounded-[var(--radius-control)] border px-3 text-[13px] font-medium whitespace-nowrap transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent)]/40',
                                                active
                                                    ? 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                                    : 'border-[var(--control)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                            )}
                                        >
                                            <input
                                                type="radio"
                                                value={opt.value}
                                                className="sr-only"
                                                {...register('patientGender')}
                                            />
                                            {opt.label}
                                        </label>
                                    );
                                })}
                            </div>
                            <FieldError
                                id="patientGenderError"
                                message={errors.patientGender?.message}
                            />
                        </fieldset>

                        <Field
                            label="Tanggal Lahir"
                            htmlFor="patientBirthDate"
                            required={!isEdit}
                            error={errors.patientBirthDate?.message}
                            errorId="patientBirthDateError"
                        >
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
                                        className="mt-0"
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
                                <p className="text-[11.5px] leading-snug text-muted-foreground">
                                    Data lama belum memiliki tanggal lahir.
                                </p>
                            )}
                        </Field>

                        <Field
                            label="Umur (Otomatis)"
                            htmlFor="patientAge"
                            badge={
                                calculatedAge !== null &&
                                calculatedAge.years === 0 ? (
                                    <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                        Bayi ({calculatedAge.months} bln)
                                    </span>
                                ) : calculatedAge !== null &&
                                  calculatedAge.years > 0 &&
                                  calculatedAge.years < 5 &&
                                  calculatedAge.months > 0 ? (
                                    <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                        {calculatedAge.years} th{' '}
                                        {calculatedAge.months} bln
                                    </span>
                                ) : undefined
                            }
                            error={errors.patientAge?.message}
                            errorId="patientAgeError"
                        >
                            <div className="relative">
                                <Input
                                    id="patientAge"
                                    readOnly
                                    value={displayedAge}
                                    placeholder="Otomatis"
                                    className={cn(
                                        'pr-16 font-mono tabular-nums',
                                        READONLY_INPUT_CLS,
                                    )}
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] font-medium text-muted-foreground">
                                    Tahun
                                </span>
                            </div>
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <Field
                            label="No. Rekam Medis (RM)"
                            htmlFor="medicalRecordNumber"
                        >
                            <Input
                                id="medicalRecordNumber"
                                placeholder="Opsional"
                                {...register('medicalRecordNumber')}
                            />
                        </Field>

                        <Field
                            label="Nama Orang Tua / KK"
                            htmlFor="parentOrKKName"
                        >
                            <Input
                                id="parentOrKKName"
                                placeholder="Nama orang tua atau KK"
                                {...register('parentOrKKName')}
                            />
                        </Field>

                        <Field
                            label="No. HP Pasien (Opsional)"
                            htmlFor="phone"
                            error={errors.phone?.message}
                            errorId="phoneError"
                        >
                            <Input
                                id="phone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                placeholder="0812-3456-7890"
                                aria-invalid={Boolean(errors.phone)}
                                aria-describedby={
                                    errors.phone ? 'phoneError' : undefined
                                }
                                className="font-mono text-base sm:text-[13.5px]"
                                {...register('phone')}
                            />
                        </Field>
                    </div>
                </div>

                {/* Sub-block B: Pekerjaan & Lokasi Kerja */}
                <SubBlockHeader title="Pekerjaan & Lokasi Kerja" />
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Pekerjaan" htmlFor="occupation">
                            <div className="relative">
                                <select
                                    id="occupation"
                                    className={NATIVE_SELECT_CLS}
                                    {...register('occupation')}
                                >
                                    {LEPTO_OCCUPATIONS.map((o) => (
                                        <option key={o} value={o}>
                                            {LEPTO_OCCUPATION_LABEL[o]}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                        </Field>

                        {occupation === 'LAINNYA' ? (
                            <Field
                                label="Sebutkan Pekerjaan"
                                htmlFor="occupationOther"
                                required
                                error={errors.occupationOther?.message}
                                errorId="occupationOtherError"
                            >
                                <Input
                                    id="occupationOther"
                                    required
                                    placeholder="Contoh: Buruh bangunan / pedagang"
                                    aria-invalid={Boolean(
                                        errors.occupationOther,
                                    )}
                                    aria-describedby={
                                        errors.occupationOther
                                            ? 'occupationOtherError'
                                            : undefined
                                    }
                                    {...register('occupationOther')}
                                />
                            </Field>
                        ) : (
                            <Field
                                label="Alamat Tempat Kerja"
                                htmlFor="workAddress"
                            >
                                <Input
                                    id="workAddress"
                                    placeholder="Opsional"
                                    {...register('workAddress')}
                                />
                            </Field>
                        )}
                    </div>

                    {occupation === 'LAINNYA' && (
                        <Field
                            label="Alamat Tempat Kerja"
                            htmlFor="workAddress"
                        >
                            <Input
                                id="workAddress"
                                placeholder="Opsional"
                                {...register('workAddress')}
                            />
                        </Field>
                    )}
                </div>

                {/* Sub-block C: Alamat & Domisili */}
                <SubBlockHeader title="Alamat & Domisili" />
                <div className="space-y-4">
                    <Field
                        label="Alamat Lengkap (Jalan, Blok, Pemukiman)"
                        htmlFor="patientAddress"
                        required
                        error={errors.patientAddress?.message}
                        errorId="patientAddressError"
                    >
                        <Textarea
                            id="patientAddress"
                            required
                            rows={2}
                            placeholder="Minimal 5 karakter (nama jalan, blok, nomor rumah)"
                            aria-describedby={
                                errors.patientAddress
                                    ? 'patientAddressError'
                                    : undefined
                            }
                            aria-invalid={Boolean(errors.patientAddress)}
                            className="min-h-[68px] text-base sm:text-[13.5px]"
                            {...register('patientAddress')}
                        />
                    </Field>

                    <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--ground)]/50 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-2.5">
                                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <MapPin className="size-4" aria-hidden />
                                </span>
                                <div>
                                    <p className="text-[13px] leading-tight font-semibold text-foreground">
                                        Domisili &amp; RT/RW
                                    </p>
                                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                        {isOutsideCity
                                            ? 'Kota & Provinsi terkunci mengikuti pilihan wilayah luar daerah.'
                                            : 'Pilih Puskesmas atau kelurahan untuk mengisi wilayah & opsi RT/RW otomatis.'}
                                    </p>
                                </div>
                            </div>

                            <div
                                role="group"
                                aria-label="Cakupan wilayah domisili"
                                className="inline-grid grid-cols-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-0.5"
                            >
                                <button
                                    type="button"
                                    aria-pressed={!isOutsideCity}
                                    onClick={() => switchDomicileMode(false)}
                                    className={cn(
                                        'h-8 cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-3 text-[12px] font-medium whitespace-nowrap transition-colors',
                                        !isOutsideCity
                                            ? 'bg-[var(--accent)] text-white shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    Dalam Wilayah
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={isOutsideCity}
                                    onClick={() => switchDomicileMode(true)}
                                    className={cn(
                                        'h-8 cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-3 text-[12px] font-medium whitespace-nowrap transition-colors',
                                        isOutsideCity
                                            ? 'bg-[var(--accent)] text-white shadow-2xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    Luar Wilayah
                                </button>
                            </div>
                        </div>

                        {isOutsideCity ? (
                            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                <Label className="text-[12px] font-semibold">
                                    Pilih Provinsi &amp; Kota/Kabupaten (Luar
                                    Wilayah)
                                    <span
                                        className="ml-0.5 text-[var(--negative)]"
                                        aria-hidden="true"
                                    >
                                        *
                                    </span>
                                </Label>
                                <WilayahCascadingSelect
                                    maxLevel="kota"
                                    initialSelection={{
                                        provinsi: watched.provinsi,
                                        kota: watched.kota,
                                    }}
                                    onSelect={handleOutsideWilayahSelect}
                                    required
                                    provinsiError={errors.provinsi?.message}
                                    kotaError={errors.kota?.message}
                                />
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:grid-cols-2">
                                <Field
                                    label="Puskesmas Wilayah"
                                    htmlFor="lepto-puskesmas-domisili"
                                >
                                    <div className="relative">
                                        <select
                                            id="lepto-puskesmas-domisili"
                                            value={selectedPuskesmasId}
                                            onChange={(e) =>
                                                applyPuskesmasSelection(
                                                    e.target.value,
                                                )
                                            }
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            <option value="">
                                                — Pilih Puskesmas ({homeCity}) —
                                            </option>
                                            {puskesmasOptions.map((p) => {
                                                const count =
                                                    kelurahansByPuskesmasId.get(
                                                        p.id,
                                                    )?.length ?? 0;
                                                return (
                                                    <option
                                                        key={p.id}
                                                        value={p.id}
                                                    >
                                                        {p.name}
                                                        {count > 0
                                                            ? ` (${count} kel.)`
                                                            : ''}
                                                    </option>
                                                );
                                            })}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </Field>

                                <Field
                                    label="Kelurahan / Desa Domisili"
                                    htmlFor="lepto-kelurahan-select"
                                    required
                                >
                                    <div className="relative">
                                        <select
                                            id="lepto-kelurahan-select"
                                            value={selectedKelurahanId}
                                            onChange={(e) =>
                                                applyKelurahanSelection(
                                                    e.target.value,
                                                )
                                            }
                                            className={cn(
                                                NATIVE_SELECT_CLS,
                                                lockInCityDomicile &&
                                                    (errors.kelurahan ||
                                                        errors.kecamatan) &&
                                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                            )}
                                        >
                                            <option value="">
                                                — Pilih kelurahan terdaftar —
                                            </option>
                                            {selectedPkmKelurahans.length >
                                            0 ? (
                                                <>
                                                    <optgroup
                                                        label={`Wilayah kerja ${
                                                            puskesmasOptions.find(
                                                                (p) =>
                                                                    p.id ===
                                                                    selectedPuskesmasId,
                                                            )?.name ??
                                                            'Puskesmas'
                                                        }`}
                                                    >
                                                        {selectedPkmKelurahans.map(
                                                            (opt) => (
                                                                <option
                                                                    key={opt.id}
                                                                    value={
                                                                        opt.id
                                                                    }
                                                                >
                                                                    {opt.name} ·
                                                                    Kec.{' '}
                                                                    {
                                                                        opt.kecamatan
                                                                    }
                                                                </option>
                                                            ),
                                                        )}
                                                    </optgroup>
                                                    {otherKelurahans.length >
                                                        0 && (
                                                        <optgroup label="Kelurahan Lainnya">
                                                            {otherKelurahans.map(
                                                                (opt) => (
                                                                    <option
                                                                        key={
                                                                            opt.id
                                                                        }
                                                                        value={
                                                                            opt.id
                                                                        }
                                                                    >
                                                                        {
                                                                            opt.name
                                                                        }{' '}
                                                                        · Kec.{' '}
                                                                        {
                                                                            opt.kecamatan
                                                                        }
                                                                    </option>
                                                                ),
                                                            )}
                                                        </optgroup>
                                                    )}
                                                </>
                                            ) : (
                                                kelurahanOptions.map((opt) => (
                                                    <option
                                                        key={opt.id}
                                                        value={opt.id}
                                                    >
                                                        {opt.name} · Kec.{' '}
                                                        {opt.kecamatan}
                                                    </option>
                                                ))
                                            )}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </Field>
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field
                                label="Kelurahan / Desa"
                                htmlFor="kelurahan"
                                required
                                locked={lockInCityDomicile}
                                error={errors.kelurahan?.message}
                                errorId="kelurahanError"
                            >
                                <Input
                                    id="kelurahan"
                                    required
                                    readOnly={lockInCityDomicile}
                                    aria-invalid={
                                        Boolean(errors.kelurahan) || undefined
                                    }
                                    aria-describedby={
                                        errors.kelurahan
                                            ? 'kelurahanError'
                                            : undefined
                                    }
                                    placeholder={
                                        lockInCityDomicile
                                            ? 'Otomatis dari pilihan kelurahan'
                                            : 'Ketik nama kelurahan / desa'
                                    }
                                    className={cn(
                                        lockInCityDomicile &&
                                            READONLY_INPUT_CLS,
                                    )}
                                    {...register('kelurahan')}
                                />
                            </Field>

                            <Field
                                label="Kecamatan"
                                htmlFor="kecamatan"
                                required
                                locked={lockInCityDomicile}
                                error={errors.kecamatan?.message}
                                errorId="kecamatanError"
                            >
                                <Input
                                    id="kecamatan"
                                    required
                                    readOnly={lockInCityDomicile}
                                    aria-invalid={
                                        Boolean(errors.kecamatan) || undefined
                                    }
                                    aria-describedby={
                                        errors.kecamatan
                                            ? 'kecamatanError'
                                            : undefined
                                    }
                                    placeholder={
                                        lockInCityDomicile
                                            ? 'Otomatis dari Puskesmas / kelurahan'
                                            : 'Ketik nama kecamatan'
                                    }
                                    className={cn(
                                        lockInCityDomicile &&
                                            READONLY_INPUT_CLS,
                                    )}
                                    {...register('kecamatan')}
                                />
                            </Field>

                            <Field
                                label="Kota / Kabupaten"
                                htmlFor="kota"
                                required
                                locked
                                error={errors.kota?.message}
                                errorId="kotaError"
                            >
                                <Input
                                    id="kota"
                                    required
                                    readOnly
                                    aria-invalid={
                                        Boolean(errors.kota) || undefined
                                    }
                                    aria-describedby={
                                        errors.kota ? 'kotaError' : undefined
                                    }
                                    placeholder={
                                        isOutsideCity
                                            ? 'Otomatis dari pilihan wilayah'
                                            : 'Otomatis dari pilihan Puskesmas'
                                    }
                                    className={READONLY_INPUT_CLS}
                                    {...register('kota')}
                                />
                            </Field>

                            <Field
                                label="Provinsi"
                                htmlFor="provinsi"
                                required
                                locked
                                error={errors.provinsi?.message}
                                errorId="provinsiError"
                            >
                                <Input
                                    id="provinsi"
                                    required
                                    readOnly
                                    aria-invalid={
                                        Boolean(errors.provinsi) || undefined
                                    }
                                    aria-describedby={
                                        errors.provinsi
                                            ? 'provinsiError'
                                            : undefined
                                    }
                                    placeholder={
                                        isOutsideCity
                                            ? 'Otomatis dari pilihan wilayah'
                                            : 'Otomatis dari pilihan Puskesmas'
                                    }
                                    className={READONLY_INPUT_CLS}
                                    {...register('provinsi')}
                                />
                            </Field>
                        </div>

                        <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[12px] font-medium text-muted-foreground">
                                    {useStructuredRtRw && activeRtCounts ? (
                                        <>
                                            RW &amp; RT terdaftar untuk Kel.{' '}
                                            <strong className="text-foreground">
                                                {activeKelurahan?.name}
                                            </strong>{' '}
                                            ({activeRtCounts.length} RW)
                                        </>
                                    ) : (
                                        'RW & RT (Opsional)'
                                    )}
                                </span>
                                {!isOutsideCity && activeRtCounts && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (useStructuredRtRw) {
                                                setManualRtRwOverride(true);
                                            } else {
                                                setManualRtRwOverride(false);
                                                setValue('rw', '');
                                                setValue('rt', '');
                                            }
                                        }}
                                        className="cursor-pointer text-[11.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                    >
                                        {useStructuredRtRw
                                            ? 'Ketik manual / tidak tercatat'
                                            : 'Gunakan dropdown RW/RT'}
                                    </button>
                                )}
                            </div>

                            {useStructuredRtRw && activeRtCounts ? (
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <Field
                                        label="RW"
                                        htmlFor="lepto-rw-select"
                                    >
                                        <div className="relative">
                                            <select
                                                id="lepto-rw-select"
                                                value={watched.rw ?? ''}
                                                onChange={(e) => {
                                                    setValue(
                                                        'rw',
                                                        e.target.value,
                                                        {
                                                            shouldValidate: true,
                                                            shouldDirty: true,
                                                        },
                                                    );
                                                    setValue('rt', '', {
                                                        shouldValidate: true,
                                                    });
                                                }}
                                                className={cn(
                                                    NATIVE_SELECT_CLS,
                                                    'font-mono tabular-nums',
                                                )}
                                            >
                                                <option value="">
                                                    — Pilih RW —
                                                </option>
                                                {activeRtCounts.map(
                                                    (rtMax, i) => {
                                                        const code = String(
                                                            i + 1,
                                                        ).padStart(3, '0');
                                                        return (
                                                            <option
                                                                key={code}
                                                                value={code}
                                                            >
                                                                RW {code} (
                                                                {rtMax} RT)
                                                            </option>
                                                        );
                                                    },
                                                )}
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </Field>
                                    <Field
                                        label="RT"
                                        htmlFor="lepto-rt-select"
                                    >
                                        <div className="relative">
                                            <select
                                                id="lepto-rt-select"
                                                value={watched.rt ?? ''}
                                                disabled={
                                                    maxRtForSelectedRw <= 0
                                                }
                                                onChange={(e) =>
                                                    setValue(
                                                        'rt',
                                                        e.target.value,
                                                        {
                                                            shouldValidate: true,
                                                            shouldDirty: true,
                                                        },
                                                    )
                                                }
                                                className={cn(
                                                    NATIVE_SELECT_CLS,
                                                    'font-mono tabular-nums',
                                                )}
                                            >
                                                <option value="">
                                                    {maxRtForSelectedRw > 0
                                                        ? '— Pilih RT —'
                                                        : '— Pilih RW terlebih dahulu —'}
                                                </option>
                                                {Array.from(
                                                    {
                                                        length: maxRtForSelectedRw,
                                                    },
                                                    (_, i) => {
                                                        const code = String(
                                                            i + 1,
                                                        ).padStart(3, '0');
                                                        return (
                                                            <option
                                                                key={code}
                                                                value={code}
                                                            >
                                                                RT {code}
                                                            </option>
                                                        );
                                                    },
                                                )}
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </Field>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="RW" htmlFor="rw">
                                        <Input
                                            id="rw"
                                            className="font-mono tabular-nums"
                                            inputMode="numeric"
                                            placeholder="002"
                                            {...register('rw')}
                                        />
                                    </Field>
                                    <Field label="RT" htmlFor="rt">
                                        <Input
                                            id="rt"
                                            className="font-mono tabular-nums"
                                            inputMode="numeric"
                                            placeholder="001"
                                            {...register('rt')}
                                        />
                                    </Field>
                                </div>
                            )}
                        </div>
                    </div>

                    <DomicileGeotagPanel
                        idPrefix="lepto"
                        latitude={
                            typeof watched.latitude === 'string' ||
                            typeof watched.latitude === 'number'
                                ? String(watched.latitude)
                                : ''
                        }
                        longitude={
                            typeof watched.longitude === 'string' ||
                            typeof watched.longitude === 'number'
                                ? String(watched.longitude)
                                : ''
                        }
                        onChange={(lat, lng) => {
                            setValue('latitude', lat, {
                                shouldDirty: true,
                                shouldValidate: Boolean(errors.latitude),
                            });
                            setValue('longitude', lng, {
                                shouldDirty: true,
                                shouldValidate: Boolean(errors.longitude),
                            });
                        }}
                        address={
                            typeof watched.patientAddress === 'string'
                                ? watched.patientAddress
                                : ''
                        }
                        kelurahan={
                            typeof watched.kelurahan === 'string'
                                ? watched.kelurahan
                                : ''
                        }
                        kecamatan={
                            typeof watched.kecamatan === 'string'
                                ? watched.kecamatan
                                : ''
                        }
                        kota={
                            typeof watched.kota === 'string' ? watched.kota : ''
                        }
                        latitudeError={errors.latitude?.message}
                        longitudeError={errors.longitude?.message}
                        subtitle="Untuk pemetaan sebaran kasus Leptospirosis & penentuan radius fokus PE."
                    />
                </div>

                {/* Sub-block D: Kontak Saudara Dekat */}
                <SubBlockHeader title="Kontak Saudara Dekat (Opsional)" />
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field
                            label="Nama Saudara Dekat"
                            htmlFor="relativeName"
                        >
                            <Input
                                id="relativeName"
                                placeholder="Nama keluarga yang dapat dihubungi"
                                {...register('relativeName')}
                            />
                        </Field>
                        <Field
                            label="No. HP Saudara"
                            htmlFor="relativePhone"
                            error={errors.relativePhone?.message}
                            errorId="relativePhoneError"
                        >
                            <Input
                                id="relativePhone"
                                type="tel"
                                inputMode="tel"
                                placeholder="0812-3456-7890"
                                aria-invalid={Boolean(errors.relativePhone)}
                                aria-describedby={
                                    errors.relativePhone
                                        ? 'relativePhoneError'
                                        : undefined
                                }
                                className="font-mono text-base sm:text-[13.5px]"
                                {...register('relativePhone')}
                            />
                        </Field>
                    </div>
                    <Field
                        label="Alamat Saudara (Desa/Kel, Kecamatan)"
                        htmlFor="relativeAddress"
                    >
                        <Input
                            id="relativeAddress"
                            placeholder="Opsional"
                            {...register('relativeAddress')}
                        />
                    </Field>
                </div>
            </FormSection>

            {/* 3. Riwayat sakit & perawatan */}
            <FormSection
                id="sec-riwayat"
                title="3. Riwayat Sakit & Perawatan"
                hint="Kronologi awal sakit, perawatan fasyankes, dan status klinis pasien saat ini."
                icon={<ClipboardList className="size-4" aria-hidden />}
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field
                        label="Tanggal Mulai Sakit (Demam)"
                        htmlFor="onsetDate"
                        required
                        error={errors.onsetDate?.message}
                        errorId="onsetDateError"
                    >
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
                                    className="mt-0"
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
                    </Field>

                    <Field
                        label="Tanggal Masuk RS / Klinik"
                        htmlFor="admissionDate"
                        error={errors.admissionDate?.message}
                        errorId="admissionDateError"
                    >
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
                                    className="mt-0"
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
                    </Field>

                    <Field label="Ruang Rawat Inap" htmlFor="wardName">
                        <Input
                            id="wardName"
                            placeholder="cth: Melati / ICU / IGD"
                            {...register('wardName')}
                        />
                    </Field>
                </div>

                <div
                    className={cn(
                        'grid grid-cols-1 gap-4',
                        outcome !== 'MASIH_DIRAWAT'
                            ? 'sm:grid-cols-3'
                            : 'sm:grid-cols-2',
                    )}
                >
                    <Field
                        label="Keadaan Penderita Saat Ini"
                        htmlFor="outcome"
                    >
                        <div className="relative">
                            <select
                                id="outcome"
                                className={NATIVE_SELECT_CLS}
                                {...register('outcome')}
                            >
                                {LEPTO_OUTCOMES.map((o) => (
                                    <option key={o} value={o}>
                                        {LEPTO_OUTCOME_LABEL[o]}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>
                    </Field>

                    {outcome !== 'MASIH_DIRAWAT' && (
                        <Field
                            label="Tanggal Keadaan"
                            htmlFor="outcomeDate"
                            required
                            error={errors.outcomeDate?.message}
                            errorId="outcomeDateError"
                        >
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
                                        className="mt-0"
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
                        </Field>
                    )}

                    <Field
                        label="Tanggal Pemberian Obat"
                        htmlFor="medicationDate"
                        error={errors.medicationDate?.message}
                        errorId="medicationDateError"
                    >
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
                                    className="mt-0"
                                    aria-invalid={
                                        errors.medicationDate ? true : undefined
                                    }
                                    aria-describedby={
                                        errors.medicationDate
                                            ? 'medicationDateError'
                                            : undefined
                                    }
                                />
                            )}
                        />
                    </Field>
                </div>

                <SubBlockHeader
                    title="Klinik / RS yang Pernah Memeriksa atau Merawat (Opsional)"
                    aside={
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                appendHistory({
                                    name: '',
                                    address: '',
                                    admissionDate: '',
                                })
                            }
                        >
                            <Plus className="size-3.5" aria-hidden />
                            Tambah Faskes
                        </Button>
                    }
                />

                {historyFields.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--ground)]/60 px-3.5 py-3 text-[12.5px] text-muted-foreground">
                        Belum ada riwayat faskes sebelumnya yang ditambahkan.
                    </p>
                ) : (
                    <div className="space-y-2.5">
                        {historyFields.map((item, i) => (
                            <div
                                key={item.id}
                                className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--border)] bg-[var(--raised)]/35 p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                            >
                                <Input
                                    aria-label={`Nama Klinik atau RS baris ${i + 1}`}
                                    placeholder="Nama Klinik / RS"
                                    {...register(`hospitalHistory.${i}.name`)}
                                />
                                <Input
                                    aria-label={`Alamat Klinik atau RS baris ${i + 1}`}
                                    placeholder="Alamat / Kota"
                                    {...register(
                                        `hospitalHistory.${i}.address`,
                                    )}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    aria-label={`Hapus faskes baris ${i + 1}`}
                                    onClick={() => removeHistory(i)}
                                    className="h-[var(--control-height)] px-3 text-muted-foreground hover:border-[var(--negative)]/40 hover:text-[var(--negative)]"
                                >
                                    <Trash2 className="size-3.5" aria-hidden />
                                    <span className="sm:sr-only">Hapus</span>
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </FormSection>

            {/* 4. Gejala klinis & penunjang */}
            <FormSection
                id="sec-gejala"
                title="4. Gejala Klinis & Pemeriksaan Penunjang"
                hint="Centang gejala yang muncul dan masukkan hasil pemeriksaan penunjang bila tersedia."
                icon={<Stethoscope className="size-4" aria-hidden />}
            >
                <fieldset className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <legend className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Gejala Klinis
                        </legend>
                        <span className="rounded-md bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                            {selectedSymptomCount}/{SYMPTOM_CHECKS.length}{' '}
                            dipilih
                        </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {SYMPTOM_CHECKS.map((s) => {
                            const checked = Boolean(watched[s.key]);
                            return (
                                <label
                                    key={s.key}
                                    className={cn(
                                        'flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-[12.5px] leading-snug transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent)]/40',
                                        checked
                                            ? s.severe
                                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] font-medium text-[var(--pill-negative-ink)]'
                                                : 'border-[var(--accent)] bg-[var(--accent-soft)]/60 font-medium text-foreground'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                    )}
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <input
                                            type="checkbox"
                                            className={cn(
                                                'size-4 shrink-0',
                                                s.severe
                                                    ? 'accent-[var(--negative)]'
                                                    : 'accent-[var(--accent)]',
                                            )}
                                            {...register(s.key)}
                                        />
                                        <span className="truncate">
                                            {s.label}
                                        </span>
                                    </span>
                                    {s.severe && (
                                        <span
                                            className={cn(
                                                'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                                checked
                                                    ? 'bg-[var(--negative)]/15 text-[var(--pill-negative-ink)]'
                                                    : 'bg-[var(--raised)] text-muted-foreground',
                                            )}
                                        >
                                            Berat
                                        </span>
                                    )}
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                <SubBlockHeader title="Hasil Pemeriksaan Penunjang (Opsional)" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Leukosit" htmlFor="labLeukocyte">
                        <Input
                            id="labLeukocyte"
                            placeholder="cth: 14.500 /µL"
                            {...register('labLeukocyte')}
                        />
                    </Field>
                    <Field label="Trombosit Terendah" htmlFor="labPlateletMin">
                        <Input
                            id="labPlateletMin"
                            placeholder="cth: 95.000 /µL"
                            {...register('labPlateletMin')}
                        />
                    </Field>
                    <Field label="Bilirubin" htmlFor="labBilirubin">
                        <Input
                            id="labBilirubin"
                            placeholder="cth: 3,2 mg/dL"
                            {...register('labBilirubin')}
                        />
                    </Field>
                    <Field
                        label="SGOT / SGPT Tertinggi"
                        htmlFor="labSgotSgptMax"
                    >
                        <Input
                            id="labSgotSgptMax"
                            placeholder="cth: 120 / 98 U/L"
                            {...register('labSgotSgptMax')}
                        />
                    </Field>
                    <Field label="Foto Paru" htmlFor="labChestXray">
                        <Input
                            id="labChestXray"
                            placeholder="cth: Normal / Infiltrat"
                            {...register('labChestXray')}
                        />
                    </Field>
                    <Field label="Creatinin" htmlFor="labCreatinine">
                        <Input
                            id="labCreatinine"
                            placeholder="cth: 2,4 mg/dL"
                            {...register('labCreatinine')}
                        />
                    </Field>
                </div>
            </FormSection>

            {/* 5. Klasifikasi & catatan */}
            <FormSection
                id="sec-klasifikasi"
                title="5. Klasifikasi Kasus & Catatan Klinis"
                hint="Tetapkan klasifikasi epidemiologis kasus dan tanda kewaspadaan KLB/bencana."
                icon={<FileCheck2 className="size-4" aria-hidden />}
            >
                <fieldset className="space-y-2">
                    <legend className="text-[12.5px] font-medium text-foreground">
                        Klasifikasi Kasus
                    </legend>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        {LEPTO_CASE_CLASSES.map((c) => {
                            const active = caseClassVal === c;
                            const activeStyle =
                                c === 'KONFIRMASI'
                                    ? 'border-[var(--positive)] bg-[var(--pill-positive-bg)]/70 ring-2 ring-[var(--positive)]/20'
                                    : c === 'PROBABLE'
                                      ? 'border-[var(--warning)] bg-[var(--pill-warning-bg)]/70 ring-2 ring-[var(--warning)]/20'
                                      : 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-2 ring-[var(--accent)]/20';
                            return (
                                <label
                                    key={c}
                                    className={cn(
                                        'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent)]/40',
                                        active
                                            ? activeStyle
                                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                    )}
                                >
                                    <input
                                        type="radio"
                                        value={c}
                                        className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                                        {...register('caseClass')}
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-[13px] font-semibold text-foreground">
                                            {LEPTO_CASE_CLASS_LABEL[c]}
                                        </span>
                                        <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">
                                            {CASE_CLASS_DESC[c]}
                                        </span>
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                <label
                    className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--warning)]/40',
                        watched.isKlbAlert
                            ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                            : 'border-[var(--border)] bg-[var(--raised)]/35 hover:bg-[var(--raised)]',
                    )}
                >
                    <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-[var(--warning)]"
                        {...register('isKlbAlert')}
                    />
                    <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-foreground">
                            Tandai KLB / Bencana (Alert WA 24 jam)
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                            Mengirim notifikasi prioritas ke petugas surveilans
                            dalam ≤24 jam.
                        </span>
                    </span>
                </label>

                <Field
                    label="Catatan Klinis / Konfirmasi Diagnosis"
                    htmlFor="clinicalNotes"
                    hint="Maksimal 2.000 karakter."
                    hintId="clinicalNotesHint"
                    badge={
                        clinicalNotesLen > 1500 ? (
                            <span
                                aria-live="polite"
                                className={cn(
                                    'font-mono text-[11px] font-medium tabular-nums',
                                    clinicalNotesLen > 2000
                                        ? 'text-[var(--negative)]'
                                        : 'text-muted-foreground',
                                )}
                            >
                                {clinicalNotesLen > 2000
                                    ? `${clinicalNotesLen - 2000} karakter berlebih`
                                    : `${clinicalNotesLen}/2.000`}
                            </span>
                        ) : undefined
                    }
                    error={errors.clinicalNotes?.message}
                    errorId="clinicalNotesError"
                >
                    <Textarea
                        id="clinicalNotes"
                        rows={3}
                        placeholder="Ringkasan pemeriksaan fisik, terapi awal, atau hasil uji cepat..."
                        aria-invalid={Boolean(errors.clinicalNotes)}
                        aria-describedby={
                            errors.clinicalNotes
                                ? 'clinicalNotesHint clinicalNotesError'
                                : 'clinicalNotesHint'
                        }
                        className="min-h-[88px] text-base sm:text-[13.5px]"
                        {...register('clinicalNotes')}
                    />
                </Field>
            </FormSection>

            {/* 6. Lampiran berkas */}
            <FormSection
                id="sec-lampiran"
                title="6. Lampiran Berkas (Opsional)"
                hint="Unggah hasil lab/RDT, foto rontgen paru, surat rujukan, atau dokumentasi PE (PDF/JPG/PNG/WEBP, maks. 10 MB)."
                icon={<Paperclip className="size-4" aria-hidden />}
            >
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

            <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12.5px] text-muted-foreground">
                    Pastikan kolom bertanda{' '}
                    <span className="font-semibold text-[var(--negative)]">
                        *
                    </span>{' '}
                    sudah lengkap sebelum mengirim laporan.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2">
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
