'use client';

import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    ChevronDown,
    ClipboardCheck,
    Compass,
    Droplets,
    FlaskConical,
    Info,
    ListChecks,
    Loader2,
    Paperclip,
    Plus,
    Save,
    ShieldAlert,
    Sparkles,
    Stethoscope,
    Trash2,
    Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    FormSection,
    FormSummaryPanel,
} from '@/components/forms/step-navigator';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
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
} from '@/lib/domain/lepto-labels';
import { cn } from '@/lib/utils';
import { saveLeptoPeAction } from '../../actions';

const SIMILAR_NOTE_OPTIONS: Array<{ value: string; label: string }> = [
    { value: 'td', label: 'TD — Tidak diperiksa' },
    { value: 'suspek', label: 'Suspek' },
    { value: 'probable', label: 'Probable' },
    { value: 'konfirmasi', label: 'Konfirmasi' },
    { value: 'tt', label: 'TT — Tidak tertular' },
];

const SYMPTOM_KEYS = LEPTO_SYMPTOM_ORDER.slice(0, 12);
const LAB_KEYS = LEPTO_SYMPTOM_ORDER.slice(12);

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

type WizardStep = 1 | 2 | 3 | 4;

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

function GuideCallout({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--pill-info-ink)]">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div>
                <p className="font-semibold">{title}</p>
                <p className="mt-0.5 opacity-90">{children}</p>
            </div>
        </div>
    );
}

/** 1-click segmented Ya/Tidak toggle — click active button again to unset. */
function YesNoToggle({
    label,
    value,
    onChange,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
            <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-foreground">
                {label}
            </span>
            <div
                role="group"
                aria-label={label}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
            >
                <button
                    type="button"
                    aria-pressed={value === 'YA'}
                    onClick={() => onChange(value === 'YA' ? '' : 'YA')}
                    className={cn(
                        'cursor-pointer rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                        value === 'YA'
                            ? 'bg-[var(--pill-warning-bg)] font-semibold text-[var(--pill-warning-ink)] ring-1 ring-[var(--pill-warning-border)]'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    Ya
                </button>
                <button
                    type="button"
                    aria-pressed={value === 'TIDAK'}
                    onClick={() => onChange(value === 'TIDAK' ? '' : 'TIDAK')}
                    className={cn(
                        'cursor-pointer rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                        value === 'TIDAK'
                            ? 'bg-[var(--surface)] font-semibold text-foreground shadow-2xs ring-1 ring-[var(--border)]'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    Tidak
                </button>
            </div>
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
            <Label className="text-[12px] leading-snug">{label}</Label>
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

function OptionalAccordion({
    title,
    hint,
    count,
    defaultOpen = false,
    children,
}: {
    title: string;
    hint?: string;
    count?: number;
    defaultOpen?: boolean;
    children: React.ReactNode;
}) {
    return (
        <details
            open={defaultOpen}
            className="group overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
        >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-semibold text-foreground select-none hover:bg-[var(--raised)]/30">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span>{title}</span>
                        {typeof count === 'number' && count > 0 ? (
                            <span className="rounded-full bg-[var(--active)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                                {count} terisi
                            </span>
                        ) : (
                            <span className="rounded-full border border-[var(--border)] bg-[var(--ground)] px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                                Opsional
                            </span>
                        )}
                    </div>
                    {hint ? (
                        <p className="mt-0.5 text-[12px] font-normal text-muted-foreground">
                            {hint}
                        </p>
                    ) : null}
                </div>
                <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
                    aria-hidden
                />
            </summary>
            <div className="space-y-4 border-t border-[var(--rule)] p-4">
                {children}
            </div>
        </details>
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
    const [activeStep, setActiveStep] = useState<WizardStep>(1);
    const [showAllSteps, setShowAllSteps] = useState(false);
    const [form, setForm] = useState<LeptoPeInitial>(() =>
        defaultForm(initialPe, report),
    );

    const hasKlbData = useMemo(() => {
        if (report.isKlbAlert) return true;
        return KLB_FIELDS.some((key) => {
            const value = initialPe?.[key];
            return value !== undefined && value !== null && value !== '';
        });
    }, [initialPe, report.isKlbAlert]);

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

    const detectedRisks = useMemo(() => {
        const list: string[] = [];
        if (form.floodTwoWeeks === 'YA') list.push('Banjir 2 mgg');
        if (form.ratsAtHome === 'YA') list.push('Tikus di rumah');
        if (form.livestockAtHome === 'YA') list.push('Ternak di rumah');
        if (form.ratsAtWork === 'YA') list.push('Tikus di tempat kerja');
        if (form.floodContactCommute === 'YA') list.push('Kontak banjir');
        if (form.visitedForestField === 'YA') list.push('Sawah/hutan/kebun');
        if (form.hasSkinWound === 'YA') list.push('Luka kulit');
        if (form.neighborsSimilarIllness === 'YA')
            list.push('Tetangga sakit serupa');
        if (form.drainCondition && form.drainCondition !== 'LANCAR') {
            list.push('Selokan buruk/tergenang');
        }
        if (report.isKlbAlert) list.push('Kasus KLB');
        return list;
    }, [form, report.isKlbAlert]);

    const step1Done = Boolean(form.peDate && form.officerName.trim());
    const step2Done = useMemo(
        () =>
            Boolean(form.peOutcome) ||
            SYMPTOM_KEYS.some((k) => symptomMap[k] === 'YA'),
        [form.peOutcome, symptomMap],
    );
    const step3Done = useMemo(
        () =>
            Boolean(
                form.floodTwoWeeks ||
                    form.ratsAtHome ||
                    form.livestockAtHome ||
                    form.drainCondition ||
                    form.hasSkinWound ||
                    form.neighborsSimilarIllness ||
                    form.hygieneWashFrequency,
            ),
        [form],
    );
    const step4Done = Boolean(
        form.conclusion.trim() || form.recommendation.trim(),
    );

    const stepsMeta: Array<{
        num: WizardStep;
        label: string;
        done: boolean;
    }> = [
        { num: 1, label: 'Data Dasar PE', done: step1Done },
        { num: 2, label: 'Klinis & Lab', done: step2Done },
        { num: 3, label: 'Faktor Risiko', done: step3Done },
        { num: 4, label: 'Kesimpulan', done: step4Done },
    ];

    function draftConclusion() {
        const risks = detectedRisks.filter((r) => r !== 'Kasus KLB');
        const activeSymptoms = SYMPTOM_KEYS.filter(
            (k) => symptomMap[k] === 'YA',
        ).map((k) => LEPTO_SYMPTOM_KEY_LABEL[k] ?? k);

        const concl =
            risks.length > 0
                ? `Telah dilakukan PE Leptospirosis pada pasien ${report.patientName} (${report.kelurahan ?? 'wilayah domisili'}). Ditemukan faktor risiko paparan dalam 2 minggu terakhir berupa: ${risks.join(', ')}.${activeSymptoms.length > 0 ? ` Gejala yang tercatat: ${activeSymptoms.slice(0, 6).join(', ')}.` : ''}`
                : `Telah dilakukan PE Leptospirosis pada pasien ${report.patientName} (${report.kelurahan ?? 'wilayah domisili'}). Tidak ditemukan paparan banjir/tikus yang menonjol dari wawancara lapangan; pemantauan klinis dan lingkungan tetap dilanjutkan.`;

        const recs: string[] = [
            'Edukasi PHBS kepada pasien dan keluarga (cuci tangan/kaki pakai sabun setelah aktivitas berisiko).',
        ];
        if (form.ratsAtHome === 'YA' || form.ratsAtWork === 'YA') {
            recs.push(
                'Pengendalian populasi tikus dan penutupan akses pangan/air oleh keluarga dan kader lingkungan.',
            );
        }
        if (form.hasSkinWound === 'YA') {
            recs.push(
                'Perawatan luka kulit secara higienis dan penggunaan APD/sepatu boot saat kontak air/tanah.',
            );
        }
        if (
            form.floodTwoWeeks === 'YA' ||
            form.floodContactCommute === 'YA' ||
            (form.drainCondition && form.drainCondition !== 'LANCAR')
        ) {
            recs.push(
                'Koordinasi lintas sektor (RT/RW/Kelurahan) untuk perbaikan drainase dan kewaspadaan pascabanjir.',
            );
        }
        if (form.neighborsSimilarIllness === 'YA' || report.isKlbAlert) {
            recs.push(
                'Penelusuran aktif kasus demam serupa di sekitar tempat tinggal pasien untuk deteksi dini klaster/KLB.',
            );
        }

        setForm((prev) => ({
            ...prev,
            conclusion: concl,
            recommendation: recs.map((r, i) => `${i + 1}. ${r}`).join('\n'),
        }));
        toast.success('Draf kesimpulan & rekomendasi disusun dari temuan PE.');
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
            if (!form.peDate || !form.officerName.trim()) {
                setActiveStep(1);
            }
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
            ? `${report.patientAge} th ${report.patientAgeMonths} bl`
            : `${report.patientAge} th`;

    const showStep = (step: WizardStep) => showAllSteps || activeStep === step;

    const yesNoLabel = (field: keyof LeptoPeInitial, label: string) => (
        <YesNoToggle
            label={label}
            value={String(form[field] ?? '')}
            onChange={(v) => set(field, v as never)}
        />
    );

    const klbFilledCount = KLB_FIELDS.filter((k) =>
        Boolean(String(form[k] ?? '').trim()),
    ).length;

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-4">
                {error && (
                    <div
                        role="alert"
                        className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                    >
                        {error}
                    </div>
                )}

                {/* Stepper Toolbar */}
                <div className="surface flex flex-col gap-2.5 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <nav
                        aria-label="Langkah pengisian Form PE"
                        className="grid flex-1 grid-cols-2 gap-1.5 sm:grid-cols-4"
                    >
                        {stepsMeta.map((s) => {
                            const isCurrent =
                                !showAllSteps && activeStep === s.num;
                            return (
                                <button
                                    key={s.num}
                                    type="button"
                                    onClick={() => {
                                        setActiveStep(s.num);
                                        setShowAllSteps(false);
                                    }}
                                    aria-current={
                                        isCurrent ? 'step' : undefined
                                    }
                                    className={cn(
                                        'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                                        isCurrent
                                            ? 'border-[var(--accent)] bg-[var(--active)] text-foreground'
                                            : s.done
                                              ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)]/55 text-foreground'
                                              : 'border-transparent bg-[var(--ground)]/70 text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'grid size-5 shrink-0 place-items-center rounded-full font-mono text-[11px] font-bold tabular-nums',
                                            s.done
                                                ? 'bg-[var(--positive)] text-white'
                                                : isCurrent
                                                  ? 'bg-[var(--accent)] text-white'
                                                  : 'border border-[var(--border)] bg-[var(--surface)] text-foreground',
                                        )}
                                        aria-hidden
                                    >
                                        {s.done ? '✓' : s.num}
                                    </span>
                                    <span className="truncate text-[12px] font-medium">
                                        {s.label}
                                    </span>
                                </button>
                            );
                        })}
                    </nav>

                    <button
                        type="button"
                        onClick={() => setShowAllSteps((v) => !v)}
                        className="shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-2.5 py-1.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                        {showAllSteps ? 'Mode 1 Langkah' : 'Tampilkan Semua'}
                    </button>
                </div>

                {/* STEP 1 — Data Dasar PE */}
                {showStep(1) && (
                    <div className="space-y-4">
                        <FormSection
                            id="pe-step-1"
                            title="1. Data Dasar PE & Petugas"
                            hint="Identitas pasien sudah ditarik otomatis. Wajib diisi hanya Tanggal PE dan Nama Petugas."
                            icon={
                                <ClipboardCheck
                                    className="size-4"
                                    aria-hidden
                                />
                            }
                        >
                            <GuideCallout title="Panduan Langkah 1">
                                Pastikan <strong>Tanggal PE</strong> dan{' '}
                                <strong>Nama Petugas PE</strong> (bertanda{' '}
                                <span className="text-destructive">*</span>)
                                sudah terisi. Detail pelapor tambahan dan alamat
                                PE bersifat opsional dan dapat dibuka di bawah
                                bila diperlukan untuk dokumen resmi.
                            </GuideCallout>

                            <dl className="grid gap-x-4 gap-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/50 p-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                    <dt className="text-[11px] text-muted-foreground uppercase">
                                        Nama Penderita
                                    </dt>
                                    <dd className="font-semibold text-foreground">
                                        {report.patientName}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[11px] text-muted-foreground uppercase">
                                        Umur / JK
                                    </dt>
                                    <dd className="font-medium tabular-nums">
                                        {ageLabel} / {genderLabel}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[11px] text-muted-foreground uppercase">
                                        Mulai Sakit / Dirawat
                                    </dt>
                                    <dd className="font-mono text-[12px] tabular-nums">
                                        {report.onsetDate}
                                        {report.admissionDate
                                            ? ` / ${report.admissionDate}`
                                            : ''}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2">
                                    <dt className="text-[11px] text-muted-foreground uppercase">
                                        Alamat Domisili
                                    </dt>
                                    <dd className="font-medium">
                                        {report.patientAddress}
                                        {report.rt || report.rw
                                            ? ` (RT ${report.rt ?? '-'} / RW ${report.rw ?? '-'})`
                                            : ''}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[11px] text-muted-foreground uppercase">
                                        Kelurahan / Kec.
                                    </dt>
                                    <dd className="font-medium">
                                        {[report.kelurahan, report.kecamatan]
                                            .filter(Boolean)
                                            .join(', ') || '—'}
                                    </dd>
                                </div>
                            </dl>

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                    <Label htmlFor="peDate">
                                        Tanggal PE{' '}
                                        <span className="text-destructive">
                                            *
                                        </span>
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
                                    <Label htmlFor="officerName">
                                        Nama Petugas PE{' '}
                                        <span className="text-destructive">
                                            *
                                        </span>
                                    </Label>
                                    <Input
                                        id="officerName"
                                        className="mt-1"
                                        value={form.officerName}
                                        onChange={(e) =>
                                            set('officerName', e.target.value)
                                        }
                                        placeholder="Nama lengkap petugas"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="officerNip">
                                        NIP Petugas
                                    </Label>
                                    <Input
                                        id="officerNip"
                                        className="mt-1 font-mono"
                                        value={form.officerNip}
                                        onChange={(e) =>
                                            set('officerNip', e.target.value)
                                        }
                                        placeholder="Opsional"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="investigationDate">
                                        Tanggal Penyelidikan
                                    </Label>
                                    <DateField
                                        id="investigationDate"
                                        className="mt-1"
                                        value={form.investigationDate}
                                        onChange={(v) =>
                                            set('investigationDate', v)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="noEpid">
                                        No. Epidemiologi
                                    </Label>
                                    <Input
                                        id="noEpid"
                                        className="mt-1 font-mono"
                                        value={form.noEpid}
                                        onChange={(e) =>
                                            set('noEpid', e.target.value)
                                        }
                                        maxLength={20}
                                        placeholder="Opsional"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="investigatorName">
                                        Ketua / Pewawancara
                                    </Label>
                                    <Input
                                        id="investigatorName"
                                        className="mt-1"
                                        value={form.investigatorName}
                                        onChange={(e) =>
                                            set(
                                                'investigatorName',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Opsional"
                                    />
                                </div>
                            </div>
                        </FormSection>

                        <OptionalAccordion
                            title="Detail Pelapor & Lokasi PE Lengkap"
                            hint="Buka hanya jika perlu melengkapi nama pemberi informasi atau mengoreksi wilayah PE."
                        >
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                    <Label htmlFor="repName">
                                        Nama Pemberi Informasi / KK
                                    </Label>
                                    <Input
                                        id="repName"
                                        className="mt-1"
                                        value={form.repName}
                                        onChange={(e) =>
                                            set('repName', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="repOfficeJabatan">
                                        Instansi / Jabatan
                                    </Label>
                                    <Input
                                        id="repOfficeJabatan"
                                        className="mt-1"
                                        value={form.repOfficeJabatan}
                                        onChange={(e) =>
                                            set(
                                                'repOfficeJabatan',
                                                e.target.value,
                                            )
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="pePhone">
                                        Telepon Lokasi PE
                                    </Label>
                                    <Input
                                        id="pePhone"
                                        className="mt-1 font-mono"
                                        value={form.pePhone}
                                        onChange={(e) =>
                                            set('pePhone', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="peKelurahan">
                                        Kelurahan PE
                                    </Label>
                                    <Input
                                        id="peKelurahan"
                                        className="mt-1"
                                        value={form.peKelurahan}
                                        onChange={(e) =>
                                            set('peKelurahan', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="peKecamatan">
                                        Kecamatan PE
                                    </Label>
                                    <Input
                                        id="peKecamatan"
                                        className="mt-1"
                                        value={form.peKecamatan}
                                        onChange={(e) =>
                                            set('peKecamatan', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="peKabKota">
                                        Kabupaten / Kota PE
                                    </Label>
                                    <Input
                                        id="peKabKota"
                                        className="mt-1"
                                        value={form.peKabKota}
                                        onChange={(e) =>
                                            set('peKabKota', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="peProvinsi">
                                        Provinsi PE
                                    </Label>
                                    <Input
                                        id="peProvinsi"
                                        className="mt-1"
                                        value={form.peProvinsi}
                                        onChange={(e) =>
                                            set('peProvinsi', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="repKabKota">
                                        Kab/Kota Pelapor
                                    </Label>
                                    <Input
                                        id="repKabKota"
                                        className="mt-1"
                                        value={form.repKabKota}
                                        onChange={(e) =>
                                            set('repKabKota', e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="repProvinsi">
                                        Provinsi Pelapor
                                    </Label>
                                    <Input
                                        id="repProvinsi"
                                        className="mt-1"
                                        value={form.repProvinsi}
                                        onChange={(e) =>
                                            set('repProvinsi', e.target.value)
                                        }
                                    />
                                </div>
                            </div>
                        </OptionalAccordion>
                    </div>
                )}

                {/* STEP 2 — Klinis & Lab */}
                {showStep(2) && (
                    <div className="space-y-4">
                        <FormSection
                            id="pe-step-2"
                            title="2. Gejala Klinis, Lab & Keadaan Penderita"
                            hint="Sudah terisi otomatis dari laporan kasus — klik chip gejala untuk memperbarui."
                            icon={
                                <Stethoscope className="size-4" aria-hidden />
                            }
                        >
                            <GuideCallout title="Panduan Langkah 2">
                                Gejala klinis dan hasil lab awal ditarik
                                otomatis dari laporan RS/Puskesmas. Klik chip
                                gejala di bawah untuk menandai{' '}
                                <strong>Ada (Ya)</strong> atau{' '}
                                <strong>Tidak</strong> tanpa perlu membuka
                                dropdown satu per satu.
                            </GuideCallout>

                            <div className="space-y-2">
                                <Label className="text-[12px] font-semibold text-foreground">
                                    Gejala &amp; Tanda Klinis (klik untuk ubah)
                                </Label>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {SYMPTOM_KEYS.map((key) => {
                                        const isYes = symptomMap[key] === 'YA';
                                        const label =
                                            LEPTO_SYMPTOM_KEY_LABEL[key] ?? key;
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                aria-pressed={isYes}
                                                onClick={() =>
                                                    setSymptom(
                                                        key,
                                                        isYes ? 'TIDAK' : 'YA',
                                                    )
                                                }
                                                className={cn(
                                                    'flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-[12.5px] transition-colors',
                                                    isYes
                                                        ? 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] font-medium text-[var(--pill-warning-ink)]'
                                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                                )}
                                            >
                                                <span className="truncate">
                                                    {label}
                                                </span>
                                                <span className="shrink-0 font-mono text-[11px] font-semibold">
                                                    {isYes ? 'Ya' : 'Tidak'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="grid gap-3 border-t border-[var(--rule)] pt-4 sm:grid-cols-2 lg:grid-cols-3">
                                <EnumField
                                    label="Keadaan Penderita Terkini"
                                    value={form.peOutcome}
                                    onChange={(v) => set('peOutcome', v)}
                                    options={LEPTO_OUTCOMES.map((o) => ({
                                        value: o,
                                        label: LEPTO_OUTCOME_LABEL[o],
                                    }))}
                                />
                                <div>
                                    <Label htmlFor="peOutcomeDate">
                                        Tanggal Keadaan / Meninggal
                                    </Label>
                                    <DateField
                                        id="peOutcomeDate"
                                        className="mt-1"
                                        value={form.peOutcomeDate}
                                        onChange={(v) =>
                                            set('peOutcomeDate', v)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="peMedicationDate">
                                        Tanggal Mulai Obat
                                    </Label>
                                    <DateField
                                        id="peMedicationDate"
                                        className="mt-1"
                                        value={form.peMedicationDate}
                                        onChange={(v) =>
                                            set('peMedicationDate', v)
                                        }
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 border-t border-[var(--rule)] pt-4">
                                <Label className="text-[12px] font-semibold text-foreground">
                                    Hasil Pemeriksaan Penunjang Lab (opsional)
                                </Label>
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {LAB_KEYS.map((key) => (
                                        <div key={key}>
                                            <Label
                                                htmlFor={`lab-${key}`}
                                                className="text-[12px]"
                                            >
                                                {LEPTO_SYMPTOM_KEY_LABEL[key] ??
                                                    key}
                                            </Label>
                                            <Input
                                                id={`lab-${key}`}
                                                className="mt-1 font-mono"
                                                value={symptomMap[key] ?? ''}
                                                onChange={(e) =>
                                                    setSymptom(
                                                        key,
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Belum ada hasil"
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <Label htmlFor="diseaseTimeline">
                                    Kronologi / Perjalanan Penyakit
                                </Label>
                                <Textarea
                                    id="diseaseTimeline"
                                    className="mt-1"
                                    rows={2}
                                    value={form.diseaseTimeline}
                                    onChange={(e) =>
                                        set('diseaseTimeline', e.target.value)
                                    }
                                    placeholder="Ringkasan perjalanan sakit sejak mulai demam hingga pemeriksaan"
                                />
                            </div>
                        </FormSection>

                        <OptionalAccordion
                            title="Riwayat Berobat di Faskes Sebelumnya"
                            hint="Catat bila pasien pernah berobat di klinik, bidan, atau RS lain sebelum kasus dilaporkan."
                            count={form.treatedAt.length}
                        >
                            <div className="flex justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => addRow('treatedAt')}
                                >
                                    <Plus className="size-3.5" aria-hidden />
                                    Tambah Faskes
                                </Button>
                            </div>
                            {form.treatedAt.map((row, idx) => (
                                <div
                                    key={idx}
                                    className="grid gap-2 sm:grid-cols-[1fr_1fr_160px_auto]"
                                >
                                    <Input
                                        placeholder="Nama RS / Klinik"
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
                                        id={`treated-date-${idx}`}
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
                                        size="icon-sm"
                                        onClick={() =>
                                            removeRow('treatedAt', idx)
                                        }
                                        aria-label="Hapus riwayat faskes"
                                    >
                                        <Trash2
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </Button>
                                </div>
                            ))}
                        </OptionalAccordion>
                    </div>
                )}

                {/* STEP 3 — Faktor Risiko (14 hari terakhir) */}
                {showStep(3) && (
                    <FormSection
                        id="pe-step-3"
                        title="3. Faktor Risiko & Lingkungan (2 Minggu Terakhir)"
                        hint="Gunakan tombol Ya / Tidak 1-klik. Klik ulang tombol aktif untuk mengosongkan."
                        icon={<Droplets className="size-4" aria-hidden />}
                    >
                        <GuideCallout title="Panduan Langkah 3 — Masa Inkubasi">
                            Tanyakan paparan dalam{' '}
                            <strong>14 hari sebelum mulai sakit</strong>{' '}
                            (demam). Tidak semua pertanyaan harus diisi — cukup
                            yang relevan dengan kondisi rumah, pekerjaan, dan
                            aktivitas pasien.
                        </GuideCallout>

                        {/* 3A */}
                        <div className="space-y-2.5">
                            <h3 className="text-[12.5px] font-semibold text-foreground">
                                A. Lingkungan Rumah &amp; Banjir
                            </h3>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {yesNoLabel(
                                    'floodTwoWeeks',
                                    'Banjir di rumah / sekitar (2 minggu terakhir)',
                                )}
                                {yesNoLabel(
                                    'ratsAtHome',
                                    'Ada tikus / tanda tikus di rumah',
                                )}
                                {yesNoLabel(
                                    'livestockAtHome',
                                    'Memelihara ternak / hewan peliharaan di rumah',
                                )}
                                {yesNoLabel(
                                    'neighborsSimilarIllness',
                                    'Ada tetangga / keluarga dengan gejala serupa',
                                )}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-3">
                                <EnumField
                                    label="Kondisi Selokan / Drainase"
                                    value={form.drainCondition}
                                    onChange={(v) => set('drainCondition', v)}
                                    options={LEPTO_DRAIN_CONDITIONS.map(
                                        (v) => ({
                                            value: v,
                                            label: LEPTO_DRAIN_LABEL[v],
                                        }),
                                    )}
                                />
                                <div>
                                    <Label
                                        htmlFor="floodDurationText"
                                        className="text-[12px]"
                                    >
                                        Lama Banjir / Genangan
                                    </Label>
                                    <Input
                                        id="floodDurationText"
                                        className="mt-1"
                                        value={form.floodDurationText}
                                        onChange={(e) =>
                                            set(
                                                'floodDurationText',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Contoh: 2 hari"
                                    />
                                </div>
                                <div>
                                    <Label
                                        htmlFor="neighborsIllnessWhen"
                                        className="text-[12px]"
                                    >
                                        Kapan Tetangga Sakit
                                    </Label>
                                    <Input
                                        id="neighborsIllnessWhen"
                                        className="mt-1"
                                        value={form.neighborsIllnessWhen}
                                        onChange={(e) =>
                                            set(
                                                'neighborsIllnessWhen',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Contoh: 1 minggu lalu"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* 3B */}
                        <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
                            <h3 className="text-[12.5px] font-semibold text-foreground">
                                B. Aktivitas, Air &amp; Lingkungan Kerja
                            </h3>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {yesNoLabel(
                                    'visitedForestField',
                                    'Ke sawah, kebun, hutan, atau rawa',
                                )}
                                {yesNoLabel(
                                    'floodContactCommute',
                                    'Melewati banjir / genangan saat bepergian',
                                )}
                                {yesNoLabel(
                                    'ratsAtWork',
                                    'Ada tikus di tempat kerja',
                                )}
                                {yesNoLabel(
                                    'animalsAtWork',
                                    'Ada hewan / ternak di tempat kerja',
                                )}
                                {yesNoLabel(
                                    'actCleanDrainApd',
                                    'Membersihkan selokan (tanpa/pakai APD)',
                                )}
                                {yesNoLabel(
                                    'actIrrigationApd',
                                    'Kontak irigasi / saluran air pertanian',
                                )}
                                {yesNoLabel(
                                    'actFloodContactApd',
                                    'Membersihkan sisa banjir',
                                )}
                                {yesNoLabel(
                                    'actWashRiver',
                                    'Mencuci di sungai / kali',
                                )}
                                {yesNoLabel(
                                    'actBatheRiver',
                                    'Mandi di sungai / kali',
                                )}
                                {yesNoLabel(
                                    'actMineFishRiver',
                                    'Memancing / mencari ikan di sungai',
                                )}
                                {yesNoLabel(
                                    'contactRatApd',
                                    'Kontak langsung dengan tikus / bangkai tikus',
                                )}
                                {yesNoLabel(
                                    'contactLivestockApd',
                                    'Kontak urine / kotoran ternak',
                                )}
                            </div>
                        </div>

                        {/* 3C */}
                        <div className="space-y-2.5 border-t border-[var(--rule)] pt-4">
                            <h3 className="text-[12.5px] font-semibold text-foreground">
                                C. Higiene Diri, Luka &amp; Penyimpanan Pangan
                            </h3>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {yesNoLabel(
                                    'hygieneSoapDisinfectant',
                                    'Mencuci tangan/kaki memakai sabun / disinfektan',
                                )}
                                {yesNoLabel(
                                    'hasSkinWound',
                                    'Ada luka / lecet kulit saat beraktivitas',
                                )}
                                {yesNoLabel(
                                    'rawFoodStock',
                                    'Menyimpan stok bahan makanan mentah',
                                )}
                                {yesNoLabel(
                                    'ratControlDone',
                                    'Sudah dilakukan pengendalian tikus',
                                )}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <EnumField
                                    label="Frekuensi Cuci Tangan / Kaki"
                                    value={form.hygieneWashFrequency}
                                    onChange={(v) =>
                                        set('hygieneWashFrequency', v)
                                    }
                                    options={LEPTO_HYGIENE_FREQUENCIES.map(
                                        (v) => ({
                                            value: v,
                                            label: LEPTO_HYGIENE_LABEL[v],
                                        }),
                                    )}
                                />
                                <EnumField
                                    label="Perawatan Luka"
                                    value={form.woundCare}
                                    onChange={(v) => set('woundCare', v)}
                                    options={LEPTO_WOUND_CARE.map((v) => ({
                                        value: v,
                                        label: LEPTO_WOUND_CARE_LABEL[v],
                                    }))}
                                />
                                <EnumField
                                    label="Penyimpanan Bahan Mentah"
                                    value={form.rawFoodStorage}
                                    onChange={(v) => set('rawFoodStorage', v)}
                                    options={LEPTO_RAW_FOOD_STORAGE.map(
                                        (v) => ({
                                            value: v,
                                            label: LEPTO_RAW_FOOD_STORAGE_LABEL[
                                                v
                                            ],
                                        }),
                                    )}
                                />
                                <EnumField
                                    label="Penyimpanan Makanan Matang"
                                    value={form.readyFoodStorage}
                                    onChange={(v) => set('readyFoodStorage', v)}
                                    options={LEPTO_READY_FOOD_STORAGE.map(
                                        (v) => ({
                                            value: v,
                                            label: LEPTO_READY_FOOD_STORAGE_LABEL[
                                                v
                                            ],
                                        }),
                                    )}
                                />
                                <div className="sm:col-span-2">
                                    <Label
                                        htmlFor="ratControlAction"
                                        className="text-[12px]"
                                    >
                                        Tindakan Pengendalian Tikus (bila ada)
                                    </Label>
                                    <Input
                                        id="ratControlAction"
                                        className="mt-1"
                                        value={form.ratControlAction}
                                        onChange={(e) =>
                                            set(
                                                'ratControlAction',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Contoh: Perangkap tikus, pembersihan gudang"
                                    />
                                </div>
                            </div>
                        </div>
                    </FormSection>
                )}

                {/* STEP 4 — Kesimpulan & Data Opsional */}
                {showStep(4) && (
                    <div className="space-y-4">
                        <FormSection
                            id="pe-step-4"
                            title="4. Kesimpulan & Rekomendasi Tindak Lanjut"
                            hint="Anda bisa menyusun draf otomatis dari faktor risiko yang sudah dicentang, lalu menyuntingnya."
                            icon={<ListChecks className="size-4" aria-hidden />}
                            aside={
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={draftConclusion}
                                >
                                    <Sparkles
                                        className="size-3.5 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    Susun Draf Otomatis
                                </Button>
                            }
                        >
                            <GuideCallout title="Panduan Langkah 4">
                                Klik <strong>Susun Draf Otomatis</strong> untuk
                                membuat ringkasan awal dari jawaban Langkah 3.
                                Bagian Spesimen, Kasus Serupa, Tim, dan KLB di
                                bawah bersifat opsional — buka hanya bila ada
                                data lapangan.
                            </GuideCallout>

                            <div className="grid gap-3 md:grid-cols-2">
                                <div>
                                    <Label htmlFor="conclusion">
                                        Kesimpulan PE
                                    </Label>
                                    <Textarea
                                        id="conclusion"
                                        className="mt-1"
                                        rows={5}
                                        value={form.conclusion}
                                        onChange={(e) =>
                                            set('conclusion', e.target.value)
                                        }
                                        placeholder="Ringkasan temuan epidemiologis & faktor risiko utama"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="recommendation">
                                        Rekomendasi &amp; Tindak Lanjut
                                    </Label>
                                    <Textarea
                                        id="recommendation"
                                        className="mt-1"
                                        rows={5}
                                        value={form.recommendation}
                                        onChange={(e) =>
                                            set(
                                                'recommendation',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Langkah edukasi PHBS, pengendalian tikus, koordinasi lintas sektor"
                                    />
                                </div>
                            </div>
                        </FormSection>

                        <FormSection
                            id="pe-step-4-attachments"
                            title="Lampiran & Dokumentasi PE (Opsional)"
                            hint="Foto kunjungan lapangan, kondisi lingkungan/banjir, berita acara PE, atau hasil lab (PDF/JPG/PNG/WEBP, maks. 10 MB)."
                            icon={<Paperclip className="size-4" aria-hidden />}
                        >
                            <AttachmentDropzone
                                leptoReportId={reportId}
                                title="Unggah berkas dokumentasi PE"
                                subtitle="Foto lapangan, dokumen PE bertanda tangan, atau hasil lab (PDF/JPG/PNG/WEBP, maks. 10 MB)"
                            />
                        </FormSection>

                        <OptionalAccordion
                            title="Pencarian Kasus Serupa di Sekitar Rumah"
                            hint="Isi jika ditemukan tetangga atau anggota keluarga lain dengan demam / gejala serupa."
                            count={form.similarCases.length}
                        >
                            <div className="flex justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => addRow('similarCases')}
                                >
                                    <Plus className="size-3.5" aria-hidden />
                                    Tambah Baris
                                </Button>
                            </div>
                            {form.similarCases.map((row, idx) => (
                                <div
                                    key={idx}
                                    className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/40 p-3 sm:grid-cols-3 lg:grid-cols-4"
                                >
                                    <Input
                                        placeholder="Nama / KK"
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
                                        className="sm:col-span-2"
                                        placeholder="Alamat"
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
                                        <SelectTrigger>
                                            <SelectValue placeholder="Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="unset">
                                                Status belum diisi
                                            </SelectItem>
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
                                        size="sm"
                                        onClick={() =>
                                            removeRow('similarCases', idx)
                                        }
                                    >
                                        <Trash2
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Hapus
                                    </Button>
                                </div>
                            ))}
                        </OptionalAccordion>

                        <OptionalAccordion
                            title="Pengambilan & Pemeriksaan Spesimen Lab"
                            hint="Catat jenis spesimen (serum/urin/RDT/MAT) bila ada pengambilan sampel."
                            count={form.specimens.length}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                                    <FlaskConical
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Spesimen laboratorium
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => addRow('specimens')}
                                >
                                    <Plus className="size-3.5" aria-hidden />
                                    Tambah Spesimen
                                </Button>
                            </div>
                            {form.specimens.map((row, idx) => (
                                <div
                                    key={idx}
                                    className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/40 p-3 sm:grid-cols-2 lg:grid-cols-4"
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
                                        <SelectTrigger>
                                            <SelectValue placeholder="Jenis spesimen" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="unset">
                                                Pilih jenis
                                            </SelectItem>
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
                                        placeholder="Lab pengambil"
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
                                        id={`spec-collect-${idx}`}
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
                                        id={`spec-test-${idx}`}
                                        value={row.testDate}
                                        onChange={(v) =>
                                            updateRow(
                                                'specimens',
                                                idx,
                                                'testDate',
                                                v,
                                            )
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
                                        size="sm"
                                        onClick={() =>
                                            removeRow('specimens', idx)
                                        }
                                    >
                                        <Trash2
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Hapus
                                    </Button>
                                </div>
                            ))}
                        </OptionalAccordion>

                        <OptionalAccordion
                            title="Petugas Kontak & Tim Penyelidikan"
                            hint="Maksimal 5 anggota tim untuk dicantumkan pada dokumen resmi PDF PE."
                            count={
                                form.contactOfficers.length +
                                form.investigationTeam.length
                            }
                        >
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium">
                                        <Users
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Petugas Penghubung / Kontak
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() =>
                                            addRow('contactOfficers')
                                        }
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Tambah Kontak
                                    </Button>
                                </div>
                                {form.contactOfficers.map((row, idx) => (
                                    <div
                                        key={idx}
                                        className="grid gap-2 sm:grid-cols-[1fr_1fr_160px_auto]"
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
                                            placeholder="No. HP"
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
                                            size="icon-sm"
                                            onClick={() =>
                                                removeRow(
                                                    'contactOfficers',
                                                    idx,
                                                )
                                            }
                                            aria-label="Hapus petugas kontak"
                                        >
                                            <Trash2
                                                className="size-4"
                                                aria-hidden
                                            />
                                        </Button>
                                    </div>
                                ))}
                            </div>

                            <div className="space-y-3 border-t border-[var(--rule)] pt-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[12px] font-medium">
                                        Tim Penyelidikan (maks. 5 orang)
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        disabled={
                                            form.investigationTeam.length >= 5
                                        }
                                        onClick={() =>
                                            addRow('investigationTeam')
                                        }
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Tambah Anggota
                                    </Button>
                                </div>
                                {form.investigationTeam.map((row, idx) => (
                                    <div
                                        key={idx}
                                        className="grid gap-2 sm:grid-cols-[1fr_1fr_160px_auto]"
                                    >
                                        <Input
                                            placeholder="Nama anggota"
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
                                            placeholder="No. HP"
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
                                            size="icon-sm"
                                            onClick={() =>
                                                removeRow(
                                                    'investigationTeam',
                                                    idx,
                                                )
                                            }
                                            aria-label="Hapus anggota tim"
                                        >
                                            <Trash2
                                                className="size-4"
                                                aria-hidden
                                            />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </OptionalAccordion>

                        <OptionalAccordion
                            title="Bagian V: Penyelidikan KLB Leptospirosis"
                            hint="Hanya diisi bila kasus merupakan bagian dari klaster atau kejadian luar biasa (KLB)."
                            count={klbFilledCount}
                            defaultOpen={hasKlbData}
                        >
                            <div className="grid gap-3 sm:grid-cols-3">
                                {(
                                    [
                                        [
                                            'klbPopulationAtRisk',
                                            'Jumlah penduduk berisiko',
                                        ],
                                        [
                                            'klbRodentContacts',
                                            'Kontak tikus positif',
                                        ],
                                        [
                                            'klbFloodMonitored',
                                            'Terpantau pasca banjir',
                                        ],
                                        ['klbFloodFever', 'Demam / gejala'],
                                        ['klbFloodBloodRoutine', 'Darah rutin'],
                                        [
                                            'klbFloodLeukocytosis',
                                            'Leukositosis',
                                        ],
                                        ['klbFloodSerumTaken', 'Diambil serum'],
                                        [
                                            'klbFloodRdtPositive',
                                            'RDT Leptospira (+)',
                                        ],
                                        [
                                            'klbFloodRdtNegative',
                                            'RDT Leptospira (−)',
                                        ],
                                    ] as const
                                ).map(([field, label]) => (
                                    <div key={field}>
                                        <Label
                                            htmlFor={`pe-${field}`}
                                            className="text-[12px]"
                                        >
                                            {label}
                                        </Label>
                                        <Input
                                            id={`pe-${field}`}
                                            className="mt-1 font-mono tabular-nums"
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
                        </OptionalAccordion>
                    </div>
                )}

                {/* Bottom Step Navigation & Save */}
                <div className="surface flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="flex items-center gap-2">
                        {!showAllSteps && activeStep > 1 ? (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    setActiveStep(
                                        (prev) => (prev - 1) as WizardStep,
                                    )
                                }
                            >
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Sebelumnya
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                    router.push(`/lepto/${reportId}`)
                                }
                                disabled={pending}
                            >
                                Batal
                            </Button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {!showAllSteps && activeStep < 4 ? (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() =>
                                    setActiveStep(
                                        (prev) => (prev + 1) as WizardStep,
                                    )
                                }
                            >
                                Langkah Berikutnya
                                <ArrowRight className="size-3.5" aria-hidden />
                            </Button>
                        ) : null}
                        <Button
                            type="button"
                            size="sm"
                            variant={
                                showAllSteps || activeStep === 4
                                    ? 'default'
                                    : 'outline'
                            }
                            onClick={submit}
                            disabled={pending}
                        >
                            {pending ? (
                                <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <Save className="size-3.5" aria-hidden />
                            )}
                            Simpan Form PE
                        </Button>
                    </div>
                </div>
            </div>

            {/* Sticky Right Sidebar: Summary & Live Risk Factors + Short Guide */}
            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
                <FormSummaryPanel
                    title="Ringkasan PE"
                    subtitle={report.reportNumber}
                    headline={report.patientName}
                    subheadline={`${ageLabel} · ${genderLabel} · ${report.kelurahan ?? '—'}`}
                    badge={report.isKlbAlert ? 'KLB' : 'PE LEPTO'}
                    badgeTone={report.isKlbAlert ? 'bad' : 'info'}
                    checklist={stepsMeta.map((s) => ({
                        key: `step-${s.num}`,
                        label: `${s.num}. ${s.label}`,
                        done: s.done,
                        sectionId: `pe-step-${s.num}`,
                    }))}
                    extra={
                        <div className="space-y-3">
                            <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--ground)]/45 p-3">
                                <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                                    <AlertTriangle
                                        className="size-3.5 text-[var(--warning)]"
                                        aria-hidden
                                    />
                                    Faktor Risiko Terdeteksi (
                                    {detectedRisks.length})
                                </p>
                                {detectedRisks.length === 0 ? (
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Belum ada faktor risiko ditandai Ya pada
                                        Langkah 3.
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                        {detectedRisks.map((risk) => (
                                            <span
                                                key={risk}
                                                className={cn(
                                                    'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none font-medium',
                                                    risk === 'Kasus KLB'
                                                        ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                        : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                                )}
                                            >
                                                {risk}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <Button
                                type="button"
                                className="w-full"
                                size="sm"
                                onClick={submit}
                                disabled={pending}
                            >
                                {pending ? (
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <Save className="size-3.5" aria-hidden />
                                )}
                                Simpan Form PE
                            </Button>
                        </div>
                    }
                />

                <div className="surface space-y-2.5 p-4 text-[12px]">
                    <p className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Compass
                            className="size-3.5 text-[var(--accent)]"
                            aria-hidden
                        />
                        Panduan Singkat PE
                    </p>
                    <ul className="space-y-1.5 leading-relaxed text-muted-foreground">
                        <li className="flex items-start gap-1.5">
                            <CheckCircle2
                                className="mt-0.5 size-3.5 shrink-0 text-[var(--positive)]"
                                aria-hidden
                            />
                            <span>
                                Wajib diisi hanya <strong>Tanggal PE</strong> &amp;{' '}
                                <strong>Nama Petugas</strong>.
                            </span>
                        </li>
                        <li className="flex items-start gap-1.5">
                            <ShieldAlert
                                className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]"
                                aria-hidden
                            />
                            <span>
                                Masa inkubasi: <strong>2–30 hari</strong>{' '}
                                (fokuskan wawancara pada 2 minggu sebelum demam).
                            </span>
                        </li>
                        <li className="flex items-start gap-1.5">
                            <CheckCircle2
                                className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                aria-hidden
                            />
                            <span>
                                Setelah disimpan, hasil PE masuk antrean{' '}
                                <strong>Verifikasi Dinkes</strong>.
                            </span>
                        </li>
                    </ul>
                </div>
            </aside>
        </div>
    );
}
