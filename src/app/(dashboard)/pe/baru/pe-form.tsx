'use client';

import {
    Controller,
    useFieldArray,
    useForm,
    useWatch,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    useTransition,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { z } from 'zod';
import {
    CheckCircle2,
    Database,
    Info,
    Plus,
    Trash2,
    UserCheck,
    X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    createPeSchema,
    extractPeLetterhead,
    summarizePeHouseholdContacts,
    type PeDocumentDefaults,
} from '@/lib/domain/form-contracts';
import type { PeCandidateDetail } from '@/lib/domain/pe';
import { DateField } from '@/components/ui/date-field';
import { AttachmentDropzone } from '@/components/reports/attachment-dropzone';
import { useEntomologyCalculator } from '@/hooks/use-entomology-calculator';
import { cn } from '@/lib/utils';
import { submitPe } from './actions';
import { updatePeAction } from '@/app/(dashboard)/pe/actions';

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
        notes?: string | null;
    }>;
};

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
    initialPe,
}: {
    candidates: PeCandidateDetail[];
    initialReportId?: string;
    defaultOfficerName: string;
    defaultDocumentMeta?: PeDocumentDefaults | null;
    initialPe?: InitialPeData;
}) {
    const router = useRouter();
    const [submitting, start] = useTransition();
    const [step, setStep] = useState(0);
    const [customSymptom, setCustomSymptom] = useState('');
    const [houseFilter, setHouseFilter] = useState<'ALL' | 'POS' | 'NEG' | 'FEVER'>('ALL');
    const isDesktop = useSyncExternalStore(
        subscribeDesktopQuery,
        getIsDesktop,
        () => true,
    );

    const effectiveReportId = initialPe?.reportRSId ?? initialReportId;
    const initialCandidate =
        candidates.find((c) => c.id === effectiveReportId) ?? candidates[0];
    const initialFormData = (initialPe?.formData as Record<string, unknown>) ?? {};
    const initialLetterhead = extractPeLetterhead(initialPe?.formData);

    const {
        register,
        control,
        handleSubmit,
        setValue,
        formState: { errors },
    } = useForm<FormValues, unknown, z.output<typeof createPeSchema>>({
        resolver: zodResolver(createPeSchema),
        mode: 'onTouched',
        defaultValues: {
            reportRSId: initialPe?.reportRSId ?? initialCandidate?.id ?? '',
            peDate: initialPe?.peDate ? new Date(initialPe.peDate) : new Date(),
            officerName:
                initialPe?.officerName ||
                defaultOfficerName ||
                defaultDocumentMeta?.officerName ||
                '',
            officerNip:
                (initialPe?.officerNip as string | null | undefined) ??
                defaultDocumentMeta?.officerNip ??
                '',
            headOfPuskesmasName:
                (initialPe?.headOfPuskesmasName as string | null | undefined) ??
                defaultDocumentMeta?.headOfPuskesmasName ??
                '',
            headOfPuskesmasNip:
                (initialPe?.headOfPuskesmasNip as string | null | undefined) ??
                defaultDocumentMeta?.headOfPuskesmasNip ??
                '',
            kopLine1:
                initialLetterhead.kopLine1 ??
                defaultDocumentMeta?.kopLine1 ??
                '',
            kopLine2:
                initialLetterhead.kopLine2 ??
                defaultDocumentMeta?.kopLine2 ??
                '',
            kopLine3:
                initialLetterhead.kopLine3 ??
                defaultDocumentMeta?.kopLine3 ??
                '',
            kopSub:
                initialLetterhead.kopSub ??
                defaultDocumentMeta?.kopSub ??
                '',
            respondentName: (initialPe?.respondentName as string) ?? '',
            respondentRelation: (initialPe?.respondentRelation as string) ?? '',
            rt: initialPe?.rt || initialCandidate?.rt || extractRt(initialCandidate?.patientAddress) || '',
            rw: initialPe?.rw || initialCandidate?.rw || extractRw(initialCandidate?.patientAddress) || '',
            respondentAddress: (initialFormData.respondentAddress as string) || initialCandidate?.patientAddress || '',
            symptomOnsetDate: toIsoDate((initialFormData.symptomOnsetDate as Date) || initialCandidate?.symptomOnsetDate),
            clinicalSymptoms: (initialFormData.clinicalSymptoms as string[]) || (initialCandidate?.diagnosis ? ['Demam'] : []),
            dengueAttackOrder: (initialFormData.dengueAttackOrder as 'Kesatu' | 'Kedua' | 'Ketiga' | 'Lebih dari 3x') || 'Kesatu',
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
            labPlatelet: (initialFormData.labPlatelet as number) ?? initialCandidate?.plateletCount ?? undefined,
            labHematocrit: (initialFormData.labHematocrit as number) ?? initialCandidate?.hematocrit ?? undefined,
            hasOtherDenguePatients: Boolean(initialFormData.hasOtherDenguePatients),
            otherFeverCasesCount: initialPe?.otherFeverCasesCount ?? 0,
            travelHistory14d: initialPe?.travelHistory14d ?? '',
            respondentAge: (initialFormData.respondentAge as number) ?? undefined,
            respondentJob: (initialFormData.respondentJob as string) ?? '',
            patientJob: (initialFormData.patientJob as string) ?? '',
            mainComplaint: (initialFormData.mainComplaint as string) ?? '',
            firstActionTaken: (initialFormData.firstActionTaken as string) ?? '',
            comorbidity: (initialFormData.comorbidity as string) ?? '',
            treatmentGiven: (initialFormData.treatmentGiven as string) ?? '',
            currentPatientCondition: (initialFormData.currentPatientCondition as string) || 'Masih dalam perawatan',
            sourceLocation: initialPe?.sourceLocation ?? '',
            conclusion: initialPe?.conclusion ?? '',
            recommendation: initialPe?.recommendation ?? '',
            additionalNotes: (initialFormData.additionalNotes as string) ?? '',
            households: initialPe?.households && initialPe.households.length > 0
                ? initialPe.households.map((h, idx) => ({
                    address: h.address || `Rumah #${idx + 1}`,
                    houseCount: h.houseCount ?? 1,
                    population: h.population ?? 4,
                    larvaCount: h.larvaCount ?? 0,
                    larvaType: (h.larvaType as 'AEDES_AEGYPTI' | 'AEDES_ALBOPICTUS' | 'CAMPURAN' | 'LAINNYA') ?? undefined,
                    abateUsed: h.abateUsed ?? false,
                    insidePositive: h.insidePositive ?? (h.larvaCount > 0),
                    outsidePositive: h.outsidePositive ?? false,
                    containersChecked: h.containersChecked ?? 2,
                    positiveContainers: h.positiveContainers ?? h.larvaCount ?? 0,
                    hasFeverContact: h.hasFeverContact ?? false,
                    hasBleedingContact: h.hasBleedingContact ?? false,
                    tourniquetPositive: h.tourniquetPositive ?? false,
                    rdtNs1Positive: h.rdtNs1Positive ?? false,
                    suspectName: h.suspectName ?? '',
                    suspectAge: h.suspectAge ?? undefined,
                    notes: h.notes ?? '',
                }))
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
    const watchedRelation = useWatch({ control, name: 'respondentRelation' }) ?? '';
    const watchedFirstAction = useWatch({ control, name: 'firstActionTaken' }) ?? '';
    const watchedCondition = useWatch({ control, name: 'currentPatientCondition' }) ?? '';
    const hasOtherDengue = Boolean(
        useWatch({ control, name: 'hasOtherDenguePatients' }),
    );
    const otherFever = Number(
        useWatch({ control, name: 'otherFeverCasesCount' }) ?? 0,
    );

    const activeReport = useMemo(
        () => candidates.find((c) => c.id === selectedReportId) ?? initialCandidate,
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
        const autoRt = activeReport.rt || extractRt(activeReport.patientAddress) || '';
        const autoRw = activeReport.rw || extractRw(activeReport.patientAddress) || '';
        if (autoRt) setValue('rt', autoRt);
        if (autoRw) setValue('rw', autoRw);
    }, [activeReport, setValue]);

    const surveys = useMemo(
        () =>
            (watchedHouseholds ?? []).map((h, i) => {
                const insidePos =
                    Boolean(h.insidePositive) || Number(h.larvaCount ?? 0) > 0;
                const outsidePos = Boolean(h.outsidePositive);
                const containersChecked = Number(h.containersChecked ?? 2);
                const positiveContainers = Number(
                    h.positiveContainers ?? h.larvaCount ?? 0,
                );
                return {
                    houseNumber: i + 1,
                    houseOwner: h.address || `Rumah #${i + 1}`,
                    isInsideContainerPositive: insidePos,
                    isOutsideContainerPositive: outsidePos,
                    totalContainersChecked: containersChecked,
                    totalPositiveContainers: positiveContainers,
                };
            }),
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
        tableContacts.feverHousesCount,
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
        if (watchedSymptoms.some((s) => s.toLowerCase() === clean.toLowerCase())) {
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

    function syncHouseLarvaState(idx: number, nextInside: boolean, nextOutside: boolean, nextPosContainers: number) {
        const isPos = nextInside || nextOutside || nextPosContainers > 0;
        setValue(`households.${idx}.larvaCount`, isPos ? 1 : 0);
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
            fd.set('kopLine1', data.kopLine1 ?? '');
            fd.set('kopLine2', data.kopLine2 ?? '');
            fd.set('kopLine3', data.kopLine3 ?? '');
            fd.set('kopSub', data.kopSub ?? '');
            if (data.respondentName) fd.set('respondentName', data.respondentName);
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
                fd.set('otherFeverCasesCount', String(data.otherFeverCasesCount));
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
                    router.push(data.reportRSId ? `/laporan/${data.reportRSId}` : '/pe');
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
                | Array<{ message?: string } | Record<string, { message?: string }>>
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
                    Boolean(row?.hasFeverContact) ||
                    Boolean(row?.hasBleedingContact) ||
                    Boolean(row?.tourniquetPositive) ||
                    Boolean(row?.rdtNs1Positive);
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
            ((activeReport.dengueBlot && activeReport.dengueBlot !== 'TIDAK_DIPERIKSA') ||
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
                            Identitas Kasus, Penderita &amp; Kepala Keluarga (Responden)
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Data penderita otomatis diambil dari Laporan Kasus terpilih agar tidak perlu diisi ulang.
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
                                                    <SelectItem key={c.id} value={c.id}>
                                                        {c.reportNumber} · {c.kelurahan}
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
                                                    ? new Date(`${val}T00:00:00`)
                                                    : undefined,
                                            )
                                        }
                                        aria-invalid={errors.peDate ? true : undefined}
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
                                    Identitas Penderita (Otomatis dari Laporan Kasus)
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent)]">
                                    <Database className="size-3" />
                                    {activeReport.reportNumber}
                                </span>
                            </div>

                            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                    <dt className="text-muted-foreground">Nama Penderita</dt>
                                    <dd className="font-medium text-foreground">
                                        {activeReport.patientName || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">NIK</dt>
                                    <dd className="font-mono tabular-nums text-foreground">
                                        {activeReport.patientNik || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">Umur / JK</dt>
                                    <dd className="tabular-nums text-foreground">
                                        {activeReport.patientAge} th ·{' '}
                                        {activeReport.patientGender === 'L'
                                            ? 'Laki-laki'
                                            : 'Perempuan'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-muted-foreground">No. HP Kontak</dt>
                                    <dd className="font-mono tabular-nums text-foreground">
                                        {activeReport.phoneNumber || '—'}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2 lg:col-span-3">
                                    <dt className="text-muted-foreground">Alamat Domisili</dt>
                                    <dd className="text-foreground">
                                        {activeReport.patientAddress || '—'}, Kel.{' '}
                                        {activeReport.kelurahan || '—'}, Kec.{' '}
                                        {activeReport.kecamatan || '—'}, {activeReport.kota || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <Label htmlFor="patientJob" className="text-[12px] text-muted-foreground">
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
                                <Label htmlFor="respondentName">Nama Kepala Keluarga / Responden</Label>
                                <Input
                                    id="respondentName"
                                    placeholder="Contoh: Bpk. Hendra"
                                    {...register('respondentName')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentAge">Umur Responden (th)</Label>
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
                                <Label htmlFor="respondentJob">Pekerjaan Responden</Label>
                                <Input
                                    id="respondentJob"
                                    placeholder="Wiraswasta / ASN / dll"
                                    {...register('respondentJob')}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="respondentRelation">Hubungan dengan Penderita</Label>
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
                                            onClick={() => setValue('respondentRelation', rel)}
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
                                    <Label htmlFor="respondentAddress">Alamat Responden</Label>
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
                                    <Label htmlFor="rw">RW (Fokus Kasus / Investigasi PE)</Label>
                                    <Input
                                        id="rw"
                                        placeholder="Contoh: 05"
                                        {...register('rw')}
                                        className="font-mono text-xs"
                                    />
                                    <span className="text-[10px] text-muted-foreground">
                                        Nomor RW untuk sinkronisasi rekap Puskesmas
                                    </span>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="rt">RT (Fokus Kasus / Investigasi PE)</Label>
                                    <Input
                                        id="rt"
                                        placeholder="Contoh: 02"
                                        {...register('rt')}
                                        className="font-mono text-xs"
                                    />
                                    <span className="text-[10px] text-muted-foreground">
                                        Nomor RT untuk sinkronisasi rekap Puskesmas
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
                            Identitas Penyakit, Gejala Klinis &amp; Pemeriksaan Spesimen
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Hasil lab (NS1, IgM, IgG, Trombosit, Hematokrit) dan tanggal mulai gejala otomatis ditarik dari Laporan Kasus.
                        </p>
                    </div>

                    {/* Disease History */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                            <Label htmlFor="mainComplaint">Keluhan / Gejala Utama</Label>
                            <Input
                                id="mainComplaint"
                                placeholder="Contoh: Demam tinggi mendadak sejak 3 hari lalu"
                                {...register('mainComplaint')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label htmlFor="symptomOnsetDate">Tgl Muncul Gejala</Label>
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
                                                    ? new Date(`${val}T00:00:00`)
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
                                        onClick={() => setValue('firstActionTaken', act)}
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
                                <Label htmlFor="dengueAttackOrder">Serangan DBD ke-</Label>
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
                                                    <SelectItem value="Kesatu">Kesatu</SelectItem>
                                                    <SelectItem value="Kedua">Kedua</SelectItem>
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
                                <Label htmlFor="comorbidity">Penyakit Lain / Komorbid</Label>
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
                                onChange={(e) => setCustomSymptom(e.target.value)}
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
                                Ada anggota serumah / tetangga radius 100m dengan gejala serupa
                            </label>
                            <div className="flex flex-col gap-1">
                                <Label htmlFor="travelHistory14d" className="text-[12px]">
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
                                Jumlah penderita demam lain (serumah / radius 100m)
                            </Label>
                            <Input
                                id="otherFeverCasesCount"
                                type="number"
                                min={0}
                                className="bg-[var(--surface)]"
                                {...register('otherFeverCasesCount')}
                            />
                            <p className="text-[11.5px] text-muted-foreground">
                                ≥ 3 penderita demam tanpa sebab memicu status Positif Penularan.
                            </p>
                        </div>
                    </div>

                    {/* Lab Specimens (Auto-Populated from Case Report) */}
                    <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-[13.5px] font-semibold">
                                    Spesimen Diperiksa &amp; Parameter Lab (NS1, IgM, IgG)
                                </h3>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Otomatis terisi dari hasil lab Laporan Kasus RS/Puskesmas. Ubah hanya bila ada pemeriksaan ulang di lapangan.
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
                                <div key={name} className="flex flex-col gap-1.5">
                                    <Label htmlFor={name} className="text-[12.5px]">
                                        {label}
                                    </Label>
                                    <Controller
                                        control={control}
                                        name={name}
                                        render={({ field }) => (
                                            <Select
                                                value={field.value ?? 'TIDAK_DIPERIKSA'}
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
                                <Label htmlFor="labPlatelet" className="text-[12.5px]">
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
                                <Label htmlFor="labHematocrit" className="text-[12.5px]">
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
                                Lampiran 1 Formulir PE Kemenkes RI — Radius 100m ({fields.length} Rumah)
                            </h2>
                            <p className="text-[12.5px] text-muted-foreground">
                                Pemeriksaan penderita/suspek demam &amp; pemeriksaan jentik nyamuk per rumah tangga (standar minimal 40 rumah sekitar kasus indeks).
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
                            <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden />
                            <div>
                                <p className="font-semibold text-foreground">
                                    1. Pemantauan Kontak / Suspek*
                                </p>
                                <p className="text-muted-foreground">
                                    Centang <strong>Panas/Demam*</strong> (termasuk demam ± 1 mgg lalu), <strong>Torniket/Perdarahan (+)</strong>, atau <strong>RDT/DBD (+)</strong> bila ada kasus/suspek di rumah.
                                </p>
                            </div>
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">
                                2. Pemeriksaan Jentik (TPA)
                            </p>
                            <p className="text-muted-foreground">
                                <strong>TPA</strong> = Tempat Penampungan Air. <strong>Dalam (+)</strong> = bak mandi, tempayan, dispenser; <strong>Luar (+)</strong> = pot, talang air, ban bekas, drum.
                            </p>
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">
                                3. Kriteria Hasil PE Positif (**)
                            </p>
                            <p className="text-muted-foreground">
                                Positif penularan jika ada <strong>≥1 penderita DBD lain</strong> dan/atau <strong>≥3 suspek demam</strong>, <strong>DAN</strong> jentik <strong>HI ≥ 5% (ABJ &lt; 95%)</strong>.
                            </p>
                        </div>
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3">
                        {(
                            [
                                ['ALL', `Semua (${fields.length})`],
                                ['POS', `Positif Jentik (${metrics.positiveHousesCount})`],
                                ['NEG', `Bebas Jentik (${metrics.negativeHousesCount})`],
                                ['FEVER', `Kontak Demam / Suspek (${tableContacts.feverHousesCount})`],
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
                        /* Desktop Lampiran 1 Kemenkes Grouped Table */
                        <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
                        <table className="ledger min-w-[1220px]">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)]/80 text-[11px] font-semibold text-foreground">
                                    <th colSpan={3} className="border-r border-[var(--border)] px-2 py-1.5 text-center">
                                        Identitas Rumah (Radius 100 Meter)
                                    </th>
                                    <th colSpan={4} className="border-r border-[var(--border)] bg-amber-500/5 px-2 py-1.5 text-center">
                                        Pemeriksaan Penderita / Suspek Demam*
                                    </th>
                                    <th colSpan={5} className="border-r border-[var(--border)] bg-sky-500/5 px-2 py-1.5 text-center">
                                        Pemeriksaan Jentik Nyamuk (TPA / Kontainer)
                                    </th>
                                    <th colSpan={3} className="px-2 py-1.5 text-center">
                                        Tindakan &amp; Keterangan
                                    </th>
                                </tr>
                                <tr className="text-[11px]">
                                    <th className="w-10 text-center">No</th>
                                    <th className="min-w-[190px]">Nama KK / Alamat Rumah</th>
                                    <th className="w-16 border-r border-[var(--border)] text-right" title="Jumlah anggota keluarga / penghuni rumah">
                                        Jiwa
                                    </th>
                                    <th className="w-16 bg-amber-500/5 text-center" title="Ada penghuni demam/panas termasuk ± 1 minggu lalu">
                                        Demam*
                                    </th>
                                    <th className="w-20 bg-amber-500/5 text-center" title="Tanda perdarahan kulit (petekie/mimisan) atau Uji Torniket (RL) positif">
                                        Torniket/Pdrh
                                    </th>
                                    <th className="w-16 bg-amber-500/5 text-center" title="Hasil RDT NS1 / IgM positif atau terkonfirmasi DBD lainnya">
                                        RDT/DBD+
                                    </th>
                                    <th className="min-w-[140px] border-r border-[var(--border)] bg-amber-500/5" title="Isi nama penderita/suspek demam bila ditemukan di rumah ini">
                                        Nama Suspek
                                    </th>
                                    <th className="w-20 bg-sky-500/5 text-right" title="Jumlah Tempat Penampungan Air (TPA) yang diperiksa">
                                        TPA Periksa
                                    </th>
                                    <th className="w-20 bg-sky-500/5 text-right" title="Jumlah TPA yang ditemukan positif jentik Aedes">
                                        TPA (+)
                                    </th>
                                    <th className="w-16 bg-sky-500/5 text-center" title="Jentik ditemukan di TPA dalam rumah (bak mandi, tempayan, dispenser)">
                                        Dalam (+)
                                    </th>
                                    <th className="w-16 bg-sky-500/5 text-center" title="Jentik ditemukan di TPA luar rumah (pot, ban, kaleng, talang)">
                                        Luar (+)
                                    </th>
                                    <th className="w-24 border-r border-[var(--border)] bg-sky-500/5 text-center">
                                        Status Jentik
                                    </th>
                                    <th className="w-16 text-center" title="Diberikan larvasidasi / bubuk abate">
                                        Abatisasi
                                    </th>
                                    <th className="min-w-[145px]" title="Lokasi TPA positif / jenis kontainer / catatan lapangan">
                                        Keterangan / Lokasi TPA
                                    </th>
                                    <th className="w-10" />
                                </tr>
                            </thead>
                            <tbody>
                                {filteredIndices.map(({ idx, isPos, hasContact }) => {
                                    const item = fields[idx];
                                    const row = watchedHouseholds?.[idx];
                                    return (
                                        <tr
                                            key={item.id}
                                            className={cn(
                                                isPos && 'bg-[var(--pill-negative-bg)]/45',
                                                !isPos && hasContact && 'bg-amber-500/5',
                                            )}
                                        >
                                            <td className="num text-center font-mono text-[12px] text-muted-foreground">
                                                {idx + 1}
                                            </td>
                                            <td>
                                                <Input
                                                    aria-label={`Alamat rumah ${idx + 1}`}
                                                    className="h-8 text-[12.5px]"
                                                    {...register(`households.${idx}.address`)}
                                                />
                                            </td>
                                            <td className="border-r border-[var(--border)]">
                                                <Input
                                                    aria-label={`Penghuni rumah ${idx + 1}`}
                                                    type="number"
                                                    min={0}
                                                    className="h-8 text-right font-mono text-[12.5px] tabular-nums"
                                                    {...register(`households.${idx}.population`)}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Demam atau panas rumah ${idx + 1}`}
                                                    className="size-4 accent-amber-600"
                                                    {...register(`households.${idx}.hasFeverContact`)}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Perdarahan atau torniket positif rumah ${idx + 1}`}
                                                    className="size-4 accent-amber-600"
                                                    {...register(`households.${idx}.tourniquetPositive`, {
                                                        onChange: (e) => {
                                                            setValue(
                                                                `households.${idx}.hasBleedingContact`,
                                                                e.target.checked,
                                                            );
                                                        },
                                                    })}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`RDT atau DBD positif rumah ${idx + 1}`}
                                                    className="size-4 accent-rose-600"
                                                    {...register(`households.${idx}.rdtNs1Positive`)}
                                                />
                                            </td>
                                            <td className="border-r border-[var(--border)]">
                                                <Input
                                                    aria-label={`Nama suspek rumah ${idx + 1}`}
                                                    placeholder={hasContact ? 'Nama / umur...' : '—'}
                                                    className={cn(
                                                        'h-8 text-[12px]',
                                                        hasContact && 'border-amber-500/60 bg-amber-50/40 dark:bg-amber-950/20',
                                                    )}
                                                    {...register(`households.${idx}.suspectName`)}
                                                />
                                            </td>
                                            <td>
                                                <Input
                                                    aria-label={`TPA diperiksa rumah ${idx + 1}`}
                                                    type="number"
                                                    min={0}
                                                    className="h-8 text-right font-mono text-[12.5px] tabular-nums"
                                                    {...register(
                                                        `households.${idx}.containersChecked`,
                                                    )}
                                                />
                                            </td>
                                            <td>
                                                <Input
                                                    aria-label={`TPA positif rumah ${idx + 1}`}
                                                    type="number"
                                                    min={0}
                                                    className="h-8 text-right font-mono text-[12.5px] tabular-nums"
                                                    {...register(
                                                        `households.${idx}.positiveContainers`,
                                                        {
                                                            onChange: (e) => {
                                                                const pos = Number(
                                                                    e.target.value || 0,
                                                                );
                                                                syncHouseLarvaState(
                                                                    idx,
                                                                    Boolean(row?.insidePositive),
                                                                    Boolean(row?.outsidePositive),
                                                                    pos,
                                                                );
                                                            },
                                                        },
                                                    )}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Jentik dalam rumah ${idx + 1}`}
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(
                                                        `households.${idx}.insidePositive`,
                                                        {
                                                            onChange: (e) =>
                                                                syncHouseLarvaState(
                                                                    idx,
                                                                    e.target.checked,
                                                                    Boolean(row?.outsidePositive),
                                                                    Number(
                                                                        row?.positiveContainers ?? 0,
                                                                    ),
                                                                ),
                                                        },
                                                    )}
                                                />
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Jentik luar rumah ${idx + 1}`}
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(
                                                        `households.${idx}.outsidePositive`,
                                                        {
                                                            onChange: (e) =>
                                                                syncHouseLarvaState(
                                                                    idx,
                                                                    Boolean(row?.insidePositive),
                                                                    e.target.checked,
                                                                    Number(
                                                                        row?.positiveContainers ?? 0,
                                                                    ),
                                                                ),
                                                        },
                                                    )}
                                                />
                                            </td>
                                            <td className="border-r border-[var(--border)] text-center">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                                                        isPos
                                                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                                                    )}
                                                >
                                                    {isPos ? 'Positif (+)' : 'Bebas (-)'}
                                                </span>
                                            </td>
                                            <td className="text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Abatisasi rumah ${idx + 1}`}
                                                    className="size-4 accent-[var(--accent)]"
                                                    {...register(`households.${idx}.abateUsed`)}
                                                />
                                            </td>
                                            <td>
                                                <Input
                                                    aria-label={`Keterangan rumah ${idx + 1}`}
                                                    placeholder="Mis: Bak mandi / ban"
                                                    className="h-8 text-[12px]"
                                                    {...register(`households.${idx}.notes`)}
                                                />
                                            </td>
                                            <td className="text-center">
                                                {fields.length > 1 && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        aria-label={`Hapus rumah ${idx + 1}`}
                                                        onClick={() => remove(idx)}
                                                    >
                                                        <Trash2 className="size-3.5 text-muted-foreground" />
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 border-[var(--border)] bg-[var(--raised)]/70 font-mono text-[11.5px] font-semibold text-foreground">
                                    <td className="text-center">Σ</td>
                                    <td className="font-sans">
                                        TOTAL ({fields.length} Rumah Diperiksa)
                                    </td>
                                    <td className="border-r border-[var(--border)] text-right tabular-nums">
                                        {tableTotals.population}
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.feverHousesCount}
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.bleedingOrTourniquetCount}
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.otherDengueCount}
                                    </td>
                                    <td className="border-r border-[var(--border)] font-sans text-[11px] font-normal text-muted-foreground">
                                        Suspek / Kasus Kontak
                                    </td>
                                    <td className="text-right tabular-nums">
                                        {tableTotals.checked}
                                    </td>
                                    <td className="text-right tabular-nums">
                                        {tableTotals.positive}
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.insidePositiveHouses}
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.outsidePositiveHouses}
                                    </td>
                                    <td className="border-r border-[var(--border)] text-center tabular-nums">
                                        HI {metrics.hi}% / ABJ {metrics.abj}%
                                    </td>
                                    <td className="text-center tabular-nums">
                                        {tableContacts.abateCount}
                                    </td>
                                    <td colSpan={2} className="font-sans text-[11px] font-medium">
                                        {metrics.transmissionRisk === 'POSITIF_PENULARAN'
                                            ? 'PE POSITIF (Rekomendasi Fogging)'
                                            : 'PE NEGATIF (PSN 3M Plus)'}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                        </div>
                    ) : (
                        /* Mobile Lampiran 1 Kemenkes Cards */
                        <div className="flex flex-col gap-2.5">
                        {filteredIndices.map(({ idx, isPos, hasContact }) => {
                            const item = fields[idx];
                            const row = watchedHouseholds?.[idx];
                            return (
                                <div
                                    key={item.id}
                                    className={cn(
                                        'flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] p-3',
                                        isPos && 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)]/40',
                                    )}
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-[12px] font-semibold text-muted-foreground">
                                            #{idx + 1}
                                        </span>
                                        <Input
                                            className="h-8 flex-1 text-[13px]"
                                            {...register(`households.${idx}.address`)}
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
                                    <div className="flex flex-wrap items-center gap-3 rounded border border-amber-500/20 bg-amber-500/5 px-2.5 py-1.5 text-[12px]">
                                        <label className="inline-flex items-center gap-1.5">
                                            <input
                                                type="checkbox"
                                                className="size-4 accent-amber-600"
                                                {...register(`households.${idx}.hasFeverContact`)}
                                            />
                                            Demam*
                                        </label>
                                        <label className="inline-flex items-center gap-1.5">
                                            <input
                                                type="checkbox"
                                                className="size-4 accent-amber-600"
                                                {...register(`households.${idx}.tourniquetPositive`, {
                                                    onChange: (e) =>
                                                        setValue(
                                                            `households.${idx}.hasBleedingContact`,
                                                            e.target.checked,
                                                        ),
                                                })}
                                            />
                                            Torniket/Pdrh+
                                        </label>
                                        <label className="inline-flex items-center gap-1.5">
                                            <input
                                                type="checkbox"
                                                className="size-4 accent-rose-600"
                                                {...register(`households.${idx}.rdtNs1Positive`)}
                                            />
                                            RDT/DBD+
                                        </label>
                                        {hasContact && (
                                            <Input
                                                placeholder="Nama suspek demam..."
                                                className="h-7 flex-1 min-w-[140px] bg-[var(--surface)] text-[12px]"
                                                {...register(`households.${idx}.suspectName`)}
                                            />
                                        )}
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <Label className="text-[11px] text-muted-foreground">
                                                Jiwa
                                            </Label>
                                            <Input
                                                type="number"
                                                min={0}
                                                className="h-8 text-[12.5px] tabular-nums"
                                                {...register(`households.${idx}.population`)}
                                            />
                                        </div>
                                        <div>
                                            <Label className="text-[11px] text-muted-foreground">
                                                TPA Periksa
                                            </Label>
                                            <Input
                                                type="number"
                                                min={0}
                                                className="h-8 text-[12.5px] tabular-nums"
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
                                                min={0}
                                                className="h-8 text-[12.5px] tabular-nums"
                                                {...register(
                                                    `households.${idx}.positiveContainers`,
                                                    {
                                                        onChange: (e) => {
                                                            const pos = Number(e.target.value || 0);
                                                            syncHouseLarvaState(
                                                                idx,
                                                                Boolean(row?.insidePositive),
                                                                Boolean(row?.outsidePositive),
                                                                pos,
                                                            );
                                                        },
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
                                                            syncHouseLarvaState(
                                                                idx,
                                                                e.target.checked,
                                                                Boolean(row?.outsidePositive),
                                                                Number(row?.positiveContainers ?? 0),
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
                                                            syncHouseLarvaState(
                                                                idx,
                                                                Boolean(row?.insidePositive),
                                                                e.target.checked,
                                                                Number(row?.positiveContainers ?? 0),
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
                                                {...register(`households.${idx}.abateUsed`)}
                                            />
                                            Abatisasi
                                        </label>
                                        <Input
                                            placeholder="Ket / lokasi TPA..."
                                            className="h-7 flex-1 min-w-[140px] text-[12px]"
                                            {...register(`households.${idx}.notes`)}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                        </div>
                    )}

                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                        <strong>Keterangan Format Kemenkes RI:</strong> *) Termasuk penghuni yang menderita panas/demam ± 1 minggu yang lalu. · **) Hasil PE dinyatakan <strong>POSITIF</strong> apabila ditemukan ≥1 penderita DBD lain dan/atau ≥3 suspek demam tanpa sebab jelas, <strong>serta</strong> angka jentik ≥ 5% (ABJ &lt; 95%).
                    </p>
                </div>
            )}

            {/* STEP 4: Pengobatan, Kondisi Terakhir, Kesimpulan & Pengesahan */}
            {step === 3 && (
                <div className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
                    <div className="border-b border-[var(--border)] pb-3">
                        <h2 className="text-[15px] font-semibold">
                            Pengobatan, Kondisi Penderita &amp; Pengesahan Puskesmas
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                            Ringkasan otomatis entomologi dihitung dari {fields.length} rumah yang diperiksa.
                        </p>
                    </div>

                    <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/50 p-3.5 text-[13px]">
                        <p className="font-semibold">
                            Rekomendasi Sistem: {metrics.actionPlan}
                        </p>
                        <p className="mt-1 font-mono text-[12px] text-muted-foreground tabular-nums">
                            {fields.length} Rumah · ABJ {metrics.abj}% · HI {metrics.hi}% · CI {metrics.ci}% · BI {metrics.bi}%
                        </p>
                    </div>

                    {/* Treatment & Last Condition (Format PE DBD Revisi) */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="treatmentGiven">Perawatan yang Diberikan</Label>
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
                                            setValue('currentPatientCondition', cond)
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
                            <Label htmlFor="conclusion">
                                Kesimpulan Lapangan (Opsional)
                            </Label>
                            <Textarea
                                id="conclusion"
                                rows={3}
                                placeholder={metrics.actionPlan}
                                {...register('conclusion')}
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="recommendation">
                                Rencana Tindak Lanjut / Catatan
                            </Label>
                            <Textarea
                                id="recommendation"
                                rows={3}
                                placeholder="Koordinasi fogging fokus, PSN 3M Plus, abatisasi..."
                                {...register('recommendation')}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="officerNip">NIP Petugas PE</Label>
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

                    <div className="space-y-3 border-t border-[var(--border)] pt-4">
                        <div>
                            <h3 className="text-[13.5px] font-semibold">
                                Kop Surat Dokumen PDF (Opsional)
                            </h3>
                            <p className="text-[12px] text-muted-foreground">
                                Kosongkan untuk memakai kop otomatis wilayah atau
                                default Puskesmas yang sudah tersimpan.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="kopLine1">
                                    Baris 1 (Instansi Pemerintah)
                                </Label>
                                <Input
                                    id="kopLine1"
                                    placeholder="PEMERINTAH KABUPATEN / KOTA ..."
                                    {...register('kopLine1')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="kopLine2">
                                    Baris 2 (Dinas / Instansi)
                                </Label>
                                <Input
                                    id="kopLine2"
                                    placeholder="DINAS KESEHATAN"
                                    {...register('kopLine2')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="kopLine3">
                                    Baris 3 (Nama UPTD / Puskesmas)
                                </Label>
                                <Input
                                    id="kopLine3"
                                    placeholder="UPTD PUSKESMAS ..."
                                    {...register('kopLine3')}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="kopSub">
                                    Baris 4 (Alamat / Telepon / Sub-judul)
                                </Label>
                                <Input
                                    id="kopSub"
                                    placeholder="Jl. ... · Telp. ... · Email ..."
                                    {...register('kopSub')}
                                />
                            </div>
                        </div>
                    </div>

                    {activeReport && (
                        <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4">
                            <div>
                                <h3 className="text-[13.5px] font-semibold">
                                    Lampiran Manual &amp; Dokumentasi Lapangan PE
                                </h3>
                                <p className="text-[12px] text-muted-foreground">
                                    Unggah hasil scan formulir PE manual (kertas), foto jentik/TPA positif, atau surat tugas lapangan (PDF, JPG, PNG, WEBP). Berkas otomatis tersimpan pada arsip laporan kasus {activeReport.reportNumber}.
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
                    <Button key="pe-submit-btn" type="submit" disabled={submitting}>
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
