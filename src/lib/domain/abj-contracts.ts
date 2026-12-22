import { z } from 'zod';
import { CONTAINER_TYPE_KEYS } from '../abj-calculator';
import { isNonResidentialCategory } from './abj-labels';
import {
    normalizeRtRw,
    toDateIsoJakarta,
    todayJakartaIso,
} from './form-contracts';

const intField = (min: number, max: number, label: string) =>
    z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined
                ? 0
                : typeof v === 'number'
                  ? v
                  : Number(v),
        z
            .number({ error: `${label} harus berupa angka` })
            .int(`${label} harus bilangan bulat`)
            .min(min, `${label} minimal ${min}`)
            .max(max, `${label} maksimal ${max}`),
    );

const optionalNumberField = (min: number, max: number, label: string) =>
    z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined
                ? undefined
                : typeof v === 'number'
                  ? v
                  : Number(v),
        z
            .number({ error: `${label} harus berupa angka` })
            .min(min, `${label} minimal ${min}`)
            .max(max, `${label} maksimal ${max}`)
            .optional(),
    );

export const containerTypeSchema = z.enum(
    CONTAINER_TYPE_KEYS as [
        (typeof CONTAINER_TYPE_KEYS)[number],
        ...(typeof CONTAINER_TYPE_KEYS)[number][],
    ],
);

export const abjCategorySchema = z.enum([
    'PJB_RUTIN',
    'G1R1J',
    'TTU',
    'PT',
    'TPP',
    'SURVEI_KHUSUS',
]);

export const abjInputModeSchema = z.enum(['REKAP', 'DETAIL']);

export const abjBuildingTypeSchema = z.enum([
    'RUMAH',
    'SEKOLAH',
    'TEMPAT_IBADAH',
    'PASAR',
    'KANTOR',
    'FASYANKES',
    'HOTEL_PENGINAPAN',
    'TERMINAL_STASIUN',
    'PERUSAHAAN_PT',
    'PABRIK_INDUSTRI',
    'GUDANG_WORKSHOP',
    'RESTORAN_RM',
    'DEPOT_AIR',
    'KANTIN_TPP',
    'KATERING_TPP',
    'TTU_LAINNYA',
]);

export const premiseContainerDetailSchema = z
    .object({
        type: containerTypeSchema,
        location: z.enum(['IN', 'OUT']),
        inspected: intField(0, 500, 'Jumlah kontainer diperiksa'),
        positive: intField(0, 500, 'Jumlah kontainer positif'),
    })
    .refine((d) => d.positive <= d.inspected, {
        message: 'Kontainer positif tidak boleh melebihi jumlah diperiksa',
        path: ['positive'],
    });

export const containerBreakdownEntrySchema = z
    .object({
        inspected: intField(0, 100_000, 'Jumlah kontainer diperiksa'),
        positive: intField(0, 100_000, 'Jumlah kontainer positif'),
    })
    .refine((d) => d.positive <= d.inspected, {
        message: 'Kontainer positif tidak boleh melebihi jumlah diperiksa',
        path: ['positive'],
    });

export const abjPremiseSchema = z
    .object({
        buildingType: abjBuildingTypeSchema.default('RUMAH'),
        ownerOrPlaceName: z
            .string()
            .trim()
            .min(1, 'Nama KK / bangunan wajib diisi')
            .max(120, 'Maksimal 120 karakter'),
        addressDetail: z.string().trim().max(240).optional().default(''),
        rt: z
            .string()
            .optional()
            .transform((v) => normalizeRtRw(v)),
        rw: z
            .string()
            .optional()
            .transform((v) => normalizeRtRw(v)),
        latitude: optionalNumberField(-90, 90, 'Latitude'),
        longitude: optionalNumberField(-180, 180, 'Longitude'),
        insideContainersInspected: intField(
            0,
            500,
            'Kontainer dalam diperiksa',
        ),
        insideContainersPositive: intField(0, 500, 'Kontainer dalam positif'),
        outsideContainersInspected: intField(
            0,
            500,
            'Kontainer luar diperiksa',
        ),
        outsideContainersPositive: intField(0, 500, 'Kontainer luar positif'),
        containerDetails: z
            .array(premiseContainerDetailSchema)
            .max(30)
            .optional()
            .default([]),
        abateGiven: z.boolean().optional().default(false),
        notes: z.string().trim().max(500).optional().default(''),
    })
    .superRefine((p, ctx) => {
        if (p.insideContainersPositive > p.insideContainersInspected) {
            ctx.addIssue({
                code: 'custom',
                message:
                    'Kontainer dalam positif tidak boleh melebihi yang diperiksa',
                path: ['insideContainersPositive'],
            });
        }
        if (p.outsideContainersPositive > p.outsideContainersInspected) {
            ctx.addIssue({
                code: 'custom',
                message:
                    'Kontainer luar positif tidak boleh melebihi yang diperiksa',
                path: ['outsideContainersPositive'],
            });
        }
    });

export const abjSurveyInputSchema = z
    .object({
        institutionId: z.string().uuid().optional(),
        kelurahanId: z.string().uuid('Kelurahan wajib dipilih'),
        rw: z
            .string()
            .optional()
            .transform((v) => normalizeRtRw(v)),
        rt: z
            .string()
            .optional()
            .transform((v) => normalizeRtRw(v)),
        locationName: z.string().trim().max(160).optional().default(''),
        locationSubtype: z.string().trim().max(60).optional().default(''),
        surveyDate: z.preprocess(
            (v) => (v === '' || v === null ? undefined : v),
            z
                .union([z.string(), z.date()], {
                    error: 'Tanggal survei wajib diisi',
                })
                .pipe(z.coerce.date({ error: 'Tanggal survei tidak valid' })),
        ),
        category: abjCategorySchema.default('PJB_RUTIN'),
        inputMode: abjInputModeSchema.default('REKAP'),
        officerName: z
            .string()
            .trim()
            .min(2, 'Nama petugas / koordinator wajib diisi')
            .max(120),
        jumantikCount: intField(0, 1000, 'Jumlah kader jumantik').default(0),

        // REKAP fields (ignored & recalculated in DETAIL mode)
        housesInspected: intField(0, 100_000, 'Jumlah rumah diperiksa').default(
            0,
        ),
        housesPositive: intField(0, 100_000, 'Jumlah rumah positif').default(0),
        containersInsideInspected: intField(
            0,
            500_000,
            'Kontainer dalam diperiksa',
        ).default(0),
        containersInsidePositive: intField(
            0,
            500_000,
            'Kontainer dalam positif',
        ).default(0),
        containersOutsideInspected: intField(
            0,
            500_000,
            'Kontainer luar diperiksa',
        ).default(0),
        containersOutsidePositive: intField(
            0,
            500_000,
            'Kontainer luar positif',
        ).default(0),
        containerBreakdown: z
            .partialRecord(containerTypeSchema, containerBreakdownEntrySchema)
            .optional(),

        // DETAIL rows
        premises: z.array(abjPremiseSchema).max(500).optional().default([]),

        // Field interventions
        abateDistributed: z.boolean().optional().default(false),
        abateGram: optionalNumberField(
            0,
            100_000,
            'Jumlah abate (gram)',
        ).default(0),
        psnDone: z.boolean().optional().default(false),
        notes: z.string().trim().max(2000).optional().default(''),
        submitImmediately: z.boolean().optional().default(false),
    })
    .superRefine((data, ctx) => {
        const surveyIso = toDateIsoJakarta(data.surveyDate);
        const todayIso = todayJakartaIso();
        if (surveyIso && surveyIso > todayIso) {
            ctx.addIssue({
                code: 'custom',
                message: 'Tanggal survei tidak boleh di masa depan',
                path: ['surveyDate'],
            });
        }

        if (isNonResidentialCategory(data.category)) {
            if (
                data.inputMode === 'REKAP' &&
                data.locationName.trim().length < 2
            ) {
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Nama tempat (TTU / PT / TPP) wajib diisi minimal 2 karakter',
                    path: ['locationName'],
                });
            }
        }

        if (data.inputMode === 'DETAIL') {
            if (!data.premises || data.premises.length === 0) {
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Mode rinci memerlukan minimal 1 data rumah atau bangunan',
                    path: ['premises'],
                });
            }
        } else {
            if (data.housesInspected < 1) {
                ctx.addIssue({
                    code: 'custom',
                    message: 'Jumlah rumah/bangunan diperiksa minimal 1',
                    path: ['housesInspected'],
                });
            }
            if (data.housesPositive > data.housesInspected) {
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Rumah positif jentik tidak boleh melebihi jumlah rumah diperiksa',
                    path: ['housesPositive'],
                });
            }
            if (
                data.containersInsidePositive > data.containersInsideInspected
            ) {
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Kontainer dalam positif tidak boleh melebihi yang diperiksa',
                    path: ['containersInsidePositive'],
                });
            }
            if (
                data.containersOutsidePositive > data.containersOutsideInspected
            ) {
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Kontainer luar positif tidak boleh melebihi yang diperiksa',
                    path: ['containersOutsidePositive'],
                });
            }
        }
    });

export type AbjSurveyInput = z.infer<typeof abjSurveyInputSchema>;
export type AbjPremiseFormInput = z.infer<typeof abjPremiseSchema>;

export const abjVerifySchema = z
    .object({
        decision: z.enum(['VERIFIED', 'REJECTED']),
        notes: z.string().trim().max(1000).optional().default(''),
    })
    .superRefine((v, ctx) => {
        if (v.decision === 'REJECTED' && v.notes.trim().length < 5) {
            ctx.addIssue({
                code: 'custom',
                message:
                    'Catatan alasan penolakan/revisi wajib diisi minimal 5 karakter',
                path: ['notes'],
            });
        }
    });

export type AbjVerifyInput = z.infer<typeof abjVerifySchema>;
