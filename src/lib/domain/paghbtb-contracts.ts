import { z } from 'zod';
import {
    PAGHBTB_AGENT_CATEGORIES,
    PAGHBTB_AGENT_TYPES,
    PAGHBTB_ANTIVENOM_TYPES,
    PAGHBTB_CARE_PLANS,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_EXPOSURE_MECHANISMS,
    PAGHBTB_OUTCOMES,
} from './paghbtb-labels';
import { revisedDomicileSchema } from './revised-domicile-contracts';

const trimOptional = (max: number) =>
    z
        .string()
        .trim()
        .max(max, `Maksimal ${max} karakter`)
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined));

const PHONE_RE = /^(?:\+?62|0)8\d{7,12}$/;

function isValidIndonesianPhone(raw: string): boolean {
    const cleaned = raw.replace(/[\s\-()]/g, '');
    return PHONE_RE.test(cleaned);
}

function normalizePhoneCompare(raw: string): string {
    const cleaned = raw.replace(/[\s\-()]/g, '');
    if (cleaned.startsWith('+62')) return `62${cleaned.slice(3)}`;
    if (cleaned.startsWith('0')) return `62${cleaned.slice(1)}`;
    return cleaned;
}

function parseWibDateTime(raw: string): Date {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
        return new Date(`${trimmed}+07:00`);
    }
    return new Date(trimmed);
}

export const createPaghbtbReportSchema = z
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
        patientBirthPlace: trimOptional(100),
        patientBirthDate: trimOptional(20),
        patientAge: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(0).max(130).optional(),
        ),
        patientGender: z.enum(['L', 'P'], {
            error: 'Jenis kelamin wajib dipilih',
        }),
        phonePrimary: z
            .string()
            .trim()
            .optional()
            .transform((v) => (v ? v.replace(/[\s\-()]/g, '') : undefined)),
        phoneSecondary: z
            .string()
            .trim()
            .optional()
            .transform((v) => (v ? v.replace(/[\s\-()]/g, '') : undefined)),
        patientAddress: trimOptional(400),
        patientOccupation: trimOptional(120),
        provinsi: trimOptional(100),
        kota: trimOptional(100),
        kecamatan: trimOptional(100),
        kelurahan: trimOptional(120),
        rt: trimOptional(32),
        rw: trimOptional(32),
        latitude: z.preprocess(
            (v) => {
                if (v === '' || v === undefined || v === null) return undefined;
                const normalized =
                    typeof v === 'string' ? v.trim().replace(',', '.') : v;
                return normalized === '' ? undefined : Number(normalized);
            },
            z
                .number({ error: 'Latitude harus berupa angka' })
                .min(-90, 'Latitude harus di antara -90 dan 90')
                .max(90, 'Latitude harus di antara -90 dan 90')
                .optional(),
        ),
        longitude: z.preprocess(
            (v) => {
                if (v === '' || v === undefined || v === null) return undefined;
                const normalized =
                    typeof v === 'string' ? v.trim().replace(',', '.') : v;
                return normalized === '' ? undefined : Number(normalized);
            },
            z
                .number({ error: 'Longitude harus berupa angka' })
                .min(-180, 'Longitude harus di antara -180 dan 180')
                .max(180, 'Longitude harus di antara -180 dan 180')
                .optional(),
        ),
        treatmentDate: trimOptional(30),
        incidentAt: z
            .string()
            .trim()
            .min(1, 'Tanggal dan jam kejadian wajib diisi'),
        incidentSameAsDomicile: z.boolean().default(true),
        incidentAddress: trimOptional(400),
        incidentKelurahan: trimOptional(120),
        incidentKecamatan: trimOptional(100),
        incidentKota: trimOptional(100),
        agentCategory: z
            .enum(PAGHBTB_AGENT_CATEGORIES)
            .default('HEWAN_BERBISA'),
        agentType: z.enum(PAGHBTB_AGENT_TYPES, {
            error: 'Jenis hewan berbisa / tumbuhan beracun wajib dipilih',
        }),
        agentDetail: trimOptional(150),
        chronology: trimOptional(2000),
        activityAtIncident: trimOptional(200),
        exposureMechanism: z
            .enum(PAGHBTB_EXPOSURE_MECHANISMS)
            .default('GIGITAN'),
        biteCount: z.coerce
            .number({ error: 'Jumlah gigitan/sengatan harus berupa angka' })
            .int('Harus bilangan bulat')
            .min(1, 'Minimal 1 kali gigitan/sengatan/paparan')
            .max(100)
            .default(1),
        affectedBodyAreas: z.array(z.string().trim()).default([]),
        affectedBodyDetail: trimOptional(300),
        envenomationGrade: z.enum(PAGHBTB_ENVENOMATION_GRADES).default('LOKAL'),
        symptomTags: z.array(z.string().trim()).default([]),
        firstAidTags: z.array(z.string().trim()).default([]),
        igdInitialTreatment: trimOptional(2000),
        carePlan: z.enum(PAGHBTB_CARE_PLANS).default('RAWAT_JALAN'),
        dpjpName: trimOptional(120),
        dpjpFollowUpTreatment: trimOptional(2000),
        antivenomGiven: z.boolean().default(false),
        antivenomType: z.enum(PAGHBTB_ANTIVENOM_TYPES).optional(),
        antivenomVialCount: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(1).max(100).optional(),
        ),
        antivenomAdministeredAt: trimOptional(30),
        antivenomBrand: trimOptional(120),
        antivenomBatch: trimOptional(100),
        antivenomRoute: z.enum(['IV_DRIP', 'IV_BOLUS', 'IM']).optional(),
        antivenomRepeatGiven: z.boolean().default(false),
        antivenomTotalVials: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(1).max(100).optional(),
        ),
        antivenomAdverseReaction: z.boolean().default(false),
        antivenomAdverseNotes: trimOptional(500),
        patientOutcome: z.enum(PAGHBTB_OUTCOMES).default('MASIH_DIRAWAT'),
        dischargeDate: trimOptional(30),
        outcomeNotes: trimOptional(500),
        sourceType: z.enum(['RS', 'PUSKESMAS_POLI', 'DINKES']).optional(),
        sourceInstitutionId: z.uuid().optional(),
        sourceFacilityName: trimOptional(160),
    })
    .superRefine((data, ctx) => {
        if (data.treatmentDate) {
            const parsedTx = new Date(data.treatmentDate);
            const todayJakarta = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Jakarta',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(new Date());
            if (
                Number.isNaN(parsedTx.getTime()) ||
                data.treatmentDate.slice(0, 10) > todayJakarta
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['treatmentDate'],
                    message: 'Tanggal berobat tidak boleh di masa depan',
                });
            }
        }
        const parsedIncident = parseWibDateTime(data.incidentAt);
        if (Number.isNaN(parsedIncident.getTime())) {
            ctx.addIssue({
                code: 'custom',
                path: ['incidentAt'],
                message: 'Tanggal dan jam kejadian tidak valid',
            });
        } else if (parsedIncident.getTime() > Date.now() + 5 * 60_000) {
            ctx.addIssue({
                code: 'custom',
                path: ['incidentAt'],
                message: 'Tanggal dan jam kejadian tidak boleh di masa depan',
            });
        }
        if (data.dischargeDate) {
            const parsedDischarge = new Date(data.dischargeDate);
            if (Number.isNaN(parsedDischarge.getTime())) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['dischargeDate'],
                    message: 'Tanggal pulang/keluar tidak valid',
                });
            } else if (
                !Number.isNaN(parsedIncident.getTime()) &&
                data.dischargeDate.slice(0, 10) < data.incidentAt.slice(0, 10)
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['dischargeDate'],
                    message:
                        'Tanggal pulang/keluar tidak boleh lebih awal dari tanggal kejadian',
                });
            }
        }
        if (data.patientBirthDate) {
            const parsedDob = new Date(data.patientBirthDate);
            const todayJakarta = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Jakarta',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(new Date());
            if (
                Number.isNaN(parsedDob.getTime()) ||
                data.patientBirthDate.slice(0, 10) > todayJakarta
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['patientBirthDate'],
                    message: 'Tanggal lahir tidak boleh di masa depan',
                });
            }
        }
        if (data.phonePrimary && !isValidIndonesianPhone(data.phonePrimary)) {
            ctx.addIssue({
                code: 'custom',
                path: ['phonePrimary'],
                message:
                    'Format No. HP 1 tidak valid (contoh: 0812xxxx atau 62812xxxx)',
            });
        }
        if (
            data.phoneSecondary &&
            !isValidIndonesianPhone(data.phoneSecondary)
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['phoneSecondary'],
                message:
                    'Format No. HP 2 tidak valid (contoh: 0813xxxx atau 62813xxxx)',
            });
        }
        if (data.submitMode === 'SUBMIT') {
            if (!data.phonePrimary) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['phonePrimary'],
                    message: 'No. HP 1 (Pasien / Utama) wajib diisi',
                });
            }
            if (!data.phoneSecondary) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['phoneSecondary'],
                    message:
                        'No. HP 2 (Keluarga / Cadangan) wajib diisi sesuai formulir Kemenkes (minimal 2 nomor HP)',
                });
            }
            if (
                data.phonePrimary &&
                data.phoneSecondary &&
                normalizePhoneCompare(data.phonePrimary) ===
                    normalizePhoneCompare(data.phoneSecondary)
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['phoneSecondary'],
                    message:
                        'No. HP 2 harus berbeda dengan No. HP 1 (minimal 2 nomor berbeda)',
                });
            }
            if (!data.patientAddress) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['patientAddress'],
                    message:
                        'Alamat domisili wajib diisi saat mengirim laporan',
                });
            }
            if (!data.provinsi) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['provinsi'],
                    message: 'Provinsi domisili wajib dipilih',
                });
            }
            if (!data.kota) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['kota'],
                    message: 'Kota/Kabupaten domisili wajib dipilih',
                });
            }
            if (!data.kecamatan) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['kecamatan'],
                    message: 'Kecamatan domisili wajib diisi',
                });
            }
            if (!data.kelurahan) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['kelurahan'],
                    message: 'Kelurahan/Desa domisili wajib diisi',
                });
            }
            if (!data.patientBirthDate && data.patientAge === undefined) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['patientBirthDate'],
                    message: 'Tanggal lahir atau umur pasien wajib diisi',
                });
            }
            if (!data.incidentSameAsDomicile && !data.incidentAddress) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['incidentAddress'],
                    message:
                        'Isi Alamat Kejadian atau centang Sama dengan Alamat Domisili',
                });
            }
        }
        if (data.antivenomGiven) {
            if (!data.antivenomType) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomType'],
                    message: 'Pilih jenis Anti Venom yang diberikan',
                });
            }
            if (data.submitMode === 'SUBMIT' && !data.antivenomVialCount) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomVialCount'],
                    message: 'Isi jumlah vial dosis awal Anti Venom (min. 1)',
                });
            }
            if (
                data.antivenomVialCount !== undefined &&
                data.antivenomTotalVials !== undefined &&
                data.antivenomTotalVials < data.antivenomVialCount
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomTotalVials'],
                    message:
                        'Total vial tidak boleh kurang dari jumlah vial awal',
                });
            }
            if (
                data.antivenomAdverseReaction &&
                (!data.antivenomAdverseNotes ||
                    data.antivenomAdverseNotes.length < 3)
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomAdverseNotes'],
                    message: 'Jelaskan gejala reaksi alergi / KIPI Anti Venom',
                });
            }
        }
    });

export type CreatePaghbtbReportInput = z.infer<
    typeof createPaghbtbReportSchema
>;

export const updatePaghbtbReportSchema = createPaghbtbReportSchema;

export const updatePaghbtbClinicalSchema = z
    .object({
        reportId: z.uuid(),
        envenomationGrade: z.enum(PAGHBTB_ENVENOMATION_GRADES),
        symptomTags: z.array(z.string().trim()).default([]),
        igdInitialTreatment: trimOptional(2000),
        carePlan: z.enum(PAGHBTB_CARE_PLANS),
        dpjpName: trimOptional(120),
        dpjpFollowUpTreatment: trimOptional(2000),
        antivenomGiven: z.boolean(),
        antivenomType: z.enum(PAGHBTB_ANTIVENOM_TYPES).optional(),
        antivenomVialCount: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(1).max(100).optional(),
        ),
        antivenomAdministeredAt: trimOptional(30),
        antivenomBrand: trimOptional(120),
        antivenomBatch: trimOptional(100),
        antivenomRoute: z.enum(['IV_DRIP', 'IV_BOLUS', 'IM']).optional(),
        antivenomRepeatGiven: z.boolean().default(false),
        antivenomTotalVials: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(1).max(100).optional(),
        ),
        antivenomAdverseReaction: z.boolean().default(false),
        antivenomAdverseNotes: trimOptional(500),
        patientOutcome: z.enum(PAGHBTB_OUTCOMES),
        dischargeDate: trimOptional(30),
        outcomeNotes: trimOptional(500),
    })
    .superRefine((data, ctx) => {
        if (data.dischargeDate) {
            const parsedDischarge = new Date(data.dischargeDate);
            if (Number.isNaN(parsedDischarge.getTime())) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['dischargeDate'],
                    message: 'Tanggal pulang/keluar tidak valid',
                });
            }
        }
        if (data.antivenomGiven) {
            if (!data.antivenomType) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomType'],
                    message: 'Pilih jenis Anti Venom yang diberikan',
                });
            }
            if (!data.antivenomVialCount) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomVialCount'],
                    message: 'Isi jumlah vial dosis awal Anti Venom (min. 1)',
                });
            }
            if (
                data.antivenomVialCount !== undefined &&
                data.antivenomTotalVials !== undefined &&
                data.antivenomTotalVials < data.antivenomVialCount
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomTotalVials'],
                    message:
                        'Total vial tidak boleh kurang dari jumlah vial awal',
                });
            }
            if (
                data.antivenomAdverseReaction &&
                (!data.antivenomAdverseNotes ||
                    data.antivenomAdverseNotes.length < 3)
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['antivenomAdverseNotes'],
                    message: 'Jelaskan gejala reaksi alergi / KIPI Anti Venom',
                });
            }
        }
    });

export const rejectPaghbtbSchema = z.object({
    id: z.uuid(),
    reason: z
        .string()
        .trim()
        .min(5, 'Alasan penolakan wajib diisi minimal 5 karakter')
        .max(500),
    category: z
        .enum(['OUT_OF_AREA', 'WRONG_DATA', 'OTHER'])
        .default('OUT_OF_AREA'),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const reassignPaghbtbSchema = z.object({
    id: z.uuid(),
    puskesmasId: z.uuid('Pilih Puskesmas tujuan'),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const disposeCrossBorderPaghbtbSchema = z.object({
    id: z.uuid(),
    notes: z
        .string()
        .trim()
        .min(
            5,
            'Catatan disposisi lintas wilayah wajib diisi minimal 5 karakter',
        )
        .max(500),
    targetCity: trimOptional(100),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const verifyPaghbtbSchema = z.object({
    id: z.uuid(),
    decision: z.enum(['VERIFY', 'CLOSE', 'REJECT']),
    notes: trimOptional(500),
});

export const sendPaghbtbManualNotifySchema = z
    .object({
        paghbtbReportId: z.uuid(),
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
            const raw = data.customPhone?.trim() ?? '';
            if (!raw || !isValidIndonesianPhone(raw)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['customPhone'],
                    message:
                        'Masukkan nomor WhatsApp tujuan yang valid (contoh: 0812xxxx atau 62812xxxx)',
                });
            }
        }
    });
