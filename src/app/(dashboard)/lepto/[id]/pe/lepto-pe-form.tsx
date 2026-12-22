'use client';

import { ChevronDown, ChevronRight, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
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
import { leptoPeSchema } from '@/lib/domain/lepto-contracts';
import {
    LEPTO_DRAIN_CONDITIONS,
    LEPTO_DRAIN_LABEL,
    LEPTO_HYGIENE_FREQUENCIES,
    LEPTO_HYGIENE_LABEL,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOMES,
    LEPTO_RAW_FOOD_STORAGE,
    LEPTO_RAW_FOOD_STORAGE_LABEL,
    LEPTO_READY_FOOD_STORAGE,
    LEPTO_READY_FOOD_STORAGE_LABEL,
    LEPTO_SPECIMEN_LABEL,
    LEPTO_SPECIMEN_TYPES,
    LEPTO_SYMPTOM_KEY_LABEL,
    LEPTO_SYMPTOM_ORDER,
    LEPTO_WOUND_CARE,
    LEPTO_WOUND_CARE_LABEL,
    LEPTO_YES_NO,
    LEPTO_YES_NO_LABEL,
} from '@/lib/domain/lepto-labels';
import { saveLeptoPeAction } from '../../actions';

const SECTION_CLS = 'surface p-4 md:p-5 space-y-4';
const SECTION_TITLE_CLS =
    'text-[13.5px] font-semibold text-foreground flex items-center gap-2';

const SIMILAR_NOTE_OPTIONS: Array<{ value: string; label: string }> = [
    { value: 'td', label: 'TD — Tidak diperiksa' },
    { value: 'suspek', label: 'Suspek' },
    { value: 'probable', label: 'Probable' },
    { value: 'konfirmasi', label: 'Konfirmasi' },
    { value: 'tt', label: 'TT — Tidak tertular' },
];

const SYMPTOM_KEYS = LEPTO_SYMPTOM_ORDER.slice(0, 12);
const LAB_KEYS = LEPTO_SYMPTOM_ORDER.slice(12);

/** Section V fields — outbreak (KLB) investigation, only relevant to a cluster. */
const KLB_FIELDS = [
    'klbPopulationAtRisk',
    'klbRodentContacts',
    'klbFloodMonitored',
    'klbFloodFever',
    'klbFloodBloodRoutine',
    'klbFloodLeukocytosis',
    'klbFloodSerumTaken',
    'klbFloodRdtPositive',
    'klbFloodRdtNegative',
] as const;

export type LeptoPeInitial = {
    peDate: string;
    investigationDate: string;
    investigatorName: string;
    officerName: string;
    officerNip: string;
    repName: string;
    repOfficeJabatan: string;
    repKabKota: string;
    repProvinsi: string;
    noEpid: string;
    peKelurahan: string;
    peKecamatan: string;
    peKabKota: string;
    peProvinsi: string;
    pePhone: string;
    symptomValues: Array<{ key: string; label: string; value?: string }>;
    diseaseTimeline: string;
    peOutcome: string;
    peOutcomeDate: string;
    peMedicationDate: string;
    treatedAt: Array<{ name: string; address: string; admissionDate: string }>;
    neighborsSimilarIllness: string;
    neighborsIllnessWhen: string;
    floodTwoWeeks: string;
    floodDurationText: string;
    drainCondition: string;
    ratsAtHome: string;
    livestockAtHome: string;
    visitedForestField: string;
    floodContactCommute: string;
    ratsAtWork: string;
    animalsAtWork: string;
    actCleanDrainApd: string;
    actIrrigationApd: string;
    actFloodContactApd: string;
    actWashRiver: string;
    actBatheRiver: string;
    actMineFishRiver: string;
    contactRatApd: string;
    contactLivestockApd: string;
    hygieneWashFrequency: string;
    hygieneSoapDisinfectant: string;
    hasSkinWound: string;
    woundCare: string;
    rawFoodStock: string;
    rawFoodStorage: string;
    readyFoodStorage: string;
    ratControlDone: string;
    ratControlAction: string;
    similarCases: Array<{
        nameKK: string;
        ageL: string;
        ageP: string;
        occupation: string;
        address: string;
        specimenDate: string;
        note: string;
    }>;
    specimens: Array<{
        type: string;
        number: string;
        collectLab: string;
        collectDate: string;
        testLab: string;
        testDate: string;
        result: string;
    }>;
    contactOfficers: Array<{ name: string; position: string; phone: string }>;
    investigationTeam: Array<{ name: string; office: string; phone: string }>;
    klbPopulationAtRisk: string;
    klbRodentContacts: string;
    klbFloodMonitored: string;
    klbFloodFever: string;
    klbFloodBloodRoutine: string;
    klbFloodLeukocytosis: string;
    klbFloodSerumTaken: string;
    klbFloodRdtPositive: string;
    klbFloodRdtNegative: string;
    conclusion: string;
    recommendation: string;
};

export type LeptoPeReportRef = {
    reportNumber: string;
    patientName: string;
    patientNik: string | null;
    patientAge: number;
    patientAgeMonths: number | null;
    patientGender: 'L' | 'P';
    /** Case already flagged as an outbreak (KLB) — section V opens by default. */
    isKlbAlert: boolean;
    parentOrKKName: string | null;
    phone: string;
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    rt: string | null;
    rw: string | null;
    onsetDate: string;
    admissionDate: string | null;
    outcome: string;
    symFever: boolean;
    symHeadache: boolean;
    symMyalgia: boolean;
    symMalaise: boolean;
    symConjunctivalSuffusion: boolean;
    symCalfPain: boolean;
    symJaundice: boolean;
    symCoughBlood: boolean;
    symHemorrhage: boolean;
    symAnuriaAlogoria: boolean;
    symArrhythmia: boolean;
    symRenalFailure: boolean;
    labLeukocyte: string | null;
    labPlateletMin: string | null;
    labBilirubin: string | null;
    labSgotSgptMax: string | null;
    labChestXray: string | null;
    labCreatinine: string | null;
};

function defaultForm(
    initial: LeptoPeInitial | null,
    report: LeptoPeReportRef,
): LeptoPeInitial {
    if (initial) return initial;
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(new Date());
    const symptoms: Record<string, string> = {};
    for (const key of SYMPTOM_KEYS) {
        const bool = (report as unknown as Record<string, unknown>)[
            `sym${key.charAt(0).toUpperCase()}${key.slice(1)}`
        ];
        symptoms[key] = bool ? 'YA' : 'TIDAK';
    }
    const labMap: Record<string, string | null> = {
        leukocyte: report.labLeukocyte,
        plateletMin: report.labPlateletMin,
        bilirubin: report.labBilirubin,
        sgotSgptMax: report.labSgotSgptMax,
        chestXray: report.labChestXray,
        creatinine: report.labCreatinine,
    };
    for (const key of LAB_KEYS) {
        symptoms[key] = labMap[key] ?? '';
    }
    return {
        peDate: today,
        investigationDate: today,
        investigatorName: '',
        officerName: '',
        officerNip: '',
        repName: report.parentOrKKName ?? '',
        repOfficeJabatan: '',
        repKabKota: report.kota ?? '',
        repProvinsi: report.provinsi ?? '',
        noEpid: '',
        peKelurahan: report.kelurahan ?? '',
        peKecamatan: report.kecamatan ?? '',
        peKabKota: report.kota ?? '',
        peProvinsi: report.provinsi ?? '',
        pePhone: '',
        symptomValues: LEPTO_SYMPTOM_ORDER.map((key) => ({
            key,
            label: LEPTO_SYMPTOM_KEY_LABEL[key] ?? key,
            value: symptoms[key] || undefined,
        })),
        diseaseTimeline: '',
        peOutcome: report.outcome,
        peOutcomeDate: '',
        peMedicationDate: '',
        treatedAt: [],
        neighborsSimilarIllness: '',
        neighborsIllnessWhen: '',
        floodTwoWeeks: '',
        floodDurationText: '',
        drainCondition: '',
        ratsAtHome: '',
        livestockAtHome: '',
        visitedForestField: '',
        floodContactCommute: '',
        ratsAtWork: '',
        animalsAtWork: '',
        actCleanDrainApd: '',
        actIrrigationApd: '',
        actFloodContactApd: '',
        actWashRiver: '',
        actBatheRiver: '',
        actMineFishRiver: '',
        contactRatApd: '',
        contactLivestockApd: '',
        hygieneWashFrequency: '',
        hygieneSoapDisinfectant: '',
        hasSkinWound: '',
        woundCare: '',
        rawFoodStock: '',
        rawFoodStorage: '',
        readyFoodStorage: '',
        ratControlDone: '',
        ratControlAction: '',
        similarCases: [],
        specimens: [],
        contactOfficers: [],
        investigationTeam: [],
        klbPopulationAtRisk: '',
        klbRodentContacts: '',
        klbFloodMonitored: '',
        klbFloodFever: '',
        klbFloodBloodRoutine: '',
        klbFloodLeukocytosis: '',
        klbFloodSerumTaken: '',
        klbFloodRdtPositive: '',
        klbFloodRdtNegative: '',
        conclusion: '',
        recommendation: '',
    };
}

function YesNoField({
    label,
    value,
    onChange,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
}) {
    return (
        <div>
            <Label className="text-[12.5px] leading-snug">{label}</Label>
            <Select
                value={value || 'unset'}
                onValueChange={(v) => onChange(v === 'unset' ? '' : v)}
            >
                <SelectTrigger className="mt-1 w-full">
                    <SelectValue placeholder="Pilih" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="unset">Belum diisi</SelectItem>
                    {LEPTO_YES_NO.map((v) => (
                        <SelectItem key={v} value={v}>
                            {LEPTO_YES_NO_LABEL[v]}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

function EnumField({
    label,
    value,
    onChange,
    options,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: Array<{ value: string; label: string }>;
}) {
    return (
        <div>
            <Label className="text-[12.5px] leading-snug">{label}</Label>
            <Select
                value={value || 'unset'}
                onValueChange={(v) => onChange(v === 'unset' ? '' : v)}
            >
                <SelectTrigger className="mt-1 w-full">
                    <SelectValue placeholder="Pilih" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="unset">Belum diisi</SelectItem>
                    {options.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                            {o.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

export function LeptoPeForm({
    reportId,
    report,
    initialPe,
}: {
    reportId: string;
    report: LeptoPeReportRef;
    initialPe: LeptoPeInitial | null;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);
    const [form, setForm] = useState<LeptoPeInitial>(() =>
        defaultForm(initialPe, report),
    );
    // Section V only applies to an outbreak investigation. It opens on its own
    // when the case is flagged KLB or already carries KLB figures, and stays
    // available behind a toggle otherwise — the field officer may realise mid-PE
    // that a cluster exists.
    const [klbOpen, setKlbOpen] = useState(() => {
        if (report.isKlbAlert) return true;
        return KLB_FIELDS.some((key) => {
            const value = initialPe?.[key];
            return value !== undefined && value !== null && value !== '';
        });
    });
    const symptomMap = useMemo(() => {
        const map: Record<string, string> = {};
        for (const item of form.symptomValues) map[item.key] = item.value ?? '';
        return map;
    }, [form.symptomValues]);

    function set<K extends keyof LeptoPeInitial>(
        key: K,
        value: LeptoPeInitial[K],
    ) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    function setSymptom(key: string, value: string) {
        setForm((prev) => {
            const map: Record<string, string> = {};
            for (const item of prev.symptomValues)
                map[item.key] = item.value ?? '';
            map[key] = value;
            return {
                ...prev,
                symptomValues: LEPTO_SYMPTOM_ORDER.map((k) => ({
                    key: k,
                    label: LEPTO_SYMPTOM_KEY_LABEL[k] ?? k,
                    value: map[k] || undefined,
                })),
            };
        });
    }

    type RowKey = keyof typeof rowTemplates;

    function updateRow(
        key: RowKey,
        index: number,
        field: string,
        value: string,
    ) {
        setForm((prev) => {
            const rows = [
                ...(prev[key] as unknown as Array<Record<string, string>>),
            ];
            rows[index] = { ...rows[index], [field]: value };
            return { ...prev, [key]: rows } as LeptoPeInitial;
        });
    }

    function addRow(key: RowKey) {
        setForm(
            (prev) =>
                ({
                    ...prev,
                    [key]: [
                        ...(prev[key] as Array<unknown>),
                        { ...rowTemplates[key] },
                    ],
                }) as LeptoPeInitial,
        );
    }

    function removeRow(key: RowKey, index: number) {
        setForm(
            (prev) =>
                ({
                    ...prev,
                    [key]: (prev[key] as Array<unknown>).filter(
                        (_, i) => i !== index,
                    ),
                }) as LeptoPeInitial,
        );
    }

    function submit() {
        setError(null);
        const payload = {
            reportId,
            peDate: form.peDate,
            investigationDate: form.investigationDate || undefined,
            investigatorName: form.investigatorName || undefined,
            officerName: form.officerName,
            officerNip: form.officerNip || undefined,
            repName: form.repName || undefined,
            repOfficeJabatan: form.repOfficeJabatan || undefined,
            repKabKota: form.repKabKota || undefined,
            repProvinsi: form.repProvinsi || undefined,
            noEpid: form.noEpid || undefined,
            peKelurahan: form.peKelurahan || undefined,
            peKecamatan: form.peKecamatan || undefined,
            peKabKota: form.peKabKota || undefined,
            peProvinsi: form.peProvinsi || undefined,
            pePhone: form.pePhone || undefined,
            symptomValues: LEPTO_SYMPTOM_ORDER.map((k) => ({
                key: k,
                label: LEPTO_SYMPTOM_KEY_LABEL[k] ?? k,
                value: symptomMap[k] || undefined,
            })).filter((s) => s.value),
            diseaseTimeline: form.diseaseTimeline || undefined,
            peOutcome: form.peOutcome || undefined,
            peOutcomeDate: form.peOutcomeDate || undefined,
            peMedicationDate: form.peMedicationDate || undefined,
            treatedAt: form.treatedAt.filter(
                (r) => r.name.trim() || r.address.trim() || r.admissionDate,
            ),
            neighborsSimilarIllness: form.neighborsSimilarIllness || undefined,
            neighborsIllnessWhen: form.neighborsIllnessWhen || undefined,
            floodTwoWeeks: form.floodTwoWeeks || undefined,
            floodDurationText: form.floodDurationText || undefined,
            drainCondition: form.drainCondition || undefined,
            ratsAtHome: form.ratsAtHome || undefined,
            livestockAtHome: form.livestockAtHome || undefined,
            visitedForestField: form.visitedForestField || undefined,
            floodContactCommute: form.floodContactCommute || undefined,
            ratsAtWork: form.ratsAtWork || undefined,
            animalsAtWork: form.animalsAtWork || undefined,
            actCleanDrainApd: form.actCleanDrainApd || undefined,
            actIrrigationApd: form.actIrrigationApd || undefined,
            actFloodContactApd: form.actFloodContactApd || undefined,
            actWashRiver: form.actWashRiver || undefined,
            actBatheRiver: form.actBatheRiver || undefined,
            actMineFishRiver: form.actMineFishRiver || undefined,
            contactRatApd: form.contactRatApd || undefined,
            contactLivestockApd: form.contactLivestockApd || undefined,
            hygieneWashFrequency: form.hygieneWashFrequency || undefined,
            hygieneSoapDisinfectant: form.hygieneSoapDisinfectant || undefined,
            hasSkinWound: form.hasSkinWound || undefined,
            woundCare: form.woundCare || undefined,
            rawFoodStock: form.rawFoodStock || undefined,
            rawFoodStorage: form.rawFoodStorage || undefined,
            readyFoodStorage: form.readyFoodStorage || undefined,
            ratControlDone: form.ratControlDone || undefined,
            ratControlAction: form.ratControlAction || undefined,
            similarCases: form.similarCases.filter(
                (r) =>
                    r.nameKK.trim() || r.address.trim() || r.occupation.trim(),
            ),
            specimens: form.specimens.filter(
                (r) =>
                    r.type ||
                    r.number.trim() ||
                    r.result.trim() ||
                    r.collectDate,
            ),
            contactOfficers: form.contactOfficers.filter(
                (r) => r.name.trim() || r.position.trim() || r.phone.trim(),
            ),
            investigationTeam: form.investigationTeam
                .filter(
                    (r) => r.name.trim() || r.office.trim() || r.phone.trim(),
                )
                .slice(0, 5),
            klbPopulationAtRisk: form.klbPopulationAtRisk || undefined,
            klbRodentContacts: form.klbRodentContacts || undefined,
            klbFloodMonitored: form.klbFloodMonitored || undefined,
            klbFloodFever: form.klbFloodFever || undefined,
            klbFloodBloodRoutine: form.klbFloodBloodRoutine || undefined,
            klbFloodLeukocytosis: form.klbFloodLeukocytosis || undefined,
            klbFloodSerumTaken: form.klbFloodSerumTaken || undefined,
            klbFloodRdtPositive: form.klbFloodRdtPositive || undefined,
            klbFloodRdtNegative: form.klbFloodRdtNegative || undefined,
            conclusion: form.conclusion || undefined,
            recommendation: form.recommendation || undefined,
        };
        const parsed = leptoPeSchema.safeParse(payload);
        if (!parsed.success) {
            const msg =
                parsed.error.issues[0]?.message ?? 'Periksa kembali isian PE.';
            setError(msg);
            toast.error(msg);
            return;
        }
        startTransition(async () => {
            const res = await saveLeptoPeAction(parsed.data);
            if (res.ok) {
                toast.success('Form PE Leptospirosis tersimpan.');
                router.push(`/lepto/${reportId}`);
                router.refresh();
            } else {
                setError(res.error);
                toast.error(res.error);
            }
        });
    }

    const genderLabel =
        report.patientGender === 'L' ? 'Laki-laki' : 'Perempuan';
    const ageLabel =
        report.patientAgeMonths != null && report.patientAgeMonths > 0
            ? `${report.patientAge} tahun ${report.patientAgeMonths} bulan`
            : `${report.patientAge} tahun`;

    return (
        <div className="space-y-4">
            {error && (
                <div
                    role="alert"
                    className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                >
                    {error}
                </div>
            )}

            {/* I. Identitas */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    I. Identitas Penderita &amp; Lokasi PE
                </h2>
                <dl className="grid gap-x-4 gap-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                        <dt className="text-muted-foreground">No. Laporan</dt>
                        <dd className="font-medium">{report.reportNumber}</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">
                            Nama Penderita
                        </dt>
                        <dd className="font-medium">{report.patientName}</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">NIK</dt>
                        <dd className="font-medium">
                            {report.patientNik ?? '—'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Umur / JK</dt>
                        <dd className="font-medium">
                            {ageLabel} / {genderLabel}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">
                            Orang Tua / KK
                        </dt>
                        <dd className="font-medium">
                            {report.parentOrKKName ?? '—'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Alamat</dt>
                        <dd className="font-medium">
                            {report.patientAddress}
                            {report.rt || report.rw
                                ? ` (RT ${report.rt ?? '-'} / RW ${report.rw ?? '-'})`
                                : ''}
                        </dd>
                    </div>
                    <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">Wilayah</dt>
                        <dd className="font-medium">
                            {[
                                report.kelurahan,
                                report.kecamatan,
                                report.kota,
                                report.provinsi,
                            ]
                                .filter(Boolean)
                                .join(', ') || '—'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">
                            Onset / Dirawat
                        </dt>
                        <dd className="font-medium">
                            {report.onsetDate}
                            {report.admissionDate
                                ? ` / ${report.admissionDate}`
                                : ''}
                        </dd>
                    </div>
                </dl>
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label htmlFor="peDate">
                            Tanggal PE{' '}
                            <span className="text-destructive">*</span>
                        </Label>
                        <DateField
                            id="peDate"
                            className="mt-1"
                            value={form.peDate}
                            onChange={(v) => set('peDate', v)}
                            endMonth={new Date()}
                        />
                    </div>
                    <div>
                        <Label htmlFor="investigationDate">Tanggal Penyelidikan</Label>
                        <DateField
                            id="investigationDate"
                            className="mt-1"
                            value={form.investigationDate}
                            onChange={(v) => set('investigationDate', v)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="noEpid">No. Epidemiologi</Label>
                        <Input
                            id="noEpid"
                            className="mt-1"
                            value={form.noEpid}
                            onChange={(e) => set('noEpid', e.target.value)}
                            maxLength={20}
                        />
                    </div>
                    <div>
                        <Label htmlFor="officerName">Nama Petugas PE *</Label>
                        <Input
                            id="officerName"
                            className="mt-1"
                            value={form.officerName}
                            onChange={(e) => set('officerName', e.target.value)}
                            placeholder="Nama lengkap petugas"
                        />
                    </div>
                    <div>
                        <Label htmlFor="officerNip">NIP Petugas</Label>
                        <Input
                            id="officerNip"
                            className="mt-1"
                            value={form.officerNip}
                            onChange={(e) => set('officerNip', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="investigatorName">Nama Penyelidik Lainnya</Label>
                        <Input
                            id="investigatorName"
                            className="mt-1"
                            value={form.investigatorName}
                            onChange={(e) =>
                                set('investigatorName', e.target.value)
                            }
                        />
                    </div>
                    <div>
                        <Label htmlFor="repName">Nama Koresponden / KK</Label>
                        <Input
                            id="repName"
                            className="mt-1"
                            value={form.repName}
                            onChange={(e) => set('repName', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="repOfficeJabatan">Jabatan Koresponden</Label>
                        <Input
                            id="repOfficeJabatan"
                            className="mt-1"
                            value={form.repOfficeJabatan}
                            onChange={(e) =>
                                set('repOfficeJabatan', e.target.value)
                            }
                        />
                    </div>
                    <div>
                        <Label htmlFor="repKabKota">Kab/Kota Koresponden</Label>
                        <Input
                            id="repKabKota"
                            className="mt-1"
                            value={form.repKabKota}
                            onChange={(e) => set('repKabKota', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="repProvinsi">Provinsi Koresponden</Label>
                        <Input
                            id="repProvinsi"
                            className="mt-1"
                            value={form.repProvinsi}
                            onChange={(e) => set('repProvinsi', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="peKelurahan">Kelurahan Lokasi PE</Label>
                        <Input
                            id="peKelurahan"
                            className="mt-1"
                            value={form.peKelurahan}
                            onChange={(e) => set('peKelurahan', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="peKecamatan">Kecamatan Lokasi PE</Label>
                        <Input
                            id="peKecamatan"
                            className="mt-1"
                            value={form.peKecamatan}
                            onChange={(e) => set('peKecamatan', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="peKabKota">Kab/Kota Lokasi PE</Label>
                        <Input
                            id="peKabKota"
                            className="mt-1"
                            value={form.peKabKota}
                            onChange={(e) => set('peKabKota', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="peProvinsi">Provinsi Lokasi PE</Label>
                        <Input
                            id="peProvinsi"
                            className="mt-1"
                            value={form.peProvinsi}
                            onChange={(e) => set('peProvinsi', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="pePhone">No. Telepon Koresponden</Label>
                        <Input
                            id="pePhone"
                            className="mt-1"
                            value={form.pePhone}
                            onChange={(e) => set('pePhone', e.target.value)}
                            inputMode="tel"
                        />
                    </div>
                </div>
            </section>

            {/* II. Riwayat penyakit */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    II. Riwayat Penyakit &amp; Gejala Klinis
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {SYMPTOM_KEYS.map((key) => (
                        <YesNoField
                            key={key}
                            label={LEPTO_SYMPTOM_KEY_LABEL[key] ?? key}
                            value={symptomMap[key] ?? ''}
                            onChange={(v) => setSymptom(key, v)}
                        />
                    ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {LAB_KEYS.map((key) => (
                        <div key={key}>
                            <Label className="text-[12.5px]">
                                {LEPTO_SYMPTOM_KEY_LABEL[key] ?? key}
                            </Label>
                            <Input
                                className="mt-1"
                                value={symptomMap[key] ?? ''}
                                onChange={(e) =>
                                    setSymptom(key, e.target.value)
                                }
                            />
                        </div>
                    ))}
                </div>
                <div>
                    <Label htmlFor="diseaseTimeline">Riwayat Perjalanan Penyakit</Label>
                    <Textarea
                            id="diseaseTimeline"
                        className="mt-1"
                        rows={3}
                        value={form.diseaseTimeline}
                        onChange={(e) => set('diseaseTimeline', e.target.value)}
                    />
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                    <EnumField
                        label="Keadaan Penderita"
                        value={form.peOutcome}
                        onChange={(v) => set('peOutcome', v)}
                        options={LEPTO_OUTCOMES.map((o) => ({
                            value: o,
                            label: LEPTO_OUTCOME_LABEL[o],
                        }))}
                    />
                    <div>
                        <Label htmlFor="peOutcomeDate">Tanggal Keadaan</Label>
                        <DateField
                            id="peOutcomeDate"
                            className="mt-1"
                            value={form.peOutcomeDate}
                            onChange={(v) => set('peOutcomeDate', v)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="peMedicationDate">Tanggal Pengobatan</Label>
                        <DateField
                            id="peMedicationDate"
                            className="mt-1"
                            value={form.peMedicationDate}
                            onChange={(v) => set('peMedicationDate', v)}
                        />
                    </div>
                </div>
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <Label>Riwayat Dirawat di Faskes Lain</Label>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addRow('treatedAt')}
                        >
                            <Plus className="size-3.5" aria-hidden />
                            Tambah Baris
                        </Button>
                    </div>
                    {form.treatedAt.map((row, idx) => (
                        <div
                            key={idx}
                            className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2 sm:grid-cols-[1fr_1fr_170px_auto]"
                        >
                            <Input
                                placeholder="Nama faskes"
                                value={row.name}
                                onChange={(e) =>
                                    updateRow(
                                        'treatedAt',
                                        idx,
                                        'name',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Alamat"
                                value={row.address}
                                onChange={(e) =>
                                    updateRow(
                                        'treatedAt',
                                        idx,
                                        'address',
                                        e.target.value,
                                    )
                                }
                            />
                            <DateField
                                id={`treatedDate-${idx}`}
                                value={row.admissionDate}
                                onChange={(v) =>
                                    updateRow(
                                        'treatedAt',
                                        idx,
                                        'admissionDate',
                                        v,
                                    )
                                }
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeRow('treatedAt', idx)}
                                aria-label="Hapus baris"
                            >
                                <Trash2 className="size-4" aria-hidden />
                            </Button>
                        </div>
                    ))}
                </div>
            </section>

            {/* III. Faktor risiko */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    III. Faktor Risiko Lingkungan &amp; Perilaku
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <YesNoField
                        label="Ada tetangga dengan keluhan serupa?"
                        value={form.neighborsSimilarIllness}
                        onChange={(v) => set('neighborsSimilarIllness', v)}
                    />
                    <div>
                        <Label className="text-[12.5px]">
                            Kapan tetangga sakit?
                        </Label>
                        <Input
                            className="mt-1"
                            value={form.neighborsIllnessWhen}
                            onChange={(e) =>
                                set('neighborsIllnessWhen', e.target.value)
                            }
                        />
                    </div>
                    <YesNoField
                        label="Banjir/genangan dalam 2 minggu terakhir?"
                        value={form.floodTwoWeeks}
                        onChange={(v) => set('floodTwoWeeks', v)}
                    />
                    <div>
                        <Label className="text-[12.5px]">
                            Lama genangan / keterangan banjir
                        </Label>
                        <Input
                            className="mt-1"
                            value={form.floodDurationText}
                            onChange={(e) =>
                                set('floodDurationText', e.target.value)
                            }
                        />
                    </div>
                    <EnumField
                        label="Kondisi saluran air di sekitar rumah"
                        value={form.drainCondition}
                        onChange={(v) => set('drainCondition', v)}
                        options={LEPTO_DRAIN_CONDITIONS.map((v) => ({
                            value: v,
                            label: LEPTO_DRAIN_LABEL[v],
                        }))}
                    />
                    <YesNoField
                        label="Ada tikus di rumah?"
                        value={form.ratsAtHome}
                        onChange={(v) => set('ratsAtHome', v)}
                    />
                    <YesNoField
                        label="Ada ternak di sekitar rumah?"
                        value={form.livestockAtHome}
                        onChange={(v) => set('livestockAtHome', v)}
                    />
                    <YesNoField
                        label="Berkunjung ke hutan/sawah/kebun?"
                        value={form.visitedForestField}
                        onChange={(v) => set('visitedForestField', v)}
                    />
                    <YesNoField
                        label="Kontak air banjir saat perjalanan?"
                        value={form.floodContactCommute}
                        onChange={(v) => set('floodContactCommute', v)}
                    />
                    <YesNoField
                        label="Ada tikus di tempat kerja?"
                        value={form.ratsAtWork}
                        onChange={(v) => set('ratsAtWork', v)}
                    />
                    <div>
                        <Label className="text-[12.5px]">
                            Hewan lain di tempat kerja
                        </Label>
                        <Input
                            className="mt-1"
                            value={form.animalsAtWork}
                            onChange={(e) =>
                                set('animalsAtWork', e.target.value)
                            }
                        />
                    </div>
                    <YesNoField
                        label="Membersihkan saluran air dengan APD?"
                        value={form.actCleanDrainApd}
                        onChange={(v) => set('actCleanDrainApd', v)}
                    />
                    <YesNoField
                        label="Bekerja di irigasi/sawah dengan APD?"
                        value={form.actIrrigationApd}
                        onChange={(v) => set('actIrrigationApd', v)}
                    />
                    <YesNoField
                        label="Kontak air banjir dengan APD?"
                        value={form.actFloodContactApd}
                        onChange={(v) => set('actFloodContactApd', v)}
                    />
                    <YesNoField
                        label="Mencuci di sungai?"
                        value={form.actWashRiver}
                        onChange={(v) => set('actWashRiver', v)}
                    />
                    <YesNoField
                        label="Mandi di sungai?"
                        value={form.actBatheRiver}
                        onChange={(v) => set('actBatheRiver', v)}
                    />
                    <YesNoField
                        label="Mencari ikan / tambang di sungai?"
                        value={form.actMineFishRiver}
                        onChange={(v) => set('actMineFishRiver', v)}
                    />
                    <YesNoField
                        label="Kontak tikus dengan APD?"
                        value={form.contactRatApd}
                        onChange={(v) => set('contactRatApd', v)}
                    />
                    <YesNoField
                        label="Kontak ternak dengan APD?"
                        value={form.contactLivestockApd}
                        onChange={(v) => set('contactLivestockApd', v)}
                    />
                    <EnumField
                        label="Frekuensi mencuci tangan / mandi"
                        value={form.hygieneWashFrequency}
                        onChange={(v) => set('hygieneWashFrequency', v)}
                        options={LEPTO_HYGIENE_FREQUENCIES.map((v) => ({
                            value: v,
                            label: LEPTO_HYGIENE_LABEL[v],
                        }))}
                    />
                    <YesNoField
                        label="Menggunakan sabun / disinfektan?"
                        value={form.hygieneSoapDisinfectant}
                        onChange={(v) => set('hygieneSoapDisinfectant', v)}
                    />
                    <YesNoField
                        label="Ada luka pada kulit?"
                        value={form.hasSkinWound}
                        onChange={(v) => set('hasSkinWound', v)}
                    />
                    <EnumField
                        label="Perawatan luka"
                        value={form.woundCare}
                        onChange={(v) => set('woundCare', v)}
                        options={LEPTO_WOUND_CARE.map((v) => ({
                            value: v,
                            label: LEPTO_WOUND_CARE_LABEL[v],
                        }))}
                    />
                    <YesNoField
                        label="Menyimpan bahan makanan mentah?"
                        value={form.rawFoodStock}
                        onChange={(v) => set('rawFoodStock', v)}
                    />
                    <EnumField
                        label="Penyimpanan makanan mentah"
                        value={form.rawFoodStorage}
                        onChange={(v) => set('rawFoodStorage', v)}
                        options={LEPTO_RAW_FOOD_STORAGE.map((v) => ({
                            value: v,
                            label: LEPTO_RAW_FOOD_STORAGE_LABEL[v],
                        }))}
                    />
                    <EnumField
                        label="Penyimpanan makanan siap saji"
                        value={form.readyFoodStorage}
                        onChange={(v) => set('readyFoodStorage', v)}
                        options={LEPTO_READY_FOOD_STORAGE.map((v) => ({
                            value: v,
                            label: LEPTO_READY_FOOD_STORAGE_LABEL[v],
                        }))}
                    />
                    <YesNoField
                        label="Sudah ada pengendalian tikus?"
                        value={form.ratControlDone}
                        onChange={(v) => set('ratControlDone', v)}
                    />
                    <div>
                        <Label className="text-[12.5px]">
                            Tindakan pengendalian tikus
                        </Label>
                        <Input
                            className="mt-1"
                            value={form.ratControlAction}
                            onChange={(e) =>
                                set('ratControlAction', e.target.value)
                            }
                        />
                    </div>
                </div>
            </section>

            {/* IV. Kasus serupa, spesimen, kontak & tim */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    IV. Kasus Serupa, Pemeriksaan Spesimen &amp; Kontak
                </h2>
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <Label>Kasus Serupa di Sekitar Rumah</Label>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addRow('similarCases')}
                        >
                            <Plus className="size-3.5" aria-hidden />
                            Tambah Kasus
                        </Button>
                    </div>
                    {form.similarCases.map((row, idx) => (
                        <div
                            key={idx}
                            className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2 md:grid-cols-4"
                        >
                            <Input
                                placeholder="Nama KK"
                                value={row.nameKK}
                                onChange={(e) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'nameKK',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Umur L"
                                inputMode="numeric"
                                value={row.ageL}
                                onChange={(e) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'ageL',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Umur P"
                                inputMode="numeric"
                                value={row.ageP}
                                onChange={(e) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'ageP',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Pekerjaan"
                                value={row.occupation}
                                onChange={(e) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'occupation',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Alamat"
                                className="md:col-span-2"
                                value={row.address}
                                onChange={(e) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'address',
                                        e.target.value,
                                    )
                                }
                            />
                            <DateField
                                id={`similarSpecDate-${idx}`}
                                value={row.specimenDate}
                                onChange={(v) =>
                                    updateRow(
                                        'similarCases',
                                        idx,
                                        'specimenDate',
                                        v,
                                    )
                                }
                            />
                            <div className="flex gap-2">
                                <Select
                                    value={row.note || 'unset'}
                                    onValueChange={(v) =>
                                        updateRow(
                                            'similarCases',
                                            idx,
                                            'note',
                                            v === 'unset' ? '' : v,
                                        )
                                    }
                                >
                                    <SelectTrigger className="w-full">
                                        <SelectValue placeholder="Keterangan" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="unset">—</SelectItem>
                                        {SIMILAR_NOTE_OPTIONS.map((o) => (
                                            <SelectItem
                                                key={o.value}
                                                value={o.value}
                                            >
                                                {o.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                        removeRow('similarCases', idx)
                                    }
                                    aria-label="Hapus kasus"
                                >
                                    <Trash2 className="size-4" aria-hidden />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <Label>Pemeriksaan Spesimen</Label>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addRow('specimens')}
                        >
                            <Plus className="size-3.5" aria-hidden />
                            Tambah Spesimen
                        </Button>
                    </div>
                    {form.specimens.map((row, idx) => (
                        <div
                            key={idx}
                            className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2 md:grid-cols-4"
                        >
                            <Select
                                value={row.type || 'unset'}
                                onValueChange={(v) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'type',
                                        v === 'unset' ? '' : v,
                                    )
                                }
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Jenis spesimen" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="unset">—</SelectItem>
                                    {LEPTO_SPECIMEN_TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {LEPTO_SPECIMEN_LABEL[t]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Input
                                placeholder="No. spesimen"
                                value={row.number}
                                onChange={(e) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'number',
                                        e.target.value,
                                    )
                                }
                            />
                            <Input
                                placeholder="Lab pengumpul"
                                value={row.collectLab}
                                onChange={(e) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'collectLab',
                                        e.target.value,
                                    )
                                }
                            />
                            <DateField
                                id={`collectDate-${idx}`}
                                value={row.collectDate}
                                onChange={(v) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'collectDate',
                                        v,
                                    )
                                }
                            />
                            <Input
                                placeholder="Lab pemeriksa"
                                value={row.testLab}
                                onChange={(e) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'testLab',
                                        e.target.value,
                                    )
                                }
                            />
                            <DateField
                                id={`testDate-${idx}`}
                                value={row.testDate}
                                onChange={(v) =>
                                    updateRow('specimens', idx, 'testDate', v)
                                }
                            />
                            <Input
                                placeholder="Hasil"
                                value={row.result}
                                onChange={(e) =>
                                    updateRow(
                                        'specimens',
                                        idx,
                                        'result',
                                        e.target.value,
                                    )
                                }
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeRow('specimens', idx)}
                                aria-label="Hapus spesimen"
                            >
                                <Trash2 className="size-4" aria-hidden />
                            </Button>
                        </div>
                    ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Petugas yang Dihubungi</Label>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => addRow('contactOfficers')}
                            >
                                <Plus className="size-3.5" aria-hidden />
                                Tambah
                            </Button>
                        </div>
                        {form.contactOfficers.map((row, idx) => (
                            <div
                                key={idx}
                                className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2 sm:grid-cols-[1fr_1fr_140px_auto]"
                            >
                                <Input
                                    placeholder="Nama"
                                    value={row.name}
                                    onChange={(e) =>
                                        updateRow(
                                            'contactOfficers',
                                            idx,
                                            'name',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Input
                                    placeholder="Jabatan"
                                    value={row.position}
                                    onChange={(e) =>
                                        updateRow(
                                            'contactOfficers',
                                            idx,
                                            'position',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Input
                                    placeholder="Telepon"
                                    value={row.phone}
                                    onChange={(e) =>
                                        updateRow(
                                            'contactOfficers',
                                            idx,
                                            'phone',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                        removeRow('contactOfficers', idx)
                                    }
                                    aria-label="Hapus petugas"
                                >
                                    <Trash2 className="size-4" aria-hidden />
                                </Button>
                            </div>
                        ))}
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Tim Penyelidikan (maks. 5)</Label>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={form.investigationTeam.length >= 5}
                                onClick={() => addRow('investigationTeam')}
                            >
                                <Plus className="size-3.5" aria-hidden />
                                Tambah
                            </Button>
                        </div>
                        {form.investigationTeam.map((row, idx) => (
                            <div
                                key={idx}
                                className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2 sm:grid-cols-[1fr_1fr_140px_auto]"
                            >
                                <Input
                                    placeholder="Nama"
                                    value={row.name}
                                    onChange={(e) =>
                                        updateRow(
                                            'investigationTeam',
                                            idx,
                                            'name',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Input
                                    placeholder="Instansi"
                                    value={row.office}
                                    onChange={(e) =>
                                        updateRow(
                                            'investigationTeam',
                                            idx,
                                            'office',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Input
                                    placeholder="Telepon"
                                    value={row.phone}
                                    onChange={(e) =>
                                        updateRow(
                                            'investigationTeam',
                                            idx,
                                            'phone',
                                            e.target.value,
                                        )
                                    }
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                        removeRow('investigationTeam', idx)
                                    }
                                    aria-label="Hapus anggota tim"
                                >
                                    <Trash2 className="size-4" aria-hidden />
                                </Button>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* V. KLB — only an outbreak investigation needs these figures. */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    <button
                        type="button"
                        onClick={() => setKlbOpen((v) => !v)}
                        aria-expanded={klbOpen}
                        aria-controls="pe-klb-body"
                        className="flex w-full items-center gap-2 text-left"
                    >
                        {klbOpen ? (
                            <ChevronDown className="size-4" aria-hidden />
                        ) : (
                            <ChevronRight className="size-4" aria-hidden />
                        )}
                        <span>V. Penyelidikan KLB Leptospirosis</span>
                        {report.isKlbAlert && (
                            <span className="rounded-[var(--radius-pill)] bg-[var(--pill-warning-bg)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--pill-warning-ink)]">
                                Kasus KLB
                            </span>
                        )}
                        {!klbOpen && (
                            <span className="ml-auto text-[11.5px] font-normal text-muted-foreground">
                                Buka bagian KLB
                            </span>
                        )}
                    </button>
                </h2>
                {klbOpen ? (
                    <div
                        id="pe-klb-body"
                        className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5"
                    >
                        {(
                            [
                                [
                                    'klbPopulationAtRisk',
                                    'Jumlah penduduk berisiko',
                                ],
                                ['klbRodentContacts', 'Kontak tikus positif'],
                                [
                                    'klbFloodMonitored',
                                    'Terpantau pasca banjir',
                                ],
                                ['klbFloodFever', 'Demam / gejala'],
                                ['klbFloodBloodRoutine', 'Darah rutin'],
                                ['klbFloodLeukocytosis', 'Leukositosis'],
                                ['klbFloodSerumTaken', 'Diambil serum'],
                                ['klbFloodRdtPositive', 'RDT Leptospira (+)'],
                                ['klbFloodRdtNegative', 'RDT Leptospira (−)'],
                            ] as const
                        ).map(([field, label]) => (
                            <div key={field}>
                                <Label
                                    htmlFor={`pe-${field}`}
                                    className="text-[12.5px]"
                                >
                                    {label}
                                </Label>
                                <Input
                                    id={`pe-${field}`}
                                    className="mt-1"
                                    type="number"
                                    min={0}
                                    value={form[field]}
                                    onChange={(e) =>
                                        set(field, e.target.value)
                                    }
                                />
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-[12.5px] text-muted-foreground">
                        Bagian ini hanya diisi bila kasus merupakan bagian dari
                        kejadian luar biasa (KLB). Buka bila ditemukan klaster
                        di lapangan.
                    </p>
                )}
            </section>

            {/* VI. Kesimpulan */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    VI. Kesimpulan &amp; Rekomendasi
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <Label htmlFor="conclusion">Kesimpulan</Label>
                        <Textarea
                            id="conclusion"
                            className="mt-1"
                            rows={4}
                            value={form.conclusion}
                            onChange={(e) => set('conclusion', e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="recommendation">Rekomendasi</Label>
                        <Textarea
                            id="recommendation"
                            className="mt-1"
                            rows={4}
                            value={form.recommendation}
                            onChange={(e) =>
                                set('recommendation', e.target.value)
                            }
                        />
                    </div>
                </div>
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push(`/lepto/${reportId}`)}
                    disabled={pending}
                >
                    Batal
                </Button>
                <Button type="button" onClick={submit} disabled={pending}>
                    {pending ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                        <Save className="size-4" aria-hidden />
                    )}
                    Simpan Form PE
                </Button>
            </div>
        </div>
    );
}

const rowTemplates = {
    treatedAt: { name: '', address: '', admissionDate: '' },
    similarCases: {
        nameKK: '',
        ageL: '',
        ageP: '',
        occupation: '',
        address: '',
        specimenDate: '',
        note: '',
    },
    specimens: {
        type: '',
        number: '',
        collectLab: '',
        collectDate: '',
        testLab: '',
        testDate: '',
        result: '',
    },
    contactOfficers: { name: '', position: '', phone: '' },
    investigationTeam: { name: '', office: '', phone: '' },
} as const;
