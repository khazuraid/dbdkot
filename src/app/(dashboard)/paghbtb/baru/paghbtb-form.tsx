'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { PatternFormat } from 'react-number-format';
import { Loader2, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { createPaghbtbReportSchema } from '@/lib/domain/paghbtb-contracts';
import { cn } from '@/lib/utils';
import {
    createPaghbtbAction,
    updatePaghbtbAction,
} from '@/app/(dashboard)/paghbtb/actions';
import {
    WilayahCascadingSelect,
    type WilayahSelection,
} from '@/components/geo/wilayah-cascading-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
    evaluatePaghbtbClinicalGuidance,
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_AGENT_META,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ANTIVENOM_TYPES,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_CARE_PLANS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_EXPOSURE_MECHANISMS,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOMES,
    PAGHBTB_OUTCOME_LABEL,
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
import {
    PaghbtbFormRow,
    PaghbtbFormSection,
    PaghbtbTogglePill,
} from './paghbtb-form-fields';
import { PaghbtbFormSummary } from './paghbtb-form-summary';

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
    provinsi: string | null;
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rt: string | null;
    rw: string | null;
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

function defaultIncidentLocal(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function PaghbtbForm({
    mode = 'create',
    actorRole,
    actorInstitutionName,
    defaultCity,
    facilityOptions,
    initialData,
}: {
    mode?: 'create' | 'edit';
    actorRole: Role;
    actorInstitutionName?: string | null;
    defaultCity?: string | null;
    facilityOptions: Array<{ id: string; name: string }>;
    initialData?: PaghbtbFormInitialData;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const [medicalRecordNumber, setMedicalRecordNumber] = useState(
        initialData?.medicalRecordNumber ?? '',
    );
    const [patientName, setPatientName] = useState(
        initialData?.patientName ?? '',
    );
    const [patientNik, setPatientNik] = useState(
        initialData?.patientNik ?? '',
    );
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
    const [provinsi, setProvinsi] = useState(
        initialData?.provinsi ?? 'Jawa Barat',
    );
    const [kota, setKota] = useState(
        initialData?.kota ?? defaultCity ?? 'Kota Cirebon',
    );
    const [kecamatan, setKecamatan] = useState(initialData?.kecamatan ?? '');
    const [kelurahan, setKelurahan] = useState(initialData?.kelurahan ?? '');
    const [rt, setRt] = useState(initialData?.rt ?? '');
    const [rw, setRw] = useState(initialData?.rw ?? '');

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
    const [chronology, setChronology] = useState(
        initialData?.chronology ?? '',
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

    const [sourceInstitutionId, setSourceInstitutionId] = useState(
        initialData?.sourceInstitutionId ?? '',
    );
    const [sourceFacilityName, setSourceFacilityName] = useState(
        initialData?.sourceFacilityName ?? actorInstitutionName ?? '',
    );
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const scrollToSection = (id: string) => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const clearFieldError = (field: string) => {
        setFieldErrors((prev) => {
            if (!prev[field]) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
        });
    };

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

    const toggleTag = (
        list: string[],
        setter: (next: string[]) => void,
        key: string,
    ) => {
        setter(
            list.includes(key)
                ? list.filter((item) => item !== key)
                : [...list, key],
        );
    };

    const handleBirthDateChange = (val: string) => {
        setPatientBirthDate(val);
        if (!val) return;
        const dob = new Date(val);
        if (Number.isNaN(dob.getTime())) return;
        const ref = incidentAt ? new Date(incidentAt) : new Date();
        let age = ref.getFullYear() - dob.getFullYear();
        const m = ref.getMonth() - dob.getMonth();
        if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) age--;
        if (age >= 0 && age <= 130) {
            setPatientAge(String(age));
        }
    };

    const handleCategoryChange = (nextCat: PaghbtbAgentCategory) => {
        setAgentCategory(nextCat);
        const firstMatch = PAGHBTB_AGENT_TYPES.find(
            (t) => PAGHBTB_AGENT_META[t].category === nextCat,
        );
        if (firstMatch) setAgentType(firstMatch);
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

    const handleWilayahSelect = (sel: WilayahSelection) => {
        if (sel.provinsi) setProvinsi(sel.provinsi);
        if (sel.kota) setKota(sel.kota);
        if (sel.kecamatan) setKecamatan(sel.kecamatan);
        if (sel.kelurahan) setKelurahan(sel.kelurahan);
    };

    const submitForm = (submitMode: 'DRAFT' | 'SUBMIT') => {
        const payload = {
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
            provinsi: provinsi || undefined,
            kota: kota || undefined,
            kecamatan: kecamatan || undefined,
            kelurahan: kelurahan || undefined,
            rt: rt || undefined,
            rw: rw || undefined,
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
            exposureMechanism,
            biteCount: Number(biteCount) || 1,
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
            antivenomRepeatGiven: antivenomGiven
                ? antivenomRepeatGiven
                : false,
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
            sourceInstitutionId: sourceInstitutionId || undefined,
            sourceFacilityName: sourceFacilityName || undefined,
        };

        const clientCheck = createPaghbtbReportSchema.safeParse(payload);
        if (!clientCheck.success) {
            const nextErrors: Record<string, string> = {};
            for (const issue of clientCheck.error.issues) {
                const key = String(issue.path[0] ?? 'form');
                if (!nextErrors[key]) nextErrors[key] = issue.message;
            }
            setFieldErrors(nextErrors);
            const firstMsg =
                clientCheck.error.issues[0]?.message ??
                'Periksa kembali kolom yang wajib diisi.';
            toast.error(firstMsg);
            const firstKey = String(clientCheck.error.issues[0]?.path[0] ?? '');
            if (
                [
                    'incidentAt',
                    'agentType',
                    'incidentAddress',
                ].includes(firstKey)
            ) {
                scrollToSection('sec-b');
            } else if (firstKey === 'antivenomType') {
                scrollToSection('sec-c');
            } else {
                scrollToSection('sec-a');
            }
            return;
        }
        setFieldErrors({});

        startTransition(async () => {
            const res =
                mode === 'edit' && initialData
                    ? await updatePaghbtbAction(initialData.id, payload)
                    : await createPaghbtbAction(payload);

            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                submitMode === 'DRAFT'
                    ? `Draf PAGHBTB ${res.data.reportNumber} tersimpan`
                    : `Laporan PAGHBTB ${res.data.reportNumber} berhasil dikirim`,
            );
            router.push(`/paghbtb/${res.data.id}`);
            router.refresh();
        });
    };

    const isCityActor = actorRole === 'DINKES' || actorRole === 'ADMIN';

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
                {isCityActor && facilityOptions.length > 0 && (
                    <PaghbtbFormSection
                        title="Faskes Pelapor"
                        hint="Opsional: pilih fasilitas pengirim apabila Dinkes mencatat atas nama RS/Puskesmas."
                    >
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PaghbtbFormRow label="Asal Faskes">
                                <Select
                                    value={sourceInstitutionId || 'DINKES_SELF'}
                                    onValueChange={(v) => {
                                        if (v === 'DINKES_SELF') {
                                            setSourceInstitutionId('');
                                            setSourceFacilityName(
                                                actorInstitutionName ??
                                                    'Dinas Kesehatan',
                                            );
                                        } else {
                                            setSourceInstitutionId(v);
                                            const found = facilityOptions.find(
                                                (f) => f.id === v,
                                            );
                                            if (found)
                                                setSourceFacilityName(found.name);
                                        }
                                    }}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="DINKES_SELF">
                                            Langsung dari Dinas Kesehatan
                                        </SelectItem>
                                        {facilityOptions.map((f) => (
                                            <SelectItem key={f.id} value={f.id}>
                                                {f.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </PaghbtbFormRow>
                            <PaghbtbFormRow label="Nama Faskes / Unit Pelapor">
                                <Input
                                    value={sourceFacilityName}
                                    onChange={(e) =>
                                        setSourceFacilityName(e.target.value)
                                    }
                                    placeholder="Contoh: IGD RSUD Gunung Jati"
                                />
                            </PaghbtbFormRow>
                        </div>
                    </PaghbtbFormSection>
                )}

                <PaghbtbFormSection
                    id="sec-a"
                    title="A. Identitas Pasien & Kontak (Baris 1–5 Formulir Kemenkes)"
                    hint="Sesuai formulir PAGHBTB Kemenkes RI: Nama, NIK, TTL, No. HP (minimal 2 nomor berbeda), dan Alamat Domisili."
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <PaghbtbFormRow
                            label="1. Nama Pasien"
                            required
                            error={fieldErrors.patientName}
                        >
                            <Input
                                value={patientName}
                                onChange={(e) => {
                                    setPatientName(e.target.value);
                                    clearFieldError('patientName');
                                }}
                                placeholder="Nama lengkap pasien"
                            />
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="No. Rekam Medis (Opsional)">
                            <Input
                                value={medicalRecordNumber}
                                onChange={(e) =>
                                    setMedicalRecordNumber(e.target.value)
                                }
                                placeholder="No. RM Faskes"
                            />
                        </PaghbtbFormRow>
                        <PaghbtbFormRow
                            label="2. NIK (16 Digit)"
                            hint={
                                patientNik.replace(/\D/g, '').length > 0
                                    ? `${patientNik.replace(/\D/g, '').length}/16 digit`
                                    : 'Opsional bila belum membawa identitas'
                            }
                            error={fieldErrors.patientNik}
                        >
                            <PatternFormat
                                id="paghbtb-nik"
                                value={patientNik}
                                onValueChange={(val) => {
                                    setPatientNik(val.value);
                                    clearFieldError('patientNik');
                                }}
                                format="#### #### #### ####"
                                inputMode="numeric"
                                placeholder="3274 0123 4567 8901 (opsional)"
                                className={cn(
                                    'h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 font-mono text-[13.5px] text-foreground transition-colors outline-none placeholder:text-faint focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25',
                                    fieldErrors.patientNik &&
                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                )}
                            />
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="Jenis Kelamin" required>
                            <Select
                                value={patientGender}
                                onValueChange={(v) =>
                                    setPatientGender(v as 'L' | 'P')
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="L">Laki-laki</SelectItem>
                                    <SelectItem value="P">Perempuan</SelectItem>
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="3. Tempat Lahir (TTL)">
                            <Input
                                value={patientBirthPlace}
                                onChange={(e) =>
                                    setPatientBirthPlace(e.target.value)
                                }
                                placeholder="Kota/Kabupaten lahir"
                            />
                        </PaghbtbFormRow>
                        <div className="grid grid-cols-2 gap-3">
                            <PaghbtbFormRow label="Tanggal Lahir (TTL)">
                                <Input
                                    type="date"
                                    value={patientBirthDate}
                                    onChange={(e) =>
                                        handleBirthDateChange(e.target.value)
                                    }
                                />
                            </PaghbtbFormRow>
                            <PaghbtbFormRow label="Umur (Tahun)" required>
                                <Input
                                    type="number"
                                    min={0}
                                    max={130}
                                    value={patientAge}
                                    onChange={(e) =>
                                        setPatientAge(e.target.value)
                                    }
                                />
                            </PaghbtbFormRow>
                        </div>
                        <PaghbtbFormRow
                            label="4a. No. Handphone 1 (Utama)"
                            required
                            hint="Wajib diisi berbeda dengan No. HP 2"
                            error={fieldErrors.phonePrimary}
                        >
                            <Input
                                value={phonePrimary}
                                onChange={(e) => {
                                    setPhonePrimary(e.target.value);
                                    clearFieldError('phonePrimary');
                                }}
                                placeholder="0812xxxxxxxx"
                                className="font-mono"
                            />
                        </PaghbtbFormRow>
                        <PaghbtbFormRow
                            label="4b. No. Handphone 2 (Keluarga / Cadangan)"
                            required
                            hint="Wajib minimal 2 nomor berbeda"
                            error={fieldErrors.phoneSecondary}
                        >
                            <Input
                                value={phoneSecondary}
                                onChange={(e) => {
                                    setPhoneSecondary(e.target.value);
                                    clearFieldError('phoneSecondary');
                                }}
                                placeholder="0813xxxxxxxx"
                                className="font-mono"
                            />
                        </PaghbtbFormRow>
                    </div>

                    <PaghbtbFormRow
                        label="5. Alamat Domisili"
                        required
                        error={fieldErrors.patientAddress}
                    >
                        <Textarea
                            rows={2}
                            value={patientAddress}
                            onChange={(e) => {
                                setPatientAddress(e.target.value);
                                clearFieldError('patientAddress');
                            }}
                            placeholder="Nama jalan, nomor rumah, blok/dusun..."
                        />
                    </PaghbtbFormRow>

                    <div className="space-y-3">
                        <WilayahCascadingSelect
                            maxLevel="kelurahan"
                            required
                            provinsiError={fieldErrors.provinsi}
                            kotaError={fieldErrors.kota}
                            initialSelection={{
                                provinsi,
                                kota,
                                kecamatan,
                                kelurahan,
                            }}
                            onSelect={handleWilayahSelect}
                        />
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <PaghbtbFormRow label="Kecamatan (Konfirmasi)">
                                <Input
                                    value={kecamatan}
                                    onChange={(e) =>
                                        setKecamatan(e.target.value)
                                    }
                                    placeholder="Kecamatan"
                                />
                            </PaghbtbFormRow>
                            <PaghbtbFormRow label="Kelurahan (Konfirmasi)">
                                <Input
                                    value={kelurahan}
                                    onChange={(e) =>
                                        setKelurahan(e.target.value)
                                    }
                                    placeholder="Kelurahan"
                                />
                            </PaghbtbFormRow>
                            <PaghbtbFormRow label="RT">
                                <Input
                                    value={rt}
                                    onChange={(e) => setRt(e.target.value)}
                                    placeholder="001"
                                />
                            </PaghbtbFormRow>
                            <PaghbtbFormRow label="RW">
                                <Input
                                    value={rw}
                                    onChange={(e) => setRw(e.target.value)}
                                    placeholder="002"
                                />
                            </PaghbtbFormRow>
                        </div>
                    </div>
                </PaghbtbFormSection>

                <PaghbtbFormSection
                    id="sec-b"
                    title="B. Kejadian, Agen Penyebab & Kronologi (Baris 6–11)"
                    hint="Waktu kejadian, lokasi kejadian, jenis hewan berbisa/tumbuhan beracun, mekanisme, jumlah gigitan/sengatan, dan lokasi tubuh."
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <PaghbtbFormRow
                            label="6. Tanggal & Jam Kejadian"
                            required
                        >
                            <Input
                                type="datetime-local"
                                value={incidentAt}
                                onChange={(e) => setIncidentAt(e.target.value)}
                            />
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="10. Jumlah Gigitan / Sengatan / Paparan">
                            <Input
                                type="number"
                                min={1}
                                max={100}
                                value={biteCount}
                                onChange={(e) => setBiteCount(e.target.value)}
                            />
                        </PaghbtbFormRow>
                    </div>

                    <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)]/50 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-medium text-[var(--ink)]">
                                7. Alamat Kejadian
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px]">
                                <input
                                    type="checkbox"
                                    checked={incidentSameAsDomicile}
                                    onChange={(e) =>
                                        setIncidentSameAsDomicile(
                                            e.target.checked,
                                        )
                                    }
                                    className="accent-[var(--accent)]"
                                />
                                Sama dengan alamat domisili
                            </label>
                        </div>
                        {!incidentSameAsDomicile && (
                            <div className="space-y-3">
                                <Input
                                    value={incidentAddress}
                                    onChange={(e) =>
                                        setIncidentAddress(e.target.value)
                                    }
                                    placeholder="Alamat lengkap lokasi kejadian (kebun, sawah, rumah, pantai, dll.)"
                                />
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <Input
                                        value={incidentKelurahan}
                                        onChange={(e) =>
                                            setIncidentKelurahan(e.target.value)
                                        }
                                        placeholder="Kelurahan kejadian"
                                    />
                                    <Input
                                        value={incidentKecamatan}
                                        onChange={(e) =>
                                            setIncidentKecamatan(e.target.value)
                                        }
                                        placeholder="Kecamatan kejadian"
                                    />
                                    <Input
                                        value={incidentKota}
                                        onChange={(e) =>
                                            setIncidentKota(e.target.value)
                                        }
                                        placeholder="Kota/Kabupaten kejadian"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <PaghbtbFormRow label="Kategori Penyebab" required>
                            <Select
                                value={agentCategory}
                                onValueChange={(v) =>
                                    handleCategoryChange(
                                        v as PaghbtbAgentCategory,
                                    )
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGHBTB_AGENT_CATEGORIES.map((c) => (
                                        <SelectItem key={c} value={c}>
                                            {PAGHBTB_AGENT_CATEGORY_LABEL[c]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow
                            label="8. Jenis Hewan / Tumbuhan"
                            required
                        >
                            <Select
                                value={agentType}
                                onValueChange={(v) =>
                                    setAgentType(v as PaghbtbAgentType)
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {filteredAgentTypes.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {PAGHBTB_AGENT_META[t].label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="Detail Spesies / Ciri (Opsional)">
                            <Input
                                value={agentDetail}
                                onChange={(e) => setAgentDetail(e.target.value)}
                                placeholder="Misal: Ular hijau ekor merah, ±60 cm"
                            />
                        </PaghbtbFormRow>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <PaghbtbFormRow label="Mekanisme Kejadian">
                            <Select
                                value={exposureMechanism}
                                onValueChange={(v) =>
                                    setExposureMechanism(
                                        v as PaghbtbExposureMechanism,
                                    )
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGHBTB_EXPOSURE_MECHANISMS.map((m) => (
                                        <SelectItem key={m} value={m}>
                                            {PAGHBTB_MECHANISM_LABEL[m]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow
                            label="9. Kronologi / Bagaimana Pasien Tergigit/Tersengat"
                            className="sm:col-span-2"
                        >
                            <Textarea
                                rows={2}
                                value={chronology}
                                onChange={(e) => setChronology(e.target.value)}
                                placeholder="Uraikan aktivitas pasien saat kejadian & mekanisme paparan..."
                            />
                        </PaghbtbFormRow>
                    </div>

                    <PaghbtbFormRow label="11. Bagian Tubuh yang Terkena">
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
                            className="mt-2"
                            value={affectedBodyDetail}
                            onChange={(e) =>
                                setAffectedBodyDetail(e.target.value)
                            }
                            placeholder="Detail lokasi (contoh: dorsum pedis kanan, jari telunjuk kiri)"
                        />
                    </PaghbtbFormRow>
                </PaghbtbFormSection>

                <PaghbtbFormSection
                    id="sec-c"
                    title="C. Gejala Klinis, Tatalaksana IGD, DPJP & Anti Venom (SABU) (Baris 12–15 + Kemenkes)"
                    hint="Mencakup derajat envenomasi, tatalaksana awal IGD, rencana perawatan, instruksi DPJP, pemberian SABU, dan outcome pasien."
                >
                    <PaghbtbFormRow label="Derajat Klinis / Envenomasi (Kemenkes RI)">
                        <Select
                            value={envenomationGrade}
                            onValueChange={(v) =>
                                setEnvenomationGrade(
                                    v as PaghbtbEnvenomationGrade,
                                )
                            }
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {PAGHBTB_ENVENOMATION_GRADES.map((g) => (
                                    <SelectItem key={g} value={g}>
                                        {PAGHBTB_ENVENOMATION_LABEL[g]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </PaghbtbFormRow>

                    <PaghbtbFormRow label="Gejala & Tanda Klinis yang Ditemukan">
                        <div className="flex flex-wrap gap-2">
                            {PAGHBTB_SYMPTOM_TAGS.map((tag) => (
                                <PaghbtbTogglePill
                                    key={tag.key}
                                    label={tag.label}
                                    danger={tag.severe}
                                    checked={symptomTags.includes(tag.key)}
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
                    </PaghbtbFormRow>

                    <PaghbtbFormRow label="12. Tatalaksana Awal IGD / Pertolongan Pertama">
                        <div className="mb-2 flex flex-wrap gap-2">
                            {PAGHBTB_FIRST_AID_TAGS.map((tag) => (
                                <PaghbtbTogglePill
                                    key={tag.key}
                                    label={tag.label}
                                    checked={firstAidTags.includes(tag.key)}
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
                            rows={2}
                            value={igdInitialTreatment}
                            onChange={(e) =>
                                setIgdInitialTreatment(e.target.value)
                            }
                            placeholder="Contoh: Infus NaCl 0,9%, bidai imobilisasi tungkai kanan, analgetik, tes 20WBCT..."
                        />
                    </PaghbtbFormRow>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <PaghbtbFormRow label="13. Rencana Rawat Jalan / Rawat Inap / APS">
                            <Select
                                value={carePlan}
                                onValueChange={(v) =>
                                    setCarePlan(v as PaghbtbCarePlan)
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGHBTB_CARE_PLANS.map((c) => (
                                        <SelectItem key={c} value={c}>
                                            {PAGHBTB_CARE_PLAN_LABEL[c]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="Nama DPJP (Opsional)">
                            <Input
                                value={dpjpName}
                                onChange={(e) => setDpjpName(e.target.value)}
                                placeholder="dr. ..., Sp.PD / Sp.EM / Sp.A"
                            />
                        </PaghbtbFormRow>
                    </div>

                    <PaghbtbFormRow label="14. Tatalaksana Lanjutan sesuai DPJP">
                        <Textarea
                            rows={2}
                            value={dpjpFollowUpTreatment}
                            onChange={(e) =>
                                setDpjpFollowUpTreatment(e.target.value)
                            }
                            placeholder="Terapi lanjutan, pemantauan 20WBCT/koagulasi, neostigmin, observasi kompartemen..."
                        />
                    </PaghbtbFormRow>

                    <div className="space-y-4 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)]/50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-[13px] font-semibold text-[var(--ink)]">
                                    15. Apakah Mendapatkan Anti Venom (SABU)?
                                </p>
                                <p className="text-[11.5px] text-[var(--ink-3)]">
                                    Catat dosis awal, rute IV drip/bolus, nomor
                                    batch, dosis ulang, total vial, &amp; reaksi
                                    KIPI.
                                </p>
                            </div>
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
                                <input
                                    type="checkbox"
                                    checked={antivenomGiven}
                                    onChange={(e) =>
                                        setAntivenomGiven(e.target.checked)
                                    }
                                    className="size-4 accent-[var(--accent)]"
                                />
                                Ya, Pasien Mendapatkan Anti Venom
                            </label>
                        </div>

                        {antivenomGiven && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <PaghbtbFormRow label="Jenis Anti Venom">
                                    <Select
                                        value={antivenomType}
                                        onValueChange={(v) =>
                                            setAntivenomType(
                                                v as PaghbtbAntivenomType,
                                            )
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {PAGHBTB_ANTIVENOM_TYPES.map(
                                                (t) => (
                                                    <SelectItem
                                                        key={t}
                                                        value={t}
                                                    >
                                                        {
                                                            PAGHBTB_ANTIVENOM_LABEL[
                                                                t
                                                            ]
                                                        }
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Jumlah Vial Awal">
                                    <Input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={antivenomVialCount}
                                        onChange={(e) =>
                                            setAntivenomVialCount(
                                                e.target.value,
                                            )
                                        }
                                    />
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Total Vial Diberikan">
                                    <Input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={antivenomTotalVials}
                                        onChange={(e) =>
                                            setAntivenomTotalVials(
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Sama dengan dosis awal bila 1x"
                                    />
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Rute Pemberian">
                                    <Select
                                        value={antivenomRoute}
                                        onValueChange={(v) =>
                                            setAntivenomRoute(
                                                v as
                                                    | 'IV_DRIP'
                                                    | 'IV_BOLUS'
                                                    | 'IM',
                                            )
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="IV_DRIP">
                                                IV Drip (NaCl 0,9% / D5%)
                                            </SelectItem>
                                            <SelectItem value="IV_BOLUS">
                                                IV Bolus Lambat
                                            </SelectItem>
                                            <SelectItem value="IM">
                                                Intramuskular (IM)
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Waktu Pemberian SABU">
                                    <Input
                                        type="datetime-local"
                                        value={antivenomAdministeredAt}
                                        onChange={(e) =>
                                            setAntivenomAdministeredAt(
                                                e.target.value,
                                            )
                                        }
                                    />
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Merek Anti Venom">
                                    <Input
                                        value={antivenomBrand}
                                        onChange={(e) =>
                                            setAntivenomBrand(e.target.value)
                                        }
                                        placeholder="Biosave / Bio Farma"
                                    />
                                </PaghbtbFormRow>
                                <PaghbtbFormRow label="Nomor Batch SABU">
                                    <Input
                                        value={antivenomBatch}
                                        onChange={(e) =>
                                            setAntivenomBatch(e.target.value)
                                        }
                                        placeholder="Batch SABU"
                                    />
                                </PaghbtbFormRow>
                                <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-3">
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px]">
                                        <input
                                            type="checkbox"
                                            checked={antivenomRepeatGiven}
                                            onChange={(e) =>
                                                setAntivenomRepeatGiven(
                                                    e.target.checked,
                                                )
                                            }
                                            className="accent-[var(--accent)]"
                                        />
                                        Mendapat Dosis Ulang (6–8 jam)
                                    </label>
                                    <label className="inline-flex cursor-pointer items-center gap-2 text-[12px]">
                                        <input
                                            type="checkbox"
                                            checked={antivenomAdverseReaction}
                                            onChange={(e) =>
                                                setAntivenomAdverseReaction(
                                                    e.target.checked,
                                                )
                                            }
                                            className="accent-[var(--negative)]"
                                        />
                                        Terjadi Reaksi Alergi / Anafilaksis
                                    </label>
                                </div>
                                {antivenomAdverseReaction && (
                                    <PaghbtbFormRow
                                        label="Keterangan Reaksi KIPI SABU"
                                        className="sm:col-span-3"
                                    >
                                        <Input
                                            value={antivenomAdverseNotes}
                                            onChange={(e) =>
                                                setAntivenomAdverseNotes(
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Urtikaria, bronkospasme, hipotensi, tata laksana epinefrin/antihistamin..."
                                        />
                                    </PaghbtbFormRow>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <PaghbtbFormRow label="Kondisi Akhir / Outcome Pasien">
                            <Select
                                value={patientOutcome}
                                onValueChange={(v) =>
                                    setPatientOutcome(v as PaghbtbOutcome)
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGHBTB_OUTCOMES.map((o) => (
                                        <SelectItem key={o} value={o}>
                                            {PAGHBTB_OUTCOME_LABEL[o]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </PaghbtbFormRow>
                        <PaghbtbFormRow label="Tanggal Pulang / Keluar (Bila Ada)">
                            <Input
                                type="date"
                                value={dischargeDate}
                                onChange={(e) =>
                                    setDischargeDate(e.target.value)
                                }
                            />
                        </PaghbtbFormRow>
                    </div>
                    <PaghbtbFormRow label="Catatan Outcome / Keterangan Tambahan">
                        <Textarea
                            rows={2}
                            value={outcomeNotes}
                            onChange={(e) => setOutcomeNotes(e.target.value)}
                            placeholder="Ringkasan kondisi keluar RS / rujukan / tindak lanjut..."
                        />
                    </PaghbtbFormRow>
                </PaghbtbFormSection>

                <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={isPending}
                        onClick={() => submitForm('DRAFT')}
                    >
                        {isPending ? (
                            <Loader2
                                className="size-3.5 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Save className="size-3.5" aria-hidden />
                        )}
                        Simpan Sebagai Draf
                    </Button>
                    <Button
                        type="button"
                        disabled={isPending}
                        onClick={() => submitForm('SUBMIT')}
                        className="bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
                    >
                        {isPending ? (
                            <Loader2
                                className="size-3.5 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Send className="size-3.5" aria-hidden />
                        )}
                        {mode === 'edit'
                            ? 'Simpan & Kirim Perubahan'
                            : 'Kirim Laporan PAGHBTB'}
                    </Button>
                </div>
            </div>

            <PaghbtbFormSummary
                patientName={patientName}
                agentType={agentType}
                envenomationGrade={envenomationGrade}
                carePlan={carePlan}
                antivenomGiven={antivenomGiven}
                antivenomVialCount={antivenomTotalVials || antivenomVialCount}
                hasTwoDistinctPhones={hasTwoDistinctPhones}
                wilayahSummary={[
                    kelurahan ? `Kel. ${kelurahan}` : null,
                    kecamatan ? `Kec. ${kecamatan}` : null,
                    kota,
                ]
                    .filter(Boolean)
                    .join(', ')}
                guidance={guidance}
                onJumpSection={scrollToSection}
            />
        </div>
    );
}
