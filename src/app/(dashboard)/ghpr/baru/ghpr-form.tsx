'use client';

import {
    AlertTriangle,
    Building2,
    ChevronDown,
    Loader2,
    Lock,
    MapPin,
    Save,
    Send,
    Stethoscope,
    Syringe,
    User,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { SmartTriageBanner } from '@/components/ai/smart-triage-banner';
import { VoiceDictationButton } from '@/components/ai/voice-dictation-button';
import { DomicileGeotagPanel } from '@/components/geo/domicile-geotag-panel';
import { WilayahCascadingSelect } from '@/components/geo/wilayah-cascading-select';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import {
    type StagedAttachment,
    StagedAttachmentPicker,
    uploadStagedAttachment,
} from '@/components/reports/staged-attachment-picker';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { calculateAgeFromBirthDate } from '@/lib/domain/form-contracts';
import type { GhprReportDetail } from '@/lib/domain/ghpr';
import { createGhprReportSchema } from '@/lib/domain/ghpr-contracts';
import {
    evaluateGhprClinicalGuidance,
    GHPR_ANATOMY_TAGS,
    GHPR_ANIMAL_CONDITION_LABEL,
    GHPR_ANIMAL_CONDITIONS,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_ANIMAL_OWNERSHIPS,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_OPTIONS,
    GHPR_VAR_REGIMEN_LABEL,
    GHPR_VAR_REGIMENS,
    type GhprAnimalCondition,
    type GhprAnimalOwnership,
    type GhprAnimalType,
    type GhprExposureCategory,
    type GhprVarRegimen,
    generateVarScheduleSlots,
    getGhprExposureOptionKey,
    isAnatomyHighRisk,
} from '@/lib/domain/ghpr-labels';
import type { VarStockInstitutionSummary } from '@/lib/domain/ghpr-serum';
import type {
    HospitalOption,
    KelurahanOptionWithRtRw,
} from '@/lib/domain/master';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { createGhprReportAction, updateGhprReportAction } from '../actions';
import {
    FormField,
    SELECT_CLS,
    SectionHeading,
    TogglePill,
} from './ghpr-form-fields';
import { GhprFormSummary } from './ghpr-form-summary';

type RabiesCenterOption = {
    id: string;
    name: string;
    type: string;
    city: string | null;
    isRabiesCenter: boolean;
};

function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function toDateInputValue(d: Date | string | null | undefined): string {
    if (!d) return '';
    const dt = typeof d === 'string' ? new Date(d) : d;
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt);
}

function toDateTimeLocalValue(d: Date | string | null | undefined): string {
    if (!d) return '';
    const dt = typeof d === 'string' ? new Date(d) : d;
    if (Number.isNaN(dt.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).formatToParts(dt);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function GhprForm({
    kelurahanOptions,
    rabiesCenters,
    varStockSources = [],
    hospitalOptions = [],
    puskesmasOptions = [],
    actorRole = 'PUSKESMAS',
    actorInstitutionId = null,
    actorIsRabiesCenter = false,
    actorInstitutionName,
    actorInstitutionCity,
    mode = 'create',
    reportId,
    initialData,
}: {
    kelurahanOptions: KelurahanOptionWithRtRw[];
    rabiesCenters: RabiesCenterOption[];
    varStockSources?: VarStockInstitutionSummary[];
    hospitalOptions?: HospitalOption[];
    puskesmasOptions?: Array<{ id: string; name: string }>;
    actorRole?: Role;
    actorInstitutionId?: string | null;
    actorIsRabiesCenter?: boolean;
    actorInstitutionName: string;
    actorInstitutionCity: string;
    mode?: 'create' | 'edit';
    reportId?: string;
    initialData?: GhprReportDetail;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const isEditMode = mode === 'edit' && Boolean(reportId);
    const isHospitalActor = actorRole === 'RUMAH_SAKIT';
    const isCityActor = actorRole === 'DINKES' || actorRole === 'ADMIN';

    const nowLocal = useMemo(() => {
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }, []);
    const todayDateStr = nowLocal.slice(0, 10);

    // 0. Faskes Penemu / Sumber Pelaporan Kasus
    const initialSourceType: 'RS' | 'PUSKESMAS_POLI' | 'DINKES' = initialData
        ? (initialData.sourceType as 'RS' | 'PUSKESMAS_POLI' | 'DINKES') ||
          'PUSKESMAS_POLI'
        : isHospitalActor || isCityActor
          ? 'RS'
          : 'PUSKESMAS_POLI';
    const [sourceType, setSourceType] = useState<
        'RS' | 'PUSKESMAS_POLI' | 'DINKES'
    >(initialSourceType);
    const [sourceInstitutionId, setSourceInstitutionId] = useState(
        initialData?.sourceInstitutionId ?? '',
    );
    const [sourceFacilityName, setSourceFacilityName] = useState(
        initialData?.sourceFacilityName ?? '',
    );
    const [hospitalSelectValue, setHospitalSelectValue] = useState<string>(
        () => {
            if (initialSourceType !== 'RS') return '';
            if (initialData?.sourceInstitutionId) {
                return initialData.sourceInstitutionId;
            }
            if (initialData?.sourceFacilityName) return 'MANUAL';
            return hospitalOptions.length === 0 ? 'MANUAL' : '';
        },
    );

    const matchedInitialKel = useMemo(
        () =>
            initialData?.kelurahan
                ? kelurahanOptions.find(
                      (k) =>
                          k.name.toLowerCase() ===
                          initialData.kelurahan?.toLowerCase(),
                  )
                : undefined,
        [initialData, kelurahanOptions],
    );
    const defaultLocalCity = (actorInstitutionCity || 'Kota Cirebon').trim();
    const initialOutsideCity = Boolean(
        initialData &&
        !matchedInitialKel &&
        ((initialData.kota &&
            initialData.kota.trim().toLowerCase() !==
                defaultLocalCity.toLowerCase()) ||
            (initialData.provinsi &&
                initialData.provinsi.trim().toLowerCase() !== 'jawa barat')),
    );
    const h0Dose = useMemo(
        () => initialData?.doses.find((d) => d.dayLabel === 'H0'),
        [initialData],
    );

    // 1. Identitas & Kontak
    const [patientName, setPatientName] = useState(
        initialData?.patientName ?? '',
    );
    const [patientNik, setPatientNik] = useState(initialData?.patientNik ?? '');
    const [patientBirthPlace, setPatientBirthPlace] = useState(
        initialData?.patientBirthPlace ?? '',
    );
    const [patientBirthDate, setPatientBirthDate] = useState(
        toDateInputValue(initialData?.patientBirthDate),
    );
    const [patientGender, setPatientGender] = useState<'L' | 'P'>(
        initialData?.patientGender ?? 'L',
    );
    const [patientOccupation, setPatientOccupation] = useState(
        initialData?.patientOccupation ?? '',
    );
    const [phonePrimary, setPhonePrimary] = useState(
        initialData?.phonePrimary ?? '',
    );
    const [phoneSecondary, setPhoneSecondary] = useState(
        initialData?.phoneSecondary ?? '',
    );

    // 2. Kejadian & Alamat
    const [treatmentDate, setTreatmentDate] = useState(
        initialData
            ? toDateInputValue(initialData.treatmentDate)
            : todayDateStr,
    );
    const [incidentAt, setIncidentAt] = useState(
        toDateTimeLocalValue(initialData?.incidentAt) || nowLocal,
    );
    const [isOutsideCity, setIsOutsideCity] = useState(initialOutsideCity);
    const [patientAddress, setPatientAddress] = useState(
        initialData?.patientAddress ?? '',
    );
    const [selectedKelId, setSelectedKelId] = useState(
        matchedInitialKel?.id ?? '',
    );
    const [provinsi, setProvinsi] = useState(
        initialData?.provinsi ?? 'Jawa Barat',
    );
    const [kota, setKota] = useState(
        initialData?.kota ?? (actorInstitutionCity || 'Kota Cirebon'),
    );
    const [kecamatan, setKecamatan] = useState(
        initialData?.kecamatan ?? matchedInitialKel?.kecamatan ?? '',
    );
    const [kelurahan, setKelurahan] = useState(
        initialData?.kelurahan ?? matchedInitialKel?.name ?? '',
    );
    const [latitude, setLatitude] = useState(
        initialData?.latitude != null ? String(initialData.latitude) : '',
    );
    const [longitude, setLongitude] = useState(
        initialData?.longitude != null ? String(initialData.longitude) : '',
    );
    const [incidentSameAsDomicile, setIncidentSameAsDomicile] = useState(
        initialData
            ? !initialData.incidentAddress ||
                  initialData.incidentAddress === initialData.patientAddress
            : true,
    );
    const [incidentAddress, setIncidentAddress] = useState(
        initialData?.incidentAddress ?? '',
    );
    const [chronology, setChronology] = useState(initialData?.chronology ?? '');
    const [stagedAttachments, setStagedAttachments] = useState<
        StagedAttachment[]
    >([]);
    const [uploadingAttachments, setUploadingAttachments] = useState(false);

    // 3. Hewan Penular & Pajanan
    const [hasProvocation, setHasProvocation] = useState(
        initialData?.hasProvocation ?? false,
    );
    const [animalType, setAnimalType] = useState<GhprAnimalType>(
        initialData?.animalType ?? 'ANJING',
    );
    const [animalTypeOther, setAnimalTypeOther] = useState(
        initialData?.animalTypeOther ?? '',
    );
    const [animalOwnership, setAnimalOwnership] = useState<GhprAnimalOwnership>(
        initialData?.animalOwnership ?? 'PELIHARAAN',
    );
    const [animalConditionAtIncident, setAnimalConditionAtIncident] =
        useState<GhprAnimalCondition>(
            (initialData?.animalConditionAtIncident as GhprAnimalCondition) ||
                'HIDUP_SEHAT',
        );
    const [exposureCategory, setExposureCategory] =
        useState<GhprExposureCategory>(
            initialData?.exposureCategory ?? 'KATEGORI_2',
        );
    const [isHighRiskWound, setIsHighRiskWound] = useState(
        initialData?.isHighRiskWound ?? false,
    );
    const [woundBodyAreas, setWoundBodyAreas] = useState<string[]>(
        initialData?.woundBodyAreas ?? [],
    );
    const [woundAreaSpecific, setWoundAreaSpecific] = useState(
        initialData?.woundAreaSpecific ?? '',
    );
    const [woundType, setWoundType] = useState(initialData?.woundType ?? '');
    const [animalVaccinatedLastYear, setAnimalVaccinatedLastYear] = useState<
        'YA' | 'TIDAK' | 'TIDAK_DIKETAHUI'
    >(
        (initialData?.animalVaccinatedLastYear as
            'YA' | 'TIDAK' | 'TIDAK_DIKETAHUI') || 'TIDAK',
    );
    const [deferralAnimalHealthyOwned, setDeferralAnimalHealthyOwned] =
        useState(initialData?.deferralAnimalHealthyOwned ?? false);
    const [deferralObservable14d, setDeferralObservable14d] = useState(
        initialData?.deferralObservable14d ?? false,
    );

    // 4. Riwayat Imunisasi, Cuci Luka, VAR, SAR & Rujukan
    const [prepStatus, setPrepStatus] = useState<'BELUM_PERNAH' | 'PERNAH'>(
        (initialData?.prepStatus as 'BELUM_PERNAH' | 'PERNAH') ||
            'BELUM_PERNAH',
    );
    const [pepStatus, setPepStatus] = useState<
        'BELUM_PERNAH' | 'PERNAH_LENGKAP' | 'PERNAH_2_DOSIS'
    >(
        (initialData?.pepStatus as
            'BELUM_PERNAH' | 'PERNAH_LENGKAP' | 'PERNAH_2_DOSIS') ||
            'BELUM_PERNAH',
    );
    const [previousExposureInterval, setPreviousExposureInterval] = useState<
        'LESS_THAN_3M' | 'BETWEEN_3M_12M' | 'MORE_THAN_12M' | ''
    >(
        (initialData?.previousExposureInterval as
            'LESS_THAN_3M' | 'BETWEEN_3M_12M' | 'MORE_THAN_12M' | '') ?? '',
    );
    const [woundWashTiming, setWoundWashTiming] = useState<
        'LE_12H' | 'GT_12H' | 'NOT_WASHED'
    >(
        (initialData?.woundWashTiming as 'LE_12H' | 'GT_12H' | 'NOT_WASHED') ||
            'LE_12H',
    );
    const [woundWashWithSoap15m, setWoundWashWithSoap15m] = useState(
        initialData?.woundWashWithSoap15m ?? true,
    );
    const [woundAntisepticGiven, setWoundAntisepticGiven] = useState(
        initialData?.woundAntisepticGiven ?? true,
    );
    const [varGiven, setVarGiven] = useState(initialData?.varGiven ?? true);
    const [varActionType, setVarActionType] = useState<'VAR' | 'BOOSTER'>(
        (initialData?.varActionType as 'VAR' | 'BOOSTER') || 'VAR',
    );
    const [varInitialDay, setVarInitialDay] = useState(
        initialData?.varInitialDay != null
            ? String(initialData.varInitialDay)
            : '0',
    );
    const [varRegimen, setVarRegimen] = useState<GhprVarRegimen>(
        initialData?.varRegimen && initialData.varRegimen !== 'NONE'
            ? initialData.varRegimen
            : 'ZAGREB_211',
    );
    const [varRoute, setVarRoute] = useState<'IM' | 'ID'>(
        (initialData?.varRoute as 'IM' | 'ID') || 'IM',
    );
    const [varDay0Date, setVarDay0Date] = useState(
        toDateInputValue(h0Dose?.administeredAt ?? h0Dose?.scheduledDate) ||
            todayDateStr,
    );
    const [varDay0Brand, setVarDay0Brand] = useState(
        h0Dose?.vaccineBrand ?? '',
    );
    const [varDay0Batch, setVarDay0Batch] = useState(h0Dose?.batchNumber ?? '');
    const [varStockSourceInstitutionId, setVarStockSourceInstitutionId] =
        useState(h0Dose?.stockSourceInstitutionId ?? '');
    const [sarGiven, setSarGiven] = useState(initialData?.sarGiven ?? false);
    const [sarType, setSarType] = useState<'HETEROLOG_KUDA' | 'HOMOLOG_HRIG'>(
        (initialData?.sarType as 'HETEROLOG_KUDA' | 'HOMOLOG_HRIG') ||
            'HETEROLOG_KUDA',
    );
    const [sarDose, setSarDose] = useState(initialData?.sarDose ?? '');
    const [sarSkinTestResult, setSarSkinTestResult] = useState<
        'NEGATIF' | 'POSITIF' | 'TIDAK_DILAKUKAN'
    >(
        (initialData?.sarSkinTestResult as
            'NEGATIF' | 'POSITIF' | 'TIDAK_DILAKUKAN') || 'NEGATIF',
    );
    const [rabiesCenterInstitutionId, setRabiesCenterInstitutionId] = useState(
        initialData?.rabiesCenterInstitutionId ?? '',
    );

    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const calculatedAge = useMemo(() => {
        if (!patientBirthDate || patientBirthDate > todayDateStr) return null;
        const parsed = new Date(patientBirthDate);
        if (Number.isNaN(parsed.getTime())) return null;
        return calculateAgeFromBirthDate(patientBirthDate);
    }, [patientBirthDate, todayDateStr]);
    const computedAge = calculatedAge?.years ?? null;

    const guidance = useMemo(
        () =>
            evaluateGhprClinicalGuidance({
                exposureCategory,
                isHighRiskWound,
                woundBodyAreas,
                deferralAnimalHealthyOwned,
                deferralObservable14d,
                prepStatus,
                pepStatus,
                previousExposureInterval: previousExposureInterval || null,
            }),
        [
            exposureCategory,
            isHighRiskWound,
            woundBodyAreas,
            deferralAnimalHealthyOwned,
            deferralObservable14d,
            prepStatus,
            pepStatus,
            previousExposureInterval,
        ],
    );

    const previewSlots = useMemo(() => {
        const base = varDay0Date
            ? new Date(`${varDay0Date}T08:00:00`)
            : new Date();
        return generateVarScheduleSlots(
            Number.isNaN(base.getTime()) ? new Date() : base,
            varRegimen,
            varGiven,
            varActionType,
        );
    }, [varDay0Date, varRegimen, varGiven, varActionType]);

    const checklist = useMemo(() => {
        const hasPrimaryPhone = phonePrimary.replace(/\D/g, '').length >= 9;
        const items = [
            {
                key: 'nama',
                label: 'Nama pasien lengkap',
                done: patientName.trim().length >= 2,
                sectionId: 'sec-identitas',
            },
            {
                key: 'ttl',
                label: 'Tanggal lahir & umur otomatis',
                done: Boolean(calculatedAge),
                sectionId: 'sec-identitas',
            },
            {
                key: 'hp',
                label: 'No. HP utama aktif',
                done: hasPrimaryPhone,
                sectionId: 'sec-identitas',
            },
            {
                key: 'kejadian',
                label: 'Waktu kejadian gigitan',
                done: Boolean(incidentAt),
                sectionId: 'sec-kejadian',
            },
            {
                key: 'domisili',
                label: 'Alamat & wilayah domisili',
                done:
                    patientAddress.trim().length >= 3 &&
                    provinsi.trim().length > 0 &&
                    kota.trim().length > 0 &&
                    kecamatan.trim().length > 0 &&
                    kelurahan.trim().length > 0,
                sectionId: 'sec-kejadian',
            },
        ];
        const completed = items.filter((i) => i.done).length;
        return {
            items,
            pct: Math.round((completed / items.length) * 100),
        };
    }, [
        patientName,
        calculatedAge,
        phonePrimary,
        incidentAt,
        patientAddress,
        provinsi,
        kota,
        kecamatan,
        kelurahan,
    ]);

    const steps = useMemo(
        () => [
            {
                id: 'sec-identitas',
                num: 1,
                label: 'Identitas & Kontak',
                done:
                    patientName.trim().length >= 2 &&
                    Boolean(calculatedAge) &&
                    phonePrimary.replace(/\D/g, '').length >= 9,
            },
            {
                id: 'sec-kejadian',
                num: 2,
                label: 'Kejadian & Alamat',
                done:
                    Boolean(incidentAt) &&
                    patientAddress.trim().length >= 3 &&
                    provinsi.trim().length > 0 &&
                    kota.trim().length > 0 &&
                    kecamatan.trim().length > 0 &&
                    kelurahan.trim().length > 0,
            },
            {
                id: 'sec-hewan',
                num: 3,
                label: 'Hewan & Pajanan',
                done: Boolean(animalType && exposureCategory),
            },
            {
                id: 'sec-tatalaksana',
                num: 4,
                label: 'Tatalaksana VAR & SAR',
                done: !varGiven || Boolean(varDay0Date),
            },
        ],
        [
            patientName,
            calculatedAge,
            phonePrimary,
            incidentAt,
            patientAddress,
            provinsi,
            kota,
            kecamatan,
            kelurahan,
            animalType,
            exposureCategory,
            varGiven,
            varDay0Date,
        ],
    );

    function toggleAnatomyTag(tag: string) {
        const next = woundBodyAreas.includes(tag)
            ? woundBodyAreas.filter((t) => t !== tag)
            : [...woundBodyAreas, tag];
        setWoundBodyAreas(next);
        if (isAnatomyHighRisk(next)) {
            setIsHighRiskWound(true);
            if (exposureCategory === 'KATEGORI_1') {
                setExposureCategory('KATEGORI_3');
            }
        }
    }

    const lockInCityDomicile = !isOutsideCity && kelurahanOptions.length > 0;

    function handleLocalKelurahanChange(id: string) {
        setSelectedKelId(id);
        if (!id) {
            setKelurahan('');
            setKecamatan('');
            if (fieldErrors.kelurahan) {
                validateSingleField('kelurahan', { kelurahan: '' });
            }
            if (fieldErrors.kecamatan) {
                validateSingleField('kecamatan', { kecamatan: '' });
            }
            return;
        }
        const found = kelurahanOptions.find((k) => k.id === id);
        if (found) {
            setKelurahan(found.name);
            setKecamatan(found.kecamatan);
            setKota(found.kota);
            setProvinsi(found.provinsi);
            const nextOverrides = {
                kelurahan: found.name,
                kecamatan: found.kecamatan,
                kota: found.kota,
                provinsi: found.provinsi,
            };
            validateSingleField('kelurahan', nextOverrides);
            validateSingleField('kecamatan', nextOverrides);
            validateSingleField('kota', nextOverrides);
            validateSingleField('provinsi', nextOverrides);
        }
    }

    type FormOverrides = Partial<{
        patientName: string;
        patientNik: string;
        patientBirthDate: string;
        patientAge: number | undefined;
        phonePrimary: string;
        phoneSecondary: string;
        patientAddress: string;
        provinsi: string;
        kota: string;
        kecamatan: string;
        kelurahan: string;
        incidentSameAsDomicile: boolean;
        incidentAddress: string;
        treatmentDate: string;
        incidentAt: string;
        animalType: GhprAnimalType;
        animalTypeOther: string;
    }>;

    function buildPayload(mode: 'DRAFT' | 'SUBMIT', overrides?: FormOverrides) {
        const dob = overrides?.patientBirthDate ?? patientBirthDate;
        const dobAge =
            dob && dob <= todayDateStr && !Number.isNaN(new Date(dob).getTime())
                ? calculateAgeFromBirthDate(dob).years
                : undefined;
        const sameAsDom =
            overrides?.incidentSameAsDomicile ?? incidentSameAsDomicile;
        const domAddr = overrides?.patientAddress ?? patientAddress;
        const incAddr = overrides?.incidentAddress ?? incidentAddress;

        return {
            submitMode: mode,
            sourceType,
            sourceInstitutionId: sourceInstitutionId || undefined,
            sourceFacilityName: sourceFacilityName.trim() || undefined,
            patientName: overrides?.patientName ?? patientName,
            patientNik: overrides?.patientNik ?? patientNik,
            patientBirthPlace,
            patientBirthDate: dob,
            patientAge:
                overrides && 'patientAge' in overrides
                    ? overrides.patientAge
                    : dobAge,
            patientGender,
            patientOccupation,
            phonePrimary: overrides?.phonePrimary ?? phonePrimary,
            phoneSecondary: overrides?.phoneSecondary ?? phoneSecondary,
            patientAddress: domAddr,
            provinsi: overrides?.provinsi ?? provinsi,
            kota: overrides?.kota ?? kota,
            kecamatan: overrides?.kecamatan ?? kecamatan,
            kelurahan: overrides?.kelurahan ?? kelurahan,
            rt: undefined,
            rw: undefined,
            latitude: latitude.trim() || undefined,
            longitude: longitude.trim() || undefined,
            incidentSameAsDomicile: sameAsDom,
            incidentAddress: sameAsDom ? domAddr : incAddr,
            treatmentDate:
                overrides?.treatmentDate ?? (treatmentDate || undefined),
            incidentAt: overrides?.incidentAt ?? incidentAt,
            chronology,
            hasProvocation,
            animalType: overrides?.animalType ?? animalType,
            animalTypeOther: overrides?.animalTypeOther ?? animalTypeOther,
            animalOwnership,
            animalConditionAtIncident,
            animalVaccinatedLastYear,
            exposureCategory,
            isHighRiskWound,
            woundBodyAreas,
            woundAreaSpecific,
            woundType,
            deferralAnimalHealthyOwned,
            deferralObservable14d,
            prepStatus,
            pepStatus,
            previousExposureInterval: previousExposureInterval || undefined,
            woundWashTiming,
            woundWashWithSoap15m,
            woundAntisepticGiven,
            varGiven,
            varActionType: varGiven ? varActionType : undefined,
            varInitialDay: varGiven ? Number(varInitialDay || 0) : undefined,
            varRegimen: varGiven ? varRegimen : 'NONE',
            varRoute: varGiven ? varRoute : undefined,
            varDay0Date: varGiven ? varDay0Date : undefined,
            varDay0Brand: varGiven ? varDay0Brand : undefined,
            varDay0Batch: varGiven ? varDay0Batch : undefined,
            varStockSourceInstitutionId: varGiven
                ? varStockSourceInstitutionId || undefined
                : undefined,
            sarGiven,
            sarType: sarGiven ? sarType : undefined,
            sarDose: sarGiven ? sarDose : undefined,
            sarSkinTestResult: sarGiven ? sarSkinTestResult : undefined,
            rabiesCenterInstitutionId: rabiesCenterInstitutionId || undefined,
        };
    }

    function extractZodErrors(
        issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
    ): Record<string, string> {
        const errors: Record<string, string> = {};
        for (const issue of issues) {
            const key = String(issue.path[0] ?? 'form');
            if (!errors[key]) {
                errors[key] = issue.message;
            }
        }
        return errors;
    }

    function validateSingleField(fieldName: string, overrides?: FormOverrides) {
        const res = createGhprReportSchema.safeParse(
            buildPayload('SUBMIT', overrides),
        );
        if (res.success) {
            setFieldErrors((prev) => {
                if (!(fieldName in prev)) return prev;
                const next = { ...prev };
                delete next[fieldName];
                return next;
            });
            return;
        }
        const fieldIssue = res.error.issues.find(
            (issue) => String(issue.path[0] ?? '') === fieldName,
        );
        setFieldErrors((prev) => {
            if (!fieldIssue) {
                if (!(fieldName in prev)) return prev;
                const next = { ...prev };
                delete next[fieldName];
                return next;
            }
            if (prev[fieldName] === fieldIssue.message) return prev;
            return { ...prev, [fieldName]: fieldIssue.message };
        });
    }

    const FIELD_SECTION_MAP: Record<string, string> = {
        sourceType: 'sec-sumber',
        sourceInstitutionId: 'sec-sumber',
        sourceFacilityName: 'sec-sumber',
        patientName: 'sec-identitas',
        patientNik: 'sec-identitas',
        patientBirthDate: 'sec-identitas',
        patientAge: 'sec-identitas',
        patientGender: 'sec-identitas',
        phonePrimary: 'sec-identitas',
        phoneSecondary: 'sec-identitas',
        treatmentDate: 'sec-kejadian',
        incidentAt: 'sec-kejadian',
        provinsi: 'sec-kejadian',
        kota: 'sec-kejadian',
        kecamatan: 'sec-kejadian',
        kelurahan: 'sec-kejadian',
        patientAddress: 'sec-kejadian',
        incidentAddress: 'sec-kejadian',
        animalType: 'sec-hewan',
        animalTypeOther: 'sec-hewan',
        exposureCategory: 'sec-hewan',
    };

    function submit(submitMode: 'DRAFT' | 'SUBMIT') {
        if (
            submitMode === 'SUBMIT' &&
            !isHospitalActor &&
            sourceType === 'RS' &&
            !sourceInstitutionId &&
            !sourceFacilityName.trim()
        ) {
            setFieldErrors({
                sourceFacilityName:
                    'Pilih Rumah Sakit penemu atau ketik nama Rumah Sakit sumber.',
            });
            toast.error('Mohon pilih Faskes Penemu / Rumah Sakit sumber.');
            scrollToSection('sec-sumber');
            return;
        }

        const payload = buildPayload(submitMode);
        const parsed = createGhprReportSchema.safeParse(payload);
        if (!parsed.success) {
            const errors = extractZodErrors(parsed.error.issues);
            setFieldErrors(errors);
            toast.error(
                `Ada ${Object.keys(errors).length} kolom yang belum valid. Mohon periksa isian bertanda merah.`,
            );
            const firstKey = Object.keys(errors)[0];
            const sectionId = firstKey
                ? FIELD_SECTION_MAP[firstKey]
                : undefined;
            if (sectionId) {
                scrollToSection(sectionId);
            }
            return;
        }

        setFieldErrors({});
        startTransition(async () => {
            const res =
                isEditMode && reportId
                    ? await updateGhprReportAction(reportId, parsed.data)
                    : await createGhprReportAction(parsed.data);
            if (!res.ok) {
                if (
                    'fieldErrors' in res &&
                    res.fieldErrors &&
                    typeof res.fieldErrors === 'object'
                ) {
                    setFieldErrors(res.fieldErrors as Record<string, string>);
                }
                toast.error(res.error);
                return;
            }
            if (isEditMode) {
                toast.success(
                    res.stockNote
                        ? `Laporan GHPR ${res.reportNumber} diperbarui. ${res.stockNote}`
                        : `Laporan GHPR ${res.reportNumber} diperbarui.`,
                );
            } else {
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
                                    ? { ...x, status: 'uploading', progress: 5 }
                                    : x,
                            ),
                        );
                        const uploadRes = await uploadStagedAttachment(
                            item.file,
                            { ghprReportId: res.id },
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
                        `Laporan GHPR ${res.reportNumber} tersimpan, namun ${failedUploads} lampiran gagal diunggah. Anda bisa mengunggah ulang dari halaman detail laporan.`,
                    );
                } else {
                    const baseMsg =
                        submitMode === 'DRAFT'
                            ? `Draf ${res.reportNumber} disimpan.`
                            : `Laporan GHPR ${res.reportNumber} berhasil dikirim.`;
                    toast.success(
                        res.stockNote ? `${baseMsg} ${res.stockNote}` : baseMsg,
                    );
                }
            }
            router.push(`/ghpr/${res.id}`);
            router.refresh();
        });
    }

    const effectiveFacilityLabel = useMemo(() => {
        if (isHospitalActor) return actorInstitutionName;
        if (sourceType === 'RS') {
            const found = hospitalOptions.find(
                (h) => h.id === sourceInstitutionId,
            );
            return (
                found?.name || sourceFacilityName.trim() || 'Rumah Sakit Penemu'
            );
        }
        if (sourceType === 'PUSKESMAS_POLI') {
            if (isCityActor) {
                const found = puskesmasOptions.find(
                    (p) => p.id === sourceInstitutionId,
                );
                return found?.name || actorInstitutionName;
            }
            return actorInstitutionName;
        }
        return actorInstitutionName;
    }, [
        isHospitalActor,
        isCityActor,
        actorInstitutionName,
        sourceType,
        sourceInstitutionId,
        sourceFacilityName,
        hospitalOptions,
        puskesmasOptions,
    ]);

    const scheduledSlots = previewSlots.filter(
        (s) => s.status === 'SCHEDULED' && s.scheduledDate,
    );

    const advancedSummary = [
        prepStatus === 'PERNAH' ? 'PrEP: Pernah' : 'PrEP: Belum',
        pepStatus === 'BELUM_PERNAH'
            ? 'PEP: Belum'
            : pepStatus === 'PERNAH_LENGKAP'
              ? 'PEP: Lengkap'
              : 'PEP: 2 dosis',
        deferralAnimalHealthyOwned || deferralObservable14d
            ? 'Penundaan VAR dicentang'
            : 'Tanpa penundaan VAR',
    ].join(' · ');

    return (
        <div className="space-y-5 pb-16 sm:pb-6">
            <InputErrorBanner
                module="GHPR"
                entityId={initialData?.id}
                kelurahanOptions={kelurahanOptions}
                values={{
                    patientNik,
                    patientName,
                    patientGender,
                    patientBirthDate,
                    incidentAt,
                    treatmentDate,
                    varGiven,
                    varRegimen,
                    sarGiven,
                    sarType,
                    sarDose,
                    exposureCategory,
                    animalType,
                    animalTypeOther,
                    kelurahan,
                    kecamatan,
                    kota,
                    latitude,
                    longitude,
                }}
            />
            <SmartTriageBanner
                module="GHPR"
                excludeReportId={initialData?.id}
                values={{
                    patientNik,
                    patientName,
                    kelurahan,
                    incidentAt,
                    exposureCategory,
                    isHighRiskWound,
                    varGiven,
                    sarGiven,
                    latitude,
                    longitude,
                }}
            />
            {/* Step Navigator */}
            <nav
                aria-label="Navigasi bagian formulir GHPR"
                className="grid grid-cols-2 gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-2xs sm:grid-cols-4"
            >
                {steps.map((s) => (
                    <button
                        key={s.id}
                        type="button"
                        onClick={() => scrollToSection(s.id)}
                        className={cn(
                            'flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors',
                            s.done
                                ? 'bg-[var(--pill-positive-bg)]/55 text-foreground hover:bg-[var(--pill-positive-bg)]'
                                : 'bg-[var(--ground)]/60 text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                        )}
                    >
                        <span
                            className={cn(
                                'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums',
                                s.done
                                    ? 'bg-[var(--positive)] text-white'
                                    : 'border border-[var(--border)] bg-[var(--surface)] text-foreground',
                            )}
                        >
                            {s.done ? '✓' : s.num}
                        </span>
                        <span className="truncate text-[12px] font-medium">
                            {s.label}
                        </span>
                    </button>
                ))}
            </nav>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
                {/* Kolom Kiri: Sumber + 4 Panel Terstruktur */}
                <div className="min-w-0 space-y-5">
                    {/* Panel 0: Faskes Penemu / Sumber Pelaporan Kasus */}
                    <Panel
                        id="sec-sumber"
                        padded
                        title={
                            <SectionHeading
                                icon={
                                    <Building2 className="size-4" aria-hidden />
                                }
                                title="Sumber Pelaporan Kasus (Faskes Penemu)"
                            />
                        }
                        subtitle="Identitas fasilitas kesehatan penemu pertama kasus GHPR."
                        aside={
                            <span className="rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                                Peran: {actorRole}
                            </span>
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
                                                {actorInstitutionName}
                                            </p>
                                            <span className="rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                                Faskes Rumah Sakit
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Sumber pelaporan otomatis sesuai
                                            akun Rumah Sakit Anda; kasus
                                            diteruskan ke Puskesmas domisili dan
                                            Rabies Center.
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
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSourceType('PUSKESMAS_POLI');
                                            setHospitalSelectValue('');
                                            setSourceInstitutionId('');
                                            setSourceFacilityName('');
                                            setFieldErrors((prev) => {
                                                const next = { ...prev };
                                                delete next.sourceFacilityName;
                                                return next;
                                            });
                                        }}
                                        className={cn(
                                            'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                                            sourceType === 'PUSKESMAS_POLI'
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
                                                {sourceType ===
                                                    'PUSKESMAS_POLI' && (
                                                    <span className="rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                                                        Aktif
                                                    </span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                {isCityActor
                                                    ? 'Catat sebagai temuan langsung dari Puskesmas.'
                                                    : `Temuan langsung ${actorInstitutionName}.`}
                                            </p>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSourceType('RS');
                                            if (
                                                !hospitalSelectValue &&
                                                hospitalOptions.length === 0
                                            ) {
                                                setHospitalSelectValue(
                                                    'MANUAL',
                                                );
                                            }
                                        }}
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
                                            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                Sumber Rumah Sakit (RS)
                                                {sourceType === 'RS' && (
                                                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                                        Aktif
                                                    </span>
                                                )}
                                            </p>
                                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                                Kasus ditemukan di RS terdaftar
                                                atau input nama RS manual.
                                            </p>
                                        </div>
                                    </button>
                                </div>

                                {sourceType === 'RS' && (
                                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {hospitalOptions.length > 0 && (
                                            <FormField
                                                label="Pilih Rumah Sakit Penemu"
                                                htmlFor="ghpr-source-rs"
                                                required
                                                error={
                                                    hospitalSelectValue !==
                                                    'MANUAL'
                                                        ? fieldErrors.sourceFacilityName
                                                        : undefined
                                                }
                                            >
                                                <select
                                                    id="ghpr-source-rs"
                                                    value={hospitalSelectValue}
                                                    onChange={(e) => {
                                                        const val =
                                                            e.target.value;
                                                        setHospitalSelectValue(
                                                            val,
                                                        );
                                                        if (
                                                            !val ||
                                                            val === 'MANUAL'
                                                        ) {
                                                            setSourceInstitutionId(
                                                                '',
                                                            );
                                                            if (
                                                                val === 'MANUAL'
                                                            ) {
                                                                setSourceFacilityName(
                                                                    '',
                                                                );
                                                            }
                                                        } else {
                                                            const chosen =
                                                                hospitalOptions.find(
                                                                    (h) =>
                                                                        h.id ===
                                                                        val,
                                                                );
                                                            setSourceInstitutionId(
                                                                val,
                                                            );
                                                            setSourceFacilityName(
                                                                chosen?.name ??
                                                                    '',
                                                            );
                                                            setFieldErrors(
                                                                (prev) => {
                                                                    const next =
                                                                        {
                                                                            ...prev,
                                                                        };
                                                                    delete next.sourceFacilityName;
                                                                    return next;
                                                                },
                                                            );
                                                        }
                                                    }}
                                                    className={SELECT_CLS}
                                                >
                                                    <option value="">
                                                        Pilih Rumah Sakit
                                                        penemu…
                                                    </option>
                                                    {hospitalOptions.map(
                                                        (h) => (
                                                            <option
                                                                key={h.id}
                                                                value={h.id}
                                                            >
                                                                {h.name}
                                                                {h.city
                                                                    ? ` · ${h.city}`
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
                                            </FormField>
                                        )}

                                        {(hospitalSelectValue === 'MANUAL' ||
                                            hospitalOptions.length === 0) && (
                                            <FormField
                                                label="Nama Rumah Sakit / Faskes Penemu (Manual)"
                                                htmlFor="ghpr-source-manual"
                                                required
                                                error={
                                                    fieldErrors.sourceFacilityName
                                                }
                                            >
                                                <Input
                                                    id="ghpr-source-manual"
                                                    value={sourceFacilityName}
                                                    onChange={(e) => {
                                                        setSourceInstitutionId(
                                                            '',
                                                        );
                                                        setSourceFacilityName(
                                                            e.target.value,
                                                        );
                                                        if (
                                                            e.target.value.trim()
                                                        ) {
                                                            setFieldErrors(
                                                                (prev) => {
                                                                    const next =
                                                                        {
                                                                            ...prev,
                                                                        };
                                                                    delete next.sourceFacilityName;
                                                                    return next;
                                                                },
                                                            );
                                                        }
                                                    }}
                                                    placeholder="Contoh: RSUD Waled / Klinik Mitra Sehat"
                                                />
                                            </FormField>
                                        )}
                                    </div>
                                )}

                                {isCityActor &&
                                    sourceType === 'PUSKESMAS_POLI' &&
                                    puskesmasOptions.length > 0 && (
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                            <FormField
                                                label="Puskesmas Penemu (Opsional)"
                                                htmlFor="ghpr-source-pkm"
                                            >
                                                <select
                                                    id="ghpr-source-pkm"
                                                    value={sourceInstitutionId}
                                                    onChange={(e) => {
                                                        const val =
                                                            e.target.value;
                                                        setSourceInstitutionId(
                                                            val,
                                                        );
                                                        const chosen =
                                                            puskesmasOptions.find(
                                                                (p) =>
                                                                    p.id ===
                                                                    val,
                                                            );
                                                        setSourceFacilityName(
                                                            chosen?.name ?? '',
                                                        );
                                                    }}
                                                    className={SELECT_CLS}
                                                >
                                                    <option value="">
                                                        Gunakan{' '}
                                                        {actorInstitutionName}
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
                                            </FormField>
                                        </div>
                                    )}
                            </div>
                        )}
                    </Panel>

                    {/* Panel 1: Identitas & Kontak */}
                    <Panel
                        id="sec-identitas"
                        padded
                        title={
                            <SectionHeading
                                icon={<User className="size-4" aria-hidden />}
                                title="1. Identitas & Kontak Pasien"
                            />
                        }
                        subtitle="Identitas pasien sesuai KTP/KIA dan kontak aktif."
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    label="Nama Lengkap Pasien"
                                    htmlFor="ghpr-name"
                                    required
                                    error={fieldErrors.patientName}
                                >
                                    <Input
                                        id="ghpr-name"
                                        value={patientName}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setPatientName(val);
                                            if (fieldErrors.patientName) {
                                                validateSingleField(
                                                    'patientName',
                                                    {
                                                        patientName: val,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('patientName')
                                        }
                                        aria-invalid={
                                            Boolean(fieldErrors.patientName) ||
                                            undefined
                                        }
                                        placeholder="Nama lengkap sesuai KTP/KIA"
                                    />
                                </FormField>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label
                                            htmlFor="ghpr-nik"
                                            className="text-[12.5px] font-medium"
                                        >
                                            NIK (Opsional)
                                        </Label>
                                        <span
                                            className={cn(
                                                'font-mono text-[11.5px] tabular-nums',
                                                patientNik.replace(/\D/g, '')
                                                    .length === 16
                                                    ? 'font-semibold text-[var(--positive)]'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            {patientNik.replace(/\D/g, '')
                                                .length > 0
                                                ? `${patientNik.replace(/\D/g, '').length}/16 digit`
                                                : 'Boleh dikosongkan'}
                                        </span>
                                    </div>
                                    <PatternFormat
                                        id="ghpr-nik"
                                        value={patientNik}
                                        onValueChange={(val) => {
                                            const clean = val.value;
                                            setPatientNik(clean);
                                            if (fieldErrors.patientNik) {
                                                validateSingleField(
                                                    'patientNik',
                                                    {
                                                        patientNik: clean,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('patientNik')
                                        }
                                        format="#### #### #### ####"
                                        inputMode="numeric"
                                        aria-invalid={
                                            Boolean(fieldErrors.patientNik) ||
                                            undefined
                                        }
                                        placeholder="3274 0123 4567 8901 (opsional)"
                                        className={cn(
                                            'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-[13.5px] text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                            fieldErrors.patientNik &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    />
                                    {fieldErrors.patientNik && (
                                        <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                            {fieldErrors.patientNik}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField label="Jenis Kelamin" required>
                                    <div className="grid grid-cols-2 gap-2">
                                        <TogglePill
                                            active={patientGender === 'L'}
                                            onClick={() =>
                                                setPatientGender('L')
                                            }
                                            className="w-full"
                                        >
                                            Laki-laki (L)
                                        </TogglePill>
                                        <TogglePill
                                            active={patientGender === 'P'}
                                            onClick={() =>
                                                setPatientGender('P')
                                            }
                                            className="w-full"
                                        >
                                            Perempuan (P)
                                        </TogglePill>
                                    </div>
                                </FormField>
                                <FormField
                                    label="Pekerjaan (Opsional)"
                                    htmlFor="ghpr-job"
                                >
                                    <Input
                                        id="ghpr-job"
                                        value={patientOccupation}
                                        onChange={(e) =>
                                            setPatientOccupation(e.target.value)
                                        }
                                        placeholder="Pelajar / Wiraswasta / dll"
                                    />
                                </FormField>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <FormField
                                    label="Tempat Lahir"
                                    htmlFor="ghpr-bplace"
                                >
                                    <Input
                                        id="ghpr-bplace"
                                        value={patientBirthPlace}
                                        onChange={(e) =>
                                            setPatientBirthPlace(e.target.value)
                                        }
                                        placeholder="Kota/Kabupaten lahir"
                                    />
                                </FormField>
                                <FormField
                                    label="Tanggal Lahir"
                                    htmlFor="ghpr-bdate"
                                    required
                                    error={fieldErrors.patientBirthDate}
                                >
                                    <Input
                                        id="ghpr-bdate"
                                        type="date"
                                        max={todayDateStr}
                                        value={patientBirthDate}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setPatientBirthDate(val);
                                            validateSingleField(
                                                'patientBirthDate',
                                                {
                                                    patientBirthDate: val,
                                                },
                                            );
                                        }}
                                        onBlur={() =>
                                            validateSingleField(
                                                'patientBirthDate',
                                            )
                                        }
                                        aria-invalid={
                                            Boolean(
                                                fieldErrors.patientBirthDate,
                                            ) || undefined
                                        }
                                    />
                                </FormField>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label
                                            htmlFor="ghpr-age"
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
                                            id="ghpr-age"
                                            disabled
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
                                    {calculatedAge !== null && (
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Kelompok Kemenkes:{' '}
                                            <strong className="text-foreground">
                                                {calculatedAge.years < 15
                                                    ? '< 15 Tahun'
                                                    : '≥ 15 Tahun'}
                                            </strong>
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    label="No. HP 1 (Pasien / Utama)"
                                    htmlFor="ghpr-hp1"
                                    required
                                    error={fieldErrors.phonePrimary}
                                >
                                    <Input
                                        id="ghpr-hp1"
                                        value={phonePrimary}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setPhonePrimary(val);
                                            if (fieldErrors.phonePrimary) {
                                                validateSingleField(
                                                    'phonePrimary',
                                                    {
                                                        phonePrimary: val,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('phonePrimary')
                                        }
                                        aria-invalid={
                                            Boolean(fieldErrors.phonePrimary) ||
                                            undefined
                                        }
                                        inputMode="tel"
                                        placeholder="08xxxxxxxxxx"
                                    />
                                </FormField>
                                <FormField
                                    label="No. HP 2 (Keluarga / Cadangan, Opsional)"
                                    htmlFor="ghpr-hp2"
                                    error={fieldErrors.phoneSecondary}
                                >
                                    <Input
                                        id="ghpr-hp2"
                                        value={phoneSecondary}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setPhoneSecondary(val);
                                            if (fieldErrors.phoneSecondary) {
                                                validateSingleField(
                                                    'phoneSecondary',
                                                    {
                                                        phoneSecondary: val,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField(
                                                'phoneSecondary',
                                            )
                                        }
                                        aria-invalid={
                                            Boolean(
                                                fieldErrors.phoneSecondary,
                                            ) || undefined
                                        }
                                        inputMode="tel"
                                        placeholder="08xxxxxxxxxx"
                                    />
                                </FormField>
                            </div>
                        </div>
                    </Panel>

                    {/* Panel 2: Kejadian & Alamat Domisili */}
                    <Panel
                        id="sec-kejadian"
                        padded
                        title={
                            <SectionHeading
                                icon={<MapPin className="size-4" aria-hidden />}
                                title="2. Kejadian & Alamat Domisili"
                            />
                        }
                        subtitle="Kelurahan domisili menentukan auto-assign ke Puskesmas setempat."
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    label="Tanggal Berobat"
                                    htmlFor="ghpr-treatment-date"
                                    error={fieldErrors.treatmentDate}
                                >
                                    <Input
                                        id="ghpr-treatment-date"
                                        type="date"
                                        max={todayDateStr}
                                        value={treatmentDate}
                                        aria-invalid={Boolean(
                                            fieldErrors.treatmentDate,
                                        )}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setTreatmentDate(val);
                                            validateSingleField(
                                                'treatmentDate',
                                                {
                                                    treatmentDate: val,
                                                },
                                            );
                                        }}
                                        onBlur={() =>
                                            validateSingleField('treatmentDate')
                                        }
                                    />
                                </FormField>
                                <FormField
                                    label="Tanggal & Jam Kejadian"
                                    htmlFor="ghpr-incident-at"
                                    required
                                    error={fieldErrors.incidentAt}
                                >
                                    <Input
                                        id="ghpr-incident-at"
                                        type="datetime-local"
                                        value={incidentAt}
                                        onChange={(e) =>
                                            setIncidentAt(e.target.value)
                                        }
                                    />
                                </FormField>
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField label="Cakupan Wilayah Domisili">
                                    <div className="grid grid-cols-2 gap-2">
                                        <TogglePill
                                            active={!isOutsideCity}
                                            onClick={() => {
                                                if (!isOutsideCity) return;
                                                const nextKota =
                                                    actorInstitutionCity ||
                                                    'Kota Cirebon';
                                                setIsOutsideCity(false);
                                                setSelectedKelId('');
                                                setKelurahan('');
                                                setKecamatan('');
                                                setKota(nextKota);
                                                setProvinsi('Jawa Barat');
                                                setFieldErrors((prev) => {
                                                    const next = { ...prev };
                                                    delete next.provinsi;
                                                    delete next.kota;
                                                    return next;
                                                });
                                            }}
                                            className="w-full truncate"
                                        >
                                            Dalam {actorInstitutionCity}
                                        </TogglePill>
                                        <TogglePill
                                            active={isOutsideCity}
                                            onClick={() => {
                                                if (isOutsideCity) return;
                                                setIsOutsideCity(true);
                                                setSelectedKelId('');
                                                setKelurahan('');
                                                setKecamatan('');
                                                setKota('');
                                                setProvinsi('');
                                            }}
                                            className="w-full truncate"
                                        >
                                            Luar Wilayah
                                        </TogglePill>
                                    </div>
                                </FormField>
                            </div>

                            {!isOutsideCity ? (
                                <div className="space-y-4">
                                    {kelurahanOptions.length > 0 && (
                                        <FormField
                                            label={`Pilih Kelurahan Terdaftar (${actorInstitutionCity})`}
                                            htmlFor="ghpr-kel-preset"
                                            required
                                            hint="Kelurahan, Kecamatan, Kota, dan Provinsi terisi otomatis sesuai pilihan kelurahan."
                                        >
                                            <select
                                                id="ghpr-kel-preset"
                                                value={selectedKelId}
                                                onChange={(e) =>
                                                    handleLocalKelurahanChange(
                                                        e.target.value,
                                                    )
                                                }
                                                className={cn(
                                                    SELECT_CLS,
                                                    lockInCityDomicile &&
                                                        (fieldErrors.kelurahan ||
                                                            fieldErrors.kecamatan) &&
                                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                )}
                                            >
                                                <option value="">
                                                    — Pilih kelurahan terdaftar
                                                    ({actorInstitutionCity}) —
                                                </option>
                                                {kelurahanOptions.map((k) => (
                                                    <option
                                                        key={k.id}
                                                        value={k.id}
                                                    >
                                                        {k.name} — Kec.{' '}
                                                        {k.kecamatan}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>
                                    )}

                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <FormField
                                            label="Kelurahan / Desa Domisili"
                                            htmlFor="ghpr-kel-input"
                                            required
                                            error={fieldErrors.kelurahan}
                                        >
                                            <Input
                                                id="ghpr-kel-input"
                                                value={kelurahan}
                                                readOnly={lockInCityDomicile}
                                                tabIndex={
                                                    lockInCityDomicile
                                                        ? -1
                                                        : undefined
                                                }
                                                aria-readonly={
                                                    lockInCityDomicile ||
                                                    undefined
                                                }
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setKelurahan(val);
                                                    const matched =
                                                        kelurahanOptions.find(
                                                            (k) =>
                                                                k.name.toLowerCase() ===
                                                                val
                                                                    .trim()
                                                                    .toLowerCase(),
                                                        );
                                                    setSelectedKelId(
                                                        matched?.id ?? '',
                                                    );
                                                    if (matched) {
                                                        setKecamatan(
                                                            matched.kecamatan,
                                                        );
                                                        setKota(matched.kota);
                                                        setProvinsi(
                                                            matched.provinsi,
                                                        );
                                                    }
                                                    if (fieldErrors.kelurahan) {
                                                        validateSingleField(
                                                            'kelurahan',
                                                            {
                                                                kelurahan: val,
                                                            },
                                                        );
                                                    }
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'kelurahan',
                                                    )
                                                }
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.kelurahan,
                                                    ) || undefined
                                                }
                                                placeholder={
                                                    lockInCityDomicile
                                                        ? 'Otomatis dari pilihan kelurahan'
                                                        : 'Ketik nama kelurahan / desa'
                                                }
                                                className={
                                                    lockInCityDomicile
                                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                                        : undefined
                                                }
                                            />
                                        </FormField>
                                        <FormField
                                            label="Kecamatan Domisili"
                                            htmlFor="ghpr-kec"
                                            required
                                            error={fieldErrors.kecamatan}
                                        >
                                            <Input
                                                id="ghpr-kec"
                                                value={kecamatan}
                                                readOnly={lockInCityDomicile}
                                                tabIndex={
                                                    lockInCityDomicile
                                                        ? -1
                                                        : undefined
                                                }
                                                aria-readonly={
                                                    lockInCityDomicile ||
                                                    undefined
                                                }
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setKecamatan(val);
                                                    if (fieldErrors.kecamatan) {
                                                        validateSingleField(
                                                            'kecamatan',
                                                            {
                                                                kecamatan: val,
                                                            },
                                                        );
                                                    }
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'kecamatan',
                                                    )
                                                }
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.kecamatan,
                                                    ) || undefined
                                                }
                                                placeholder={
                                                    lockInCityDomicile
                                                        ? 'Otomatis dari pilihan kelurahan'
                                                        : 'Ketik nama kecamatan'
                                                }
                                                className={
                                                    lockInCityDomicile
                                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                                        : undefined
                                                }
                                            />
                                        </FormField>
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <FormField
                                            label="Kota / Kabupaten"
                                            htmlFor="ghpr-kota"
                                            required
                                            error={fieldErrors.kota}
                                        >
                                            <Input
                                                id="ghpr-kota"
                                                value={kota}
                                                readOnly
                                                tabIndex={-1}
                                                aria-readonly={true}
                                                className="pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75"
                                            />
                                        </FormField>
                                        <FormField
                                            label="Provinsi"
                                            htmlFor="ghpr-prov"
                                            required
                                            error={fieldErrors.provinsi}
                                        >
                                            <Input
                                                id="ghpr-prov"
                                                value={provinsi}
                                                readOnly
                                                tabIndex={-1}
                                                aria-readonly={true}
                                                className="pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75"
                                            />
                                        </FormField>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--raised)]/30 p-3">
                                    {isEditMode &&
                                        (kelurahan ||
                                            kecamatan ||
                                            kota ||
                                            provinsi) && (
                                            <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[12px] text-muted-foreground">
                                                Wilayah tersimpan:{' '}
                                                <strong className="text-foreground">
                                                    {[
                                                        kelurahan,
                                                        kecamatan
                                                            ? `Kec. ${kecamatan}`
                                                            : '',
                                                        kota,
                                                        provinsi,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(', ')}
                                                </strong>
                                            </div>
                                        )}
                                    <WilayahCascadingSelect
                                        key="outside-city-select"
                                        maxLevel="kota"
                                        required
                                        initialSelection={{ provinsi, kota }}
                                        provinsiError={fieldErrors.provinsi}
                                        kotaError={fieldErrors.kota}
                                        onSelect={(sel) => {
                                            const nextProv = sel.provinsi ?? '';
                                            const nextKota = sel.kota ?? '';
                                            setProvinsi(nextProv);
                                            setKota(nextKota);
                                            if (
                                                fieldErrors.provinsi ||
                                                nextProv
                                            ) {
                                                validateSingleField(
                                                    'provinsi',
                                                    {
                                                        provinsi: nextProv,
                                                        kota: nextKota,
                                                    },
                                                );
                                            }
                                            if (fieldErrors.kota || nextKota) {
                                                validateSingleField('kota', {
                                                    provinsi: nextProv,
                                                    kota: nextKota,
                                                });
                                            }
                                        }}
                                    />
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <FormField
                                            label="Kecamatan Domisili"
                                            htmlFor="ghpr-kec"
                                            required
                                            error={fieldErrors.kecamatan}
                                        >
                                            <Input
                                                id="ghpr-kec"
                                                value={kecamatan}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setKecamatan(val);
                                                    if (fieldErrors.kecamatan) {
                                                        validateSingleField(
                                                            'kecamatan',
                                                            {
                                                                kecamatan: val,
                                                            },
                                                        );
                                                    }
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'kecamatan',
                                                    )
                                                }
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.kecamatan,
                                                    ) || undefined
                                                }
                                                placeholder="Ketik nama kecamatan (cth: Sumber / Kedawung)"
                                            />
                                        </FormField>
                                        <FormField
                                            label="Kelurahan / Desa Domisili"
                                            htmlFor="ghpr-kel-input"
                                            required
                                            error={fieldErrors.kelurahan}
                                        >
                                            <Input
                                                id="ghpr-kel-input"
                                                value={kelurahan}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setKelurahan(val);
                                                    if (fieldErrors.kelurahan) {
                                                        validateSingleField(
                                                            'kelurahan',
                                                            {
                                                                kelurahan: val,
                                                            },
                                                        );
                                                    }
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'kelurahan',
                                                    )
                                                }
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.kelurahan,
                                                    ) || undefined
                                                }
                                                placeholder="Ketik nama kelurahan / desa"
                                            />
                                        </FormField>
                                    </div>
                                </div>
                            )}

                            <div>
                                <FormField
                                    label="Alamat Jalan / Gang / No. Rumah Domisili"
                                    htmlFor="ghpr-addr"
                                    required
                                    error={fieldErrors.patientAddress}
                                >
                                    <Input
                                        id="ghpr-addr"
                                        value={patientAddress}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setPatientAddress(val);
                                            if (fieldErrors.patientAddress) {
                                                validateSingleField(
                                                    'patientAddress',
                                                    {
                                                        patientAddress: val,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField(
                                                'patientAddress',
                                            )
                                        }
                                        aria-invalid={
                                            Boolean(
                                                fieldErrors.patientAddress,
                                            ) || undefined
                                        }
                                        placeholder="Jl. / Blok / Nomor rumah domisili"
                                    />
                                </FormField>
                            </div>

                            <DomicileGeotagPanel
                                idPrefix="ghpr"
                                latitude={latitude}
                                longitude={longitude}
                                onChange={(lat, lng) => {
                                    setLatitude(lat);
                                    setLongitude(lng);
                                    if (fieldErrors.latitude || fieldErrors.longitude) {
                                        setFieldErrors((prev) => {
                                            const next = { ...prev };
                                            delete next.latitude;
                                            delete next.longitude;
                                            return next;
                                        });
                                    }
                                }}
                                address={patientAddress}
                                kelurahan={kelurahan}
                                kecamatan={kecamatan}
                                kota={kota}
                                latitudeError={fieldErrors.latitude}
                                longitudeError={fieldErrors.longitude}
                                subtitle="Untuk pemetaan sebaran kasus GHPR & penentuan radius observasi wilayah."
                            />

                            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--raised)]/25 p-3">
                                <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground">
                                    <input
                                        type="checkbox"
                                        checked={incidentSameAsDomicile}
                                        onChange={(e) =>
                                            setIncidentSameAsDomicile(
                                                e.target.checked,
                                            )
                                        }
                                        className="size-4 accent-[var(--accent)]"
                                    />
                                    <span>
                                        Alamat lokasi kejadian sama dengan
                                        alamat domisili
                                    </span>
                                </label>
                                {!incidentSameAsDomicile && (
                                    <FormField
                                        label="Alamat Lengkap Lokasi Kejadian"
                                        htmlFor="ghpr-incident-addr"
                                        error={fieldErrors.incidentAddress}
                                    >
                                        <Input
                                            id="ghpr-incident-addr"
                                            value={incidentAddress}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                setIncidentAddress(val);
                                                if (
                                                    fieldErrors.incidentAddress
                                                ) {
                                                    validateSingleField(
                                                        'incidentAddress',
                                                        {
                                                            incidentAddress:
                                                                val,
                                                        },
                                                    );
                                                }
                                            }}
                                            onBlur={() =>
                                                validateSingleField(
                                                    'incidentAddress',
                                                )
                                            }
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.incidentAddress,
                                                ) || undefined
                                            }
                                            placeholder="Masukkan alamat lengkap tempat kejadian gigitan"
                                        />
                                    </FormField>
                                )}
                            </div>

                            <FormField
                                label="Kronologi Kejadian"
                                htmlFor="ghpr-chronology"
                            >
                                <div className="space-y-1.5">
                                    <div className="flex justify-end">
                                        <VoiceDictationButton
                                            label="Dikte Kronologi"
                                            onTranscript={(txt) =>
                                                setChronology((prev) =>
                                                    [prev, txt].filter(Boolean).join(' '),
                                                )
                                            }
                                        />
                                    </div>
                                    <Textarea
                                        id="ghpr-chronology"
                                        rows={2}
                                        value={chronology}
                                        onChange={(e) =>
                                            setChronology(e.target.value)
                                        }
                                        placeholder="Ceritakan kronologi singkat kejadian gigitan atau cakaran…"
                                    />
                                </div>
                            </FormField>
                        </div>
                    </Panel>

                    {/* Panel 3: Hewan Penular & Pajanan Luka */}
                    <Panel
                        id="sec-hewan"
                        padded
                        title={
                            <SectionHeading
                                icon={
                                    <Stethoscope
                                        className="size-4"
                                        aria-hidden
                                    />
                                }
                                title="3. Hewan Penular (HPR) & Pajanan Luka"
                            />
                        }
                        subtitle="Karakteristik hewan penular dan klasifikasi kategori pajanan Kemenkes RI."
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    label="Jenis Hewan Penular (HPR)"
                                    htmlFor="ghpr-animal-type"
                                >
                                    <select
                                        id="ghpr-animal-type"
                                        value={animalType}
                                        onChange={(e) =>
                                            setAnimalType(
                                                e.target
                                                    .value as GhprAnimalType,
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        {GHPR_ANIMAL_TYPES.map((t) => (
                                            <option key={t} value={t}>
                                                {GHPR_ANIMAL_LABEL[t]}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>

                                <FormField
                                    label="Kondisi Hewan Saat Kejadian"
                                    htmlFor="ghpr-animal-cond"
                                >
                                    <select
                                        id="ghpr-animal-cond"
                                        value={animalConditionAtIncident}
                                        onChange={(e) =>
                                            setAnimalConditionAtIncident(
                                                e.target
                                                    .value as GhprAnimalCondition,
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        {GHPR_ANIMAL_CONDITIONS.map((c) => (
                                            <option key={c} value={c}>
                                                {GHPR_ANIMAL_CONDITION_LABEL[c]}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                            </div>

                            {animalType === 'LAINNYA' && (
                                <FormField
                                    label="Sebutkan Jenis Hewan Lainnya"
                                    htmlFor="ghpr-animal-other"
                                    required
                                    error={fieldErrors.animalTypeOther}
                                    className="max-w-sm"
                                >
                                    <Input
                                        id="ghpr-animal-other"
                                        value={animalTypeOther}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setAnimalTypeOther(val);
                                            if (fieldErrors.animalTypeOther) {
                                                validateSingleField(
                                                    'animalTypeOther',
                                                    {
                                                        animalTypeOther: val,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField(
                                                'animalTypeOther',
                                            )
                                        }
                                        aria-invalid={
                                            Boolean(
                                                fieldErrors.animalTypeOther,
                                            ) || undefined
                                        }
                                        placeholder="Sebutkan jenis hewan penular…"
                                    />
                                </FormField>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <FormField label="Status Kepemilikan">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        {GHPR_ANIMAL_OWNERSHIPS.map((o) => (
                                            <TogglePill
                                                key={o}
                                                active={animalOwnership === o}
                                                onClick={() =>
                                                    setAnimalOwnership(o)
                                                }
                                                className="w-full px-2"
                                            >
                                                {GHPR_ANIMAL_OWNERSHIP_LABEL[o]}
                                            </TogglePill>
                                        ))}
                                    </div>
                                </FormField>

                                <FormField label="Ada Provokasi?">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <TogglePill
                                            active={!hasProvocation}
                                            onClick={() =>
                                                setHasProvocation(false)
                                            }
                                            className="w-full"
                                        >
                                            Tidak
                                        </TogglePill>
                                        <TogglePill
                                            active={hasProvocation}
                                            onClick={() =>
                                                setHasProvocation(true)
                                            }
                                            className="w-full"
                                        >
                                            Ya
                                        </TogglePill>
                                    </div>
                                </FormField>

                                <FormField
                                    label="Vaksin Rabies HPR (1 Th)"
                                    htmlFor="ghpr-animal-vax"
                                >
                                    <select
                                        id="ghpr-animal-vax"
                                        value={animalVaccinatedLastYear}
                                        onChange={(e) =>
                                            setAnimalVaccinatedLastYear(
                                                e.target.value as
                                                    | 'YA'
                                                    | 'TIDAK'
                                                    | 'TIDAK_DIKETAHUI',
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        <option value="TIDAK">Tidak</option>
                                        <option value="YA">Ya</option>
                                        <option value="TIDAK_DIKETAHUI">
                                            Tidak Diketahui
                                        </option>
                                    </select>
                                </FormField>
                            </div>

                            {/* Kategori Pajanan (4 Pilihan Eksplisit) */}
                            <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--raised)]/25 p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label className="text-[13px] font-semibold">
                                        Kategori Pajanan &amp; Risiko Luka
                                    </Label>
                                    <span className="text-[11.5px] text-muted-foreground">
                                        Pilih salah satu kategori pajanan
                                        Kemenkes RI
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                    {GHPR_EXPOSURE_OPTIONS.map((opt) => {
                                        const selectedKey =
                                            getGhprExposureOptionKey(
                                                exposureCategory,
                                                isHighRiskWound,
                                            );
                                        const active = selectedKey === opt.key;
                                        return (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => {
                                                    setExposureCategory(
                                                        opt.exposureCategory,
                                                    );
                                                    setIsHighRiskWound(
                                                        opt.isHighRiskWound,
                                                    );
                                                    if (
                                                        opt.exposureCategory ===
                                                        'KATEGORI_3'
                                                    ) {
                                                        setSarGiven(true);
                                                    }
                                                }}
                                                className={cn(
                                                    'flex h-full cursor-pointer flex-col justify-start rounded-lg border p-3 text-left transition-colors',
                                                    active
                                                        ? opt.tone === 'danger'
                                                            ? opt.isHighRiskWound
                                                                ? 'border-rose-600 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-100'
                                                                : 'border-amber-600 bg-amber-50 text-amber-950 dark:border-amber-500 dark:bg-amber-950/50 dark:text-amber-100'
                                                            : 'border-[var(--accent)] bg-[var(--active)] text-[var(--accent)]'
                                                        : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                                )}
                                            >
                                                <div className="text-[13px] leading-snug font-semibold">
                                                    {opt.label}
                                                </div>
                                                <div className="mt-1 text-[11.5px] leading-relaxed opacity-85">
                                                    {opt.description}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <FormField label="Area Tubuh Terluka (Pilih yang sesuai)">
                                <div className="flex flex-wrap gap-1.5">
                                    {GHPR_ANATOMY_TAGS.map((tag) => (
                                        <TogglePill
                                            key={tag.key}
                                            active={woundBodyAreas.includes(
                                                tag.key,
                                            )}
                                            danger={tag.highRisk}
                                            onClick={() =>
                                                toggleAnatomyTag(tag.key)
                                            }
                                            className="h-8"
                                        >
                                            {tag.label}
                                            {tag.highRisk ? ' *' : ''}
                                        </TogglePill>
                                    ))}
                                </div>
                            </FormField>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    label="Area Tubuh Spesifik"
                                    htmlFor="ghpr-wound-area"
                                >
                                    <Input
                                        id="ghpr-wound-area"
                                        value={woundAreaSpecific}
                                        onChange={(e) =>
                                            setWoundAreaSpecific(e.target.value)
                                        }
                                        placeholder="Mis. tangan kanan antara ibu jari & telunjuk"
                                    />
                                </FormField>
                                <FormField
                                    label="Jenis / Karakteristik Luka"
                                    htmlFor="ghpr-wound-type"
                                >
                                    <Input
                                        id="ghpr-wound-type"
                                        value={woundType}
                                        onChange={(e) =>
                                            setWoundType(e.target.value)
                                        }
                                        placeholder="Mis. cakaran / gigitan dalam / multipel"
                                    />
                                </FormField>
                            </div>
                        </div>
                    </Panel>

                    {/* Panel 4: Cuci Luka, VAR, SAR & Rujukan */}
                    <Panel
                        id="sec-tatalaksana"
                        padded
                        title={
                            <SectionHeading
                                icon={
                                    <Syringe className="size-4" aria-hidden />
                                }
                                title="4. Tatalaksana Cuci Luka, VAR, SAR & Rujukan"
                            />
                        }
                        subtitle="Pencucian luka awal, pemberian VAR/SAR, serta rujukan Rabies Center."
                    >
                        <div className="space-y-4">
                            {/* Cuci Luka */}
                            <div className="grid grid-cols-1 gap-4 rounded-lg border border-[var(--border)] bg-[var(--raised)]/25 p-3.5 sm:grid-cols-2">
                                <FormField
                                    label="Waktu Cuci Luka Awal"
                                    htmlFor="ghpr-wash-timing"
                                >
                                    <select
                                        id="ghpr-wash-timing"
                                        value={woundWashTiming}
                                        onChange={(e) =>
                                            setWoundWashTiming(
                                                e.target.value as
                                                    | 'LE_12H'
                                                    | 'GT_12H'
                                                    | 'NOT_WASHED',
                                            )
                                        }
                                        className={SELECT_CLS}
                                    >
                                        <option value="LE_12H">
                                            ≤ 12 jam sejak kejadian
                                        </option>
                                        <option value="GT_12H">
                                            &gt; 12 jam sejak kejadian
                                        </option>
                                        <option value="NOT_WASHED">
                                            Belum / Tidak dicuci
                                        </option>
                                    </select>
                                </FormField>
                                <div className="flex flex-col justify-end gap-2 pb-1 text-[12.5px]">
                                    <label className="inline-flex cursor-pointer items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={woundWashWithSoap15m}
                                            onChange={(e) =>
                                                setWoundWashWithSoap15m(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 accent-[var(--accent)]"
                                        />
                                        <span>
                                            Sabun &amp; air mengalir 15 menit
                                        </span>
                                    </label>
                                    <label className="inline-flex cursor-pointer items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={woundAntisepticGiven}
                                            onChange={(e) =>
                                                setWoundAntisepticGiven(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 accent-[var(--accent)]"
                                        />
                                        <span>
                                            Diberi antiseptik (povidon iodin)
                                        </span>
                                    </label>
                                </div>
                            </div>

                            {/* Pemberian VAR */}
                            <div className="space-y-3 rounded-lg border border-[var(--border)] p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label className="text-[13px] font-semibold">
                                        Pemberian Vaksin Anti Rabies (VAR)
                                    </Label>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <TogglePill
                                            active={varGiven}
                                            onClick={() => setVarGiven(true)}
                                            className="h-8"
                                        >
                                            Ya
                                        </TogglePill>
                                        <TogglePill
                                            active={!varGiven}
                                            onClick={() => setVarGiven(false)}
                                            className="h-8"
                                        >
                                            Tidak
                                        </TogglePill>
                                        {varGiven && (
                                            <select
                                                aria-label="Jenis tindakan VAR"
                                                value={varActionType}
                                                onChange={(e) => {
                                                    const next = e.target
                                                        .value as
                                                        'VAR' | 'BOOSTER';
                                                    setVarActionType(next);
                                                    if (next === 'BOOSTER') {
                                                        setVarRegimen(
                                                            'BOOSTER',
                                                        );
                                                    } else if (
                                                        varRegimen === 'BOOSTER'
                                                    ) {
                                                        setVarRegimen(
                                                            'ZAGREB_211',
                                                        );
                                                    }
                                                }}
                                                className="h-8 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px]"
                                            >
                                                <option value="VAR">
                                                    Regimen VAR
                                                </option>
                                                <option value="BOOSTER">
                                                    BOOSTER
                                                </option>
                                            </select>
                                        )}
                                    </div>
                                </div>

                                {varGiven && (
                                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--raised)]/30 p-3 sm:grid-cols-2">
                                        <FormField
                                            label="Regimen Jadwal"
                                            htmlFor="ghpr-var-regimen"
                                        >
                                            <select
                                                id="ghpr-var-regimen"
                                                value={varRegimen}
                                                onChange={(e) =>
                                                    setVarRegimen(
                                                        e.target
                                                            .value as GhprVarRegimen,
                                                    )
                                                }
                                                className={SELECT_CLS}
                                            >
                                                {GHPR_VAR_REGIMENS.filter(
                                                    (r) => r !== 'NONE',
                                                ).map((reg) => (
                                                    <option
                                                        key={reg}
                                                        value={reg}
                                                    >
                                                        {
                                                            GHPR_VAR_REGIMEN_LABEL[
                                                                reg
                                                            ]
                                                        }
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>
                                        <FormField
                                            label="Tanggal Pemberian H-0"
                                            htmlFor="ghpr-var-h0"
                                        >
                                            <Input
                                                id="ghpr-var-h0"
                                                type="date"
                                                value={varDay0Date}
                                                onChange={(e) =>
                                                    setVarDay0Date(
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                        </FormField>
                                        <div className="grid grid-cols-3 gap-2">
                                            <FormField
                                                label="Hari ke-"
                                                htmlFor="ghpr-var-day"
                                            >
                                                <Input
                                                    id="ghpr-var-day"
                                                    type="number"
                                                    min={0}
                                                    max={28}
                                                    value={varInitialDay}
                                                    onChange={(e) =>
                                                        setVarInitialDay(
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                            </FormField>
                                            <FormField
                                                label="Rute"
                                                htmlFor="ghpr-var-route"
                                            >
                                                <select
                                                    id="ghpr-var-route"
                                                    value={varRoute}
                                                    onChange={(e) =>
                                                        setVarRoute(
                                                            e.target.value as
                                                                'IM' | 'ID',
                                                        )
                                                    }
                                                    className={SELECT_CLS}
                                                >
                                                    <option value="IM">
                                                        IM
                                                    </option>
                                                    <option value="ID">
                                                        ID
                                                    </option>
                                                </select>
                                            </FormField>
                                            <FormField
                                                label="No. Batch"
                                                htmlFor="ghpr-var-batch"
                                            >
                                                <Input
                                                    id="ghpr-var-batch"
                                                    value={varDay0Batch}
                                                    onChange={(e) =>
                                                        setVarDay0Batch(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="Batch"
                                                />
                                            </FormField>
                                        </div>
                                        <FormField
                                            label="Merek Vaksin VAR"
                                            htmlFor="ghpr-var-brand"
                                        >
                                            <Input
                                                id="ghpr-var-brand"
                                                value={varDay0Brand}
                                                onChange={(e) =>
                                                    setVarDay0Brand(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Contoh: Verorab / Chirorab"
                                            />
                                        </FormField>
                                        {varStockSources.length > 0 &&
                                            (() => {
                                                const neededQty =
                                                    varRegimen ===
                                                        'ZAGREB_211' &&
                                                    Number(
                                                        varInitialDay || 0,
                                                    ) === 0
                                                        ? 2
                                                        : 1;
                                                const stockByInst = new Map(
                                                    varStockSources.map((s) => [
                                                        s.institutionId,
                                                        s.availableVarStock,
                                                    ]),
                                                );
                                                const effectiveSourceId =
                                                    varStockSourceInstitutionId ||
                                                    rabiesCenterInstitutionId ||
                                                    actorInstitutionId ||
                                                    '';
                                                const selectedAvail =
                                                    varStockSourceInstitutionId
                                                        ? (stockByInst.get(
                                                              varStockSourceInstitutionId,
                                                          ) ?? 0)
                                                        : (actorInstitutionId
                                                              ? (stockByInst.get(
                                                                    actorInstitutionId,
                                                                ) ?? 0)
                                                              : 0) ||
                                                          (rabiesCenterInstitutionId
                                                              ? (stockByInst.get(
                                                                    rabiesCenterInstitutionId,
                                                                ) ?? 0)
                                                              : 0) ||
                                                          varStockSources
                                                              .filter(
                                                                  (s) =>
                                                                      s.institutionType ===
                                                                      'DINAS_KESEHATAN',
                                                              )
                                                              .reduce(
                                                                  (acc, s) =>
                                                                      acc +
                                                                      s.availableVarStock,
                                                                  0,
                                                              );
                                                const isShort =
                                                    selectedAvail < neededQty;
                                                return (
                                                    <div className="space-y-2 sm:col-span-2">
                                                        <FormField
                                                            label="Asal Stok VAR (Otomatis Terpotong saat Kirim)"
                                                            htmlFor="ghpr-var-stock-src"
                                                            hint={
                                                                actorIsRabiesCenter
                                                                    ? 'Default memakai stok faskes Anda atau fallback Gudang Dinkes. Bisa pilih RC lain bila bon vial lintas wilayah.'
                                                                    : 'Khusus faskes non-Rabies Center: pilih Rabies Center (bebas lintas kecamatan) atau Gudang Dinkes asal vial VAR.'
                                                            }
                                                        >
                                                            <select
                                                                id="ghpr-var-stock-src"
                                                                value={
                                                                    varStockSourceInstitutionId
                                                                }
                                                                onChange={(e) =>
                                                                    setVarStockSourceInstitutionId(
                                                                        e.target
                                                                            .value,
                                                                    )
                                                                }
                                                                className={
                                                                    SELECT_CLS
                                                                }
                                                            >
                                                                <option value="">
                                                                    Otomatis (
                                                                    {actorIsRabiesCenter
                                                                        ? `${actorInstitutionName}`
                                                                        : 'Faskes / Rujukan RC'}
                                                                    {' → '}
                                                                    Gudang
                                                                    Dinkes)
                                                                </option>
                                                                {varStockSources.map(
                                                                    (src) => (
                                                                        <option
                                                                            key={
                                                                                src.institutionId
                                                                            }
                                                                            value={
                                                                                src.institutionId
                                                                            }
                                                                        >
                                                                            {
                                                                                src.institutionName
                                                                            }
                                                                            {src.isRabiesCenter
                                                                                ? ' ★'
                                                                                : ''}
                                                                            {
                                                                                ' · '
                                                                            }
                                                                            Stok
                                                                            VAR:{' '}
                                                                            {
                                                                                src.availableVarStock
                                                                            }{' '}
                                                                            vial
                                                                        </option>
                                                                    ),
                                                                )}
                                                            </select>
                                                        </FormField>
                                                        {isShort &&
                                                            !(
                                                                isEditMode &&
                                                                (h0Dose?.stockDeductedQty ??
                                                                    0) > 0 &&
                                                                (!effectiveSourceId ||
                                                                    effectiveSourceId ===
                                                                        (h0Dose?.stockSourceInstitutionId ??
                                                                            effectiveSourceId))
                                                            ) && (
                                                                <div className="rounded-[var(--radius-control)] border border-rose-500/40 bg-rose-50/80 px-3 py-2 text-[12px] text-rose-900 dark:bg-rose-950/35 dark:text-rose-200">
                                                                    Stok VAR
                                                                    aktif di
                                                                    sumber
                                                                    terpilih
                                                                    saat ini{' '}
                                                                    <strong>
                                                                        {
                                                                            selectedAvail
                                                                        }{' '}
                                                                        vial
                                                                    </strong>{' '}
                                                                    (butuh{' '}
                                                                    <strong>
                                                                        {
                                                                            neededQty
                                                                        }{' '}
                                                                        vial
                                                                    </strong>
                                                                    ). Wajib isi
                                                                    atau
                                                                    distribusikan
                                                                    stok VAR
                                                                    dulu di{' '}
                                                                    <strong>
                                                                        Stok VAR
                                                                    </strong>
                                                                    , pilih
                                                                    Rabies
                                                                    Center lain
                                                                    yang stoknya
                                                                    tersedia,
                                                                    atau simpan
                                                                    sebagai
                                                                    Draf.
                                                                </div>
                                                            )}
                                                    </div>
                                                );
                                            })()}
                                    </div>
                                )}
                            </div>

                            {/* Pemberian SAR */}
                            <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--raised)]/25 p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label className="text-[13px] font-semibold">
                                        Serum Anti Rabies (SAR) — Indikasi Kat.
                                        3
                                    </Label>
                                    <div className="flex gap-1.5">
                                        <TogglePill
                                            active={sarGiven}
                                            danger
                                            onClick={() => setSarGiven(true)}
                                            className="h-8"
                                        >
                                            Diberikan
                                        </TogglePill>
                                        <TogglePill
                                            active={!sarGiven}
                                            onClick={() => setSarGiven(false)}
                                            className="h-8"
                                        >
                                            Tidak
                                        </TogglePill>
                                    </div>
                                </div>
                                {sarGiven && (
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                        <FormField
                                            label="Jenis SAR"
                                            htmlFor="ghpr-sar-type"
                                        >
                                            <select
                                                id="ghpr-sar-type"
                                                value={sarType}
                                                onChange={(e) =>
                                                    setSarType(
                                                        e.target.value as
                                                            | 'HETEROLOG_KUDA'
                                                            | 'HOMOLOG_HRIG',
                                                    )
                                                }
                                                className={SELECT_CLS}
                                            >
                                                <option value="HETEROLOG_KUDA">
                                                    Heterolog (Kuda)
                                                </option>
                                                <option value="HOMOLOG_HRIG">
                                                    Homolog (HRIG)
                                                </option>
                                            </select>
                                        </FormField>
                                        <FormField
                                            label="Dosis SAR (IU/ml)"
                                            htmlFor="ghpr-sar-dose"
                                        >
                                            <Input
                                                id="ghpr-sar-dose"
                                                value={sarDose}
                                                onChange={(e) =>
                                                    setSarDose(e.target.value)
                                                }
                                                placeholder="Dosis SAR"
                                            />
                                        </FormField>
                                        <FormField
                                            label="Hasil Skin Test"
                                            htmlFor="ghpr-sar-skin"
                                        >
                                            <select
                                                id="ghpr-sar-skin"
                                                value={sarSkinTestResult}
                                                onChange={(e) =>
                                                    setSarSkinTestResult(
                                                        e.target.value as
                                                            | 'NEGATIF'
                                                            | 'POSITIF'
                                                            | 'TIDAK_DILAKUKAN',
                                                    )
                                                }
                                                className={SELECT_CLS}
                                            >
                                                <option value="NEGATIF">
                                                    Skin Test: Negatif
                                                </option>
                                                <option value="POSITIF">
                                                    Skin Test: Positif
                                                </option>
                                                <option value="TIDAK_DILAKUKAN">
                                                    Tidak Dilakukan (HRIG)
                                                </option>
                                            </select>
                                        </FormField>
                                    </div>
                                )}
                            </div>

                            {/* Rujukan Rabies Center */}
                            <FormField
                                label="Rujukan Rabies Center untuk Dosis Lanjutan"
                                htmlFor="ghpr-rc"
                                hint="Opsional — default ikut Puskesmas domisili. Dapat diubah oleh Dinas Kesehatan atau Admin."
                            >
                                <select
                                    id="ghpr-rc"
                                    value={rabiesCenterInstitutionId}
                                    onChange={(e) =>
                                        setRabiesCenterInstitutionId(
                                            e.target.value,
                                        )
                                    }
                                    className={SELECT_CLS}
                                >
                                    <option value="">
                                        Otomatis Puskesmas Domisili Pasien
                                    </option>
                                    {rabiesCenters.map((rc) => {
                                        const stockCount = varStockSources.find(
                                            (s) => s.institutionId === rc.id,
                                        )?.availableVarStock;
                                        return (
                                            <option key={rc.id} value={rc.id}>
                                                {rc.name}
                                                {rc.isRabiesCenter
                                                    ? ' ★ (Rabies Center)'
                                                    : ''}
                                                {stockCount !== undefined
                                                    ? ` · Stok VAR: ${stockCount} vial`
                                                    : ''}
                                            </option>
                                        );
                                    })}
                                </select>
                            </FormField>

                            {/* Opsi Lanjutan: Riwayat PrEP/PEP & Pertimbangan Penundaan VAR */}
                            <details className="group rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]">
                                    <div className="min-w-0">
                                        <span className="font-semibold text-foreground">
                                            Opsi Lanjutan: Riwayat PrEP/PEP
                                            &amp; Penundaan VAR
                                        </span>
                                        <span className="ml-2 text-muted-foreground">
                                            ({advancedSummary})
                                        </span>
                                    </div>
                                    <ChevronDown
                                        className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                                        aria-hidden
                                    />
                                </summary>
                                <div className="space-y-4 border-t border-[var(--rule)] p-3.5">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                        <FormField
                                            label="Riwayat PrEP"
                                            htmlFor="ghpr-prep"
                                        >
                                            <select
                                                id="ghpr-prep"
                                                value={prepStatus}
                                                onChange={(e) =>
                                                    setPrepStatus(
                                                        e.target.value as
                                                            | 'BELUM_PERNAH'
                                                            | 'PERNAH',
                                                    )
                                                }
                                                className={SELECT_CLS}
                                            >
                                                <option value="BELUM_PERNAH">
                                                    Belum pernah
                                                </option>
                                                <option value="PERNAH">
                                                    Pernah
                                                </option>
                                            </select>
                                        </FormField>
                                        <FormField
                                            label="Riwayat PEP"
                                            htmlFor="ghpr-pep"
                                        >
                                            <select
                                                id="ghpr-pep"
                                                value={pepStatus}
                                                onChange={(e) =>
                                                    setPepStatus(
                                                        e.target.value as
                                                            | 'BELUM_PERNAH'
                                                            | 'PERNAH_LENGKAP'
                                                            | 'PERNAH_2_DOSIS',
                                                    )
                                                }
                                                className={SELECT_CLS}
                                            >
                                                <option value="BELUM_PERNAH">
                                                    Belum pernah
                                                </option>
                                                <option value="PERNAH_LENGKAP">
                                                    Pernah (Lengkap)
                                                </option>
                                                <option value="PERNAH_2_DOSIS">
                                                    Pernah (2 dosis)
                                                </option>
                                            </select>
                                        </FormField>
                                        {(prepStatus === 'PERNAH' ||
                                            pepStatus !== 'BELUM_PERNAH') && (
                                            <FormField
                                                label="Kurun Waktu Terdahulu"
                                                htmlFor="ghpr-prev-interval"
                                            >
                                                <select
                                                    id="ghpr-prev-interval"
                                                    value={
                                                        previousExposureInterval
                                                    }
                                                    onChange={(e) =>
                                                        setPreviousExposureInterval(
                                                            e.target.value as
                                                                | 'LESS_THAN_3M'
                                                                | 'BETWEEN_3M_12M'
                                                                | 'MORE_THAN_12M'
                                                                | '',
                                                        )
                                                    }
                                                    className={SELECT_CLS}
                                                >
                                                    <option value="">
                                                        Pilih rentang waktu…
                                                    </option>
                                                    <option value="LESS_THAN_3M">
                                                        &lt; 3 bulan
                                                    </option>
                                                    <option value="BETWEEN_3M_12M">
                                                        3–12 bulan
                                                    </option>
                                                    <option value="MORE_THAN_12M">
                                                        &gt; 12 bulan
                                                    </option>
                                                </select>
                                            </FormField>
                                        )}
                                    </div>

                                    <div className="space-y-2 border-t border-[var(--rule)] pt-3 text-[12.5px]">
                                        <p className="font-semibold text-foreground">
                                            Pertimbangan Penundaan VAR (Memenuhi
                                            Semua Syarat)
                                        </p>
                                        <label className="flex cursor-pointer items-start gap-2">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    deferralAnimalHealthyOwned
                                                }
                                                onChange={(e) =>
                                                    setDeferralAnimalHealthyOwned(
                                                        e.target.checked,
                                                    )
                                                }
                                                className="mt-0.5 size-4 accent-[var(--accent)]"
                                            />
                                            <span>
                                                1. HPR tampak sehat dan
                                                berpemilik.
                                            </span>
                                        </label>
                                        <label className="flex cursor-pointer items-start gap-2">
                                            <input
                                                type="checkbox"
                                                checked={deferralObservable14d}
                                                onChange={(e) =>
                                                    setDeferralObservable14d(
                                                        e.target.checked,
                                                    )
                                                }
                                                className="mt-0.5 size-4 accent-[var(--accent)]"
                                            />
                                            <span>
                                                2. HPR dapat diobservasi selama
                                                14 hari oleh Dinas Peternakan.
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            </details>
                        </div>
                    </Panel>

                    {Object.keys(fieldErrors).length > 0 && (
                        <div
                            role="alert"
                            className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-rose-500/40 bg-rose-50 p-3.5 text-[12.5px] text-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                        >
                            <AlertTriangle
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden
                            />
                            <div>
                                <p className="font-semibold">
                                    Mohon lengkapi data yang masih kurang:
                                </p>
                                <ul className="mt-1 list-disc pl-4">
                                    {Object.values(fieldErrors).map(
                                        (msg, i) => (
                                            <li key={i}>{msg}</li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        </div>
                    )}

                    {/* Lampiran Berkas */}
                    <Panel
                        title="Lampiran Berkas GHPR (Opsional)"
                        subtitle="Foto luka gigitan, foto/observasi hewan, kartu VAR/SAR, hasil lab, atau surat rujukan (PDF/JPG/PNG/WEBP, maks. 10 MB)."
                        padded
                    >
                        {isEditMode && reportId ? (
                            <AttachmentDropzone
                                ghprReportId={reportId}
                                title="Unggah atau kelola lampiran kasus GHPR"
                                subtitle="PDF, JPG, PNG, WEBP (maks 10 MB)"
                            />
                        ) : (
                            <StagedAttachmentPicker
                                items={stagedAttachments}
                                onChange={setStagedAttachments}
                                disabled={pending || uploadingAttachments}
                                description="Seret & lepas foto luka, kartu VAR/SAR, atau surat rujukan (PDF/JPG/PNG)"
                            />
                        )}
                    </Panel>

                    {/* Action Bar Bawah */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-2xs">
                        <p className="text-[12px] text-muted-foreground">
                            {isEditMode && initialData?.status !== 'DRAFT'
                                ? 'Simpan pembaruan data laporan kasus GHPR ini.'
                                : 'Simpan draf untuk melengkapi nanti, atau kirim ke Puskesmas & Dinkes.'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5">
                            {isEditMode && reportId && (
                                <Button
                                    asChild
                                    type="button"
                                    variant="ghost"
                                    disabled={pending || uploadingAttachments}
                                >
                                    <Link href={`/ghpr/${reportId}`}>
                                        Batal
                                    </Link>
                                </Button>
                            )}
                            {(!isEditMode ||
                                initialData?.status === 'DRAFT') && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={pending || uploadingAttachments}
                                    onClick={() => submit('DRAFT')}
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
                            )}
                            <Button
                                type="button"
                                disabled={pending || uploadingAttachments}
                                onClick={() => submit('SUBMIT')}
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
                                    : isEditMode &&
                                        initialData?.status !== 'DRAFT'
                                      ? 'Simpan Perubahan'
                                      : 'Kirim Laporan GHPR'}
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Kolom Kanan Sticky: Unified Summary Panel */}
                <GhprFormSummary
                    actorInstitutionName={effectiveFacilityLabel}
                    exposureCategory={exposureCategory}
                    isHighRiskWound={isHighRiskWound}
                    patientName={patientName}
                    patientGender={patientGender}
                    computedAge={computedAge}
                    kelurahan={kelurahan}
                    checklist={checklist}
                    guidance={guidance}
                    varRegimen={varRegimen}
                    scheduledSlots={scheduledSlots}
                    onJumpSection={scrollToSection}
                />
            </div>
        </div>
    );
}
