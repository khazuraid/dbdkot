'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Database,
    FileEdit,
    Info,
    Plus,
    Trash2,
    UserCheck,
    UserPlus,
    X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Fragment,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    useTransition,
} from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { updatePeAction } from '@/app/(dashboard)/pe/actions';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { PeDecisionPanel } from '@/components/ai/pe-decision-panel';
import { VoiceDictationButton } from '@/components/ai/voice-dictation-button';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useEntomologyCalculator } from '@/hooks/use-entomology-calculator';
import {
    createPeSchema,
    normalizeHouseholdSuspects,
    type PeDocumentDefaults,
    type PeHouseholdSuspect,
    type ResolvedPeDocumentMeta,
    summarizePeHouseholdContacts,
} from '@/lib/domain/form-contracts';
import type { PeCandidateDetail } from '@/lib/domain/pe';
import { buildEntomologySurveyRows } from '@/lib/entomology-calculator';
import { cn } from '@/lib/utils';
import { submitPe } from './actions';

export type InitialPeData = {
    id: string;
    reportRSId: string;
    peDate: Date;
    officerName: string;
    officerNip?: string | null;
    headOfPuskesmasName?: string | null;
    headOfPuskesmasNip?: string | null;
    respondentName?: string | null;
    respondentRelation?: string | null;
    travelHistory14d?: string | null;
    otherFeverCasesCount?: number | null;
    rt?: string | null;
    rw?: string | null;
    sourceLocation?: string | null;
    conclusion?: string | null;
    recommendation?: string | null;
    formData?: Record<string, unknown> | null;
    households?: Array<{
        address: string;
        houseCount: number;
        population: number;
        larvaCount: number;
        larvaType?: string | null;
        abateUsed?: boolean | null;
        insidePositive?: boolean | null;
        outsidePositive?: boolean | null;
        containersChecked?: number | null;
        positiveContainers?: number | null;
        hasFeverContact?: boolean | null;
        hasBleedingContact?: boolean | null;
        tourniquetPositive?: boolean | null;
        rdtNs1Positive?: boolean | null;
        suspectName?: string | null;
        suspectAge?: number | null;
        suspects?: PeHouseholdSuspect[];
        notes?: string | null;
    }>;
};

const COMPACT_NUM_INPUT =
    'h-8 w-14 px-1.5 text-center font-mono text-[12.5px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
const MOBILE_NUM_INPUT =
    'h-8 text-[12.5px] font-mono tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

type FormValues = z.input<typeof createPeSchema>;
type Household = FormValues['households'][number];

const PRESET_SYMPTOMS = [
    'Demam',
    'Mual',
    'Muntah',
    'Sakit kepala',
    'Tidak nafsu makan',
    'Nyeri otot / sendi',
    'Ruam / bintik merah (petekie)',
    'Uji Torniket positif',
    'Mimisan / gusi berdarah',
];

const RELATION_PRESETS = [
    'Orang tua',
    'Suami / Istri',
    'Anak',
    'Saudara serumah',
    'Tetangga',
    'Teman kantor / sekolah',
];

const FIRST_ACTIONS = [
    'Berobat ke Puskesmas',
    'Berobat ke dokter praktek swasta',
    'Berobat ke klinik',
    'Berobat ke RS',
    'Swamedikasi / Lainnya',
];

const STEPS = [
    { id: 0, label: '1. Kasus & Responden' },
    { id: 1, label: '2. Penyakit & Lab' },
    { id: 2, label: '3. Lampiran 1 Kemenkes (40+ Rumah)' },
    { id: 3, label: '4. Kondisi & Pengesahan' },
] as const;

const emptyHouse = (num = 1): Household => ({
    address: `Rumah #${num}`,
    houseCount: 1,
    population: 4,
    larvaCount: 0,
    larvaType: 'Aedes aegypti',
    abateUsed: false,
    insidePositive: false,
    outsidePositive: false,
    containersChecked: 2,
    positiveContainers: 0,
    hasFeverContact: false,
    hasBleedingContact: false,
    tourniquetPositive: false,
    rdtNs1Positive: false,
    suspectName: '',
    suspects: [],
    notes: '',
});

function buildInitialHouses(count = 40): Household[] {
    return Array.from({ length: count }, (_, i) => emptyHouse(i + 1));
}

function toIsoDate(value: Date | string | null | undefined): Date | undefined {
    if (!value) return undefined;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? undefined : d;
}

function toDateInputString(value: unknown): string | undefined {
    if (!value) return undefined;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    if (typeof value === 'string') return value.slice(0, 10);
    return undefined;
}

function extractRt(addr?: string | null): string {
    if (!addr) return '';
    const match = addr.match(/\bRT[\s.:/]*(\d{1,3})\b/i);
    return match ? String(parseInt(match[1], 10)).padStart(2, '0') : '';
}

function extractRw(addr?: string | null): string {
    if (!addr) return '';
    const match = addr.match(/\bRW[\s.:/]*(\d{1,3})\b/i);
    return match ? String(parseInt(match[1], 10)).padStart(2, '0') : '';
}

function normalizeLabResult(
    val: string | null | undefined,
): 'POSITIF' | 'NEGATIF' | 'TIDAK_DIPERIKSA' {
    if (!val) return 'TIDAK_DIPERIKSA';
    const upper = val.trim().toUpperCase();
    if (upper === 'POSITIF' || upper === 'POSITIVE' || upper === '+') {
        return 'POSITIF';
    }
    if (upper === 'NEGATIF' || upper === 'NEGATIVE' || upper === '-') {
        return 'NEGATIF';
    }
    return 'TIDAK_DIPERIKSA';
}

function subscribeDesktopQuery(cb: () => void) {
    if (typeof window === 'undefined') return () => {};
    const mql = window.matchMedia('(min-width: 768px)');
    mql.addEventListener('change', cb);
    return () => mql.removeEventListener('change', cb);
}

function getIsDesktop() {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(min-width: 768px)').matches;
}

export function PeForm({
    candidates,
    initialReportId,
    defaultOfficerName,
    defaultDocumentMeta,
    resolvedDocumentMeta,
    customSuratHref = '/pe/surat',
    initialPe,
}: {
    candidates: PeCandidateDetail[];
    initialReportId?: string;
    defaultOfficerName: string;
    defaultDocumentMeta?: PeDocumentDefaults | null;
    resolvedDocumentMeta?: ResolvedPeDocumentMeta;
    customSuratHref?: string;
    initialPe?: InitialPeData;
}) {
    const router = useRouter();
    const [submitting, start] = useTransition();
    const [step, setStep] = useState(0);
    const [customSymptom, setCustomSymptom] = useState('');
    const [houseFilter, setHouseFilter] = useState<
        'ALL' | 'POS' | 'NEG' | 'FEVER'
    >('ALL');
    const [expandedSuspectRows, setExpandedSuspectRows] = useState<
        Record<string, boolean>
    >({});
    const [showSignerOverride, setShowSignerOverride] = useState(false);
    const isDesktop = useSyncExternalStore(
        subscribeDesktopQuery,
        getIsDesktop,
        () => true,
    );

    const effectiveReportId = initialPe?.reportRSId ?? initialReportId;
    const initialCandidate =
        candidates.find((c) => c.id === effectiveReportId) ?? candidates[0];
    const initialFormData =
        (initialPe?.formData as Record<string, unknown>) ?? {};

    const {
        register,
        control,
        handleSubmit,
        setValue,
        getValues,
        formState: { errors },
    } = useForm<FormValues, unknown, z.output<typeof createPeSchema>>({
        resolver: zodResolver(createPeSchema),
        mode: 'onTouched',
        defaultValues: {
            reportRSId: initialPe?.reportRSId ?? initialCandidate?.id ?? '',
            peDate: initialPe?.peDate ? new Date(initialPe.peDate) : new Date(),
            officerName:
                initialPe?.officerName ||
                defaultDocumentMeta?.officerName ||
                defaultOfficerName ||
                '',
            officerNip:
                (initialPe?.officerNip as string | null | undefined) ??
                defaultDocumentMeta?.officerNip ??
                resolvedDocumentMeta?.officerNip ??
                '',
            headOfPuskesmasName:
                (initialPe?.headOfPuskesmasName as string | null | undefined) ??
                defaultDocumentMeta?.headOfPuskesmasName ??
                resolvedDocumentMeta?.headOfPuskesmasName ??
                '',
            headOfPuskesmasNip:
                (initialPe?.headOfPuskesmasNip as string | null | undefined) ??
                defaultDocumentMeta?.headOfPuskesmasNip ??
                resolvedDocumentMeta?.headOfPuskesmasNip ??
                '',
            respondentName: (initialPe?.respondentName as string) ?? '',
            respondentRelation: (initialPe?.respondentRelation as string) ?? '',
            rt:
                initialPe?.rt ||
                initialCandidate?.rt ||
                extractRt(initialCandidate?.patientAddress) ||
                '',
            rw:
                initialPe?.rw ||
                initialCandidate?.rw ||
                extractRw(initialCandidate?.patientAddress) ||
                '',
            respondentAddress:
                (initialFormData.respondentAddress as string) ||
                initialCandidate?.patientAddress ||
                '',
            symptomOnsetDate: toIsoDate(
                (initialFormData.symptomOnsetDate as Date) ||
                    initialCandidate?.symptomOnsetDate,
            ),
            clinicalSymptoms:
                (initialFormData.clinicalSymptoms as string[]) ||
                (initialCandidate?.diagnosis ? ['Demam'] : []),
            dengueAttackOrder:
                (initialFormData.dengueAttackOrder as
                    'Kesatu' | 'Kedua' | 'Ketiga' | 'Lebih dari 3x') ||
                'Kesatu',
            labRdtNs1: normalizeLabResult(
                (initialFormData.labRdtNs1 as string | undefined) ??
                    initialCandidate?.dengueBlot,
            ),
            labIgm: normalizeLabResult(
                (initialFormData.labIgm as string | undefined) ??
                    initialCandidate?.igm,
            ),
            labIgg: normalizeLabResult(
                (initialFormData.labIgg as string | undefined) ??
                    initialCandidate?.igg,
            ),
            labPlatelet:
                (initialFormData.labPlatelet as number) ??
                initialCandidate?.plateletCount ??
                undefined,
            labHematocrit:
                (initialFormData.labHematocrit as number) ??
                initialCandidate?.hematocrit ??
                undefined,
            hasOtherDenguePatients: Boolean(
                initialFormData.hasOtherDenguePatients,
            ),
            otherFeverCasesCount: initialPe?.otherFeverCasesCount ?? 0,
            travelHistory14d: initialPe?.travelHistory14d ?? '',
            respondentAge:
                (initialFormData.respondentAge as number) ?? undefined,
            respondentJob: (initialFormData.respondentJob as string) ?? '',
            patientJob: (initialFormData.patientJob as string) ?? '',
            mainComplaint: (initialFormData.mainComplaint as string) ?? '',
            firstActionTaken:
                (initialFormData.firstActionTaken as string) ?? '',
            comorbidity: (initialFormData.comorbidity as string) ?? '',
            treatmentGiven: (initialFormData.treatmentGiven as string) ?? '',
            currentPatientCondition:
                (initialFormData.currentPatientCondition as string) ||
                'Masih dalam perawatan',
            sourceLocation: initialPe?.sourceLocation ?? '',
            conclusion: initialPe?.conclusion ?? '',
            recommendation: initialPe?.recommendation ?? '',
            additionalNotes: (initialFormData.additionalNotes as string) ?? '',
            households:
                initialPe?.households && initialPe.households.length > 0
                    ? initialPe.households.map((h, idx) => {
                          const suspects = normalizeHouseholdSuspects(h);
                          const hasExplicitLarvaMeta =
                              h.insidePositive !== undefined ||
                              h.outsidePositive !== undefined ||
                              h.positiveContainers !== undefined;
                          const posContainers =
                              h.positiveContainers ??
                              (hasExplicitLarvaMeta ? 0 : (h.larvaCount ?? 0));
                          const insidePos =
                              h.insidePositive ??
                              (!hasExplicitLarvaMeta &&
                                  (h.larvaCount ?? 0) > 0);
                          const outsidePos = h.outsidePositive ?? false;
                          const derivedLarva =
                              insidePos || outsidePos || posContainers > 0
                                  ? 1
                                  : 0;
                          return {
                              address: h.address || `Rumah #${idx + 1}`,
                              houseCount: h.houseCount ?? 1,
                              population: h.population ?? 4,
                              larvaCount: derivedLarva,
                              larvaType:
                                  (h.larvaType as
                                      | 'AEDES_AEGYPTI'
                                      | 'AEDES_ALBOPICTUS'
                                      | 'CAMPURAN'
                                      | 'LAINNYA') ?? undefined,
                              abateUsed: h.abateUsed ?? false,
                              insidePositive: insidePos,
                              outsidePositive: outsidePos,
                              containersChecked: h.containersChecked ?? 2,
                              positiveContainers: posContainers,
                              hasFeverContact:
                                  h.hasFeverContact ??
                                  suspects.some((s) => Boolean(s.hasFever)),
                              hasBleedingContact:
                                  h.hasBleedingContact ??
                                  suspects.some((s) =>
                                      Boolean(s.hasBleedingOrTourniquet),
                                  ),
                              tourniquetPositive:
                                  h.tourniquetPositive ??
                                  suspects.some((s) =>
                                      Boolean(s.hasBleedingOrTourniquet),
                                  ),
                              rdtNs1Positive:
                                  h.rdtNs1Positive ??
                                  suspects.some((s) =>
                                      Boolean(s.rdtNs1Positive),
                                  ),
                              suspectName: h.suspectName ?? '',
                              suspectAge: h.suspectAge ?? undefined,
                              suspects,
                              notes: h.notes ?? '',
                          };
                      })
                    : buildInitialHouses(40),
        },
    });

    const { fields, append, remove } = useFieldArray({
        control,
        name: 'households',
    });

    const selectedReportId = useWatch({ control, name: 'reportRSId' });
    const watchedHouseholds = useWatch({ control, name: 'households' });
    const rawWatchedSymptoms = useWatch({ control, name: 'clinicalSymptoms' });
    const watchedSymptoms = useMemo(
        () => rawWatchedSymptoms ?? [],
        [rawWatchedSymptoms],
    );
    const watchedRelation =
        useWatch({ control, name: 'respondentRelation' }) ?? '';
    const watchedFirstAction =
        useWatch({ control, name: 'firstActionTaken' }) ?? '';
    const watchedCondition =
        useWatch({ control, name: 'currentPatientCondition' }) ?? '';
    const hasOtherDengue = Boolean(
        useWatch({ control, name: 'hasOtherDenguePatients' }),
    );
    const otherFever = Number(
        useWatch({ control, name: 'otherFeverCasesCount' }) ?? 0,
    );

    const watchedOfficerName = useWatch({ control, name: 'officerName' }) ?? '';
    const watchedOfficerNip = useWatch({ control, name: 'officerNip' }) ?? '';
    const watchedHeadName =
        useWatch({ control, name: 'headOfPuskesmasName' }) ?? '';
    const watchedHeadNip =
        useWatch({ control, name: 'headOfPuskesmasNip' }) ?? '';

    const activeReport = useMemo(
        () =>
            candidates.find((c) => c.id === selectedReportId) ??
            initialCandidate,
        [candidates, selectedReportId, initialCandidate],
    );

    // Sync overlapping case-report fields automatically whenever selected report changes (skip if edit mode)
    const prevReportIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (initialPe) return;
        if (!activeReport) return;
        if (prevReportIdRef.current === activeReport.id) return;
        prevReportIdRef.current = activeReport.id;

        setValue('labRdtNs1', normalizeLabResult(activeReport.dengueBlot));
        setValue('labIgm', normalizeLabResult(activeReport.igm));
        setValue('labIgg', normalizeLabResult(activeReport.igg));
        setValue('labPlatelet', activeReport.plateletCount ?? undefined);
        setValue('labHematocrit', activeReport.hematocrit ?? undefined);
        setValue('symptomOnsetDate', toIsoDate(activeReport.symptomOnsetDate));
        setValue('respondentAddress', activeReport.patientAddress ?? '');

        // Pre-populate RT & RW from report or fallback address extraction
        const autoRt =
            activeReport.rt || extractRt(activeReport.patientAddress) || '';
        const autoRw =
            activeReport.rw || extractRw(activeReport.patientAddress) || '';
        if (autoRt) setValue('rt', autoRt);
        if (autoRw) setValue('rw', autoRw);
    }, [activeReport, initialPe, setValue]);

    const surveys = useMemo(
        () => buildEntomologySurveyRows(watchedHouseholds ?? []),
        [watchedHouseholds],
    );

    const tableContacts = useMemo(
        () => summarizePeHouseholdContacts(watchedHouseholds ?? []),
        [watchedHouseholds],
    );

    const effectiveHasOtherDengue =
        hasOtherDengue || tableContacts.otherDengueCount > 0;
    const effectiveOtherFeverCount = Math.max(
        Number.isFinite(otherFever) ? otherFever : 0,
        tableContacts.feverSuspectsCount,
    );

    const metrics = useEntomologyCalculator(
        surveys,
        effectiveHasOtherDengue,
        effectiveOtherFeverCount,
    );

    const customAddedSymptoms = useMemo(
        () => watchedSymptoms.filter((s) => !PRESET_SYMPTOMS.includes(s)),
        [watchedSymptoms],
    );

    function toggleSymptom(item: string) {
        const current = new Set(watchedSymptoms);
        if (current.has(item)) current.delete(item);
        else current.add(item);
        setValue('clinicalSymptoms', [...current]);
    }

    function addManualSymptom() {
        const clean = customSymptom.trim();
        if (!clean) return;
        if (
            watchedSymptoms.some((s) => s.toLowerCase() === clean.toLowerCase())
        ) {
            setCustomSymptom('');
            return;
        }
        setValue('clinicalSymptoms', [...watchedSymptoms, clean]);
        setCustomSymptom('');
    }

    function addMoreHouses(count: number) {
        const startNum = fields.length + 1;
        const rows = Array.from({ length: count }, (_, idx) =>
            emptyHouse(startNum + idx),
        );
        append(rows);
    }

    function handlePositiveContainersChange(idx: number, rawVal: string) {
        const parsed = Number(rawVal || 0);
        const pos = Number.isFinite(parsed)
            ? Math.max(0, Math.round(parsed))
            : 0;
        const curChecked = Number(
            getValues(`households.${idx}.containersChecked`) ?? 0,
        );
        if (pos === 0) {
            setValue(`households.${idx}.larvaCount`, 0, { shouldDirty: true });
            setValue(`households.${idx}.insidePositive`, false, {
                shouldDirty: true,
            });
            setValue(`households.${idx}.outsidePositive`, false, {
                shouldDirty: true,
            });
        } else {
            setValue(`households.${idx}.larvaCount`, 1, { shouldDirty: true });
            if (!Number.isFinite(curChecked) || curChecked < pos) {
                setValue(`households.${idx}.containersChecked`, pos, {
                    shouldDirty: true,
                });
            }
        }
    }

    function handleLocationToggle(
        idx: number,
        which: 'inside' | 'outside',
        checked: boolean,
    ) {
        const cur = getValues(`households.${idx}`);
        const nextInside =
            which === 'inside' ? checked : Boolean(cur?.insidePositive);
        const nextOutside =
            which === 'outside' ? checked : Boolean(cur?.outsidePositive);
        const curPos = Number(cur?.positiveContainers ?? 0);
        const curChecked = Number(cur?.containersChecked ?? 0);

        if (nextInside || nextOutside) {
            setValue(`households.${idx}.larvaCount`, 1, { shouldDirty: true });
            if (!Number.isFinite(curPos) || curPos === 0) {
                setValue(`households.${idx}.positiveContainers`, 1, {
                    shouldDirty: true,
                });
                if (!Number.isFinite(curChecked) || curChecked < 1) {
                    setValue(`households.${idx}.containersChecked`, 1, {
                        shouldDirty: true,
                    });
                }
            }
        } else {
            setValue(`households.${idx}.positiveContainers`, 0, {
                shouldDirty: true,
            });
            setValue(`households.${idx}.larvaCount`, 0, { shouldDirty: true });
        }
    }

    function applySuspectsToHouse(
        idx: number,
        nextSuspects: PeHouseholdSuspect[],
    ) {
        setValue(`households.${idx}.suspects`, nextSuspects, {
            shouldDirty: true,
        });
        setValue(
            `households.${idx}.hasFeverContact`,
            nextSuspects.some((s) => Boolean(s.hasFever)),
        );
        const anyBleed = nextSuspects.some((s) =>
            Boolean(s.hasBleedingOrTourniquet),
        );
        setValue(`households.${idx}.hasBleedingContact`, anyBleed);
        setValue(`households.${idx}.tourniquetPositive`, anyBleed);
        setValue(
            `households.${idx}.rdtNs1Positive`,
            nextSuspects.some((s) => Boolean(s.rdtNs1Positive)),
        );
        const joinedNames = nextSuspects
            .map((s) => s.name?.trim())
            .filter(Boolean)
            .join(', ');
        setValue(`households.${idx}.suspectName`, joinedNames.slice(0, 120));
    }

    function addSuspectToHouse(idx: number, fieldId?: string) {
        const row = getValues(`households.${idx}`);
        const current = normalizeHouseholdSuspects(row ?? {}, {
            preserveDraftStrings: true,
        });
        const next: PeHouseholdSuspect[] = [
            ...current,
            {
                name: '',
                age: undefined,
                hasFever: true,
                hasBleedingOrTourniquet: false,
                rdtNs1Positive: false,
            },
        ];
        applySuspectsToHouse(idx, next);
        if (fieldId) {
            setExpandedSuspectRows((prev) => ({ ...prev, [fieldId]: true }));
        }
    }

    function updateSuspectField(
        houseIdx: number,
        suspectIdx: number,
        patch: Partial<PeHouseholdSuspect>,
    ) {
        const row = getValues(`households.${houseIdx}`);
        const current = normalizeHouseholdSuspects(row ?? {}, {
            preserveDraftStrings: true,
        });
        const next = current.map((s, i) =>
            i === suspectIdx ? { ...s, ...patch } : s,
        );
        applySuspectsToHouse(houseIdx, next);
    }

    function removeSuspectFromHouse(houseIdx: number, suspectIdx: number) {
        const row = getValues(`households.${houseIdx}`);
        const current = normalizeHouseholdSuspects(row ?? {}, {
            preserveDraftStrings: true,
        });
        const next = current.filter((_, i) => i !== suspectIdx);
        applySuspectsToHouse(houseIdx, next);
    }

    function toggleSuspectRow(fieldId: string) {
        setExpandedSuspectRows((prev) => ({
            ...prev,
            [fieldId]: prev[fieldId] === false,
        }));
    }

    const onSubmit = handleSubmit(
        (data) => {
            const fd = new FormData();
            fd.set('reportRSId', data.reportRSId);
            fd.set('peDate', data.peDate.toISOString());
            fd.set('officerName', data.officerName);
            fd.set('officerNip', data.officerNip ?? '');
            fd.set('headOfPuskesmasName', data.headOfPuskesmasName ?? '');
            fd.set('headOfPuskesmasNip', data.headOfPuskesmasNip ?? '');
            if (data.respondentName)
                fd.set('respondentName', data.respondentName);
            if (data.respondentRelation)
                fd.set('respondentRelation', data.respondentRelation);
            if (data.respondentAge !== undefined)
                fd.set('respondentAge', String(data.respondentAge));
            if (data.respondentAddress)
                fd.set('respondentAddress', data.respondentAddress);
            if (data.rt) fd.set('rt', data.rt);
            if (data.rw) fd.set('rw', data.rw);
            if (data.respondentJob) fd.set('respondentJob', data.respondentJob);
            if (data.patientJob) fd.set('patientJob', data.patientJob);
            if (data.mainComplaint) fd.set('mainComplaint', data.mainComplaint);
            if (data.symptomOnsetDate)
                fd.set('symptomOnsetDate', data.symptomOnsetDate.toISOString());
            if (data.firstActionTaken)
                fd.set('firstActionTaken', data.firstActionTaken);
            if (data.dengueAttackOrder)
                fd.set('dengueAttackOrder', data.dengueAttackOrder);
            if (data.comorbidity) fd.set('comorbidity', data.comorbidity);
            if (data.travelHistory14d)
                fd.set('travelHistory14d', data.travelHistory14d);
            fd.set(
                'clinicalSymptoms',
                JSON.stringify(data.clinicalSymptoms ?? []),
            );
            if (data.labRdtNs1) fd.set('labRdtNs1', data.labRdtNs1);
            if (data.labIgm) fd.set('labIgm', data.labIgm);
            if (data.labIgg) fd.set('labIgg', data.labIgg);
            if (data.labPlatelet !== undefined)
                fd.set('labPlatelet', String(data.labPlatelet));
            if (data.labHematocrit !== undefined)
                fd.set('labHematocrit', String(data.labHematocrit));
            fd.set(
                'hasOtherDenguePatients',
                data.hasOtherDenguePatients ? 'true' : 'false',
            );
            if (data.otherFeverCasesCount !== undefined)
                fd.set(
                    'otherFeverCasesCount',
                    String(data.otherFeverCasesCount),
                );
            if (data.treatmentGiven)
                fd.set('treatmentGiven', data.treatmentGiven);
            if (data.currentPatientCondition)
                fd.set('currentPatientCondition', data.currentPatientCondition);
            if (data.sourceLocation)
                fd.set('sourceLocation', data.sourceLocation);
            if (data.conclusion) fd.set('conclusion', data.conclusion);
            if (data.recommendation)
                fd.set('recommendation', data.recommendation);
            if (data.additionalNotes)
                fd.set('additionalNotes', data.additionalNotes);
            fd.set('households', JSON.stringify(data.households));

            start(async () => {
                if (initialPe) {
                    const res = await updatePeAction(initialPe.id, fd);
                    if (!res.ok) {
                        const msg =
                            res.error ??
                            (res.fieldErrors
                                ? Object.values(res.fieldErrors)[0]
                                : undefined) ??
                            'Gagal menyimpan perubahan PE.';
                        toast.error(msg);
                        return;
                    }
                    toast.success(
                        `PE berhasil diperbarui (${metrics.transmissionRisk === 'POSITIF_PENULARAN' ? 'Positif Penularan' : 'Negatif Penularan'}).`,
                    );
                    router.push(
                        data.reportRSId ? `/laporan/${data.reportRSId}` : '/pe',
                    );
                } else {
                    const res = await submitPe({}, fd);
                    if (!res.ok) {
                        const msg =
                            res.error ??
                            (res.fieldErrors
                                ? Object.values(res.fieldErrors)[0]
                                : undefined) ??
                            'Gagal menyimpan PE.';
                        toast.error(msg);
                        return;
                    }
                    toast.success(
                        `PE tersimpan (${metrics.transmissionRisk === 'POSITIF_PENULARAN' ? 'Positif Penularan' : 'Negatif Penularan'}).`,
                    );
                    router.push('/pe');
                }
            });
        },
        (fieldErrors) => {
            const keys = Object.keys(fieldErrors);
            if (keys.length === 0) return;

            const step0Keys = new Set([
                'reportRSId',
                'peDate',
                'officerName',
                'respondentName',
                'respondentRelation',
                'respondentAge',
                'respondentAddress',
                'respondentJob',
                'patientJob',
                'rt',
                'rw',
            ]);
            const step1Keys = new Set([
                'mainComplaint',
                'symptomOnsetDate',
                'firstActionTaken',
                'dengueAttackOrder',
                'comorbidity',
                'clinicalSymptoms',
                'travelHistory14d',
                'otherFeverCasesCount',
                'labRdtNs1',
                'labIgm',
                'labIgg',
                'labPlatelet',
                'labHematocrit',
            ]);
            const targetStep = keys.some((k) => step0Keys.has(k))
                ? 0
                : keys.some((k) => step1Keys.has(k))
                  ? 1
                  : keys.includes('households')
                    ? 2
                    : 3;
            setStep(targetStep);

            const firstVal = Object.values(fieldErrors)[0] as
                | { message?: string }
                | Array<
                      | { message?: string }
                      | Record<string, { message?: string }>
                  >
                | undefined;
            let detailMsg: string | undefined =
                firstVal && !Array.isArray(firstVal)
                    ? firstVal.message
                    : undefined;
            if (!detailMsg && Array.isArray(firstVal)) {
                for (const item of firstVal) {
                    if (!item) continue;
                    if ('message' in item && typeof item.message === 'string') {
                        detailMsg = item.message;
                        break;
                    }
                    const nested = Object.values(item).find(
                        (v) => v && typeof v === 'object' && 'message' in v,
                    ) as { message?: string } | undefined;
                    if (nested?.message) {
                        detailMsg = nested.message;
                        break;
                    }
                }
            }
            toast.error(
                detailMsg
                    ? `Periksa langkah ${targetStep + 1}: ${detailMsg}`
                    : `Ada ${keys.length} bagian formulir yang belum valid. Periksa kembali isian yang ditandai merah.`,
            );
        },
    );

    const filteredIndices = useMemo(() => {
        return fields
            .map((_, idx) => {
                const row = watchedHouseholds?.[idx];
                const isPos =
                    Boolean(row?.insidePositive) ||
                    Boolean(row?.outsidePositive) ||
                    Number(row?.positiveContainers ?? 0) > 0;
                const hasContact =
                    normalizeHouseholdSuspects(row ?? {}).length > 0;
                return { idx, isPos, hasContact };
            })
            .filter(({ isPos, hasContact }) => {
                if (houseFilter === 'POS') return isPos;
                if (houseFilter === 'NEG') return !isPos;
                if (houseFilter === 'FEVER') return hasContact;
                return true;
            });
    }, [fields, watchedHouseholds, houseFilter]);

    const tableTotals = useMemo(() => {
        let population = 0;
        let checked = 0;
        let positive = 0;
        for (const h of watchedHouseholds ?? []) {
            population += Number(h.population ?? 0);
            checked += Number(h.containersChecked ?? 0);
            positive += Number(h.positiveContainers ?? 0);
        }
        return { population, checked, positive };
    }, [watchedHouseholds]);

    const hasCaseLabData = Boolean(
        activeReport &&
        ((activeReport.dengueBlot &&
            activeReport.dengueBlot !== 'TIDAK_DIPERIKSA') ||
            (activeReport.igm && activeReport.igm !== 'TIDAK_DIPERIKSA') ||
            (activeReport.igg && activeReport.igg !== 'TIDAK_DIPERIKSA') ||
            activeReport.plateletCount !== null ||
            activeReport.hematocrit !== null),
    );

    return (
        <form onSubmit={onSubmit} className="flex flex-col gap-4 pb-24 md:pb-6">
            {/* Compact Live Entomology Bar */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 shadow-[var(--shadow-card)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <MetricReadout
                            label="Rumah"
                            value={`${fields.length}`}
                            sub={`${metrics.positiveHousesCount} (+)`}
                        />
                        <MetricReadout
                            label="ABJ"
                            value={`${metrics.abj}%`}
                            tone={metrics.abj >= 95 ? 'good' : 'bad'}
                        />
                        <MetricReadout
                            label="HI"
                            value={`${metrics.hi}%`}
                            tone={metrics.hi < 5 ? 'good' : 'bad'}
                        />
                        <MetricReadout
                            label="CI"
                            value={`${metrics.ci}%`}
                            tone={metrics.ci < 10 ? 'good' : 'bad'}
                        />
                        <MetricReadout
                            label="BI"
                            value={`${metrics.bi}%`}
                            tone={metrics.bi < 50 ? 'good' : 'bad'}
                        />
                    </div>
                    <span
                        className={cn(
                            'rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold',
                            metrics.transmissionRisk === 'POSITIF_PENULARAN'
                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                : 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
                        )}
                    >
                        {metrics.transmissionRisk === 'POSITIF_PENULARAN'
                            ? 'Positif Penularan · Fogging Fokus'
                            : 'Negatif Penularan · PSN 3M Plus'}
                    </span>
                </div>
            </div>

            {/* Segmented Stepper Navigation */}
            <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)]/60 p-1 sm:grid-cols-4">
                {STEPS.map((s) => (
                    <button
                        key={s.id}
                        type="button"
                        onClick={() => setStep(s.id)}
                        className={cn(
                            'rounded-[var(--radius-control)] px-3 py-2 text-left text-[12.5px] font-medium transition-all',
                            step === s.id
                                ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs ring-1 ring-[var(--border)]'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {s.label}
                    </button>
                ))}
            </div>

            {/* STEP 1: Kasus, Identitas Penderita (Auto) & Kepala Keluarga (Responden) */}
            {step === 0 && (
                <div className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
                    <div className="border-b border-[var(--border)] pb-3">
                        <h2 className="text-[15px] font-semibold">
                            Identitas Kasus, Penderita &amp; Kepala Keluarga
                            (Responden)
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Data penderita otomatis diambil dari Laporan Kasus
                            terpilih agar tidak perlu diisi ulang.
                        </p>
                    </div>

                    {/* Case & Officer Row */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5 sm:col-span-1">
                            <Label htmlFor="reportRSId">Laporan Kasus</Label>
                            <Controller
                                control={control}
                                name="reportRSId"
                                render={({ field }) => (
                                    <Select
                                        value={field.value}
                                        onValueChange={field.onChange}
                                    >
                                        <SelectTrigger id="reportRSId">
                                            <SelectValue placeholder="Pilih laporan..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectGroup>
                                                {candidates.map((c) => (
                                                    <SelectItem
                                                        key={c.id}
                                                        value={c.id}
                                                    >
                                                        {c.reportNumber} ·{' '}
                                                        {c.kelurahan}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="peDate">Tanggal Penyelidikan</Label>
                            <Controller
                                control={control}
                                name="peDate"
                                render={({ field }) => (
                                    <DateField
                                        id="peDate"
                                        value={toDateInputString(field.value)}
                                        onChange={(val) =>
                                            field.onChange(
                                                val
                                                    ? new Date(
                                                          `${val}T00:00:00`,
                                                      )
                                                    : undefined,
                                            )
                                        }
                                        aria-invalid={
                                            errors.peDate ? true : undefined
                                        }
                                    />
                                )}
                            />
                            {errors.peDate && (
                                <p className="text-[12px] text-[var(--negative)]">
                                    {errors.peDate.message}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="officerName">Nama Petugas PE</Label>
                            <Input
                                id="officerName"
                                {...register('officerName')}
                                aria-invalid={Boolean(errors.officerName)}
                            />
                            {errors.officerName && (
                                <p className="text-[12px] text-[var(--negative)]">
                                    {errors.officerName.message}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Auto-Populated Patient Identity Strip */}
                    {activeReport && (
                        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/50 p-4">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                                    <UserCheck className="size-3.5 text-[var(--accent)]" />
                                    Identitas Penderita (Otomatis dari Laporan
                                    Kasus)
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                                    <Database className="size-3" />
                                    {activeReport.reportNumber}
                                </span>
                            </div>

                            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                    <dt className="text-muted-foreground">
                                        Nama Penderita
                                    </dt>
                                    <dd className="font-medium text-foreground">
                                        {activeReport.patientName || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        NIK
                                    </dt>
                                    <dd className="font-mono text-foreground tabular-nums">
                                        {activeReport.patientNik || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        Umur / JK
                                    </dt>
                                    <dd className="text-foreground tabular-nums">
                                        {activeReport.patientAge} th ·{' '}
                                        {activeReport.patientGender === 'L'
                                            ? 'Laki-laki'
                                            : 'Perempuan'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">
                                        No. HP Kontak
                                    </dt>
                                    <dd className="font-mono text-foreground tabular-nums">
                                        {activeReport.phoneNumber || '—'}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2 lg:col-span-3">
                                    <dt className="text-muted-foreground">
                                        Alamat Domisili
                                    </dt>
                                    <dd className="text-foreground">
                                        {activeReport.patientAddress || '—'},
                                        Kel. {activeReport.kelurahan || '—'},
                                        Kec. {activeReport.kecamatan || '—'},{' '}
                                        {activeReport.kota || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <Label
                                        htmlFor="patientJob"
                                        className="text-[12px] text-muted-foreground"
                                    >
                                        Pekerjaan / Sekolah Penderita
                                    </Label>
                                    <Input
                                        id="patientJob"
                                        placeholder="Pelajar / Karyawan / dll"
                                        className="mt-1 h-8 bg-[var(--surface)] text-[12.5px]"
                                        {...register('patientJob')}
                                    />
                                </div>
                            </dl>
                        </div>
                    )}

                    {/* Respondent / Kepala Keluarga Section (Format PE DBD Revisi) */}
                    <div className="space-y-4">
                        <h3 className="text-[13.5px] font-semibold text-foreground">
                            Identitas Kepala Keluarga (Responden)
                        </h3>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentName">
                                    Nama Kepala Keluarga / Responden
                                </Label>
                                <Input
                                    id="respondentName"
                                    placeholder="Contoh: Bpk. Hendra"
                                    {...register('respondentName')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentAge">
                                    Umur Responden (th)
                                </Label>
                                <Input
                                    id="respondentAge"
                                    type="number"
                                    min={1}
                                    max={120}
                                    placeholder="42"
                                    {...register('respondentAge')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentJob">
                                    Pekerjaan Responden
                                </Label>
                                <Input
                                    id="respondentJob"
                                    placeholder="Wiraswasta / ASN / dll"
                                    {...register('respondentJob')}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentRelation">
                                    Hubungan dengan Penderita
                                </Label>
                                <Input
                                    id="respondentRelation"
                                    placeholder="Pilih di bawah atau ketik hubungan"
                                    {...register('respondentRelation')}
                                />
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {RELATION_PRESETS.map((rel) => (
                                        <button
                                            key={rel}
                                            type="button"
                                            onClick={() =>
                                                setValue(
                                                    'respondentRelation',
                                                    rel,
                                                )
                                            }
                                            className={cn(
                                                'rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                                                watchedRelation === rel
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                                                    : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            {rel}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="respondentAddress">
                                        Alamat Responden
                                    </Label>
                                    {activeReport?.patientAddress && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setValue(
                                                    'respondentAddress',
                                                    activeReport.patientAddress,
                                                )
                                            }
                                            className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                                        >
                                            Samakan alamat penderita
                                        </button>
                                    )}
                                </div>
                                <Input
                                    id="respondentAddress"
                                    placeholder="Alamat lengkap KK / responden"
                                    {...register('respondentAddress')}
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="rw">
                                        RW (Fokus Kasus / Investigasi PE)
                                    </Label>
                                    <Input
                                        id="rw"
                                        placeholder="Contoh: 05"
                                        {...register('rw')}
                                        className="font-mono text-xs"
                                    />
                                    <span className="text-[10px] text-muted-foreground">
                                        Nomor RW untuk sinkronisasi rekap
                                        Puskesmas
                                    </span>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="rt">
                                        RT (Fokus Kasus / Investigasi PE)
                                    </Label>
                                    <Input
                                        id="rt"
                                        placeholder="Contoh: 02"
                                        {...register('rt')}
                                        className="font-mono text-xs"
                                    />
                                    <span className="text-[10px] text-muted-foreground">
                                        Nomor RT untuk sinkronisasi rekap
                                        Puskesmas
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* STEP 2: Identitas Penyakit, Gejala Klinis (+ Manual) & Lab (Auto) */}
            {step === 1 && (
                <div className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
                    <div className="border-b border-[var(--border)] pb-3">
                        <h2 className="text-[15px] font-semibold">
                            Identitas Penyakit, Gejala Klinis &amp; Pemeriksaan
                            Spesimen
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Hasil lab (NS1, IgM, IgG, Trombosit, Hematokrit) dan
                            tanggal mulai gejala otomatis ditarik dari Laporan
                            Kasus.
                        </p>
                    </div>

                    {/* Disease History */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                            <Label htmlFor="mainComplaint">
                                Keluhan / Gejala Utama
                            </Label>
                            <Input
                                id="mainComplaint"
                                placeholder="Contoh: Demam tinggi mendadak sejak 3 hari lalu"
                                {...register('mainComplaint')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="symptomOnsetDate">
                                    Tgl Muncul Gejala
                                </Label>
                                {activeReport?.symptomOnsetDate && (
                                    <span className="text-[10.5px] font-medium text-[var(--accent)]">
                                        Dari laporan
                                    </span>
                                )}
                            </div>
                            <Controller
                                control={control}
                                name="symptomOnsetDate"
                                render={({ field }) => (
                                    <DateField
                                        id="symptomOnsetDate"
                                        value={toDateInputString(field.value)}
                                        onChange={(val) =>
                                            field.onChange(
                                                val
                                                    ? new Date(
                                                          `${val}T00:00:00`,
                                                      )
                                                    : undefined,
                                            )
                                        }
                                    />
                                )}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="firstActionTaken">
                                Tindakan Pertama Saat Timbul Gejala
                            </Label>
                            <Input
                                id="firstActionTaken"
                                placeholder="Pilih opsi cepat atau ketik tindakan..."
                                {...register('firstActionTaken')}
                            />
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {FIRST_ACTIONS.map((act) => (
                                    <button
                                        key={act}
                                        type="button"
                                        onClick={() =>
                                            setValue('firstActionTaken', act)
                                        }
                                        className={cn(
                                            'rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                                            watchedFirstAction === act
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {act}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="dengueAttackOrder">
                                    Serangan DBD ke-
                                </Label>
                                <Controller
                                    control={control}
                                    name="dengueAttackOrder"
                                    render={({ field }) => (
                                        <Select
                                            value={field.value ?? 'Kesatu'}
                                            onValueChange={field.onChange}
                                        >
                                            <SelectTrigger id="dengueAttackOrder">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    <SelectItem value="Kesatu">
                                                        Kesatu
                                                    </SelectItem>
                                                    <SelectItem value="Kedua">
                                                        Kedua
                                                    </SelectItem>
                                                    <SelectItem value="Ketiga / Lebih">
                                                        Ketiga / Lebih
                                                    </SelectItem>
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="comorbidity">
                                    Penyakit Lain / Komorbid
                                </Label>
                                <Input
                                    id="comorbidity"
                                    placeholder="Tidak ada / sebutkan..."
                                    {...register('comorbidity')}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Clinical Symptoms Checklist + Custom Manual Adder */}
                    <div className="flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label className="text-[13px] font-semibold">
                                Gejala Klinis yang Timbul
                            </Label>
                            <span className="text-[11.5px] text-muted-foreground tabular-nums">
                                {watchedSymptoms.length} gejala dipilih
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {PRESET_SYMPTOMS.map((sym) => {
                                const active = watchedSymptoms.includes(sym);
                                return (
                                    <button
                                        key={sym}
                                        type="button"
                                        onClick={() => toggleSymptom(sym)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] transition-colors',
                                            active
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] text-foreground hover:bg-[var(--raised)]',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'size-1.5 rounded-full',
                                                active
                                                    ? 'bg-[var(--accent)]'
                                                    : 'bg-muted-foreground/40',
                                            )}
                                        />
                                        {sym}
                                    </button>
                                );
                            })}

                            {customAddedSymptoms.map((sym) => (
                                <span
                                    key={sym}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] py-1 pr-2 pl-3 text-[12.5px] font-medium text-[var(--accent)]"
                                >
                                    {sym}
                                    <button
                                        type="button"
                                        onClick={() => toggleSymptom(sym)}
                                        aria-label={`Hapus gejala ${sym}`}
                                        className="rounded-full p-0.5 hover:bg-[var(--accent)]/15"
                                    >
                                        <X className="size-3" />
                                    </button>
                                </span>
                            ))}
                        </div>

                        {/* Manual symptom input */}
                        <div className="mt-1 flex gap-2">
                            <Input
                                value={customSymptom}
                                aria-label="Tambah gejala lain secara manual"
                                onChange={(e) =>
                                    setCustomSymptom(e.target.value)
                                }
                                onKeyDown={(e) => {
                                    if (
                                        e.key === 'Enter' &&
                                        !e.nativeEvent.isComposing &&
                                        e.keyCode !== 229
                                    ) {
                                        e.preventDefault();
                                        addManualSymptom();
                                    }
                                }}
                                placeholder="Tambah gejala lain secara manual (misal: nyeri ulu hati, ruam kulit) lalu tekan Enter..."
                                className="h-9 bg-[var(--surface)] text-base sm:text-[13px]"
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 shrink-0 px-3"
                                onClick={addManualSymptom}
                            >
                                <Plus data-icon="inline-start" />
                                Tambah
                            </Button>
                        </div>
                    </div>

                    {/* Travel & Household Contact */}
                    <div className="grid grid-cols-1 gap-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-2">
                            <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-medium">
                                <input
                                    type="checkbox"
                                    checked={hasOtherDengue}
                                    onChange={(e) =>
                                        setValue(
                                            'hasOtherDenguePatients',
                                            e.target.checked,
                                        )
                                    }
                                />
                                Ada anggota serumah / tetangga radius 100m
                                dengan gejala serupa
                            </label>
                            <div className="flex flex-col gap-1">
                                <Label
                                    htmlFor="travelHistory14d"
                                    className="text-[12px]"
                                >
                                    Riwayat bepergian 7–14 hari terakhir
                                </Label>
                                <Input
                                    id="travelHistory14d"
                                    placeholder="Tidak ada / ke daerah mana..."
                                    className="bg-[var(--surface)]"
                                    {...register('travelHistory14d')}
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="otherFeverCasesCount">
                                Jumlah penderita demam lain (serumah / radius
                                100m)
                            </Label>
                            <Input
                                id="otherFeverCasesCount"
                                type="number"
                                min={0}
                                className="bg-[var(--surface)]"
                                {...register('otherFeverCasesCount')}
                            />
                            <p className="text-[11.5px] text-muted-foreground">
                                ≥ 3 penderita demam tanpa sebab memicu status
                                Positif Penularan.
                            </p>
                        </div>
                    </div>

                    {/* Lab Specimens (Auto-Populated from Case Report) */}
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-[13.5px] font-semibold">
                                    Spesimen Diperiksa &amp; Parameter Lab (NS1,
                                    IgM, IgG)
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Otomatis terisi dari hasil lab Laporan Kasus
                                    RS/Puskesmas. Ubah hanya bila ada
                                    pemeriksaan ulang di lapangan.
                                </p>
                            </div>
                            {hasCaseLabData && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                                    <Database className="size-3" />
                                    Diambil dari Laporan Kasus
                                </span>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {(
                                [
                                    ['labRdtNs1', 'RDT NS1'],
                                    ['labIgm', 'IgM Anti-Dengue'],
                                    ['labIgg', 'IgG Anti-Dengue'],
                                ] as const
                            ).map(([name, label]) => (
                                <div
                                    key={name}
                                    className="flex flex-col gap-1.5"
                                >
                                    <Label
                                        htmlFor={name}
                                        className="text-[12.5px]"
                                    >
                                        {label}
                                    </Label>
                                    <Controller
                                        control={control}
                                        name={name}
                                        render={({ field }) => (
                                            <Select
                                                value={
                                                    field.value ??
                                                    'TIDAK_DIPERIKSA'
                                                }
                                                onValueChange={field.onChange}
                                            >
                                                <SelectTrigger id={name}>
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectGroup>
                                                        <SelectItem value="TIDAK_DIPERIKSA">
                                                            Tidak diperiksa
                                                        </SelectItem>
                                                        <SelectItem value="POSITIF">
                                                            Positif (+)
                                                        </SelectItem>
                                                        <SelectItem value="NEGATIF">
                                                            Negatif (-)
                                                        </SelectItem>
                                                    </SelectGroup>
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label
                                    htmlFor="labPlatelet"
                                    className="text-[12.5px]"
                                >
                                    Trombosit (/µL)
                                </Label>
                                <Input
                                    id="labPlatelet"
                                    type="number"
                                    min={0}
                                    placeholder="Contoh: 85000"
                                    {...register('labPlatelet')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label
                                    htmlFor="labHematocrit"
                                    className="text-[12.5px]"
                                >
                                    Hematokrit (%)
                                </Label>
                                <Input
                                    id="labHematocrit"
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    max={100}
                                    placeholder="Contoh: 44.5"
                                    {...register('labHematocrit')}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* STEP 3: Pemeriksaan Jentik & Kontak Kasus (Lampiran 1 Format Kemenkes RI) */}
            {step === 2 && (
                <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-[15px] font-semibold">
                                Lampiran 1 Formulir PE Kemenkes RI — Radius 100m
                                ({fields.length} Rumah)
                            </h2>
                            <p className="text-[12.5px] text-muted-foreground">
                                Pemeriksaan penderita/suspek demam &amp;
                                pemeriksaan jentik nyamuk per rumah tangga
                                (standar minimal 40 rumah sekitar kasus indeks).
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => addMoreHouses(1)}
                            >
                                <Plus data-icon="inline-start" />
                                +1 Rumah
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => addMoreHouses(5)}
                            >
                                <Plus data-icon="inline-start" />
                                +5 Rumah
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => addMoreHouses(10)}
                            >
                                <Plus data-icon="inline-start" />
                                +10 Rumah
                            </Button>
                        </div>
                    </div>

                    {/* Panduan Pengisian Format Kemenkes RI */}
                    <div className="grid grid-cols-1 gap-2.5 rounded-[var(--radius-control)] border border-sky-500/25 bg-sky-500/5 p-3 text-[12px] md:grid-cols-3">
                        <div className="flex gap-2">
                            <Info
                                className="mt-0.5 size-4 shrink-0 text-sky-600"
                                aria-hidden
                            />
                            <div>
                                <p className="font-semibold text-foreground">
                                    1. Pemantauan Kontak / Suspek*
                                </p>
                                <p className="text-muted-foreground">
                                    Centang <strong>Panas/Demam*</strong>{' '}
                                    (termasuk demam ± 1 mgg lalu),{' '}
                                    <strong>Torniket/Perdarahan (+)</strong>,
                                    atau <strong>RDT/DBD (+)</strong> bila ada
                                    kasus/suspek di rumah.
                                </p>
                            </div>
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">
                                2. Pemeriksaan Jentik (TPA)
                            </p>
                            <p className="text-muted-foreground">
                                <strong>TPA</strong> = Tempat Penampungan Air.{' '}
                                <strong>Dalam (+)</strong> = bak mandi,
                                tempayan, dispenser; <strong>Luar (+)</strong> =
                                pot, talang air, ban bekas, drum.
                            </p>
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">
                                3. Kriteria Hasil PE Positif (**)
                            </p>
                            <p className="text-muted-foreground">
                                Positif penularan jika ada{' '}
                                <strong>≥1 penderita DBD lain</strong> dan/atau{' '}
                                <strong>≥3 suspek demam</strong>,{' '}
                                <strong>DAN</strong> jentik{' '}
                                <strong>HI ≥ 5% (ABJ &lt; 95%)</strong>.
                            </p>
                        </div>
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3">
                        {(
                            [
                                ['ALL', `Semua (${fields.length})`],
                                [
                                    'POS',
                                    `Positif Jentik (${metrics.positiveHousesCount})`,
                                ],
                                [
                                    'NEG',
                                    `Bebas Jentik (${metrics.negativeHousesCount})`,
                                ],
                                [
                                    'FEVER',
                                    `Ada Suspek (${tableContacts.housesWithSuspectsCount} rmh · ${tableContacts.totalSuspectsCount} org)`,
                                ],
                            ] as const
                        ).map(([key, text]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setHouseFilter(key)}
                                className={cn(
                                    'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
                                    houseFilter === key
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {text}
                            </button>
                        ))}
                    </div>

                    {isDesktop ? (
                        /* Desktop Lampiran 1 Kemenkes Grouped Table (compact, no clipping, supports >1 suspect per house) */
                        <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
                            <table className="w-full min-w-[920px] border-collapse text-[12.5px]">
                                <thead>
                                    <tr className="border-b border-[var(--border)] bg-[var(--raised)]/85 text-[11px] font-semibold text-foreground">
                                        <th
                                            colSpan={3}
                                            className="border-r border-[var(--border)] px-2 py-1.5 text-center"
                                        >
                                            Identitas Rumah (Radius 100m)
                                        </th>
                                        <th
                                            colSpan={1}
                                            className="border-r border-[var(--border)] bg-amber-500/8 px-2 py-1.5 text-center"
                                        >
                                            Penderita / Suspek*
                                        </th>
                                        <th
                                            colSpan={4}
                                            className="border-r border-[var(--border)] bg-sky-500/8 px-2 py-1.5 text-center"
                                        >
                                            Pemeriksaan Jentik Nyamuk (TPA /
                                            Kontainer)
                                        </th>
                                        <th
                                            colSpan={3}
                                            className="px-2 py-1.5 text-center"
                                        >
                                            Tindakan &amp; Keterangan
                                        </th>
                                    </tr>
                                    <tr className="border-b border-[var(--border)] bg-[var(--raised)]/60 text-[11px] font-semibold text-muted-foreground">
                                        <th className="w-9 px-2 py-2 text-center">
                                            No
                                        </th>
                                        <th className="min-w-[165px] px-2 py-2 text-left">
                                            Nama KK / Alamat Rumah
                                        </th>
                                        <th
                                            className="w-[64px] border-r border-[var(--border)] px-2 py-2 text-center"
                                            title="Jumlah penghuni rumah"
                                        >
                                            Jiwa
                                        </th>
                                        <th
                                            className="w-[165px] border-r border-[var(--border)] bg-amber-500/5 px-2 py-2 text-center"
                                            title="Tambah 1 atau lebih suspek/penderita di rumah ini"
                                        >
                                            Suspek di Rumah*
                                        </th>
                                        <th
                                            className="w-[68px] bg-sky-500/5 px-2 py-2 text-center"
                                            title="Jumlah TPA diperiksa"
                                        >
                                            TPA Prks
                                        </th>
                                        <th
                                            className="w-[64px] bg-sky-500/5 px-2 py-2 text-center"
                                            title="Jumlah TPA positif jentik"
                                        >
                                            TPA (+)
                                        </th>
                                        <th
                                            className="w-[116px] bg-sky-500/5 px-2 py-2 text-center"
                                            title="Lokasi TPA positif: Dalam atau Luar rumah"
                                        >
                                            Dalam / Luar (+)
                                        </th>
                                        <th className="w-[78px] border-r border-[var(--border)] bg-sky-500/5 px-2 py-2 text-center">
                                            Status
                                        </th>
                                        <th
                                            className="w-[52px] px-2 py-2 text-center"
                                            title="Diberikan bubuk abate"
                                        >
                                            Abate
                                        </th>
                                        <th className="min-w-[125px] px-2 py-2 text-left">
                                            Keterangan / TPA
                                        </th>
                                        <th className="w-8 px-1 py-2" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredIndices.map(
                                        ({ idx, isPos, hasContact }) => {
                                            const item = fields[idx];
                                            const row =
                                                watchedHouseholds?.[idx];
                                            const suspects =
                                                normalizeHouseholdSuspects(
                                                    row ?? {},
                                                    {
                                                        preserveDraftStrings: true,
                                                    },
                                                );
                                            const isExpanded =
                                                suspects.length > 0 &&
                                                expandedSuspectRows[item.id] !==
                                                    false;
                                            const feverCnt = suspects.filter(
                                                (s) => s.hasFever,
                                            ).length;
                                            const dbdCnt = suspects.filter(
                                                (s) => s.rdtNs1Positive,
                                            ).length;
                                            return (
                                                <Fragment key={item.id}>
                                                    <tr
                                                        className={cn(
                                                            'border-b border-[var(--rule)] transition-colors hover:bg-[var(--raised)]/40',
                                                            isPos &&
                                                                'bg-[var(--pill-negative-bg)]/45',
                                                            !isPos &&
                                                                hasContact &&
                                                                'bg-amber-500/5',
                                                        )}
                                                    >
                                                        <td className="px-2 py-1.5 text-center font-mono text-[12px] text-muted-foreground tabular-nums">
                                                            {idx + 1}
                                                        </td>
                                                        <td className="px-2 py-1.5">
                                                            <Input
                                                                aria-label={`Alamat rumah ${idx + 1}`}
                                                                className="h-8 text-[12.5px]"
                                                                {...register(
                                                                    `households.${idx}.address`,
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="border-r border-[var(--border)] px-1.5 py-1.5 text-center">
                                                            <Input
                                                                aria-label={`Penghuni rumah ${idx + 1}`}
                                                                type="number"
                                                                inputMode="numeric"
                                                                min={0}
                                                                className={
                                                                    COMPACT_NUM_INPUT
                                                                }
                                                                {...register(
                                                                    `households.${idx}.population`,
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="border-r border-[var(--border)] px-2 py-1.5 text-center">
                                                            {suspects.length ===
                                                            0 ? (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        addSuspectToHouse(
                                                                            idx,
                                                                            item.id,
                                                                        )
                                                                    }
                                                                    className="h-7 w-full border-dashed px-2 text-[11.5px] text-muted-foreground hover:border-amber-500 hover:bg-amber-500/10 hover:text-amber-700"
                                                                >
                                                                    <UserPlus
                                                                        className="size-3.5"
                                                                        aria-hidden
                                                                    />
                                                                    + Suspek
                                                                </Button>
                                                            ) : (
                                                                <div className="flex items-center justify-center gap-1">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            toggleSuspectRow(
                                                                                item.id,
                                                                            )
                                                                        }
                                                                        className="inline-flex h-7 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                                                                        title="Klik untuk buka / tutup daftar suspek di rumah ini"
                                                                    >
                                                                        {isExpanded ? (
                                                                            <ChevronDown
                                                                                className="size-3"
                                                                                aria-hidden
                                                                            />
                                                                        ) : (
                                                                            <ChevronRight
                                                                                className="size-3"
                                                                                aria-hidden
                                                                            />
                                                                        )}
                                                                        <span>
                                                                            {
                                                                                suspects.length
                                                                            }{' '}
                                                                            org
                                                                        </span>
                                                                        {(feverCnt >
                                                                            0 ||
                                                                            dbdCnt >
                                                                                0) && (
                                                                            <span className="font-normal opacity-80">
                                                                                (
                                                                                {[
                                                                                    feverCnt >
                                                                                    0
                                                                                        ? `D:${feverCnt}`
                                                                                        : '',
                                                                                    dbdCnt >
                                                                                    0
                                                                                        ? `DBD:${dbdCnt}`
                                                                                        : '',
                                                                                ]
                                                                                    .filter(
                                                                                        Boolean,
                                                                                    )
                                                                                    .join(
                                                                                        ',',
                                                                                    )}

                                                                                )
                                                                            </span>
                                                                        )}
                                                                    </button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="icon-sm"
                                                                        onClick={() =>
                                                                            addSuspectToHouse(
                                                                                idx,
                                                                                item.id,
                                                                            )
                                                                        }
                                                                        title="Tambah suspek lagi di rumah yang sama"
                                                                        aria-label={`Tambah suspek lagi rumah ${idx + 1}`}
                                                                        className="size-7 border-amber-500/40 text-amber-700 hover:bg-amber-500/15"
                                                                    >
                                                                        <Plus className="size-3.5" />
                                                                    </Button>
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="px-1.5 py-1.5 text-center">
                                                            <Input
                                                                aria-label={`TPA diperiksa rumah ${idx + 1}`}
                                                                type="number"
                                                                inputMode="numeric"
                                                                min={0}
                                                                className={
                                                                    COMPACT_NUM_INPUT
                                                                }
                                                                {...register(
                                                                    `households.${idx}.containersChecked`,
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="px-1.5 py-1.5 text-center">
                                                            <Input
                                                                aria-label={`TPA positif rumah ${idx + 1}`}
                                                                type="number"
                                                                inputMode="numeric"
                                                                min={0}
                                                                className={
                                                                    COMPACT_NUM_INPUT
                                                                }
                                                                {...register(
                                                                    `households.${idx}.positiveContainers`,
                                                                    {
                                                                        onChange:
                                                                            (
                                                                                e,
                                                                            ) =>
                                                                                handlePositiveContainersChange(
                                                                                    idx,
                                                                                    e
                                                                                        .target
                                                                                        .value,
                                                                                ),
                                                                    },
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="px-2 py-1.5">
                                                            <div className="flex items-center justify-center gap-2.5 text-[11px]">
                                                                <label className="inline-flex cursor-pointer items-center gap-1">
                                                                    <input
                                                                        type="checkbox"
                                                                        aria-label={`Jentik dalam rumah ${idx + 1}`}
                                                                        className="size-3.5 accent-[var(--accent)]"
                                                                        {...register(
                                                                            `households.${idx}.insidePositive`,
                                                                            {
                                                                                onChange:
                                                                                    (
                                                                                        e,
                                                                                    ) =>
                                                                                        handleLocationToggle(
                                                                                            idx,
                                                                                            'inside',
                                                                                            e
                                                                                                .target
                                                                                                .checked,
                                                                                        ),
                                                                            },
                                                                        )}
                                                                    />
                                                                    <span>
                                                                        Dlm
                                                                    </span>
                                                                </label>
                                                                <label className="inline-flex cursor-pointer items-center gap-1">
                                                                    <input
                                                                        type="checkbox"
                                                                        aria-label={`Jentik luar rumah ${idx + 1}`}
                                                                        className="size-3.5 accent-[var(--accent)]"
                                                                        {...register(
                                                                            `households.${idx}.outsidePositive`,
                                                                            {
                                                                                onChange:
                                                                                    (
                                                                                        e,
                                                                                    ) =>
                                                                                        handleLocationToggle(
                                                                                            idx,
                                                                                            'outside',
                                                                                            e
                                                                                                .target
                                                                                                .checked,
                                                                                        ),
                                                                            },
                                                                        )}
                                                                    />
                                                                    <span>
                                                                        Luar
                                                                    </span>
                                                                </label>
                                                            </div>
                                                        </td>
                                                        <td className="border-r border-[var(--border)] px-1.5 py-1.5 text-center">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap',
                                                                    isPos
                                                                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                                                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                                                                )}
                                                            >
                                                                {isPos
                                                                    ? 'Pos (+)'
                                                                    : 'Bebas (-)'}
                                                            </span>
                                                        </td>
                                                        <td className="px-1.5 py-1.5 text-center">
                                                            <input
                                                                type="checkbox"
                                                                aria-label={`Abatisasi rumah ${idx + 1}`}
                                                                className="size-4 accent-[var(--accent)]"
                                                                {...register(
                                                                    `households.${idx}.abateUsed`,
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="px-2 py-1.5">
                                                            <Input
                                                                aria-label={`Keterangan rumah ${idx + 1}`}
                                                                placeholder="Bak mandi / ban"
                                                                className="h-8 text-[12px]"
                                                                {...register(
                                                                    `households.${idx}.notes`,
                                                                )}
                                                            />
                                                        </td>
                                                        <td className="px-1 py-1.5 text-center">
                                                            {fields.length >
                                                                1 && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon-sm"
                                                                    aria-label={`Hapus rumah ${idx + 1}`}
                                                                    onClick={() =>
                                                                        remove(
                                                                            idx,
                                                                        )
                                                                    }
                                                                >
                                                                    <Trash2 className="size-3.5 text-muted-foreground" />
                                                                </Button>
                                                            )}
                                                        </td>
                                                    </tr>

                                                    {isExpanded && (
                                                        <tr className="border-b border-amber-500/25 bg-amber-50/70 dark:bg-amber-950/20">
                                                            <td
                                                                colSpan={11}
                                                                className="border-l-4 border-l-amber-500 px-4 py-2.5"
                                                            >
                                                                <div className="space-y-2">
                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <span className="text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
                                                                            Daftar
                                                                            Suspek
                                                                            /
                                                                            Penderita
                                                                            di{' '}
                                                                            {row?.address ||
                                                                                `Rumah #${idx + 1}`}{' '}
                                                                            (
                                                                            {
                                                                                suspects.length
                                                                            }{' '}
                                                                            orang)
                                                                        </span>
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            size="sm"
                                                                            onClick={() =>
                                                                                addSuspectToHouse(
                                                                                    idx,
                                                                                    item.id,
                                                                                )
                                                                            }
                                                                            className="h-7 border-amber-500/40 bg-[var(--surface)] px-2.5 text-[11.5px]"
                                                                        >
                                                                            <Plus
                                                                                className="size-3.5"
                                                                                aria-hidden
                                                                            />
                                                                            Tambah
                                                                            Suspek
                                                                            di
                                                                            Rumah
                                                                            Ini
                                                                        </Button>
                                                                    </div>
                                                                    <div className="space-y-1.5">
                                                                        {suspects.map(
                                                                            (
                                                                                sus,
                                                                                sIdx,
                                                                            ) => (
                                                                                <div
                                                                                    key={`${item.id}-sus-${sIdx}`}
                                                                                    className="flex flex-wrap items-center gap-2 rounded border border-amber-500/25 bg-[var(--surface)] px-2.5 py-1.5"
                                                                                >
                                                                                    <span className="w-8 font-mono text-[11px] font-semibold text-muted-foreground">
                                                                                        #
                                                                                        {idx +
                                                                                            1}

                                                                                        .
                                                                                        {sIdx +
                                                                                            1}
                                                                                    </span>
                                                                                    <Input
                                                                                        aria-label={`Nama suspek ${sIdx + 1} rumah ${idx + 1}`}
                                                                                        placeholder="Nama penderita / suspek..."
                                                                                        value={
                                                                                            sus.name ??
                                                                                            ''
                                                                                        }
                                                                                        onChange={(
                                                                                            e,
                                                                                        ) =>
                                                                                            updateSuspectField(
                                                                                                idx,
                                                                                                sIdx,
                                                                                                {
                                                                                                    name: e
                                                                                                        .target
                                                                                                        .value,
                                                                                                },
                                                                                            )
                                                                                        }
                                                                                        className="h-7 min-w-[160px] flex-1 text-[12px]"
                                                                                    />
                                                                                    <Input
                                                                                        aria-label={`Umur suspek ${sIdx + 1} rumah ${idx + 1}`}
                                                                                        type="number"
                                                                                        inputMode="numeric"
                                                                                        min={
                                                                                            0
                                                                                        }
                                                                                        max={
                                                                                            130
                                                                                        }
                                                                                        placeholder="Umur"
                                                                                        value={
                                                                                            sus.age ??
                                                                                            ''
                                                                                        }
                                                                                        onChange={(
                                                                                            e,
                                                                                        ) => {
                                                                                            const val =
                                                                                                e.target.value.trim();
                                                                                            updateSuspectField(
                                                                                                idx,
                                                                                                sIdx,
                                                                                                {
                                                                                                    age:
                                                                                                        val ===
                                                                                                        ''
                                                                                                            ? undefined
                                                                                                            : Number(
                                                                                                                  val,
                                                                                                              ),
                                                                                                },
                                                                                            );
                                                                                        }}
                                                                                        className="h-7 w-16 [appearance:textfield] px-1.5 text-center font-mono text-[12px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                                                    />
                                                                                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px]">
                                                                                        <input
                                                                                            type="checkbox"
                                                                                            className="size-3.5 accent-amber-600"
                                                                                            checked={Boolean(
                                                                                                sus.hasFever,
                                                                                            )}
                                                                                            onChange={(
                                                                                                e,
                                                                                            ) =>
                                                                                                updateSuspectField(
                                                                                                    idx,
                                                                                                    sIdx,
                                                                                                    {
                                                                                                        hasFever:
                                                                                                            e
                                                                                                                .target
                                                                                                                .checked,
                                                                                                    },
                                                                                                )
                                                                                            }
                                                                                        />
                                                                                        Demam*
                                                                                    </label>
                                                                                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px]">
                                                                                        <input
                                                                                            type="checkbox"
                                                                                            className="size-3.5 accent-amber-600"
                                                                                            checked={Boolean(
                                                                                                sus.hasBleedingOrTourniquet,
                                                                                            )}
                                                                                            onChange={(
                                                                                                e,
                                                                                            ) =>
                                                                                                updateSuspectField(
                                                                                                    idx,
                                                                                                    sIdx,
                                                                                                    {
                                                                                                        hasBleedingOrTourniquet:
                                                                                                            e
                                                                                                                .target
                                                                                                                .checked,
                                                                                                    },
                                                                                                )
                                                                                            }
                                                                                        />
                                                                                        Torniket/Perdarahan
                                                                                        (+)
                                                                                    </label>
                                                                                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px]">
                                                                                        <input
                                                                                            type="checkbox"
                                                                                            className="size-3.5 accent-rose-600"
                                                                                            checked={Boolean(
                                                                                                sus.rdtNs1Positive,
                                                                                            )}
                                                                                            onChange={(
                                                                                                e,
                                                                                            ) =>
                                                                                                updateSuspectField(
                                                                                                    idx,
                                                                                                    sIdx,
                                                                                                    {
                                                                                                        rdtNs1Positive:
                                                                                                            e
                                                                                                                .target
                                                                                                                .checked,
                                                                                                    },
                                                                                                )
                                                                                            }
                                                                                        />
                                                                                        RDT/DBD
                                                                                        (+)
                                                                                    </label>
                                                                                    <Button
                                                                                        type="button"
                                                                                        variant="ghost"
                                                                                        size="icon-sm"
                                                                                        onClick={() =>
                                                                                            removeSuspectFromHouse(
                                                                                                idx,
                                                                                                sIdx,
                                                                                            )
                                                                                        }
                                                                                        aria-label={`Hapus suspek ${sIdx + 1} rumah ${idx + 1}`}
                                                                                        className="size-7 text-muted-foreground hover:text-rose-600"
                                                                                    >
                                                                                        <X className="size-3.5" />
                                                                                    </Button>
                                                                                </div>
                                                                            ),
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        },
                                    )}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)]/75 font-mono text-[11.5px] font-semibold text-foreground">
                                        <td className="px-2 py-2 text-center">
                                            Σ
                                        </td>
                                        <td className="px-2 py-2 font-sans">
                                            TOTAL ({fields.length} Rumah)
                                        </td>
                                        <td className="border-r border-[var(--border)] px-2 py-2 text-center tabular-nums">
                                            {tableTotals.population}
                                        </td>
                                        <td className="border-r border-[var(--border)] px-2 py-2 text-center font-sans text-[11px] tabular-nums">
                                            {tableContacts.totalSuspectsCount}{' '}
                                            org (
                                            {tableContacts.feverSuspectsCount}{' '}
                                            Demam ·{' '}
                                            {tableContacts.otherDengueCount}{' '}
                                            DBD+)
                                        </td>
                                        <td className="px-2 py-2 text-center tabular-nums">
                                            {tableTotals.checked}
                                        </td>
                                        <td className="px-2 py-2 text-center tabular-nums">
                                            {tableTotals.positive}
                                        </td>
                                        <td className="px-2 py-2 text-center tabular-nums">
                                            D:
                                            {
                                                tableContacts.insidePositiveHouses
                                            }{' '}
                                            / L:
                                            {
                                                tableContacts.outsidePositiveHouses
                                            }
                                        </td>
                                        <td className="border-r border-[var(--border)] px-2 py-2 text-center tabular-nums">
                                            HI {metrics.hi}%
                                        </td>
                                        <td className="px-2 py-2 text-center tabular-nums">
                                            {tableContacts.abateCount}
                                        </td>
                                        <td
                                            colSpan={2}
                                            className="px-2 py-2 font-sans text-[11px] font-medium"
                                        >
                                            {metrics.transmissionRisk ===
                                            'POSITIF_PENULARAN'
                                                ? 'PE POSITIF (Fogging)'
                                                : 'PE NEGATIF (PSN 3M+)'}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    ) : (
                        /* Mobile Lampiran 1 Kemenkes Cards */
                        <div className="flex flex-col gap-2.5">
                            {filteredIndices.map(({ idx, isPos }) => {
                                const item = fields[idx];
                                const row = watchedHouseholds?.[idx];
                                const suspects = normalizeHouseholdSuspects(
                                    row ?? {},
                                    {
                                        preserveDraftStrings: true,
                                    },
                                );
                                return (
                                    <div
                                        key={item.id}
                                        className={cn(
                                            'flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] p-3',
                                            isPos &&
                                                'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)]/40',
                                        )}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono text-[12px] font-semibold text-muted-foreground">
                                                #{idx + 1}
                                            </span>
                                            <Input
                                                className="h-8 flex-1 text-[13px]"
                                                {...register(
                                                    `households.${idx}.address`,
                                                )}
                                            />
                                            <span
                                                className={cn(
                                                    'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                                                    isPos
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : 'bg-emerald-50 text-emerald-700',
                                                )}
                                            >
                                                {isPos ? '(+)' : '(-)'}
                                            </span>
                                            {fields.length > 1 && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    onClick={() => remove(idx)}
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </Button>
                                            )}
                                        </div>
                                        <div className="space-y-2 rounded border border-amber-500/25 bg-amber-500/5 p-2 text-[12px]">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold text-amber-900 dark:text-amber-200">
                                                    Suspek di Rumah (
                                                    {suspects.length} orang)
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        addSuspectToHouse(
                                                            idx,
                                                            item.id,
                                                        )
                                                    }
                                                    className="h-7 bg-[var(--surface)] px-2 text-[11px]"
                                                >
                                                    <Plus
                                                        className="size-3"
                                                        aria-hidden
                                                    />
                                                    Tambah Suspek
                                                </Button>
                                            </div>
                                            {suspects.map((sus, sIdx) => (
                                                <div
                                                    key={`${item.id}-m-sus-${sIdx}`}
                                                    className="space-y-1.5 rounded border border-amber-500/20 bg-[var(--surface)] p-2"
                                                >
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                                                            #{sIdx + 1}
                                                        </span>
                                                        <Input
                                                            placeholder="Nama suspek..."
                                                            value={
                                                                sus.name ?? ''
                                                            }
                                                            onChange={(e) =>
                                                                updateSuspectField(
                                                                    idx,
                                                                    sIdx,
                                                                    {
                                                                        name: e
                                                                            .target
                                                                            .value,
                                                                    },
                                                                )
                                                            }
                                                            className="h-7 flex-1 text-[12px]"
                                                        />
                                                        <Input
                                                            type="number"
                                                            inputMode="numeric"
                                                            placeholder="Umur"
                                                            value={
                                                                sus.age ?? ''
                                                            }
                                                            onChange={(e) => {
                                                                const val =
                                                                    e.target.value.trim();
                                                                updateSuspectField(
                                                                    idx,
                                                                    sIdx,
                                                                    {
                                                                        age:
                                                                            val ===
                                                                            ''
                                                                                ? undefined
                                                                                : Number(
                                                                                      val,
                                                                                  ),
                                                                    },
                                                                );
                                                            }}
                                                            className="h-7 w-14 [appearance:textfield] px-1 text-center font-mono text-[12px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                        />
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon-sm"
                                                            onClick={() =>
                                                                removeSuspectFromHouse(
                                                                    idx,
                                                                    sIdx,
                                                                )
                                                            }
                                                            className="size-7 text-muted-foreground"
                                                        >
                                                            <X className="size-3.5" />
                                                        </Button>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
                                                        <label className="inline-flex items-center gap-1">
                                                            <input
                                                                type="checkbox"
                                                                className="size-3.5 accent-amber-600"
                                                                checked={Boolean(
                                                                    sus.hasFever,
                                                                )}
                                                                onChange={(e) =>
                                                                    updateSuspectField(
                                                                        idx,
                                                                        sIdx,
                                                                        {
                                                                            hasFever:
                                                                                e
                                                                                    .target
                                                                                    .checked,
                                                                        },
                                                                    )
                                                                }
                                                            />
                                                            Demam*
                                                        </label>
                                                        <label className="inline-flex items-center gap-1">
                                                            <input
                                                                type="checkbox"
                                                                className="size-3.5 accent-amber-600"
                                                                checked={Boolean(
                                                                    sus.hasBleedingOrTourniquet,
                                                                )}
                                                                onChange={(e) =>
                                                                    updateSuspectField(
                                                                        idx,
                                                                        sIdx,
                                                                        {
                                                                            hasBleedingOrTourniquet:
                                                                                e
                                                                                    .target
                                                                                    .checked,
                                                                        },
                                                                    )
                                                                }
                                                            />
                                                            Torniket/Pdrh+
                                                        </label>
                                                        <label className="inline-flex items-center gap-1">
                                                            <input
                                                                type="checkbox"
                                                                className="size-3.5 accent-rose-600"
                                                                checked={Boolean(
                                                                    sus.rdtNs1Positive,
                                                                )}
                                                                onChange={(e) =>
                                                                    updateSuspectField(
                                                                        idx,
                                                                        sIdx,
                                                                        {
                                                                            rdtNs1Positive:
                                                                                e
                                                                                    .target
                                                                                    .checked,
                                                                        },
                                                                    )
                                                                }
                                                            />
                                                            RDT/DBD+
                                                        </label>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div>
                                                <Label className="text-[11px] text-muted-foreground">
                                                    Jiwa
                                                </Label>
                                                <Input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={0}
                                                    className={MOBILE_NUM_INPUT}
                                                    {...register(
                                                        `households.${idx}.population`,
                                                    )}
                                                />
                                            </div>
                                            <div>
                                                <Label className="text-[11px] text-muted-foreground">
                                                    TPA Periksa
                                                </Label>
                                                <Input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={0}
                                                    className={MOBILE_NUM_INPUT}
                                                    {...register(
                                                        `households.${idx}.containersChecked`,
                                                    )}
                                                />
                                            </div>
                                            <div>
                                                <Label className="text-[11px] text-muted-foreground">
                                                    TPA (+)
                                                </Label>
                                                <Input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={0}
                                                    className={MOBILE_NUM_INPUT}
                                                    {...register(
                                                        `households.${idx}.positiveContainers`,
                                                        {
                                                            onChange: (e) =>
                                                                handlePositiveContainersChange(
                                                                    idx,
                                                                    e.target
                                                                        .value,
                                                                ),
                                                        },
                                                    )}
                                                />
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-4 pt-1 text-[12.5px]">
                                            <label className="inline-flex min-h-8 items-center gap-1.5">
                                                <input
                                                    type="checkbox"
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(
                                                        `households.${idx}.insidePositive`,
                                                        {
                                                            onChange: (e) =>
                                                                handleLocationToggle(
                                                                    idx,
                                                                    'inside',
                                                                    e.target
                                                                        .checked,
                                                                ),
                                                        },
                                                    )}
                                                />
                                                Dalam (+)
                                            </label>
                                            <label className="inline-flex min-h-8 items-center gap-1.5">
                                                <input
                                                    type="checkbox"
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(
                                                        `households.${idx}.outsidePositive`,
                                                        {
                                                            onChange: (e) =>
                                                                handleLocationToggle(
                                                                    idx,
                                                                    'outside',
                                                                    e.target
                                                                        .checked,
                                                                ),
                                                        },
                                                    )}
                                                />
                                                Luar (+)
                                            </label>
                                            <label className="inline-flex min-h-8 items-center gap-1.5">
                                                <input
                                                    type="checkbox"
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(
                                                        `households.${idx}.abateUsed`,
                                                    )}
                                                />
                                                Abatisasi
                                            </label>
                                            <Input
                                                placeholder="Ket / lokasi TPA..."
                                                className="h-7 min-w-[140px] flex-1 text-[12px]"
                                                {...register(
                                                    `households.${idx}.notes`,
                                                )}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        <strong>Keterangan Format Kemenkes RI:</strong> *)
                        Termasuk penghuni yang menderita panas/demam ± 1 minggu
                        yang lalu. · **) Hasil PE dinyatakan{' '}
                        <strong>POSITIF</strong> apabila ditemukan ≥1 penderita
                        DBD lain dan/atau ≥3 suspek demam tanpa sebab jelas,{' '}
                        <strong>serta</strong> angka jentik ≥ 5% (ABJ &lt; 95%).
                    </p>
                </div>
            )}

            {/* STEP 4: Pengobatan, Kondisi Terakhir, Kesimpulan & Pengesahan */}
            {step === 3 && (
                <div className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
                    <div className="border-b border-[var(--border)] pb-3">
                        <h2 className="text-[15px] font-semibold">
                            Pengobatan, Kondisi Penderita &amp; Pengesahan
                            Puskesmas
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Ringkasan otomatis entomologi dihitung dari{' '}
                            {fields.length} rumah yang diperiksa.
                        </p>
                    </div>

                    <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/50 p-3.5 text-[13px]">
                        <p className="font-semibold">
                            Rekomendasi Sistem: {metrics.actionPlan}
                        </p>
                        <p className="mt-1 font-mono text-[12px] text-muted-foreground tabular-nums">
                            {fields.length} Rumah · ABJ {metrics.abj}% · HI{' '}
                            {metrics.hi}% · CI {metrics.ci}% · BI {metrics.bi}%
                        </p>
                    </div>

                    {/* Treatment & Last Condition (Format PE DBD Revisi) */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="treatmentGiven">
                                Perawatan yang Diberikan
                            </Label>
                            <Input
                                id="treatmentGiven"
                                placeholder="Rawat inap RS / Rawat jalan / Infus RL"
                                {...register('treatmentGiven')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="currentPatientCondition">
                                Keadaan Penderita Saat Ini
                            </Label>
                            <Input
                                id="currentPatientCondition"
                                placeholder="Sembuh / Masih dalam perawatan / Meninggal"
                                {...register('currentPatientCondition')}
                            />
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {[
                                    'Sembuh',
                                    'Masih dalam perawatan',
                                    'Meninggal',
                                ].map((cond) => (
                                    <button
                                        key={cond}
                                        type="button"
                                        onClick={() =>
                                            setValue(
                                                'currentPatientCondition',
                                                cond,
                                            )
                                        }
                                        className={cn(
                                            'rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                                            watchedCondition === cond
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {cond}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                            <Label htmlFor="sourceLocation">
                                Dugaan Lokasi Sumber Penularan
                            </Label>
                            <Input
                                id="sourceLocation"
                                placeholder="Misal: Bak mandi terbuka rumah sebelah / selokan RT 04"
                                {...register('sourceLocation')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="conclusion">
                                    Kesimpulan Lapangan (Opsional)
                                </Label>
                                <VoiceDictationButton
                                    label="Dikte Kesimpulan"
                                    onTranscript={(txt) =>
                                        setValue(
                                            'conclusion',
                                            [getValues('conclusion'), txt]
                                                .filter(Boolean)
                                                .join(' '),
                                            { shouldDirty: true },
                                        )
                                    }
                                />
                            </div>
                            <Textarea
                                id="conclusion"
                                rows={3}
                                placeholder={metrics.actionPlan}
                                {...register('conclusion')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="recommendation">
                                    Rencana Tindak Lanjut / Catatan
                                </Label>
                                <VoiceDictationButton
                                    label="Dikte Rencana"
                                    onTranscript={(txt) =>
                                        setValue(
                                            'recommendation',
                                            [getValues('recommendation'), txt]
                                                .filter(Boolean)
                                                .join(' '),
                                            { shouldDirty: true },
                                        )
                                    }
                                />
                            </div>
                            <Textarea
                                id="recommendation"
                                rows={3}
                                placeholder="Koordinasi fogging fokus, PSN 3M Plus, abatisasi..."
                                {...register('recommendation')}
                            />
                        </div>
                    </div>

                    <InputErrorBanner
                        module="PE"
                        entityId={initialPe?.id}
                        values={{
                            housesInspected: metrics.totalHousesChecked,
                            housesPositive: metrics.positiveHousesCount,
                            containersInspected: metrics.totalContainersChecked,
                            containersPositive: metrics.positiveContainersCount,
                        }}
                    />

                    <PeDecisionPanel
                        abj={metrics.abj}
                        houseIndex={metrics.hi}
                        containerIndex={metrics.ci}
                        breteauIndex={metrics.bi}
                        otherFeverCasesCount={effectiveOtherFeverCount}
                        housesInspected={metrics.totalHousesChecked}
                        kelurahan={activeReport?.kelurahan ?? null}
                        onInsertDraft={(draft) => {
                            setValue('conclusion', draft.conclusion, {
                                shouldDirty: true,
                            });
                            setValue('recommendation', draft.recommendation, {
                                shouldDirty: true,
                            });
                        }}
                    />

                    {/* Kop Surat & Penandatangan (Otomatis Mengambil dari Custom Surat) */}
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <h3 className="text-[13.5px] font-semibold">
                                    Kop Surat &amp; Penandatangan (Otomatis dari
                                    Custom Surat)
                                </h3>
                                <p className="text-[12px] text-muted-foreground">
                                    Kop surat, logo, TTD gambar, Kepala
                                    Puskesmas, dan NIP otomatis mengikuti
                                    pengaturan di halaman{' '}
                                    <span className="font-medium text-foreground">
                                        Custom Surat &amp; Kop
                                    </span>
                                    .
                                </p>
                            </div>
                            <Button
                                asChild
                                type="button"
                                variant="outline"
                                size="sm"
                            >
                                <Link href={customSuratHref}>
                                    <FileEdit
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Ubah di Custom Surat &amp; Kop
                                </Link>
                            </Button>
                        </div>

                        {resolvedDocumentMeta && (
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 text-[12px]">
                                <span className="mb-1 block text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                    Pratinjau Kop Surat Aktif
                                </span>
                                {resolvedDocumentMeta.kopMode === 'banner' &&
                                resolvedDocumentMeta.kopBannerDataUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={
                                            resolvedDocumentMeta.kopBannerDataUrl
                                        }
                                        alt="Banner Kop Surat"
                                        className="max-h-16 object-contain"
                                    />
                                ) : (
                                    <div className="space-y-0.5 leading-snug">
                                        <p className="font-semibold text-foreground">
                                            {resolvedDocumentMeta.kopLine1} ·{' '}
                                            {resolvedDocumentMeta.kopLine2} ·{' '}
                                            {resolvedDocumentMeta.kopLine3}
                                        </p>
                                        <p className="text-muted-foreground">
                                            {resolvedDocumentMeta.kopSub}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 text-[12.5px] sm:grid-cols-2">
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {resolvedDocumentMeta?.headTitle ??
                                        'Mengetahui Kepala UPTD Puskesmas'}
                                </span>
                                <p className="mt-0.5 font-semibold text-foreground">
                                    {watchedHeadName.trim() ||
                                        resolvedDocumentMeta?.headOfPuskesmasName ||
                                        'Belum diatur di Custom Surat'}
                                </p>
                                <p className="font-mono text-[11.5px] text-muted-foreground">
                                    NIP.{' '}
                                    {watchedHeadNip.trim() ||
                                        resolvedDocumentMeta?.headOfPuskesmasNip ||
                                        '—'}
                                </p>
                            </div>
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                    {resolvedDocumentMeta?.officerTitle ??
                                        'Petugas Pelaksana PE'}
                                </span>
                                <p className="mt-0.5 font-semibold text-foreground">
                                    {watchedOfficerName.trim() ||
                                        resolvedDocumentMeta?.officerName ||
                                        '—'}
                                </p>
                                <p className="font-mono text-[11.5px] text-muted-foreground">
                                    NIP.{' '}
                                    {watchedOfficerNip.trim() ||
                                        resolvedDocumentMeta?.officerNip ||
                                        '—'}
                                </p>
                            </div>
                        </div>

                        <div>
                            <button
                                type="button"
                                onClick={() => setShowSignerOverride((v) => !v)}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                            >
                                {showSignerOverride ? (
                                    <ChevronDown
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                ) : (
                                    <ChevronRight
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                )}
                                Sesuaikan NIP / Nama Kepala khusus untuk kasus
                                ini (opsional)
                            </button>
                            {showSignerOverride && (
                                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="officerNip">
                                            NIP Petugas PE
                                        </Label>
                                        <Input
                                            id="officerNip"
                                            placeholder="19850101 201001 1 001"
                                            {...register('officerNip')}
                                        />
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="headOfPuskesmasName">
                                            Mengetahui Kepala UPTD Puskesmas
                                        </Label>
                                        <Input
                                            id="headOfPuskesmasName"
                                            placeholder="dr. Siti Aminah, M.Kes"
                                            {...register('headOfPuskesmasName')}
                                        />
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="headOfPuskesmasNip">
                                            NIP Kepala Puskesmas
                                        </Label>
                                        <Input
                                            id="headOfPuskesmasNip"
                                            placeholder="19780101 200501 2 002"
                                            {...register('headOfPuskesmasNip')}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {activeReport && (
                        <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4">
                            <div>
                                <h3 className="text-[13.5px] font-semibold">
                                    Lampiran Manual &amp; Dokumentasi Lapangan
                                    PE
                                </h3>
                                <p className="text-[12px] text-muted-foreground">
                                    Unggah hasil scan formulir PE manual
                                    (kertas), foto jentik/TPA positif, atau
                                    surat tugas lapangan (PDF, JPG, PNG, WEBP).
                                    Berkas otomatis tersimpan pada arsip laporan
                                    kasus {activeReport.reportNumber}.
                                </p>
                            </div>
                            <AttachmentDropzone reportRSId={activeReport.id} />
                        </div>
                    )}
                </div>
            )}

            {/* Wizard Bottom Navigation */}
            <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 shadow-[var(--elev-soft)] backdrop-blur-md md:static md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-0 md:shadow-none md:backdrop-blur-none">
                <div className="flex items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                        <Link href="/pe">Batal</Link>
                    </Button>
                    {step > 0 && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setStep((s) => Math.max(0, s - 1))}
                        >
                            Sebelumnya
                        </Button>
                    )}
                </div>

                {step < STEPS.length - 1 ? (
                    <Button
                        key="pe-next-step"
                        type="button"
                        onClick={() =>
                            setStep((s) => Math.min(STEPS.length - 1, s + 1))
                        }
                    >
                        Lanjut ke {STEPS[step + 1]?.label}
                    </Button>
                ) : (
                    <Button
                        key="pe-submit-btn"
                        type="submit"
                        disabled={submitting}
                    >
                        <CheckCircle2 data-icon="inline-start" />
                        {submitting
                            ? initialPe
                                ? 'Menyimpan Perubahan PE…'
                                : 'Menyimpan PE...'
                            : initialPe
                              ? 'Simpan Perubahan PE'
                              : 'Simpan Hasil PE'}
                    </Button>
                )}
            </div>
        </form>
    );
}

function MetricReadout({
    label,
    value,
    sub,
    tone,
}: {
    label: string;
    value: string;
    sub?: string;
    tone?: 'good' | 'bad';
}) {
    return (
        <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">
                {label}
            </span>
            <span
                data-numeric
                className={cn(
                    'font-mono text-[13.5px] font-semibold tabular-nums',
                    tone === 'good'
                        ? 'text-[var(--positive)]'
                        : tone === 'bad'
                          ? 'text-[var(--negative)]'
                          : 'text-foreground',
                )}
            >
                {value}
            </span>
            {sub && (
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {sub}
                </span>
            )}
        </div>
    );
}
