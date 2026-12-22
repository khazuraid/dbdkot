import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    crossBorderReferrals,
    crossBorderWaContacts,
    entityHistory,
    ghprReports,
    institutions,
    leptospirosisReports,
    paghbtbReports,
    reportsRS,
    systemSettings,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, hashPii } from '@/lib/crypto';
import {
    CROSS_BORDER_PROGRAM_LABEL,
    type CrossBorderReferralProgram,
    type CrossBorderReferralSnapshot,
    renderCrossBorderReferralPdfBuffer,
} from '@/lib/pdf/cross-border-referral-pdf';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isSafeBrandingUrl, isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    dispatchWhatsApp,
    dispatchWhatsAppDocument,
    normalizeIndonesianPhone,
} from '@/lib/whatsapp';
import { CASE_TYPE_LABEL } from './report-labels';
import { buildAppUrl } from './wa-templates';

export type { CrossBorderReferralProgram, CrossBorderReferralSnapshot };

export const CROSS_BORDER_REFERRAL_TTL_MS = 72 * 60 * 60 * 1000; // 3 days
export const CROSS_BORDER_MAX_PIN_ATTEMPTS = 5;
export const CROSS_BORDER_PIN_LOCK_MS = 15 * 60 * 1000; // 15 minutes
export const CROSS_BORDER_UNLOCK_COOKIE = 'wali_cbr_unlock';
export const CROSS_BORDER_UNLOCK_MAX_AGE_SECONDS = 30 * 60; // 30 minutes

export const CROSS_BORDER_PROGRAM_SCOPES = [
    'ALL',
    'DBD',
    'GHPR',
    'PAGHBTB',
    'LEPTO',
] as const;

export type CrossBorderProgramScope =
    (typeof CROSS_BORDER_PROGRAM_SCOPES)[number];

export type CrossBorderWaRecipientLog = {
    contactId: string | null;
    institutionName: string;
    picName: string | null;
    phone: string;
    textStatus: string;
    pdfStatus: string;
    errorDetail?: string | null;
};

export type CrossBorderDispatchSummary = {
    referralId: string;
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    targetCity: string;
    publicUrl: string;
    pin: string;
    expiresAt: Date;
    verifiedByName: string;
    waStatus: 'SENT_WITH_PDF' | 'SENT_TEXT_ONLY' | 'NO_CONTACT' | 'FAILED';
    matchedContacts: number;
    sentCount: number;
    pdfSentCount: number;
};

export type CrossBorderWaContactRow = {
    id: string;
    targetCity: string;
    targetCityNorm: string;
    institutionName: string;
    picName: string | null;
    whatsappPhone: string;
    programScope: CrossBorderProgramScope;
    isActive: boolean;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
};

export type CrossBorderReferralRow = {
    id: string;
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    targetCity: string;
    dispositionNotes: string | null;
    verifiedByName: string | null;
    verifiedAt: Date | null;
    tokenPrefix: string;
    failedPinAttempts: number;
    pinLockedUntil: Date | null;
    expiresAt: Date;
    revokedAt: Date | null;
    viewCount: number;
    downloadCount: number;
    lastAccessedAt: Date | null;
    acknowledgedAt: Date | null;
    acknowledgedByName: string | null;
    acknowledgedInstitution: string | null;
    acknowledgedNote: string | null;
    waStatus: string;
    waRecipients: CrossBorderWaRecipientLog[];
    waLastSentAt: Date | null;
    createdAt: Date;
};

export type UnreferredArchivedCase = {
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    targetCity: string;
    dispositionNotes: string | null;
    updatedAt: Date;
};

export type PublicReferralMeta = {
    valid: boolean;
    status:
        | 'ACTIVE'
        | 'EXPIRED'
        | 'REVOKED'
        | 'LOCKED'
        | 'NOT_FOUND';
    program?: CrossBorderReferralProgram;
    programLabel?: string;
    reportNumber?: string;
    targetCity?: string;
    verifiedByName?: string | null;
    verifiedAt?: string | null;
    expiresAt?: string;
    pinLockedUntil?: string | null;
    acknowledgedAt?: string | null;
    acknowledgedInstitution?: string | null;
};

export const crossBorderContactSchema = z.object({
    id: z.string().uuid().optional(),
    targetCity: z
        .string()
        .trim()
        .min(2, 'Kabupaten/Kota tujuan wajib diisi.')
        .max(120),
    institutionName: z
        .string()
        .trim()
        .min(2, 'Nama instansi Dinkes/PIC wajib diisi.')
        .max(160),
    picName: z.string().trim().max(120).optional().nullable(),
    whatsappPhone: z
        .string()
        .trim()
        .min(8, 'Nomor WhatsApp tidak valid.')
        .max(24),
    programScope: z.enum(CROSS_BORDER_PROGRAM_SCOPES).default('ALL'),
    isActive: z.boolean().default(true),
    notes: z.string().trim().max(500).optional().nullable(),
});

// ── Pure Normalization, Matching & Crypto Helpers ────────────────────────────

export function normalizeTargetCity(raw: string): string {
    return raw
        .toLowerCase()
        .replace(/[.,/\\()_-]+/g, ' ')
        .replace(/\bkabupaten\b/g, 'kab')
        .replace(/\badministrasi\b/g, 'adm')
        .replace(/\s+/g, ' ')
        .trim();
}

function splitCityKind(norm: string): {
    kind: 'kab' | 'kota' | null;
    core: string;
} {
    if (norm.startsWith('kab ')) {
        return { kind: 'kab', core: norm.slice(4).trim() };
    }
    if (norm.startsWith('kota ')) {
        return { kind: 'kota', core: norm.slice(5).trim() };
    }
    return { kind: null, core: norm };
}

/**
 * Matches a directory contact's normalized target city against a case's target
 * city. Prevents cross-matching `Kota Cirebon` with `Kabupaten Cirebon`.
 */
export function doesCityMatch(
    contactCityNorm: string,
    reportCityRaw: string,
): boolean {
    const aNorm = normalizeTargetCity(contactCityNorm);
    const bNorm = normalizeTargetCity(reportCityRaw);
    if (!aNorm || !bNorm) return false;
    if (aNorm === bNorm) return true;

    const a = splitCityKind(aNorm);
    const b = splitCityKind(bNorm);
    if (!a.core || !b.core || a.core !== b.core) return false;
    // Both explicitly specify kind and they differ (e.g. kota vs kab) -> never match
    if (a.kind && b.kind && a.kind !== b.kind) return false;
    // Only allow fallback core match when at least one side omitted the prefix
    return true;
}

export function generateReferralToken(): string {
    return randomBytes(32).toString('base64url');
}

export function generateReferralPin(): string {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashReferralToken(rawToken: string): string {
    return hashPii(`cbr-token:${rawToken.trim()}`);
}

export function hashReferralPin(referralId: string, pin: string): string {
    return hashPii(`cbr-pin:${referralId}:${pin.trim()}`);
}

function safeEqualHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
}

export function verifyReferralPinHash(
    referralId: string,
    pin: string,
    expectedHash: string,
): boolean {
    const cleanPin = pin.trim();
    if (!/^\d{6}$/.test(cleanPin)) return false;
    const candidate = hashReferralPin(referralId, cleanPin);
    return safeEqualHex(candidate, expectedHash);
}

export function createUnlockCookieValue(
    referralId: string,
    nowMs: number = Date.now(),
): string {
    const expMs = nowMs + CROSS_BORDER_UNLOCK_MAX_AGE_SECONDS * 1000;
    const payload = `${referralId}.${expMs}`;
    const sig = hashPii(`cbr-cookie:${payload}`);
    return `${payload}.${sig}`;
}

export function verifyUnlockCookieValue(
    cookieVal: string | undefined | null,
    expectedReferralId: string,
    nowMs: number = Date.now(),
): boolean {
    if (!cookieVal) return false;
    const parts = cookieVal.split('.');
    if (parts.length !== 3) return false;
    const [refId, expStr, sig] = parts;
    if (!refId || !expStr || !sig) return false;
    if (refId !== expectedReferralId) return false;
    const expMs = Number(expStr);
    if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
    const expectedSig = hashPii(`cbr-cookie:${refId}.${expStr}`);
    return safeEqualHex(sig, expectedSig);
}

function formatWibDateTimeShort(date: Date): string {
    return `${new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)} WIB`;
}

/**
 * Builds an official WA introduction message WITHOUT plaintext NIK/phone.
 * Sensitive patient details live inside the attached PDF & PIN-gated link.
 */
export function buildCrossBorderWaMessage(params: {
    program: CrossBorderReferralProgram;
    reportNumber: string;
    targetCity: string;
    sourceFacilityName: string;
    kelurahan?: string | null;
    kecamatan?: string | null;
    verifiedByName: string;
    verifiedAt: Date;
    publicUrl: string;
    pin: string;
    expiresAt: Date;
    portalInstitutionName: string;
    pdfAttached: boolean;
}): string {
    const wilayahParts = [
        params.kelurahan ? `Kel. ${params.kelurahan}` : null,
        params.kecamatan ? `Kec. ${params.kecamatan}` : null,
        params.targetCity,
    ].filter(Boolean);

    const lines = [
        `*RUJUKAN SURVEILANS LINTAS WILAYAH (${params.program})*`,
        `Dari: *${params.portalInstitutionName}*`,
        `Status: *Terverifikasi Dinas Kesehatan*`,
        '',
        `• No. Laporan: *${params.reportNumber}*`,
        `• Program: ${CROSS_BORDER_PROGRAM_LABEL[params.program]}`,
        `• Faskes Penemu: ${params.sourceFacilityName}`,
        `• Wilayah Domisili: ${wilayahParts.join(', ')}`,
        `• Verifikator: ${params.verifiedByName} (${formatWibDateTimeShort(params.verifiedAt)})`,
        '',
        params.pdfAttached
            ? 'Dokumen resmi rujukan terlampir sebagai *PDF* pada pesan berikutnya.'
            : 'Silakan unduh dokumen resmi rujukan melalui tautan aman di bawah ini.',
        '',
        '*Tautan Aman Rujukan (Tanpa Login):*',
        params.publicUrl,
        `🔐 *Kode PIN:* *${params.pin}*`,
        `⏳ Berlaku hingga: ${formatWibDateTimeShort(params.expiresAt)} (3 hari)`,
        '',
        'Mohon konfirmasi penerimaan rujukan pada tautan tersebut untuk koordinasi tindak lanjut PE/pemantauan. *Data bersifat rahasia medis.*',
    ];

    return lines.join('\n');
}

// ── Internal Authorization & Decryption ──────────────────────────────────────

function requireCrossBorderAdminOrDinkes(actor: Actor): {
    ok: boolean;
    error?: string;
} {
    if (actor.role !== 'ADMIN' && actor.role !== 'DINKES') {
        return {
            ok: false,
            error: 'Halaman ini khusus untuk Super Admin dan Dinas Kesehatan.',
        };
    }
    return { ok: true };
}

function decryptSafe(encrypted: string | null | undefined): string {
    if (!encrypted) return '';
    try {
        return decryptPii(encrypted).trim();
    } catch {
        return '';
    }
}

function formatDateId(d: Date | null | undefined): string {
    if (!d) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    }).format(d);
}

function formatGenderId(g: string | null | undefined): string {
    if (g === 'L' || g === 'MALE') return 'Laki-laki';
    if (g === 'P' || g === 'FEMALE') return 'Perempuan';
    return g || '-';
}

async function resolveVerifierName(actor: Actor): Promise<string> {
    try {
        const [u] = await getDb()
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1);
        return u?.name?.trim() || actor.email || 'Petugas Dinkes';
    } catch {
        return actor.email || 'Petugas Dinkes';
    }
}

async function loadReferralBranding(): Promise<{
    institutionName: string;
    logoUrl: string | null;
}> {
    const fallback = {
        institutionName: 'Dinas Kesehatan',
        logoUrl: '/logo-p2-cirebon.png' as string | null,
    };
    try {
        const rows = await getDb()
            .select({ key: systemSettings.key, value: systemSettings.value })
            .from(systemSettings)
            .where(
                inArray(systemSettings.key, [
                    'INSTITUTION_NAME',
                    'APP_LOGO_URL',
                ]),
            );
        const map = new Map<string, string>();
        for (const r of rows) {
            if (r.value?.trim()) map.set(r.key, r.value.trim());
        }
        const rawLogo = map.get('APP_LOGO_URL') ?? '';
        const logoUrl =
            rawLogo && isSafeBrandingUrl(rawLogo) ? rawLogo : fallback.logoUrl;
        return {
            institutionName:
                map.get('INSTITUTION_NAME') ?? fallback.institutionName,
            logoUrl,
        };
    } catch {
        return fallback;
    }
}

// ── Case Snapshot Loader across 4 Programs ───────────────────────────────────

export async function loadCrossBorderCaseSnapshot(
    program: CrossBorderReferralProgram,
    reportId: string,
    override?: {
        verifiedByName?: string | null;
        verifiedAt?: Date | null;
        targetCity?: string | null;
        dispositionNotes?: string | null;
    },
): Promise<CrossBorderReferralSnapshot | null> {
    if (!isValidUuid(reportId)) return null;
    await ensureDatabaseSchema();
    const db = getDb();

    if (program === 'DBD') {
        const [row] = await db
            .select({
                r: reportsRS,
                instName: institutions.name,
            })
            .from(reportsRS)
            .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
            .where(eq(reportsRS.id, reportId))
            .limit(1);
        if (!row) return null;
        const r = row.r;
        const targetCity =
            override?.targetCity?.trim() ||
            r.crossBorderTargetCity?.trim() ||
            r.kota?.trim() ||
            'Daerah Tujuan';
        return {
            program: 'DBD',
            reportId: r.id,
            reportNumber: r.reportNumber,
            status: r.status,
            targetCity,
            sourceFacilityName:
                r.sourceFacilityName || row.instName || 'Fasilitas Kesehatan',
            dispositionNotes:
                override?.dispositionNotes ?? r.crossBorderNotes ?? null,
            verifiedByName: override?.verifiedByName ?? null,
            verifiedAt: override?.verifiedAt
                ? override.verifiedAt.toISOString()
                : null,
            patientName: decryptSafe(r.patientNameEncrypted) || '-',
            patientNik: decryptSafe(r.patientNikEncrypted) || null,
            patientAgeLabel: `${r.patientAge} tahun`,
            patientGenderLabel: formatGenderId(r.patientGender),
            patientPhone: decryptSafe(r.phoneNumberEncrypted) || null,
            patientAddress: decryptSafe(r.patientAddressEncrypted) || '-',
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            provinsi: r.provinsi,
            rt: r.rt,
            rw: r.rw,
            incidentDateLabel: formatDateId(
                r.symptomOnsetDate ?? r.admissionDate,
            ),
            clinicalFields: [
                {
                    label: 'Diagnosis / Klasifikasi',
                    value: CASE_TYPE_LABEL[r.caseType] ?? r.caseType,
                },
                {
                    label: 'Tanggal Mulai Demam',
                    value: formatDateId(r.symptomOnsetDate),
                },
                {
                    label: 'Tanggal Masuk RS',
                    value: formatDateId(r.admissionDate),
                },
                {
                    label: 'Trombosit / Hematokrit',
                    value: `Trombosit: ${r.plateletCount ?? '-'} · Ht: ${r.hematocrit ?? '-'}%`,
                },
            ],
        };
    }

    if (program === 'GHPR') {
        const [row] = await db
            .select({
                r: ghprReports,
                instName: institutions.name,
            })
            .from(ghprReports)
            .leftJoin(
                institutions,
                eq(institutions.id, ghprReports.institutionId),
            )
            .where(eq(ghprReports.id, reportId))
            .limit(1);
        if (!row) return null;
        const r = row.r;
        const targetCity =
            override?.targetCity?.trim() ||
            r.crossBorderTargetCity?.trim() ||
            r.kota?.trim() ||
            'Daerah Tujuan';
        return {
            program: 'GHPR',
            reportId: r.id,
            reportNumber: r.reportNumber,
            status: r.status,
            targetCity,
            sourceFacilityName:
                r.sourceFacilityName || row.instName || 'Fasilitas Kesehatan',
            dispositionNotes:
                override?.dispositionNotes ?? r.crossBorderNotes ?? null,
            verifiedByName: override?.verifiedByName ?? null,
            verifiedAt: override?.verifiedAt
                ? override.verifiedAt.toISOString()
                : null,
            patientName: decryptSafe(r.patientNameEncrypted) || '-',
            patientNik: decryptSafe(r.patientNikEncrypted) || null,
            patientAgeLabel: `${r.patientAge} tahun`,
            patientGenderLabel: formatGenderId(r.patientGender),
            patientPhone: decryptSafe(r.phonePrimaryEncrypted) || null,
            patientAddress: decryptSafe(r.patientAddressEncrypted) || '-',
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            provinsi: r.provinsi,
            rt: r.rt,
            rw: r.rw,
            incidentDateLabel: formatDateId(r.incidentAt),
            clinicalFields: [
                {
                    label: 'Kategori Pajanan',
                    value: r.exposureCategory,
                },
                {
                    label: 'Hewan Penular (HPR)',
                    value: `${r.animalType} (${r.animalOwnership})`,
                },
                {
                    label: 'Tatalaksana Vaksin / Serum',
                    value: `VAR: ${r.varGiven ? 'Ya' : 'Tidak'} · SAR: ${r.sarGiven ? 'Ya' : 'Tidak'}`,
                },
                {
                    label: 'Observasi Hewan 14 Hari',
                    value: r.observationResult,
                },
            ],
        };
    }

    if (program === 'PAGHBTB') {
        const [row] = await db
            .select({
                r: paghbtbReports,
                instName: institutions.name,
            })
            .from(paghbtbReports)
            .leftJoin(
                institutions,
                eq(institutions.id, paghbtbReports.institutionId),
            )
            .where(eq(paghbtbReports.id, reportId))
            .limit(1);
        if (!row) return null;
        const r = row.r;
        const targetCity =
            override?.targetCity?.trim() ||
            r.crossBorderTargetCity?.trim() ||
            r.kota?.trim() ||
            'Daerah Tujuan';
        return {
            program: 'PAGHBTB',
            reportId: r.id,
            reportNumber: r.reportNumber,
            status: r.status,
            targetCity,
            sourceFacilityName:
                r.sourceFacilityName || row.instName || 'Fasilitas Kesehatan',
            dispositionNotes:
                override?.dispositionNotes ?? r.crossBorderNotes ?? null,
            verifiedByName: override?.verifiedByName ?? null,
            verifiedAt: override?.verifiedAt
                ? override.verifiedAt.toISOString()
                : null,
            patientName: decryptSafe(r.patientNameEncrypted) || '-',
            patientNik: decryptSafe(r.patientNikEncrypted) || null,
            patientAgeLabel: `${r.patientAge} tahun`,
            patientGenderLabel: formatGenderId(r.patientGender),
            patientPhone: decryptSafe(r.phonePrimaryEncrypted) || null,
            patientAddress: decryptSafe(r.patientAddressEncrypted) || '-',
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            provinsi: r.provinsi,
            rt: r.rt,
            rw: r.rw,
            incidentDateLabel: formatDateId(r.incidentAt),
            clinicalFields: [
                {
                    label: 'Kategori & Agen Pajanan',
                    value: `${r.agentCategory} · ${r.agentType}`,
                },
                {
                    label: 'Derajat Envenomasi',
                    value: r.envenomationGrade,
                },
                {
                    label: 'Pemberian Antivenom',
                    value: r.antivenomGiven
                        ? `Ya (${r.antivenomType ?? 'SABU'} · ${r.antivenomTotalVials ?? r.antivenomVialCount ?? '-'} vial)`
                        : 'Tidak',
                },
                {
                    label: 'Luaran Klinis',
                    value: r.patientOutcome,
                },
            ],
        };
    }

    // LEPTO
    const [row] = await db
        .select({
            r: leptospirosisReports,
            instName: institutions.name,
        })
        .from(leptospirosisReports)
        .leftJoin(
            institutions,
            eq(institutions.id, leptospirosisReports.institutionId),
        )
        .where(eq(leptospirosisReports.id, reportId))
        .limit(1);
    if (!row) return null;
    const r = row.r;
    const targetCity =
        override?.targetCity?.trim() ||
        r.crossBorderTargetCity?.trim() ||
        r.kota?.trim() ||
        'Daerah Tujuan';
    return {
        program: 'LEPTO',
        reportId: r.id,
        reportNumber: r.reportNumber,
        status: r.status,
        targetCity,
        sourceFacilityName:
            r.sourceFacilityName || row.instName || 'Fasilitas Kesehatan',
        dispositionNotes:
            override?.dispositionNotes ?? r.crossBorderNotes ?? null,
        verifiedByName: override?.verifiedByName ?? null,
        verifiedAt: override?.verifiedAt
            ? override.verifiedAt.toISOString()
            : null,
        patientName: decryptSafe(r.patientNameEncrypted) || '-',
        patientNik: decryptSafe(r.patientNikEncrypted) || null,
        patientAgeLabel: `${r.patientAge} tahun`,
        patientGenderLabel: formatGenderId(r.patientGender),
        patientPhone: decryptSafe(r.phoneEncrypted) || null,
        patientAddress: decryptSafe(r.patientAddressEncrypted) || '-',
        kelurahan: r.kelurahan,
        kecamatan: r.kecamatan,
        kota: r.kota,
        provinsi: r.provinsi,
        rt: r.rt,
        rw: r.rw,
        incidentDateLabel: formatDateId(r.onsetDate),
        clinicalFields: [
            { label: 'Klasifikasi Kasus', value: r.caseClass },
            { label: 'Tanggal Onset', value: formatDateId(r.onsetDate) },
            {
                label: 'Tanggal Masuk RS',
                value: formatDateId(r.admissionDate),
            },
            { label: 'Luaran Klinis', value: r.outcome },
        ],
    };
}

// ── Auto-Dispatch Core (Triggered ONLY after Dinkes/Admin verification) ──────

export async function triggerAutoCrossBorderReferral(
    actor: Actor,
    params: {
        program: CrossBorderReferralProgram;
        reportId: string;
        reportNumber: string;
        targetCity?: string | null;
        dispositionNotes?: string | null;
        extraPhones?: string[];
    },
): Promise<CrossBorderDispatchSummary> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) {
        throw new Error(auth.error);
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CROSS_BORDER_REFERRAL_TTL_MS);
    const verifiedByName = await resolveVerifierName(actor);

    const snapshot = await loadCrossBorderCaseSnapshot(
        params.program,
        params.reportId,
        {
            verifiedByName,
            verifiedAt: now,
            targetCity: params.targetCity,
            dispositionNotes: params.dispositionNotes,
        },
    );

    if (!snapshot) {
        throw new Error('Laporan rujukan lintas wilayah tidak ditemukan.');
    }
    if (snapshot.status !== 'ARCHIVED_CROSS_BORDER') {
        throw new Error(
            'Kasus harus diverifikasi & diteruskan oleh Dinas Kesehatan (status ARCHIVED_CROSS_BORDER) sebelum tautan rujukan dikirim.',
        );
    }

    const effectiveCity =
        params.targetCity?.trim() || snapshot.targetCity || 'Daerah Tujuan';

    // Revoke any previous active tokens for the same (program, reportId)
    await db
        .update(crossBorderReferrals)
        .set({
            revokedAt: now,
            revokedById: actor.userId,
            updatedAt: now,
        })
        .where(
            and(
                eq(crossBorderReferrals.program, params.program),
                eq(crossBorderReferrals.reportId, params.reportId),
                isNull(crossBorderReferrals.revokedAt),
            ),
        );

    const rawToken = generateReferralToken();
    const rawPin = generateReferralPin();
    const tokenHash = hashReferralToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 8);

    const [created] = await db
        .insert(crossBorderReferrals)
        .values({
            program: params.program,
            reportId: params.reportId,
            reportNumber: snapshot.reportNumber,
            targetCity: effectiveCity,
            dispositionNotes: snapshot.dispositionNotes,
            verifiedById: actor.userId,
            verifiedByName,
            verifiedAt: now,
            tokenHash,
            tokenPrefix,
            pinHash: 'pending',
            expiresAt,
            waStatus: 'PENDING',
            createdById: actor.userId,
        })
        .returning({ id: crossBorderReferrals.id });

    const referralId = created.id;
    const pinHash = hashReferralPin(referralId, rawPin);
    await db
        .update(crossBorderReferrals)
        .set({ pinHash })
        .where(eq(crossBorderReferrals.id, referralId));

    // Match directory contacts by normalized city + program scope
    const allActiveContacts = await db
        .select()
        .from(crossBorderWaContacts)
        .where(eq(crossBorderWaContacts.isActive, true));

    const matchedTargets: Array<{
        contactId: string | null;
        institutionName: string;
        picName: string | null;
        phone: string;
    }> = [];
    const seenPhones = new Set<string>();

    for (const c of allActiveContacts) {
        if (c.programScope !== 'ALL' && c.programScope !== params.program) {
            continue;
        }
        if (!doesCityMatch(c.targetCityNorm, effectiveCity)) continue;
        const phone = normalizeIndonesianPhone(c.whatsappPhone);
        if (!phone || seenPhones.has(phone)) continue;
        seenPhones.add(phone);
        matchedTargets.push({
            contactId: c.id,
            institutionName: c.institutionName,
            picName: c.picName,
            phone,
        });
    }

    for (const extra of params.extraPhones ?? []) {
        const phone = normalizeIndonesianPhone(extra);
        if (!phone || phone.length < 9 || seenPhones.has(phone)) continue;
        seenPhones.add(phone);
        matchedTargets.push({
            contactId: null,
            institutionName: `Nomor Manual (${effectiveCity})`,
            picName: null,
            phone,
        });
    }

    const branding = await loadReferralBranding();
    const publicUrl = buildAppUrl(`/rujukan/${rawToken}`);

    let waStatus: CrossBorderDispatchSummary['waStatus'] = 'NO_CONTACT';
    let sentCount = 0;
    let pdfSentCount = 0;
    const recipientLogs: CrossBorderWaRecipientLog[] = [];

    if (matchedTargets.length > 0) {
        let pdfBase64: string | null = null;
        const safeNo = snapshot.reportNumber.replace(/[^a-zA-Z0-9._-]/g, '_');
        const filename = `Rujukan-${snapshot.program}-${safeNo}.pdf`;
        try {
            const pdfBuffer = await renderCrossBorderReferralPdfBuffer(
                snapshot,
                {
                    institutionName: branding.institutionName,
                    logoUrl: branding.logoUrl,
                },
            );
            pdfBase64 = pdfBuffer.toString('base64');
        } catch (err) {
            console.error('[cross-border-referral] pdf render failed:', err);
        }

        const reportFk =
            params.program === 'DBD'
                ? { reportRSId: params.reportId }
                : params.program === 'GHPR'
                  ? { ghprReportId: params.reportId }
                  : params.program === 'PAGHBTB'
                    ? { paghbtbReportId: params.reportId }
                    : { leptoReportId: params.reportId };

        for (const target of matchedTargets) {
            let pdfStatus = 'SKIPPED';
            let errorDetail: string | null = null;

            const waMessage = buildCrossBorderWaMessage({
                program: params.program,
                reportNumber: snapshot.reportNumber,
                targetCity: effectiveCity,
                sourceFacilityName: snapshot.sourceFacilityName,
                kelurahan: snapshot.kelurahan,
                kecamatan: snapshot.kecamatan,
                verifiedByName,
                verifiedAt: now,
                publicUrl,
                pin: rawPin,
                expiresAt,
                portalInstitutionName:
                    branding.institutionName || 'Dinas Kesehatan Kota',
                pdfAttached: Boolean(pdfBase64),
            });

            const textRes = await dispatchWhatsApp({
                recipientPhone: target.phone,
                recipientRole: 'DINKES_LUAR_WILAYAH',
                ...reportFk,
                eventKind: 'CROSS_BORDER_REFERRAL',
                message: waMessage,
                bypassCooldown: true,
            });
            const textOk = textRes.deliveryStatus === 'SENT';
            if (textOk) sentCount++;
            else if (textRes.errorDetail || textRes.detail) {
                errorDetail = textRes.errorDetail ?? textRes.detail ?? null;
            }

            if (pdfBase64) {
                const docRes = await dispatchWhatsAppDocument({
                    recipientPhone: target.phone,
                    recipientRole: 'DINKES_LUAR_WILAYAH',
                    ...reportFk,
                    eventKind: 'CROSS_BORDER_REFERRAL',
                    message: waMessage,
                    documentBase64: pdfBase64,
                    filename,
                    mimetype: 'application/pdf',
                    caption: `Surat Rujukan Resmi ${params.program} · ${snapshot.reportNumber} (${effectiveCity}) — Terverifikasi Dinkes`,
                });
                pdfStatus = docRes.deliveryStatus;
                if (docRes.deliveryStatus === 'SENT') {
                    pdfSentCount++;
                } else if (!errorDetail && (docRes.errorDetail || docRes.detail)) {
                    errorDetail = docRes.errorDetail ?? docRes.detail ?? null;
                }
            }

            recipientLogs.push({
                contactId: target.contactId,
                institutionName: target.institutionName,
                picName: target.picName,
                phone: target.phone,
                textStatus: textRes.deliveryStatus,
                pdfStatus,
                errorDetail,
            });
        }

        if (pdfSentCount > 0) waStatus = 'SENT_WITH_PDF';
        else if (sentCount > 0) waStatus = 'SENT_TEXT_ONLY';
        else waStatus = 'FAILED';
    }

    await db
        .update(crossBorderReferrals)
        .set({
            waStatus,
            waRecipientsJson: recipientLogs,
            waLastSentAt: matchedTargets.length > 0 ? new Date() : null,
            updatedAt: new Date(),
        })
        .where(eq(crossBorderReferrals.id, referralId));

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'CROSS_BORDER_REFERRAL',
        entityId: referralId,
        changes: {
            program: { from: null, to: params.program },
            reportNumber: { from: null, to: snapshot.reportNumber },
            targetCity: { from: null, to: effectiveCity },
            waStatus: { from: null, to: waStatus },
            matchedContacts: { from: 0, to: matchedTargets.length },
        },
    });

    return {
        referralId,
        program: params.program,
        reportId: params.reportId,
        reportNumber: snapshot.reportNumber,
        targetCity: effectiveCity,
        publicUrl,
        pin: rawPin,
        expiresAt,
        verifiedByName,
        waStatus,
        matchedContacts: matchedTargets.length,
        sentCount,
        pdfSentCount,
    };
}

// ── Admin / Dinkes CRUD & Dashboard ──────────────────────────────────────────

export async function listCrossBorderWaContacts(
    actor: Actor,
): Promise<CrossBorderWaContactRow[]> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) throw new Error(auth.error);
    await ensureDatabaseSchema();
    const rows = await getDb()
        .select()
        .from(crossBorderWaContacts)
        .orderBy(
            desc(crossBorderWaContacts.isActive),
            crossBorderWaContacts.targetCity,
            crossBorderWaContacts.institutionName,
        );
    return rows.map((r) => ({
        id: r.id,
        targetCity: r.targetCity,
        targetCityNorm: r.targetCityNorm,
        institutionName: r.institutionName,
        picName: r.picName,
        whatsappPhone: r.whatsappPhone,
        programScope: r.programScope as CrossBorderProgramScope,
        isActive: r.isActive,
        notes: r.notes,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
    }));
}

export async function saveCrossBorderWaContact(
    actor: Actor,
    rawInput: unknown,
): Promise<
    { ok: true; id: string } | { ok: false; error: string }
> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) return { ok: false, error: auth.error! };

    const parsed = crossBorderContactSchema.safeParse(rawInput);
    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data kontak tidak valid.',
        };
    }
    const phone = normalizeIndonesianPhone(parsed.data.whatsappPhone);
    if (!phone || phone.length < 9 || phone.length > 16) {
        return {
            ok: false,
            error: 'Nomor WhatsApp harus valid (contoh: 081234567890 atau 6281234567890).',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const cityNorm = normalizeTargetCity(parsed.data.targetCity);
    const now = new Date();

    if (parsed.data.id) {
        const [updated] = await db
            .update(crossBorderWaContacts)
            .set({
                targetCity: parsed.data.targetCity,
                targetCityNorm: cityNorm,
                institutionName: parsed.data.institutionName,
                picName: parsed.data.picName || null,
                whatsappPhone: phone,
                programScope: parsed.data.programScope,
                isActive: parsed.data.isActive,
                notes: parsed.data.notes || null,
                updatedById: actor.userId,
                updatedAt: now,
            })
            .where(eq(crossBorderWaContacts.id, parsed.data.id))
            .returning({ id: crossBorderWaContacts.id });
        if (!updated) return { ok: false, error: 'Kontak tidak ditemukan.' };
        await audit({
            actor,
            action: 'UPDATE',
            entityType: 'CROSS_BORDER_WA_CONTACT',
            entityId: updated.id,
            changes: { targetCity: { from: null, to: parsed.data.targetCity } },
        });
        return { ok: true, id: updated.id };
    }

    const [created] = await db
        .insert(crossBorderWaContacts)
        .values({
            targetCity: parsed.data.targetCity,
            targetCityNorm: cityNorm,
            institutionName: parsed.data.institutionName,
            picName: parsed.data.picName || null,
            whatsappPhone: phone,
            programScope: parsed.data.programScope,
            isActive: parsed.data.isActive,
            notes: parsed.data.notes || null,
            createdById: actor.userId,
            updatedById: actor.userId,
        })
        .returning({ id: crossBorderWaContacts.id });

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'CROSS_BORDER_WA_CONTACT',
        entityId: created.id,
        changes: {
            targetCity: { from: null, to: parsed.data.targetCity },
            whatsappPhone: { from: null, to: phone },
        },
    });
    return { ok: true, id: created.id };
}

export async function toggleCrossBorderWaContact(
    actor: Actor,
    id: string,
    isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) return { ok: false, error: auth.error! };
    if (!isValidUuid(id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const [updated] = await getDb()
        .update(crossBorderWaContacts)
        .set({ isActive, updatedById: actor.userId, updatedAt: new Date() })
        .where(eq(crossBorderWaContacts.id, id))
        .returning({ id: crossBorderWaContacts.id });
    if (!updated) return { ok: false, error: 'Kontak tidak ditemukan.' };
    return { ok: true };
}

export async function deleteCrossBorderWaContact(
    actor: Actor,
    id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) return { ok: false, error: auth.error! };
    if (!isValidUuid(id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const [deleted] = await getDb()
        .delete(crossBorderWaContacts)
        .where(eq(crossBorderWaContacts.id, id))
        .returning({ id: crossBorderWaContacts.id });
    if (!deleted) return { ok: false, error: 'Kontak tidak ditemukan.' };
    await audit({
        actor,
        action: 'DELETE',
        entityType: 'CROSS_BORDER_WA_CONTACT',
        entityId: id,
    });
    return { ok: true };
}

export async function listCrossBorderReferralsDashboard(actor: Actor): Promise<{
    serverNowMs: number;
    referrals: CrossBorderReferralRow[];
    unreferredArchivedCases: UnreferredArchivedCase[];
}> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) throw new Error(auth.error);
    await ensureDatabaseSchema();
    const db = getDb();

    const [refRows, dbdArch, ghprArch, paghArch, leptoArch] = await Promise.all([
        db
            .select()
            .from(crossBorderReferrals)
            .orderBy(desc(crossBorderReferrals.createdAt))
            .limit(200),
        db
            .select({
                id: reportsRS.id,
                reportNumber: reportsRS.reportNumber,
                targetCity: reportsRS.crossBorderTargetCity,
                kota: reportsRS.kota,
                notes: reportsRS.crossBorderNotes,
                updatedAt: reportsRS.updatedAt,
            })
            .from(reportsRS)
            .where(eq(reportsRS.status, 'ARCHIVED_CROSS_BORDER'))
            .orderBy(desc(reportsRS.updatedAt))
            .limit(100),
        db
            .select({
                id: ghprReports.id,
                reportNumber: ghprReports.reportNumber,
                targetCity: ghprReports.crossBorderTargetCity,
                kota: ghprReports.kota,
                notes: ghprReports.crossBorderNotes,
                updatedAt: ghprReports.updatedAt,
            })
            .from(ghprReports)
            .where(eq(ghprReports.status, 'ARCHIVED_CROSS_BORDER'))
            .orderBy(desc(ghprReports.updatedAt))
            .limit(100),
        db
            .select({
                id: paghbtbReports.id,
                reportNumber: paghbtbReports.reportNumber,
                targetCity: paghbtbReports.crossBorderTargetCity,
                kota: paghbtbReports.kota,
                notes: paghbtbReports.crossBorderNotes,
                updatedAt: paghbtbReports.updatedAt,
            })
            .from(paghbtbReports)
            .where(eq(paghbtbReports.status, 'ARCHIVED_CROSS_BORDER'))
            .orderBy(desc(paghbtbReports.updatedAt))
            .limit(100),
        db
            .select({
                id: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                targetCity: leptospirosisReports.crossBorderTargetCity,
                kota: leptospirosisReports.kota,
                notes: leptospirosisReports.crossBorderNotes,
                updatedAt: leptospirosisReports.updatedAt,
            })
            .from(leptospirosisReports)
            .where(eq(leptospirosisReports.status, 'ARCHIVED_CROSS_BORDER'))
            .orderBy(desc(leptospirosisReports.updatedAt))
            .limit(100),
    ]);

    const referrals: CrossBorderReferralRow[] = refRows.map((r) => ({
        id: r.id,
        program: r.program as CrossBorderReferralProgram,
        reportId: r.reportId,
        reportNumber: r.reportNumber,
        targetCity: r.targetCity,
        dispositionNotes: r.dispositionNotes,
        verifiedByName: r.verifiedByName,
        verifiedAt: r.verifiedAt,
        tokenPrefix: r.tokenPrefix,
        failedPinAttempts: r.failedPinAttempts,
        pinLockedUntil: r.pinLockedUntil,
        expiresAt: r.expiresAt,
        revokedAt: r.revokedAt,
        viewCount: r.viewCount,
        downloadCount: r.downloadCount,
        lastAccessedAt: r.lastAccessedAt,
        acknowledgedAt: r.acknowledgedAt,
        acknowledgedByName: r.acknowledgedByName,
        acknowledgedInstitution: r.acknowledgedInstitution,
        acknowledgedNote: r.acknowledgedNote,
        waStatus: r.waStatus,
        waRecipients: Array.isArray(r.waRecipientsJson)
            ? (r.waRecipientsJson as CrossBorderWaRecipientLog[])
            : [],
        waLastSentAt: r.waLastSentAt,
        createdAt: r.createdAt,
    }));

    const hasReferralSet = new Set(
        referrals.map((r) => `${r.program}:${r.reportId}`),
    );
    const unreferredArchivedCases: UnreferredArchivedCase[] = [];
    const pushIfMissing = (
        program: CrossBorderReferralProgram,
        rows: Array<{
            id: string;
            reportNumber: string;
            targetCity: string | null;
            kota: string | null;
            notes: string | null;
            updatedAt: Date;
        }>,
    ) => {
        for (const r of rows) {
            if (hasReferralSet.has(`${program}:${r.id}`)) continue;
            unreferredArchivedCases.push({
                program,
                reportId: r.id,
                reportNumber: r.reportNumber,
                targetCity: r.targetCity?.trim() || r.kota?.trim() || '-',
                dispositionNotes: r.notes,
                updatedAt: r.updatedAt,
            });
        }
    };

    pushIfMissing('DBD', dbdArch);
    pushIfMissing('GHPR', ghprArch);
    pushIfMissing('PAGHBTB', paghArch);
    pushIfMissing('LEPTO', leptoArch);
    unreferredArchivedCases.sort(
        (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    );

    return { serverNowMs: Date.now(), referrals, unreferredArchivedCases };
}

export async function regenerateAndSendCrossBorderReferral(
    actor: Actor,
    input: {
        program: CrossBorderReferralProgram;
        reportId: string;
        extraPhones?: string[];
    },
): Promise<
    | { ok: true; summary: CrossBorderDispatchSummary }
    | { ok: false; error: string }
> {
    try {
        const snapshot = await loadCrossBorderCaseSnapshot(
            input.program,
            input.reportId,
        );
        if (!snapshot) {
            return { ok: false, error: 'Laporan kasus tidak ditemukan.' };
        }
        if (snapshot.status !== 'ARCHIVED_CROSS_BORDER') {
            return {
                ok: false,
                error: 'Hanya kasus luar wilayah yang sudah diverifikasi Dinkes yang dapat dikirim.',
            };
        }
        const summary = await triggerAutoCrossBorderReferral(actor, {
            program: input.program,
            reportId: input.reportId,
            reportNumber: snapshot.reportNumber,
            targetCity: snapshot.targetCity,
            dispositionNotes: snapshot.dispositionNotes,
            extraPhones: input.extraPhones,
        });
        return { ok: true, summary };
    } catch (err) {
        return {
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : 'Gagal membuat token & mengirim WA rujukan.',
        };
    }
}

export async function revokeCrossBorderReferral(
    actor: Actor,
    referralId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const auth = requireCrossBorderAdminOrDinkes(actor);
    if (!auth.ok) return { ok: false, error: auth.error! };
    if (!isValidUuid(referralId)) {
        return { ok: false, error: 'ID rujukan tidak valid.' };
    }
    await ensureDatabaseSchema();
    const [updated] = await getDb()
        .update(crossBorderReferrals)
        .set({
            revokedAt: new Date(),
            revokedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(crossBorderReferrals.id, referralId))
        .returning({ id: crossBorderReferrals.id });
    if (!updated) return { ok: false, error: 'Rujukan tidak ditemukan.' };
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'CROSS_BORDER_REFERRAL',
        entityId: referralId,
        changes: { revokedAt: { from: null, to: 'REVOKED' } },
    });
    return { ok: true };
}

// ── Public Token-Gated Helpers (Zero PII before PIN unlock) ──────────────────

async function findReferralByToken(rawToken: string) {
    const clean = rawToken.trim();
    if (!clean || clean.length < 16 || clean.length > 128) return null;
    await ensureDatabaseSchema();
    const tokenHash = hashReferralToken(clean);
    const [row] = await getDb()
        .select()
        .from(crossBorderReferrals)
        .where(eq(crossBorderReferrals.tokenHash, tokenHash))
        .limit(1);
    return row ?? null;
}

export async function getPublicReferralMeta(
    rawToken: string,
): Promise<PublicReferralMeta & { referralId?: string }> {
    const row = await findReferralByToken(rawToken);
    if (!row) return { valid: false, status: 'NOT_FOUND' };

    const now = Date.now();
    if (row.revokedAt) {
        return {
            valid: false,
            status: 'REVOKED',
            reportNumber: row.reportNumber,
            targetCity: row.targetCity,
        };
    }
    if (row.expiresAt.getTime() <= now) {
        return {
            valid: false,
            status: 'EXPIRED',
            reportNumber: row.reportNumber,
            targetCity: row.targetCity,
            expiresAt: row.expiresAt.toISOString(),
        };
    }
    if (row.pinLockedUntil && row.pinLockedUntil.getTime() > now) {
        return {
            valid: false,
            status: 'LOCKED',
            reportNumber: row.reportNumber,
            targetCity: row.targetCity,
            pinLockedUntil: row.pinLockedUntil.toISOString(),
            expiresAt: row.expiresAt.toISOString(),
        };
    }

    const program = row.program as CrossBorderReferralProgram;
    return {
        valid: true,
        status: 'ACTIVE',
        referralId: row.id,
        program,
        programLabel: CROSS_BORDER_PROGRAM_LABEL[program] ?? program,
        reportNumber: row.reportNumber,
        targetCity: row.targetCity,
        verifiedByName: row.verifiedByName,
        verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
        expiresAt: row.expiresAt.toISOString(),
        acknowledgedAt: row.acknowledgedAt
            ? row.acknowledgedAt.toISOString()
            : null,
        acknowledgedInstitution: row.acknowledgedInstitution,
    };
}

export async function unlockPublicReferralWithPin(
    rawToken: string,
    pin: string,
    ipKey: string,
): Promise<
    | {
          ok: true;
          cookieValue: string;
          snapshot: CrossBorderReferralSnapshot;
          acknowledgedAt: string | null;
          acknowledgedByName: string | null;
          acknowledgedInstitution: string | null;
      }
    | { ok: false; status: number; error: string }
> {
    const rate = await consumeRateLimit(`cbr-unlock:${ipKey}`, 60, 15);
    if (!rate.allowed) {
        return {
            ok: false,
            status: 429,
            error: 'Terlalu banyak percobaan. Silakan tunggu beberapa saat.',
        };
    }

    const row = await findReferralByToken(rawToken);
    if (!row) {
        return {
            ok: false,
            status: 404,
            error: 'Tautan rujukan tidak ditemukan atau tidak valid.',
        };
    }

    const now = new Date();
    if (row.revokedAt) {
        return {
            ok: false,
            status: 410,
            error: 'Tautan rujukan ini telah dicabut oleh Dinas Kesehatan.',
        };
    }
    if (row.expiresAt.getTime() <= now.getTime()) {
        return {
            ok: false,
            status: 410,
            error: 'Tautan rujukan telah kedaluwarsa (melebihi 3 hari).',
        };
    }
    if (row.pinLockedUntil && row.pinLockedUntil.getTime() > now.getTime()) {
        return {
            ok: false,
            status: 423,
            error: 'Tautan sementara terkunci karena terlalu banyak salah PIN. Coba lagi dalam 15 menit.',
        };
    }

    const validPin = verifyReferralPinHash(row.id, pin, row.pinHash);
    const db = getDb();
    if (!validPin) {
        const nextAttempts = row.failedPinAttempts + 1;
        const shouldLock = nextAttempts >= CROSS_BORDER_MAX_PIN_ATTEMPTS;
        await db
            .update(crossBorderReferrals)
            .set({
                failedPinAttempts: nextAttempts,
                pinLockedUntil: shouldLock
                    ? new Date(now.getTime() + CROSS_BORDER_PIN_LOCK_MS)
                    : null,
                updatedAt: now,
            })
            .where(eq(crossBorderReferrals.id, row.id));

        return {
            ok: false,
            status: shouldLock ? 423 : 401,
            error: shouldLock
                ? 'Kode PIN salah 5 kali. Tautan dikunci selama 15 menit.'
                : `Kode PIN tidak sesuai. Sisa percobaan: ${Math.max(0, CROSS_BORDER_MAX_PIN_ATTEMPTS - nextAttempts)}.`,
        };
    }

    await db
        .update(crossBorderReferrals)
        .set({
            failedPinAttempts: 0,
            pinLockedUntil: null,
            viewCount: sql`${crossBorderReferrals.viewCount} + 1`,
            lastAccessedAt: now,
            updatedAt: now,
        })
        .where(eq(crossBorderReferrals.id, row.id));

    const snapshot = await loadCrossBorderCaseSnapshot(
        row.program as CrossBorderReferralProgram,
        row.reportId,
        {
            verifiedByName: row.verifiedByName,
            verifiedAt: row.verifiedAt,
            targetCity: row.targetCity,
            dispositionNotes: row.dispositionNotes,
        },
    );
    if (!snapshot) {
        return {
            ok: false,
            status: 404,
            error: 'Data kasus rujukan tidak tersedia.',
        };
    }

    return {
        ok: true,
        cookieValue: createUnlockCookieValue(row.id, now.getTime()),
        snapshot,
        acknowledgedAt: row.acknowledgedAt
            ? row.acknowledgedAt.toISOString()
            : null,
        acknowledgedByName: row.acknowledgedByName,
        acknowledgedInstitution: row.acknowledgedInstitution,
    };
}

export async function getUnlockedPublicReferralSnapshot(
    rawToken: string,
    cookieValue: string | undefined | null,
): Promise<{
    referralId: string;
    snapshot: CrossBorderReferralSnapshot;
    expiresAt: string;
    acknowledgedAt: string | null;
    acknowledgedByName: string | null;
    acknowledgedInstitution: string | null;
} | null> {
    const row = await findReferralByToken(rawToken);
    if (!row) return null;
    if (row.revokedAt || row.expiresAt.getTime() <= Date.now()) return null;
    if (!verifyUnlockCookieValue(cookieValue, row.id)) return null;

    const snapshot = await loadCrossBorderCaseSnapshot(
        row.program as CrossBorderReferralProgram,
        row.reportId,
        {
            verifiedByName: row.verifiedByName,
            verifiedAt: row.verifiedAt,
            targetCity: row.targetCity,
            dispositionNotes: row.dispositionNotes,
        },
    );
    if (!snapshot) return null;

    return {
        referralId: row.id,
        snapshot,
        expiresAt: row.expiresAt.toISOString(),
        acknowledgedAt: row.acknowledgedAt
            ? row.acknowledgedAt.toISOString()
            : null,
        acknowledgedByName: row.acknowledgedByName,
        acknowledgedInstitution: row.acknowledgedInstitution,
    };
}

export async function recordPublicReferralPdfDownload(
    referralId: string,
): Promise<void> {
    await getDb()
        .update(crossBorderReferrals)
        .set({
            downloadCount: sql`${crossBorderReferrals.downloadCount} + 1`,
            lastAccessedAt: new Date(),
            updatedAt: new Date(),
        })
        .where(eq(crossBorderReferrals.id, referralId));
}

export async function acknowledgePublicReferral(
    rawToken: string,
    cookieValue: string | undefined | null,
    input: {
        receiverName: string;
        receiverInstitution: string;
        note?: string | null;
    },
): Promise<
    | { ok: true; acknowledgedAt: string }
    | { ok: false; status: number; error: string }
> {
    const unlocked = await getUnlockedPublicReferralSnapshot(
        rawToken,
        cookieValue,
    );
    if (!unlocked) {
        return {
            ok: false,
            status: 401,
            error: 'Sesi rujukan tidak aktif. Silakan masukkan ulang kode PIN.',
        };
    }

    const receiverName = input.receiverName.trim();
    const receiverInstitution = input.receiverInstitution.trim();
    const note = input.note?.trim() || null;
    if (receiverName.length < 2 || receiverInstitution.length < 2) {
        return {
            ok: false,
            status: 400,
            error: 'Nama petugas dan instansi Dinkes tujuan wajib diisi.',
        };
    }

    const now = new Date();
    const db = getDb();
    await db
        .update(crossBorderReferrals)
        .set({
            acknowledgedAt: now,
            acknowledgedByName: receiverName,
            acknowledgedInstitution: receiverInstitution,
            acknowledgedNote: note,
            updatedAt: now,
        })
        .where(eq(crossBorderReferrals.id, unlocked.referralId));

    const entityType =
        unlocked.snapshot.program === 'DBD'
            ? 'REPORT_RS'
            : unlocked.snapshot.program === 'GHPR'
              ? 'GHPR_REPORT'
              : unlocked.snapshot.program === 'PAGHBTB'
                ? 'PAGHBTB_REPORT'
                : 'LEPTO_REPORT';

    await db.insert(entityHistory).values({
        entityType,
        entityId: unlocked.snapshot.reportId,
        eventType: 'NOTIFICATION_SENT',
        description: `Rujukan luar wilayah dikonfirmasi diterima oleh ${receiverName} (${receiverInstitution})${note ? ` · ${note}` : ''}.`,
        newValue: 'CROSS_BORDER_ACKNOWLEDGED',
        category: 'ADMINISTRATION',
    });

    return { ok: true, acknowledgedAt: now.toISOString() };
}
