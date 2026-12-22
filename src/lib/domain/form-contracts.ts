// biome-ignore-all lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value
import { z } from 'zod';
import {
    type BoundaryGeoJson,
    boundaryGeoJsonSchema,
    MAX_BOUNDARY_JSON_BYTES,
} from '../geo/boundary-schema';
import {
    deriveBaseRoleFromProfiles,
    hasConflictingFacilityRoles,
    hasConflictingProgramProfiles,
    ROLE_PROFILE_BASE_ROLE,
    ROLE_PROFILES,
    roleProfilesRequireInstitution,
} from '../permissions';
import { PROGRAM_SCOPES } from '../roles';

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

/**
 * Parses a date-only string (`YYYY-MM-DD`) at WIB noon (`+07:00`) so the
 * calendar day never shifts backward across UTC/container timezones.
 */
export function parseWibDateOnly(raw?: string | null): Date | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const d = new Date(`${trimmed}T12:00:00+07:00`);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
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
        .refine((v) => {
            if (!v) return true;
            const cleaned = v.replace(/[\s-]/g, '');
            return /^(\+?62|0|8)[0-9]{7,14}$/.test(cleaned);
        }, 'Nomor HP tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau 81234567890)')
        .optional(),
    plateletCount: optionalInt(0, 2_000_000, 'Trombosit'),
    hematocrit: z.preprocess(
        (v) => {
            if (v === '' || v === null || v === undefined || Number.isNaN(v)) {
                return undefined;
            }
            const normalized =
                typeof v === 'string' ? v.trim().replace(',', '.') : v;
            return Number(normalized);
        },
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
        (v) => {
            if (v === '' || v === null || v === undefined) return undefined;
            const normalized =
                typeof v === 'string' ? v.trim().replace(',', '.') : v;
            return normalized === '' ? undefined : Number(normalized);
        },
        z.number().min(-90).max(90).optional(),
    ),
    longitude: z.preprocess(
        (v) => {
            if (v === '' || v === null || v === undefined) return undefined;
            const normalized =
                typeof v === 'string' ? v.trim().replace(',', '.') : v;
            return normalized === '' ? undefined : Number(normalized);
        },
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
                                .number({
                                    error: 'Jumlah RT harus berupa angka',
                                })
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

export const householdSuspectSchema = z.object({
    name: z.string().trim().max(120).optional(),
    age: optionalInt(0, 130, 'Umur suspek'),
    hasFever: z.boolean().optional(),
    hasBleedingOrTourniquet: z.boolean().optional(),
    rdtNs1Positive: z.boolean().optional(),
});

export type PeHouseholdSuspect = {
    name?: string;
    age?: number;
    hasFever?: boolean;
    hasBleedingOrTourniquet?: boolean;
    rdtNs1Positive?: boolean;
};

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
        tourniquetPositive: z.boolean().optional(),
        rdtNs1Positive: z.boolean().optional(),
        suspectName: z.string().trim().max(120).optional(),
        suspectAge: optionalInt(0, 130, 'Umur suspek'),
        notes: z.string().trim().max(240).optional(),
        suspects: z.array(householdSuspectSchema).max(30).optional(),
    })
    .refine((h) => h.larvaCount <= h.houseCount, {
        path: ['larvaCount'],
        message: 'Jumlah positif jentik tidak boleh melebihi jumlah rumah',
    });

export type PeHouseholdDetailMeta = {
    surveyId?: string;
    rowIndex?: number;
    address?: string;
    containersChecked?: number;
    positiveContainers?: number;
    insidePositive?: boolean;
    outsidePositive?: boolean;
    hasFeverContact?: boolean;
    hasBleedingContact?: boolean;
    tourniquetPositive?: boolean;
    rdtNs1Positive?: boolean;
    suspectName?: string;
    suspectAge?: number;
    notes?: string;
    suspects?: PeHouseholdSuspect[];
};

function sanitizeSuspectList(
    raw: unknown,
    preserveDraftStrings = false,
): PeHouseholdSuspect[] {
    if (!Array.isArray(raw)) return [];
    const out: PeHouseholdSuspect[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const o = item as Record<string, unknown>;
        const rawName = typeof o.name === 'string' ? o.name : undefined;
        const name = preserveDraftStrings
            ? rawName
            : rawName?.trim()
              ? rawName.trim()
              : undefined;
        const parsedAge =
            typeof o.age === 'number' && Number.isFinite(o.age)
                ? o.age
                : typeof o.age === 'string' &&
                    o.age.trim() !== '' &&
                    Number.isFinite(Number(o.age))
                  ? Number(o.age)
                  : undefined;
        const hasFever =
            typeof o.hasFever === 'boolean' ? o.hasFever : undefined;
        const hasBleedingOrTourniquet =
            typeof o.hasBleedingOrTourniquet === 'boolean'
                ? o.hasBleedingOrTourniquet
                : undefined;
        const rdtNs1Positive =
            typeof o.rdtNs1Positive === 'boolean'
                ? o.rdtNs1Positive
                : undefined;
        out.push({
            ...(name !== undefined ? { name } : {}),
            ...(parsedAge !== undefined ? { age: parsedAge } : {}),
            ...(hasFever ? { hasFever: true } : {}),
            ...(hasBleedingOrTourniquet
                ? { hasBleedingOrTourniquet: true }
                : {}),
            ...(rdtNs1Positive ? { rdtNs1Positive: true } : {}),
        });
    }
    return out;
}

export type HouseholdSuspectInputLike = {
    name?: string | null;
    age?: unknown;
    hasFever?: boolean | null;
    hasBleedingOrTourniquet?: boolean | null;
    rdtNs1Positive?: boolean | null;
};

export function normalizeHouseholdSuspects(
    h: {
        suspects?: ReadonlyArray<HouseholdSuspectInputLike> | null;
        hasFeverContact?: boolean | null;
        hasBleedingContact?: boolean | null;
        tourniquetPositive?: boolean | null;
        rdtNs1Positive?: boolean | null;
        suspectName?: string | null;
        suspectAge?: unknown;
    },
    opts?: { preserveDraftStrings?: boolean },
): PeHouseholdSuspect[] {
    const preserve = Boolean(opts?.preserveDraftStrings);
    if (Array.isArray(h.suspects) && h.suspects.length > 0) {
        return sanitizeSuspectList(h.suspects, preserve);
    }
    const hasLegacy =
        Boolean(h.hasFeverContact) ||
        Boolean(h.hasBleedingContact) ||
        Boolean(h.tourniquetPositive) ||
        Boolean(h.rdtNs1Positive) ||
        Boolean(h.suspectName?.trim());
    if (!hasLegacy) return [];
    const legacyAge =
        typeof h.suspectAge === 'number' && Number.isFinite(h.suspectAge)
            ? h.suspectAge
            : typeof h.suspectAge === 'string' &&
                h.suspectAge.trim() !== '' &&
                Number.isFinite(Number(h.suspectAge))
              ? Number(h.suspectAge)
              : undefined;
    const legacyName = preserve
        ? (h.suspectName ?? undefined)
        : h.suspectName?.trim() || undefined;
    return [
        {
            ...(legacyName !== undefined ? { name: legacyName } : {}),
            ...(legacyAge !== undefined ? { age: legacyAge } : {}),
            ...(h.hasFeverContact ? { hasFever: true } : {}),
            ...(h.hasBleedingContact || h.tourniquetPositive
                ? { hasBleedingOrTourniquet: true }
                : {}),
            ...(h.rdtNs1Positive ? { rdtNs1Positive: true } : {}),
        },
    ];
}

export function extractPeHouseholdDetails(
    formData: unknown,
): PeHouseholdDetailMeta[] {
    if (!formData || typeof formData !== 'object') return [];
    const raw = (formData as Record<string, unknown>).householdDetails;
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
        if (!item || typeof item !== 'object') return {};
        const o = item as Record<string, unknown>;
        const suspects = sanitizeSuspectList(o.suspects, false);
        return {
            ...(typeof o.surveyId === 'string' && o.surveyId.trim()
                ? { surveyId: o.surveyId.trim() }
                : {}),
            ...(typeof o.rowIndex === 'number' && Number.isFinite(o.rowIndex)
                ? { rowIndex: o.rowIndex }
                : {}),
            ...(typeof o.address === 'string' && o.address.trim()
                ? { address: o.address.trim() }
                : {}),
            containersChecked:
                typeof o.containersChecked === 'number'
                    ? o.containersChecked
                    : undefined,
            positiveContainers:
                typeof o.positiveContainers === 'number'
                    ? o.positiveContainers
                    : undefined,
            insidePositive:
                typeof o.insidePositive === 'boolean'
                    ? o.insidePositive
                    : undefined,
            outsidePositive:
                typeof o.outsidePositive === 'boolean'
                    ? o.outsidePositive
                    : undefined,
            hasFeverContact:
                typeof o.hasFeverContact === 'boolean'
                    ? o.hasFeverContact
                    : undefined,
            hasBleedingContact:
                typeof o.hasBleedingContact === 'boolean'
                    ? o.hasBleedingContact
                    : undefined,
            tourniquetPositive:
                typeof o.tourniquetPositive === 'boolean'
                    ? o.tourniquetPositive
                    : undefined,
            rdtNs1Positive:
                typeof o.rdtNs1Positive === 'boolean'
                    ? o.rdtNs1Positive
                    : undefined,
            suspectName:
                typeof o.suspectName === 'string' && o.suspectName.trim()
                    ? o.suspectName.trim()
                    : undefined,
            suspectAge:
                typeof o.suspectAge === 'number' ? o.suspectAge : undefined,
            notes:
                typeof o.notes === 'string' && o.notes.trim()
                    ? o.notes.trim()
                    : undefined,
            ...(suspects.length > 0 ? { suspects } : {}),
        };
    });
}

function parseDefaultHouseNumber(address: string): number | null {
    const match = /^Rumah\s*#\s*(\d+)$/i.exec(address.trim());
    return match ? Number(match[1]) : null;
}

export function mergePeHouseholdsWithDetails<
    T extends {
        id?: string;
        address: string;
        houseCount: number;
        population: number;
        larvaCount: number;
        larvaType: string | null;
        abateUsed: boolean;
        notes?: string | null;
        createdAt?: Date | string | null;
    },
>(
    rawHouseholds: ReadonlyArray<T>,
    formData: unknown,
): Array<
    T &
        Omit<PeHouseholdDetailMeta, 'notes'> & {
            suspects: PeHouseholdSuspect[];
            notes: string | null;
        }
> {
    const details = extractPeHouseholdDetails(formData);
    const hasSurveyIds = details.some((d) => Boolean(d.surveyId));

    if (hasSurveyIds) {
        const bySurveyId = new Map<string, PeHouseholdDetailMeta>();
        for (const d of details) {
            if (d.surveyId) bySurveyId.set(d.surveyId, d);
        }
        const pairs = rawHouseholds.map((h, idx) => {
            const meta =
                (h.id ? bySurveyId.get(h.id) : undefined) ?? details[idx] ?? {};
            return { h, meta, fallbackIdx: idx };
        });
        pairs.sort(
            (a, b) =>
                (a.meta.rowIndex ?? a.fallbackIdx) -
                (b.meta.rowIndex ?? b.fallbackIdx),
        );
        return pairs.map(({ h, meta }) => {
            const suspects = normalizeHouseholdSuspects({ ...h, ...meta });
            return {
                ...h,
                ...meta,
                suspects,
                notes: h.notes ?? meta.notes ?? null,
            };
        });
    }

    // Legacy fallback: rows inserted with identical batch createdAt can come back in arbitrary UUID order.
    const timestamps = rawHouseholds
        .map((h) => (h.createdAt ? new Date(h.createdAt).getTime() : NaN))
        .filter((t) => Number.isFinite(t));
    const allSameTimestamp =
        timestamps.length === 0 || timestamps.every((t) => t === timestamps[0]);

    const orderedRows = [...rawHouseholds];
    if (allSameTimestamp) {
        const numbered = orderedRows.every(
            (h) => parseDefaultHouseNumber(h.address) !== null,
        );
        if (numbered) {
            orderedRows.sort(
                (a, b) =>
                    (parseDefaultHouseNumber(a.address) ?? 0) -
                    (parseDefaultHouseNumber(b.address) ?? 0),
            );
        }
    }

    const usedDetailIndices = new Set<number>();
    const hasDetailAddresses = details.some((d) => Boolean(d.address));
    const pairs = orderedRows.map((h, idx) => {
        let meta: PeHouseholdDetailMeta | undefined;
        if (allSameTimestamp && hasDetailAddresses) {
            const matchIdx = details.findIndex(
                (d, dIdx) =>
                    !usedDetailIndices.has(dIdx) && d.address === h.address,
            );
            if (matchIdx !== -1) {
                usedDetailIndices.add(matchIdx);
                meta = details[matchIdx];
            }
        }
        if (!meta && !usedDetailIndices.has(idx)) {
            meta = details[idx];
            usedDetailIndices.add(idx);
        }
        const resolved = meta ?? {};
        return { h, meta: resolved, fallbackIdx: idx };
    });

    if (allSameTimestamp && details.some((d) => d.rowIndex !== undefined)) {
        pairs.sort(
            (a, b) =>
                (a.meta.rowIndex ?? a.fallbackIdx) -
                (b.meta.rowIndex ?? b.fallbackIdx),
        );
    }

    return pairs.map(({ h, meta }) => {
        const suspects = normalizeHouseholdSuspects({ ...h, ...meta });
        return {
            ...h,
            ...meta,
            suspects,
            notes: h.notes ?? meta.notes ?? null,
        };
    });
}

export function summarizePeHouseholdContacts(
    households: ReadonlyArray<{
        suspects?: ReadonlyArray<HouseholdSuspectInputLike> | null;
        hasFeverContact?: boolean | null;
        hasBleedingContact?: boolean | null;
        tourniquetPositive?: boolean | null;
        rdtNs1Positive?: boolean | null;
        suspectName?: string | null;
        suspectAge?: unknown;
        abateUsed?: boolean | null;
        insidePositive?: boolean | null;
        outsidePositive?: boolean | null;
    }>,
): {
    totalSuspectsCount: number;
    housesWithSuspectsCount: number;
    feverSuspectsCount: number;
    feverHousesCount: number;
    bleedingOrTourniquetCount: number;
    otherDengueCount: number;
    abateCount: number;
    insidePositiveHouses: number;
    outsidePositiveHouses: number;
} {
    let totalSuspectsCount = 0;
    let housesWithSuspectsCount = 0;
    let feverSuspectsCount = 0;
    let feverHousesCount = 0;
    let bleedingOrTourniquetCount = 0;
    let otherDengueCount = 0;
    let abateCount = 0;
    let insidePositiveHouses = 0;
    let outsidePositiveHouses = 0;

    for (const h of households) {
        const list = normalizeHouseholdSuspects(h);
        if (list.length > 0) {
            housesWithSuspectsCount += 1;
            totalSuspectsCount += list.length;
        }
        let houseHasFever = false;
        for (const s of list) {
            if (s.hasFever) {
                feverSuspectsCount += 1;
                houseHasFever = true;
            }
            if (s.hasBleedingOrTourniquet) {
                bleedingOrTourniquetCount += 1;
            }
            if (s.rdtNs1Positive) {
                otherDengueCount += 1;
            }
        }
        if (houseHasFever) feverHousesCount += 1;
        if (h.abateUsed) abateCount += 1;
        if (h.insidePositive) insidePositiveHouses += 1;
        if (h.outsidePositive) outsidePositiveHouses += 1;
    }

    return {
        totalSuspectsCount,
        housesWithSuspectsCount,
        feverSuspectsCount,
        feverHousesCount,
        bleedingOrTourniquetCount,
        otherDengueCount,
        abateCount,
        insidePositiveHouses,
        outsidePositiveHouses,
    };
}

export const DEFAULT_PE_KOP_LINE2 = 'DINAS KESEHATAN';
export const DEFAULT_PE_KOP_SUB =
    'VEKTORIS — Vektor dan Zoonosis Reporting Information System · Standar Kemenkes RI';
export const DEFAULT_PE_FOOTER_TEXT =
    'VEKTORIS · Format Penyelidikan Epidemiologi DBD';
export const DEFAULT_PE_HEAD_PREFIX = 'Mengetahui,';
export const DEFAULT_PE_OFFICER_TITLE = 'Petugas Arbovirosis';
export const DEFAULT_PE_LAMPIRAN_OFFICER_TITLE = 'Petugas Pelaksana PE';

export const DEFAULT_PE_FORM_TITLE =
    'FORMAT PENYELIDIKAN EPIDEMIOLOGI KASUS DEMAM BERDARAH DENGUE';
export const DEFAULT_PE_FORM_SUBTITLE =
    'Nomor Kasus: {{nomor_laporan}} · Tanggal Penyelidikan: {{tanggal_pe}}';
export const DEFAULT_PE_BLANKO_SUBTITLE =
    'Formulir Pengisian Offline / Lapangan · Standar Kemenkes RI';
export const DEFAULT_PE_LAMPIRAN_TAG = 'Lampiran 1 (Formulir PE)';
export const DEFAULT_PE_LAMPIRAN_TITLE =
    'FORMULIR PENYELIDIKAN EPIDEMIOLOGIS (PE)';
export const DEFAULT_PE_LAMPIRAN_SUBTITLE =
    'Pemeriksaan Jentik Rumah & Pemantauan Kontak Radius 100 Meter';
export const DEFAULT_PE_LAMPIRAN_FOOTNOTE =
    '**) Positif : Jika ada 1 penderita infeksi dengue lainnya dan/atau ada 3 suspek infeksi dengue, dan ada jentik >= 5%.';
export const DEFAULT_KEPADA_PREFIX = 'Kepada Yth.';
export const DEFAULT_TEMBUSAN_TITLE = 'Tembusan disampaikan kepada Yth.:';

export const DEFAULT_KADINKES_NOMOR = '443.42 / PE-{{nomor_laporan}} / PKM';
export const DEFAULT_KADINKES_LAMPIRAN =
    '1 (satu) berkas Formulir PE & Lampiran 1';
export const DEFAULT_KADINKES_SIFAT = '';
export const DEFAULT_KADINKES_PERIHAL =
    'Laporan Hasil Penyelidikan Epidemiologi (PE) Kasus DBD';
export const DEFAULT_KADINKES_KEPADA =
    'Kepala Dinas Kesehatan {{kota}}\ndi Tempat';
export const DEFAULT_KADINKES_SALAM = 'Dengan hormat,';
export const DEFAULT_KADINKES_PEMBUKA =
    'Menindaklanjuti laporan kasus Demam Berdarah Dengue (DBD) nomor {{nomor_laporan}} dari {{faskes}} atas nama penderita {{nama_pasien}} ({{umur}} tahun) yang berdomisili di {{alamat}}, Kel. {{kelurahan}}, Kec. {{kecamatan}}, Tim Surveilans Epidemiologi {{puskesmas}} telah melaksanakan Penyelidikan Epidemiologi (PE) lapangan pada radius 100 meter pada tanggal {{tanggal_pe}} dengan hasil sebagai berikut:';
export const DEFAULT_KADINKES_TL_TITLE = 'Kesimpulan & Rencana Tindak Lanjut:';
export const DEFAULT_KADINKES_PENUTUP =
    'Demikian laporan hasil penyelidikan epidemiologi ini kami sampaikan. Atas perhatian dan arahan lebih lanjut kami ucapkan terima kasih.';

export const DEFAULT_CAMAT_NOMOR =
    '443.42 / PEMBERITAHUAN-{{nomor_laporan}} / PKM';
export const DEFAULT_CAMAT_SIFAT = 'Segera / Penting';
export const DEFAULT_CAMAT_LAMPIRAN = '';
export const DEFAULT_CAMAT_PERIHAL =
    'Pemberitahuan Penanggulangan Fokus Kasus DBD';
export const DEFAULT_CAMAT_KEPADA =
    '1. Camat {{kecamatan}}\n2. Lurah / Kepala Desa {{kelurahan}}\ndi Tempat';
export const DEFAULT_CAMAT_SALAM = 'Dengan hormat,';
export const DEFAULT_CAMAT_PEMBUKA =
    'Berdasarkan hasil Penyelidikan Epidemiologi (PE) atas kasus Demam Berdarah Dengue (DBD) nomor laporan {{nomor_laporan}} di wilayah Kelurahan {{kelurahan}}, Kecamatan {{kecamatan}}, bersama ini kami sampaikan ringkasan situasi penularan dan rencana tindakan penanggulangan fokus di lapangan:';
export const DEFAULT_CAMAT_DUKUNGAN_TITLE =
    'Mohon dukungan Pemerintah Kecamatan, Kelurahan, serta Pengurus RT/RW setempat untuk:';
export const DEFAULT_CAMAT_DUKUNGAN_BODY =
    '1. Menggerakkan masyarakat melaksanakan Pemberantasan Sarang Nyamuk (PSN) 3M Plus serentak di sekitar lokasi kasus (radius 100–200 meter).\n2. Mengamankan makanan, minuman, peralatan makan, serta hewan peliharaan apabila dilaksanakan pengasapan (fogging).\n3. Membantu pemantauan warga sekitar yang mengalami demam mendadak untuk segera memeriksakan diri ke Puskesmas.';
export const DEFAULT_CAMAT_PENUTUP =
    'Demikian pemberitahuan ini kami sampaikan. Atas kerja sama dan dukungannya kami ucapkan terima kasih.';

export const DEFAULT_SRIKANDI_TANGGAL = '${tanggal_naskah}';
export const DEFAULT_SRIKANDI_NOMOR = '${nomor_naskah}';
export const DEFAULT_SRIKANDI_SIFAT = '${sifat}';
export const DEFAULT_SRIKANDI_LAMPIRAN =
    '1 (satu) berkas (Formulir PE / Pemeriksaan Jentik)';
export const DEFAULT_SRIKANDI_HAL = '${hal}';
export const DEFAULT_SRIKANDI_KEPADA_PREFIX = 'Yth.';
export const DEFAULT_SRIKANDI_TUJUAN = '${jabatan_tujuan}';
export const DEFAULT_SRIKANDI_SALAM = 'Dengan hormat,';
export const DEFAULT_SRIKANDI_PEMBUKA =
    'Bersama ini kami beritahukan bahwa berdasarkan hasil penyelidikan kami di lokasi penderita dan bangunan di sekitar tempat tinggal penderita DBD:';
export const DEFAULT_SRIKANDI_TL_TITLE = 'Kesimpulan & Rencana Tindak Lanjut:';
export const DEFAULT_SRIKANDI_PENUTUP =
    'Sehubungan dengan hal tersebut di atas, mohon agar Bapak/Ibu dapat berperan serta dan membantu kelancaran pelaksanaan kegiatan tersebut.\nAtas perhatian dan kerja samanya kami ucapkan terima kasih.';
export const DEFAULT_SRIKANDI_JABATAN_PENGIRIM = '${jabatan_pengirim},';
export const DEFAULT_SRIKANDI_TTD_PLACEHOLDER = '${ttd_pengirim}';
export const DEFAULT_SRIKANDI_NAMA_PENGIRIM = '${nama_pengirim}';
export const DEFAULT_SRIKANDI_PANGKAT_PENGIRIM = '${pangkat_pengirim}';
export const DEFAULT_SRIKANDI_NIP_PENGIRIM = 'NIP. ${nip_pengirim}';
export const DEFAULT_SRIKANDI_TEMBUSAN_TITLE = 'Tembusan:';
export const DEFAULT_SRIKANDI_ELECTRONIC_FOOTER =
    'Dokumen ini telah ditandatangani secara elektronik menggunakan sertifikat elektronik yang diterbitkan oleh Balai Sertifikasi Elektronik (BSrE), BSSN.';

export const PE_LETTER_VARIABLES = [
    { token: '{{nomor_laporan}}', label: 'No. Laporan' },
    { token: '{{faskes}}', label: 'RS / Faskes' },
    { token: '{{nama_pasien}}', label: 'Nama Pasien' },
    { token: '{{umur}}', label: 'Umur' },
    { token: '{{nik}}', label: 'NIK Pasien' },
    { token: '{{jenis_kelamin}}', label: 'Jenis Kelamin' },
    { token: '{{nama_kk}}', label: 'Nama Kepala Keluarga' },
    { token: '{{alamat}}', label: 'Alamat Pasien' },
    { token: '{{rt}}', label: 'RT' },
    { token: '{{rw}}', label: 'RW' },
    { token: '{{rt_rw}}', label: 'RT/RW' },
    { token: '{{kelurahan}}', label: 'Kelurahan' },
    { token: '{{kecamatan}}', label: 'Kecamatan' },
    { token: '{{kota}}', label: 'Kota/Kab' },
    { token: '{{puskesmas}}', label: 'Puskesmas' },
    { token: '{{tanggal_pe}}', label: 'Tanggal PE' },
    { token: '{{tanggal_fogging}}', label: 'Tanggal Rencana Fogging' },
    { token: '{{abj}}', label: 'ABJ (%)' },
    { token: '{{hi}}', label: 'HI (%)' },
    { token: '{{ci}}', label: 'CI (%)' },
    { token: '{{bi}}', label: 'BI (%)' },
    { token: '{{rumah_diperiksa}}', label: 'Rumah Diperiksa' },
    { token: '{{rumah_positif}}', label: 'Rumah Positif' },
    { token: '{{status_risiko}}', label: 'Status Risiko' },
    { token: '{{petugas_pe}}', label: 'Nama Petugas PE' },
    { token: '{{kepala_puskesmas}}', label: 'Kepala Puskesmas' },
] as const;

export const SRIKANDI_TTE_VARIABLES = [
    { token: '${nomor_naskah}', label: 'Nomor Naskah' },
    { token: '${tanggal_naskah}', label: 'Tanggal Naskah' },
    { token: '${sifat}', label: 'Sifat Surat' },
    { token: '${hal}', label: 'Hal / Perihal' },
    { token: '${lampiran}', label: 'Lampiran' },
    { token: '${jabatan_tujuan}', label: 'Jabatan Tujuan' },
    { token: '${jabatan_pengirim}', label: 'Jabatan Pengirim' },
    { token: '${ttd_pengirim}', label: 'TTD Elektronik (QR)' },
    { token: '${nama_pengirim}', label: 'Nama Pengirim' },
    { token: '${pangkat_pengirim}', label: 'Pangkat / Golongan' },
    { token: '${nip_pengirim}', label: 'NIP Pengirim' },
    { token: '${tembusan}', label: 'Tembusan' },
] as const;

export function interpolatePeLetterTemplate(
    template: string,
    vars: Record<string, string | number | null | undefined>,
): string {
    if (!template) return '';
    return template.replace(/\{\{([a-z0-9_]+)\}\}/gi, (match, key: string) => {
        const lower = key.toLowerCase();
        if (Object.hasOwn(vars, lower)) {
            const val = vars[lower];
            if (
                val !== null &&
                val !== undefined &&
                String(val).trim() !== ''
            ) {
                return String(val);
            }
            return '-';
        }
        return match;
    });
}

export const PE_IMAGE_MAX_LENGTH = 260_000;
export const PE_BANNER_MAX_LENGTH = 550_000;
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

export function isValidPeBannerDataUrl(val: unknown): val is string {
    return (
        typeof val === 'string' &&
        val.length > 0 &&
        val.length <= PE_BANNER_MAX_LENGTH &&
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

const optionalPeBannerDataUrl = z
    .string()
    .trim()
    .max(
        PE_BANNER_MAX_LENGTH,
        'Ukuran banner kop surat terlalu besar (maksimal ~400KB)',
    )
    .refine(
        (val) => val === '' || PE_IMAGE_DATA_URL_REGEX.test(val),
        'Gambar banner kop harus berformat PNG atau JPEG yang valid',
    )
    .optional();

export type PeKopMode = 'text' | 'banner';
export type PeKopAlign = 'center' | 'left';
export type PeKopBorderStyle = 'double' | 'single' | 'thick' | 'none';
export type PeKopFontScale = 'sm' | 'md' | 'lg';
export type PeKopLogoSize = 'sm' | 'md' | 'lg';
export type PeKopWeight = 'bold' | 'normal';
export type PeDocFontFamily = 'Helvetica' | 'Times-Roman';
export type PeBodyFontSize = 'sm' | 'md' | 'lg';
export type PeSignerMode = 'head_only' | 'both';

export type PeLetterhead = {
    kopMode?: PeKopMode;
    kopBannerDataUrl?: string;
    kopLine1?: string;
    kopLine2?: string;
    kopLine3?: string;
    kopSub?: string;
    kopLogoDataUrl?: string;
    kopLogoRightDataUrl?: string;
    kopLogoSize?: PeKopLogoSize;
    kopLine12Weight?: PeKopWeight;
    kopAlign?: PeKopAlign;
    kopBorderStyle?: PeKopBorderStyle;
    kopFontScale?: PeKopFontScale;
    docFontFamily?: PeDocFontFamily;
    bodyFontSize?: PeBodyFontSize;
    showFooter?: boolean;
    footerText?: string;
    signatureCity?: string;
    letterDateText?: string;
    headPrefix?: string;
    headTitle?: string;
    officerTitle?: string;
    lampiranOfficerTitle?: string;
    headSignatureDataUrl?: string;
    officerSignatureDataUrl?: string;
    peFormTitle?: string;
    peFormSubtitle?: string;
    peBlankoSubtitle?: string;
    peLampiranTag?: string;
    peLampiranTitle?: string;
    peLampiranSubtitle?: string;
    peLampiranFootnote?: string;
    peCustomNotes?: string;
    kadinkesNomor?: string;
    kadinkesLampiran?: string;
    kadinkesSifat?: string;
    kadinkesPerihal?: string;
    kadinkesKepadaPrefix?: string;
    kadinkesKepada?: string;
    kadinkesSalam?: string;
    kadinkesPembuka?: string;
    kadinkesShowTable?: boolean;
    kadinkesShowTindakLanjutBox?: boolean;
    kadinkesTindakLanjutTitle?: string;
    kadinkesTindakLanjutBody?: string;
    kadinkesIsiTambahan?: string;
    kadinkesPenutup?: string;
    kadinkesTembusanTitle?: string;
    kadinkesTembusan?: string;
    kadinkesSignerMode?: PeSignerMode;
    camatNomor?: string;
    camatSifat?: string;
    camatLampiran?: string;
    camatPerihal?: string;
    camatKepadaPrefix?: string;
    camatKepada?: string;
    camatSalam?: string;
    camatPembuka?: string;
    camatShowTable?: boolean;
    camatShowDukunganBox?: boolean;
    camatDukunganTitle?: string;
    camatDukunganBody?: string;
    camatIsiTambahan?: string;
    camatPenutup?: string;
    camatTembusanTitle?: string;
    camatTembusan?: string;
    camatSignerMode?: PeSignerMode;
    srikandiTanggalText?: string;
    srikandiNomor?: string;
    srikandiSifat?: string;
    srikandiLampiran?: string;
    srikandiHal?: string;
    srikandiKepadaPrefix?: string;
    srikandiTujuan?: string;
    srikandiTujuanKota?: string;
    srikandiSalam?: string;
    srikandiPembuka?: string;
    srikandiShowCaseDetails?: boolean;
    srikandiFoggingDateText?: string;
    srikandiIncludeLampiranJentik?: boolean;
    srikandiShowTable?: boolean;
    srikandiShowTindakLanjutBox?: boolean;
    srikandiTindakLanjutTitle?: string;
    srikandiTindakLanjutBody?: string;
    srikandiIsiTambahan?: string;
    srikandiPenutup?: string;
    srikandiJabatanPengirim?: string;
    srikandiTtdPlaceholder?: string;
    srikandiNamaPengirim?: string;
    srikandiPangkatPengirim?: string;
    srikandiNipPengirim?: string;
    srikandiTembusanTitle?: string;
    srikandiTembusan?: string;
    srikandiShowElectronicFooter?: boolean;
    srikandiElectronicFooterText?: string;
};

export type PeDocumentDefaults = PeLetterhead & {
    officerName?: string;
    officerNip?: string;
    headOfPuskesmasName?: string;
    headOfPuskesmasNip?: string;
};

export type ResolvedPeDocumentMeta = {
    kopMode: PeKopMode;
    kopBannerDataUrl: string | null;
    kopLine1: string;
    kopLine2: string;
    kopLine3: string;
    kopSub: string;
    kopLogoDataUrl: string | null;
    kopLogoRightDataUrl: string | null;
    kopLogoSize: PeKopLogoSize;
    kopLine12Weight: PeKopWeight;
    kopAlign: PeKopAlign;
    kopBorderStyle: PeKopBorderStyle;
    kopFontScale: PeKopFontScale;
    docFontFamily: PeDocFontFamily;
    bodyFontSize: PeBodyFontSize;
    showFooter: boolean;
    footerText: string;
    signatureCity: string;
    letterDateText: string;
    headPrefix: string;
    headTitle: string;
    officerTitle: string;
    lampiranOfficerTitle: string;
    officerName: string;
    officerNip: string;
    headOfPuskesmasName: string;
    headOfPuskesmasNip: string;
    headSignatureDataUrl: string | null;
    officerSignatureDataUrl: string | null;
    headUnitLabel: string;
    hasCustomLetterhead: boolean;
    peFormTitle: string;
    peFormSubtitle: string;
    peBlankoSubtitle: string;
    peLampiranTag: string;
    peLampiranTitle: string;
    peLampiranSubtitle: string;
    peLampiranFootnote: string;
    peCustomNotes: string;
    kadinkesNomor: string;
    kadinkesLampiran: string;
    kadinkesSifat: string;
    kadinkesPerihal: string;
    kadinkesKepadaPrefix: string;
    kadinkesKepada: string;
    kadinkesSalam: string;
    kadinkesPembuka: string;
    kadinkesShowTable: boolean;
    kadinkesShowTindakLanjutBox: boolean;
    kadinkesTindakLanjutTitle: string;
    kadinkesTindakLanjutBody: string;
    kadinkesIsiTambahan: string;
    kadinkesPenutup: string;
    kadinkesTembusanTitle: string;
    kadinkesTembusan: string;
    kadinkesSignerMode: PeSignerMode;
    camatNomor: string;
    camatSifat: string;
    camatLampiran: string;
    camatPerihal: string;
    camatKepadaPrefix: string;
    camatKepada: string;
    camatSalam: string;
    camatPembuka: string;
    camatShowTable: boolean;
    camatShowDukunganBox: boolean;
    camatDukunganTitle: string;
    camatDukunganBody: string;
    camatIsiTambahan: string;
    camatPenutup: string;
    camatTembusanTitle: string;
    camatTembusan: string;
    camatSignerMode: PeSignerMode;
    srikandiTanggalText: string;
    srikandiNomor: string;
    srikandiSifat: string;
    srikandiLampiran: string;
    srikandiHal: string;
    srikandiKepadaPrefix: string;
    srikandiTujuan: string;
    srikandiTujuanKota: string;
    srikandiSalam: string;
    srikandiPembuka: string;
    srikandiShowCaseDetails: boolean;
    srikandiFoggingDateText: string;
    srikandiIncludeLampiranJentik: boolean;
    srikandiShowTable: boolean;
    srikandiShowTindakLanjutBox: boolean;
    srikandiTindakLanjutTitle: string;
    srikandiTindakLanjutBody: string;
    srikandiIsiTambahan: string;
    srikandiPenutup: string;
    srikandiJabatanPengirim: string;
    srikandiTtdPlaceholder: string;
    srikandiNamaPengirim: string;
    srikandiPangkatPengirim: string;
    srikandiNipPengirim: string;
    srikandiTembusanTitle: string;
    srikandiTembusan: string;
    srikandiShowElectronicFooter: boolean;
    srikandiElectronicFooterText: string;
};

export const peLetterheadSchema = z.object({
    kopMode: z.enum(['text', 'banner']).optional(),
    kopBannerDataUrl: optionalPeBannerDataUrl,
    kopLine1: z
        .string()
        .trim()
        .max(160, 'Baris 1 kop maksimal 160 karakter')
        .optional(),
    kopLine2: z
        .string()
        .trim()
        .max(160, 'Baris 2 kop maksimal 160 karakter')
        .optional(),
    kopLine3: z
        .string()
        .trim()
        .max(160, 'Baris 3 kop maksimal 160 karakter')
        .optional(),
    kopSub: z
        .string()
        .trim()
        .max(600, 'Sub-judul kop maksimal 600 karakter')
        .optional(),
    kopLogoDataUrl: optionalPeImageDataUrl,
    kopLogoRightDataUrl: optionalPeImageDataUrl,
    kopLogoSize: z.enum(['sm', 'md', 'lg']).optional(),
    kopLine12Weight: z.enum(['bold', 'normal']).optional(),
    kopAlign: z.enum(['center', 'left']).optional(),
    kopBorderStyle: z.enum(['double', 'single', 'thick', 'none']).optional(),
    kopFontScale: z.enum(['sm', 'md', 'lg']).optional(),
    docFontFamily: z.enum(['Helvetica', 'Times-Roman']).optional(),
    bodyFontSize: z.enum(['sm', 'md', 'lg']).optional(),
    showFooter: z.boolean().optional(),
    footerText: z
        .string()
        .trim()
        .max(180, 'Teks footer maksimal 180 karakter')
        .optional(),
    signatureCity: z
        .string()
        .trim()
        .max(80, 'Kota tempat TTD maksimal 80 karakter')
        .optional(),
    letterDateText: z
        .string()
        .trim()
        .max(80, 'Tanggal surat khusus maksimal 80 karakter')
        .optional(),
    headPrefix: z
        .string()
        .trim()
        .max(80, 'Label pengesahan maksimal 80 karakter')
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
    lampiranOfficerTitle: z
        .string()
        .trim()
        .max(120, 'Jabatan petugas lampiran maksimal 120 karakter')
        .optional(),
    headSignatureDataUrl: optionalPeImageDataUrl,
    officerSignatureDataUrl: optionalPeImageDataUrl,
    peFormTitle: z
        .string()
        .trim()
        .max(200, 'Judul formulir PE maksimal 200 karakter')
        .optional(),
    peFormSubtitle: z
        .string()
        .trim()
        .max(240, 'Sub-judul formulir PE maksimal 240 karakter')
        .optional(),
    peBlankoSubtitle: z
        .string()
        .trim()
        .max(240, 'Sub-judul blanko maksimal 240 karakter')
        .optional(),
    peLampiranTag: z
        .string()
        .trim()
        .max(120, 'Label lampiran maksimal 120 karakter')
        .optional(),
    peLampiranTitle: z
        .string()
        .trim()
        .max(200, 'Judul lampiran maksimal 200 karakter')
        .optional(),
    peLampiranSubtitle: z
        .string()
        .trim()
        .max(240, 'Sub-judul lampiran maksimal 240 karakter')
        .optional(),
    peLampiranFootnote: z
        .string()
        .trim()
        .max(400, 'Catatan kaki lampiran maksimal 400 karakter')
        .optional(),
    peCustomNotes: z
        .string()
        .trim()
        .max(1500, 'Catatan khusus formulir maksimal 1500 karakter')
        .optional(),
    kadinkesNomor: z
        .string()
        .trim()
        .max(160, 'Nomor surat Kadinkes maksimal 160 karakter')
        .optional(),
    kadinkesLampiran: z
        .string()
        .trim()
        .max(160, 'Lampiran surat Kadinkes maksimal 160 karakter')
        .optional(),
    kadinkesSifat: z
        .string()
        .trim()
        .max(80, 'Sifat surat Kadinkes maksimal 80 karakter')
        .optional(),
    kadinkesPerihal: z
        .string()
        .trim()
        .max(200, 'Perihal surat Kadinkes maksimal 200 karakter')
        .optional(),
    kadinkesKepadaPrefix: z
        .string()
        .trim()
        .max(80, 'Awalan tujuan maksimal 80 karakter')
        .optional(),
    kadinkesKepada: z
        .string()
        .trim()
        .max(300, 'Tujuan surat Kadinkes maksimal 300 karakter')
        .optional(),
    kadinkesSalam: z
        .string()
        .trim()
        .max(120, 'Salam pembuka maksimal 120 karakter')
        .optional(),
    kadinkesPembuka: z
        .string()
        .trim()
        .max(1500, 'Paragraf pembuka maksimal 1500 karakter')
        .optional(),
    kadinkesShowTable: z.boolean().optional(),
    kadinkesShowTindakLanjutBox: z.boolean().optional(),
    kadinkesTindakLanjutTitle: z
        .string()
        .trim()
        .max(160, 'Judul tindak lanjut maksimal 160 karakter')
        .optional(),
    kadinkesTindakLanjutBody: z
        .string()
        .trim()
        .max(1500, 'Isi tindak lanjut maksimal 1500 karakter')
        .optional(),
    kadinkesIsiTambahan: z
        .string()
        .trim()
        .max(3000, 'Isi tambahan maksimal 3000 karakter')
        .optional(),
    kadinkesPenutup: z
        .string()
        .trim()
        .max(1000, 'Paragraf penutup maksimal 1000 karakter')
        .optional(),
    kadinkesTembusanTitle: z
        .string()
        .trim()
        .max(120, 'Judul tembusan maksimal 120 karakter')
        .optional(),
    kadinkesTembusan: z
        .string()
        .trim()
        .max(500, 'Tembusan maksimal 500 karakter')
        .optional(),
    kadinkesSignerMode: z.enum(['head_only', 'both']).optional(),
    camatNomor: z
        .string()
        .trim()
        .max(160, 'Nomor surat Camat maksimal 160 karakter')
        .optional(),
    camatSifat: z
        .string()
        .trim()
        .max(80, 'Sifat surat Camat maksimal 80 karakter')
        .optional(),
    camatLampiran: z
        .string()
        .trim()
        .max(160, 'Lampiran surat Camat maksimal 160 karakter')
        .optional(),
    camatPerihal: z
        .string()
        .trim()
        .max(200, 'Perihal surat Camat maksimal 200 karakter')
        .optional(),
    camatKepadaPrefix: z
        .string()
        .trim()
        .max(80, 'Awalan tujuan maksimal 80 karakter')
        .optional(),
    camatKepada: z
        .string()
        .trim()
        .max(300, 'Tujuan surat Camat maksimal 300 karakter')
        .optional(),
    camatSalam: z
        .string()
        .trim()
        .max(120, 'Salam pembuka maksimal 120 karakter')
        .optional(),
    camatPembuka: z
        .string()
        .trim()
        .max(1500, 'Paragraf pembuka maksimal 1500 karakter')
        .optional(),
    camatShowTable: z.boolean().optional(),
    camatShowDukunganBox: z.boolean().optional(),
    camatDukunganTitle: z
        .string()
        .trim()
        .max(200, 'Judul dukungan maksimal 200 karakter')
        .optional(),
    camatDukunganBody: z
        .string()
        .trim()
        .max(2000, 'Isi dukungan maksimal 2000 karakter')
        .optional(),
    camatIsiTambahan: z
        .string()
        .trim()
        .max(3000, 'Isi tambahan maksimal 3000 karakter')
        .optional(),
    camatPenutup: z
        .string()
        .trim()
        .max(1000, 'Paragraf penutup maksimal 1000 karakter')
        .optional(),
    camatTembusanTitle: z
        .string()
        .trim()
        .max(120, 'Judul tembusan maksimal 120 karakter')
        .optional(),
    camatTembusan: z
        .string()
        .trim()
        .max(500, 'Tembusan maksimal 500 karakter')
        .optional(),
    camatSignerMode: z.enum(['head_only', 'both']).optional(),
    srikandiTanggalText: z
        .string()
        .trim()
        .max(120, 'Tanggal SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiNomor: z
        .string()
        .trim()
        .max(160, 'Nomor SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiSifat: z
        .string()
        .trim()
        .max(80, 'Sifat SRIKANDI maksimal 80 karakter')
        .optional(),
    srikandiLampiran: z
        .string()
        .trim()
        .max(160, 'Lampiran SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiHal: z
        .string()
        .trim()
        .max(200, 'Hal SRIKANDI maksimal 200 karakter')
        .optional(),
    srikandiKepadaPrefix: z
        .string()
        .trim()
        .max(80, 'Awalan tujuan SRIKANDI maksimal 80 karakter')
        .optional(),
    srikandiTujuan: z
        .string()
        .trim()
        .max(300, 'Tujuan SRIKANDI maksimal 300 karakter')
        .optional(),
    srikandiTujuanKota: z
        .string()
        .trim()
        .max(120, 'Kota tujuan SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiSalam: z
        .string()
        .trim()
        .max(120, 'Salam pembuka SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiPembuka: z
        .string()
        .trim()
        .max(2500, 'Isi pembuka SRIKANDI maksimal 2500 karakter')
        .optional(),
    srikandiShowCaseDetails: z.boolean().optional(),
    srikandiFoggingDateText: z
        .string()
        .trim()
        .max(120, 'Tanggal rencana fogging SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiIncludeLampiranJentik: z.boolean().optional(),
    srikandiShowTable: z.boolean().optional(),
    srikandiShowTindakLanjutBox: z.boolean().optional(),
    srikandiTindakLanjutTitle: z
        .string()
        .trim()
        .max(160, 'Judul tindak lanjut SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiTindakLanjutBody: z
        .string()
        .trim()
        .max(1500, 'Isi tindak lanjut SRIKANDI maksimal 1500 karakter')
        .optional(),
    srikandiIsiTambahan: z
        .string()
        .trim()
        .max(3000, 'Isi tambahan SRIKANDI maksimal 3000 karakter')
        .optional(),
    srikandiPenutup: z
        .string()
        .trim()
        .max(1000, 'Paragraf penutup SRIKANDI maksimal 1000 karakter')
        .optional(),
    srikandiJabatanPengirim: z
        .string()
        .trim()
        .max(160, 'Jabatan pengirim SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiTtdPlaceholder: z
        .string()
        .trim()
        .max(120, 'Placeholder TTD SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiNamaPengirim: z
        .string()
        .trim()
        .max(160, 'Nama pengirim SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiPangkatPengirim: z
        .string()
        .trim()
        .max(160, 'Pangkat pengirim SRIKANDI maksimal 160 karakter')
        .optional(),
    srikandiNipPengirim: z
        .string()
        .trim()
        .max(120, 'NIP pengirim SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiTembusanTitle: z
        .string()
        .trim()
        .max(120, 'Judul tembusan SRIKANDI maksimal 120 karakter')
        .optional(),
    srikandiTembusan: z
        .string()
        .trim()
        .max(500, 'Tembusan SRIKANDI maksimal 500 karakter')
        .optional(),
    srikandiShowElectronicFooter: z.boolean().optional(),
    srikandiElectronicFooterText: z
        .string()
        .trim()
        .max(300, 'Catatan kaki BSrE maksimal 300 karakter')
        .optional(),
});

export const updatePeDocumentMetaSchema = peLetterheadSchema.extend({
    officerName: z
        .string()
        .trim()
        .min(2, 'Nama petugas PE minimal 2 karakter')
        .max(120, 'Nama petugas PE maksimal 120 karakter'),
    officerNip: z
        .string()
        .trim()
        .max(40, 'NIP petugas maksimal 40 karakter')
        .optional(),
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

export type UpdatePeDocumentMetaInput = z.infer<
    typeof updatePeDocumentMetaSchema
>;

export const savePuskesmasPeDefaultsSchema = peLetterheadSchema.extend({
    institutionId: z.uuid('Institusi tidak valid').optional().nullable(),
    officerName: z
        .string()
        .trim()
        .max(120, 'Nama petugas PE maksimal 120 karakter')
        .optional(),
    officerNip: z
        .string()
        .trim()
        .max(40, 'NIP petugas maksimal 40 karakter')
        .optional(),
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

function pickNonEmpty(
    ...candidates: Array<string | null | undefined>
): string | undefined {
    for (const c of candidates) {
        if (typeof c === 'string') {
            const trimmed = c.trim();
            if (trimmed.length > 0) return trimmed;
        }
    }
    return undefined;
}

type PeImageKey =
    | 'kopLogoDataUrl'
    | 'kopLogoRightDataUrl'
    | 'headSignatureDataUrl'
    | 'officerSignatureDataUrl';

function resolvePeImageField(
    rawLetterhead: Record<string, unknown> | null,
    defaults: PeDocumentDefaults | null | undefined,
    key: PeImageKey,
): string | null {
    if (rawLetterhead && Object.hasOwn(rawLetterhead, key)) {
        const val = rawLetterhead[key];
        if (val === '') return null;
        if (isValidPeImageDataUrl(val)) return val;
    }
    const fallback = defaults?.[key];
    return isValidPeImageDataUrl(fallback) ? fallback : null;
}

function resolvePeBannerField(
    rawLetterhead: Record<string, unknown> | null,
    defaults: PeDocumentDefaults | null | undefined,
): string | null {
    if (rawLetterhead && Object.hasOwn(rawLetterhead, 'kopBannerDataUrl')) {
        const val = rawLetterhead.kopBannerDataUrl;
        if (val === '') return null;
        if (isValidPeBannerDataUrl(val)) return val;
    }
    const fallback = defaults?.kopBannerDataUrl;
    return isValidPeBannerDataUrl(fallback) ? fallback : null;
}

function resolveClearableText(
    rawLetterhead: Record<string, unknown> | null,
    defaults: PeDocumentDefaults | null | undefined,
    key:
        | 'kadinkesKepadaPrefix'
        | 'kadinkesLampiran'
        | 'camatKepadaPrefix'
        | 'camatSifat'
        | 'srikandiSifat'
        | 'srikandiLampiran'
        | 'srikandiKepadaPrefix'
        | 'srikandiSalam'
        | 'srikandiPangkatPengirim'
        | 'srikandiNipPengirim',
    fallback: string,
): string {
    if (rawLetterhead && Object.hasOwn(rawLetterhead, key)) {
        const val = rawLetterhead[key];
        if (typeof val === 'string') return val.trim();
    }
    if (defaults && Object.hasOwn(defaults, key)) {
        const val = defaults[key];
        if (typeof val === 'string') return val.trim();
    }
    return fallback;
}

function normalizeKopMode(val: unknown): PeKopMode | undefined {
    return val === 'text' || val === 'banner' ? val : undefined;
}
function normalizeKopAlign(val: unknown): PeKopAlign | undefined {
    return val === 'center' || val === 'left' ? val : undefined;
}
function normalizeKopBorderStyle(val: unknown): PeKopBorderStyle | undefined {
    return val === 'double' ||
        val === 'single' ||
        val === 'thick' ||
        val === 'none'
        ? val
        : undefined;
}
function normalizeKopFontScale(val: unknown): PeKopFontScale | undefined {
    return val === 'sm' || val === 'md' || val === 'lg' ? val : undefined;
}
function normalizeKopLogoSize(val: unknown): PeKopLogoSize | undefined {
    return val === 'sm' || val === 'md' || val === 'lg' ? val : undefined;
}
function normalizeKopWeight(val: unknown): PeKopWeight | undefined {
    return val === 'bold' || val === 'normal' ? val : undefined;
}
function normalizeDocFontFamily(val: unknown): PeDocFontFamily | undefined {
    return val === 'Helvetica' || val === 'Times-Roman' ? val : undefined;
}
function normalizeBodyFontSize(val: unknown): PeBodyFontSize | undefined {
    return val === 'sm' || val === 'md' || val === 'lg' ? val : undefined;
}
function normalizeSignerMode(val: unknown): PeSignerMode | undefined {
    return val === 'head_only' || val === 'both' ? val : undefined;
}

export function extractPeLetterhead(formData: unknown): PeLetterhead {
    if (!formData || typeof formData !== 'object') return {};
    const raw = (formData as Record<string, unknown>).letterhead;
    if (!raw || typeof raw !== 'object') return {};
    const obj = raw as Record<string, unknown>;
    const pickText = (k: string) =>
        typeof obj[k] === 'string' ? obj[k].trim() || undefined : undefined;
    const pickClearable = (k: string) =>
        typeof obj[k] === 'string' ? obj[k].trim() : undefined;
    const pickBool = (k: string) =>
        typeof obj[k] === 'boolean' ? (obj[k] as boolean) : undefined;
    const pickImg = (k: string) =>
        isValidPeImageDataUrl(obj[k]) ? (obj[k] as string) : undefined;
    return {
        kopMode: normalizeKopMode(obj.kopMode),
        kopBannerDataUrl: isValidPeBannerDataUrl(obj.kopBannerDataUrl)
            ? (obj.kopBannerDataUrl as string)
            : undefined,
        kopLine1: pickText('kopLine1'),
        kopLine2: pickText('kopLine2'),
        kopLine3: pickText('kopLine3'),
        kopSub: pickText('kopSub'),
        kopLogoDataUrl: pickImg('kopLogoDataUrl'),
        kopLogoRightDataUrl: pickImg('kopLogoRightDataUrl'),
        kopLogoSize: normalizeKopLogoSize(obj.kopLogoSize),
        kopLine12Weight: normalizeKopWeight(obj.kopLine12Weight),
        kopAlign: normalizeKopAlign(obj.kopAlign),
        kopBorderStyle: normalizeKopBorderStyle(obj.kopBorderStyle),
        kopFontScale: normalizeKopFontScale(obj.kopFontScale),
        docFontFamily: normalizeDocFontFamily(obj.docFontFamily),
        bodyFontSize: normalizeBodyFontSize(obj.bodyFontSize),
        showFooter: pickBool('showFooter'),
        footerText: pickText('footerText'),
        signatureCity: pickText('signatureCity'),
        letterDateText: pickText('letterDateText'),
        headPrefix: pickText('headPrefix'),
        headTitle: pickText('headTitle'),
        officerTitle: pickText('officerTitle'),
        lampiranOfficerTitle: pickText('lampiranOfficerTitle'),
        headSignatureDataUrl: pickImg('headSignatureDataUrl'),
        officerSignatureDataUrl: pickImg('officerSignatureDataUrl'),
        peFormTitle: pickText('peFormTitle'),
        peFormSubtitle: pickText('peFormSubtitle'),
        peBlankoSubtitle: pickText('peBlankoSubtitle'),
        peLampiranTag: pickText('peLampiranTag'),
        peLampiranTitle: pickText('peLampiranTitle'),
        peLampiranSubtitle: pickText('peLampiranSubtitle'),
        peLampiranFootnote: pickText('peLampiranFootnote'),
        peCustomNotes: pickText('peCustomNotes'),
        kadinkesNomor: pickText('kadinkesNomor'),
        kadinkesLampiran: pickClearable('kadinkesLampiran'),
        kadinkesSifat: pickText('kadinkesSifat'),
        kadinkesPerihal: pickText('kadinkesPerihal'),
        kadinkesKepadaPrefix: pickClearable('kadinkesKepadaPrefix'),
        kadinkesKepada: pickText('kadinkesKepada'),
        kadinkesSalam: pickText('kadinkesSalam'),
        kadinkesPembuka: pickText('kadinkesPembuka'),
        kadinkesShowTable: pickBool('kadinkesShowTable'),
        kadinkesShowTindakLanjutBox: pickBool('kadinkesShowTindakLanjutBox'),
        kadinkesTindakLanjutTitle: pickText('kadinkesTindakLanjutTitle'),
        kadinkesTindakLanjutBody: pickText('kadinkesTindakLanjutBody'),
        kadinkesIsiTambahan: pickText('kadinkesIsiTambahan'),
        kadinkesPenutup: pickText('kadinkesPenutup'),
        kadinkesTembusanTitle: pickText('kadinkesTembusanTitle'),
        kadinkesTembusan: pickText('kadinkesTembusan'),
        kadinkesSignerMode: normalizeSignerMode(obj.kadinkesSignerMode),
        camatNomor: pickText('camatNomor'),
        camatSifat: pickClearable('camatSifat'),
        camatLampiran: pickText('camatLampiran'),
        camatPerihal: pickText('camatPerihal'),
        camatKepadaPrefix: pickClearable('camatKepadaPrefix'),
        camatKepada: pickText('camatKepada'),
        camatSalam: pickText('camatSalam'),
        camatPembuka: pickText('camatPembuka'),
        camatShowTable: pickBool('camatShowTable'),
        camatShowDukunganBox: pickBool('camatShowDukunganBox'),
        camatDukunganTitle: pickText('camatDukunganTitle'),
        camatDukunganBody: pickText('camatDukunganBody'),
        camatIsiTambahan: pickText('camatIsiTambahan'),
        camatPenutup: pickText('camatPenutup'),
        camatTembusanTitle: pickText('camatTembusanTitle'),
        camatTembusan: pickText('camatTembusan'),
        camatSignerMode: normalizeSignerMode(obj.camatSignerMode),
        srikandiTanggalText: pickText('srikandiTanggalText'),
        srikandiNomor: pickText('srikandiNomor'),
        srikandiSifat: pickClearable('srikandiSifat'),
        srikandiLampiran: pickClearable('srikandiLampiran'),
        srikandiHal: pickText('srikandiHal'),
        srikandiKepadaPrefix: pickClearable('srikandiKepadaPrefix'),
        srikandiTujuan: pickText('srikandiTujuan'),
        srikandiTujuanKota: pickText('srikandiTujuanKota'),
        srikandiSalam: pickClearable('srikandiSalam'),
        srikandiPembuka: pickText('srikandiPembuka'),
        srikandiShowCaseDetails: pickBool('srikandiShowCaseDetails'),
        srikandiFoggingDateText: pickText('srikandiFoggingDateText'),
        srikandiIncludeLampiranJentik: pickBool(
            'srikandiIncludeLampiranJentik',
        ),
        srikandiShowTable: pickBool('srikandiShowTable'),
        srikandiShowTindakLanjutBox: pickBool('srikandiShowTindakLanjutBox'),
        srikandiTindakLanjutTitle: pickText('srikandiTindakLanjutTitle'),
        srikandiTindakLanjutBody: pickText('srikandiTindakLanjutBody'),
        srikandiIsiTambahan: pickText('srikandiIsiTambahan'),
        srikandiPenutup: pickText('srikandiPenutup'),
        srikandiJabatanPengirim: pickText('srikandiJabatanPengirim'),
        srikandiTtdPlaceholder: pickText('srikandiTtdPlaceholder'),
        srikandiNamaPengirim: pickText('srikandiNamaPengirim'),
        srikandiPangkatPengirim: pickClearable('srikandiPangkatPengirim'),
        srikandiNipPengirim: pickClearable('srikandiNipPengirim'),
        srikandiTembusanTitle: pickText('srikandiTembusanTitle'),
        srikandiTembusan: pickText('srikandiTembusan'),
        srikandiShowElectronicFooter: pickBool('srikandiShowElectronicFooter'),
        srikandiElectronicFooterText: pickText('srikandiElectronicFooterText'),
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
        typeof (params.formData as Record<string, unknown>).letterhead ===
            'object'
            ? ((params.formData as Record<string, unknown>)
                  .letterhead as Record<string, unknown>)
            : null;
    const explicit = extractPeLetterhead(params.formData);
    const auto = buildAutoPeLetterhead(params.kota, params.puskesmasName);
    const defaults = params.defaults;

    const kopMode: PeKopMode = explicit.kopMode ?? defaults?.kopMode ?? 'text';
    const kopBannerDataUrl = resolvePeBannerField(rawLetterhead, defaults);
    const kopLine1 =
        pickNonEmpty(explicit.kopLine1, defaults?.kopLine1) ?? auto.kopLine1;
    const kopLine2 =
        pickNonEmpty(explicit.kopLine2, defaults?.kopLine2) ?? auto.kopLine2;
    const customKop3 = pickNonEmpty(explicit.kopLine3, defaults?.kopLine3);
    const kopLine3 = customKop3 ?? auto.kopLine3;
    const kopSub =
        pickNonEmpty(explicit.kopSub, defaults?.kopSub) ?? auto.kopSub;

    const kopLogoSize: PeKopLogoSize =
        explicit.kopLogoSize ?? defaults?.kopLogoSize ?? 'md';
    const kopLine12Weight: PeKopWeight =
        explicit.kopLine12Weight ?? defaults?.kopLine12Weight ?? 'bold';
    const kopAlign: PeKopAlign =
        explicit.kopAlign ?? defaults?.kopAlign ?? 'center';
    const kopBorderStyle: PeKopBorderStyle =
        explicit.kopBorderStyle ?? defaults?.kopBorderStyle ?? 'double';
    const kopFontScale: PeKopFontScale =
        explicit.kopFontScale ?? defaults?.kopFontScale ?? 'md';
    const docFontFamily: PeDocFontFamily =
        explicit.docFontFamily ?? defaults?.docFontFamily ?? 'Helvetica';
    const bodyFontSize: PeBodyFontSize =
        explicit.bodyFontSize ?? defaults?.bodyFontSize ?? 'md';
    const showFooter = explicit.showFooter ?? defaults?.showFooter ?? true;
    const footerText =
        pickNonEmpty(explicit.footerText, defaults?.footerText) ??
        DEFAULT_PE_FOOTER_TEXT;

    const officerName =
        pickNonEmpty(params.officerName, defaults?.officerName) ?? '—';
    const officerNip =
        pickNonEmpty(params.officerNip, defaults?.officerNip) ?? '';
    const headOfPuskesmasName =
        pickNonEmpty(
            params.headOfPuskesmasName,
            defaults?.headOfPuskesmasName,
        ) ?? '';
    const headOfPuskesmasNip =
        pickNonEmpty(params.headOfPuskesmasNip, defaults?.headOfPuskesmasNip) ??
        '';

    const headUnitLabel =
        customKop3 ??
        (params.puskesmasName?.trim()
            ? `UPTD ${params.puskesmasName.trim()}`
            : 'UPTD Puskesmas');

    const signatureCity =
        pickNonEmpty(
            explicit.signatureCity,
            defaults?.signatureCity,
            params.kota,
        ) ?? 'Setempat';
    const letterDateText =
        pickNonEmpty(explicit.letterDateText, defaults?.letterDateText) ?? '';
    const headPrefix =
        pickNonEmpty(explicit.headPrefix, defaults?.headPrefix) ??
        DEFAULT_PE_HEAD_PREFIX;
    const headTitle =
        pickNonEmpty(explicit.headTitle, defaults?.headTitle) ??
        `Kepala ${headUnitLabel}`;
    const officerTitle =
        pickNonEmpty(explicit.officerTitle, defaults?.officerTitle) ??
        DEFAULT_PE_OFFICER_TITLE;
    const lampiranOfficerTitle =
        pickNonEmpty(
            explicit.lampiranOfficerTitle,
            defaults?.lampiranOfficerTitle,
        ) ?? DEFAULT_PE_LAMPIRAN_OFFICER_TITLE;

    const kopLogoDataUrl = resolvePeImageField(
        rawLetterhead,
        defaults,
        'kopLogoDataUrl',
    );
    const kopLogoRightDataUrl = resolvePeImageField(
        rawLetterhead,
        defaults,
        'kopLogoRightDataUrl',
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

    const peFormTitle =
        pickNonEmpty(explicit.peFormTitle, defaults?.peFormTitle) ??
        DEFAULT_PE_FORM_TITLE;
    const peFormSubtitle =
        pickNonEmpty(explicit.peFormSubtitle, defaults?.peFormSubtitle) ??
        DEFAULT_PE_FORM_SUBTITLE;
    const peBlankoSubtitle =
        pickNonEmpty(explicit.peBlankoSubtitle, defaults?.peBlankoSubtitle) ??
        DEFAULT_PE_BLANKO_SUBTITLE;
    const peLampiranTag =
        pickNonEmpty(explicit.peLampiranTag, defaults?.peLampiranTag) ??
        DEFAULT_PE_LAMPIRAN_TAG;
    const peLampiranTitle =
        pickNonEmpty(explicit.peLampiranTitle, defaults?.peLampiranTitle) ??
        DEFAULT_PE_LAMPIRAN_TITLE;
    const peLampiranSubtitle =
        pickNonEmpty(
            explicit.peLampiranSubtitle,
            defaults?.peLampiranSubtitle,
        ) ?? DEFAULT_PE_LAMPIRAN_SUBTITLE;
    const peLampiranFootnote =
        pickNonEmpty(
            explicit.peLampiranFootnote,
            defaults?.peLampiranFootnote,
        ) ?? DEFAULT_PE_LAMPIRAN_FOOTNOTE;
    const peCustomNotes =
        pickNonEmpty(explicit.peCustomNotes, defaults?.peCustomNotes) ?? '';

    const kadinkesNomor =
        pickNonEmpty(explicit.kadinkesNomor, defaults?.kadinkesNomor) ??
        DEFAULT_KADINKES_NOMOR;
    const kadinkesLampiran = resolveClearableText(
        rawLetterhead,
        defaults,
        'kadinkesLampiran',
        DEFAULT_KADINKES_LAMPIRAN,
    );
    const kadinkesSifat =
        pickNonEmpty(explicit.kadinkesSifat, defaults?.kadinkesSifat) ??
        DEFAULT_KADINKES_SIFAT;
    const kadinkesPerihal =
        pickNonEmpty(explicit.kadinkesPerihal, defaults?.kadinkesPerihal) ??
        DEFAULT_KADINKES_PERIHAL;
    const kadinkesKepadaPrefix = resolveClearableText(
        rawLetterhead,
        defaults,
        'kadinkesKepadaPrefix',
        DEFAULT_KEPADA_PREFIX,
    );
    const kadinkesKepada =
        pickNonEmpty(explicit.kadinkesKepada, defaults?.kadinkesKepada) ??
        DEFAULT_KADINKES_KEPADA;
    const kadinkesSalam =
        pickNonEmpty(explicit.kadinkesSalam, defaults?.kadinkesSalam) ??
        DEFAULT_KADINKES_SALAM;
    const kadinkesPembuka =
        pickNonEmpty(explicit.kadinkesPembuka, defaults?.kadinkesPembuka) ??
        DEFAULT_KADINKES_PEMBUKA;
    const kadinkesShowTable =
        explicit.kadinkesShowTable ?? defaults?.kadinkesShowTable ?? true;
    const kadinkesShowTindakLanjutBox =
        explicit.kadinkesShowTindakLanjutBox ??
        defaults?.kadinkesShowTindakLanjutBox ??
        true;
    const kadinkesTindakLanjutTitle =
        pickNonEmpty(
            explicit.kadinkesTindakLanjutTitle,
            defaults?.kadinkesTindakLanjutTitle,
        ) ?? DEFAULT_KADINKES_TL_TITLE;
    const kadinkesTindakLanjutBody =
        pickNonEmpty(
            explicit.kadinkesTindakLanjutBody,
            defaults?.kadinkesTindakLanjutBody,
        ) ?? '';
    const kadinkesIsiTambahan =
        pickNonEmpty(
            explicit.kadinkesIsiTambahan,
            defaults?.kadinkesIsiTambahan,
        ) ?? '';
    const kadinkesPenutup =
        pickNonEmpty(explicit.kadinkesPenutup, defaults?.kadinkesPenutup) ??
        DEFAULT_KADINKES_PENUTUP;
    const kadinkesTembusanTitle =
        pickNonEmpty(
            explicit.kadinkesTembusanTitle,
            defaults?.kadinkesTembusanTitle,
        ) ?? DEFAULT_TEMBUSAN_TITLE;
    const kadinkesTembusan =
        pickNonEmpty(explicit.kadinkesTembusan, defaults?.kadinkesTembusan) ??
        '';
    const kadinkesSignerMode: PeSignerMode =
        explicit.kadinkesSignerMode ??
        defaults?.kadinkesSignerMode ??
        'head_only';

    const camatNomor =
        pickNonEmpty(explicit.camatNomor, defaults?.camatNomor) ??
        DEFAULT_CAMAT_NOMOR;
    const camatSifat = resolveClearableText(
        rawLetterhead,
        defaults,
        'camatSifat',
        DEFAULT_CAMAT_SIFAT,
    );
    const camatLampiran =
        pickNonEmpty(explicit.camatLampiran, defaults?.camatLampiran) ??
        DEFAULT_CAMAT_LAMPIRAN;
    const camatPerihal =
        pickNonEmpty(explicit.camatPerihal, defaults?.camatPerihal) ??
        DEFAULT_CAMAT_PERIHAL;
    const camatKepadaPrefix = resolveClearableText(
        rawLetterhead,
        defaults,
        'camatKepadaPrefix',
        DEFAULT_KEPADA_PREFIX,
    );
    const camatKepada =
        pickNonEmpty(explicit.camatKepada, defaults?.camatKepada) ??
        DEFAULT_CAMAT_KEPADA;
    const camatSalam =
        pickNonEmpty(explicit.camatSalam, defaults?.camatSalam) ??
        DEFAULT_CAMAT_SALAM;
    const camatPembuka =
        pickNonEmpty(explicit.camatPembuka, defaults?.camatPembuka) ??
        DEFAULT_CAMAT_PEMBUKA;
    const camatShowTable =
        explicit.camatShowTable ?? defaults?.camatShowTable ?? true;
    const camatShowDukunganBox =
        explicit.camatShowDukunganBox ?? defaults?.camatShowDukunganBox ?? true;
    const camatDukunganTitle =
        pickNonEmpty(
            explicit.camatDukunganTitle,
            defaults?.camatDukunganTitle,
        ) ?? DEFAULT_CAMAT_DUKUNGAN_TITLE;
    const camatDukunganBody =
        pickNonEmpty(explicit.camatDukunganBody, defaults?.camatDukunganBody) ??
        DEFAULT_CAMAT_DUKUNGAN_BODY;
    const camatIsiTambahan =
        pickNonEmpty(explicit.camatIsiTambahan, defaults?.camatIsiTambahan) ??
        '';
    const camatPenutup =
        pickNonEmpty(explicit.camatPenutup, defaults?.camatPenutup) ??
        DEFAULT_CAMAT_PENUTUP;
    const camatTembusanTitle =
        pickNonEmpty(
            explicit.camatTembusanTitle,
            defaults?.camatTembusanTitle,
        ) ?? DEFAULT_TEMBUSAN_TITLE;
    const camatTembusan =
        pickNonEmpty(explicit.camatTembusan, defaults?.camatTembusan) ?? '';
    const camatSignerMode: PeSignerMode =
        explicit.camatSignerMode ?? defaults?.camatSignerMode ?? 'both';

    const srikandiTanggalText =
        pickNonEmpty(
            explicit.srikandiTanggalText,
            defaults?.srikandiTanggalText,
        ) ?? DEFAULT_SRIKANDI_TANGGAL;
    const srikandiNomor =
        pickNonEmpty(explicit.srikandiNomor, defaults?.srikandiNomor) ??
        DEFAULT_SRIKANDI_NOMOR;
    const srikandiSifat = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiSifat',
        DEFAULT_SRIKANDI_SIFAT,
    );
    const srikandiLampiran = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiLampiran',
        DEFAULT_SRIKANDI_LAMPIRAN,
    );
    const srikandiHal =
        pickNonEmpty(explicit.srikandiHal, defaults?.srikandiHal) ??
        DEFAULT_SRIKANDI_HAL;
    const srikandiKepadaPrefix = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiKepadaPrefix',
        DEFAULT_SRIKANDI_KEPADA_PREFIX,
    );
    const srikandiTujuan =
        pickNonEmpty(explicit.srikandiTujuan, defaults?.srikandiTujuan) ??
        DEFAULT_SRIKANDI_TUJUAN;
    const srikandiTujuanKota =
        pickNonEmpty(
            explicit.srikandiTujuanKota,
            defaults?.srikandiTujuanKota,
        ) ?? '';
    const srikandiSalam = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiSalam',
        DEFAULT_SRIKANDI_SALAM,
    );
    const srikandiPembuka =
        pickNonEmpty(explicit.srikandiPembuka, defaults?.srikandiPembuka) ??
        DEFAULT_SRIKANDI_PEMBUKA;
    const srikandiShowCaseDetails =
        explicit.srikandiShowCaseDetails ??
        defaults?.srikandiShowCaseDetails ??
        true;
    const srikandiFoggingDateText =
        pickNonEmpty(
            explicit.srikandiFoggingDateText,
            defaults?.srikandiFoggingDateText,
        ) ?? '';
    const srikandiIncludeLampiranJentik =
        explicit.srikandiIncludeLampiranJentik ??
        defaults?.srikandiIncludeLampiranJentik ??
        true;
    const srikandiShowTable =
        explicit.srikandiShowTable ?? defaults?.srikandiShowTable ?? false;
    const srikandiShowTindakLanjutBox =
        explicit.srikandiShowTindakLanjutBox ??
        defaults?.srikandiShowTindakLanjutBox ??
        false;
    const srikandiTindakLanjutTitle =
        pickNonEmpty(
            explicit.srikandiTindakLanjutTitle,
            defaults?.srikandiTindakLanjutTitle,
        ) ?? DEFAULT_SRIKANDI_TL_TITLE;
    const srikandiTindakLanjutBody =
        pickNonEmpty(
            explicit.srikandiTindakLanjutBody,
            defaults?.srikandiTindakLanjutBody,
        ) ?? '';
    const srikandiIsiTambahan =
        pickNonEmpty(
            explicit.srikandiIsiTambahan,
            defaults?.srikandiIsiTambahan,
        ) ?? '';
    const srikandiPenutup =
        pickNonEmpty(explicit.srikandiPenutup, defaults?.srikandiPenutup) ??
        DEFAULT_SRIKANDI_PENUTUP;
    const srikandiJabatanPengirim =
        pickNonEmpty(
            explicit.srikandiJabatanPengirim,
            defaults?.srikandiJabatanPengirim,
        ) ?? DEFAULT_SRIKANDI_JABATAN_PENGIRIM;
    const srikandiTtdPlaceholder =
        pickNonEmpty(
            explicit.srikandiTtdPlaceholder,
            defaults?.srikandiTtdPlaceholder,
        ) ?? DEFAULT_SRIKANDI_TTD_PLACEHOLDER;
    const srikandiNamaPengirim =
        pickNonEmpty(
            explicit.srikandiNamaPengirim,
            defaults?.srikandiNamaPengirim,
        ) ?? DEFAULT_SRIKANDI_NAMA_PENGIRIM;
    const srikandiPangkatPengirim = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiPangkatPengirim',
        DEFAULT_SRIKANDI_PANGKAT_PENGIRIM,
    );
    const srikandiNipPengirim = resolveClearableText(
        rawLetterhead,
        defaults,
        'srikandiNipPengirim',
        DEFAULT_SRIKANDI_NIP_PENGIRIM,
    );
    const srikandiTembusanTitle =
        pickNonEmpty(
            explicit.srikandiTembusanTitle,
            defaults?.srikandiTembusanTitle,
        ) ?? DEFAULT_SRIKANDI_TEMBUSAN_TITLE;
    const srikandiTembusan =
        pickNonEmpty(explicit.srikandiTembusan, defaults?.srikandiTembusan) ??
        '';
    const srikandiShowElectronicFooter =
        explicit.srikandiShowElectronicFooter ??
        defaults?.srikandiShowElectronicFooter ??
        false;
    const srikandiElectronicFooterText =
        pickNonEmpty(
            explicit.srikandiElectronicFooterText,
            defaults?.srikandiElectronicFooterText,
        ) ?? DEFAULT_SRIKANDI_ELECTRONIC_FOOTER;

    const hasCustomLetterhead = Boolean(
        explicit.kopLine1 ||
        explicit.kopLine2 ||
        explicit.kopLine3 ||
        explicit.kopSub ||
        kopBannerDataUrl ||
        kopLogoDataUrl ||
        kopLogoRightDataUrl ||
        defaults?.kopLine1 ||
        defaults?.kopLine2 ||
        defaults?.kopLine3 ||
        defaults?.kopSub,
    );

    return {
        kopMode,
        kopBannerDataUrl,
        kopLine1,
        kopLine2,
        kopLine3,
        kopSub,
        kopLogoDataUrl,
        kopLogoRightDataUrl,
        kopLogoSize,
        kopLine12Weight,
        kopAlign,
        kopBorderStyle,
        kopFontScale,
        docFontFamily,
        bodyFontSize,
        showFooter,
        footerText,
        signatureCity,
        letterDateText,
        headPrefix,
        headTitle,
        officerTitle,
        lampiranOfficerTitle,
        officerName,
        officerNip,
        headOfPuskesmasName,
        headOfPuskesmasNip,
        headSignatureDataUrl,
        officerSignatureDataUrl,
        headUnitLabel,
        hasCustomLetterhead,
        peFormTitle,
        peFormSubtitle,
        peBlankoSubtitle,
        peLampiranTag,
        peLampiranTitle,
        peLampiranSubtitle,
        peLampiranFootnote,
        peCustomNotes,
        kadinkesNomor,
        kadinkesLampiran,
        kadinkesSifat,
        kadinkesPerihal,
        kadinkesKepadaPrefix,
        kadinkesKepada,
        kadinkesSalam,
        kadinkesPembuka,
        kadinkesShowTable,
        kadinkesShowTindakLanjutBox,
        kadinkesTindakLanjutTitle,
        kadinkesTindakLanjutBody,
        kadinkesIsiTambahan,
        kadinkesPenutup,
        kadinkesTembusanTitle,
        kadinkesTembusan,
        kadinkesSignerMode,
        camatNomor,
        camatSifat,
        camatLampiran,
        camatPerihal,
        camatKepadaPrefix,
        camatKepada,
        camatSalam,
        camatPembuka,
        camatShowTable,
        camatShowDukunganBox,
        camatDukunganTitle,
        camatDukunganBody,
        camatIsiTambahan,
        camatPenutup,
        camatTembusanTitle,
        camatTembusan,
        camatSignerMode,
        srikandiTanggalText,
        srikandiNomor,
        srikandiSifat,
        srikandiLampiran,
        srikandiHal,
        srikandiKepadaPrefix,
        srikandiTujuan,
        srikandiTujuanKota,
        srikandiSalam,
        srikandiPembuka,
        srikandiShowCaseDetails,
        srikandiFoggingDateText,
        srikandiIncludeLampiranJentik,
        srikandiShowTable,
        srikandiShowTindakLanjutBox,
        srikandiTindakLanjutTitle,
        srikandiTindakLanjutBody,
        srikandiIsiTambahan,
        srikandiPenutup,
        srikandiJabatanPengirim,
        srikandiTtdPlaceholder,
        srikandiNamaPengirim,
        srikandiPangkatPengirim,
        srikandiNipPengirim,
        srikandiTembusanTitle,
        srikandiTembusan,
        srikandiShowElectronicFooter,
        srikandiElectronicFooterText,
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
    kopLine1: z
        .string()
        .trim()
        .max(160, 'Baris 1 kop maksimal 160 karakter')
        .optional(),
    kopLine2: z
        .string()
        .trim()
        .max(160, 'Baris 2 kop maksimal 160 karakter')
        .optional(),
    kopLine3: z
        .string()
        .trim()
        .max(160, 'Baris 3 kop maksimal 160 karakter')
        .optional(),
    kopSub: z
        .string()
        .trim()
        .max(240, 'Sub-judul kop maksimal 240 karakter')
        .optional(),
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

const optionalCustomPermissions = z
    .union([z.array(z.string()), z.null()])
    .optional();

export const createAccountSchema = z
    .object({
        name: z.string().trim().min(3, 'Nama minimal 3 karakter'),
        username: optionalUsername,
        email: z.email('Email tidak valid').toLowerCase(),
        password: z.string().min(10, 'Password minimal 10 karakter'),
        role: z
            .enum(['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'], {
                error: 'Peran wajib dipilih',
            })
            .optional(),
        roleProfile: z.enum(ROLE_PROFILES).optional(),
        roleProfiles: z
            .array(z.enum(ROLE_PROFILES))
            .min(1, 'Pilih minimal satu peran')
            .optional(),
        programScope: z.enum(PROGRAM_SCOPES).optional(),
        customPermissions: optionalCustomPermissions,
        // FormData omits the field for ADMIN/DINKES (`null`), so null and ''
        // both mean "no institution".
        institutionId: z.preprocess(
            (v) => (v === '' || v === null || v === undefined ? undefined : v),
            z.uuid({ error: 'Institusi tidak valid' }).optional(),
        ),
        actAsDinkes: z.boolean().optional(),
    })
    .superRefine((v, ctx) => {
        const hasProfiles = Boolean(
            v.roleProfiles && v.roleProfiles.length > 0,
        );
        if (!v.role && !v.roleProfile && !hasProfiles) {
            ctx.addIssue({
                code: 'custom',
                path: ['roleProfiles'],
                message: 'Pilih minimal satu peran',
            });
            return;
        }
        if (v.roleProfiles && hasConflictingFacilityRoles(v.roleProfiles)) {
            ctx.addIssue({
                code: 'custom',
                path: ['roleProfiles'],
                message:
                    'Surveilans RS dan Surveilans Puskesmas tidak dapat digabung dalam satu akun',
            });
            return;
        }
        if (v.roleProfiles && hasConflictingProgramProfiles(v.roleProfiles)) {
            ctx.addIssue({
                code: 'custom',
                path: ['roleProfiles'],
                message:
                    'Petugas Arbovirosis / Zoonosis adalah petugas Puskesmas dan tidak dapat digabung dengan peran Dinkes',
            });
            return;
        }
        // `hasProfiles` already narrows the array; reading it once keeps the
        // narrowing visible instead of re-asserting it on every branch.
        const profiles = v.roleProfiles ?? [];
        const resolvedRole = hasProfiles
            ? deriveBaseRoleFromProfiles(profiles)
            : v.roleProfile
              ? ROLE_PROFILE_BASE_ROLE[v.roleProfile]
              : v.role;
        if (!resolvedRole) {
            ctx.addIssue({
                code: 'custom',
                path: ['role'],
                message: 'Peran wajib dipilih',
            });
            return;
        }
        const needsInst = hasProfiles
            ? roleProfilesRequireInstitution(profiles)
            : v.roleProfile
              ? roleProfilesRequireInstitution([v.roleProfile])
              : needsInstitution(resolvedRole);
        if (needsInst && !v.institutionId) {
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
        roleProfile: z.enum(ROLE_PROFILES).optional(),
        roleProfiles: z
            .array(z.enum(ROLE_PROFILES))
            .min(1, 'Pilih minimal satu peran')
            .optional(),
        programScope: z.enum(PROGRAM_SCOPES).optional(),
        customPermissions: optionalCustomPermissions,
        institutionId: z.preprocess(
            (v) => (v === '' || v === null || v === undefined ? undefined : v),
            z.uuid({ error: 'Institusi tidak valid' }).optional(),
        ),
        actAsDinkes: z.boolean().optional(),
    })
    .superRefine((v, ctx) => {
        if (v.roleProfiles && hasConflictingFacilityRoles(v.roleProfiles)) {
            ctx.addIssue({
                code: 'custom',
                path: ['roleProfiles'],
                message:
                    'Surveilans RS dan Surveilans Puskesmas tidak dapat digabung dalam satu akun',
            });
            return;
        }
        if (v.roleProfiles && hasConflictingProgramProfiles(v.roleProfiles)) {
            ctx.addIssue({
                code: 'custom',
                path: ['roleProfiles'],
                message:
                    'Petugas Arbovirosis / Zoonosis adalah petugas Puskesmas dan tidak dapat digabung dengan peran Dinkes',
            });
            return;
        }
        const hasProfiles = Boolean(
            v.roleProfiles && v.roleProfiles.length > 0,
        );
        const needsInst = hasProfiles
            ? roleProfilesRequireInstitution(v.roleProfiles ?? [])
            : v.roleProfile
              ? roleProfilesRequireInstitution([v.roleProfile])
              : v.role
                ? needsInstitution(v.role)
                : false;
        if (needsInst && !v.institutionId) {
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
    isRabiesCenter: checkbox,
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
            if (trimmed.length > MAX_BOUNDARY_JSON_BYTES)
                return Symbol('too_large');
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
    targetCity: z
        .string()
        .trim()
        .min(2, 'Kota/Kabupaten tujuan wajib diisi')
        .max(120),
    notes: z
        .string()
        .trim()
        .min(5, 'Catatan disposisi minimal 5 karakter')
        .max(500),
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
