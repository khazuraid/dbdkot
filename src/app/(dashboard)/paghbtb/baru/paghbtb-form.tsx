'use client';

import {
    AlertTriangle,
    Bug,
    Building2,
    ChevronDown,
    Leaf,
    Loader2,
    Lock,
    MapPin,
    Paperclip,
    Save,
    Send,
    Stethoscope,
    Syringe,
    User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { PatternFormat } from 'react-number-format';
import { toast } from 'sonner';
import {
    createPaghbtbAction,
    updatePaghbtbAction,
} from '@/app/(dashboard)/paghbtb/actions';
import { type FormStep, StepNavigator } from '@/components/forms/step-navigator';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { SmartTriageBanner } from '@/components/ai/smart-triage-banner';
import { VenomousIdentifier } from '@/components/ai/venomous-identifier';
import { VoiceDictationButton } from '@/components/ai/voice-dictation-button';
import { DomicileGeotagPanel } from '@/components/geo/domicile-geotag-panel';
import {
    WilayahCascadingSelect,
    type WilayahSelection,
} from '@/components/geo/wilayah-cascading-select';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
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
import { createPaghbtbReportSchema } from '@/lib/domain/paghbtb-contracts';
import {
    evaluatePaghbtbClinicalGuidance,
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_AGENT_META,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ANTIVENOM_TYPES,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_CARE_PLANS,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_EXPOSURE_MECHANISMS,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_OUTCOMES,
    PAGHBTB_SYMPTOM_TAGS,
    type PaghbtbAgentCategory,
    type PaghbtbAgentType,
    type PaghbtbAntivenomType,
    type PaghbtbCarePlan,
    type PaghbtbEnvenomationGrade,
    type PaghbtbExposureMechanism,
    type PaghbtbOutcome,
} from '@/lib/domain/paghbtb-labels';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
    NATIVE_SELECT_CLS,
    PaghbtbFormRow,
    PaghbtbFormSection,
    PaghbtbSubBlockHeader,
    PaghbtbTogglePill,
    READONLY_INPUT_CLS,
} from './paghbtb-form-fields';
import {
    type PaghbtbChecklistItem,
    PaghbtbFormSummary,
} from './paghbtb-form-summary';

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

export type PaghbtbFormInitialData = {
    id: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientBirthPlace: string | null;
    patientBirthDate: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    phonePrimary: string | null;
    phoneSecondary: string | null;
    patientAddress: string;
    patientOccupation: string | null;
    provinsi: string | null;
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rt: string | null;
    rw: string | null;
    latitude?: number | null;
    longitude?: number | null;
    treatmentDate?: string;
    incidentAt: string;
    incidentSameAsDomicile: boolean;
    incidentAddress: string | null;
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    chronology: string | null;
    activityAtIncident: string | null;
    exposureMechanism: PaghbtbExposureMechanism;
    biteCount: number;
    affectedBodyAreas: string[];
    affectedBodyDetail: string | null;
    envenomationGrade: PaghbtbEnvenomationGrade;
    symptomTags: string[];
    firstAidTags: string[];
    igdInitialTreatment: string | null;
    carePlan: PaghbtbCarePlan;
    dpjpName: string | null;
    dpjpFollowUpTreatment: string | null;
    antivenomGiven: boolean;
    antivenomType: PaghbtbAntivenomType | null;
    antivenomVialCount: number | null;
    antivenomAdministeredAt: string;
    antivenomBrand: string | null;
    antivenomBatch: string | null;
    antivenomRoute: 'IV_DRIP' | 'IV_BOLUS' | 'IM' | null;
    antivenomRepeatGiven: boolean;
    antivenomTotalVials: number | null;
    antivenomAdverseReaction: boolean;
    antivenomAdverseNotes: string | null;
    patientOutcome: PaghbtbOutcome;
    dischargeDate: string;
    outcomeNotes: string | null;
    sourceType: string;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
};

const BIRTH_START_MONTH = new Date(1900, 0);

const AGENT_CATEGORY_DESC: Record<PaghbtbAgentCategory, string> = {
    HEWAN_BERBISA: 'Ular, kalajengking, laba-laba, lipan, ubur-ubur, dll.',
    TUMBUHAN_JAMUR_BERACUN: 'Jamur liar, getah/daun beracun, atau tertelan.',
};

const FIELD_ORDER = [
    'sourceType',
    'sourceInstitutionId',
    'sourceFacilityName',
    'patientName',
    'patientNik',
    'patientGender',
    'patientBirthDate',
    'patientAge',
    'phonePrimary',
    'phoneSecondary',
    'patientAddress',
    'kelurahan',
    'kecamatan',
    'kota',
    'provinsi',
    'latitude',
    'longitude',
    'treatmentDate',
    'incidentAt',
    'biteCount',
    'incidentAddress',
    'agentType',
    'antivenomType',
    'antivenomVialCount',
    'antivenomTotalVials',
    'antivenomAdverseNotes',
    'dischargeDate',
] as const;

const FIELD_LABELS: Record<string, string> = {
    sourceType: 'Sumber Pelaporan Kasus',
    sourceInstitutionId: 'Faskes Penemu',
    sourceFacilityName: 'Nama Faskes Penemu',
    patientName: 'Nama Lengkap Pasien',
    patientNik: 'NIK',
    patientGender: 'Jenis Kelamin',
    patientBirthDate: 'Tanggal Lahir',
    patientAge: 'Umur',
    phonePrimary: 'No. Handphone 1',
    phoneSecondary: 'No. Handphone 2',
    patientAddress: 'Alamat Domisili',
    kelurahan: 'Kelurahan / Desa',
    kecamatan: 'Kecamatan',
    kota: 'Kota / Kabupaten',
    provinsi: 'Provinsi',
    latitude: 'Latitude',
    longitude: 'Longitude',
    treatmentDate: 'Tanggal Berobat',
    incidentAt: 'Tanggal & Jam Kejadian',
    biteCount: 'Jumlah Gigitan / Sengatan',
    incidentAddress: 'Alamat Kejadian',
    agentType: 'Jenis Hewan / Tumbuhan',
    antivenomType: 'Jenis Anti Venom',
    antivenomVialCount: 'Jumlah Vial Awal',
    antivenomTotalVials: 'Total Vial Diberikan',
    antivenomAdverseNotes: 'Keterangan Reaksi KIPI SABU',
    dischargeDate: 'Tanggal Pulang / Keluar',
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

function defaultIncidentLocal(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function defaultTodayJakarta(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

export function PaghbtbForm({
    mode = 'create',
    actorRole,
    actorInstitutionId = null,
    actorInstitutionName,
    actorInstitutionCity = null,
    defaultCity,
    kelurahanOptions = [],
    hospitalOptions = [],
    puskesmasOptions = [],
    initialData,
}: {
    mode?: 'create' | 'edit';
    actorRole: Role;
    actorInstitutionId?: string | null;
    actorInstitutionName?: string | null;
    actorInstitutionCity?: string | null;
    defaultCity?: string | null;
    kelurahanOptions?: KelurahanOptionLite[];
    hospitalOptions?: HospitalOptionLite[];
    puskesmasOptions?: PuskesmasOptionLite[];
    initialData?: PaghbtbFormInitialData;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [isDirty, setIsDirty] = useState(false);
    const errorSummaryRef = useRef<HTMLDivElement>(null);

    const isEdit = mode === 'edit' && Boolean(initialData);
    const isRs = actorRole === 'RUMAH_SAKIT';
    const isPuskesmas = actorRole === 'PUSKESMAS';
    const isCityActor = actorRole === 'DINKES' || actorRole === 'ADMIN';

    const birthEndMonth = useMemo(() => new Date(), []);
    const todayJakarta = defaultTodayJakarta();

    const homeCity =
        kelurahanOptions[0]?.kota ||
        actorInstitutionCity ||
        defaultCity ||
        'Kota Cirebon';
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
        const matchedInitKel = initialData?.kelurahan
            ? kelurahanOptions.find(
                  (k) => normArea(k.name) === normArea(initialData.kelurahan),
              )
            : undefined;
        const initKotaMatchesMaster =
            Boolean(initialData?.kota) &&
            (normArea(initialData?.kota) === normHomeCity ||
                kelurahanOptions.some(
                    (k) => normArea(k.kota) === normArea(initialData?.kota),
                ));
        const outside = Boolean(
            isEdit &&
                initialData?.kota &&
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
                initialData?.sourceInstitutionId &&
                puskesmasOptions.some(
                    (p) => p.id === initialData.sourceInstitutionId,
                )
            ) {
                pkmId = initialData.sourceInstitutionId;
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
        let defaultKel = initialData?.kelurahan ?? '';
        let defaultKec = initialData?.kecamatan ?? '';
        let defaultKota = outside
            ? (initialData?.kota ?? '')
            : (matchedInitKel?.kota ?? initialData?.kota ?? homeCity);
        let defaultProv = outside
            ? (initialData?.provinsi ?? '')
            : (matchedInitKel?.provinsi ??
              initialData?.provinsi ??
              homeProvinsi);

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

        const defaultRw = normalizeRtRwCode(initialData?.rw);
        const defaultRt = normalizeRtRwCode(initialData?.rt);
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
        initialData,
        isEdit,
        isPuskesmas,
        kelurahanOptions,
        kelurahansByPuskesmasId,
        puskesmasByKelurahanName,
        puskesmasOptions,
    ]);

    const initialSourceType: 'RS' | 'PUSKESMAS_POLI' | 'DINKES' = (() => {
        if (initialData?.sourceType === 'RS') return 'RS';
        if (initialData?.sourceType === 'PUSKESMAS_POLI')
            return 'PUSKESMAS_POLI';
        if (initialData?.sourceType === 'DINKES') return 'PUSKESMAS_POLI';
        return isRs || isCityActor ? 'RS' : 'PUSKESMAS_POLI';
    })();

    const [sourceType, setSourceType] = useState<
        'RS' | 'PUSKESMAS_POLI' | 'DINKES'
    >(initialSourceType);
    const [sourceInstitutionId, setSourceInstitutionId] = useState(() => {
        if (initialData?.sourceInstitutionId) {
            return initialData.sourceInstitutionId;
        }
        return '';
    });
    const [sourceFacilityName, setSourceFacilityName] = useState(
        initialData?.sourceFacilityName ?? '',
    );
    const [hospitalSelectValue, setHospitalSelectValue] = useState<string>(
        () => {
            if (initialSourceType !== 'RS') return '';
            if (
                initialData?.sourceInstitutionId &&
                hospitalOptions.some(
                    (h) => h.id === initialData.sourceInstitutionId,
                )
            ) {
                return initialData.sourceInstitutionId;
            }
            if (initialData?.sourceFacilityName) return 'MANUAL';
            return hospitalOptions.length === 0 ? 'MANUAL' : '';
        },
    );

    const [medicalRecordNumber, setMedicalRecordNumber] = useState(
        initialData?.medicalRecordNumber ?? '',
    );
    const [patientName, setPatientName] = useState(
        initialData?.patientName ?? '',
    );
    const [stagedAttachments, setStagedAttachments] = useState<
        StagedAttachment[]
    >([]);
    const [uploadingAttachments, setUploadingAttachments] = useState(false);
    const [patientNik, setPatientNik] = useState(initialData?.patientNik ?? '');
    const [patientBirthPlace, setPatientBirthPlace] = useState(
        initialData?.patientBirthPlace ?? '',
    );
    const [patientBirthDate, setPatientBirthDate] = useState(
        initialData?.patientBirthDate ?? '',
    );
    const [patientAge, setPatientAge] = useState(
        initialData ? String(initialData.patientAge) : '',
    );
    const [patientGender, setPatientGender] = useState<'L' | 'P'>(
        initialData?.patientGender ?? 'L',
    );
    const [phonePrimary, setPhonePrimary] = useState(
        initialData?.phonePrimary ?? '',
    );
    const [phoneSecondary, setPhoneSecondary] = useState(
        initialData?.phoneSecondary ?? '',
    );
    const [patientAddress, setPatientAddress] = useState(
        initialData?.patientAddress ?? '',
    );
    const [patientOccupation, setPatientOccupation] = useState(
        initialData?.patientOccupation ?? '',
    );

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
    const [provinsi, setProvinsi] = useState(initialDomicileState.defaultProv);
    const [kota, setKota] = useState(initialDomicileState.defaultKota);
    const [kecamatan, setKecamatan] = useState(initialDomicileState.defaultKec);
    const [kelurahan, setKelurahan] = useState(initialDomicileState.defaultKel);
    const [rt, setRt] = useState(initialDomicileState.defaultRt);
    const [rw, setRw] = useState(initialDomicileState.defaultRw);
    const [latitude, setLatitude] = useState(
        initialData?.latitude != null ? String(initialData.latitude) : '',
    );
    const [longitude, setLongitude] = useState(
        initialData?.longitude != null ? String(initialData.longitude) : '',
    );

    const [treatmentDate, setTreatmentDate] = useState(
        initialData ? (initialData.treatmentDate ?? '') : todayJakarta,
    );
    const [incidentAt, setIncidentAt] = useState(
        initialData?.incidentAt || defaultIncidentLocal(),
    );
    const [incidentSameAsDomicile, setIncidentSameAsDomicile] = useState(
        initialData?.incidentSameAsDomicile ?? true,
    );
    const [incidentAddress, setIncidentAddress] = useState(
        initialData?.incidentAddress ?? '',
    );
    const [incidentKelurahan, setIncidentKelurahan] = useState(
        initialData?.incidentKelurahan ?? '',
    );
    const [incidentKecamatan, setIncidentKecamatan] = useState(
        initialData?.incidentKecamatan ?? '',
    );
    const [incidentKota, setIncidentKota] = useState(
        initialData?.incidentKota ?? '',
    );

    const [agentCategory, setAgentCategory] = useState<PaghbtbAgentCategory>(
        initialData?.agentCategory ?? 'HEWAN_BERBISA',
    );
    const [agentType, setAgentType] = useState<PaghbtbAgentType>(
        (initialData?.agentType as PaghbtbAgentType) ?? 'ULAR_KOBRA',
    );
    const [agentDetail, setAgentDetail] = useState(
        initialData?.agentDetail ?? '',
    );
    const [exposureMechanism, setExposureMechanism] =
        useState<PaghbtbExposureMechanism>(
            initialData?.exposureMechanism ?? 'GIGITAN',
        );
    const [chronology, setChronology] = useState(initialData?.chronology ?? '');
    const [activityAtIncident, setActivityAtIncident] = useState(
        initialData?.activityAtIncident ?? '',
    );
    const [biteCount, setBiteCount] = useState(
        String(initialData?.biteCount ?? 1),
    );
    const [affectedBodyAreas, setAffectedBodyAreas] = useState<string[]>(
        initialData?.affectedBodyAreas ?? [],
    );
    const [affectedBodyDetail, setAffectedBodyDetail] = useState(
        initialData?.affectedBodyDetail ?? '',
    );

    const [envenomationGrade, setEnvenomationGrade] =
        useState<PaghbtbEnvenomationGrade>(
            initialData?.envenomationGrade ?? 'LOKAL',
        );
    const [symptomTags, setSymptomTags] = useState<string[]>(
        initialData?.symptomTags ?? [],
    );
    const [firstAidTags, setFirstAidTags] = useState<string[]>(
        initialData?.firstAidTags ?? [],
    );
    const [igdInitialTreatment, setIgdInitialTreatment] = useState(
        initialData?.igdInitialTreatment ?? '',
    );
    const [carePlan, setCarePlan] = useState<PaghbtbCarePlan>(
        initialData?.carePlan ?? 'RAWAT_JALAN',
    );
    const [dpjpName, setDpjpName] = useState(initialData?.dpjpName ?? '');
    const [dpjpFollowUpTreatment, setDpjpFollowUpTreatment] = useState(
        initialData?.dpjpFollowUpTreatment ?? '',
    );

    const [antivenomGiven, setAntivenomGiven] = useState(
        initialData?.antivenomGiven ?? false,
    );
    const [antivenomType, setAntivenomType] = useState<PaghbtbAntivenomType>(
        initialData?.antivenomType ?? 'SABU_POLIVALEN',
    );
    const [antivenomVialCount, setAntivenomVialCount] = useState(
        initialData?.antivenomVialCount
            ? String(initialData.antivenomVialCount)
            : '2',
    );
    const [antivenomAdministeredAt, setAntivenomAdministeredAt] = useState(
        initialData?.antivenomAdministeredAt ?? '',
    );
    const [antivenomBrand, setAntivenomBrand] = useState(
        initialData?.antivenomBrand ?? 'Biosave / Bio Farma',
    );
    const [antivenomBatch, setAntivenomBatch] = useState(
        initialData?.antivenomBatch ?? '',
    );
    const [antivenomRoute, setAntivenomRoute] = useState<
        'IV_DRIP' | 'IV_BOLUS' | 'IM'
    >(initialData?.antivenomRoute ?? 'IV_DRIP');
    const [antivenomRepeatGiven, setAntivenomRepeatGiven] = useState(
        initialData?.antivenomRepeatGiven ?? false,
    );
    const [antivenomTotalVials, setAntivenomTotalVials] = useState(
        initialData?.antivenomTotalVials
            ? String(initialData.antivenomTotalVials)
            : '',
    );
    const [antivenomAdverseReaction, setAntivenomAdverseReaction] = useState(
        initialData?.antivenomAdverseReaction ?? false,
    );
    const [antivenomAdverseNotes, setAntivenomAdverseNotes] = useState(
        initialData?.antivenomAdverseNotes ?? '',
    );

    const [patientOutcome, setPatientOutcome] = useState<PaghbtbOutcome>(
        initialData?.patientOutcome ?? 'MASIH_DIRAWAT',
    );
    const [dischargeDate, setDischargeDate] = useState(
        initialData?.dischargeDate ?? '',
    );
    const [outcomeNotes, setOutcomeNotes] = useState(
        initialData?.outcomeNotes ?? '',
    );

    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const busy = isPending || uploadingAttachments;

    useEffect(() => {
        if (!isDirty || busy) return;
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [isDirty, busy]);

    const scrollToSection = (id: string) => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const focusFieldByKey = (key: string) => {
        if (typeof document === 'undefined') return;
        const targetId =
            key === 'kelurahan' && !isOutsideCity
                ? 'paghbtb-kelurahan-select'
                : `paghbtb-${key}`;
        const el =
            document.getElementById(targetId) ??
            document.getElementById(`paghbtb-${key}`) ??
            document.getElementById(key);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if ('focus' in el && typeof el.focus === 'function') {
                el.focus({ preventScroll: true });
            }
            return;
        }
        if (
            [
                'treatmentDate',
                'incidentAt',
                'biteCount',
                'agentType',
                'incidentAddress',
            ].includes(key)
        ) {
            scrollToSection('sec-b');
        } else if (
            [
                'antivenomType',
                'antivenomVialCount',
                'antivenomTotalVials',
                'antivenomAdverseNotes',
                'dischargeDate',
            ].includes(key)
        ) {
            scrollToSection('sec-c');
        } else if (
            [
                'sourceType',
                'sourceInstitutionId',
                'sourceFacilityName',
            ].includes(key)
        ) {
            scrollToSection('sec-sumber');
        } else {
            scrollToSection('sec-a');
        }
    };

    const clearFieldError = (field: string) => {
        setFieldErrors((prev) => {
            if (!prev[field]) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
        });
    };

    const markDirty = () => {
        if (!isDirty) setIsDirty(true);
    };

    const activeKelurahan = useMemo(
        () =>
            (selectedKelurahanId
                ? kelurahanOptions.find((k) => k.id === selectedKelurahanId)
                : undefined) ??
            kelurahanOptions.find(
                (k) => normArea(k.name) === normArea(kelurahan),
            ),
        [kelurahanOptions, selectedKelurahanId, kelurahan],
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
        const parsed = parseInt(rw.trim(), 10);
        if (!Number.isInteger(parsed) || parsed < 1) return null;
        return parsed;
    }, [rw]);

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

    const filteredAgentTypes = useMemo(
        () =>
            PAGHBTB_AGENT_TYPES.filter(
                (t) => PAGHBTB_AGENT_META[t].category === agentCategory,
            ),
        [agentCategory],
    );

    const guidance = useMemo(
        () =>
            evaluatePaghbtbClinicalGuidance({
                agentCategory,
                agentType,
                envenomationGrade,
                symptomTags,
            }),
        [agentCategory, agentType, envenomationGrade, symptomTags],
    );

    const normalizePhone = (v: string) => {
        const clean = v.replace(/[\s\-()]/g, '');
        if (clean.startsWith('+62')) return `62${clean.slice(3)}`;
        if (clean.startsWith('0')) return `62${clean.slice(1)}`;
        return clean;
    };

    const hasTwoDistinctPhones = useMemo(() => {
        const p1 = normalizePhone(phonePrimary);
        const p2 = normalizePhone(phoneSecondary);
        return p1.length >= 9 && p2.length >= 9 && p1 !== p2;
    }, [phonePrimary, phoneSecondary]);

    const nikDigits = patientNik.replace(/\D/g, '').length;
    const isValid16Nik = nikDigits === 16;

    const calculatedAgeFromDob = useMemo(() => {
        if (!patientBirthDate || !patientBirthDate.trim()) return null;
        return calculateAgeFromBirthDate(patientBirthDate);
    }, [patientBirthDate]);

    const toggleTag = (
        list: string[],
        setter: (next: string[]) => void,
        key: string,
    ) => {
        markDirty();
        setter(
            list.includes(key)
                ? list.filter((item) => item !== key)
                : [...list, key],
        );
    };

    const handleBirthDateChange = (val: string) => {
        markDirty();
        setPatientBirthDate(val);
        clearFieldError('patientBirthDate');
        if (!val) return;
        const dob = new Date(val);
        if (Number.isNaN(dob.getTime())) return;
        const ref = incidentAt ? new Date(incidentAt) : new Date();
        let age = ref.getFullYear() - dob.getFullYear();
        const m = ref.getMonth() - dob.getMonth();
        if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) age--;
        if (age >= 0 && age <= 130) {
            setPatientAge(String(age));
            clearFieldError('patientAge');
        }
    };

    const handleCategoryChange = (nextCat: PaghbtbAgentCategory) => {
        markDirty();
        setAgentCategory(nextCat);
        const firstMatch = PAGHBTB_AGENT_TYPES.find(
            (t) => PAGHBTB_AGENT_META[t].category === nextCat,
        );
        if (firstMatch) setAgentType(firstMatch);
        clearFieldError('agentType');
        if (nextCat === 'TUMBUHAN_JAMUR_BERACUN') {
            setExposureMechanism('TERTELAN_KONSUMSI');
            setEnvenomationGrade('KERACUNAN_TUMBUHAN_JAMUR');
            setAntivenomGiven(false);
        } else {
            setExposureMechanism('GIGITAN');
            if (envenomationGrade === 'KERACUNAN_TUMBUHAN_JAMUR') {
                setEnvenomationGrade('LOKAL');
            }
        }
    };

    const applyPuskesmasSelection = (pkmId: string) => {
        markDirty();
        setSelectedPuskesmasId(pkmId);
        setManualRtRwOverride(false);
        setRw('');
        setRt('');

        if (!pkmId) {
            setSelectedKelurahanId('');
            setKelurahan('');
            setKecamatan('');
            setKota(homeCity);
            setProvinsi(homeProvinsi);
            return;
        }

        const pkm = puskesmasOptions.find((p) => p.id === pkmId);
        const matchedKels = kelurahansByPuskesmasId.get(pkmId) ?? [];
        const nextKota = matchedKels[0]?.kota ?? pkm?.city ?? homeCity;
        const nextProv = matchedKels[0]?.provinsi ?? homeProvinsi;
        setKota(nextKota);
        setProvinsi(nextProv);
        clearFieldError('kota');
        clearFieldError('provinsi');

        if (matchedKels.length === 1) {
            const single = matchedKels[0];
            setSelectedKelurahanId(single.id);
            setKelurahan(single.name);
            setKecamatan(single.kecamatan);
            clearFieldError('kelurahan');
            clearFieldError('kecamatan');
        } else if (matchedKels.length > 1) {
            setSelectedKelurahanId('');
            setKelurahan('');
            const uniqueKecs = new Set(
                matchedKels.map((k) => normArea(k.kecamatan)),
            );
            setKecamatan(
                uniqueKecs.size === 1 ? matchedKels[0].kecamatan : '',
            );
            if (uniqueKecs.size === 1) clearFieldError('kecamatan');
        } else {
            setSelectedKelurahanId('');
            setKelurahan('');
            setKecamatan('');
        }
    };

    const applyKelurahanSelection = (kelId: string) => {
        markDirty();
        setSelectedKelurahanId(kelId);
        setManualRtRwOverride(false);
        setRw('');
        setRt('');

        if (!kelId) {
            setKelurahan('');
            setKecamatan('');
            setKota(homeCity);
            setProvinsi(homeProvinsi);
            return;
        }

        const opt = kelurahanOptions.find((k) => k.id === kelId);
        if (!opt) return;

        setKelurahan(opt.name);
        setKecamatan(opt.kecamatan);
        setKota(opt.kota);
        setProvinsi(opt.provinsi);
        clearFieldError('kelurahan');
        clearFieldError('kecamatan');
        clearFieldError('kota');
        clearFieldError('provinsi');

        const ownerPkm = puskesmasByKelurahanName.get(normArea(opt.name));
        if (ownerPkm) {
            setSelectedPuskesmasId(ownerPkm.id);
        }
    };

    const handleOutsideWilayahSelect = (sel: WilayahSelection) => {
        markDirty();
        setProvinsi(sel.provinsi ?? '');
        setKota(sel.kota ?? '');
        if (sel.provinsi) clearFieldError('provinsi');
        if (sel.kota) clearFieldError('kota');
    };

    const switchDomicileMode = (nextOutside: boolean) => {
        if (nextOutside === isOutsideCity) return;
        markDirty();
        setIsOutsideCity(nextOutside);
        if (nextOutside) {
            setManualRtRwOverride(true);
            setSelectedKelurahanId('');
            setKelurahan('');
            setKecamatan('');
            setKota('');
            setProvinsi('');
            setRw('');
            setRt('');
            clearFieldError('kelurahan');
            clearFieldError('kecamatan');
            clearFieldError('kota');
            clearFieldError('provinsi');
            return;
        }

        setManualRtRwOverride(false);
        const preferredPkm =
            selectedPuskesmasId ||
            (isCityActor &&
            sourceType === 'PUSKESMAS_POLI' &&
            sourceInstitutionId
                ? sourceInstitutionId
                : '') ||
            (isPuskesmas && actorInstitutionId ? actorInstitutionId : '');
        if (preferredPkm) {
            applyPuskesmasSelection(preferredPkm);
        } else {
            setSelectedKelurahanId('');
            setKelurahan('');
            setKecamatan('');
            setKota(homeCity);
            setProvinsi(homeProvinsi);
            setRw('');
            setRt('');
        }
    };

    const selectSourceType = (next: 'PUSKESMAS_POLI' | 'RS') => {
        markDirty();
        setSourceType(next);
        clearFieldError('sourceType');
        clearFieldError('sourceInstitutionId');
        clearFieldError('sourceFacilityName');
        if (next === 'PUSKESMAS_POLI') {
            setHospitalSelectValue('');
            if (isPuskesmas && actorInstitutionId) {
                setSourceInstitutionId(actorInstitutionId);
                setSourceFacilityName(actorInstitutionName ?? '');
            } else {
                setSourceInstitutionId('');
                setSourceFacilityName('');
            }
        } else {
            setHospitalSelectValue(hospitalOptions.length === 0 ? 'MANUAL' : '');
            setSourceInstitutionId('');
            setSourceFacilityName('');
        }
    };

    const buildPayload = (
        submitMode: 'DRAFT' | 'SUBMIT',
        overrides: Partial<Record<string, unknown>> = {},
    ) => {
        const cleanSourceInstId =
            sourceInstitutionId &&
            sourceInstitutionId !== 'MANUAL' &&
            sourceInstitutionId !== 'DINKES_SELF'
                ? sourceInstitutionId
                : undefined;

        return {
            submitMode,
            medicalRecordNumber: medicalRecordNumber || undefined,
            patientName,
            patientNik: patientNik || undefined,
            patientBirthPlace: patientBirthPlace || undefined,
            patientBirthDate: patientBirthDate || undefined,
            patientAge: patientAge ? Number(patientAge) : undefined,
            patientGender,
            phonePrimary: phonePrimary || undefined,
            phoneSecondary: phoneSecondary || undefined,
            patientAddress: patientAddress || undefined,
            patientOccupation: patientOccupation || undefined,
            provinsi: provinsi || undefined,
            kota: kota || undefined,
            kecamatan: kecamatan || undefined,
            kelurahan: kelurahan || undefined,
            rt: rt || undefined,
            rw: rw || undefined,
            latitude: latitude.trim() || undefined,
            longitude: longitude.trim() || undefined,
            treatmentDate: treatmentDate || undefined,
            incidentAt,
            incidentSameAsDomicile,
            incidentAddress: !incidentSameAsDomicile
                ? incidentAddress || undefined
                : undefined,
            incidentKelurahan: !incidentSameAsDomicile
                ? incidentKelurahan || undefined
                : undefined,
            incidentKecamatan: !incidentSameAsDomicile
                ? incidentKecamatan || undefined
                : undefined,
            incidentKota: !incidentSameAsDomicile
                ? incidentKota || undefined
                : undefined,
            agentCategory,
            agentType,
            agentDetail: agentDetail || undefined,
            chronology: chronology || undefined,
            activityAtIncident: activityAtIncident || undefined,
            exposureMechanism,
            biteCount: biteCount === '' ? 0 : Number(biteCount),
            affectedBodyAreas,
            affectedBodyDetail: affectedBodyDetail || undefined,
            envenomationGrade,
            symptomTags,
            firstAidTags,
            igdInitialTreatment: igdInitialTreatment || undefined,
            carePlan,
            dpjpName: dpjpName || undefined,
            dpjpFollowUpTreatment: dpjpFollowUpTreatment || undefined,
            antivenomGiven,
            antivenomType: antivenomGiven ? antivenomType : undefined,
            antivenomVialCount:
                antivenomGiven && antivenomVialCount
                    ? Number(antivenomVialCount)
                    : undefined,
            antivenomAdministeredAt:
                antivenomGiven && antivenomAdministeredAt
                    ? antivenomAdministeredAt
                    : undefined,
            antivenomBrand:
                antivenomGiven && antivenomBrand ? antivenomBrand : undefined,
            antivenomBatch:
                antivenomGiven && antivenomBatch ? antivenomBatch : undefined,
            antivenomRoute: antivenomGiven ? antivenomRoute : undefined,
            antivenomRepeatGiven: antivenomGiven ? antivenomRepeatGiven : false,
            antivenomTotalVials:
                antivenomGiven && antivenomTotalVials
                    ? Number(antivenomTotalVials)
                    : antivenomGiven && antivenomVialCount
                      ? Number(antivenomVialCount)
                      : undefined,
            antivenomAdverseReaction: antivenomGiven
                ? antivenomAdverseReaction
                : false,
            antivenomAdverseNotes:
                antivenomGiven && antivenomAdverseReaction
                    ? antivenomAdverseNotes || undefined
                    : undefined,
            patientOutcome,
            dischargeDate: dischargeDate || undefined,
            outcomeNotes: outcomeNotes || undefined,
            sourceType,
            sourceInstitutionId: cleanSourceInstId,
            sourceFacilityName: sourceFacilityName.trim() || undefined,
            ...overrides,
        };
    };

    const validateSingleField = (
        field: string,
        overrides: Partial<Record<string, unknown>> = {},
    ) => {
        const res = createPaghbtbReportSchema.safeParse(
            buildPayload('SUBMIT', overrides),
        );
        if (res.success) {
            clearFieldError(field);
            return;
        }
        const issue = res.error.issues.find(
            (i) => String(i.path[0] ?? '') === field,
        );
        if (issue) {
            setFieldErrors((prev) => ({ ...prev, [field]: issue.message }));
        } else {
            clearFieldError(field);
        }
    };

    const submitForm = (submitMode: 'DRAFT' | 'SUBMIT') => {
        const payload = buildPayload(submitMode);
        const clientCheck = createPaghbtbReportSchema.safeParse(payload);
        if (!clientCheck.success) {
            const nextErrors: Record<string, string> = {};
            for (const issue of clientCheck.error.issues) {
                const key = String(issue.path[0] ?? 'form');
                if (!nextErrors[key]) nextErrors[key] = issue.message;
            }
            setFieldErrors(nextErrors);
            const invalidKeys = Object.keys(nextErrors);
            const firstMsg =
                clientCheck.error.issues[0]?.message ??
                'Periksa kembali kolom yang wajib diisi.';
            toast.error(firstMsg);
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
            const firstKey =
                FIELD_ORDER.find((k) => Boolean(nextErrors[k])) ??
                invalidKeys[0];
            if (firstKey) {
                focusFieldByKey(firstKey);
            }
            return;
        }
        setFieldErrors({});
        setIsDirty(false);

        startTransition(async () => {
            const res =
                mode === 'edit' && initialData
                    ? await updatePaghbtbAction(initialData.id, payload)
                    : await createPaghbtbAction(payload);

            if (!res.ok) {
                setIsDirty(true);
                toast.error(res.error);
                return;
            }
            if (mode !== 'edit') {
                const pendingFiles = stagedAttachments.filter(
                    (item) => item.status !== 'done',
                );
                let failedUploads = 0;

                if (pendingFiles.length > 0 && res.data.id) {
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
                            { paghbtbReportId: res.data.id },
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
                        `Laporan PAGHBTB ${res.data.reportNumber} tersimpan, namun ${failedUploads} lampiran gagal diunggah. Anda bisa mengunggah ulang dari halaman detail laporan.`,
                    );
                } else {
                    toast.success(
                        submitMode === 'DRAFT'
                            ? `Draf PAGHBTB ${res.data.reportNumber} tersimpan`
                            : `Laporan PAGHBTB ${res.data.reportNumber} berhasil dikirim`,
                    );
                }
            } else {
                toast.success(
                    submitMode === 'DRAFT'
                        ? `Draf PAGHBTB ${res.data.reportNumber} tersimpan`
                        : `Laporan PAGHBTB ${res.data.reportNumber} berhasil dikirim`,
                );
            }
            router.push(`/paghbtb/${res.data.id}`);
            router.refresh();
        });
    };

    const errorEntries = useMemo(() => {
        const list: Array<{ key: string; label: string; message: string }> = [];
        const seen = new Set<string>();
        for (const k of FIELD_ORDER) {
            const msg = fieldErrors[k];
            if (msg) {
                seen.add(k);
                list.push({
                    key: k,
                    label: FIELD_LABELS[k] ?? k,
                    message: msg,
                });
            }
        }
        for (const [k, msg] of Object.entries(fieldErrors)) {
            if (seen.has(k) || !msg) continue;
            list.push({
                key: k,
                label: FIELD_LABELS[k] ?? k,
                message: msg,
            });
        }
        return list;
    }, [fieldErrors]);

    const identityDone = Boolean(
        patientName.trim().length >= 2 &&
            (Boolean(patientBirthDate) || patientAge.trim().length > 0) &&
            hasTwoDistinctPhones &&
            patientAddress.trim().length >= 3 &&
            kelurahan.trim().length > 0 &&
            kecamatan.trim().length > 0 &&
            kota.trim().length > 0 &&
            provinsi.trim().length > 0,
    );

    const steps = useMemo<FormStep[]>(
        () => [
            {
                id: 'sec-sumber',
                num: 1,
                label: 'Sumber Laporan',
                done: Boolean(sourceType),
            },
            {
                id: 'sec-a',
                num: 2,
                label: 'Identitas & Domisili',
                done: identityDone,
            },
            {
                id: 'sec-b',
                num: 3,
                label: 'Kejadian & Agen',
                done: Boolean(agentType) && Boolean(incidentAt),
            },
            {
                id: 'sec-c',
                num: 4,
                label: 'Klinis & SABU',
                done: Boolean(envenomationGrade) && symptomTags.length > 0,
            },
            {
                id: 'sec-lampiran',
                num: 5,
                label: 'Lampiran',
                done: stagedAttachments.length > 0,
            },
        ],
        [
            sourceType,
            identityDone,
            agentType,
            incidentAt,
            envenomationGrade,
            symptomTags,
            stagedAttachments,
        ],
    );

    const checklist = useMemo<PaghbtbChecklistItem[]>(
        () =>
            steps.map((s) => ({
                key: s.id,
                label: s.label,
                done: s.done,
                sectionId: s.id,
                optional: s.id === 'sec-lampiran',
            })),
        [steps],
    );

    return (
        <form
            noValidate
            onSubmit={(e) => {
                e.preventDefault();
                submitForm('SUBMIT');
            }}
            className="space-y-5 pb-20 sm:pb-6"
        >
            <StepNavigator
                steps={steps}
                className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
                <div className="min-w-0 space-y-5 lg:col-start-1">
                    <InputErrorBanner
                        module="PAGHBTB"
                        entityId={initialData?.id}
                        kelurahanOptions={kelurahanOptions}
                        values={{
                            patientNik,
                            patientName,
                            kelurahan,
                            kecamatan,
                            incidentAt,
                            treatmentDate,
                            antivenomGiven,
                            antivenomVialCount,
                            antivenomTotalVials,
                            antivenomAdministeredAt,
                        }}
                    />
                    <SmartTriageBanner
                        module="PAGHBTB"
                        excludeReportId={initialData?.id}
                        values={{
                            patientNik,
                            patientName,
                            kelurahan,
                            incidentAt,
                            envenomationGrade,
                            antivenomGiven,
                        }}
                    />
                    <VenomousIdentifier
                        onSelect={(res) => {
                            markDirty();
                            if (
                                (PAGHBTB_AGENT_TYPES as readonly string[]).includes(
                                    res.agentType,
                                )
                            ) {
                                setAgentType(res.agentType as PaghbtbAgentType);
                            }
                            setAgentDetail(res.agentDetail);
                            if (
                                res.envenomationHint &&
                                (PAGHBTB_ENVENOMATION_GRADES as readonly string[]).includes(
                                    res.envenomationHint,
                                )
                            ) {
                                setEnvenomationGrade(
                                    res.envenomationHint as PaghbtbEnvenomationGrade,
                                );
                            }
                        }}
                    />
                    {errorEntries.length > 0 && (
                        <div
                            ref={errorSummaryRef}
                            tabIndex={-1}
                            role="alert"
                            aria-labelledby="paghbtb-error-summary-title"
                            className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] p-4 text-[13px] text-[var(--pill-negative-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--negative)]/40"
                        >
                            <p
                                id="paghbtb-error-summary-title"
                                className="flex items-center gap-2 font-semibold"
                            >
                                <AlertTriangle
                                    className="size-4 shrink-0 text-[var(--negative)]"
                                    aria-hidden
                                />
                                Periksa kembali isian berikut
                            </p>
                            <ul className="mt-2 space-y-1 pl-6">
                                {errorEntries.map((item) => (
                                    <li key={item.key} className="list-disc">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                focusFieldByKey(item.key)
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
                        </div>
                    )}

                    {/* 1. Sumber Pelaporan Kasus (Faskes Penemu) */}
                    <PaghbtbFormSection
                        id="sec-sumber"
                        title="1. Sumber Pelaporan Kasus (Faskes Penemu)"
                        hint="Identitas fasilitas kesehatan penemu pertama kasus PAGHBTB."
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
                                        <Building2
                                            className="size-5"
                                            aria-hidden
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-[14.5px] font-semibold text-foreground">
                                                {actorInstitutionName ||
                                                    'Rumah Sakit'}
                                            </p>
                                            <span className="rounded-full border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                                Faskes Rumah Sakit
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                                            Sumber pelaporan otomatis sesuai
                                            akun Rumah Sakit Anda; kasus
                                            diteruskan ke Puskesmas wilayah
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
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <button
                                            type="button"
                                            aria-pressed={
                                                sourceType === 'PUSKESMAS_POLI'
                                            }
                                            onClick={() =>
                                                selectSourceType(
                                                    'PUSKESMAS_POLI',
                                                )
                                            }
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
                                                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                    <span>
                                                        Puskesmas (Poli / IGD)
                                                    </span>
                                                    {sourceType ===
                                                        'PUSKESMAS_POLI' && (
                                                        <span className="rounded bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                                                            Aktif
                                                        </span>
                                                    )}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                                    {isCityActor
                                                        ? 'Catat sebagai temuan langsung dari Puskesmas.'
                                                        : `Temuan langsung ${actorInstitutionName || 'Puskesmas Anda'}.`}
                                                </p>
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            aria-pressed={sourceType === 'RS'}
                                            onClick={() =>
                                                selectSourceType('RS')
                                            }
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
                                                    <span>
                                                        Sumber Rumah Sakit (RS)
                                                    </span>
                                                    {sourceType === 'RS' && (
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

                                {sourceType === 'RS' && (
                                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {hospitalOptions.length > 0 && (
                                            <PaghbtbFormRow
                                                label="Pilih Rumah Sakit Penemu"
                                                htmlFor="paghbtb-sourceInstitutionId"
                                                error={
                                                    hospitalSelectValue !==
                                                    'MANUAL'
                                                        ? fieldErrors.sourceInstitutionId
                                                        : undefined
                                                }
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-sourceInstitutionId"
                                                        value={
                                                            hospitalSelectValue
                                                        }
                                                        onChange={(e) => {
                                                            markDirty();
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
                                                                    val ===
                                                                    'MANUAL'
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
                                                                clearFieldError(
                                                                    'sourceInstitutionId',
                                                                );
                                                                clearFieldError(
                                                                    'sourceFacilityName',
                                                                );
                                                            }
                                                        }}
                                                        className={
                                                            NATIVE_SELECT_CLS
                                                        }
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
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </PaghbtbFormRow>
                                        )}

                                        {(hospitalSelectValue === 'MANUAL' ||
                                            hospitalOptions.length === 0) && (
                                            <PaghbtbFormRow
                                                label="Nama Rumah Sakit / Faskes Penemu (Manual)"
                                                htmlFor="paghbtb-sourceFacilityName"
                                                error={
                                                    fieldErrors.sourceFacilityName
                                                }
                                            >
                                                <Input
                                                    id="paghbtb-sourceFacilityName"
                                                    value={sourceFacilityName}
                                                    onChange={(e) => {
                                                        markDirty();
                                                        setSourceInstitutionId(
                                                            '',
                                                        );
                                                        setSourceFacilityName(
                                                            e.target.value,
                                                        );
                                                        clearFieldError(
                                                            'sourceFacilityName',
                                                        );
                                                    }}
                                                    placeholder="Contoh: RSUD Gunung Jati / Klinik Mitra Sehat"
                                                />
                                            </PaghbtbFormRow>
                                        )}
                                    </div>
                                )}

                                {sourceType === 'PUSKESMAS_POLI' && (
                                    <div className="rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                        {isCityActor &&
                                        puskesmasOptions.length > 0 ? (
                                            <PaghbtbFormRow
                                                label="Pilih Puskesmas Penemu (Opsional)"
                                                htmlFor="paghbtb-source-pkm"
                                                hint="Memilih Puskesmas akan mengisi wilayah domisili secara otomatis."
                                                hintId="paghbtb-source-pkm-hint"
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-source-pkm"
                                                        aria-describedby="paghbtb-source-pkm-hint"
                                                        value={
                                                            sourceInstitutionId
                                                        }
                                                        onChange={(e) => {
                                                            markDirty();
                                                            const val =
                                                                e.target.value;
                                                            const chosen =
                                                                puskesmasOptions.find(
                                                                    (p) =>
                                                                        p.id ===
                                                                        val,
                                                                );
                                                            setSourceInstitutionId(
                                                                val,
                                                            );
                                                            setSourceFacilityName(
                                                                chosen?.name ??
                                                                    '',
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
                                            </PaghbtbFormRow>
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
                    </PaghbtbFormSection>

                    {/* 2. Identitas Pasien & Domisili */}
                    <PaghbtbFormSection
                        id="sec-a"
                        title="2. Identitas Pasien & Domisili"
                        hint="Sesuai formulir PAGHBTB Kemenkes RI: Nama, NIK, TTL, minimal 2 nomor HP berbeda, dan alamat domisili."
                        icon={<User className="size-4" aria-hidden />}
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Nama Lengkap Pasien"
                                    htmlFor="paghbtb-patientName"
                                    required
                                    error={fieldErrors.patientName}
                                    errorId="paghbtb-patientName-err"
                                >
                                    <Input
                                        id="paghbtb-patientName"
                                        required
                                        autoComplete="name"
                                        spellCheck={false}
                                        value={patientName}
                                        aria-invalid={
                                            Boolean(fieldErrors.patientName) ||
                                            undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.patientName
                                                ? 'paghbtb-patientName-err'
                                                : undefined
                                        }
                                        onChange={(e) => {
                                            markDirty();
                                            const val = e.target.value;
                                            setPatientName(val);
                                            if (fieldErrors.patientName) {
                                                validateSingleField(
                                                    'patientName',
                                                    { patientName: val },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('patientName')
                                        }
                                        placeholder="Nama lengkap sesuai KTP / KK"
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="NIK (Opsional)"
                                    htmlFor="paghbtb-patientNik"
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
                                    error={fieldErrors.patientNik}
                                    errorId="paghbtb-patientNik-err"
                                >
                                    <PatternFormat
                                        id="paghbtb-patientNik"
                                        value={patientNik}
                                        onValueChange={(val) => {
                                            markDirty();
                                            setPatientNik(val.value);
                                            if (fieldErrors.patientNik) {
                                                validateSingleField(
                                                    'patientNik',
                                                    {
                                                        patientNik:
                                                            val.value ||
                                                            undefined,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('patientNik')
                                        }
                                        format="#### #### #### ####"
                                        inputMode="numeric"
                                        placeholder="3274 0123 4567 8901"
                                        aria-invalid={
                                            Boolean(fieldErrors.patientNik) ||
                                            undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.patientNik
                                                ? 'paghbtb-patientNik-err'
                                                : undefined
                                        }
                                        className={cn(
                                            'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-base text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 sm:text-[13.5px]',
                                            fieldErrors.patientNik &&
                                                'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                        )}
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <fieldset
                                    id="paghbtb-patientGender"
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
                                                patientGender === opt.value;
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
                                                        name="patientGender"
                                                        value={opt.value}
                                                        checked={active}
                                                        onChange={() => {
                                                            markDirty();
                                                            setPatientGender(
                                                                opt.value,
                                                            );
                                                        }}
                                                        className="sr-only"
                                                    />
                                                    {opt.label}
                                                </label>
                                            );
                                        })}
                                    </div>
                                </fieldset>

                                <PaghbtbFormRow
                                    label="No. Rekam Medis (Opsional)"
                                    htmlFor="paghbtb-medicalRecordNumber"
                                >
                                    <Input
                                        id="paghbtb-medicalRecordNumber"
                                        value={medicalRecordNumber}
                                        onChange={(e) => {
                                            markDirty();
                                            setMedicalRecordNumber(
                                                e.target.value,
                                            );
                                        }}
                                        placeholder="No. RM Faskes"
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Pekerjaan (Opsional)"
                                    htmlFor="paghbtb-patientOccupation"
                                >
                                    <Input
                                        id="paghbtb-patientOccupation"
                                        value={patientOccupation}
                                        onChange={(e) => {
                                            markDirty();
                                            setPatientOccupation(
                                                e.target.value,
                                            );
                                        }}
                                        placeholder="Contoh: Petani, Pelajar"
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <PaghbtbFormRow
                                    label="Tempat Lahir (TTL)"
                                    htmlFor="paghbtb-patientBirthPlace"
                                >
                                    <Input
                                        id="paghbtb-patientBirthPlace"
                                        value={patientBirthPlace}
                                        onChange={(e) => {
                                            markDirty();
                                            setPatientBirthPlace(
                                                e.target.value,
                                            );
                                        }}
                                        placeholder="Kota / Kabupaten lahir"
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Tanggal Lahir (TTL)"
                                    htmlFor="paghbtb-patientBirthDate"
                                    error={fieldErrors.patientBirthDate}
                                    errorId="paghbtb-patientBirthDate-err"
                                >
                                    <DateField
                                        id="paghbtb-patientBirthDate"
                                        value={patientBirthDate}
                                        onChange={handleBirthDateChange}
                                        captionLayout="dropdown"
                                        startMonth={BIRTH_START_MONTH}
                                        endMonth={birthEndMonth}
                                        placeholder="Pilih tgl lahir"
                                        className="mt-0"
                                        aria-invalid={
                                            fieldErrors.patientBirthDate
                                                ? true
                                                : undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.patientBirthDate
                                                ? 'paghbtb-patientBirthDate-err'
                                                : undefined
                                        }
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Umur"
                                    htmlFor="paghbtb-patientAge"
                                    required
                                    badge={
                                        calculatedAgeFromDob !== null &&
                                        calculatedAgeFromDob.years === 0 ? (
                                            <span className="rounded bg-[var(--pill-info-bg)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--pill-info-ink)]">
                                                Bayi (
                                                {calculatedAgeFromDob.months}{' '}
                                                bln)
                                            </span>
                                        ) : undefined
                                    }
                                    error={fieldErrors.patientAge}
                                    errorId="paghbtb-patientAge-err"
                                >
                                    <div className="relative">
                                        <Input
                                            id="paghbtb-patientAge"
                                            type="text"
                                            inputMode="numeric"
                                            required
                                            value={patientAge}
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.patientAge,
                                                ) || undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.patientAge
                                                    ? 'paghbtb-patientAge-err'
                                                    : undefined
                                            }
                                            onChange={(e) => {
                                                markDirty();
                                                const digits =
                                                    e.target.value.replace(
                                                        /\D/g,
                                                        '',
                                                    );
                                                setPatientAge(digits);
                                                clearFieldError('patientAge');
                                            }}
                                            onBlur={() =>
                                                validateSingleField(
                                                    'patientAge',
                                                )
                                            }
                                            placeholder="Otomatis dari tgl lahir"
                                            className="pr-16 font-mono tabular-nums"
                                        />
                                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] font-medium text-muted-foreground">
                                            Tahun
                                        </span>
                                    </div>
                                </PaghbtbFormRow>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="No. Handphone 1 (Utama)"
                                    htmlFor="paghbtb-phonePrimary"
                                    required
                                    hint="Wajib berbeda dengan No. HP 2."
                                    hintId="paghbtb-phonePrimary-hint"
                                    error={fieldErrors.phonePrimary}
                                    errorId="paghbtb-phonePrimary-err"
                                >
                                    <Input
                                        id="paghbtb-phonePrimary"
                                        type="tel"
                                        inputMode="tel"
                                        autoComplete="tel"
                                        required
                                        value={phonePrimary}
                                        aria-invalid={
                                            Boolean(fieldErrors.phonePrimary) ||
                                            undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.phonePrimary
                                                ? 'paghbtb-phonePrimary-hint paghbtb-phonePrimary-err'
                                                : 'paghbtb-phonePrimary-hint'
                                        }
                                        onChange={(e) => {
                                            markDirty();
                                            const val = e.target.value;
                                            setPhonePrimary(val);
                                            if (fieldErrors.phonePrimary) {
                                                validateSingleField(
                                                    'phonePrimary',
                                                    {
                                                        phonePrimary:
                                                            val || undefined,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField('phonePrimary')
                                        }
                                        placeholder="0812xxxxxxxx"
                                        className="font-mono text-base sm:text-[13.5px]"
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="No. Handphone 2 (Keluarga / Cadangan)"
                                    htmlFor="paghbtb-phoneSecondary"
                                    required
                                    hint="Wajib minimal 2 nomor HP berbeda."
                                    hintId="paghbtb-phoneSecondary-hint"
                                    error={fieldErrors.phoneSecondary}
                                    errorId="paghbtb-phoneSecondary-err"
                                >
                                    <Input
                                        id="paghbtb-phoneSecondary"
                                        type="tel"
                                        inputMode="tel"
                                        required
                                        value={phoneSecondary}
                                        aria-invalid={
                                            Boolean(
                                                fieldErrors.phoneSecondary,
                                            ) || undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.phoneSecondary
                                                ? 'paghbtb-phoneSecondary-hint paghbtb-phoneSecondary-err'
                                                : 'paghbtb-phoneSecondary-hint'
                                        }
                                        onChange={(e) => {
                                            markDirty();
                                            const val = e.target.value;
                                            setPhoneSecondary(val);
                                            if (fieldErrors.phoneSecondary) {
                                                validateSingleField(
                                                    'phoneSecondary',
                                                    {
                                                        phoneSecondary:
                                                            val || undefined,
                                                    },
                                                );
                                            }
                                        }}
                                        onBlur={() =>
                                            validateSingleField(
                                                'phoneSecondary',
                                            )
                                        }
                                        placeholder="0813xxxxxxxx"
                                        className="font-mono text-base sm:text-[13.5px]"
                                    />
                                </PaghbtbFormRow>
                            </div>
                        </div>

                        {/* Sub-block B: Alamat & Domisili */}
                        <PaghbtbSubBlockHeader title="Alamat & Domisili" />
                        <div className="space-y-4">
                            <PaghbtbFormRow
                                label="Alamat Lengkap Domisili"
                                htmlFor="paghbtb-patientAddress"
                                required
                                error={fieldErrors.patientAddress}
                                errorId="paghbtb-patientAddress-err"
                            >
                                <Textarea
                                    id="paghbtb-patientAddress"
                                    required
                                    rows={2}
                                    value={patientAddress}
                                    aria-invalid={
                                        Boolean(fieldErrors.patientAddress) ||
                                        undefined
                                    }
                                    aria-describedby={
                                        fieldErrors.patientAddress
                                            ? 'paghbtb-patientAddress-err'
                                            : undefined
                                    }
                                    onChange={(e) => {
                                        markDirty();
                                        setPatientAddress(e.target.value);
                                        clearFieldError('patientAddress');
                                    }}
                                    onBlur={() =>
                                        validateSingleField('patientAddress')
                                    }
                                    placeholder="Nama jalan, nomor rumah, blok/dusun..."
                                    className="min-h-[68px] text-base sm:text-[13.5px]"
                                />
                            </PaghbtbFormRow>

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
                                                provinsi,
                                                kota,
                                            }}
                                            onSelect={handleOutsideWilayahSelect}
                                            required
                                            provinsiError={fieldErrors.provinsi}
                                            kotaError={fieldErrors.kota}
                                        />
                                    </div>
                                ) : (
                                    kelurahanOptions.length > 0 && (
                                        <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:grid-cols-2">
                                            <PaghbtbFormRow
                                                label="Puskesmas Wilayah"
                                                htmlFor="paghbtb-puskesmas-domisili"
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-puskesmas-domisili"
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
                                            </PaghbtbFormRow>

                                            <PaghbtbFormRow
                                                label="Kelurahan / Desa Domisili"
                                                htmlFor="paghbtb-kelurahan-select"
                                                required
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-kelurahan-select"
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
                                                                (fieldErrors.kelurahan ||
                                                                    fieldErrors.kecamatan) &&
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
                                                                        ) => (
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
                                                                                ·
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
                                                                            (
                                                                                opt,
                                                                            ) => (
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
                                                                                    ·
                                                                                    Kec.{' '}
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
                                                            kelurahanOptions.map(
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
                                                            )
                                                        )}
                                                    </select>
                                                    <ChevronDown
                                                        aria-hidden
                                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                                    />
                                                </div>
                                            </PaghbtbFormRow>
                                        </div>
                                    )
                                )}

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <PaghbtbFormRow
                                        label="Kelurahan / Desa"
                                        htmlFor="paghbtb-kelurahan"
                                        required
                                        locked={lockInCityDomicile}
                                        error={fieldErrors.kelurahan}
                                        errorId="paghbtb-kelurahan-err"
                                    >
                                        <Input
                                            id="paghbtb-kelurahan"
                                            required
                                            readOnly={lockInCityDomicile}
                                            value={kelurahan}
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.kelurahan,
                                                ) || undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.kelurahan
                                                    ? 'paghbtb-kelurahan-err'
                                                    : undefined
                                            }
                                            onChange={(e) => {
                                                markDirty();
                                                setKelurahan(e.target.value);
                                                clearFieldError('kelurahan');
                                            }}
                                            placeholder={
                                                lockInCityDomicile
                                                    ? 'Otomatis dari pilihan kelurahan'
                                                    : 'Ketik nama kelurahan / desa'
                                            }
                                            className={cn(
                                                lockInCityDomicile &&
                                                    READONLY_INPUT_CLS,
                                            )}
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Kecamatan"
                                        htmlFor="paghbtb-kecamatan"
                                        required
                                        locked={lockInCityDomicile}
                                        error={fieldErrors.kecamatan}
                                        errorId="paghbtb-kecamatan-err"
                                    >
                                        <Input
                                            id="paghbtb-kecamatan"
                                            required
                                            readOnly={lockInCityDomicile}
                                            value={kecamatan}
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.kecamatan,
                                                ) || undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.kecamatan
                                                    ? 'paghbtb-kecamatan-err'
                                                    : undefined
                                            }
                                            onChange={(e) => {
                                                markDirty();
                                                setKecamatan(e.target.value);
                                                clearFieldError('kecamatan');
                                            }}
                                            placeholder={
                                                lockInCityDomicile
                                                    ? 'Otomatis dari Puskesmas / kelurahan'
                                                    : 'Ketik nama kecamatan'
                                            }
                                            className={cn(
                                                lockInCityDomicile &&
                                                    READONLY_INPUT_CLS,
                                            )}
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Kota / Kabupaten"
                                        htmlFor="paghbtb-kota"
                                        required
                                        locked
                                        error={fieldErrors.kota}
                                        errorId="paghbtb-kota-err"
                                    >
                                        <Input
                                            id="paghbtb-kota"
                                            required
                                            readOnly
                                            value={kota}
                                            aria-invalid={
                                                Boolean(fieldErrors.kota) ||
                                                undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.kota
                                                    ? 'paghbtb-kota-err'
                                                    : undefined
                                            }
                                            placeholder={
                                                isOutsideCity
                                                    ? 'Otomatis dari pilihan wilayah'
                                                    : 'Otomatis dari pilihan Puskesmas'
                                            }
                                            className={READONLY_INPUT_CLS}
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Provinsi"
                                        htmlFor="paghbtb-provinsi"
                                        required
                                        locked
                                        error={fieldErrors.provinsi}
                                        errorId="paghbtb-provinsi-err"
                                    >
                                        <Input
                                            id="paghbtb-provinsi"
                                            required
                                            readOnly
                                            value={provinsi}
                                            aria-invalid={
                                                Boolean(fieldErrors.provinsi) ||
                                                undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.provinsi
                                                    ? 'paghbtb-provinsi-err'
                                                    : undefined
                                            }
                                            placeholder={
                                                isOutsideCity
                                                    ? 'Otomatis dari pilihan wilayah'
                                                    : 'Otomatis dari pilihan Puskesmas'
                                            }
                                            className={READONLY_INPUT_CLS}
                                        />
                                    </PaghbtbFormRow>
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
                                                        setManualRtRwOverride(
                                                            true,
                                                        );
                                                    } else {
                                                        setManualRtRwOverride(
                                                            false,
                                                        );
                                                        setRw('');
                                                        setRt('');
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
                                            <PaghbtbFormRow
                                                label="RW"
                                                htmlFor="paghbtb-rw-select"
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-rw-select"
                                                        value={rw}
                                                        onChange={(e) => {
                                                            markDirty();
                                                            setRw(
                                                                e.target.value,
                                                            );
                                                            setRt('');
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
                                            </PaghbtbFormRow>

                                            <PaghbtbFormRow
                                                label="RT"
                                                htmlFor="paghbtb-rt-select"
                                            >
                                                <div className="relative">
                                                    <select
                                                        id="paghbtb-rt-select"
                                                        value={rt}
                                                        disabled={
                                                            maxRtForSelectedRw <=
                                                            0
                                                        }
                                                        onChange={(e) => {
                                                            markDirty();
                                                            setRt(
                                                                e.target.value,
                                                            );
                                                        }}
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
                                            </PaghbtbFormRow>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-3">
                                            <PaghbtbFormRow
                                                label="RW"
                                                htmlFor="paghbtb-rw"
                                            >
                                                <Input
                                                    id="paghbtb-rw"
                                                    inputMode="numeric"
                                                    value={rw}
                                                    onChange={(e) => {
                                                        markDirty();
                                                        setRw(e.target.value);
                                                    }}
                                                    placeholder="002"
                                                    className="font-mono tabular-nums"
                                                />
                                            </PaghbtbFormRow>
                                            <PaghbtbFormRow
                                                label="RT"
                                                htmlFor="paghbtb-rt"
                                            >
                                                <Input
                                                    id="paghbtb-rt"
                                                    inputMode="numeric"
                                                    value={rt}
                                                    onChange={(e) => {
                                                        markDirty();
                                                        setRt(e.target.value);
                                                    }}
                                                    placeholder="001"
                                                    className="font-mono tabular-nums"
                                                />
                                            </PaghbtbFormRow>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <DomicileGeotagPanel
                                idPrefix="paghbtb"
                                latitude={latitude}
                                longitude={longitude}
                                onChange={(lat, lng) => {
                                    markDirty();
                                    setLatitude(lat);
                                    setLongitude(lng);
                                    clearFieldError('latitude');
                                    clearFieldError('longitude');
                                }}
                                address={patientAddress}
                                kelurahan={kelurahan}
                                kecamatan={kecamatan}
                                kota={kota}
                                latitudeError={fieldErrors.latitude}
                                longitudeError={fieldErrors.longitude}
                                subtitle="Untuk pemetaan sebaran kasus PAGHBTB & kewaspadaan habitat berbahaya."
                            />
                        </div>
                    </PaghbtbFormSection>

                    {/* 3. Kejadian, Agen Penyebab & Kronologi */}
                    <PaghbtbFormSection
                        id="sec-b"
                        title="3. Kejadian, Agen Penyebab & Kronologi"
                        hint="Waktu & lokasi kejadian, jenis hewan berbisa/tumbuhan beracun, mekanisme, jumlah paparan, dan lokasi tubuh."
                        icon={<Bug className="size-4" aria-hidden />}
                    >
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Tanggal Berobat"
                                    htmlFor="paghbtb-treatmentDate"
                                    error={fieldErrors.treatmentDate}
                                    errorId="paghbtb-treatmentDate-err"
                                >
                                    <DateField
                                        id="paghbtb-treatmentDate"
                                        value={treatmentDate}
                                        onChange={(val) => {
                                            markDirty();
                                            setTreatmentDate(val);
                                            clearFieldError('treatmentDate');
                                            validateSingleField(
                                                'treatmentDate',
                                                {
                                                    treatmentDate:
                                                        val || undefined,
                                                },
                                            );
                                        }}
                                        endMonth={birthEndMonth}
                                        placeholder="Pilih tgl berobat"
                                        className="mt-0"
                                        aria-invalid={
                                            fieldErrors.treatmentDate
                                                ? true
                                                : undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.treatmentDate
                                                ? 'paghbtb-treatmentDate-err'
                                                : undefined
                                        }
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Tanggal & Jam Kejadian"
                                    htmlFor="paghbtb-incidentAt"
                                    required
                                    error={fieldErrors.incidentAt}
                                    errorId="paghbtb-incidentAt-err"
                                >
                                    <Input
                                        id="paghbtb-incidentAt"
                                        type="datetime-local"
                                        required
                                        value={incidentAt}
                                        aria-invalid={
                                            Boolean(fieldErrors.incidentAt) ||
                                            undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.incidentAt
                                                ? 'paghbtb-incidentAt-err'
                                                : undefined
                                        }
                                        onChange={(e) => {
                                            markDirty();
                                            setIncidentAt(e.target.value);
                                            clearFieldError('incidentAt');
                                        }}
                                        onBlur={() =>
                                            validateSingleField('incidentAt')
                                        }
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Jumlah Gigitan / Sengatan / Paparan"
                                    htmlFor="paghbtb-biteCount"
                                    error={fieldErrors.biteCount}
                                    errorId="paghbtb-biteCount-err"
                                >
                                    <Input
                                        id="paghbtb-biteCount"
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={biteCount}
                                        aria-invalid={
                                            Boolean(fieldErrors.biteCount) ||
                                            undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.biteCount
                                                ? 'paghbtb-biteCount-err'
                                                : undefined
                                        }
                                        onChange={(e) => {
                                            markDirty();
                                            setBiteCount(e.target.value);
                                            clearFieldError('biteCount');
                                        }}
                                        onBlur={() =>
                                            validateSingleField('biteCount')
                                        }
                                        className="font-mono tabular-nums"
                                    />
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Aktivitas Saat Kejadian (Opsional)"
                                    htmlFor="paghbtb-activityAtIncident"
                                >
                                    <Input
                                        id="paghbtb-activityAtIncident"
                                        value={activityAtIncident}
                                        onChange={(e) => {
                                            markDirty();
                                            setActivityAtIncident(
                                                e.target.value,
                                            );
                                        }}
                                        placeholder="Contoh: Menyadap karet, berkebun"
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--raised)]/40 p-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[12.5px] font-medium text-foreground">
                                        Lokasi Kejadian
                                    </span>
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-muted-foreground hover:text-foreground">
                                        <input
                                            type="checkbox"
                                            checked={incidentSameAsDomicile}
                                            onChange={(e) => {
                                                markDirty();
                                                setIncidentSameAsDomicile(
                                                    e.target.checked,
                                                );
                                                if (e.target.checked) {
                                                    clearFieldError(
                                                        'incidentAddress',
                                                    );
                                                }
                                            }}
                                            className="size-4 accent-[var(--accent)]"
                                        />
                                        Sama dengan alamat domisili
                                    </label>
                                </div>
                                {!incidentSameAsDomicile && (
                                    <div className="space-y-3">
                                        <PaghbtbFormRow
                                            label="Detail Alamat Kejadian"
                                            htmlFor="paghbtb-incidentAddress"
                                            required
                                            error={fieldErrors.incidentAddress}
                                            errorId="paghbtb-incidentAddress-err"
                                        >
                                            <Input
                                                id="paghbtb-incidentAddress"
                                                required
                                                value={incidentAddress}
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.incidentAddress,
                                                    ) || undefined
                                                }
                                                aria-describedby={
                                                    fieldErrors.incidentAddress
                                                        ? 'paghbtb-incidentAddress-err'
                                                        : undefined
                                                }
                                                onChange={(e) => {
                                                    markDirty();
                                                    setIncidentAddress(
                                                        e.target.value,
                                                    );
                                                    clearFieldError(
                                                        'incidentAddress',
                                                    );
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'incidentAddress',
                                                    )
                                                }
                                                placeholder="Kebun, sawah, rumah, pantai, dll."
                                            />
                                        </PaghbtbFormRow>
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                            <Input
                                                aria-label="Kelurahan kejadian"
                                                value={incidentKelurahan}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setIncidentKelurahan(
                                                        e.target.value,
                                                    );
                                                }}
                                                placeholder="Kelurahan kejadian"
                                            />
                                            <Input
                                                aria-label="Kecamatan kejadian"
                                                value={incidentKecamatan}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setIncidentKecamatan(
                                                        e.target.value,
                                                    );
                                                }}
                                                placeholder="Kecamatan kejadian"
                                            />
                                            <Input
                                                aria-label="Kota atau Kabupaten kejadian"
                                                value={incidentKota}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setIncidentKota(
                                                        e.target.value,
                                                    );
                                                }}
                                                placeholder="Kota / Kab. kejadian"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <PaghbtbSubBlockHeader title="Agen Penyebab & Mekanisme" />
                        <div className="space-y-4">
                            <fieldset className="space-y-2">
                                <legend className="text-[12.5px] font-medium text-foreground">
                                    Kategori Penyebab
                                    <span
                                        className="ml-0.5 text-[var(--negative)]"
                                        aria-hidden="true"
                                    >
                                        *
                                    </span>
                                </legend>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {PAGHBTB_AGENT_CATEGORIES.map((c) => {
                                        const active = agentCategory === c;
                                        const isPlant =
                                            c === 'TUMBUHAN_JAMUR_BERACUN';
                                        return (
                                            <label
                                                key={c}
                                                className={cn(
                                                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--accent)]/40',
                                                    active
                                                        ? isPlant
                                                            ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20'
                                                            : 'border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-2 ring-[var(--accent)]/25'
                                                        : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]',
                                                )}
                                            >
                                                <input
                                                    type="radio"
                                                    name="agentCategory"
                                                    value={c}
                                                    checked={active}
                                                    onChange={() =>
                                                        handleCategoryChange(c)
                                                    }
                                                    className="sr-only"
                                                />
                                                <span
                                                    className={cn(
                                                        'grid size-8 shrink-0 place-items-center rounded-lg',
                                                        isPlant
                                                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                                            : 'bg-[var(--accent)]/15 text-[var(--accent)]',
                                                    )}
                                                >
                                                    {isPlant ? (
                                                        <Leaf
                                                            className="size-4"
                                                            aria-hidden
                                                        />
                                                    ) : (
                                                        <Bug
                                                            className="size-4"
                                                            aria-hidden
                                                        />
                                                    )}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                                                        {
                                                            PAGHBTB_AGENT_CATEGORY_LABEL[
                                                                c
                                                            ]
                                                        }
                                                        {active && (
                                                            <span
                                                                className={cn(
                                                                    'rounded px-1.5 py-0.5 text-[10px] font-bold',
                                                                    isPlant
                                                                        ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                                                        : 'bg-[var(--accent)]/20 text-[var(--accent)]',
                                                                )}
                                                            >
                                                                Aktif
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">
                                                        {AGENT_CATEGORY_DESC[c]}
                                                    </span>
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </fieldset>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Jenis Hewan / Tumbuhan"
                                    htmlFor="paghbtb-agentType"
                                    required
                                    error={fieldErrors.agentType}
                                    errorId="paghbtb-agentType-err"
                                >
                                    <div className="relative">
                                        <select
                                            id="paghbtb-agentType"
                                            value={agentType}
                                            onChange={(e) => {
                                                markDirty();
                                                setAgentType(
                                                    e.target
                                                        .value as PaghbtbAgentType,
                                                );
                                                clearFieldError('agentType');
                                            }}
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            {filteredAgentTypes.map((t) => (
                                                <option key={t} value={t}>
                                                    {
                                                        PAGHBTB_AGENT_META[t]
                                                            .label
                                                    }
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Mekanisme Kejadian"
                                    htmlFor="paghbtb-exposureMechanism"
                                >
                                    <div className="relative">
                                        <select
                                            id="paghbtb-exposureMechanism"
                                            value={exposureMechanism}
                                            onChange={(e) => {
                                                markDirty();
                                                setExposureMechanism(
                                                    e.target
                                                        .value as PaghbtbExposureMechanism,
                                                );
                                            }}
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            {PAGHBTB_EXPOSURE_MECHANISMS.map(
                                                (m) => (
                                                    <option key={m} value={m}>
                                                        {
                                                            PAGHBTB_MECHANISM_LABEL[
                                                                m
                                                            ]
                                                        }
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </PaghbtbFormRow>
                            </div>

                            <PaghbtbFormRow
                                label="Detail Spesies / Ciri (Opsional)"
                                htmlFor="paghbtb-agentDetail"
                            >
                                <Input
                                    id="paghbtb-agentDetail"
                                    value={agentDetail}
                                    onChange={(e) => {
                                        markDirty();
                                        setAgentDetail(e.target.value);
                                    }}
                                    placeholder="Misal: Ular hijau ekor merah, ±60 cm"
                                />
                            </PaghbtbFormRow>
                        </div>

                        <PaghbtbSubBlockHeader title="Kronologi & Bagian Tubuh Terkena" />
                        <div className="space-y-4">
                            <PaghbtbFormRow
                                label="Kronologi Kejadian"
                                htmlFor="paghbtb-chronology"
                            >
                                <div className="space-y-1.5">
                                    <div className="flex justify-end">
                                        <VoiceDictationButton
                                            label="Dikte Kronologi"
                                            onTranscript={(txt) => {
                                                markDirty();
                                                setChronology((prev) =>
                                                    [prev, txt].filter(Boolean).join(' '),
                                                );
                                            }}
                                        />
                                    </div>
                                    <Textarea
                                        id="paghbtb-chronology"
                                        rows={2}
                                        value={chronology}
                                        onChange={(e) => {
                                            markDirty();
                                            setChronology(e.target.value);
                                        }}
                                        placeholder="Uraikan aktivitas pasien saat kejadian & mekanisme paparan..."
                                        className="min-h-[68px] text-base sm:text-[13.5px]"
                                    />
                                </div>
                            </PaghbtbFormRow>

                            <fieldset className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <legend className="text-[12.5px] font-medium text-foreground">
                                        Bagian Tubuh yang Terkena
                                    </legend>
                                    <span className="rounded-md bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                                        {affectedBodyAreas.length} dipilih
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {PAGHBTB_BODY_AREA_TAGS.map((tag) => (
                                        <PaghbtbTogglePill
                                            key={tag.key}
                                            label={tag.label}
                                            checked={affectedBodyAreas.includes(
                                                tag.key,
                                            )}
                                            onToggle={() =>
                                                toggleTag(
                                                    affectedBodyAreas,
                                                    setAffectedBodyAreas,
                                                    tag.key,
                                                )
                                            }
                                        />
                                    ))}
                                </div>
                                <Input
                                    aria-label="Detail lokasi bagian tubuh"
                                    value={affectedBodyDetail}
                                    onChange={(e) => {
                                        markDirty();
                                        setAffectedBodyDetail(e.target.value);
                                    }}
                                    placeholder="Detail lokasi (contoh: dorsum pedis kanan, jari telunjuk kiri)"
                                />
                            </fieldset>
                        </div>
                    </PaghbtbFormSection>

                    {/* 4. Gejala Klinis, Tatalaksana & Anti Venom (SABU) */}
                    <PaghbtbFormSection
                        id="sec-c"
                        title="4. Gejala Klinis, Tatalaksana & Anti Venom (SABU)"
                        hint="Derajat envenomasi, tatalaksana awal IGD, instruksi DPJP, pemberian SABU, dan outcome pasien."
                        icon={<Stethoscope className="size-4" aria-hidden />}
                    >
                        <div className="space-y-4">
                            <PaghbtbFormRow
                                label="Derajat Klinis / Envenomasi (Kemenkes RI)"
                                htmlFor="paghbtb-envenomationGrade"
                            >
                                <div className="relative">
                                    <select
                                        id="paghbtb-envenomationGrade"
                                        value={envenomationGrade}
                                        onChange={(e) => {
                                            markDirty();
                                            setEnvenomationGrade(
                                                e.target
                                                    .value as PaghbtbEnvenomationGrade,
                                            );
                                        }}
                                        className={NATIVE_SELECT_CLS}
                                    >
                                        {PAGHBTB_ENVENOMATION_GRADES.map(
                                            (g) => (
                                                <option key={g} value={g}>
                                                    {
                                                        PAGHBTB_ENVENOMATION_LABEL[
                                                            g
                                                        ]
                                                    }
                                                </option>
                                            ),
                                        )}
                                    </select>
                                    <ChevronDown
                                        aria-hidden
                                        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                </div>
                            </PaghbtbFormRow>

                            <fieldset className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <legend className="text-[12.5px] font-medium text-foreground">
                                        Gejala &amp; Tanda Klinis yang Ditemukan
                                    </legend>
                                    <span className="rounded-md bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                                        {symptomTags.length} dipilih
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {PAGHBTB_SYMPTOM_TAGS.map((tag) => (
                                        <PaghbtbTogglePill
                                            key={tag.key}
                                            label={tag.label}
                                            danger={tag.severe}
                                            checked={symptomTags.includes(
                                                tag.key,
                                            )}
                                            onToggle={() =>
                                                toggleTag(
                                                    symptomTags,
                                                    setSymptomTags,
                                                    tag.key,
                                                )
                                            }
                                        />
                                    ))}
                                </div>
                            </fieldset>
                        </div>

                        <PaghbtbSubBlockHeader title="Tatalaksana IGD & Rencana Perawatan" />
                        <div className="space-y-4">
                            <fieldset className="space-y-2.5">
                                <legend className="text-[12.5px] font-medium text-foreground">
                                    Tatalaksana Awal IGD / Pertolongan Pertama
                                </legend>
                                <div className="flex flex-wrap gap-2">
                                    {PAGHBTB_FIRST_AID_TAGS.map((tag) => (
                                        <PaghbtbTogglePill
                                            key={tag.key}
                                            label={tag.label}
                                            checked={firstAidTags.includes(
                                                tag.key,
                                            )}
                                            onToggle={() =>
                                                toggleTag(
                                                    firstAidTags,
                                                    setFirstAidTags,
                                                    tag.key,
                                                )
                                            }
                                        />
                                    ))}
                                </div>
                                <Textarea
                                    aria-label="Catatan tatalaksana awal IGD"
                                    rows={2}
                                    value={igdInitialTreatment}
                                    onChange={(e) => {
                                        markDirty();
                                        setIgdInitialTreatment(e.target.value);
                                    }}
                                    placeholder="Contoh: Infus NaCl 0,9%, bidai imobilisasi tungkai kanan, analgetik, tes 20WBCT..."
                                    className="min-h-[68px] text-base sm:text-[13.5px]"
                                />
                            </fieldset>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Rencana Perawatan"
                                    htmlFor="paghbtb-carePlan"
                                >
                                    <div className="relative">
                                        <select
                                            id="paghbtb-carePlan"
                                            value={carePlan}
                                            onChange={(e) => {
                                                markDirty();
                                                setCarePlan(
                                                    e.target
                                                        .value as PaghbtbCarePlan,
                                                );
                                            }}
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            {PAGHBTB_CARE_PLANS.map((c) => (
                                                <option key={c} value={c}>
                                                    {PAGHBTB_CARE_PLAN_LABEL[c]}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Nama DPJP (Opsional)"
                                    htmlFor="paghbtb-dpjpName"
                                >
                                    <Input
                                        id="paghbtb-dpjpName"
                                        value={dpjpName}
                                        onChange={(e) => {
                                            markDirty();
                                            setDpjpName(e.target.value);
                                        }}
                                        placeholder="dr. ..., Sp.PD / Sp.EM / Sp.A"
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <PaghbtbFormRow
                                label="Tatalaksana Lanjutan sesuai DPJP"
                                htmlFor="paghbtb-dpjpFollowUpTreatment"
                            >
                                <Textarea
                                    id="paghbtb-dpjpFollowUpTreatment"
                                    rows={2}
                                    value={dpjpFollowUpTreatment}
                                    onChange={(e) => {
                                        markDirty();
                                        setDpjpFollowUpTreatment(
                                            e.target.value,
                                        );
                                    }}
                                    placeholder="Terapi lanjutan, pemantauan 20WBCT/koagulasi, neostigmin, observasi kompartemen..."
                                    className="min-h-[68px] text-base sm:text-[13.5px]"
                                />
                            </PaghbtbFormRow>
                        </div>

                        <PaghbtbSubBlockHeader title="Pemberian Anti Venom (SABU)" />
                        <div
                            className={cn(
                                'space-y-4 rounded-xl border p-4 transition-colors',
                                antivenomGiven
                                    ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/25'
                                    : 'border-[var(--border)] bg-[var(--raised)]/40',
                            )}
                        >
                            <label className="flex cursor-pointer items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5">
                                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                                        <Syringe
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <p className="text-[13px] font-semibold text-foreground">
                                            Ya, Pasien Mendapatkan Anti Venom
                                            (SABU)
                                        </p>
                                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                            Catat dosis awal, rute IV
                                            drip/bolus, nomor batch, dosis
                                            ulang, total vial, &amp; reaksi
                                            KIPI.
                                        </p>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={antivenomGiven}
                                    onChange={(e) => {
                                        markDirty();
                                        setAntivenomGiven(e.target.checked);
                                        if (!e.target.checked) {
                                            clearFieldError('antivenomType');
                                            clearFieldError(
                                                'antivenomVialCount',
                                            );
                                            clearFieldError(
                                                'antivenomTotalVials',
                                            );
                                            clearFieldError(
                                                'antivenomAdverseNotes',
                                            );
                                        }
                                    }}
                                    className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
                                />
                            </label>

                            {antivenomGiven && (
                                <div className="grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
                                    <PaghbtbFormRow
                                        label="Jenis Anti Venom"
                                        htmlFor="paghbtb-antivenomType"
                                        required
                                        error={fieldErrors.antivenomType}
                                        errorId="paghbtb-antivenomType-err"
                                    >
                                        <div className="relative">
                                            <select
                                                id="paghbtb-antivenomType"
                                                value={antivenomType}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setAntivenomType(
                                                        e.target
                                                            .value as PaghbtbAntivenomType,
                                                    );
                                                    clearFieldError(
                                                        'antivenomType',
                                                    );
                                                }}
                                                className={NATIVE_SELECT_CLS}
                                            >
                                                {PAGHBTB_ANTIVENOM_TYPES.map(
                                                    (t) => (
                                                        <option
                                                            key={t}
                                                            value={t}
                                                        >
                                                            {
                                                                PAGHBTB_ANTIVENOM_LABEL[
                                                                    t
                                                                ]
                                                            }
                                                        </option>
                                                    ),
                                                )}
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Rute Pemberian"
                                        htmlFor="paghbtb-antivenomRoute"
                                    >
                                        <div className="relative">
                                            <select
                                                id="paghbtb-antivenomRoute"
                                                value={antivenomRoute}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setAntivenomRoute(
                                                        e.target.value as
                                                            | 'IV_DRIP'
                                                            | 'IV_BOLUS'
                                                            | 'IM',
                                                    );
                                                }}
                                                className={NATIVE_SELECT_CLS}
                                            >
                                                <option value="IV_DRIP">
                                                    IV Drip (NaCl 0,9% / D5%)
                                                </option>
                                                <option value="IV_BOLUS">
                                                    IV Bolus Lambat
                                                </option>
                                                <option value="IM">
                                                    Intramuskular (IM)
                                                </option>
                                            </select>
                                            <ChevronDown
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                        </div>
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Jumlah Vial Awal"
                                        htmlFor="paghbtb-antivenomVialCount"
                                        required
                                        error={fieldErrors.antivenomVialCount}
                                        errorId="paghbtb-antivenomVialCount-err"
                                    >
                                        <Input
                                            id="paghbtb-antivenomVialCount"
                                            type="number"
                                            min={1}
                                            max={100}
                                            value={antivenomVialCount}
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.antivenomVialCount,
                                                ) || undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.antivenomVialCount
                                                    ? 'paghbtb-antivenomVialCount-err'
                                                    : undefined
                                            }
                                            onChange={(e) => {
                                                markDirty();
                                                setAntivenomVialCount(
                                                    e.target.value,
                                                );
                                                clearFieldError(
                                                    'antivenomVialCount',
                                                );
                                            }}
                                            onBlur={() =>
                                                validateSingleField(
                                                    'antivenomVialCount',
                                                )
                                            }
                                            className="font-mono tabular-nums"
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Total Vial Diberikan"
                                        htmlFor="paghbtb-antivenomTotalVials"
                                        error={fieldErrors.antivenomTotalVials}
                                        errorId="paghbtb-antivenomTotalVials-err"
                                    >
                                        <Input
                                            id="paghbtb-antivenomTotalVials"
                                            type="number"
                                            min={1}
                                            max={100}
                                            value={antivenomTotalVials}
                                            aria-invalid={
                                                Boolean(
                                                    fieldErrors.antivenomTotalVials,
                                                ) || undefined
                                            }
                                            aria-describedby={
                                                fieldErrors.antivenomTotalVials
                                                    ? 'paghbtb-antivenomTotalVials-err'
                                                    : undefined
                                            }
                                            onChange={(e) => {
                                                markDirty();
                                                setAntivenomTotalVials(
                                                    e.target.value,
                                                );
                                                clearFieldError(
                                                    'antivenomTotalVials',
                                                );
                                            }}
                                            onBlur={() =>
                                                validateSingleField(
                                                    'antivenomTotalVials',
                                                )
                                            }
                                            placeholder="Sama dengan dosis awal bila 1×"
                                            className="font-mono tabular-nums"
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Waktu Pemberian SABU"
                                        htmlFor="paghbtb-antivenomAdministeredAt"
                                    >
                                        <Input
                                            id="paghbtb-antivenomAdministeredAt"
                                            type="datetime-local"
                                            value={antivenomAdministeredAt}
                                            onChange={(e) => {
                                                markDirty();
                                                setAntivenomAdministeredAt(
                                                    e.target.value,
                                                );
                                            }}
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Merek Anti Venom"
                                        htmlFor="paghbtb-antivenomBrand"
                                    >
                                        <Input
                                            id="paghbtb-antivenomBrand"
                                            value={antivenomBrand}
                                            onChange={(e) => {
                                                markDirty();
                                                setAntivenomBrand(
                                                    e.target.value,
                                                );
                                            }}
                                            placeholder="Biosave / Bio Farma"
                                        />
                                    </PaghbtbFormRow>

                                    <PaghbtbFormRow
                                        label="Nomor Batch SABU"
                                        htmlFor="paghbtb-antivenomBatch"
                                        className="sm:col-span-2"
                                    >
                                        <Input
                                            id="paghbtb-antivenomBatch"
                                            value={antivenomBatch}
                                            onChange={(e) => {
                                                markDirty();
                                                setAntivenomBatch(
                                                    e.target.value,
                                                );
                                            }}
                                            placeholder="Contoh: SB-2026-01"
                                            className="font-mono"
                                        />
                                    </PaghbtbFormRow>

                                    <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-2">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                                            <input
                                                type="checkbox"
                                                checked={antivenomRepeatGiven}
                                                onChange={(e) => {
                                                    markDirty();
                                                    setAntivenomRepeatGiven(
                                                        e.target.checked,
                                                    );
                                                }}
                                                className="size-4 accent-[var(--accent)]"
                                            />
                                            Mendapat Dosis Ulang (6–8 jam)
                                        </label>
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    antivenomAdverseReaction
                                                }
                                                onChange={(e) => {
                                                    markDirty();
                                                    setAntivenomAdverseReaction(
                                                        e.target.checked,
                                                    );
                                                    if (!e.target.checked) {
                                                        clearFieldError(
                                                            'antivenomAdverseNotes',
                                                        );
                                                    }
                                                }}
                                                className="size-4 accent-[var(--negative)]"
                                            />
                                            Terjadi Reaksi Alergi / Anafilaksis
                                        </label>
                                    </div>

                                    {antivenomAdverseReaction && (
                                        <PaghbtbFormRow
                                            label="Keterangan Reaksi KIPI SABU"
                                            htmlFor="paghbtb-antivenomAdverseNotes"
                                            required
                                            error={
                                                fieldErrors.antivenomAdverseNotes
                                            }
                                            errorId="paghbtb-antivenomAdverseNotes-err"
                                            className="sm:col-span-2"
                                        >
                                            <Input
                                                id="paghbtb-antivenomAdverseNotes"
                                                required
                                                value={antivenomAdverseNotes}
                                                aria-invalid={
                                                    Boolean(
                                                        fieldErrors.antivenomAdverseNotes,
                                                    ) || undefined
                                                }
                                                aria-describedby={
                                                    fieldErrors.antivenomAdverseNotes
                                                        ? 'paghbtb-antivenomAdverseNotes-err'
                                                        : undefined
                                                }
                                                onChange={(e) => {
                                                    markDirty();
                                                    setAntivenomAdverseNotes(
                                                        e.target.value,
                                                    );
                                                    clearFieldError(
                                                        'antivenomAdverseNotes',
                                                    );
                                                }}
                                                onBlur={() =>
                                                    validateSingleField(
                                                        'antivenomAdverseNotes',
                                                    )
                                                }
                                                placeholder="Urtikaria, bronkospasme, hipotensi, tata laksana epinefrin/antihistamin..."
                                            />
                                        </PaghbtbFormRow>
                                    )}
                                </div>
                            )}
                        </div>

                        <PaghbtbSubBlockHeader title="Outcome & Kepulangan" />
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <PaghbtbFormRow
                                    label="Kondisi Akhir / Outcome Pasien"
                                    htmlFor="paghbtb-patientOutcome"
                                >
                                    <div className="relative">
                                        <select
                                            id="paghbtb-patientOutcome"
                                            value={patientOutcome}
                                            onChange={(e) => {
                                                markDirty();
                                                setPatientOutcome(
                                                    e.target
                                                        .value as PaghbtbOutcome,
                                                );
                                            }}
                                            className={NATIVE_SELECT_CLS}
                                        >
                                            {PAGHBTB_OUTCOMES.map((o) => (
                                                <option key={o} value={o}>
                                                    {PAGHBTB_OUTCOME_LABEL[o]}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            aria-hidden
                                            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                        />
                                    </div>
                                </PaghbtbFormRow>

                                <PaghbtbFormRow
                                    label="Tanggal Pulang / Keluar (Bila Ada)"
                                    htmlFor="paghbtb-dischargeDate"
                                    error={fieldErrors.dischargeDate}
                                    errorId="paghbtb-dischargeDate-err"
                                >
                                    <DateField
                                        id="paghbtb-dischargeDate"
                                        value={dischargeDate}
                                        onChange={(val) => {
                                            markDirty();
                                            setDischargeDate(val);
                                            clearFieldError('dischargeDate');
                                        }}
                                        placeholder="Pilih tgl pulang/keluar"
                                        className="mt-0"
                                        aria-invalid={
                                            fieldErrors.dischargeDate
                                                ? true
                                                : undefined
                                        }
                                        aria-describedby={
                                            fieldErrors.dischargeDate
                                                ? 'paghbtb-dischargeDate-err'
                                                : undefined
                                        }
                                    />
                                </PaghbtbFormRow>
                            </div>

                            <PaghbtbFormRow
                                label="Catatan Outcome / Keterangan Tambahan"
                                htmlFor="paghbtb-outcomeNotes"
                            >
                                <Textarea
                                    id="paghbtb-outcomeNotes"
                                    rows={2}
                                    value={outcomeNotes}
                                    onChange={(e) => {
                                        markDirty();
                                        setOutcomeNotes(e.target.value);
                                    }}
                                    placeholder="Ringkasan kondisi keluar RS / rujukan / tindak lanjut..."
                                    className="min-h-[68px] text-base sm:text-[13.5px]"
                                />
                            </PaghbtbFormRow>
                        </div>
                    </PaghbtbFormSection>

                    {/* 5. Lampiran Berkas */}
                    <PaghbtbFormSection
                        id="sec-lampiran"
                        title="5. Lampiran Berkas PAGHBTB (Opsional)"
                        hint="Foto luka/gigitan, foto hewan atau tumbuhan penyebab, hasil lab, atau dokumen klinis SABU (PDF/JPG/PNG/WEBP, maks. 10 MB)."
                        icon={<Paperclip className="size-4" aria-hidden />}
                    >
                        {mode === 'edit' && initialData?.id ? (
                            <AttachmentDropzone
                                paghbtbReportId={initialData.id}
                                title="Unggah atau kelola lampiran kasus PAGHBTB"
                                subtitle="PDF, JPG, PNG, WEBP (maks 10 MB)"
                            />
                        ) : (
                            <StagedAttachmentPicker
                                items={stagedAttachments}
                                onChange={(items) => {
                                    markDirty();
                                    setStagedAttachments(items);
                                }}
                                disabled={busy}
                                description="Seret & lepas foto luka/hewan/tumbuhan, hasil lab, atau dokumen SABU (PDF/JPG/PNG)"
                            />
                        )}
                    </PaghbtbFormSection>

                    {/* Action Bar */}
                    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-[12.5px] text-muted-foreground">
                            Pastikan kolom bertanda{' '}
                            <span className="font-semibold text-[var(--negative)]">
                                *
                            </span>{' '}
                            dan minimal 2 nomor HP berbeda sudah lengkap sebelum
                            mengirim.
                        </p>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={busy}
                                onClick={() => submitForm('DRAFT')}
                            >
                                {busy ? (
                                    <Loader2
                                        className="size-4 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <Save className="size-4" aria-hidden />
                                )}
                                {uploadingAttachments
                                    ? 'Mengunggah lampiran…'
                                    : 'Simpan Sebagai Draf'}
                            </Button>
                            <Button
                                type="button"
                                disabled={busy}
                                onClick={() => submitForm('SUBMIT')}
                            >
                                {busy ? (
                                    <Loader2
                                        className="size-4 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <Send className="size-4" aria-hidden />
                                )}
                                {uploadingAttachments
                                    ? 'Mengunggah lampiran…'
                                    : mode === 'edit'
                                      ? 'Simpan & Kirim Perubahan'
                                      : 'Kirim Laporan PAGHBTB'}
                            </Button>
                        </div>
                    </div>
                </div>

                <PaghbtbFormSummary
                    patientName={patientName}
                    agentType={agentType}
                    envenomationGrade={envenomationGrade}
                    carePlan={carePlan}
                    antivenomGiven={antivenomGiven}
                    antivenomVialCount={
                        antivenomTotalVials || antivenomVialCount
                    }
                    hasTwoDistinctPhones={hasTwoDistinctPhones}
                    wilayahSummary={[
                        kelurahan ? `Kel. ${kelurahan}` : null,
                        kecamatan ? `Kec. ${kecamatan}` : null,
                        kota,
                    ]
                        .filter(Boolean)
                        .join(', ')}
                    guidance={guidance}
                    checklist={checklist}
                    onJumpSection={scrollToSection}
                />
            </div>
        </form>
    );
}
