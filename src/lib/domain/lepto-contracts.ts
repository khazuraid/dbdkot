import { z } from 'zod';
import {
    LEPTO_CASE_CLASSES,
    LEPTO_DRAIN_CONDITIONS,
    LEPTO_HYGIENE_FREQUENCIES,
    LEPTO_OCCUPATIONS,
    LEPTO_OUTCOMES,
    LEPTO_RAW_FOOD_STORAGE,
    LEPTO_READY_FOOD_STORAGE,
    LEPTO_SPECIMEN_TYPES,
    LEPTO_WOUND_CARE,
} from './lepto-labels';

const trimOptional = (max: number) =>
    z
        .string()
        .trim()
        .max(max, `Maksimal ${max} karakter`)
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined));

const yaNo = z.enum(['YA', 'TIDAK']).optional();

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const dateStr = z
    .string()
    .trim()
    .max(30, 'Maksimal 30 karakter')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
        (v) => !v || ISO_DATE_RE.test(v),
        'Format tanggal harus YYYY-MM-DD',
    );

const requiredDateStr = (message: string) =>
    z
        .string()
        .trim()
        .min(1, message)
        .refine((v) => ISO_DATE_RE.test(v), 'Format tanggal harus YYYY-MM-DD');

const numberOptional = (opts?: { min?: number; max?: number }) =>
    z.preprocess(
        (v) =>
            v === '' || v === undefined || v === null ? undefined : Number(v),
        z
            .number()
            .min(opts?.min ?? Number.MIN_SAFE_INTEGER)
            .max(opts?.max ?? Number.MAX_SAFE_INTEGER)
            .optional(),
    );

export const leptoSimilarCaseSchema = z.object({
    nameKK: trimOptional(200),
    ageL: numberOptional({ min: 0, max: 130 }),
    ageP: numberOptional({ min: 0, max: 130 }),
    occupation: trimOptional(120),
    address: trimOptional(400),
    specimenDate: dateStr,
    note: z.enum(['td', 'suspek', 'probable', 'konfirmasi', 'tt']).optional(),
});

export const leptoSpecimenSchema = z.object({
    type: z.enum(LEPTO_SPECIMEN_TYPES).optional(),
    number: trimOptional(60),
    collectLab: trimOptional(200),
    collectDate: dateStr,
    testLab: trimOptional(200),
    testDate: dateStr,
    result: trimOptional(120),
});

export const leptoContactOfficerSchema = z.object({
    name: trimOptional(200),
    position: trimOptional(200),
    phone: trimOptional(40),
});

export const leptoTeamMemberSchema = z.object({
    name: trimOptional(200),
    office: trimOptional(200),
    phone: trimOptional(40),
});

export const leptoHospitalHistorySchema = z.object({
    name: trimOptional(200),
    address: trimOptional(300),
    admissionDate: dateStr,
});

export const createLeptoReportSchema = z
    .object({
        submitMode: z.enum(['DRAFT', 'SUBMIT']).default('SUBMIT'),
        medicalRecordNumber: trimOptional(64),
        patientName: z
            .string()
            .trim()
            .min(2, 'Nama pasien wajib diisi')
            .max(150),
        patientNik: z
            .string()
            .trim()
            .optional()
            .transform((v) => (v ? v.replace(/\D/g, '') : undefined))
            .refine(
                (v) => !v || v.length === 16,
                'NIK harus tepat 16 digit angka',
            ),
        patientAge: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z
                .number()
                .int('Umur harus bilangan bulat')
                .min(0, 'Umur minimal 0')
                .max(130, 'Umur maksimal 130'),
        ),
        patientAgeMonths: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(0).max(11).optional(),
        ),
        patientGender: z.enum(['L', 'P'], {
            error: 'Jenis kelamin wajib dipilih',
        }),
        parentOrKKName: trimOptional(150),
        phone: z
            .string()
            .trim()
            .optional()
            .transform((v) => (v ? v.replace(/[\s\-()]/g, '') : undefined)),
        patientAddress: z
            .string()
            .trim()
            .min(1, 'Alamat pasien wajib diisi')
            .max(400),
        occupation: z.enum(LEPTO_OCCUPATIONS).optional(),
        occupationOther: trimOptional(120),
        workAddress: trimOptional(300),
        relativeName: trimOptional(150),
        relativeAddress: trimOptional(300),
        relativePhone: z
            .string()
            .trim()
            .optional()
            .transform((v) => (v ? v.replace(/[\s\-()]/g, '') : undefined)),
        provinsi: trimOptional(100),
        kota: trimOptional(100),
        kecamatan: trimOptional(100),
        kelurahan: trimOptional(120),
        rt: trimOptional(32),
        rw: trimOptional(32),
        latitude: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().min(-90).max(90).optional(),
        ),
        longitude: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().min(-180).max(180).optional(),
        ),
        onsetDate: requiredDateStr('Tanggal mulai sakit (demam) wajib diisi'),
        admissionDate: dateStr,
        wardName: trimOptional(120),
        hospitalHistory: z.array(leptoHospitalHistorySchema).max(50).default([]),
        outcome: z.enum(LEPTO_OUTCOMES).default('MASIH_DIRAWAT'),
        outcomeDate: dateStr,
        medicationDate: dateStr,
        // Gejala
        symFever: z.boolean().default(false),
        symHeadache: z.boolean().default(false),
        symMyalgia: z.boolean().default(false),
        symMalaise: z.boolean().default(false),
        symConjunctivalSuffusion: z.boolean().default(false),
        symCalfPain: z.boolean().default(false),
        symJaundice: z.boolean().default(false),
        symCoughBlood: z.boolean().default(false),
        symHemorrhage: z.boolean().default(false),
        symAnuriaAlogoria: z.boolean().default(false),
        symArrhythmia: z.boolean().default(false),
        symRenalFailure: z.boolean().default(false),
        // Lab
        labLeukocyte: trimOptional(60),
        labPlateletMin: trimOptional(60),
        labBilirubin: trimOptional(60),
        labSgotSgptMax: trimOptional(60),
        labChestXray: trimOptional(200),
        labCreatinine: trimOptional(60),
        caseClass: z.enum(LEPTO_CASE_CLASSES).default('SUSPEK'),
        isKlbAlert: z.boolean().default(false),
        clinicalNotes: trimOptional(2000),
        // Sumber laporan
        sourceType: z.enum(['RS', 'PUSKESMAS', 'MANUAL']).optional(),
        sourceInstitutionId: trimOptional(64),
        sourceFacilityName: trimOptional(200),
    })
    .superRefine((data, ctx) => {
        if (data.occupation === 'LAINNYA' && !data.occupationOther) {
            ctx.addIssue({
                code: 'custom',
                path: ['occupationOther'],
                message: 'Sebutkan pekerjaan pasien',
            });
        }
        if (data.outcome !== 'MASIH_DIRAWAT' && !data.outcomeDate) {
            ctx.addIssue({
                code: 'custom',
                path: ['outcomeDate'],
                message: 'Tanggal keadaan penderita wajib diisi',
            });
        }
    });

export type CreateLeptoReportInput = z.infer<typeof createLeptoReportSchema>;
export const updateLeptoReportSchema = createLeptoReportSchema;

export const rejectLeptoSchema = z.object({
    id: z.string().trim().min(1),
    reason: z
        .string()
        .trim()
        .min(3, 'Alasan penolakan minimal 3 karakter')
        .max(500),
    category: z
        .enum(['OUT_OF_AREA', 'WRONG_DATA', 'OTHER'])
        .default('OUT_OF_AREA'),
});

export const reassignLeptoSchema = z.object({
    id: z.string().trim().min(1),
    puskesmasId: z.string().trim().min(1, 'Pilih Puskesmas tujuan'),
});

export const disposeCrossBorderLeptoSchema = z.object({
    id: z.string().trim().min(1),
    notes: z
        .string()
        .trim()
        .min(3, 'Catatan disposisi minimal 3 karakter')
        .max(500),
    targetCity: trimOptional(100),
});

export const verifyLeptoSchema = z.object({
    id: z.string().trim().min(1),
    decision: z.enum(['VERIFY', 'CLOSE', 'REJECT']),
    notes: trimOptional(500),
});

/**
 * PE Leptospirosis, bagian I–VI. Menggabungkan isian PE di fasyankes dengan blok
 * penyelidikan KLB; bukan salinan utuh satu lampiran bernomor tertentu.
 */
export const leptoPeSchema = z.object({
    reportId: z.string().trim().min(1),
    peDate: requiredDateStr('Tanggal PE wajib diisi'),
    investigationDate: dateStr,
    investigatorName: trimOptional(150),
    officerName: z.string().trim().min(2, 'Nama petugas wajib diisi').max(150),
    officerNip: trimOptional(40),
    repName: trimOptional(150),
    repOfficeJabatan: trimOptional(200),
    repKabKota: trimOptional(100),
    repProvinsi: trimOptional(100),
    noEpid: trimOptional(20),
    peKelurahan: trimOptional(120),
    peKecamatan: trimOptional(100),
    peKabKota: trimOptional(100),
    peProvinsi: trimOptional(100),
    pePhone: z
        .string()
        .trim()
        .optional()
        .transform((v) => (v ? v.replace(/[\s\-()]/g, '') : undefined)),
    symptomValues: z
        .array(
            z.object({
                key: z.string().trim().min(1),
                label: z.string().trim().min(1),
                value: trimOptional(120),
            }),
        )
        .default([]),
    diseaseTimeline: trimOptional(3000),
    peOutcome: z.enum(LEPTO_OUTCOMES).optional(),
    peOutcomeDate: dateStr,
    peMedicationDate: dateStr,
    treatedAt: z.array(leptoHospitalHistorySchema).default([]),
    neighborsSimilarIllness: yaNo,
    neighborsIllnessWhen: trimOptional(200),
    floodTwoWeeks: yaNo,
    floodDurationText: trimOptional(120),
    drainCondition: z.enum(LEPTO_DRAIN_CONDITIONS).optional(),
    ratsAtHome: yaNo,
    livestockAtHome: yaNo,
    visitedForestField: yaNo,
    floodContactCommute: yaNo,
    ratsAtWork: yaNo,
    animalsAtWork: trimOptional(300),
    actCleanDrainApd: yaNo,
    actIrrigationApd: yaNo,
    actFloodContactApd: yaNo,
    actWashRiver: yaNo,
    actBatheRiver: yaNo,
    actMineFishRiver: yaNo,
    contactRatApd: yaNo,
    contactLivestockApd: yaNo,
    hygieneWashFrequency: z.enum(LEPTO_HYGIENE_FREQUENCIES).optional(),
    hygieneSoapDisinfectant: yaNo,
    hasSkinWound: yaNo,
    woundCare: z.enum(LEPTO_WOUND_CARE).optional(),
    rawFoodStock: yaNo,
    rawFoodStorage: z.enum(LEPTO_RAW_FOOD_STORAGE).optional(),
    readyFoodStorage: z.enum(LEPTO_READY_FOOD_STORAGE).optional(),
    ratControlDone: yaNo,
    ratControlAction: trimOptional(300),
    similarCases: z.array(leptoSimilarCaseSchema).max(50).default([]),
    specimens: z.array(leptoSpecimenSchema).max(50).default([]),
    contactOfficers: z.array(leptoContactOfficerSchema).max(50).default([]),
    investigationTeam: z.array(leptoTeamMemberSchema).max(5).default([]),
    klbPopulationAtRisk: numberOptional({ min: 0 }),
    klbRodentContacts: numberOptional({ min: 0 }),
    klbFloodMonitored: numberOptional({ min: 0 }),
    klbFloodFever: numberOptional({ min: 0 }),
    klbFloodBloodRoutine: numberOptional({ min: 0 }),
    klbFloodLeukocytosis: numberOptional({ min: 0 }),
    klbFloodSerumTaken: numberOptional({ min: 0 }),
    klbFloodRdtPositive: numberOptional({ min: 0 }),
    klbFloodRdtNegative: numberOptional({ min: 0 }),
    conclusion: trimOptional(2000),
    recommendation: trimOptional(2000),
});

export type LeptoPeInput = z.infer<typeof leptoPeSchema>;

/** Lampiran 6 — laporan mingguan Puskesmas/Pustu. */
export const leptoWeeklyEntrySchema = z.object({
    no: z.preprocess(
        (v) =>
            v === '' || v === undefined || v === null ? undefined : Number(v),
        z.number().int().min(1).optional(),
    ),
    name: trimOptional(200),
    ageL: numberOptional({ min: 0, max: 130 }),
    ageP: numberOptional({ min: 0, max: 130 }),
    jumlah: numberOptional({ min: 0 }),
    riskCondition: trimOptional(500),
    note: trimOptional(200),
});

export const leptoWeeklyMonitoringSchema = z
    .object({
        institutionId: trimOptional(64),
        year: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(2000).max(2100),
        ),
        weekNumber: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(1).max(53, 'Nomor minggu 1–53'),
        ),
        reportDate: dateStr,
        entries: z.array(leptoWeeklyEntrySchema).max(200).default([]),
        isNil: z.boolean().default(false),
        riskNote: trimOptional(1000),
        submitMode: z.enum(['DRAFT', 'SUBMIT']).default('SUBMIT'),
    })
    .superRefine((data, ctx) => {
        if (!data.isNil && data.entries.length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['entries'],
                message:
                    'Isi minimal satu baris kasus, atau tandai NIHIL bila tidak ada kasus.',
            });
        }
        if (!data.isNil) {
            const missingRisk = data.entries.some(
                (e) => !e.riskCondition || e.riskCondition.trim().length === 0,
            );
            if (missingRisk) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['entries'],
                    message:
                        'Kolom kondisi rentan/faktor risiko wajib diisi untuk setiap baris.',
                });
            }
        }
    });

export type LeptoWeeklyMonitoringInput = z.infer<
    typeof leptoWeeklyMonitoringSchema
>;
