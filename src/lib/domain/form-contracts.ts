import { z } from 'zod';
import {
    boundaryGeoJsonSchema,
    MAX_BOUNDARY_JSON_BYTES,
    type BoundaryGeoJson,
} from '../geo/boundary-schema';

const JAKARTA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** Current calendar date (`YYYY-MM-DD`) in WIB (`Asia/Jakarta`). */
export function todayJakartaIso(): string {
    return JAKARTA_DATE_FMT.format(new Date());
}

/** Formats a Date or date-string into `YYYY-MM-DD` in WIB (`Asia/Jakarta`). */
export function toDateIsoJakarta(value: Date | string): string {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
        return value.trim();
    }
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return JAKARTA_DATE_FMT.format(d);
}

/** Pure calendar age calculation from birth date to a reference date. */
export function calculateAgeFromBirthDate(
    birthDate: Date | string,
    referenceDate: Date = new Date(),
): { years: number; months: number } {
    const birthIso = toDateIsoJakarta(birthDate);
    const refIso = toDateIsoJakarta(referenceDate);
    if (!birthIso || !refIso) return { years: 0, months: 0 };

    const [bY, bM, bD] = birthIso.split('-').map(Number);
    const [rY, rM, rD] = refIso.split('-').map(Number);
    let totalMonths = (rY - bY) * 12 + (rM - bM);
    if (rD < bD) totalMonths -= 1;
    if (totalMonths < 0) return { years: 0, months: 0 };

    return {
        years: Math.min(130, Math.floor(totalMonths / 12)),
        months: totalMonths % 12,
    };
}

/** Canonicalizes numeric RT/RW values so "3", "03", and "003" store as "003" without capping higher numbers. */
export function normalizeRtRw(val?: string | null): string | undefined {
    if (val === undefined || val === null) return undefined;
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    if (/^\d+$/.test(trimmed)) {
        const parsed = parseInt(trimmed, 10);
        if (!Number.isSafeInteger(parsed) || parsed < 0) return undefined;
        return parsed < 1000 ? String(parsed).padStart(3, '0') : String(parsed);
    }
    return trimmed.slice(0, 32);
}

/**
 * Field contracts shared by the server domain modules and the client forms.
 *
 * These live apart from the domain modules on purpose: those import the Drizzle
 * client, and a client component importing the schema from there drags
 * `postgres` into the browser bundle. This module imports nothing but zod, so
 * both runtimes can use one definition — the browser validates against exactly
 * what the server enforces.
 */

const requiredInt = (min: number, max: number, label: string) =>
    z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined
                ? undefined
                : typeof v === 'number'
                  ? v
                  : Number(v),
        z
            .number({
                error: (iss) =>
                    iss.input === undefined
                        ? `${label} wajib diisi`
                        : `${label} harus berupa angka`,
            })
            .int(`${label} harus bilangan bulat`)
            .min(min, `${label} minimal ${min}`)
            .max(max, `${label} maksimal ${max}`),
    );

const optionalInt = (min: number, max: number, label: string) =>
    z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined || Number.isNaN(v)
                ? undefined
                : typeof v === 'number'
                  ? v
                  : Number(v),
        z
            .number({ error: `${label} harus berupa angka` })
            .int(`${label} harus bilangan bulat`)
            .min(min, `${label} minimal ${min}`)
            .max(max, `${label} maksimal ${max}`)
            .optional(),
    );

const requiredDate = (label: string) =>
    z.preprocess(
        (v) => {
            if (v === '' || v === null || v === undefined) return undefined;
            if (v instanceof Date) {
                return Number.isNaN(v.getTime()) ? 'INVALID_DATE' : v;
            }
            if (typeof v === 'string') {
                const d = new Date(v);
                return Number.isNaN(d.getTime()) ? 'INVALID_DATE' : d;
            }
            return 'INVALID_DATE';
        },
        z.date({
            error: (iss) =>
                iss.input === undefined
                    ? `${label} wajib diisi`
                    : `${label} tidak valid`,
        }),
    );

const optionalDate = z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.date({ error: 'Tanggal tidak valid' }).optional(),
);

export const DISCHARGE_STATUSES = [
    'PULANG_SEMBUH',
    'MENINGGAL',
    'DIRUJUK',
    'PULANG_PAKSA',
    'MASIH_DIRAWAT',
] as const;

export type DischargeStatus = (typeof DISCHARGE_STATUSES)[number];

export const DISCHARGE_STATUS_LABEL: Record<DischargeStatus, string> = {
    PULANG_SEMBUH: 'Pulang / Sembuh',
    MENINGGAL: 'Meninggal',
    DIRUJUK: 'Dirujuk',
    PULANG_PAKSA: 'Pulang Paksa (APS)',
    MASIH_DIRAWAT: 'Masih Dirawat',
};

const optionalDischargeStatus = z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.enum(DISCHARGE_STATUSES).optional(),
);

const createReportObjectSchema = z.object({
    patientName: z.string().trim().min(3, 'Nama minimal 3 karakter'),
    patientNik: z
        .string()
        .optional()
        .transform((v) => {
            const cleaned = (v ?? '').trim().replace(/[\s_-]/g, '');
            return cleaned === '' ? undefined : cleaned;
        })
        .refine(
            (v) => v === undefined || /^\d{16}$/.test(v),
            'NIK harus 16 digit angka (atau kosongkan bila belum ada)',
        ),
    patientBirthDate: requiredDate('Tanggal lahir').refine(
        (d) => toDateIsoJakarta(d) <= todayJakartaIso(),
        'Tanggal lahir tidak boleh di masa depan',
    ),
    patientAddress: z.string().trim().min(5, 'Alamat minimal 5 karakter'),
    patientAge: optionalInt(0, 130, 'Umur'),
    patientGender: z.enum(['L', 'P'], {
        error: 'Jenis kelamin wajib dipilih',
    }),
    caseType: z.enum(['DENGUE', 'SUSPECTED_DENGUE', 'DHF', 'DSS'], {
        error: 'Klasifikasi kasus wajib dipilih',
    }),
    kelurahan: z.string().trim().min(2, 'Kelurahan wajib diisi'),
    kecamatan: z.string().trim().min(2, 'Kecamatan wajib diisi'),
    kota: z.string().trim().min(2, 'Kota wajib diisi'),
    provinsi: z.string().trim().min(2, 'Provinsi wajib diisi'),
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
    symptomOnsetDate: optionalDate.refine(
        (d) => !d || toDateIsoJakarta(d) <= todayJakartaIso(),
        'Tanggal mulai sakit tidak boleh di masa depan',
    ),
    admissionDate: requiredDate('Tanggal masuk RS').refine(
        (d) => toDateIsoJakarta(d) <= todayJakartaIso(),
        'Tanggal masuk RS tidak boleh di masa depan',
    ),
    diagnosisDate: optionalDate.refine(
        (d) => !d || toDateIsoJakarta(d) <= todayJakartaIso(),
        'Tanggal tegak diagnosa tidak boleh di masa depan',
    ),
    dischargeDate: optionalDate.refine(
        (d) => !d || toDateIsoJakarta(d) <= todayJakartaIso(),
        'Tanggal keluar RS tidak boleh di masa depan',
    ),
    dischargeStatus: optionalDischargeStatus,
    phoneNumber: z
        .string()
        .trim()
        .refine(
            (v) => {
                if (!v) return true;
                const cleaned = v.replace(/[\s-]/g, '');
                return /^(\+?62|0|8)[0-9]{7,14}$/.test(cleaned);
            },
            'Nomor HP tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 81234567890)',
        )
        .optional(),
    plateletCount: optionalInt(0, 2_000_000, 'Trombosit'),
    hematocrit: z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined || Number.isNaN(v)
                ? undefined
                : Number(v),
        z
            .number({ error: 'Hematokrit harus berupa angka' })
            .min(0, 'Hematokrit minimal 0%')
            .max(100, 'Hematokrit maksimal 100%')
            .optional(),
    ),
    ns1Result: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    igmResult: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    iggResult: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    latitude: z.preprocess(
        (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
        z.number().min(-90).max(90).optional(),
    ),
    longitude: z.preprocess(
        (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
        z.number().min(-180).max(180).optional(),
    ),
    sourceType: z.enum(['RS', 'PUSKESMAS_POLI']).optional(),
    sourceInstitutionId: z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined || v === 'MANUAL'
                ? undefined
                : v,
        z.uuid({ error: 'Rumah sakit sumber tidak valid' }).optional(),
    ),
    sourceFacilityName: z
        .union([z.string().trim().max(160), z.literal('')])
        .optional()
        .transform((v) => (v ? v : undefined)),
    diagnosis: z.string().trim().max(500).optional(),
    isDraft: z.preprocess(
        (v) => v === true || v === 'true' || v === '1',
        z.boolean().optional(),
    ),
});

export const createReportSchema = createReportObjectSchema.superRefine(
    (val, ctx) => {
        const admIso = toDateIsoJakarta(val.admissionDate);
        const birthIso = toDateIsoJakarta(val.patientBirthDate);
        if (birthIso && admIso && birthIso > admIso) {
            ctx.addIssue({
                code: 'custom',
                path: ['patientBirthDate'],
                message: 'Tanggal lahir tidak boleh setelah tanggal masuk RS',
            });
        }
        if (val.dischargeDate) {
            const disIso = toDateIsoJakarta(val.dischargeDate);
            if (disIso && admIso && disIso < admIso) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['dischargeDate'],
                    message:
                        'Tanggal keluar RS tidak boleh sebelum tanggal masuk RS',
                });
            }
        }
    },
);

export const updateReportSchema = createReportObjectSchema
    .partial()
    .superRefine((val, ctx) => {
        if (val.patientBirthDate && val.admissionDate) {
            const birthIso = toDateIsoJakarta(val.patientBirthDate);
            const admIso = toDateIsoJakarta(val.admissionDate);
            if (birthIso && admIso && birthIso > admIso) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['patientBirthDate'],
                    message:
                        'Tanggal lahir tidak boleh setelah tanggal masuk RS',
                });
            }
        }
        if (val.dischargeDate && val.admissionDate) {
            const disIso = toDateIsoJakarta(val.dischargeDate);
            const admIso = toDateIsoJakarta(val.admissionDate);
            if (disIso && admIso && disIso < admIso) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['dischargeDate'],
                    message:
                        'Tanggal keluar RS tidak boleh sebelum tanggal masuk RS',
                });
            }
        }
    });

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type UpdateReportInput = z.infer<typeof updateReportSchema>;

export const puskesmasKelurahanRtRwSchema = z.object({
    items: z
        .array(
            z.object({
                kelurahanId: z.uuid('Kelurahan tidak valid'),
                rtCountsByRw: z
                    .array(
                        z.preprocess(
                            (v) =>
                                v === '' || v === null || v === undefined
                                    ? undefined
                                    : typeof v === 'number'
                                      ? v
                                      : Number(v),
                            z
                                .number({ error: 'Jumlah RT harus berupa angka' })
                                .int('Jumlah RT harus bilangan bulat')
                                .min(1, 'Jumlah RT minimal 1'),
                        ),
                    )
                    .min(1, 'Minimal 1 RW wajib diisi'),
            }),
        )
        .min(1, 'Minimal 1 kelurahan wilayah kerja'),
});

export type PuskesmasKelurahanRtRwInput = z.infer<
    typeof puskesmasKelurahanRtRwSchema
>;

export const householdSchema = z
    .object({
        address: z.string().trim().min(1, 'Alamat wajib diisi'),
        houseCount: requiredInt(1, 100_000, 'Jumlah rumah'),
        population: requiredInt(0, 1_000_000, 'Jumlah penghuni'),
        larvaCount: requiredInt(0, 100_000, 'Jumlah jentik'),
        larvaType: z.string().trim().max(100).optional(),
        // Sent as real JSON booleans; coerce would turn the string "false" into true.
        abateUsed: z.boolean().optional(),
        insidePositive: z.boolean().optional(),
        outsidePositive: z.boolean().optional(),
        containersChecked: optionalInt(0, 1_000, 'TPA diperiksa'),
        positiveContainers: optionalInt(0, 1_000, 'TPA positif'),
        hasFeverContact: z.boolean().optional(),
        hasBleedingContact: z.boolean().optional(),
    })
    .refine((h) => h.larvaCount <= h.houseCount, {
        path: ['larvaCount'],
        message: 'Jumlah positif jentik tidak boleh melebihi jumlah rumah',
    });

export const DEFAULT_PE_KOP_LINE2 = 'DINAS KESEHATAN';
export const DEFAULT_PE_KOP_SUB =
    'VEKTORIS — Vektor dan Zoonosis Reporting Information System · Standar Kemenkes RI';
export const PE_IMAGE_MAX_LENGTH = 260_000;
const PE_IMAGE_DATA_URL_REGEX =
    /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export function isValidPeImageDataUrl(val: unknown): val is string {
    return (
        typeof val === 'string' &&
        val.length > 0 &&
        val.length <= PE_IMAGE_MAX_LENGTH &&
        PE_IMAGE_DATA_URL_REGEX.test(val)
    );
}

const optionalPeImageDataUrl = z
    .string()
    .trim()
    .max(
        PE_IMAGE_MAX_LENGTH,
        'Ukuran gambar logo/TTD terlalu besar (maksimal ~180KB)',
    )
    .refine(
        (val) => val === '' || PE_IMAGE_DATA_URL_REGEX.test(val),
        'Gambar harus berformat PNG atau JPEG yang valid',
    )
    .optional();

export type PeLetterhead = {
    kopLine1?: string;
    kopLine2?: string;
    kopLine3?: string;
    kopSub?: string;
    kopLogoDataUrl?: string;
    signatureCity?: string;
    headTitle?: string;
    officerTitle?: string;
    headSignatureDataUrl?: string;
    officerSignatureDataUrl?: string;
};

export type PeDocumentDefaults = PeLetterhead & {
    officerName?: string;
    officerNip?: string;
    headOfPuskesmasName?: string;
    headOfPuskesmasNip?: string;
};

export type ResolvedPeDocumentMeta = {
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
    kopLogoDataUrl: string | null;
    signatureCity: string;
    headTitle: string;
    officerTitle: string;
    officerName: string;
    officerNip: string;
    headOfPuskesmasName: string;
    headOfPuskesmasNip: string;
    headSignatureDataUrl: string | null;
    officerSignatureDataUrl: string | null;
    headUnitLabel: string;
    hasCustomLetterhead: boolean;
};

export const peLetterheadSchema = z.object({
    kopLine1: z.string().trim().max(160, 'Baris 1 kop maksimal 160 karakter').optional(),
    kopLine2: z.string().trim().max(160, 'Baris 2 kop maksimal 160 karakter').optional(),
    kopLine3: z.string().trim().max(160, 'Baris 3 kop maksimal 160 karakter').optional(),
    kopSub: z.string().trim().max(240, 'Sub-judul kop maksimal 240 karakter').optional(),
    kopLogoDataUrl: optionalPeImageDataUrl,
    signatureCity: z
        .string()
        .trim()
        .max(80, 'Kota tempat TTD maksimal 80 karakter')
        .optional(),
    headTitle: z
        .string()
        .trim()
        .max(120, 'Jabatan Kepala Puskesmas maksimal 120 karakter')
        .optional(),
    officerTitle: z
        .string()
        .trim()
        .max(120, 'Jabatan petugas maksimal 120 karakter')
        .optional(),
    headSignatureDataUrl: optionalPeImageDataUrl,
    officerSignatureDataUrl: optionalPeImageDataUrl,
});

export const updatePeDocumentMetaSchema = peLetterheadSchema.extend({
    officerName: z
        .string()
        .trim()
        .min(2, 'Nama petugas PE minimal 2 karakter')
        .max(120, 'Nama petugas PE maksimal 120 karakter'),
    officerNip: z.string().trim().max(40, 'NIP petugas maksimal 40 karakter').optional(),
    headOfPuskesmasName: z
        .string()
        .trim()
        .max(120, 'Nama Kepala Puskesmas maksimal 120 karakter')
        .optional(),
    headOfPuskesmasNip: z
        .string()
        .trim()
        .max(40, 'NIP Kepala Puskesmas maksimal 40 karakter')
        .optional(),
    saveAsDefault: z.boolean().optional().default(false),
});

export type UpdatePeDocumentMetaInput = z.infer<typeof updatePeDocumentMetaSchema>;

export const savePuskesmasPeDefaultsSchema = peLetterheadSchema.extend({
    institutionId: z.uuid('Institusi tidak valid').optional().nullable(),
    officerName: z
        .string()
        .trim()
        .max(120, 'Nama petugas PE maksimal 120 karakter')
        .optional(),
    officerNip: z.string().trim().max(40, 'NIP petugas maksimal 40 karakter').optional(),
    headOfPuskesmasName: z
        .string()
        .trim()
        .max(120, 'Nama Kepala Puskesmas maksimal 120 karakter')
        .optional(),
    headOfPuskesmasNip: z
        .string()
        .trim()
        .max(40, 'NIP Kepala Puskesmas maksimal 40 karakter')
        .optional(),
});

export type SavePuskesmasPeDefaultsInput = z.infer<
    typeof savePuskesmasPeDefaultsSchema
>;

function pickNonEmpty(...candidates: Array<string | null | undefined>): string | undefined {
    for (const c of candidates) {
        if (typeof c === 'string') {
            const trimmed = c.trim();
            if (trimmed.length > 0) return trimmed;
        }
    }
    return undefined;
}

function resolvePeImageField(
    rawLetterhead: Record<string, unknown> | null,
    defaults: PeDocumentDefaults | null | undefined,
    key: 'kopLogoDataUrl' | 'headSignatureDataUrl' | 'officerSignatureDataUrl',
): string | null {
    if (rawLetterhead && Object.prototype.hasOwnProperty.call(rawLetterhead, key)) {
        const val = rawLetterhead[key];
        if (val === '') return null;
        if (isValidPeImageDataUrl(val)) return val;
    }
    const fallback = defaults?.[key];
    return isValidPeImageDataUrl(fallback) ? fallback : null;
}

export function extractPeLetterhead(formData: unknown): PeLetterhead {
    if (!formData || typeof formData !== 'object') return {};
    const raw = (formData as Record<string, unknown>).letterhead;
    if (!raw || typeof raw !== 'object') return {};
    const obj = raw as Record<string, unknown>;
    const pickText = (k: string) =>
        typeof obj[k] === 'string' ? obj[k].trim() || undefined : undefined;
    const pickImg = (k: string) =>
        isValidPeImageDataUrl(obj[k]) ? (obj[k] as string) : undefined;
    return {
        kopLine1: pickText('kopLine1'),
        kopLine2: pickText('kopLine2'),
        kopLine3: pickText('kopLine3'),
        kopSub: pickText('kopSub'),
        kopLogoDataUrl: pickImg('kopLogoDataUrl'),
        signatureCity: pickText('signatureCity'),
        headTitle: pickText('headTitle'),
        officerTitle: pickText('officerTitle'),
        headSignatureDataUrl: pickImg('headSignatureDataUrl'),
        officerSignatureDataUrl: pickImg('officerSignatureDataUrl'),
    };
}

export function buildAutoPeLetterhead(
    kota?: string | null,
    puskesmasName?: string | null,
): {
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
} {
    return {
        kopLine1: kota?.trim()
            ? `PEMERINTAH ${kota.trim().toUpperCase()}`
            : 'PEMERINTAH KABUPATEN / KOTA',
        kopLine2: DEFAULT_PE_KOP_LINE2,
        kopLine3: puskesmasName?.trim()
            ? `UPTD ${puskesmasName.trim().toUpperCase()}`
            : 'UPTD PUSKESMAS WILAYAH KERJA',
        kopSub: DEFAULT_PE_KOP_SUB,
    };
}

export function resolvePeDocumentMeta(params: {
    formData?: unknown;
    officerName?: string | null;
    officerNip?: string | null;
    headOfPuskesmasName?: string | null;
    headOfPuskesmasNip?: string | null;
    defaults?: PeDocumentDefaults | null;
    kota?: string | null;
    puskesmasName?: string | null;
}): ResolvedPeDocumentMeta {
    const rawLetterhead =
        params.formData &&
        typeof params.formData === 'object' &&
        (params.formData as Record<string, unknown>).letterhead &&
        typeof (params.formData as Record<string, unknown>).letterhead === 'object'
            ? ((params.formData as Record<string, unknown>).letterhead as Record<
                  string,
                  unknown
              >)
            : null;
    const explicit = extractPeLetterhead(params.formData);
    const auto = buildAutoPeLetterhead(params.kota, params.puskesmasName);
    const defaults = params.defaults;

    const kopLine1 = pickNonEmpty(explicit.kopLine1, defaults?.kopLine1) ?? auto.kopLine1;
    const kopLine2 = pickNonEmpty(explicit.kopLine2, defaults?.kopLine2) ?? auto.kopLine2;
    const customKop3 = pickNonEmpty(explicit.kopLine3, defaults?.kopLine3);
    const kopLine3 = customKop3 ?? auto.kopLine3;
    const kopSub = pickNonEmpty(explicit.kopSub, defaults?.kopSub) ?? auto.kopSub;

    const officerName = pickNonEmpty(params.officerName, defaults?.officerName) ?? '—';
    const officerNip = pickNonEmpty(params.officerNip, defaults?.officerNip) ?? '';
    const headOfPuskesmasName =
        pickNonEmpty(params.headOfPuskesmasName, defaults?.headOfPuskesmasName) ?? '';
    const headOfPuskesmasNip =
        pickNonEmpty(params.headOfPuskesmasNip, defaults?.headOfPuskesmasNip) ?? '';

    const headUnitLabel =
        customKop3 ??
        (params.puskesmasName?.trim() ? `UPTD ${params.puskesmasName.trim()}` : 'UPTD Puskesmas');

    const signatureCity =
        pickNonEmpty(explicit.signatureCity, defaults?.signatureCity, params.kota) ??
        'Setempat';
    const headTitle =
        pickNonEmpty(explicit.headTitle, defaults?.headTitle) ??
        `Kepala ${headUnitLabel}`;
    const officerTitle =
        pickNonEmpty(explicit.officerTitle, defaults?.officerTitle) ??
        'Pengelola Program Surveilans / DBD';

    const kopLogoDataUrl = resolvePeImageField(
        rawLetterhead,
        defaults,
        'kopLogoDataUrl',
    );
    const headSignatureDataUrl = resolvePeImageField(
        rawLetterhead,
        defaults,
        'headSignatureDataUrl',
    );
    const officerSignatureDataUrl = resolvePeImageField(
        rawLetterhead,
        defaults,
        'officerSignatureDataUrl',
    );

    const hasCustomLetterhead = Boolean(
        explicit.kopLine1 ||
            explicit.kopLine2 ||
            explicit.kopLine3 ||
            explicit.kopSub ||
            kopLogoDataUrl ||
            defaults?.kopLine1 ||
            defaults?.kopLine2 ||
            defaults?.kopLine3 ||
            defaults?.kopSub,
    );

    return {
        kopLine1,
        kopLine2,
        kopLine3,
        kopSub,
        kopLogoDataUrl,
        signatureCity,
        headTitle,
        officerTitle,
        officerName,
        officerNip,
        headOfPuskesmasName,
        headOfPuskesmasNip,
        headSignatureDataUrl,
        officerSignatureDataUrl,
        headUnitLabel,
        hasCustomLetterhead,
    };
}

export function canEditPeDocumentMeta(params: {
    actorRole: string;
    actorInstitutionId: string | null | undefined;
    peInstitutionId: string | null | undefined;
    assignedPuskesmasId?: string | null | undefined;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (params.actorRole === 'PUSKESMAS' && params.actorInstitutionId) {
        return (
            params.actorInstitutionId === params.peInstitutionId ||
            params.actorInstitutionId === params.assignedPuskesmasId
        );
    }
    return false;
}

export const createPeSchema = z.object({
    reportRSId: z.uuid({ error: 'Laporan wajib dipilih' }),
    peDate: requiredDate('Tanggal PE'),
    officerName: z.string().trim().min(3, 'Nama petugas wajib diisi'),
    officerNip: z.string().trim().max(40).optional(),
    headOfPuskesmasName: z.string().trim().max(120).optional(),
    headOfPuskesmasNip: z.string().trim().max(40).optional(),
    kopLine1: z.string().trim().max(160, 'Baris 1 kop maksimal 160 karakter').optional(),
    kopLine2: z.string().trim().max(160, 'Baris 2 kop maksimal 160 karakter').optional(),
    kopLine3: z.string().trim().max(160, 'Baris 3 kop maksimal 160 karakter').optional(),
    kopSub: z.string().trim().max(240, 'Sub-judul kop maksimal 240 karakter').optional(),
    respondentName: z.string().trim().max(120).optional(),
    respondentRelation: z.string().trim().max(80).optional(),
    respondentAge: optionalInt(0, 150, 'Umur responden'),
    respondentAddress: z.string().trim().max(300).optional(),
    respondentJob: z.string().trim().max(120).optional(),
    rt: z.string().trim().max(32).optional(),
    rw: z.string().trim().max(32).optional(),
    patientJob: z.string().trim().max(120).optional(),
    mainComplaint: z.string().trim().max(300).optional(),
    symptomOnsetDate: optionalDate,
    firstActionTaken: z.string().trim().max(200).optional(),
    dengueAttackOrder: z.string().trim().max(50).optional(),
    comorbidity: z.string().trim().max(300).optional(),
    travelHistory14d: z.string().trim().max(300).optional(),
    clinicalSymptoms: z.array(z.string()).optional(),
    labRdtNs1: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    labIgm: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    labIgg: z.enum(['POSITIF', 'NEGATIF', 'TIDAK_DIPERIKSA']).optional(),
    labPlatelet: optionalInt(0, 2_000_000, 'Trombosit'),
    labHematocrit: z.preprocess(
        (v) =>
            v === '' || v === null || v === undefined || Number.isNaN(v)
                ? undefined
                : Number(v),
        z
            .number({ error: 'Hematokrit harus berupa angka' })
            .min(0, 'Hematokrit minimal 0%')
            .max(100, 'Hematokrit maksimal 100%')
            .optional(),
    ),
    otherFeverCasesCount: optionalInt(0, 500, 'Penderita demam lain'),
    hasOtherDenguePatients: z.boolean().optional(),
    treatmentGiven: z.string().trim().max(200).optional(),
    currentPatientCondition: z.string().trim().max(200).optional(),
    sourceLocation: z.string().trim().max(300).optional(),
    conclusion: z.string().trim().max(1000).optional(),
    recommendation: z.string().trim().max(1000).optional(),
    additionalNotes: z.string().trim().max(500).optional(),
    households: z.array(householdSchema).min(1, 'Minimal satu rumah diperiksa'),
});

/**
 * A PUSKESMAS or RUMAH_SAKIT account without an institution could never be
 * tenant-scoped, so it would read every institution's reports. Refuse it here
 * so the form shows the error before the server ever inserts a row.
 */
export const needsInstitution = (role: string) =>
    role === 'PUSKESMAS' || role === 'RUMAH_SAKIT';

const optionalUsername = z.preprocess(
    (v) => {
        if (typeof v !== 'string') return undefined;
        const trimmed = v.trim().toLowerCase();
        return trimmed === '' ? undefined : trimmed;
    },
    z
        .string()
        .regex(
            /^[a-z0-9._-]{3,30}$/,
            'Username 3–30 karakter (huruf kecil, angka, titik, _, atau -)',
        )
        .optional(),
);

export const createAccountSchema = z
    .object({
        name: z.string().trim().min(3, 'Nama minimal 3 karakter'),
        username: optionalUsername,
        email: z.email('Email tidak valid').toLowerCase(),
        password: z.string().min(10, 'Password minimal 10 karakter'),
        role: z.enum(['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'], {
            error: 'Peran wajib dipilih',
        }),
        // FormData omits the field for ADMIN/DINKES (`null`), so null and ''
        // both mean "no institution".
        institutionId: z.preprocess(
            (v) => (v === '' || v === null || v === undefined ? undefined : v),
            z.uuid({ error: 'Institusi tidak valid' }).optional(),
        ),
    })
    .superRefine((v, ctx) => {
        if (needsInstitution(v.role) && !v.institutionId) {
            ctx.addIssue({
                code: 'custom',
                path: ['institutionId'],
                message: 'Institusi wajib dipilih untuk peran ini',
            });
        }
    });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z
    .object({
        userId: z.uuid({ error: 'Akun tidak valid' }),
        name: z.string().trim().min(3, 'Nama minimal 3 karakter'),
        username: optionalUsername,
        email: z.email('Email tidak valid').toLowerCase(),
        password: z.preprocess(
            (v) => (v === '' || v === null || v === undefined ? undefined : v),
            z.string().min(10, 'Password minimal 10 karakter').optional(),
        ),
        role: z
            .enum(['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'], {
                error: 'Peran wajib dipilih',
            })
            .optional(),
        institutionId: z.preprocess(
            (v) => (v === '' || v === null || v === undefined ? undefined : v),
            z.uuid({ error: 'Institusi tidak valid' }).optional(),
        ),
    })
    .superRefine((v, ctx) => {
        if (v.role && needsInstitution(v.role) && !v.institutionId) {
            ctx.addIssue({
                code: 'custom',
                path: ['institutionId'],
                message: 'Institusi wajib dipilih untuk peran ini',
            });
        }
    });

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export type CreatePeInput = z.infer<typeof createPeSchema>;

/**
 * Master data edited by an administrator, shared by the form on the client and
 * the server action that writes it — the browser validates exactly what the
 * server enforces. `optional` folds an empty input to undefined so a blank field
 * is stored as NULL, not as "".
 */
const optional = (max: number) =>
    z
        .union([z.string().trim().max(max), z.literal('')])
        .optional()
        .transform((v) => (v ? v : undefined));

const checkbox = z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'on' || v === 'true');

/** A number input arrives as a string; blank means absent, not zero. */
const optionalNumber = (min: number, max: number, label: string) =>
    z
        .union([z.string(), z.number()])
        .optional()
        .transform((v) => (v === '' || v === undefined ? undefined : Number(v)))
        // Blank is absent, not invalid: only a present, non-numeric or
        // out-of-range value fails.
        .refine(
            (v) =>
                v === undefined || (!Number.isNaN(v) && v >= min && v <= max),
            `${label} harus antara ${min} dan ${max}`,
        )
        .transform((v) => (Number.isNaN(v) ? undefined : v));

export const institutionSchema = z.object({
    id: z.uuid().optional(),
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(160),
    type: z.enum(['RUMAH_SAKIT', 'PUSKESMAS', 'DINAS_KESEHATAN'], {
        error: 'Jenis institusi wajib dipilih',
    }),
    address: optional(300),
    province: optional(100),
    city: optional(100),
    subDistrict: optional(100),
    phoneNumber: optional(30),
    latitude: optionalNumber(-90, 90, 'Lintang'),
    longitude: optionalNumber(-180, 180, 'Bujur'),
    // Comma separated in the form; stored as text[] because
    // assignReportByKelurahan matches it with lower(k) = lower(report.kelurahan).
    kelurahanList: z
        .union([z.array(z.string()), z.string()])
        .optional()
        .transform((v) => {
            const list = Array.isArray(v) ? v : (v ?? '').split(',');
            return [
                ...new Set(
                    list.map((s) => s.trim()).filter((s) => s.length > 0),
                ),
            ];
        })
        .refine((v) => v.length <= 200, 'Maksimal 200 kelurahan'),
    isActive: checkbox,
});

export type InstitutionInput = z.infer<typeof institutionSchema>;

const optionalBoundaryGeoJson = z.preprocess(
    (v) => {
        if (v === undefined) return undefined;
        if (v === null) return null;
        if (typeof v === 'string') {
            const trimmed = v.trim();
            if (!trimmed) return null;
            if (trimmed.length > MAX_BOUNDARY_JSON_BYTES) return Symbol('too_large');
            try {
                return JSON.parse(trimmed);
            } catch {
                return Symbol('invalid_json');
            }
        }
        return v;
    },
    boundaryGeoJsonSchema
        .nullable()
        .optional()
        .transform((v) => v as BoundaryGeoJson | null | undefined),
);

export const kelurahanSchema = z.object({
    id: z.uuid().optional(),
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
    kecamatan: z.string().trim().min(2, 'Kecamatan wajib diisi').max(120),
    kota: z.string().trim().min(2, 'Kota wajib diisi').max(120),
    provinsi: z.string().trim().min(2, 'Provinsi wajib diisi').max(120),
    boundaryGeojson: optionalBoundaryGeoJson,
});

export type KelurahanInput = z.infer<typeof kelurahanSchema>;

export const assetSchema = z.object({
    id: z.uuid().optional(),
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(160),
    code: z.string().trim().min(2, 'Kode minimal 2 karakter').max(60),
    category: z.string().trim().min(2, 'Kategori wajib diisi').max(80),
    unit: z.string().trim().min(1, 'Satuan wajib diisi').max(30),
    currentStock: requiredInt(0, 1_000_000_000, 'Stok'),
    minimumStock: requiredInt(0, 1_000_000_000, 'Stok minimum'),
    institutionId: z.uuid({ error: 'Institusi wajib dipilih' }),
    isActive: checkbox,
});

export type AssetInput = z.infer<typeof assetSchema>;

/** Every write action takes an id from a form; a non-uuid is forged, not a 500. */
export const idSchema = z.uuid('ID tidak valid');

export const crossBorderDispositionSchema = z.object({
    reportId: z.uuid('Laporan tidak valid'),
    targetCity: z.string().trim().min(2, 'Kota/Kabupaten tujuan wajib diisi').max(120),
    notes: z.string().trim().min(5, 'Catatan disposisi minimal 5 karakter').max(500),
});

export const foggingCycleSchema = z.object({
    reportRSId: z.uuid('Laporan tidak valid'),
    cycleNumber: z.union([z.literal(1), z.literal(2)]),
    abateUsedKg: z.coerce.number().min(0).max(500),
    insecticideUsedLiter: z.coerce.number().min(0).max(500),
    foggerMachinesCount: requiredInt(1, 50, 'Jumlah mesin fogger'),
    materialCost: requiredInt(0, 100_000_000, 'Biaya bahan'),
    honorCost: requiredInt(0, 100_000_000, 'Honor petugas'),
    maintenanceCost: requiredInt(0, 100_000_000, 'Pemeliharaan'),
    notes: z.string().trim().max(500).optional(),
});

export type FoggingCycleInput = z.infer<typeof foggingCycleSchema>;
