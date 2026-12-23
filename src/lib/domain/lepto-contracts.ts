import { z } from 'zod';
import { normalizeRtRw, todayJakartaIso } from './form-contracts';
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
import { revisedDomicileSchema } from './revised-domicile-contracts';

const trimOptional = (max: number) =>
    z
        .string()
        .trim()
        .max(max, `Maksimal ${max} karakter`)
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined));

const yaNo = z.enum(['YA', 'TIDAK']).optional();

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INDONESIA_PHONE_RE = /^(\+?62|0|8)[0-9]{7,14}$/;
const NIK_RE = /^\d{16}$/;

function isValidCalendarIsoDate(value: string): boolean {
    if (!ISO_DATE_RE.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    );
}

const dateStr = z
    .string()
    .trim()
    .max(30, 'Maksimal 30 karakter')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
        (v) => !v || isValidCalendarIsoDate(v),
        'Format tanggal harus YYYY-MM-DD',
    );

const pastOrTodayOptionalDate = (label: string) =>
    z
        .string()
        .trim()
        .max(30, 'Maksimal 30 karakter')
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined))
        .refine(
            (v) => !v || isValidCalendarIsoDate(v),
            `${label} tidak valid (gunakan YYYY-MM-DD)`,
        )
        .refine(
            (v) => !v || v <= todayJakartaIso(),
            `${label} tidak boleh di masa depan`,
        );

const pastOrTodayRequiredDate = (label: string) =>
    z
        .string()
        .trim()
        .min(1, `${label} wajib diisi`)
        .refine(isValidCalendarIsoDate, 'Format tanggal harus YYYY-MM-DD')
        .refine(
            (v) => v <= todayJakartaIso(),
            `${label} tidak boleh di masa depan`,
        );

const requiredDateStr = (message: string) =>
    z
        .string()
        .trim()
        .min(1, message)
        .refine(isValidCalendarIsoDate, 'Format tanggal harus YYYY-MM-DD');

const optionalPhone = z
    .string()
    .trim()
    .optional()
    .transform((v) => {
        if (!v) return undefined;
        const cleaned = v.replace(/[\s\-()]/g, '');
        return cleaned.length > 0 ? cleaned : undefined;
    })
    .refine(
        (v) => !v || INDONESIA_PHONE_RE.test(v),
        'Nomor HP tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 81234567890)',
    );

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

const leptoReportBaseSchema = z.object({
    submitMode: z.enum(['DRAFT', 'SUBMIT']).default('SUBMIT'),
    medicalRecordNumber: trimOptional(64),
    patientName: z
        .string()
        .trim()
        .min(3, 'Nama minimal 3 karakter')
        .max(150, 'Nama maksimal 150 karakter'),
    patientNik: z
        .string()
        .optional()
        .transform((v) => {
            const cleaned = (v ?? '').trim().replace(/[\s_-]/g, '');
            return cleaned === '' ? undefined : cleaned;
        })
        .refine(
            (v) => v === undefined || NIK_RE.test(v),
            'NIK harus 16 digit angka (atau kosongkan bila belum ada)',
        ),
    patientBirthDate: pastOrTodayOptionalDate('Tanggal lahir'),
    patientAge: z.preprocess(
        (v) =>
            v === '' || v === undefined || v === null || Number.isNaN(v)
                ? undefined
                : Number(v),
        z
            .number({ error: 'Umur harus berupa angka' })
            .int('Umur harus bilangan bulat')
            .min(0, 'Umur minimal 0')
            .max(130, 'Umur maksimal 130')
            .optional(),
    ),
    patientAgeMonths: z.preprocess(
        (v) =>
            v === '' || v === undefined || v === null || Number.isNaN(v)
                ? undefined
                : Number(v),
        z.number().int().min(0).max(11).optional(),
    ),
    patientGender: z.enum(['L', 'P'], {
        error: 'Jenis kelamin wajib dipilih',
    }),
    parentOrKKName: trimOptional(150),
    phone: optionalPhone,
    patientAddress: z
        .string()
        .trim()
        .min(5, 'Alamat minimal 5 karakter')
        .max(400, 'Alamat maksimal 400 karakter'),
    occupation: z.enum(LEPTO_OCCUPATIONS).optional(),
    occupationOther: trimOptional(120),
    workAddress: trimOptional(300),
    relativeName: trimOptional(150),
    relativeAddress: trimOptional(300),
    relativePhone: optionalPhone,
    provinsi: z
        .string()
        .trim()
        .min(2, 'Provinsi wajib diisi')
        .max(100, 'Maksimal 100 karakter'),
    kota: z
        .string()
        .trim()
        .min(2, 'Kota wajib diisi')
        .max(100, 'Maksimal 100 karakter'),
    kecamatan: z
        .string()
        .trim()
        .min(2, 'Kecamatan wajib diisi')
        .max(100, 'Maksimal 100 karakter'),
    kelurahan: z
        .string()
        .trim()
        .min(2, 'Kelurahan wajib diisi')
        .max(120, 'Maksimal 120 karakter'),
    rt: z
        .string()
        .trim()
        .max(32)
        .optional()
        .transform((v) => normalizeRtRw(v)),
    rw: z
        .string()
        .trim()
        .max(32)
        .optional()
        .transform((v) => normalizeRtRw(v)),
    latitude: z.preprocess(
        (v) => {
            if (v === '' || v === undefined || v === null) return undefined;
            const normalized =
                typeof v === 'string' ? v.trim().replace(',', '.') : v;
            return normalized === '' ? undefined : Number(normalized);
        },
        z.number().min(-90).max(90).optional(),
    ),
    longitude: z.preprocess(
        (v) => {
            if (v === '' || v === undefined || v === null) return undefined;
            const normalized =
                typeof v === 'string' ? v.trim().replace(',', '.') : v;
            return normalized === '' ? undefined : Number(normalized);
        },
        z.number().min(-180).max(180).optional(),
    ),
    onsetDate: pastOrTodayRequiredDate('Tanggal mulai sakit (demam)'),
    admissionDate: pastOrTodayOptionalDate('Tanggal masuk RS'),
    wardName: trimOptional(120),
    hospitalHistory: z.array(leptoHospitalHistorySchema).max(50).default([]),
    outcome: z.enum(LEPTO_OUTCOMES).default('MASIH_DIRAWAT'),
    outcomeDate: pastOrTodayOptionalDate('Tanggal keadaan penderita'),
    medicationDate: pastOrTodayOptionalDate('Tanggal pemberian obat'),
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
    sourceInstitutionId: z
        .string()
        .trim()
        .max(64, 'Maksimal 64 karakter')
        .optional()
        .transform((v) =>
            v && v.length > 0 && v !== 'none' && v !== 'MANUAL' ? v : undefined,
        ),
    sourceFacilityName: trimOptional(200),
});

function refineLeptoReport(
    data: z.infer<typeof leptoReportBaseSchema>,
    ctx: z.RefinementCtx,
    opts: { requireBirthDate: boolean },
) {
    if (opts.requireBirthDate && !data.patientBirthDate) {
        ctx.addIssue({
            code: 'custom',
            path: ['patientBirthDate'],
            message: 'Tanggal lahir wajib diisi',
        });
    } else if (
        !opts.requireBirthDate &&
        !data.patientBirthDate &&
        data.patientAge === undefined
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['patientBirthDate'],
            message: 'Tanggal lahir wajib diisi',
        });
    }

    if (
        data.patientBirthDate &&
        data.onsetDate &&
        data.patientBirthDate > data.onsetDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['patientBirthDate'],
            message: 'Tanggal lahir tidak boleh setelah tanggal mulai sakit',
        });
    }
    if (
        data.patientBirthDate &&
        data.admissionDate &&
        data.patientBirthDate > data.admissionDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['patientBirthDate'],
            message: 'Tanggal lahir tidak boleh setelah tanggal masuk RS',
        });
    }
    if (
        data.admissionDate &&
        data.onsetDate &&
        data.admissionDate < data.onsetDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['admissionDate'],
            message: 'Tanggal masuk RS tidak boleh sebelum tanggal mulai sakit',
        });
    }
    if (
        data.outcomeDate &&
        data.onsetDate &&
        data.outcomeDate < data.onsetDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['outcomeDate'],
            message:
                'Tanggal keadaan penderita tidak boleh sebelum tanggal mulai sakit',
        });
    }
    if (
        data.outcomeDate &&
        data.admissionDate &&
        data.outcomeDate < data.admissionDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['outcomeDate'],
            message:
                'Tanggal keadaan penderita tidak boleh sebelum tanggal masuk RS',
        });
    }
    if (
        data.medicationDate &&
        data.onsetDate &&
        data.medicationDate < data.onsetDate
    ) {
        ctx.addIssue({
            code: 'custom',
            path: ['medicationDate'],
            message:
                'Tanggal pemberian obat tidak boleh sebelum tanggal mulai sakit',
        });
    }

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
}

export const createLeptoReportSchema = leptoReportBaseSchema.superRefine(
    (data, ctx) => refineLeptoReport(data, ctx, { requireBirthDate: true }),
);

export const updateLeptoReportSchema = leptoReportBaseSchema.superRefine(
    (data, ctx) => refineLeptoReport(data, ctx, { requireBirthDate: false }),
);

export type CreateLeptoReportInput = z.infer<typeof createLeptoReportSchema>;
export type LeptoReportFormValues = z.input<typeof createLeptoReportSchema>;

export const rejectLeptoSchema = z.object({
    id: z.string().trim().min(1),
    reason: z
        .string()
        .trim()
        .min(5, 'Alasan penolakan minimal 5 karakter')
        .max(500),
    category: z
        .enum(['OUT_OF_AREA', 'WRONG_DATA', 'OTHER'])
        .default('OUT_OF_AREA'),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const reassignLeptoSchema = z.object({
    id: z.string().trim().min(1),
    puskesmasId: z.string().trim().min(1, 'Pilih Puskesmas tujuan'),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const disposeCrossBorderLeptoSchema = z.object({
    id: z.string().trim().min(1),
    notes: z
        .string()
        .trim()
        .min(3, 'Catatan disposisi minimal 3 karakter')
        .max(500),
    targetCity: trimOptional(100),
    revisedDomicile: revisedDomicileSchema.optional(),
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

export const sendLeptoManualNotifySchema = z
    .object({
        leptoReportId: z.uuid(),
        target: z.enum([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'DINKES',
            'DINKES_LINSEK',
            'PUSKESMAS_AND_DINKES',
            'FASKES',
            'PATIENT',
            'CUSTOM_PHONE',
        ]),
        puskesmasOfficerId: z.uuid().optional(),
        customPhone: z.string().trim().max(30).optional(),
        patientPhoneChoice: z.enum(['PRIMARY', 'SECONDARY']).optional(),
        message: z.string().trim().max(2000).optional(),
        sendInApp: z.boolean().default(true),
        sendWhatsApp: z.boolean().default(true),
    })
    .superRefine((data, ctx) => {
        if (data.target === 'CUSTOM_PHONE') {
            const raw = (data.customPhone ?? '').trim().replace(/[\s\-()]/g, '');
            if (!raw || !INDONESIA_PHONE_RE.test(raw)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['customPhone'],
                    message:
                        'Masukkan nomor WhatsApp tujuan yang valid (contoh: 0812xxxx atau 62812xxxx)',
                });
            }
        }
        const isDirect =
            data.target === 'PATIENT' || data.target === 'CUSTOM_PHONE';
        if (!isDirect && !data.sendInApp && !data.sendWhatsApp) {
            ctx.addIssue({
                code: 'custom',
                path: ['sendWhatsApp'],
                message: 'Pilih minimal satu kanal (In-App atau WhatsApp).',
            });
        }
    });
