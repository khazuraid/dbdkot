'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
    Activity,
    AlertCircle,
    Building2,
    CheckCircle2,
    ChevronDown,
    Clock,
    Compass,
    Loader2,
    Lock,
    MapPin,
    Paperclip,
    Phone,
    Save,
    Search,
    Send,
    Stethoscope,
    User,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { NumericFormat, PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import type { z } from 'zod';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { LabOcrScanner } from '@/components/ai/lab-ocr-scanner';
import { SmartTriageBanner } from '@/components/ai/smart-triage-banner';
import { WilayahCascadingSelect } from '@/components/geo/wilayah-cascading-select';
import {
    type StagedAttachment,
    StagedAttachmentPicker,
    uploadStagedAttachment,
} from '@/components/reports/staged-attachment-picker';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    calculateAgeFromBirthDate,
    createReportSchema,
    DISCHARGE_STATUS_LABEL,
    DISCHARGE_STATUSES,
    toDateIsoJakarta,
} from '@/lib/domain/form-contracts';
import {
    CASE_TYPE_LABEL,
    formatEpisodeLabel,
    type ReportStatus,
    STATUS_LABEL,
} from '@/lib/domain/report-labels';
import { cn } from '@/lib/utils';
import {
    checkDuplicateNikAction,
    geocodePatientAddress,
    submitReport,
} from './actions';
import {
    CASE_TYPES,
    type ChecklistItem,
    ControllerField,
    Field,
    type FormValues,
    type HospitalOption,
    type KelurahanOption,
    LAB_RESULT_OPTIONS,
    NATIVE_SELECT_CLS,
    type PuskesmasOption,
    READONLY_INPUT_CLS,
    StepNavigator,
    SubBlockHeader,
    SummarySidebar,
} from './form-fields';

export type { HospitalOption, KelurahanOption };

const BIRTH_START_MONTH = new Date(1900, 0);

function normArea(val?: string | null): string {
    return (val ?? '').trim().toLowerCase();
}

function kelurahanKey(opt: KelurahanOption): string {
    return opt.id ?? `${opt.name}::${opt.kecamatan}`;
}

const FIELD_ORDER: Array<keyof FormValues> = [
    'sourceType',
    'sourceInstitutionId',
    'sourceFacilityName',
    'patientName',
    'patientNik',
    'patientGender',
    'patientBirthDate',
    'patientAge',
    'phoneNumber',
    'patientAddress',
    'kelurahan',
    'kecamatan',
    'kota',
    'provinsi',
    'rw',
    'rt',
    'latitude',
    'longitude',
    'caseType',
    'symptomOnsetDate',
    'admissionDate',
    'diagnosisDate',
    'dischargeDate',
    'dischargeStatus',
    'plateletCount',
    'hematocrit',
    'ns1Result',
    'igmResult',
    'iggResult',
    'diagnosis',
];

const FIELD_LABELS: Partial<Record<keyof FormValues, string>> = {
    sourceType: 'Sumber Pelaporan Kasus',
    sourceInstitutionId: 'Rumah Sakit Sumber',
    sourceFacilityName: 'Nama Rumah Sakit Sumber',
    patientName: 'Nama Lengkap Pasien',
    patientNik: 'NIK',
    patientGender: 'Jenis Kelamin',
    patientBirthDate: 'Tanggal Lahir',
    patientAge: 'Umur',
    phoneNumber: 'Nomor Telepon / WhatsApp',
    patientAddress: 'Alamat Lengkap Domisili',
    kelurahan: 'Kelurahan / Desa',
    kecamatan: 'Kecamatan',
    kota: 'Kota / Kabupaten',
    provinsi: 'Provinsi',
    rw: 'RW',
    rt: 'RT',
    latitude: 'Latitude',
    longitude: 'Longitude',
    caseType: 'Klasifikasi Kasus Dengue',
    symptomOnsetDate: 'Tanggal Mulai Sakit',
    admissionDate: 'Tanggal Masuk RS',
    diagnosisDate: 'Tanggal Tegak Diagnosa',
    dischargeDate: 'Tanggal Keluar RS',
    dischargeStatus: 'Status Keluar RS',
    plateletCount: 'Trombosit Terakhir',
    hematocrit: 'Hematokrit',
    diagnosis: 'Catatan Klinis',
};

const PatientLocationMap = dynamic(
    () => import('@/components/reports/patient-location-map'),
    {
        ssr: false,
        loading: () => (
            <div
                className="flex h-[260px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/60 text-sm text-muted-foreground"
                aria-busy
                role="status"
            >
                <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
                <span>Memuat peta interaktif domisili…</span>
            </div>
        ),
    },
);

export function ReportForm({
    kelurahanOptions = [],
    hospitalOptions = [],
    puskesmasOptions = [],
    actorInstitutionId = null,
    actorInstitutionName,
    actorInstitutionCity = null,
    sourceType = 'RS',
    actorRole,
    defaultAdmissionDate,
}: {
    kelurahanOptions?: KelurahanOption[];
    hospitalOptions?: HospitalOption[];
    puskesmasOptions?: PuskesmasOption[];
    actorInstitutionId?: string | null;
    actorInstitutionName?: string | null;
    actorInstitutionCity?: string | null;
    sourceType?: 'RS' | 'PUSKESMAS_POLI';
    actorRole?: string;
    defaultAdmissionDate?: string;
}) {
    const router = useRouter();
    const [submitting, start] = useTransition();
    const [uploadingAttachments, setUploadingAttachments] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
    const errorSummaryRef = useRef<HTMLDivElement>(null);
    const [gpsBusy, setGpsBusy] = useState(false);
    const [geocodingBusy, setGeocodingBusy] = useState(false);
    const [geocodeNotice, setGeocodeNotice] = useState<string | null>(null);
    const [skipGeotag, setSkipGeotag] = useState(false);
    const [stagedAttachments, setStagedAttachments] = useState<
        StagedAttachment[]
    >([]);
    const [nikCheckState, setNikCheckState] = useState<{
        nik: string;
        admissionDate: string;
        message: string | null;
        reinfection?: boolean;
        nextEpisodeNumber?: number;
        previousEpisodes?: Array<{
            reportNumber: string;
            episodeNumber: number;
            admissionDate: string;
            caseType: string;
            status: ReportStatus;
            facilityName: string | null;
        }>;
    } | null>(null);
    const [checkingNikFor, setCheckingNikFor] = useState<string | null>(null);

    const isHospitalActor = actorRole === 'RUMAH_SAKIT';
    const isDinkesActor = actorRole === 'DINKES' || actorRole === 'ADMIN';
    const isPuskesmasActor = !isHospitalActor && !isDinkesActor;

    const homeCity =
        kelurahanOptions[0]?.kota || actorInstitutionCity || 'Kota Cirebon';
    const homeProvinsi = kelurahanOptions[0]?.provinsi || 'Jawa Barat';

    const puskesmasByKelurahanName = useMemo(() => {
        const map = new Map<string, PuskesmasOption>();
        for (const p of puskesmasOptions) {
            for (const kelName of p.kelurahanList ?? []) {
                const key = normArea(kelName);
                if (key && !map.has(key)) map.set(key, p);
            }
        }
        return map;
    }, [puskesmasOptions]);

    const kelurahansByPuskesmasId = useMemo(() => {
        const map = new Map<string, KelurahanOption[]>();
        for (const p of puskesmasOptions) {
            const set = new Set((p.kelurahanList ?? []).map(normArea));
            map.set(
                p.id,
                kelurahanOptions.filter((k) => set.has(normArea(k.name))),
            );
        }
        return map;
    }, [puskesmasOptions, kelurahanOptions]);

    const [hospitalSelectValue, setHospitalSelectValue] = useState<string>(
        () => (hospitalOptions.length === 0 ? 'MANUAL' : ''),
    );
    const [selectedPuskesmasId, setSelectedPuskesmasId] = useState<string>(
        () => {
            if (
                isPuskesmasActor &&
                actorInstitutionId &&
                puskesmasOptions.some((p) => p.id === actorInstitutionId)
            ) {
                return actorInstitutionId;
            }
            return '';
        },
    );
    const [selectedKelurahanId, setSelectedKelurahanId] = useState('');
    const [manualRtRwOverride, setManualRtRwOverride] = useState(false);
    const [isOutsideCity, setIsOutsideCity] = useState(false);

    const birthEndMonth = useMemo(() => new Date(), []);

    const {
        register,
        control,
        setValue,
        setError,
        clearErrors,
        handleSubmit,
        formState: { errors, isDirty },
    } = useForm<FormValues, unknown, z.output<typeof createReportSchema>>({
        resolver: zodResolver(createReportSchema),
        mode: 'onTouched',
        defaultValues: {
            patientGender: 'L',
            caseType: 'DENGUE',
            sourceType: isHospitalActor || isDinkesActor ? 'RS' : sourceType,
            ns1Result: 'TIDAK_DIPERIKSA',
            igmResult: 'TIDAK_DIPERIKSA',
            iggResult: 'TIDAK_DIPERIKSA',
            kota: homeCity,
            provinsi: homeProvinsi,
            admissionDate: defaultAdmissionDate ?? toDateIsoJakarta(new Date()),
        },
    });

    const watched = useWatch({ control });
    const cleanedNikValue = (watched.patientNik ?? '')
        .trim()
        .replace(/[\s_-]/g, '');
    const nikDigits = cleanedNikValue.length;
    const isValid16Nik = /^\d{16}$/.test(cleanedNikValue);
    const parsedLat = watched.latitude
        ? parseFloat(String(watched.latitude))
        : null;
    const parsedLng = watched.longitude
        ? parseFloat(String(watched.longitude))
        : null;

    const admissionDateStr = watched.admissionDate
        ? typeof watched.admissionDate === 'string'
            ? watched.admissionDate
            : toDateIsoJakarta(watched.admissionDate as Date)
        : '';

    useEffect(() => {
        if (!isValid16Nik) return;

        let cancelled = false;
        const targetNik = cleanedNikValue;
        const targetAdm = admissionDateStr;
        const timer = window.setTimeout(async () => {
            setCheckingNikFor(targetNik);
            try {
                const res = await checkDuplicateNikAction(
                    targetNik,
                    undefined,
                    targetAdm || undefined,
                );
                if (!cancelled) {
                    if (res.duplicate) {
                        setNikCheckState({
                            nik: targetNik,
                            admissionDate: targetAdm,
                            message: res.message,
                        });
                    } else {
                        setNikCheckState({
                            nik: targetNik,
                            admissionDate: targetAdm,
                            message: null,
                            reinfection: res.reinfection,
                            nextEpisodeNumber: res.nextEpisodeNumber,
                            previousEpisodes: res.previousEpisodes,
                        });
                    }
                }
            } catch {
                if (!cancelled) {
                    setNikCheckState({
                        nik: targetNik,
                        admissionDate: targetAdm,
                        message: null,
                    });
                }
            } finally {
                if (!cancelled) setCheckingNikFor(null);
            }
        }, 300);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [isValid16Nik, cleanedNikValue, admissionDateStr]);

    const duplicateNikMsg =
        isValid16Nik &&
        nikCheckState?.nik === cleanedNikValue &&
        nikCheckState?.admissionDate === admissionDateStr
            ? nikCheckState.message
            : null;
    const nikReinfectionInfo =
        isValid16Nik &&
        !duplicateNikMsg &&
        nikCheckState?.nik === cleanedNikValue &&
        nikCheckState?.admissionDate === admissionDateStr &&
        nikCheckState.reinfection &&
        nikCheckState.nextEpisodeNumber
            ? {
                  nextEpisodeNumber: nikCheckState.nextEpisodeNumber,
                  previousEpisodes: nikCheckState.previousEpisodes ?? [],
              }
            : null;
    const checkingNik = isValid16Nik && checkingNikFor === cleanedNikValue;

    // Auto-calculate patientAge whenever patientBirthDate changes
    const calculatedAge = useMemo(() => {
        const rawDob = watched.patientBirthDate;
        if (!rawDob || (typeof rawDob === 'string' && !rawDob.trim())) {
            return null;
        }
        return calculateAgeFromBirthDate(rawDob as Date | string);
    }, [watched.patientBirthDate]);

    useEffect(() => {
        if (calculatedAge !== null) {
            setValue('patientAge', calculatedAge.years, {
                shouldValidate: true,
            });
        } else {
            setValue('patientAge', undefined);
        }
    }, [calculatedAge, setValue]);

    // Match selected/typed Kelurahan against master RT/RW configuration
    const matchedKelurahan = useMemo(() => {
        const norm = (watched.kelurahan ?? '').trim().toLowerCase();
        if (!norm) return null;
        return (
            kelurahanOptions.find(
                (k) => k.name.trim().toLowerCase() === norm,
            ) ?? null
        );
    }, [kelurahanOptions, watched.kelurahan]);

    const activeRtCounts = useMemo(() => {
        const arr = matchedKelurahan?.rtCountsByRw;
        return Array.isArray(arr) && arr.length > 0 ? arr : null;
    }, [matchedKelurahan]);

    const useStructuredRtRw = Boolean(activeRtCounts) && !manualRtRwOverride;

    const selectedRwIndex = useMemo(() => {
        const rawRw = (watched.rw ?? '').trim();
        if (!rawRw || !/^\d+$/.test(rawRw)) return -1;
        return parseInt(rawRw, 10) - 1;
    }, [watched.rw]);

    const maxRtForSelectedRw = useMemo(() => {
        if (
            !activeRtCounts ||
            selectedRwIndex < 0 ||
            selectedRwIndex >= activeRtCounts.length
        ) {
            return 0;
        }
        return activeRtCounts[selectedRwIndex] ?? 0;
    }, [activeRtCounts, selectedRwIndex]);

    // Reset out-of-range RW/RT when Kelurahan or RW changes in structured mode
    useEffect(() => {
        if (!useStructuredRtRw || !activeRtCounts) return;
        const currentRw = (watched.rw ?? '').trim();
        if (currentRw && /^\d+$/.test(currentRw)) {
            const rwNum = parseInt(currentRw, 10);
            if (rwNum < 1 || rwNum > activeRtCounts.length) {
                setValue('rw', '');
                setValue('rt', '');
                return;
            }
            const maxRt = activeRtCounts[rwNum - 1] ?? 0;
            const currentRt = (watched.rt ?? '').trim();
            if (currentRt && /^\d+$/.test(currentRt)) {
                const rtNum = parseInt(currentRt, 10);
                if (rtNum < 1 || rtNum > maxRt) {
                    setValue('rt', '');
                }
            }
        }
    }, [useStructuredRtRw, activeRtCounts, watched.rw, watched.rt, setValue]);

    const isRsSourceForNonRsActor =
        !isHospitalActor && watched.sourceType === 'RS';
    const hasRsSourceValue = Boolean(
        (watched.sourceInstitutionId &&
            String(watched.sourceInstitutionId).trim()) ||
        (watched.sourceFacilityName &&
            String(watched.sourceFacilityName).trim()),
    );

    const activeFacilityLabel = useMemo(() => {
        if (isHospitalActor) {
            return actorInstitutionName ?? 'Rumah Sakit (KDRS)';
        }
        if (watched.sourceType === 'PUSKESMAS_POLI') {
            return actorInstitutionName
                ? `${actorInstitutionName} (Poli/IGD)`
                : 'Poli / IGD Puskesmas';
        }
        if (watched.sourceInstitutionId) {
            const found = hospitalOptions.find(
                (h) => h.id === watched.sourceInstitutionId,
            );
            if (found) return found.name;
        }
        if (watched.sourceFacilityName?.trim()) {
            return watched.sourceFacilityName.trim();
        }
        return 'KDRS Rumah Sakit';
    }, [
        isHospitalActor,
        actorInstitutionName,
        watched.sourceType,
        watched.sourceInstitutionId,
        watched.sourceFacilityName,
        hospitalOptions,
    ]);

    const checklist = useMemo(() => {
        const todayIso = toDateIsoJakarta(new Date());
        const isNotFuture = (d: unknown) => {
            if (!d) return true;
            const parsed = d instanceof Date ? d : new Date(String(d));
            if (Number.isNaN(parsed.getTime())) return false;
            return toDateIsoJakarta(parsed) <= todayIso;
        };

        const items: ChecklistItem[] = [
            ...(isRsSourceForNonRsActor && actorRole === 'PUSKESMAS'
                ? [
                      {
                          key: 'sourceRs',
                          label: 'Rumah Sakit sumber dipilih/diisi',
                          done: hasRsSourceValue,
                          sectionId: 'sec-sumber',
                      },
                  ]
                : []),
            {
                key: 'name',
                label: 'Nama lengkap pasien (min. 3)',
                done: (watched.patientName ?? '').trim().length >= 3,
                sectionId: 'sec-identitas',
            },
            {
                key: 'birthDate',
                label: 'Tanggal lahir & umur otomatis',
                done:
                    Boolean(watched.patientBirthDate) &&
                    calculatedAge !== null &&
                    isNotFuture(watched.patientBirthDate),
                sectionId: 'sec-identitas',
            },
            {
                key: 'address',
                label: 'Alamat domisili lengkap',
                done: (watched.patientAddress ?? '').trim().length >= 5,
                sectionId: 'sec-domisili',
            },
            {
                key: 'kelurahan',
                label: 'Kelurahan & kecamatan',
                done: Boolean(
                    (watched.kelurahan ?? '').trim() &&
                    (watched.kecamatan ?? '').trim(),
                ),
                sectionId: 'sec-domisili',
            },
            {
                key: 'admission',
                label: 'Tanggal masuk RS & klinis valid',
                done:
                    Boolean(watched.admissionDate) &&
                    isNotFuture(watched.admissionDate) &&
                    isNotFuture(watched.symptomOnsetDate) &&
                    isNotFuture(watched.diagnosisDate),
                sectionId: 'sec-klinis',
            },
            {
                key: 'caseType',
                label: 'Klasifikasi kasus dipilih',
                done: Boolean(watched.caseType),
                sectionId: 'sec-klinis',
            },
        ];

        const completed = items.filter((i) => i.done).length;
        return { items, completed, total: items.length };
    }, [
        isRsSourceForNonRsActor,
        actorRole,
        hasRsSourceValue,
        watched.patientName,
        watched.patientBirthDate,
        calculatedAge,
        watched.patientAddress,
        watched.kelurahan,
        watched.kecamatan,
        watched.admissionDate,
        watched.symptomOnsetDate,
        watched.diagnosisDate,
        watched.caseType,
    ]);

    const pct = Math.round((checklist.completed / checklist.total) * 100);
    const steps = useMemo(
        () => [
            {
                id: 'sec-sumber',
                num: 1,
                label: 'Sumber Laporan',
                done:
                    isHospitalActor ||
                    !isRsSourceForNonRsActor ||
                    actorRole !== 'PUSKESMAS'
                        ? Boolean(watched.sourceType)
                        : hasRsSourceValue,
            },
            {
                id: 'sec-identitas',
                num: 2,
                label: 'Identitas Pasien',
                done: Boolean(
                    (watched.patientName ?? '').trim().length >= 3 &&
                    watched.patientBirthDate &&
                    calculatedAge !== null,
                ),
            },
            {
                id: 'sec-domisili',
                num: 3,
                label: 'Domisili & Peta',
                done: Boolean(
                    (watched.patientAddress ?? '').trim().length >= 5 &&
                    (watched.kelurahan ?? '').trim() &&
                    (watched.kecamatan ?? '').trim() &&
                    (watched.kota ?? '').trim() &&
                    (watched.provinsi ?? '').trim(),
                ),
            },
            {
                id: 'sec-klinis',
                num: 4,
                label: 'Klinis & Lab',
                done: Boolean(watched.admissionDate && watched.caseType),
            },
            {
                id: 'sec-lampiran',
                num: 5,
                label: 'Lampiran',
                done: stagedAttachments.length > 0,
            },
        ],
        [
            isHospitalActor,
            isRsSourceForNonRsActor,
            actorRole,
            hasRsSourceValue,
            watched.sourceType,
            watched.patientName,
            watched.patientBirthDate,
            calculatedAge,
            watched.patientAddress,
            watched.kelurahan,
            watched.kecamatan,
            watched.kota,
            watched.provinsi,
            watched.admissionDate,
            watched.caseType,
            stagedAttachments.length,
        ],
    );

    const lockInCityDomicile = !isOutsideCity && kelurahanOptions.length > 0;
    const diagnosisNotesLen = String(watched.diagnosis ?? '').length;

    const selectedPkmKelurahans = useMemo(
        () =>
            selectedPuskesmasId
                ? (kelurahansByPuskesmasId.get(selectedPuskesmasId) ?? [])
                : [],
        [kelurahansByPuskesmasId, selectedPuskesmasId],
    );

    const otherKelurahans = useMemo(() => {
        if (selectedPkmKelurahans.length === 0) return kelurahanOptions;
        const pkmKelKeys = new Set(selectedPkmKelurahans.map(kelurahanKey));
        return kelurahanOptions.filter((k) => !pkmKelKeys.has(kelurahanKey(k)));
    }, [kelurahanOptions, selectedPkmKelurahans]);

    const errorEntries = useMemo(() => {
        const list: Array<{
            key: keyof FormValues;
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
        for (const k of Object.keys(errors) as Array<keyof FormValues>) {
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

    const busy = submitting || uploadingAttachments;

    useEffect(() => {
        if (!isDirty || busy) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [isDirty, busy]);

    function focusFieldByKey(key: string) {
        if (typeof document === 'undefined') return;
        const targetId =
            key === 'kelurahan' && !isOutsideCity
                ? 'dbd-kelurahan-select'
                : `f-${key}`;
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

    const applyPuskesmasSelection = (pkmId: string) => {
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
            setSelectedKelurahanId(kelurahanKey(single));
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
    };

    const applyKelurahanSelection = (kelKey: string) => {
        setSelectedKelurahanId(kelKey);
        setManualRtRwOverride(false);
        setValue('rw', '', { shouldValidate: true });
        setValue('rt', '', { shouldValidate: true });

        if (!kelKey) {
            setValue('kelurahan', '', { shouldValidate: true });
            setValue('kecamatan', '', { shouldValidate: true });
            setValue('kota', homeCity, { shouldValidate: true });
            setValue('provinsi', homeProvinsi, { shouldValidate: true });
            return;
        }

        const opt = kelurahanOptions.find((k) => kelurahanKey(k) === kelKey);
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
    };

    const switchDomicileMode = (nextOutside: boolean) => {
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
            (isDinkesActor &&
            watched.sourceType === 'PUSKESMAS_POLI' &&
            watched.sourceInstitutionId
                ? String(watched.sourceInstitutionId)
                : '') ||
            (isPuskesmasActor && actorInstitutionId ? actorInstitutionId : '');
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
    };

    const selectSourceType = (next: 'PUSKESMAS_POLI' | 'RS') => {
        setValue('sourceType', next, {
            shouldValidate: true,
            shouldDirty: true,
        });
        clearErrors(['sourceInstitutionId', 'sourceFacilityName']);
        if (next === 'PUSKESMAS_POLI') {
            setHospitalSelectValue('');
            setValue('sourceInstitutionId', undefined, { shouldDirty: true });
            setValue('sourceFacilityName', '', { shouldDirty: true });
        } else {
            setHospitalSelectValue(hospitalOptions.length === 0 ? 'MANUAL' : '');
            setValue('sourceInstitutionId', undefined, { shouldDirty: true });
            setValue('sourceFacilityName', '', { shouldDirty: true });
        }
    };

    const handleHospitalDropdownChange = (val: string) => {
        setHospitalSelectValue(val);
        clearErrors(['sourceInstitutionId', 'sourceFacilityName']);
        if (!val) {
            setValue('sourceInstitutionId', undefined);
            setValue('sourceFacilityName', '');
        } else if (val === 'MANUAL') {
            setValue('sourceInstitutionId', undefined);
        } else {
            setValue('sourceInstitutionId', val, { shouldValidate: true });
            const matched = hospitalOptions.find((h) => h.id === val);
            setValue('sourceFacilityName', matched?.name ?? '');
        }
    };

    const handleGetLocation = () => {
        if (!navigator.geolocation) {
            toast.error('Perangkat Anda tidak mendukung geolokasi GPS.');
            return;
        }
        setGpsBusy(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setSkipGeotag(false);
                setValue('latitude', pos.coords.latitude.toFixed(6), {
                    shouldValidate: true,
                });
                setValue('longitude', pos.coords.longitude.toFixed(6), {
                    shouldValidate: true,
                });
                setGpsBusy(false);
                setGeocodeNotice(
                    'Koordinat GPS perangkat berhasil disematkan.',
                );
                toast.success('Koordinat GPS berhasil diambil dari perangkat.');
            },
            (err) => {
                setGpsBusy(false);
                toast.error(`Gagal mengambil koordinat: ${err.message}`);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
        );
    };

    const handleSearchAddressCoords = async () => {
        const address = (watched.patientAddress ?? '').trim();
        const kelurahan = (watched.kelurahan ?? '').trim();
        const kecamatan = (watched.kecamatan ?? '').trim();
        const kota = (watched.kota ?? '').trim();

        if (!address && !kelurahan && !kecamatan) {
            toast.error(
                'Mohon isi alamat jalan atau pilih kelurahan/kecamatan terlebih dahulu.',
            );
            return;
        }

        setGeocodingBusy(true);
        setGeocodeNotice(null);

        try {
            const res = await geocodePatientAddress({
                address,
                kelurahan,
                kecamatan,
                kota,
            });

            if (res.ok && res.lat !== undefined && res.lng !== undefined) {
                setSkipGeotag(false);
                setValue('latitude', String(res.lat), { shouldValidate: true });
                setValue('longitude', String(res.lng), {
                    shouldValidate: true,
                });
                setGeocodeNotice(
                    res.isFallback
                        ? `Perkiraan kelurahan: ${res.displayName}`
                        : `Alamat terverifikasi: ${res.displayName}`,
                );
                toast.success(
                    'Koordinat geospasial berhasil ditemukan dari alamat.',
                );
            } else {
                toast.error(
                    res.error ??
                        'Koordinat tidak ditemukan. Anda dapat menggunakan opsi Lewati Geotag di bawah.',
                );
            }
        } catch {
            toast.error('Terjadi gangguan saat mencari koordinat alamat.');
        } finally {
            setGeocodingBusy(false);
        }
    };

    const handleToggleSkipGeotag = (checked: boolean) => {
        setSkipGeotag(checked);
        if (checked) {
            setValue('latitude', '', { shouldValidate: true });
            setValue('longitude', '', { shouldValidate: true });
            setGeocodeNotice(null);
            toast.info(
                'Geotag dilewati. Koordinat dapat diisi saat Penyelidikan Epidemiologi (PE) di lapangan.',
            );
        }
    };

    const handleMapLocationSelect = (lat: number, lng: number) => {
        setValue('latitude', lat.toFixed(6), { shouldValidate: true });
        setValue('longitude', lng.toFixed(6), { shouldValidate: true });
        setSkipGeotag(false);
        setGeocodeNotice('Titik koordinat ditentukan dari peta interaktif.');
        toast.success('Koordinat diperbarui dari titik peta.');
    };

    const executeSubmit = (
        data: z.output<typeof createReportSchema>,
        isDraft = false,
    ) => {
        if (
            !isDraft &&
            !isHospitalActor &&
            actorRole === 'PUSKESMAS' &&
            data.sourceType === 'RS' &&
            !data.sourceInstitutionId &&
            !data.sourceFacilityName
        ) {
            setError('sourceFacilityName', {
                type: 'manual',
                message:
                    'Pilih Rumah Sakit dari daftar atau ketik nama Rumah Sakit sumber pelaporan.',
            });
            toast.error(
                'Mohon pilih Rumah Sakit sumber atau ketik namanya terlebih dahulu.',
            );
            const el = document.getElementById('sec-sumber');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }

        if (stagedAttachments.some((a) => a.status === 'compressing')) {
            toast.info(
                'Mohon tunggu hingga kompresi gambar selesai sebelum mengirim.',
            );
            return;
        }

        if (duplicateNikMsg) {
            setError('patientNik', {
                type: 'manual',
                message: duplicateNikMsg,
            });
            setFormError(duplicateNikMsg);
            toast.error(duplicateNikMsg);
            const el = document.getElementById('sec-identitas');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }

        setFormError(null);
        setHasAttemptedSubmit(false);
        start(async () => {
            const formData = new FormData();
            for (const [k, v] of Object.entries(data)) {
                if (v !== undefined && v !== null && v !== '') {
                    if (v instanceof Date) {
                        formData.set(k, toDateIsoJakarta(v));
                    } else {
                        formData.set(k, String(v));
                    }
                }
            }
            if (isDraft) {
                formData.set('isDraft', 'true');
            }

            let result: Awaited<ReturnType<typeof submitReport>>;
            try {
                result = await submitReport({}, formData);
            } catch (err) {
                console.error('[ReportForm] submitReport threw:', err);
                const message =
                    'Koneksi atau pemrosesan server terganggu saat menyimpan laporan. Silakan coba lagi.';
                setFormError(message);
                toast.error(message);
                return;
            }

            if (result.ok && result.id) {
                const pendingFiles = stagedAttachments.filter(
                    (item) => item.status !== 'done',
                );
                let failedUploads = 0;

                if (pendingFiles.length > 0) {
                    setUploadingAttachments(true);
                    for (const item of pendingFiles) {
                        setStagedAttachments((prev) =>
                            prev.map((x) =>
                                x.id === item.id
                                    ? { ...x, status: 'uploading', progress: 5 }
                                    : x,
                            ),
                        );
                        const uploadRes = await uploadStagedAttachment(
                            item.file,
                            result.id,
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
                        `Laporan tersimpan, namun ${failedUploads} lampiran gagal diunggah. Anda bisa mengunggah ulang dari halaman detail laporan.`,
                    );
                } else if (result.isDraft) {
                    toast.success('Laporan berhasil disimpan sebagai draf', {
                        description:
                            'Laporan belum dikirim ke surveilans. Anda dapat melengkapinya kembali nanti.',
                    });
                } else {
                    const wilayahNote = result.crossBorder
                        ? 'Notifikasi WhatsApp & in-app otomatis dikirim ke Dinkes (kasus luar wilayah).'
                        : 'Notifikasi WhatsApp & in-app otomatis dikirim sesuai wilayah laporan (Puskesmas & Dinkes).';
                    const epBadge =
                        result.episodeNumber && result.episodeNumber >= 2
                            ? ` (${formatEpisodeLabel(result.episodeNumber)})`
                            : '';
                    toast.success(`Laporan kasus berhasil dikirim${epBadge}`, {
                        description:
                            pendingFiles.length > 0
                                ? `${pendingFiles.length} lampiran terenkripsi ikut tersimpan. ${wilayahNote}`
                                : wilayahNote,
                    });
                }

                router.push(`/laporan/${result.id}`);
                return;
            }

            if (result.fieldErrors) {
                for (const [field, message] of Object.entries(
                    result.fieldErrors,
                )) {
                    setError(field as keyof FormValues, {
                        type: 'server',
                        message,
                    });
                }
                toast.error(
                    'Mohon periksa kembali kolom isian yang ditandai merah.',
                );
            }
            if (result.error) {
                setFormError(result.error);
                toast.error(result.error);
            }
        });
    };

    const onInvalid = (fieldErrors: Record<string, unknown>) => {
        setHasAttemptedSubmit(true);
        const invalidKeys = Object.keys(fieldErrors);
        const firstKey =
            FIELD_ORDER.find((k) => Boolean(fieldErrors[k])) ??
            (invalidKeys[0] as keyof FormValues | undefined);
        const errCount = invalidKeys.length;
        if (errCount > 0) {
            toast.error(
                `Ada ${errCount} data yang belum lengkap atau tidak valid. Silakan periksa kolom yang bertanda merah.`,
            );
        }
        if (errCount >= 2) {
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
    };

    const trombositNum =
        watched.plateletCount !== undefined && watched.plateletCount !== ''
            ? Number(watched.plateletCount)
            : null;
    const isLowPlatelet =
        trombositNum !== null &&
        !Number.isNaN(trombositNum) &&
        trombositNum < 100_000;

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                void handleSubmit((d) => executeSubmit(d, false), onInvalid)(e);
            }}
            noValidate
            data-submitted={hasAttemptedSubmit || undefined}
            className="space-y-5 pb-20 sm:pb-6"
        >
            <StepNavigator steps={steps} />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
                <div className="min-w-0 space-y-5">
                    <LabOcrScanner
                        module="DBD"
                        onApply={(ocr) => {
                            if (ocr.nik) setValue('patientNik', ocr.nik, { shouldValidate: true });
                            if (ocr.patientName) setValue('patientName', ocr.patientName, { shouldValidate: true });
                            if (ocr.testDateIso) setValue('admissionDate', ocr.testDateIso, { shouldValidate: true });
                            if (ocr.plateletCount !== null) setValue('plateletCount', String(ocr.plateletCount), { shouldValidate: true });
                            if (ocr.hematocrit !== null) setValue('hematocrit', String(ocr.hematocrit), { shouldValidate: true });
                            if (ocr.ns1Result) setValue('ns1Result', ocr.ns1Result, { shouldValidate: true });
                            if (ocr.igmResult) setValue('igmResult', ocr.igmResult, { shouldValidate: true });
                            if (ocr.iggResult) setValue('iggResult', ocr.iggResult, { shouldValidate: true });
                        }}
                    />
                    <InputErrorBanner
                        module="DBD"
                        values={watched as Record<string, unknown>}
                        kelurahanOptions={kelurahanOptions}
                        onApplyFix={(fix) => {
                            if (fix.field === 'coordinates' && fix.value && typeof fix.value === 'object') {
                                const c = fix.value as { latitude: number; longitude: number };
                                setValue('latitude', c.latitude.toFixed(6), { shouldValidate: true });
                                setValue('longitude', c.longitude.toFixed(6), { shouldValidate: true });
                            } else {
                                setValue(
                                    fix.field as keyof FormValues,
                                    String(fix.value) as never,
                                    { shouldValidate: true },
                                );
                            }
                        }}
                    />
                    <SmartTriageBanner
                        module="DBD"
                        values={watched as Record<string, unknown>}
                        onApplyCoordinates={(lat, lng) => {
                            setValue('latitude', lat.toFixed(6), { shouldValidate: true });
                            setValue('longitude', lng.toFixed(6), { shouldValidate: true });
                        }}
                        onApplyRouting={(kel, kec) => {
                            setValue('kelurahan', kel, { shouldValidate: true });
                            if (kec) setValue('kecamatan', kec, { shouldValidate: true });
                        }}
                    />
                    {((hasAttemptedSubmit && errorEntries.length > 0) ||
                        formError) && (
                        <div
                            ref={errorSummaryRef}
                            tabIndex={-1}
                            role="alert"
                            aria-labelledby="dbd-error-summary-title"
                            className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--pill-negative-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--negative)]/40"
                        >
                            <p
                                id="dbd-error-summary-title"
                                className="flex items-center gap-2 font-semibold"
                            >
                                <AlertCircle
                                    className="size-4 shrink-0 text-[var(--negative)]"
                                    aria-hidden
                                />
                                {hasAttemptedSubmit && errorEntries.length > 0
                                    ? 'Periksa kembali isian berikut'
                                    : 'Gagal Menyimpan Laporan'}
                            </p>
                            {hasAttemptedSubmit && errorEntries.length > 0 ? (
                                <ul className="mt-2 space-y-1 pl-6">
                                    {errorEntries.map((item) => (
                                        <li key={item.key} className="list-disc">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    focusFieldByKey(
                                                        String(item.key),
                                                    )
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

                    {/* 1. Sumber Pelaporan Kasus (Faskes Penemu) */}
                    <Panel
                        id="sec-sumber"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <Building2 className="size-4" aria-hidden />
                                </span>
                                <span>
                                    1. Sumber Pelaporan Kasus (Faskes Penemu)
                                </span>
                            </span>
                        }
                        subtitle="Identitas fasilitas kesehatan penemu pertama kasus DBD."
                        aside={
                            actorRole ? (
                                <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                                    Peran: {actorRole}
                                </span>
                            ) : undefined
                        }
                    >
                        {isHospitalActor ? (
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/8 p-4">
                                <div className="flex min-w-0 items-center gap-3.5">
                                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                        <Building2
                                            className="size-5"
                                            aria-hidden
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-[14.5px] font-semibold text-foreground">
                                                {actorInstitutionName ??
                                                    'Rumah Sakit Pelapor'}
                                            </p>
                                            <span className="rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                                KDRS Rumah Sakit
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Sumber pelaporan otomatis sesuai
                                            akun Rumah Sakit Anda; kasus
                                            diteruskan ke Puskesmas wilayah
                                            domisili pasien.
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
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <button
                                            type="button"
                                            aria-pressed={
                                                watched.sourceType ===
                                                'PUSKESMAS_POLI'
                                            }
                                            onClick={() =>
                                                selectSourceType(
                                                    'PUSKESMAS_POLI',
                                                )
                                            }
                                            className={cn(
                                                'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                                watched.sourceType ===
                                                    'PUSKESMAS_POLI'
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
                                                    <span>
                                                        Puskesmas (Poli / IGD)
                                                    </span>
                                                    {watched.sourceType ===
                                                        'PUSKESMAS_POLI' && (
                                                        <span className="rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                                                            Aktif
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                                    {isDinkesActor
                                                        ? 'Catat sebagai temuan langsung dari Puskesmas.'
                                                        : `Temuan langsung ${actorInstitutionName || 'Poli/IGD Puskesmas'}.`}
                                                </p>
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            aria-pressed={
                                                watched.sourceType === 'RS'
                                            }
                                            onClick={() =>
                                                selectSourceType('RS')
                                            }
                                            className={cn(
                                                'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                                watched.sourceType === 'RS'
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
                                                    <span>
                                                        Sumber Rumah Sakit (RS)
                                                    </span>
                                                    {watched.sourceType ===
                                                        'RS' && (
                                                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                                            Aktif
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                                    Kasus ditemukan di RS
                                                    terdaftar atau input nama RS
                                                    manual.
                                                </p>
                                            </div>
                                        </button>
                                    </div>
                                </fieldset>

                                {watched.sourceType === 'RS' && (
                                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {hospitalOptions.length > 0 && (
                                            <div className="space-y-1.5">
                                                <Label
                                                    htmlFor="f-source-rs-select"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    Pilih Rumah Sakit Penemu
                                                    {isPuskesmasActor && (
                                                        <span
                                                            className="ml-0.5 text-[var(--negative)]"
                                                            aria-hidden="true"
                                                        >
                                                            *
                                                        </span>
                                                    )}
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id="f-source-rs-select"
                                                        value={
                                                            hospitalSelectValue
                                                        }
                                                        onChange={(e) =>
                                                            handleHospitalDropdownChange(
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={
                                                            NATIVE_SELECT_CLS
                                                        }
                                                    >
                                                        <option value="">
                                                            Pilih Rumah Sakit
                                                            penemu…
                                                        </option>
                                                        {hospitalOptions.map(
                                                            (rs) => (
                                                                <option
                                                                    key={rs.id}
                                                                    value={
                                                                        rs.id
                                                                    }
                                                                >
                                                                    {rs.name}
                                                                    {rs.city
                                                                        ? ` · ${rs.city}`
                                                                        : ''}
                                                                </option>
                                                            ),
                                                        )}
                                                        <option value="MANUAL">
                                                            + Ketik manual nama
                                                            Rumah Sakit / Klinik
                                                            lain…
                                                        </option>
                                                    </select>
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </div>
                                        )}

                                        {(hospitalSelectValue === 'MANUAL' ||
                                            hospitalOptions.length === 0) && (
                                            <Field
                                                label="Nama Rumah Sakit / Faskes Penemu (Manual)"
                                                required={isPuskesmasActor}
                                                placeholder="Contoh: RS Mitra Plumbon / RS Luar Wilayah"
                                                error={
                                                    errors.sourceFacilityName
                                                        ?.message
                                                }
                                                reg={register(
                                                    'sourceFacilityName',
                                                )}
                                            />
                                        )}

                                        {hospitalSelectValue !== 'MANUAL' &&
                                            errors.sourceFacilityName
                                                ?.message && (
                                                <p
                                                    role="alert"
                                                    className="text-[12px] font-medium text-[var(--negative)]"
                                                >
                                                    {
                                                        errors
                                                            .sourceFacilityName
                                                            .message
                                                    }
                                                </p>
                                            )}
                                    </div>
                                )}

                                {watched.sourceType === 'PUSKESMAS_POLI' && (
                                    <div className="rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {isDinkesActor &&
                                        puskesmasOptions.length > 0 ? (
                                            <div className="space-y-1.5">
                                                <Label
                                                    htmlFor="f-source-pkm-select"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    Pilih Puskesmas Penemu
                                                    (Opsional)
                                                </Label>
                                                <p
                                                    id="f-source-pkm-hint"
                                                    className="text-[11.5px] leading-snug text-muted-foreground"
                                                >
                                                    Memilih Puskesmas akan
                                                    mengisi wilayah domisili
                                                    secara otomatis.
                                                </p>
                                                <div className="relative">
                                                    <select
                                                        id="f-source-pkm-select"
                                                        aria-describedby="f-source-pkm-hint"
                                                        value={
                                                            typeof watched.sourceInstitutionId ===
                                                            'string'
                                                                ? watched.sourceInstitutionId
                                                                : ''
                                                        }
                                                        onChange={(e) => {
                                                            const val =
                                                                e.target.value;
                                                            const chosen =
                                                                puskesmasOptions.find(
                                                                    (p) =>
                                                                        p.id ===
                                                                        val,
                                                                );
                                                            setValue(
                                                                'sourceInstitutionId',
                                                                val ||
                                                                    undefined,
                                                                {
                                                                    shouldDirty: true,
                                                                },
                                                            );
                                                            setValue(
                                                                'sourceFacilityName',
                                                                chosen?.name ??
                                                                    '',
                                                                {
                                                                    shouldDirty: true,
                                                                },
                                                            );
                                                            if (
                                                                !isOutsideCity &&
                                                                val
                                                            ) {
                                                                applyPuskesmasSelection(
                                                                    val,
                                                                );
                                                            }
                                                        }}
                                                        className={
                                                            NATIVE_SELECT_CLS
                                                        }
                                                    >
                                                        <option value="">
                                                            Gunakan{' '}
                                                            {actorInstitutionName ||
                                                                'Dinas Kesehatan'}
                                                        </option>
                                                        {puskesmasOptions.map(
                                                            (p) => (
                                                                <option
                                                                    key={p.id}
                                                                    value={p.id}
                                                                >
                                                                    {p.name}
                                                                </option>
                                                            ),
                                                        )}
                                                    </select>
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </div>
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
                            </div>
                        )}
                    </Panel>

                    {/* 2. Identitas Pasien */}
                    <Panel
                        id="sec-identitas"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <User className="size-4" aria-hidden />
                                </span>
                                <span>2. Identitas Pasien</span>
                            </span>
                        }
                        subtitle="Identitas kependudukan sesuai KTP/KK dan kontak aktif untuk koordinasi PE."
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Field
                                    label="Nama Lengkap Pasien"
                                    required
                                    autoComplete="name"
                                    spellCheck={false}
                                    placeholder="Sesuai KTP / KK / Rekam Medis"
                                    error={errors.patientName?.message}
                                    reg={register('patientName')}
                                />

                                <div className="min-w-0 space-y-1.5">
                                    <div className="flex min-h-5 items-center justify-between gap-2">
                                        <Label
                                            htmlFor="f-patientNik"
                                            className="text-[12.5px] font-medium"
                                        >
                                            NIK (Opsional)
                                        </Label>
                                        <span
                                            className={cn(
                                                'rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums',
                                                duplicateNikMsg
                                                    ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                    : nikReinfectionInfo
                                                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                                      : nikDigits === 16
                                                        ? 'bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                        : 'bg-[var(--raised)] text-muted-foreground',
                                            )}
                                        >
                                            {checkingNik
                                                ? 'Memeriksa NIK…'
                                                : duplicateNikMsg
                                                  ? 'NIK sudah terdaftar'
                                                  : nikReinfectionInfo
                                                    ? `${formatEpisodeLabel(nikReinfectionInfo.nextEpisodeNumber)} (Riwayat ada)`
                                                    : nikDigits === 16
                                                      ? '16/16 Valid'
                                                      : nikDigits > 0
                                                        ? `${nikDigits}/16 digit`
                                                        : 'Boleh kosong'}
                                        </span>
                                    </div>
                                    <p
                                        id="f-patientNik-hint"
                                        className="text-[11.5px] leading-snug text-muted-foreground"
                                    >
                                        Isi 16 digit agar riwayat DBD berulang
                                        terdeteksi otomatis.
                                    </p>
                                    <ControllerField
                                        name="patientNik"
                                        control={control}
                                        error={
                                            duplicateNikMsg ??
                                            errors.patientNik?.message
                                        }
                                        render={({
                                            id,
                                            value,
                                            onChange,
                                            invalid,
                                            describedBy,
                                        }) => (
                                            <PatternFormat
                                                id={id}
                                                inputMode="numeric"
                                                value={
                                                    typeof value === 'string' ||
                                                    typeof value === 'number'
                                                        ? value
                                                        : ''
                                                }
                                                onValueChange={(val) =>
                                                    onChange(val.value)
                                                }
                                                format="#### #### #### ####"
                                                placeholder="3274 0123 4567 8901"
                                                aria-invalid={
                                                    invalid ||
                                                    Boolean(duplicateNikMsg) ||
                                                    undefined
                                                }
                                                aria-describedby={
                                                    [
                                                        'f-patientNik-hint',
                                                        describedBy,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(' ') || undefined
                                                }
                                                className={cn(
                                                    'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-base text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 sm:text-[13.5px]',
                                                    (invalid ||
                                                        Boolean(
                                                            duplicateNikMsg,
                                                        )) &&
                                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                )}
                                            />
                                        )}
                                    />
                                    {nikReinfectionInfo && (
                                        <div
                                            role="status"
                                            className="mt-2 space-y-1.5 rounded-[var(--radius-control)] border border-violet-500/35 bg-violet-50/70 p-2.5 text-[11.5px] text-violet-950 dark:bg-violet-950/35 dark:text-violet-100"
                                        >
                                            <p className="font-semibold">
                                                Pasien memiliki riwayat DBD
                                                sebelumnya — otomatis tercatat
                                                sebagai{' '}
                                                <span className="underline">
                                                    {formatEpisodeLabel(
                                                        nikReinfectionInfo.nextEpisodeNumber,
                                                    )}
                                                </span>
                                            </p>
                                            <ul className="space-y-0.5 text-[11px] opacity-90">
                                                {nikReinfectionInfo.previousEpisodes.map(
                                                    (ep) => (
                                                        <li
                                                            key={
                                                                ep.reportNumber
                                                            }
                                                        >
                                                            • Ke-
                                                            {
                                                                ep.episodeNumber
                                                            }:{' '}
                                                            <span className="font-mono font-semibold">
                                                                {
                                                                    ep.reportNumber
                                                                }
                                                            </span>{' '}
                                                            (Rawat:{' '}
                                                            {ep.admissionDate} ·{' '}
                                                            {CASE_TYPE_LABEL[
                                                                ep.caseType
                                                            ] ??
                                                                ep.caseType}{' '}
                                                            ·{' '}
                                                            {STATUS_LABEL[
                                                                ep.status
                                                            ] ?? ep.status}
                                                            )
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                                                Waspadai infeksi dengue sekunder
                                                (pemantauan tanda syok /
                                                kebocoran plasma).
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <fieldset
                                    id="f-patientGender"
                                    className="min-w-0 space-y-1.5"
                                >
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
                                                {
                                                    value: 'L',
                                                    label: 'Laki-laki',
                                                },
                                                {
                                                    value: 'P',
                                                    label: 'Perempuan',
                                                },
                                            ] as const
                                        ).map((opt) => {
                                            const active =
                                                (watched.patientGender ??
                                                    'L') === opt.value;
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
                                                        {...register(
                                                            'patientGender',
                                                        )}
                                                    />
                                                    {opt.label}
                                                </label>
                                            );
                                        })}
                                    </div>
                                    {errors.patientGender && (
                                        <p
                                            role="alert"
                                            className="text-[12px] font-medium text-[var(--negative)]"
                                        >
                                            {errors.patientGender.message}
                                        </p>
                                    )}
                                </fieldset>

                                <ControllerField
                                    name="patientBirthDate"
                                    label="Tanggal Lahir"
                                    required
                                    control={control}
                                    error={errors.patientBirthDate?.message}
                                    render={({
                                        id,
                                        value,
                                        onChange,
                                        invalid,
                                        describedBy,
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            captionLayout="dropdown"
                                            startMonth={BIRTH_START_MONTH}
                                            endMonth={birthEndMonth}
                                            placeholder="Pilih tgl lahir"
                                            className="mt-0"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
                                            aria-describedby={describedBy}
                                        />
                                    )}
                                />

                                <div className="min-w-0 space-y-1.5">
                                    <div className="flex min-h-5 items-center justify-between gap-2">
                                        <Label
                                            htmlFor="f-patientAge"
                                            className="text-[12.5px] font-medium"
                                        >
                                            Umur (Otomatis)
                                        </Label>
                                        {calculatedAge !== null &&
                                            calculatedAge.years === 0 && (
                                                <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                                    Bayi ({calculatedAge.months}{' '}
                                                    bln)
                                                </span>
                                            )}
                                    </div>
                                    <div className="relative">
                                        <Input
                                            id="f-patientAge"
                                            readOnly
                                            value={
                                                calculatedAge !== null
                                                    ? String(
                                                          calculatedAge.years,
                                                      )
                                                    : ''
                                            }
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
                                    {errors.patientAge?.message && (
                                        <p
                                            role="alert"
                                            className="text-[12px] font-medium text-[var(--negative)]"
                                        >
                                            {errors.patientAge.message}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="max-w-md space-y-1.5">
                                <Label
                                    htmlFor="f-phoneNumber"
                                    className="text-[12.5px] font-medium"
                                >
                                    Nomor Telepon / WhatsApp Pasien (Opsional)
                                </Label>
                                <p
                                    id="f-phoneNumber-hint"
                                    className="text-[11.5px] leading-snug text-muted-foreground"
                                >
                                    Digunakan tim Puskesmas untuk koordinasi PE
                                    lapangan.
                                </p>
                                <div className="relative">
                                    <Phone
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <Input
                                        id="f-phoneNumber"
                                        type="tel"
                                        inputMode="tel"
                                        autoComplete="tel"
                                        placeholder="0812-3456-7890"
                                        aria-invalid={Boolean(
                                            errors.phoneNumber,
                                        )}
                                        aria-describedby={
                                            errors.phoneNumber
                                                ? 'f-phoneNumber-hint f-phoneNumber-err'
                                                : 'f-phoneNumber-hint'
                                        }
                                        {...register('phoneNumber')}
                                        className={cn(
                                            'pl-9 font-mono text-base sm:text-[13.5px]',
                                            errors.phoneNumber &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    />
                                </div>
                                {errors.phoneNumber && (
                                    <p
                                        id="f-phoneNumber-err"
                                        role="alert"
                                        className="text-[12px] font-medium text-[var(--negative)]"
                                    >
                                        {errors.phoneNumber.message}
                                    </p>
                                )}
                            </div>
                        </div>
                    </Panel>

                    {/* 3. Domisili, RT/RW & Peta Penugasan PE */}
                    <Panel
                        id="sec-domisili"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--info)]/15 text-[var(--info)]">
                                    <MapPin className="size-4" aria-hidden />
                                </span>
                                <span>
                                    3. Domisili, RT/RW &amp; Peta Penugasan PE
                                </span>
                            </span>
                        }
                        subtitle="Kelurahan domisili menentukan penugasan otomatis Puskesmas wilayah dan radius klaster PE."
                    >
                        <div className="space-y-5">
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="f-patientAddress"
                                    className="text-[12.5px] font-medium"
                                >
                                    Alamat Lengkap Domisili
                                    <span
                                        className="ml-0.5 text-[var(--negative)]"
                                        aria-hidden="true"
                                    >
                                        *
                                    </span>
                                </Label>
                                <Textarea
                                    id="f-patientAddress"
                                    required
                                    rows={2}
                                    placeholder="Nama jalan, nomor rumah, blok, atau patokan terdekat…"
                                    aria-invalid={Boolean(
                                        errors.patientAddress,
                                    )}
                                    aria-describedby={
                                        errors.patientAddress
                                            ? 'f-patientAddress-err'
                                            : undefined
                                    }
                                    {...register('patientAddress')}
                                    className="min-h-[68px] resize-y text-base sm:text-[13.5px]"
                                />
                                {errors.patientAddress && (
                                    <p
                                        id="f-patientAddress-err"
                                        role="alert"
                                        className="text-[12px] font-medium text-[var(--negative)]"
                                    >
                                        {errors.patientAddress.message}
                                    </p>
                                )}
                            </div>

                            <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--ground)]/50 p-4">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-center gap-2.5">
                                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                            <MapPin
                                                className="size-4"
                                                aria-hidden
                                            />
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
                                            onClick={() =>
                                                switchDomicileMode(false)
                                            }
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
                                            onClick={() =>
                                                switchDomicileMode(true)
                                            }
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
                                            Pilih Provinsi &amp; Kota/Kabupaten
                                            (Luar Wilayah)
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
                                            onSelect={(sel) => {
                                                setValue(
                                                    'provinsi',
                                                    sel.provinsi ?? '',
                                                    {
                                                        shouldValidate: true,
                                                        shouldDirty: true,
                                                    },
                                                );
                                                setValue(
                                                    'kota',
                                                    sel.kota ?? '',
                                                    {
                                                        shouldValidate: true,
                                                        shouldDirty: true,
                                                    },
                                                );
                                            }}
                                            required
                                            provinsiError={
                                                errors.provinsi?.message
                                            }
                                            kotaError={errors.kota?.message}
                                        />
                                    </div>
                                ) : (
                                    kelurahanOptions.length > 0 && (
                                        <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:grid-cols-2">
                                            <div className="min-w-0 space-y-1.5">
                                                <Label
                                                    htmlFor="dbd-puskesmas-domisili"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    Puskesmas Wilayah
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id="dbd-puskesmas-domisili"
                                                        value={
                                                            selectedPuskesmasId
                                                        }
                                                        onChange={(e) =>
                                                            applyPuskesmasSelection(
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={
                                                            NATIVE_SELECT_CLS
                                                        }
                                                    >
                                                        <option value="">
                                                            — Pilih Puskesmas (
                                                            {homeCity}) —
                                                        </option>
                                                        {puskesmasOptions.map(
                                                            (p) => {
                                                                const count =
                                                                    kelurahansByPuskesmasId.get(
                                                                        p.id,
                                                                    )?.length ??
                                                                    0;
                                                                return (
                                                                    <option
                                                                        key={
                                                                            p.id
                                                                        }
                                                                        value={
                                                                            p.id
                                                                        }
                                                                    >
                                                                        {p.name}
                                                                        {count >
                                                                        0
                                                                            ? ` (${count} kel.)`
                                                                            : ''}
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
                                            </div>

                                            <div className="min-w-0 space-y-1.5">
                                                <Label
                                                    htmlFor="dbd-kelurahan-select"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    Kelurahan / Desa Domisili
                                                    <span
                                                        className="ml-0.5 text-[var(--negative)]"
                                                        aria-hidden="true"
                                                    >
                                                        *
                                                    </span>
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id="dbd-kelurahan-select"
                                                        value={
                                                            selectedKelurahanId
                                                        }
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
                                                            — Pilih kelurahan
                                                            terdaftar —
                                                        </option>
                                                        {selectedPkmKelurahans.length >
                                                        0 ? (
                                                            <>
                                                                <optgroup
                                                                    label={`Wilayah kerja ${
                                                                        puskesmasOptions.find(
                                                                            (
                                                                                p,
                                                                            ) =>
                                                                                p.id ===
                                                                                selectedPuskesmasId,
                                                                        )
                                                                            ?.name ??
                                                                        'Puskesmas'
                                                                    }`}
                                                                >
                                                                    {selectedPkmKelurahans.map(
                                                                        (
                                                                            opt,
                                                                        ) => {
                                                                            const k =
                                                                                kelurahanKey(
                                                                                    opt,
                                                                                );
                                                                            return (
                                                                                <option
                                                                                    key={
                                                                                        k
                                                                                    }
                                                                                    value={
                                                                                        k
                                                                                    }
                                                                                >
                                                                                    {
                                                                                        opt.name
                                                                                    }{' '}
                                                                                    ·
                                                                                    Kec.{' '}
                                                                                    {
                                                                                        opt.kecamatan
                                                                                    }
                                                                                </option>
                                                                            );
                                                                        },
                                                                    )}
                                                                </optgroup>
                                                                {otherKelurahans.length >
                                                                    0 && (
                                                                    <optgroup label="Kelurahan Lainnya">
                                                                        {otherKelurahans.map(
                                                                            (
                                                                                opt,
                                                                            ) => {
                                                                                const k =
                                                                                    kelurahanKey(
                                                                                        opt,
                                                                                    );
                                                                                return (
                                                                                    <option
                                                                                        key={
                                                                                            k
                                                                                        }
                                                                                        value={
                                                                                            k
                                                                                        }
                                                                                    >
                                                                                        {
                                                                                            opt.name
                                                                                        }{' '}
                                                                                        ·
                                                                                        Kec.{' '}
                                                                                        {
                                                                                            opt.kecamatan
                                                                                        }
                                                                                    </option>
                                                                                );
                                                                            },
                                                                        )}
                                                                    </optgroup>
                                                                )}
                                                            </>
                                                        ) : (
                                                            kelurahanOptions.map(
                                                                (opt) => {
                                                                    const k =
                                                                        kelurahanKey(
                                                                            opt,
                                                                        );
                                                                    return (
                                                                        <option
                                                                            key={
                                                                                k
                                                                            }
                                                                            value={
                                                                                k
                                                                            }
                                                                        >
                                                                            {
                                                                                opt.name
                                                                            }{' '}
                                                                            ·
                                                                            Kec.{' '}
                                                                            {
                                                                                opt.kecamatan
                                                                            }
                                                                        </option>
                                                                    );
                                                                },
                                                            )
                                                        )}
                                                    </select>
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )
                                )}

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <Field
                                        label="Kelurahan / Desa"
                                        required
                                        readOnly={lockInCityDomicile}
                                        locked={lockInCityDomicile}
                                        placeholder={
                                            lockInCityDomicile
                                                ? 'Otomatis dari pilihan kelurahan'
                                                : 'Ketik nama kelurahan / desa'
                                        }
                                        error={errors.kelurahan?.message}
                                        reg={register('kelurahan')}
                                    />
                                    <Field
                                        label="Kecamatan"
                                        required
                                        readOnly={lockInCityDomicile}
                                        locked={lockInCityDomicile}
                                        placeholder={
                                            lockInCityDomicile
                                                ? 'Otomatis dari Puskesmas / kelurahan'
                                                : 'Ketik nama kecamatan'
                                        }
                                        error={errors.kecamatan?.message}
                                        reg={register('kecamatan')}
                                    />
                                    <Field
                                        label="Kota / Kabupaten"
                                        required
                                        readOnly
                                        locked
                                        placeholder={
                                            isOutsideCity
                                                ? 'Otomatis dari pilihan wilayah'
                                                : 'Otomatis dari pilihan Puskesmas'
                                        }
                                        error={errors.kota?.message}
                                        reg={register('kota')}
                                    />
                                    <Field
                                        label="Provinsi"
                                        required
                                        readOnly
                                        locked
                                        placeholder={
                                            isOutsideCity
                                                ? 'Otomatis dari pilihan wilayah'
                                                : 'Otomatis dari pilihan Puskesmas'
                                        }
                                        error={errors.provinsi?.message}
                                        reg={register('provinsi')}
                                    />
                                </div>

                                <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[12px] font-medium text-muted-foreground">
                                            {useStructuredRtRw &&
                                            activeRtCounts ? (
                                                <>
                                                    RW &amp; RT terdaftar untuk
                                                    Kel.{' '}
                                                    <strong className="text-foreground">
                                                        {matchedKelurahan?.name}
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
                                                        setManualRtRwOverride(
                                                            true,
                                                        );
                                                    } else {
                                                        setManualRtRwOverride(
                                                            false,
                                                        );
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
                                            <div className="min-w-0 space-y-1.5">
                                                <Label
                                                    htmlFor="f-rw-select"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    RW
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id="f-rw-select"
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
                                                                const code =
                                                                    String(
                                                                        i + 1,
                                                                    ).padStart(
                                                                        3,
                                                                        '0',
                                                                    );
                                                                return (
                                                                    <option
                                                                        key={
                                                                            code
                                                                        }
                                                                        value={
                                                                            code
                                                                        }
                                                                    >
                                                                        RW{' '}
                                                                        {code} (
                                                                        {rtMax}{' '}
                                                                        RT)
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
                                            </div>

                                            <div className="min-w-0 space-y-1.5">
                                                <Label
                                                    htmlFor="f-rt-select"
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    RT
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id="f-rt-select"
                                                        value={watched.rt ?? ''}
                                                        disabled={
                                                            maxRtForSelectedRw <=
                                                            0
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
                                                            {maxRtForSelectedRw >
                                                            0
                                                                ? '— Pilih RT —'
                                                                : '— Pilih RW terlebih dahulu —'}
                                                        </option>
                                                        {Array.from(
                                                            {
                                                                length: maxRtForSelectedRw,
                                                            },
                                                            (_, i) => {
                                                                const code =
                                                                    String(
                                                                        i + 1,
                                                                    ).padStart(
                                                                        3,
                                                                        '0',
                                                                    );
                                                                return (
                                                                    <option
                                                                        key={
                                                                            code
                                                                        }
                                                                        value={
                                                                            code
                                                                        }
                                                                    >
                                                                        RT{' '}
                                                                        {code}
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
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-3">
                                            <Field
                                                label="RW"
                                                inputMode="numeric"
                                                placeholder="005"
                                                error={errors.rw?.message}
                                                reg={register('rw')}
                                            />
                                            <Field
                                                label="RT"
                                                inputMode="numeric"
                                                placeholder="003"
                                                error={errors.rt?.message}
                                                reg={register('rt')}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Koordinat & Peta */}
                            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/35 p-4">
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <p className="text-[13px] font-semibold text-foreground">
                                            Koordinat Geospasial Domisili Pasien
                                        </p>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Untuk pemetaan klaster 100 m &amp;
                                            penentuan radius fokus PE.
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleSearchAddressCoords}
                                            disabled={
                                                geocodingBusy || skipGeotag
                                            }
                                            className="h-[var(--control-height)] gap-1.5 text-[12px]"
                                        >
                                            {geocodingBusy ? (
                                                <Loader2 className="size-3.5 animate-spin" />
                                            ) : (
                                                <Search className="size-3.5" />
                                            )}
                                            {geocodingBusy
                                                ? 'Mencari…'
                                                : 'Cari dari Alamat'}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleGetLocation}
                                            disabled={gpsBusy || skipGeotag}
                                            className="h-[var(--control-height)] gap-1.5 text-[12px]"
                                        >
                                            {gpsBusy ? (
                                                <Loader2 className="size-3.5 animate-spin text-[var(--accent)]" />
                                            ) : (
                                                <Compass className="size-3.5 text-[var(--accent)]" />
                                            )}
                                            {gpsBusy
                                                ? 'GPS Aktif…'
                                                : 'Gunakan GPS'}
                                        </Button>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px]">
                                    <label
                                        htmlFor="skip-geotag-checkbox"
                                        className="flex cursor-pointer items-center gap-2 select-none"
                                    >
                                        <input
                                            id="skip-geotag-checkbox"
                                            type="checkbox"
                                            checked={skipGeotag}
                                            onChange={(e) =>
                                                handleToggleSkipGeotag(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                        />
                                        <span className="font-medium text-foreground">
                                            Lewati geotag / Tanpa koordinat saat
                                            ini
                                        </span>
                                    </label>
                                    <span className="hidden text-[11px] text-muted-foreground sm:inline">
                                        Bisa dilengkapi saat PE lapangan
                                    </span>
                                </div>

                                {skipGeotag ? (
                                    <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)]/60 px-3.5 py-2.5 text-[12px] text-muted-foreground">
                                        Geotag dilewati. Petugas Puskesmas dapat
                                        melakukan geotagging rumah pasien saat
                                        kunjungan lapangan, dan Anda tetap dapat
                                        mengirim notifikasi manual ke WhatsApp
                                        &amp; Dinkes dari halaman detail
                                        laporan.
                                    </div>
                                ) : (
                                    <>
                                        {geocodeNotice && (
                                            <div className="flex items-center gap-2 rounded-lg border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-3 py-2 text-[11.5px] text-[var(--pill-positive-ink)]">
                                                <CheckCircle2 className="size-3.5 shrink-0" />
                                                <span className="truncate">
                                                    {geocodeNotice}
                                                </span>
                                            </div>
                                        )}
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <Field
                                                label="Latitude"
                                                inputMode="decimal"
                                                placeholder="-6.720000"
                                                error={errors.latitude?.message}
                                                reg={register('latitude')}
                                            />
                                            <Field
                                                label="Longitude"
                                                inputMode="decimal"
                                                placeholder="108.550000"
                                                error={
                                                    errors.longitude?.message
                                                }
                                                reg={register('longitude')}
                                            />
                                        </div>
                                        <PatientLocationMap
                                            lat={
                                                parsedLat !== null &&
                                                !Number.isNaN(parsedLat)
                                                    ? parsedLat
                                                    : null
                                            }
                                            lng={
                                                parsedLng !== null &&
                                                !Number.isNaN(parsedLng)
                                                    ? parsedLng
                                                    : null
                                            }
                                            onLocationSelect={
                                                handleMapLocationSelect
                                            }
                                            height="250px"
                                        />
                                    </>
                                )}
                            </div>
                        </div>
                    </Panel>

                    {/* 4. Diagnosis Klinis & Hasil Lab */}
                    <Panel
                        id="sec-klinis"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--warning)]/15 text-[var(--warning)]">
                                    <Stethoscope
                                        className="size-4"
                                        aria-hidden
                                    />
                                </span>
                                <span>4. Diagnosis Klinis &amp; Hasil Lab</span>
                            </span>
                        }
                        subtitle="Klasifikasi dengue, kronologi rawat, parameter hematologi, dan hasil serologi."
                    >
                        <div className="space-y-5">
                            {/* Sub-block A: Klasifikasi Kasus */}
                            <fieldset id="f-caseType" className="space-y-2">
                                <legend className="text-[12.5px] font-medium text-foreground">
                                    Klasifikasi Kasus Dengue
                                    <span
                                        className="ml-0.5 text-[var(--negative)]"
                                        aria-hidden="true"
                                    >
                                        *
                                    </span>
                                </legend>
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                    {CASE_TYPES.map((ct) => {
                                        const active =
                                            watched.caseType === ct.value;
                                        const activeStyle =
                                            ct.tone === 'bad'
                                                ? 'border-[var(--negative)] bg-[var(--pill-negative-bg)]/70 ring-2 ring-[var(--negative)]/20'
                                                : ct.tone === 'warn'
                                                  ? 'border-[var(--warning)] bg-[var(--pill-warning-bg)]/70 ring-2 ring-[var(--warning)]/20'
                                                  : 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-2 ring-[var(--accent)]/20';
                                        const badgeCls =
                                            ct.tone === 'bad'
                                                ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                : ct.tone === 'warn'
                                                  ? 'bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                  : 'bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';
                                        return (
                                            <label
                                                key={ct.value}
                                                className={cn(
                                                    'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent)]/40',
                                                    active
                                                        ? activeStyle
                                                        : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                                )}
                                            >
                                                <input
                                                    type="radio"
                                                    value={ct.value}
                                                    className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                                                    {...register('caseType')}
                                                />
                                                <span className="min-w-0 space-y-1">
                                                    <span className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-[12.5px] leading-snug font-semibold text-foreground">
                                                            {ct.label}
                                                        </span>
                                                        <span
                                                            className={cn(
                                                                'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                                                badgeCls,
                                                            )}
                                                        >
                                                            {ct.badge}
                                                        </span>
                                                    </span>
                                                    <span className="block text-[11.5px] leading-snug text-muted-foreground">
                                                        {ct.hint}
                                                    </span>
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                                {errors.caseType && (
                                    <p
                                        role="alert"
                                        className="text-[12px] font-medium text-[var(--negative)]"
                                    >
                                        {errors.caseType.message}
                                    </p>
                                )}
                            </fieldset>

                            {/* Sub-block B: Kronologi Perawatan & Kepulangan */}
                            <SubBlockHeader title="Kronologi Perawatan & Kepulangan" />
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <ControllerField
                                        name="symptomOnsetDate"
                                        label="Tanggal Mulai Sakit"
                                        control={control}
                                        error={errors.symptomOnsetDate?.message}
                                        render={({
                                            id,
                                            value,
                                            onChange,
                                            invalid,
                                            describedBy,
                                        }) => (
                                            <DateField
                                                id={id}
                                                value={
                                                    value as string | undefined
                                                }
                                                onChange={onChange}
                                                placeholder="Pilih tanggal mulai gejala"
                                                className="mt-0"
                                                aria-invalid={
                                                    invalid ? true : undefined
                                                }
                                                aria-describedby={describedBy}
                                            />
                                        )}
                                    />

                                    <ControllerField
                                        name="admissionDate"
                                        label="Tanggal Masuk RS"
                                        required
                                        control={control}
                                        error={errors.admissionDate?.message}
                                        render={({
                                            id,
                                            value,
                                            onChange,
                                            invalid,
                                            describedBy,
                                        }) => (
                                            <DateField
                                                id={id}
                                                value={
                                                    value as string | undefined
                                                }
                                                onChange={onChange}
                                                placeholder="Pilih tanggal masuk"
                                                className="mt-0"
                                                aria-invalid={
                                                    invalid ? true : undefined
                                                }
                                                aria-describedby={describedBy}
                                            />
                                        )}
                                    />

                                    <ControllerField
                                        name="diagnosisDate"
                                        label="Tanggal Tegak Diagnosa"
                                        control={control}
                                        error={errors.diagnosisDate?.message}
                                        render={({
                                            id,
                                            value,
                                            onChange,
                                            invalid,
                                            describedBy,
                                        }) => (
                                            <DateField
                                                id={id}
                                                value={
                                                    value as string | undefined
                                                }
                                                onChange={onChange}
                                                placeholder="Pilih tanggal diagnosa"
                                                className="mt-0"
                                                aria-invalid={
                                                    invalid ? true : undefined
                                                }
                                                aria-describedby={describedBy}
                                            />
                                        )}
                                    />

                                    <ControllerField
                                        name="dischargeDate"
                                        label="Tanggal Keluar RS"
                                        control={control}
                                        error={errors.dischargeDate?.message}
                                        render={({
                                            id,
                                            value,
                                            onChange,
                                            invalid,
                                            describedBy,
                                        }) => (
                                            <DateField
                                                id={id}
                                                value={
                                                    value as string | undefined
                                                }
                                                onChange={onChange}
                                                disabled={
                                                    watched.dischargeStatus ===
                                                    'MASIH_DIRAWAT'
                                                }
                                                placeholder="Kosongkan bila masih dirawat"
                                                className="mt-0"
                                                aria-invalid={
                                                    invalid ? true : undefined
                                                }
                                                aria-describedby={describedBy}
                                            />
                                        )}
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="f-dischargeStatus"
                                        className="text-[12.5px] font-medium"
                                    >
                                        Status Keluar RS (Kepulangan)
                                    </Label>
                                    <div className="relative">
                                        <select
                                            id="f-dischargeStatus"
                                            {...register('dischargeStatus', {
                                                onChange: (e) => {
                                                    if (
                                                        e.target.value ===
                                                        'MASIH_DIRAWAT'
                                                    ) {
                                                        setValue(
                                                            'dischargeDate',
                                                            '',
                                                            {
                                                                shouldValidate: true,
                                                            },
                                                        );
                                                    }
                                                },
                                            })}
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            <option value="">
                                                — Belum ditentukan / Tidak
                                                diketahui —
                                            </option>
                                            {DISCHARGE_STATUSES.map((st) => (
                                                <option key={st} value={st}>
                                                    {DISCHARGE_STATUS_LABEL[st]}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                    {watched.dischargeStatus &&
                                        watched.dischargeStatus !==
                                            'MASIH_DIRAWAT' &&
                                        !watched.dischargeDate && (
                                            <p className="text-[11.5px] text-[var(--warning)]">
                                                Disarankan mengisi Tanggal
                                                Keluar RS agar terekap akurat
                                                pada Laporan Harian Kepulangan.
                                            </p>
                                        )}
                                </div>
                            </div>

                            {/* Sub-block C: Laboratorium & Serologi */}
                            <SubBlockHeader title="Laboratorium & Serologi (Opsional)" />
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex min-h-5 items-center justify-between gap-2">
                                            <Label
                                                htmlFor="f-plateletCount"
                                                className="text-[12.5px] font-medium"
                                            >
                                                Trombosit Terakhir (sel/µL)
                                            </Label>
                                            {isLowPlatelet && (
                                                <span className="inline-flex items-center gap-1 rounded bg-[var(--pill-negative-bg)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--pill-negative-ink)]">
                                                    <Activity className="size-3" />
                                                    Trombositopenia (&lt;100rb)
                                                </span>
                                            )}
                                        </div>
                                        <ControllerField
                                            name="plateletCount"
                                            control={control}
                                            error={
                                                errors.plateletCount?.message
                                            }
                                            render={({
                                                id,
                                                value,
                                                onChange,
                                                invalid,
                                                describedBy,
                                            }) => (
                                                <div className="relative">
                                                    <NumericFormat
                                                        id={id}
                                                        inputMode="numeric"
                                                        value={
                                                            typeof value ===
                                                                'number' ||
                                                            typeof value ===
                                                                'string'
                                                                ? value
                                                                : ''
                                                        }
                                                        onValueChange={(val) =>
                                                            onChange(
                                                                val.value === ''
                                                                    ? undefined
                                                                    : Number(
                                                                          val.value,
                                                                      ),
                                                            )
                                                        }
                                                        thousandSeparator="."
                                                        decimalSeparator=","
                                                        placeholder="Contoh: 75.000"
                                                        aria-invalid={
                                                            invalid || undefined
                                                        }
                                                        aria-describedby={
                                                            describedBy
                                                        }
                                                        className={cn(
                                                            'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 pr-16 font-mono text-base text-foreground tabular-nums transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 sm:text-[13.5px]',
                                                            invalid &&
                                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                        )}
                                                    />
                                                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] text-muted-foreground">
                                                        sel/µL
                                                    </span>
                                                </div>
                                            )}
                                        />
                                    </div>

                                    <Field
                                        label="Hematokrit (%)"
                                        type="text"
                                        inputMode="decimal"
                                        suffix="%"
                                        hint="Kenaikan ≥ 20% mengindikasikan hemokonsentrasi."
                                        placeholder="Contoh: 42,5"
                                        error={errors.hematocrit?.message}
                                        reg={register('hematocrit')}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <p className="text-[12.5px] font-medium text-foreground">
                                        Hasil Pemeriksaan Serologi / RDT Dengue
                                    </p>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                        {(
                                            [
                                                {
                                                    id: 'f-ns1',
                                                    name: 'ns1Result',
                                                    label: 'NS1 Antigen',
                                                },
                                                {
                                                    id: 'f-igm',
                                                    name: 'igmResult',
                                                    label: 'IgM Anti-Dengue',
                                                },
                                                {
                                                    id: 'f-igg',
                                                    name: 'iggResult',
                                                    label: 'IgG Anti-Dengue',
                                                },
                                            ] as const
                                        ).map((ser) => (
                                            <div
                                                key={ser.name}
                                                className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--raised)]/30 p-3"
                                            >
                                                <Label
                                                    htmlFor={ser.id}
                                                    className="text-[12.5px] font-medium"
                                                >
                                                    {ser.label}
                                                </Label>
                                                <div className="relative">
                                                    <select
                                                        id={ser.id}
                                                        {...register(ser.name)}
                                                        className={
                                                            NATIVE_SELECT_CLS
                                                        }
                                                    >
                                                        {LAB_RESULT_OPTIONS.map(
                                                            (opt) => (
                                                                <option
                                                                    key={
                                                                        opt.value
                                                                    }
                                                                    value={
                                                                        opt.value
                                                                    }
                                                                >
                                                                    {opt.label}
                                                                </option>
                                                            ),
                                                        )}
                                                    </select>
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex min-h-5 items-center justify-between gap-2">
                                        <Label
                                            htmlFor="f-diagnosis"
                                            className="text-[12.5px] font-medium"
                                        >
                                            Catatan Klinis / Komplikasi Tambahan
                                            (Opsional)
                                        </Label>
                                        {diagnosisNotesLen > 375 && (
                                            <span
                                                aria-live="polite"
                                                className={cn(
                                                    'font-mono text-[11px] font-medium tabular-nums',
                                                    diagnosisNotesLen > 500
                                                        ? 'text-[var(--negative)]'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {diagnosisNotesLen > 500
                                                    ? `${diagnosisNotesLen - 500} karakter berlebih`
                                                    : `${diagnosisNotesLen}/500`}
                                            </span>
                                        )}
                                    </div>
                                    <p
                                        id="f-diagnosis-hint"
                                        className="text-[11.5px] leading-snug text-muted-foreground"
                                    >
                                        Maksimal 500 karakter.
                                    </p>
                                    <Textarea
                                        id="f-diagnosis"
                                        rows={3}
                                        placeholder="Catatan gejala penyerta, penyakit komorbid, atau kondisi klinis khusus…"
                                        aria-invalid={Boolean(errors.diagnosis)}
                                        aria-describedby={
                                            errors.diagnosis
                                                ? 'f-diagnosis-hint f-diagnosis-err'
                                                : 'f-diagnosis-hint'
                                        }
                                        {...register('diagnosis')}
                                        className="min-h-[84px] text-base sm:text-[13.5px]"
                                    />
                                    {errors.diagnosis && (
                                        <p
                                            id="f-diagnosis-err"
                                            role="alert"
                                            className="text-[12px] font-medium text-[var(--negative)]"
                                        >
                                            {errors.diagnosis.message}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </Panel>

                    {/* 5. Lampiran Berkas PDF / JPG Terkompresi */}
                    <Panel
                        id="sec-lampiran"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <Paperclip className="size-4" aria-hidden />
                                </span>
                                <span>
                                    5. Lampiran Berkas Hasil Lab &amp;
                                    Dokumentasi (Opsional)
                                </span>
                            </span>
                        }
                        subtitle="Unggah hasil lab darah/NS1/IgM/IgG atau surat rujukan (PDF/JPG/PNG/WEBP, maks. 10 MB)."
                    >
                        <StagedAttachmentPicker
                            items={stagedAttachments}
                            onChange={setStagedAttachments}
                            disabled={busy}
                        />
                    </Panel>

                    {/* Action Bar */}
                    <div className="flex flex-col items-center justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:flex-row">
                        <div className="flex items-center gap-3">
                            <div
                                className={cn(
                                    'grid size-10 shrink-0 place-items-center rounded-xl transition-colors',
                                    pct === 100
                                        ? 'bg-[var(--positive)]/15 text-[var(--positive)]'
                                        : 'bg-[var(--accent-soft)] text-[var(--accent)]',
                                )}
                            >
                                {pct === 100 ? (
                                    <CheckCircle2 className="size-5" />
                                ) : (
                                    <Clock className="size-5" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[13.5px] font-semibold text-foreground">
                                    {pct === 100
                                        ? 'Semua data wajib telah lengkap'
                                        : `${checklist.completed} dari ${checklist.total} data wajib terisi (${pct}%)`}
                                </p>
                                <p className="text-[12px] text-muted-foreground">
                                    {stagedAttachments.length > 0
                                        ? `${stagedAttachments.length} berkas lampiran akan diunggah otomatis setelah laporan dibuat. `
                                        : 'Target investigasi PE Puskesmas wilayah ≤ 24 jam sejak dikirim. '}
                                    Setelah laporan terkirim, notifikasi
                                    WhatsApp otomatis dikirim sesuai wilayah
                                    laporan (Puskesmas kelurahan terkait atau
                                    Dinkes).
                                </p>
                            </div>
                        </div>

                        <div className="flex w-full flex-wrap items-center justify-end gap-2.5 sm:w-auto">
                            <Button
                                asChild
                                variant="ghost"
                                className="h-10 px-3 text-[13px] text-muted-foreground"
                            >
                                <Link href="/laporan">Batalkan</Link>
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                    handleSubmit(
                                        (d) => executeSubmit(d, true),
                                        onInvalid,
                                    )()
                                }
                                disabled={busy}
                                className="h-10 gap-2 px-4 text-[13px] font-medium"
                            >
                                <Save className="size-4 text-[var(--accent)]" />
                                <span>Simpan Draf</span>
                            </Button>
                            <Button
                                type="submit"
                                disabled={busy}
                                className="h-10 gap-2 px-5 text-[13.5px] font-semibold"
                            >
                                {busy ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" />
                                        <span>
                                            {uploadingAttachments
                                                ? 'Mengunggah Berkas…'
                                                : 'Menyimpan Laporan…'}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <Send className="size-4" />
                                        <span>Kirim Laporan Kasus</span>
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>

                <SummarySidebar
                    checklist={checklist}
                    pct={pct}
                    stagedCount={stagedAttachments.length}
                    patientName={watched.patientName}
                    kelurahan={watched.kelurahan}
                    caseType={watched.caseType}
                    sourceType={watched.sourceType}
                    facilityLabel={activeFacilityLabel}
                />
            </div>
        </form>
    );
}
