import { z } from 'zod';
import {
    GHPR_ANIMAL_CONDITIONS,
    GHPR_ANIMAL_OWNERSHIPS,
    GHPR_ANIMAL_TYPES,
    GHPR_EXPOSURE_CATEGORIES,
    GHPR_OBSERVATION_RESULTS,
    GHPR_PATIENT_OUTCOMES,
    GHPR_VAR_REGIMENS,
} from './ghpr-labels';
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

export const createGhprReportSchema = z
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
        patientOccupation: trimOptional(100),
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
        incidentSameAsDomicile: z.boolean().default(false),
        incidentAddress: trimOptional(400),
        incidentKelurahan: trimOptional(120),
        incidentKecamatan: trimOptional(100),
        incidentKota: trimOptional(100),
        treatmentDate: trimOptional(30),
        incidentAt: z
            .string()
            .trim()
            .min(1, 'Tanggal dan jam kejadian wajib diisi'),
        chronology: trimOptional(2000),
        hasProvocation: z.boolean().default(false),
        animalType: z.enum(GHPR_ANIMAL_TYPES, {
            error: 'Jenis hewan penggigit wajib dipilih',
        }),
        animalTypeOther: trimOptional(80),
        animalOwnership: z.enum(GHPR_ANIMAL_OWNERSHIPS, {
            error: 'Status kepemilikan hewan wajib dipilih',
        }),
        animalConditionAtIncident: z
            .enum(GHPR_ANIMAL_CONDITIONS)
            .optional()
            .default('HIDUP_SEHAT'),
        animalVaccinatedLastYear: z
            .enum(['YA', 'TIDAK', 'TIDAK_DIKETAHUI'])
            .default('TIDAK'),
        exposureCategory: z.enum(GHPR_EXPOSURE_CATEGORIES, {
            error: 'Kategori pajanan wajib dipilih',
        }),
        isHighRiskWound: z.boolean().default(false),
        woundBodyAreas: z.array(z.string().trim()).default([]),
        woundAreaSpecific: trimOptional(300),
        woundType: trimOptional(150),
        deferralAnimalHealthyOwned: z.boolean().default(false),
        deferralObservable14d: z.boolean().default(false),
        prepStatus: z.enum(['BELUM_PERNAH', 'PERNAH']).default('BELUM_PERNAH'),
        pepStatus: z
            .enum(['BELUM_PERNAH', 'PERNAH_LENGKAP', 'PERNAH_2_DOSIS'])
            .default('BELUM_PERNAH'),
        previousExposureInterval: z
            .enum(['LESS_THAN_3M', 'BETWEEN_3M_12M', 'MORE_THAN_12M'])
            .optional(),
        woundWashTiming: z
            .enum(['LE_12H', 'GT_12H', 'NOT_WASHED'])
            .default('LE_12H'),
        woundWashWithSoap15m: z.boolean().default(true),
        woundAntisepticGiven: z.boolean().default(true),
        varGiven: z.boolean().default(false),
        varActionType: z.enum(['VAR', 'BOOSTER']).optional(),
        varInitialDay: z.preprocess(
            (v) =>
                v === '' || v === undefined || v === null
                    ? undefined
                    : Number(v),
            z.number().int().min(0).max(28).optional(),
        ),
        varRegimen: z.enum(GHPR_VAR_REGIMENS).default('ZAGREB_211'),
        varRoute: z.enum(['IM', 'ID']).optional(),
        varDay0Date: trimOptional(30),
        varDay0Brand: trimOptional(100),
        varDay0Batch: trimOptional(100),
        varStockSourceInstitutionId: z.uuid().optional().nullable(),
        sarGiven: z.boolean().default(false),
        sarType: z.enum(['HETEROLOG_KUDA', 'HOMOLOG_HRIG']).optional(),
        sarDate: trimOptional(30),
        sarDose: trimOptional(80),
        sarSkinTestResult: z
            .enum(['NEGATIF', 'POSITIF', 'TIDAK_DILAKUKAN'])
            .optional(),
        rabiesCenterInstitutionId: z.uuid().optional(),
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
            if (
                data.phonePrimary &&
                data.phoneSecondary &&
                data.phonePrimary.replace(/^0/, '62') ===
                    data.phoneSecondary.replace(/^0/, '62')
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['phoneSecondary'],
                    message:
                        'No. HP 2 harus berbeda dengan No. HP 1 (kontak keluarga/cadangan)',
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
        }
        if (data.animalType === 'LAINNYA' && !data.animalTypeOther) {
            ctx.addIssue({
                code: 'custom',
                path: ['animalTypeOther'],
                message: 'Sebutkan jenis hewan penggigit',
            });
        }
        if (
            !data.incidentSameAsDomicile &&
            data.submitMode === 'SUBMIT' &&
            !data.incidentAddress
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['incidentAddress'],
                message:
                    'Isi Alamat Kejadian atau centang Sama dengan Alamat Domisili',
            });
        }
    });

export type CreateGhprReportInput = z.infer<typeof createGhprReportSchema>;

export const rejectGhprSchema = z.object({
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

export const reassignGhprSchema = z.object({
    id: z.uuid(),
    puskesmasId: z.uuid('Pilih Puskesmas tujuan'),
    rabiesCenterInstitutionId: z.uuid().optional(),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export const disposeCrossBorderGhprSchema = z.object({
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

export const initiateGhprVarScheduleSchema = z.object({
    reportId: z.uuid(),
    varActionType: z.enum(['VAR', 'BOOSTER']).default('VAR'),
    varRegimen: z
        .enum(GHPR_VAR_REGIMENS)
        .refine((v) => v !== 'NONE', 'Pilih regimen VAR yang valid'),
    day0Date: z.string().trim().min(1, 'Tanggal mulai H-0 wajib diisi'),
    route: z.enum(['IM', 'ID']).default('IM'),
});

export const recordGhprDoseSchema = z
    .object({
        reportId: z.uuid(),
        doseId: z.uuid(),
        administeredAt: z
            .string()
            .trim()
            .min(1, 'Tanggal pemberian wajib diisi'),
        administeredByName: z
            .string()
            .trim()
            .min(2, 'Nama petugas pemberi vaksin wajib diisi')
            .max(120),
        vaccineBrand: trimOptional(100),
        batchNumber: trimOptional(100),
        route: z.enum(['IM', 'ID']).default('IM'),
        notes: trimOptional(300),
        facilityMode: z
            .enum(['SELF', 'REGISTERED', 'EXTERNAL'])
            .default('SELF'),
        administeredInstitutionId: z.uuid().optional(),
        administeredFacilityName: trimOptional(160),
        stockSourceInstitutionId: z.uuid().optional(),
    })
    .superRefine((data, ctx) => {
        if (
            data.facilityMode === 'REGISTERED' &&
            !data.administeredInstitutionId
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['administeredInstitutionId'],
                message: 'Pilih faskes pemberi VAR dari daftar',
            });
        }
        if (
            data.facilityMode === 'EXTERNAL' &&
            !data.administeredFacilityName
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['administeredFacilityName'],
                message: 'Ketik nama faskes luar pemberi VAR',
            });
        }
    });

export const stopVarHealthyHprSchema = z.object({
    reportId: z.uuid(),
    disnakOfficerName: trimOptional(120),
    notes: z
        .string()
        .trim()
        .min(5, 'Catat keterangan hasil observasi 14 hari')
        .max(500),
});

export const updateGhprObservationSchema = z.object({
    reportId: z.uuid(),
    observationResult: z.enum(GHPR_OBSERVATION_RESULTS),
    observationNotes: trimOptional(500),
    disnakOfficerName: trimOptional(120),
    labSpecimenTested: z.boolean().default(false),
    labSpecimenResult: z.enum(['PENDING', 'POSITIVE', 'NEGATIVE']).optional(),
    patientOutcome: z.enum(GHPR_PATIENT_OUTCOMES),
    outcomeNotes: trimOptional(500),
});

export const completeGhprAnimalMonitoringSchema = z
    .object({
        reportId: z.uuid('ID laporan tidak valid'),
        observationResult: z.enum([
            'OBSERVING',
            'HEALTHY_14D',
            'RABIES_SYMPTOMS',
            'DIED',
            'ESCAPED_LOST',
        ]),
        observationNotes: z
            .string()
            .trim()
            .max(1000, 'Keterangan maksimal 1000 karakter'),
        disnakOfficerName: trimOptional(120),
        labSpecimenTested: z.boolean().default(false),
        labSpecimenResult: z
            .enum(['PENDING', 'POSITIVE', 'NEGATIVE'])
            .optional(),
    })
    .superRefine((data, ctx) => {
        if (data.observationNotes.length < 5) {
            ctx.addIssue({
                code: 'custom',
                path: ['observationNotes'],
                message:
                    'Catat keterangan tindak lanjut pemantauan hewan minimal 5 karakter.',
            });
        }
    });
export type CompleteGhprAnimalMonitoringInput = z.infer<
    typeof completeGhprAnimalMonitoringSchema
>;

export const verifyGhprSchema = z.object({
    id: z.uuid(),
    decision: z.enum(['VERIFY', 'CLOSE', 'REJECT']),
    notes: trimOptional(500),
});

export const updateGhprRabiesCenterSchema = z.object({
    id: z.uuid(),
    rabiesCenterInstitutionId: z.uuid().nullable().optional(),
    notes: trimOptional(300),
});

export const updateGhprReportSchema = createGhprReportSchema;

export const sendGhprManualNotifySchema = z
    .object({
        ghprReportId: z.uuid(),
        target: z.enum([
            'ROLE_MATRIX',
            'PUSKESMAS',
            'RABIES_CENTER',
            'DINKES',
            'DINKES_LINSEK',
            'DKPPP',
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
