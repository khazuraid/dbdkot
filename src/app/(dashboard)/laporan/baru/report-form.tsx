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
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { NumericFormat, PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import type { z } from 'zod';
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
    StepNavigator,
    SummarySidebar,
} from './form-fields';

export type { HospitalOption, KelurahanOption };

const BIRTH_START_MONTH = new Date(1900, 0);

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
    actorInstitutionName,
    sourceType = 'RS',
    actorRole,
    defaultAdmissionDate,
}: {
    kelurahanOptions?: KelurahanOption[];
    hospitalOptions?: HospitalOption[];
    actorInstitutionName?: string | null;
    sourceType?: 'RS' | 'PUSKESMAS_POLI';
    actorRole?: string;
    defaultAdmissionDate?: string;
}) {
    const router = useRouter();
    const [submitting, start] = useTransition();
    const [uploadingAttachments, setUploadingAttachments] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [selectedPreset, setSelectedPreset] = useState('');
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
    const [hospitalSelectValue, setHospitalSelectValue] = useState<string>(
        () => (hospitalOptions.length === 0 ? 'MANUAL' : ''),
    );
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
        formState: { errors },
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
            kota: 'Kota Cirebon',
            provinsi: 'Jawa Barat',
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
                id: 'sec-identitas',
                num: 1,
                label: 'Identitas Pasien',
                done: Boolean(
                    (watched.patientName ?? '').trim().length >= 3 &&
                    watched.patientBirthDate &&
                    calculatedAge !== null,
                ),
            },
            {
                id: 'sec-domisili',
                num: 2,
                label: 'Domisili & Peta',
                done: Boolean(
                    (watched.patientAddress ?? '').trim().length >= 5 &&
                    (watched.kelurahan ?? '').trim() &&
                    (watched.kecamatan ?? '').trim(),
                ),
            },
            {
                id: 'sec-klinis',
                num: 3,
                label: 'Klinis & Lab',
                done: Boolean(watched.admissionDate && watched.caseType),
            },
            {
                id: 'sec-lampiran',
                num: 4,
                label: 'Lampiran Berkas',
                done: stagedAttachments.length > 0,
            },
        ],
        [
            watched.patientName,
            watched.patientBirthDate,
            calculatedAge,
            watched.patientAddress,
            watched.kelurahan,
            watched.kecamatan,
            watched.admissionDate,
            watched.caseType,
            stagedAttachments.length,
        ],
    );

    const lockInCityDomicile = !isOutsideCity && kelurahanOptions.length > 0;

    const applyKelurahanPreset = (idxStr: string) => {
        setSelectedPreset(idxStr);
        setManualRtRwOverride(false);
        if (!idxStr) {
            setValue('kelurahan', '');
            setValue('kecamatan', '');
            setValue('kota', 'Kota Cirebon', { shouldValidate: true });
            setValue('provinsi', 'Jawa Barat', { shouldValidate: true });
            setValue('rw', '');
            setValue('rt', '');
            return;
        }
        const opt = kelurahanOptions[Number(idxStr)];
        if (!opt) return;
        setValue('kelurahan', opt.name, { shouldValidate: true });
        setValue('kecamatan', opt.kecamatan, { shouldValidate: true });
        setValue('kota', opt.kota, { shouldValidate: true });
        setValue('provinsi', opt.provinsi, { shouldValidate: true });
        setValue('rw', '');
        setValue('rt', '');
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
        const errCount = Object.keys(fieldErrors).length;
        if (errCount > 0) {
            toast.error(
                `Ada ${errCount} data yang belum lengkap atau tidak valid. Silakan periksa kolom yang bertanda merah.`,
            );
        }
    };

    const busy = submitting || uploadingAttachments;
    const trombositNum =
        watched.plateletCount !== undefined && watched.plateletCount !== ''
            ? Number(watched.plateletCount)
            : null;
    const isLowPlatelet =
        trombositNum !== null &&
        !Number.isNaN(trombositNum) &&
        trombositNum < 100_000;

    const selectedCaseInfo = useMemo(
        () => CASE_TYPES.find((ct) => ct.value === watched.caseType),
        [watched.caseType],
    );

    return (
        <form
            onSubmit={handleSubmit((d) => executeSubmit(d, false), onInvalid)}
            noValidate
            className="space-y-6 pb-20 sm:pb-6"
        >
            <StepNavigator steps={steps} />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
                <div className="min-w-0 space-y-6">
                    {formError && (
                        <div
                            role="alert"
                            className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--pill-negative-ink)] shadow-xs"
                        >
                            <AlertCircle
                                className="mt-0.5 size-5 shrink-0 text-[var(--negative)]"
                                aria-hidden
                            />
                            <div className="space-y-1">
                                <p className="font-semibold text-foreground">
                                    Gagal Menyimpan Laporan
                                </p>
                                <p>{formError}</p>
                            </div>
                        </div>
                    )}

                    {/* Sumber Pelaporan Kasus */}
                    <Panel
                        id="sec-sumber"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <Building2 className="size-4" aria-hidden />
                                </span>
                                <span>Sumber Pelaporan Kasus</span>
                            </span>
                        }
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
                                {isDinkesActor ? (
                                    <div className="flex items-start gap-3 rounded-xl border border-sky-500/40 bg-sky-500/8 p-3.5">
                                        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                            <Building2
                                                className="size-4"
                                                aria-hidden
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                Sumber Rumah Sakit (RS)
                                                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                                    Aktif
                                                </span>
                                            </p>
                                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                Pilih Rumah Sakit sumber laporan
                                                atau ketik nama Rumah Sakit
                                                secara manual bila belum
                                                terdaftar.
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setValue(
                                                    'sourceType',
                                                    'PUSKESMAS_POLI',
                                                    {
                                                        shouldValidate: true,
                                                    },
                                                );
                                                setValue(
                                                    'sourceInstitutionId',
                                                    undefined,
                                                );
                                                setValue(
                                                    'sourceFacilityName',
                                                    '',
                                                );
                                                setHospitalSelectValue(
                                                    hospitalOptions.length === 0
                                                        ? 'MANUAL'
                                                        : '',
                                                );
                                                clearErrors([
                                                    'sourceInstitutionId',
                                                    'sourceFacilityName',
                                                ]);
                                            }}
                                            className={cn(
                                                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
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
                                                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                    Puskesmas (Poli / IGD)
                                                    {watched.sourceType ===
                                                        'PUSKESMAS_POLI' && (
                                                        <span className="rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                                                            Aktif
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                    {actorInstitutionName
                                                        ? `Temuan langsung ${actorInstitutionName} untuk alur PE terpadu.`
                                                        : 'Temuan langsung Poli/IGD Puskesmas untuk alur PE terpadu.'}
                                                </p>
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setValue('sourceType', 'RS', {
                                                    shouldValidate: true,
                                                })
                                            }
                                            className={cn(
                                                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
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
                                                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                    Sumber Rumah Sakit (RS)
                                                    {watched.sourceType ===
                                                        'RS' && (
                                                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                                            Aktif
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                    Kasus rujukan/rawat dari
                                                    Rumah Sakit terdaftar atau
                                                    ketik manual bila belum ada.
                                                </p>
                                            </div>
                                        </button>
                                    </div>
                                )}

                                {(isDinkesActor ||
                                    watched.sourceType === 'RS') && (
                                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {hospitalOptions.length > 0 && (
                                            <div>
                                                <Label htmlFor="f-source-rs-select">
                                                    Pilih Rumah Sakit Sumber{' '}
                                                    <span className="text-[var(--negative)]">
                                                        *
                                                    </span>
                                                </Label>
                                                <div className="relative mt-1.5">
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
                                                        className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13.5px] text-foreground transition-colors outline-none focus-visible:border-[var(--accent)]"
                                                    >
                                                        <option value="">
                                                            — Pilih Rumah Sakit
                                                            terdaftar —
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
                                                                        ? ` (${rs.city})`
                                                                        : ''}
                                                                </option>
                                                            ),
                                                        )}
                                                        <option value="MANUAL">
                                                            Lainnya / Tidak ada
                                                            di daftar (Ketik
                                                            manual)
                                                        </option>
                                                    </select>
                                                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                                </div>
                                            </div>
                                        )}

                                        {(hospitalSelectValue === 'MANUAL' ||
                                            hospitalOptions.length === 0) && (
                                            <Field
                                                label="Nama Rumah Sakit (Ketik Manual)"
                                                required
                                                placeholder="Contoh: RS Mitra Plumbon / RS Luar Wilayah…"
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
                                                    className="text-[12px] text-[var(--negative)]"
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
                            </div>
                        )}
                    </Panel>

                    {/* Section 1: Identitas Pasien */}
                    <Panel
                        id="sec-identitas"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <User className="size-4" aria-hidden />
                                </span>
                                <span>Identitas Pasien</span>
                            </span>
                        }
                        aside={
                            <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[11px] font-medium text-muted-foreground">
                                Bagian 1 dari 4
                            </span>
                        }
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="f-patientNik">
                                            NIK (Opsional)
                                        </Label>
                                        <span
                                            className={cn(
                                                'font-mono text-[11.5px] tabular-nums',
                                                duplicateNikMsg
                                                    ? 'font-semibold text-[var(--negative)]'
                                                    : nikReinfectionInfo
                                                      ? 'font-semibold text-violet-700 dark:text-violet-300'
                                                      : nikDigits === 16
                                                        ? 'font-semibold text-[var(--positive)]'
                                                        : 'text-muted-foreground',
                                            )}
                                        >
                                            {checkingNik
                                                ? 'Memeriksa NIK…'
                                                : duplicateNikMsg
                                                  ? 'NIK sudah terdaftar'
                                                  : nikReinfectionInfo
                                                    ? `${formatEpisodeLabel(nikReinfectionInfo.nextEpisodeNumber)} (Riwayat ada)`
                                                    : nikDigits > 0
                                                      ? `${nikDigits}/16 digit`
                                                      : 'Boleh dikosongkan'}
                                        </span>
                                    </div>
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
                                        }) => (
                                            <PatternFormat
                                                id={id}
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
                                                placeholder="3274 0123 4567 8901 (opsional)"
                                                className={cn(
                                                    'mt-1.5 h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-[13.5px] text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                                    (invalid ||
                                                        Boolean(
                                                            duplicateNikMsg,
                                                        )) &&
                                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                )}
                                            />
                                        )}
                                    />
                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                        Isi 16 digit NIK agar riwayat DBD
                                        berulang (ke-2, ke-3, dst.) terdeteksi
                                        otomatis.
                                    </p>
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

                                <Field
                                    label="Nama Lengkap Pasien"
                                    required
                                    placeholder="Sesuai KTP / KK / Rekam Medis"
                                    error={errors.patientName?.message}
                                    reg={register('patientName')}
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div>
                                    <Label htmlFor="f-patientGender">
                                        Jenis Kelamin{' '}
                                        <span
                                            className="text-[var(--negative)]"
                                            aria-hidden
                                        >
                                            *
                                        </span>
                                    </Label>
                                    <div className="relative mt-1.5">
                                        <select
                                            id="f-patientGender"
                                            aria-invalid={
                                                errors.patientGender
                                                    ? true
                                                    : undefined
                                            }
                                            {...register('patientGender')}
                                            className={cn(
                                                'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13.5px] text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                                errors.patientGender &&
                                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                            )}
                                        >
                                            <option value="L">Laki-laki</option>
                                            <option value="P">Perempuan</option>
                                        </select>
                                        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                    </div>
                                    {errors.patientGender && (
                                        <p
                                            role="alert"
                                            className="mt-1 text-[12px] text-[var(--negative)]"
                                        >
                                            {errors.patientGender.message}
                                        </p>
                                    )}
                                </div>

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
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            captionLayout="dropdown"
                                            startMonth={BIRTH_START_MONTH}
                                            endMonth={birthEndMonth}
                                            placeholder="Pilih tgl lahir"
                                            className="mt-1.5"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
                                        />
                                    )}
                                />

                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="f-patientAge">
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
                                    <div className="relative mt-1.5">
                                        <Input
                                            id="f-patientAge"
                                            readOnly
                                            tabIndex={-1}
                                            value={
                                                calculatedAge !== null
                                                    ? String(
                                                          calculatedAge.years,
                                                      )
                                                    : ''
                                            }
                                            placeholder="Otomatis"
                                            className="cursor-not-allowed bg-[var(--raised)]/65 pr-16 font-mono tabular-nums"
                                        />
                                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] font-medium text-muted-foreground">
                                            Tahun
                                        </span>
                                    </div>
                                    {errors.patientAge?.message && (
                                        <p
                                            role="alert"
                                            className="mt-1 text-[12px] text-[var(--negative)]"
                                        >
                                            {errors.patientAge.message}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="f-phone">
                                    Nomor Telepon / WhatsApp Pasien (Opsional)
                                </Label>
                                <div className="relative max-w-md">
                                    <Phone
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden
                                    />
                                    <Input
                                        id="f-phone"
                                        type="tel"
                                        inputMode="tel"
                                        placeholder="0812-3456-7890"
                                        aria-invalid={Boolean(
                                            errors.phoneNumber,
                                        )}
                                        {...register('phoneNumber')}
                                        className={cn(
                                            'pl-9 font-mono text-[13px]',
                                            errors.phoneNumber &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    />
                                </div>
                                {errors.phoneNumber ? (
                                    <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                        {errors.phoneNumber.message}
                                    </p>
                                ) : (
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Digunakan tim Puskesmas untuk koordinasi
                                        PE lapangan.
                                    </p>
                                )}
                            </div>
                        </div>
                    </Panel>

                    {/* Section 2: Domisili & Peta */}
                    <Panel
                        id="sec-domisili"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--info)]/15 text-[var(--info)]">
                                    <MapPin className="size-4" aria-hidden />
                                </span>
                                <span>Domisili & Wilayah Penugasan PE</span>
                            </span>
                        }
                        aside={
                            <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[11px] font-medium text-muted-foreground">
                                Bagian 2 dari 4
                            </span>
                        }
                    >
                        <div className="space-y-5">
                            <div className="space-y-1.5">
                                <Label className="text-[12.5px] font-semibold">
                                    Cakupan Wilayah Domisili
                                </Label>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (!isOutsideCity) return;
                                            setIsOutsideCity(false);
                                            setManualRtRwOverride(false);
                                            setSelectedPreset('');
                                            setValue('kelurahan', '');
                                            setValue('kecamatan', '');
                                            setValue('kota', 'Kota Cirebon', {
                                                shouldValidate: true,
                                            });
                                            setValue('provinsi', 'Jawa Barat', {
                                                shouldValidate: true,
                                            });
                                            setValue('rw', '');
                                            setValue('rt', '');
                                        }}
                                        className={cn(
                                            'h-9 cursor-pointer rounded-[var(--radius-control)] border px-3 text-[12.5px] font-medium transition-colors',
                                            !isOutsideCity
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        Dalam Wilayah (Kota Cirebon)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (isOutsideCity) return;
                                            setIsOutsideCity(true);
                                            setManualRtRwOverride(true);
                                            setSelectedPreset('');
                                            setValue('kelurahan', '');
                                            setValue('kecamatan', '');
                                            setValue('kota', '');
                                            setValue('provinsi', '');
                                            setValue('rw', '');
                                            setValue('rt', '');
                                        }}
                                        className={cn(
                                            'h-9 cursor-pointer rounded-[var(--radius-control)] border px-3 text-[12.5px] font-medium transition-colors',
                                            isOutsideCity
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        Luar Wilayah / Lintas Kota
                                    </button>
                                </div>
                            </div>

                            {isOutsideCity ? (
                                <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                    <Label className="text-[12.5px] font-semibold">
                                        Pilih Wilayah Administratif Indonesia
                                        (Luar Wilayah)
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
                                                },
                                            );
                                            setValue('kota', sel.kota ?? '', {
                                                shouldValidate: true,
                                            });
                                        }}
                                    />
                                </div>
                            ) : (
                                kelurahanOptions.length > 0 && (
                                    <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        <Label
                                            htmlFor="kelurahan-preset"
                                            className="text-[12.5px] font-semibold"
                                        >
                                            Pilih Kelurahan Domisili (Kota
                                            Cirebon)
                                            <span
                                                className="text-[var(--negative)]"
                                                aria-hidden
                                            >
                                                {' '}
                                                *
                                            </span>
                                        </Label>
                                        <div className="relative">
                                            <select
                                                id="kelurahan-preset"
                                                value={selectedPreset}
                                                onChange={(e) =>
                                                    applyKelurahanPreset(
                                                        e.target.value,
                                                    )
                                                }
                                                className={cn(
                                                    'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13px] text-foreground transition-colors outline-none focus-visible:border-[var(--accent)]',
                                                    lockInCityDomicile &&
                                                        (errors.kelurahan ||
                                                            errors.kecamatan) &&
                                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                )}
                                            >
                                                <option value="">
                                                    — Pilih kelurahan terdaftar
                                                    (Kota Cirebon) —
                                                </option>
                                                {kelurahanOptions.map(
                                                    (opt, idx) => (
                                                        <option
                                                            key={`${opt.name}-${opt.kecamatan}`}
                                                            value={idx}
                                                        >
                                                            {opt.name} · Kec.{' '}
                                                            {opt.kecamatan} (
                                                            {opt.kota})
                                                        </option>
                                                    ),
                                                )}
                                            </select>
                                            <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                        </div>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Kelurahan, Kecamatan, Kota, dan
                                            Provinsi terisi otomatis sesuai
                                            kelurahan yang dipilih.
                                        </p>
                                    </div>
                                )
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Field
                                    label="Kelurahan"
                                    required
                                    readOnly={lockInCityDomicile}
                                    placeholder={
                                        lockInCityDomicile
                                            ? 'Otomatis dari pilihan kelurahan'
                                            : 'Contoh: Kesambi'
                                    }
                                    error={errors.kelurahan?.message}
                                    reg={register('kelurahan')}
                                />
                                <Field
                                    label="Kecamatan"
                                    required
                                    readOnly={lockInCityDomicile}
                                    placeholder={
                                        lockInCityDomicile
                                            ? 'Otomatis dari pilihan kelurahan'
                                            : 'Contoh: Kesambi'
                                    }
                                    error={errors.kecamatan?.message}
                                    reg={register('kecamatan')}
                                />
                                <Field
                                    label="Kota / Kabupaten"
                                    required
                                    readOnly={lockInCityDomicile}
                                    placeholder="Contoh: Kota Cirebon"
                                    error={errors.kota?.message}
                                    reg={register('kota')}
                                />
                                <Field
                                    label="Provinsi"
                                    required
                                    readOnly={lockInCityDomicile}
                                    placeholder="Contoh: Jawa Barat"
                                    error={errors.provinsi?.message}
                                    reg={register('provinsi')}
                                />
                            </div>

                            {useStructuredRtRw && activeRtCounts ? (
                                <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[12px] font-medium text-muted-foreground">
                                            Daftar RW &amp; RT terdaftar untuk
                                            Kelurahan{' '}
                                            <strong className="text-foreground">
                                                {matchedKelurahan?.name}
                                            </strong>{' '}
                                            ({activeRtCounts.length} RW)
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setManualRtRwOverride(true)
                                            }
                                            className="text-[11.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                        >
                                            Ketik manual / tidak tercatat
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div>
                                            <Label htmlFor="f-rw-select">
                                                RW
                                            </Label>
                                            <div className="relative mt-1.5">
                                                <select
                                                    id="f-rw-select"
                                                    value={watched.rw ?? ''}
                                                    onChange={(e) => {
                                                        setValue(
                                                            'rw',
                                                            e.target.value,
                                                            {
                                                                shouldValidate: true,
                                                            },
                                                        );
                                                        setValue('rt', '', {
                                                            shouldValidate: true,
                                                        });
                                                    }}
                                                    className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 font-mono text-[13px] text-foreground tabular-nums transition-colors outline-none focus-visible:border-[var(--accent)]"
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
                                                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                            </div>
                                        </div>

                                        <div>
                                            <Label htmlFor="f-rt-select">
                                                RT
                                            </Label>
                                            <div className="relative mt-1.5">
                                                <select
                                                    id="f-rt-select"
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
                                                            },
                                                        )
                                                    }
                                                    className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 font-mono text-[13px] text-foreground tabular-nums transition-colors outline-none focus-visible:border-[var(--accent)] disabled:cursor-not-allowed disabled:bg-[var(--raised)]/60 disabled:text-muted-foreground"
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
                                                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {activeRtCounts && manualRtRwOverride && (
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setManualRtRwOverride(
                                                        false,
                                                    );
                                                    setValue('rw', '');
                                                    setValue('rt', '');
                                                }}
                                                className="text-[11.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                            >
                                                Gunakan daftar dropdown RW/RT
                                                kelurahan
                                            </button>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-2 gap-4">
                                        <Field
                                            label="RW (Opsional)"
                                            placeholder="Contoh: 005"
                                            error={errors.rw?.message}
                                            reg={register('rw')}
                                        />
                                        <Field
                                            label="RT (Opsional)"
                                            placeholder="Contoh: 003"
                                            error={errors.rt?.message}
                                            reg={register('rt')}
                                        />
                                    </div>
                                </div>
                            )}

                            <div>
                                <Label htmlFor="f-address">
                                    Alamat Lengkap Domisili{' '}
                                    <span
                                        className="text-[var(--negative)]"
                                        aria-hidden
                                    >
                                        *
                                    </span>
                                </Label>
                                <Textarea
                                    id="f-address"
                                    rows={2}
                                    placeholder="Nama jalan, nomor rumah, blok, atau patokan terdekat…"
                                    aria-invalid={Boolean(
                                        errors.patientAddress,
                                    )}
                                    {...register('patientAddress')}
                                    className="mt-1.5 resize-y text-[13.5px]"
                                />
                                {errors.patientAddress && (
                                    <p className="mt-1 text-[12px] text-[var(--negative)]">
                                        {errors.patientAddress.message}
                                    </p>
                                )}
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
                                            className="h-8 gap-1.5 text-[12px]"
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
                                            className="h-8 gap-1.5 text-[12px]"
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
                                                placeholder="-6.720000"
                                                error={errors.latitude?.message}
                                                reg={register('latitude')}
                                            />
                                            <Field
                                                label="Longitude"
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

                    {/* Section 3: Diagnosis Klinis & Lab */}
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
                                <span>Diagnosis Klinis & Hasil Lab</span>
                            </span>
                        }
                        aside={
                            <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[11px] font-medium text-muted-foreground">
                                Bagian 3 dari 4
                            </span>
                        }
                    >
                        <div className="space-y-5">
                            <div>
                                <Label htmlFor="f-caseType">
                                    Klasifikasi Kasus Dengue{' '}
                                    <span
                                        className="text-[var(--negative)]"
                                        aria-hidden
                                    >
                                        *
                                    </span>
                                </Label>
                                <div className="relative mt-1.5">
                                    <select
                                        id="f-caseType"
                                        aria-invalid={
                                            errors.caseType ? true : undefined
                                        }
                                        {...register('caseType')}
                                        className={cn(
                                            'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13.5px] font-medium text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                            errors.caseType &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    >
                                        {CASE_TYPES.map((ct) => (
                                            <option
                                                key={ct.value}
                                                value={ct.value}
                                            >
                                                {ct.label} — {ct.badge}
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                </div>
                                {selectedCaseInfo && (
                                    <p className="mt-1.5 text-[12px] text-muted-foreground">
                                        <span
                                            className={cn(
                                                'mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold',
                                                selectedCaseInfo.tone === 'bad'
                                                    ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                    : selectedCaseInfo.tone ===
                                                        'warn'
                                                      ? 'bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                                      : 'bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
                                            )}
                                        >
                                            {selectedCaseInfo.badge}
                                        </span>
                                        {selectedCaseInfo.hint}
                                    </p>
                                )}
                                {errors.caseType && (
                                    <p
                                        role="alert"
                                        className="mt-1 text-[12px] text-[var(--negative)]"
                                    >
                                        {errors.caseType.message}
                                    </p>
                                )}
                            </div>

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
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            placeholder="Pilih tanggal mulai gejala"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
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
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            placeholder="Pilih tanggal masuk"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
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
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            placeholder="Pilih tanggal diagnosa"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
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
                                    }) => (
                                        <DateField
                                            id={id}
                                            value={value as string | undefined}
                                            onChange={onChange}
                                            disabled={
                                                watched.dischargeStatus ===
                                                'MASIH_DIRAWAT'
                                            }
                                            placeholder="Kosongkan bila masih dirawat"
                                            aria-invalid={
                                                invalid ? true : undefined
                                            }
                                        />
                                    )}
                                />

                                <div className="sm:col-span-2">
                                    <Label htmlFor="f-dischargeStatus">
                                        Status Keluar RS (Kepulangan)
                                    </Label>
                                    <div className="relative mt-1.5">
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
                                            className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13.5px] text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25"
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
                                        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
                                    </div>
                                    {watched.dischargeStatus &&
                                        watched.dischargeStatus !==
                                            'MASIH_DIRAWAT' &&
                                        !watched.dischargeDate && (
                                            <p className="mt-1 text-[11.5px] text-[var(--warning)]">
                                                Disarankan mengisi Tanggal
                                                Keluar RS agar terekap akurat
                                                pada Laporan Harian Kepulangan.
                                            </p>
                                        )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="f-platelet">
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
                                        error={errors.plateletCount?.message}
                                        render={({
                                            value,
                                            onChange,
                                            invalid,
                                        }) => (
                                            <div className="relative mt-1.5">
                                                <NumericFormat
                                                    id="f-platelet"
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
                                                    className={cn(
                                                        'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 pr-16 font-mono text-[13.5px] text-foreground tabular-nums transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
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

                                <div>
                                    <Field
                                        label="Hematokrit (%)"
                                        type="number"
                                        step="0.1"
                                        min={0}
                                        max={100}
                                        suffix="%"
                                        placeholder="Contoh: 42.5"
                                        error={errors.hematocrit?.message}
                                        reg={register('hematocrit')}
                                    />
                                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                                        Kenaikan ≥ 20% mengindikasikan
                                        hemokonsentrasi.
                                    </p>
                                </div>
                            </div>

                            <div>
                                <Label className="mb-2 block font-semibold text-foreground">
                                    Hasil Pemeriksaan Serologi / RDT Dengue
                                </Label>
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
                                                    className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-8 pl-2.5 text-[13px] text-foreground transition-colors outline-none focus-visible:border-[var(--accent)]"
                                                >
                                                    {LAB_RESULT_OPTIONS.map(
                                                        (opt) => (
                                                            <option
                                                                key={opt.value}
                                                                value={
                                                                    opt.value
                                                                }
                                                            >
                                                                {opt.label}
                                                            </option>
                                                        ),
                                                    )}
                                                </select>
                                                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <Label htmlFor="f-diagnosis">
                                    Catatan Klinis / Komplikasi Tambahan
                                    (Opsional)
                                </Label>
                                <Textarea
                                    id="f-diagnosis"
                                    rows={3}
                                    placeholder="Catatan gejala penyerta, penyakit komorbid, atau kondisi klinis khusus…"
                                    {...register('diagnosis')}
                                    className="mt-1.5 text-[13.5px]"
                                />
                            </div>
                        </div>
                    </Panel>

                    {/* Section 4: Lampiran Berkas PDF / JPG Terkompresi */}
                    <Panel
                        id="sec-lampiran"
                        padded
                        title={
                            <span className="flex items-center gap-2.5">
                                <span className="grid size-7 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                    <Paperclip className="size-4" aria-hidden />
                                </span>
                                <span>
                                    Berkas Lampiran Hasil Lab & Dokumentasi
                                </span>
                            </span>
                        }
                        aside={
                            <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[11px] font-medium text-muted-foreground">
                                Bagian 4 dari 4 · Opsional
                            </span>
                        }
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
