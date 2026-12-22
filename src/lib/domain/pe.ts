import { and, asc, desc, eq, inArray, notExists, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
    peHouseholdSurveys,
    reportsPE,
    reportsRS,
    systemSettings,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii } from '@/lib/crypto';
import {
    buildEntomologySurveyRows,
    calculateEntomologyMetrics,
} from '@/lib/entomology-calculator';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { enqueueWaSafe, insertNotifications } from './notify';
import { reportTenantScopeSql } from './reports';
import { buildWaReportMessage } from './wa-templates';

export {
    type CreatePeInput,
    createPeSchema,
    householdSchema,
    type SavePuskesmasPeDefaultsInput,
    savePuskesmasPeDefaultsSchema,
    type UpdatePeDocumentMetaInput,
    updatePeDocumentMetaSchema,
} from './form-contracts';

import {
    type CreatePeInput,
    canEditPeDocumentMeta,
    extractPeLetterhead,
    isValidPeBannerDataUrl,
    isValidPeImageDataUrl,
    mergePeHouseholdsWithDetails,
    normalizeHouseholdSuspects,
    normalizeRtRw,
    type PeDocumentDefaults,
    type PeHouseholdDetailMeta,
    type PeLetterhead,
    type ResolvedPeDocumentMeta,
    type SavePuskesmasPeDefaultsInput,
    summarizePeHouseholdContacts,
    type UpdatePeDocumentMetaInput,
} from './form-contracts';

export type CreatePeResult =
    { ok: true; id: string } | { ok: false; error: string };

export type PeCandidateDetail = {
    id: string;
    reportNumber: string;
    patientName: string;
    patientNik: string;
    patientAddress: string;
    phoneNumber: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    caseType: string;
    kelurahan: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    dengueBlot: 'POSITIF' | 'NEGATIF' | 'TIDAK_DIPERIKSA' | null;
    igm: 'POSITIF' | 'NEGATIF' | 'TIDAK_DIPERIKSA' | null;
    igg: 'POSITIF' | 'NEGATIF' | 'TIDAK_DIPERIKSA' | null;
    plateletCount: number | null;
    hematocrit: number | null;
    admissionDate: Date;
    symptomOnsetDate: Date | null;
    diagnosisDate: Date | null;
    diagnosis: string | null;
    assignedPuskesmasId?: string | null;
};

function decryptOrDash(value: string | null | undefined): string {
    if (!value) return '';
    try {
        return decryptPii(value);
    } catch {
        return '—';
    }
}

const PE_LETTERHEAD_GLOBAL_KEY = 'PE_LETTERHEAD_GLOBAL';

const LETTERHEAD_TEXT_KEYS = [
    'kopLine1',
    'kopLine2',
    'kopLine3',
    'kopSub',
    'footerText',
    'signatureCity',
    'letterDateText',
    'headPrefix',
    'headTitle',
    'officerTitle',
    'lampiranOfficerTitle',
    'peFormTitle',
    'peFormSubtitle',
    'peBlankoSubtitle',
    'peLampiranTag',
    'peLampiranTitle',
    'peLampiranSubtitle',
    'peLampiranFootnote',
    'peCustomNotes',
    'kadinkesNomor',
    'kadinkesSifat',
    'kadinkesPerihal',
    'kadinkesKepada',
    'kadinkesSalam',
    'kadinkesPembuka',
    'kadinkesTindakLanjutTitle',
    'kadinkesTindakLanjutBody',
    'kadinkesIsiTambahan',
    'kadinkesPenutup',
    'kadinkesTembusanTitle',
    'kadinkesTembusan',
    'camatNomor',
    'camatLampiran',
    'camatPerihal',
    'camatKepada',
    'camatSalam',
    'camatPembuka',
    'camatDukunganTitle',
    'camatDukunganBody',
    'camatIsiTambahan',
    'camatPenutup',
    'camatTembusanTitle',
    'camatTembusan',
    'srikandiTanggalText',
    'srikandiNomor',
    'srikandiHal',
    'srikandiTujuan',
    'srikandiTujuanKota',
    'srikandiPembuka',
    'srikandiFoggingDateText',
    'srikandiTindakLanjutTitle',
    'srikandiTindakLanjutBody',
    'srikandiIsiTambahan',
    'srikandiPenutup',
    'srikandiJabatanPengirim',
    'srikandiTtdPlaceholder',
    'srikandiNamaPengirim',
    'srikandiTembusanTitle',
    'srikandiTembusan',
    'srikandiElectronicFooterText',
] as const;

const LETTERHEAD_CLEARABLE_TEXT_KEYS = [
    'kadinkesKepadaPrefix',
    'kadinkesLampiran',
    'camatKepadaPrefix',
    'camatSifat',
    'srikandiSifat',
    'srikandiLampiran',
    'srikandiKepadaPrefix',
    'srikandiSalam',
    'srikandiPangkatPengirim',
    'srikandiNipPengirim',
] as const;

const LETTERHEAD_BOOL_KEYS = [
    'showFooter',
    'kadinkesShowTable',
    'kadinkesShowTindakLanjutBox',
    'camatShowTable',
    'camatShowDukunganBox',
    'srikandiShowCaseDetails',
    'srikandiIncludeLampiranJentik',
    'srikandiShowTable',
    'srikandiShowTindakLanjutBox',
    'srikandiShowElectronicFooter',
] as const;

const LETTERHEAD_IMAGE_KEYS = [
    'kopLogoDataUrl',
    'kopLogoRightDataUrl',
    'headSignatureDataUrl',
    'officerSignatureDataUrl',
] as const;

function normalizeLetterheadFromInput(
    input: Partial<PeLetterhead>,
    preserveClearedImages = false,
): PeLetterhead {
    const out: PeLetterhead = {};
    for (const key of LETTERHEAD_TEXT_KEYS) {
        const val = input[key];
        if (typeof val === 'string' && val.trim()) {
            out[key] = val.trim();
        }
    }
    for (const key of LETTERHEAD_CLEARABLE_TEXT_KEYS) {
        const val = input[key];
        if (typeof val === 'string') {
            out[key] = val.trim();
        }
    }
    for (const key of LETTERHEAD_BOOL_KEYS) {
        const val = input[key];
        if (typeof val === 'boolean') {
            out[key] = val;
        }
    }

    if (input.kopMode === 'text' || input.kopMode === 'banner') {
        out.kopMode = input.kopMode;
    }
    if (
        input.kopLogoSize === 'sm' ||
        input.kopLogoSize === 'md' ||
        input.kopLogoSize === 'lg'
    ) {
        out.kopLogoSize = input.kopLogoSize;
    }
    if (
        input.kopLine12Weight === 'bold' ||
        input.kopLine12Weight === 'normal'
    ) {
        out.kopLine12Weight = input.kopLine12Weight;
    }
    if (input.kopAlign === 'center' || input.kopAlign === 'left') {
        out.kopAlign = input.kopAlign;
    }
    if (
        input.kopBorderStyle === 'double' ||
        input.kopBorderStyle === 'single' ||
        input.kopBorderStyle === 'thick' ||
        input.kopBorderStyle === 'none'
    ) {
        out.kopBorderStyle = input.kopBorderStyle;
    }
    if (
        input.kopFontScale === 'sm' ||
        input.kopFontScale === 'md' ||
        input.kopFontScale === 'lg'
    ) {
        out.kopFontScale = input.kopFontScale;
    }
    if (
        input.docFontFamily === 'Helvetica' ||
        input.docFontFamily === 'Times-Roman'
    ) {
        out.docFontFamily = input.docFontFamily;
    }
    if (
        input.bodyFontSize === 'sm' ||
        input.bodyFontSize === 'md' ||
        input.bodyFontSize === 'lg'
    ) {
        out.bodyFontSize = input.bodyFontSize;
    }
    if (
        input.kadinkesSignerMode === 'head_only' ||
        input.kadinkesSignerMode === 'both'
    ) {
        out.kadinkesSignerMode = input.kadinkesSignerMode;
    }
    if (
        input.camatSignerMode === 'head_only' ||
        input.camatSignerMode === 'both'
    ) {
        out.camatSignerMode = input.camatSignerMode;
    }

    if (isValidPeBannerDataUrl(input.kopBannerDataUrl)) {
        out.kopBannerDataUrl = input.kopBannerDataUrl;
    } else if (preserveClearedImages && input.kopBannerDataUrl === '') {
        out.kopBannerDataUrl = '';
    }

    for (const imgKey of LETTERHEAD_IMAGE_KEYS) {
        const val = input[imgKey];
        if (isValidPeImageDataUrl(val)) {
            out[imgKey] = val;
        } else if (preserveClearedImages && val === '') {
            out[imgKey] = '';
        }
    }
    return out;
}

function hasAnyLetterheadInput(input: Partial<PeLetterhead>): boolean {
    return (
        LETTERHEAD_TEXT_KEYS.some((key) => input[key] !== undefined) ||
        LETTERHEAD_CLEARABLE_TEXT_KEYS.some(
            (key) => input[key] !== undefined,
        ) ||
        LETTERHEAD_BOOL_KEYS.some((key) => input[key] !== undefined) ||
        LETTERHEAD_IMAGE_KEYS.some((key) => input[key] !== undefined) ||
        input.kopBannerDataUrl !== undefined ||
        input.kopMode !== undefined ||
        input.kopLogoSize !== undefined ||
        input.kopLine12Weight !== undefined ||
        input.kopAlign !== undefined ||
        input.kopBorderStyle !== undefined ||
        input.kopFontScale !== undefined ||
        input.docFontFamily !== undefined ||
        input.bodyFontSize !== undefined ||
        input.kadinkesSignerMode !== undefined ||
        input.camatSignerMode !== undefined
    );
}

function peLetterheadSettingKey(institutionId?: string | null): string {
    return institutionId && isValidUuid(institutionId)
        ? `PE_LETTERHEAD_${institutionId}`
        : PE_LETTERHEAD_GLOBAL_KEY;
}

function parseDefaultsJson(raw: string): PeDocumentDefaults | null {
    try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object') return null;
        const pick = (k: string) =>
            typeof parsed[k] === 'string'
                ? parsed[k].trim() || undefined
                : undefined;
        const pickImg = (k: string) =>
            isValidPeImageDataUrl(parsed[k])
                ? (parsed[k] as string)
                : undefined;
        const out: PeDocumentDefaults = {};
        for (const key of LETTERHEAD_TEXT_KEYS) {
            const v = pick(key);
            if (v !== undefined) out[key] = v;
        }
        for (const key of LETTERHEAD_CLEARABLE_TEXT_KEYS) {
            if (typeof parsed[key] === 'string') {
                out[key] = parsed[key].trim();
            }
        }
        for (const key of LETTERHEAD_BOOL_KEYS) {
            if (typeof parsed[key] === 'boolean') {
                out[key] = parsed[key] as boolean;
            }
        }
        if (parsed.kopMode === 'text' || parsed.kopMode === 'banner') {
            out.kopMode = parsed.kopMode;
        }
        if (isValidPeBannerDataUrl(parsed.kopBannerDataUrl)) {
            out.kopBannerDataUrl = parsed.kopBannerDataUrl;
        }
        if (
            parsed.kopLogoSize === 'sm' ||
            parsed.kopLogoSize === 'md' ||
            parsed.kopLogoSize === 'lg'
        ) {
            out.kopLogoSize = parsed.kopLogoSize;
        }
        if (
            parsed.kopLine12Weight === 'bold' ||
            parsed.kopLine12Weight === 'normal'
        ) {
            out.kopLine12Weight = parsed.kopLine12Weight;
        }
        if (parsed.kopAlign === 'center' || parsed.kopAlign === 'left') {
            out.kopAlign = parsed.kopAlign;
        }
        if (
            parsed.kopBorderStyle === 'double' ||
            parsed.kopBorderStyle === 'single' ||
            parsed.kopBorderStyle === 'thick' ||
            parsed.kopBorderStyle === 'none'
        ) {
            out.kopBorderStyle = parsed.kopBorderStyle;
        }
        if (
            parsed.kopFontScale === 'sm' ||
            parsed.kopFontScale === 'md' ||
            parsed.kopFontScale === 'lg'
        ) {
            out.kopFontScale = parsed.kopFontScale;
        }
        if (
            parsed.docFontFamily === 'Helvetica' ||
            parsed.docFontFamily === 'Times-Roman'
        ) {
            out.docFontFamily = parsed.docFontFamily;
        }
        if (
            parsed.bodyFontSize === 'sm' ||
            parsed.bodyFontSize === 'md' ||
            parsed.bodyFontSize === 'lg'
        ) {
            out.bodyFontSize = parsed.bodyFontSize;
        }
        if (
            parsed.kadinkesSignerMode === 'head_only' ||
            parsed.kadinkesSignerMode === 'both'
        ) {
            out.kadinkesSignerMode = parsed.kadinkesSignerMode;
        }
        if (
            parsed.camatSignerMode === 'head_only' ||
            parsed.camatSignerMode === 'both'
        ) {
            out.camatSignerMode = parsed.camatSignerMode;
        }
        for (const imgKey of LETTERHEAD_IMAGE_KEYS) {
            const v = pickImg(imgKey);
            if (v !== undefined) out[imgKey] = v;
        }
        const officerName = pick('officerName');
        const officerNip = pick('officerNip');
        const headOfPuskesmasName = pick('headOfPuskesmasName');
        const headOfPuskesmasNip = pick('headOfPuskesmasNip');
        if (officerName !== undefined) out.officerName = officerName;
        if (officerNip !== undefined) out.officerNip = officerNip;
        if (headOfPuskesmasName !== undefined)
            out.headOfPuskesmasName = headOfPuskesmasName;
        if (headOfPuskesmasNip !== undefined)
            out.headOfPuskesmasNip = headOfPuskesmasNip;
        return out;
    } catch {
        return null;
    }
}

export async function getPuskesmasPeDefaults(
    institutionId?: string | null,
): Promise<PeDocumentDefaults | null> {
    if (institutionId && isValidUuid(institutionId)) {
        const [instRow] = await getDb()
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(
                eq(systemSettings.key, peLetterheadSettingKey(institutionId)),
            )
            .limit(1);
        if (instRow?.value) {
            return parseDefaultsJson(instRow.value);
        }
    }
    const [globalRow] = await getDb()
        .select({ value: systemSettings.value })
        .from(systemSettings)
        .where(eq(systemSettings.key, PE_LETTERHEAD_GLOBAL_KEY))
        .limit(1);
    return globalRow?.value ? parseDefaultsJson(globalRow.value) : null;
}

export async function savePuskesmasPeDefaults(
    institutionId: string | null | undefined,
    defaults: PeDocumentDefaults,
): Promise<void> {
    const key = peLetterheadSettingKey(institutionId);
    const payload: PeDocumentDefaults = {
        ...normalizeLetterheadFromInput(defaults, false),
        ...(defaults.officerName?.trim()
            ? { officerName: defaults.officerName.trim() }
            : {}),
        ...(defaults.officerNip?.trim()
            ? { officerNip: defaults.officerNip.trim() }
            : {}),
        ...(defaults.headOfPuskesmasName?.trim()
            ? { headOfPuskesmasName: defaults.headOfPuskesmasName.trim() }
            : {}),
        ...(defaults.headOfPuskesmasNip?.trim()
            ? { headOfPuskesmasNip: defaults.headOfPuskesmasNip.trim() }
            : {}),
    };
    const now = new Date();
    await getDb()
        .insert(systemSettings)
        .values({
            key,
            value: JSON.stringify(payload),
            type: 'json',
            category: 'PE_LETTERHEAD',
            description:
                'Default kop surat dan penandatangan hasil PE Puskesmas',
            isPublic: false,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
                value: JSON.stringify(payload),
                updatedAt: now,
            },
        });
}

function normalizeLabChoice(
    val: string | null | undefined,
): 'POSITIF' | 'NEGATIF' | 'TIDAK_DIPERIKSA' | null {
    if (!val) return null;
    const upper = val.trim().toUpperCase();
    if (upper === 'POSITIF' || upper === 'POSITIVE' || upper === '+') {
        return 'POSITIF';
    }
    if (upper === 'NEGATIF' || upper === 'NEGATIVE' || upper === '-') {
        return 'NEGATIF';
    }
    if (upper === 'TIDAK_DIPERIKSA') return 'TIDAK_DIPERIKSA';
    return null;
}

/**
 * Reports a Puskesmas has accepted but not yet investigated. Includes decrypted
 * patient identity and laboratory results for auto-population into the PE form.
 */
export async function peCandidates(
    actor: Actor,
    specificReportId?: string,
): Promise<{
    rows: PeCandidateDetail[];
    total: number;
}> {
    const institutionId = scopeToInstitution(actor);
    const db = getDb();

    const whereConditions = [
        inArray(reportsRS.status, ['ASSIGNED_ACCEPTED', 'PE_IN_PROGRESS']),
        notExists(
            db
                .select({ id: reportsPE.id })
                .from(reportsPE)
                .where(eq(reportsPE.reportRSId, reportsRS.id)),
        ),
    ];

    if (institutionId) {
        whereConditions.push(eq(reportsRS.assignedPuskesmasId, institutionId));
    }

    const selectFields = {
        id: reportsRS.id,
        reportNumber: reportsRS.reportNumber,
        patientNameEncrypted: reportsRS.patientNameEncrypted,
        patientNikEncrypted: reportsRS.patientNikEncrypted,
        patientAddressEncrypted: reportsRS.patientAddressEncrypted,
        phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
        patientAge: reportsRS.patientAge,
        patientGender: reportsRS.patientGender,
        caseType: reportsRS.caseType,
        kelurahan: reportsRS.kelurahan,
        kecamatan: reportsRS.kecamatan,
        kota: reportsRS.kota,
        provinsi: reportsRS.provinsi,
        rt: reportsRS.rt,
        rw: reportsRS.rw,
        latitude: reportsRS.latitude,
        longitude: reportsRS.longitude,
        dengueBlot: reportsRS.dengueBlot,
        igm: reportsRS.igm,
        igg: reportsRS.igg,
        plateletCount: reportsRS.plateletCount,
        hematocrit: reportsRS.hematocrit,
        admissionDate: reportsRS.admissionDate,
        symptomOnsetDate: reportsRS.symptomOnsetDate,
        diagnosisDate: reportsRS.diagnosisDate,
        diagnosis: reportsRS.diagnosis,
        assignedPuskesmasId: reportsRS.assignedPuskesmasId,
    };

    const rows = await db
        .select(selectFields)
        .from(reportsRS)
        .where(and(...whereConditions))
        .orderBy(desc(reportsRS.createdAt))
        .limit(100);

    const mapCandidate = (r: (typeof rows)[number]): PeCandidateDetail => ({
        id: r.id,
        reportNumber: r.reportNumber,
        patientName: decryptOrDash(r.patientNameEncrypted),
        patientNik: decryptOrDash(r.patientNikEncrypted),
        patientAddress: decryptOrDash(r.patientAddressEncrypted),
        phoneNumber: decryptOrDash(r.phoneNumberEncrypted),
        patientAge: r.patientAge,
        patientGender: r.patientGender,
        caseType: r.caseType,
        kelurahan: r.kelurahan ?? '',
        kecamatan: r.kecamatan ?? '',
        kota: r.kota ?? '',
        provinsi: r.provinsi ?? '',
        rt: r.rt ?? null,
        rw: r.rw ?? null,
        latitude: r.latitude ? Number(r.latitude) : null,
        longitude: r.longitude ? Number(r.longitude) : null,
        dengueBlot: normalizeLabChoice(r.dengueBlot),
        igm: normalizeLabChoice(r.igm),
        igg: normalizeLabChoice(r.igg),
        plateletCount: r.plateletCount,
        hematocrit: r.hematocrit ? Number(r.hematocrit) : null,
        admissionDate: r.admissionDate,
        symptomOnsetDate: r.symptomOnsetDate,
        diagnosisDate: r.diagnosisDate,
        diagnosis: r.diagnosis,
        assignedPuskesmasId: r.assignedPuskesmasId,
    });

    let candidates: PeCandidateDetail[] = rows.map(mapCandidate);

    // If a specific reportId is requested (e.g. from query param) and not present in candidate list, fetch directly
    if (
        specificReportId &&
        isValidUuid(specificReportId) &&
        !candidates.some((c) => c.id === specificReportId)
    ) {
        const [specificRow] = await db
            .select(selectFields)
            .from(reportsRS)
            .where(
                and(
                    eq(reportsRS.id, specificReportId),
                    institutionId
                        ? eq(reportsRS.assignedPuskesmasId, institutionId)
                        : sql`true`,
                ),
            )
            .limit(1);

        if (specificRow) {
            candidates = [mapCandidate(specificRow), ...candidates];
        }
    }

    if (candidates.length > 0) {
        await audit({
            actor,
            action: 'READ_PII',
            entityType: 'REPORT_RS',
            entityId: candidates[0].id,
            changes: {
                peCandidateCount: { from: null, to: candidates.length },
            },
        });
    }

    return { rows: candidates, total: candidates.length };
}

function isHouseholdPositive(h: CreatePeInput['households'][number]): boolean {
    return (
        Boolean(h.insidePositive) ||
        Boolean(h.outsidePositive) ||
        (h.positiveContainers ?? 0) > 0 ||
        h.larvaCount > 0
    );
}

function toHouseholdDetailsPayload(
    households: CreatePeInput['households'],
    insertedIds?: ReadonlyArray<string>,
): PeHouseholdDetailMeta[] {
    return households.map((h, idx) => {
        const suspects = normalizeHouseholdSuspects(h);
        const anyFever = suspects.some((s) => Boolean(s.hasFever));
        const anyBleeding = suspects.some((s) =>
            Boolean(s.hasBleedingOrTourniquet),
        );
        const anyDbd = suspects.some((s) => Boolean(s.rdtNs1Positive));
        const joinedNames = suspects
            .map((s) => s.name?.trim())
            .filter(Boolean)
            .join(', ');
        return {
            ...(insertedIds?.[idx] ? { surveyId: insertedIds[idx] } : {}),
            rowIndex: idx,
            address: h.address,
            ...(h.containersChecked !== undefined
                ? { containersChecked: h.containersChecked }
                : {}),
            ...(h.positiveContainers !== undefined
                ? { positiveContainers: h.positiveContainers }
                : {}),
            ...(h.insidePositive !== undefined
                ? { insidePositive: Boolean(h.insidePositive) }
                : {}),
            ...(h.outsidePositive !== undefined
                ? { outsidePositive: Boolean(h.outsidePositive) }
                : {}),
            ...(anyFever ? { hasFeverContact: true } : {}),
            ...(anyBleeding
                ? { hasBleedingContact: true, tourniquetPositive: true }
                : {}),
            ...(anyDbd ? { rdtNs1Positive: true } : {}),
            ...(joinedNames ? { suspectName: joinedNames.slice(0, 120) } : {}),
            ...(suspects.length === 1 && suspects[0]?.age !== undefined
                ? { suspectAge: suspects[0].age }
                : {}),
            ...(suspects.length > 0 ? { suspects } : {}),
            ...(h.notes?.trim() ? { notes: h.notes.trim() } : {}),
        };
    });
}

export async function createPe(
    actor: Actor,
    input: CreatePeInput,
): Promise<CreatePeResult> {
    if (
        actor.role !== 'PUSKESMAS' &&
        actor.role !== 'ADMIN' &&
        !hasPermission(actor.permissions, 'pe:create')
    ) {
        return {
            ok: false,
            error: 'Hanya puskesmas, petugas program, atau admin yang dapat mengisi PE.',
        };
    }

    const actorInstitutionId = scopeToInstitution(actor);

    if (actor.role === 'PUSKESMAS' && !actorInstitutionId) {
        return { ok: false, error: 'Akun Anda belum terhubung ke puskesmas.' };
    }

    const [report] = await getDb()
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            caseType: reportsRS.caseType,
            admissionDate: reportsRS.admissionDate,
            patientNikEncrypted: reportsRS.patientNikEncrypted,
            patientNameEncrypted: reportsRS.patientNameEncrypted,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
            sourceFacilityName: reportsRS.sourceFacilityName,
            status: reportsRS.status,
            institutionId: reportsRS.institutionId,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, input.reportRSId))
        .limit(1);

    if (
        !report ||
        (actor.role === 'PUSKESMAS' &&
            report.assignedPuskesmasId !== actorInstitutionId)
    ) {
        return {
            ok: false,
            error: 'Laporan tidak ditemukan di puskesmas Anda.',
        };
    }

    // Resolve the PE owner explicitly: a Puskesmas actor must use its own
    // institution (already guarded above), everything else falls back through
    // the assigned Puskesmas to the reporting facility.
    let institutionId: string;
    if (actor.role === 'PUSKESMAS') {
        if (!actorInstitutionId) {
            return {
                ok: false,
                error: 'Akun Puskesmas Anda belum terhubung ke institusi.',
            };
        }
        institutionId = actorInstitutionId;
    } else {
        institutionId =
            actorInstitutionId ??
            report.assignedPuskesmasId ??
            report.institutionId;
    }

    if (
        report.status !== 'ASSIGNED_ACCEPTED' &&
        report.status !== 'PE_IN_PROGRESS'
    ) {
        return { ok: false, error: 'Laporan belum diterima puskesmas.' };
    }

    const contactSummary = summarizePeHouseholdContacts(input.households);
    const effectiveHasOtherDengue =
        Boolean(input.hasOtherDenguePatients) ||
        contactSummary.otherDengueCount > 0;
    const effectiveOtherFeverCount = Math.max(
        input.otherFeverCasesCount ?? 0,
        contactSummary.feverSuspectsCount,
    );

    const peDefaults = await getPuskesmasPeDefaults(institutionId);
    const resolvedOfficerName =
        input.officerName.trim() ||
        peDefaults?.officerName ||
        input.officerName;
    const resolvedOfficerNip =
        input.officerNip?.trim() || peDefaults?.officerNip || null;
    const resolvedHeadName =
        input.headOfPuskesmasName?.trim() ||
        peDefaults?.headOfPuskesmasName ||
        null;
    const resolvedHeadNip =
        input.headOfPuskesmasNip?.trim() ||
        peDefaults?.headOfPuskesmasNip ||
        null;

    const metrics = calculateEntomologyMetrics(
        buildEntomologySurveyRows(input.households),
        effectiveHasOtherDengue,
        effectiveOtherFeverCount,
    );

    const db = getDb();
    const baseInsertMs = Date.now();
    const baseFormData = {
        rt: normalizeRtRw(input.rt) ?? null,
        rw: normalizeRtRw(input.rw) ?? null,
        clinicalSymptoms: input.clinicalSymptoms ?? [],
        labRdtNs1: input.labRdtNs1 ?? 'TIDAK_DIPERIKSA',
        labIgm: input.labIgm ?? 'TIDAK_DIPERIKSA',
        labIgg: input.labIgg ?? 'TIDAK_DIPERIKSA',
        labPlatelet: input.labPlatelet ?? null,
        labHematocrit: input.labHematocrit ?? null,
        hasOtherDenguePatients: effectiveHasOtherDengue,
        respondentAge: input.respondentAge ?? null,
        respondentAddress: input.respondentAddress ?? null,
        respondentJob: input.respondentJob ?? null,
        patientJob: input.patientJob ?? null,
        mainComplaint: input.mainComplaint ?? null,
        symptomOnsetDate: input.symptomOnsetDate ?? null,
        firstActionTaken: input.firstActionTaken ?? null,
        dengueAttackOrder: input.dengueAttackOrder ?? null,
        comorbidity: input.comorbidity ?? null,
        treatmentGiven: input.treatmentGiven ?? null,
        currentPatientCondition: input.currentPatientCondition ?? null,
        additionalNotes: input.additionalNotes ?? null,
        ...(hasAnyLetterheadInput(input)
            ? { letterhead: normalizeLetterheadFromInput(input) }
            : {}),
    };

    let created: { id: string };
    try {
        created = await db.transaction(async (tx) => {
            const [pe] = await tx
                .insert(reportsPE)
                .values({
                    reportRSId: input.reportRSId,
                    institutionId,
                    peDate: input.peDate,
                    officerName: resolvedOfficerName,
                    officerId: actor.userId,
                    officerNip: resolvedOfficerNip,
                    headOfPuskesmasName: resolvedHeadName,
                    headOfPuskesmasNip: resolvedHeadNip,
                    respondentName: input.respondentName || null,
                    respondentRelation: input.respondentRelation || null,
                    travelHistory14d: input.travelHistory14d || null,
                    otherFeverCasesCount: effectiveOtherFeverCount,
                    housesInspected: metrics.totalHousesChecked,
                    housesPositive: metrics.positiveHousesCount,
                    containersInspected: metrics.totalContainersChecked,
                    containersPositive: metrics.positiveContainersCount,
                    abj: String(metrics.abj),
                    houseIndex: String(metrics.hi),
                    containerIndex: String(metrics.ci),
                    breteauIndex: String(metrics.bi),
                    transmissionRisk: metrics.transmissionRisk,
                    foggingRecommended: metrics.foggingRecommended,
                    rt: normalizeRtRw(input.rt) ?? null,
                    rw: normalizeRtRw(input.rw) ?? null,
                    formData: {
                        ...baseFormData,
                        householdDetails: toHouseholdDetailsPayload(
                            input.households,
                        ),
                    },
                    createdById: actor.userId,
                    sourceInvestigationDone: Boolean(input.sourceLocation),
                    sourceLocation: input.sourceLocation || null,
                    conclusion: input.conclusion || metrics.actionPlan,
                    recommendation: input.recommendation || metrics.actionPlan,
                    status: 'SUBMITTED',
                })
                .returning({ id: reportsPE.id });

            if (!pe) throw new Error('INSERT_FAILED');

            const insertedSurveys = await tx
                .insert(peHouseholdSurveys)
                .values(
                    input.households.map((h, idx) => ({
                        reportPEId: pe.id,
                        address: h.address,
                        houseCount: h.houseCount,
                        population: h.population,
                        larvaCount: isHouseholdPositive(h) ? 1 : 0,
                        larvaType: h.larvaType || null,
                        abateUsed: h.abateUsed ?? false,
                        notes: h.notes?.trim() || null,
                        createdAt: new Date(baseInsertMs + idx * 10),
                        updatedAt: new Date(baseInsertMs + idx * 10),
                    })),
                )
                .returning({ id: peHouseholdSurveys.id });

            await tx
                .update(reportsPE)
                .set({
                    formData: {
                        ...baseFormData,
                        householdDetails: toHouseholdDetailsPayload(
                            input.households,
                            insertedSurveys.map((s) => s.id),
                        ),
                    },
                })
                .where(eq(reportsPE.id, pe.id));

            // Status advances only inside the same transaction as the PE row: a PE
            // without its report flipped (or vice versa) is the drift C10 produced.
            const moved = await tx
                .update(reportsRS)
                .set({
                    status: 'PE_COMPLETED',
                    ...(input.rt
                        ? { rt: normalizeRtRw(input.rt) ?? input.rt }
                        : {}),
                    ...(input.rw
                        ? { rw: normalizeRtRw(input.rw) ?? input.rw }
                        : {}),
                    updatedById: actor.userId,
                    updatedAt: new Date(),
                })
                .where(
                    and(
                        eq(reportsRS.id, input.reportRSId),
                        inArray(reportsRS.status, [
                            'ASSIGNED_ACCEPTED',
                            'PE_IN_PROGRESS',
                        ]),
                    ),
                )
                .returning({ id: reportsRS.id });

            if (!moved[0]) throw new Error('ILLEGAL_STATE');

            return pe;
        });
    } catch (error) {
        // A second PE for the same report hits the unique index on
        // report_rs_id; that is a field error, not a 500.
        const code =
            (error as { cause?: { code?: string }; code?: string }).cause
                ?.code ?? (error as { code?: string }).code;
        if (code === '23505') {
            return { ok: false, error: 'Laporan ini sudah punya PE.' };
        }
        throw error;
    }

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'REPORT_PE',
        entityId: created.id,
        changes: {
            reportRSId: { from: null, to: input.reportRSId },
            institutionId: { from: null, to: institutionId },
            abj: { from: null, to: metrics.abj },
            foggingRecommended: { from: null, to: metrics.foggingRecommended },
        },
    });

    try {
        const riskLabel =
            metrics.transmissionRisk === 'POSITIF_PENULARAN'
                ? 'Positif Penularan · Rekomendasi Fogging'
                : 'Negatif Penularan';
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: 'Hasil PE selesai dilaporkan',
                message: `PE ${report.reportNumber} (Kel. ${report.kelurahan ?? '-'}) telah disubmit (${riskLabel}) dan menunggu verifikasi Dinkes.`,
                type: 'PE_COMPLETED',
                entityType: 'REPORT_RS',
                entityId: input.reportRSId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            reportRSId: input.reportRSId,
            eventKind: 'PE_COMPLETED',
            message: buildWaReportMessage({
                eventKind: 'PE_COMPLETED',
                reportId: input.reportRSId,
                reportNumber: report.reportNumber,
                patientNik: decryptOrDash(report.patientNikEncrypted),
                patientName: decryptOrDash(report.patientNameEncrypted),
                patientAddress: decryptOrDash(report.patientAddressEncrypted),
                patientPhone: decryptOrDash(report.phoneNumberEncrypted),
                caseType: report.caseType,
                admissionDate: report.admissionDate,
                kelurahan: report.kelurahan,
                kecamatan: report.kecamatan,
                kota: report.kota,
                rt: normalizeRtRw(input.rt) ?? report.rt,
                rw: normalizeRtRw(input.rw) ?? report.rw,
                sourceFacilityName: report.sourceFacilityName,
                statusOrSla: `Hasil PE selesai (${riskLabel}) — menunggu verifikasi Dinkes`,
            }),
        });
    } catch (err) {
        console.error('[pe] notify dinkes error:', err);
    }

    return { ok: true, id: created.id };
}

export async function peDetail(actor: Actor, id: string) {
    if (!isValidUuid(id)) return null;
    if (actor.role === 'RUMAH_SAKIT') return null;
    const institutionId = scopeToInstitution(actor);
    const tenantScope = reportTenantScopeSql(actor);

    const rows = await getDb()
        .select({
            pe: reportsPE,
            reportNumber: reportsRS.reportNumber,
            reportRSId: reportsRS.id,
            reportStatus: reportsRS.status,
            admissionDate: reportsRS.admissionDate,
            kelurahan: reportsRS.kelurahan,
            kota: reportsRS.kota,
            institutionId: reportsRS.institutionId,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
        })
        .from(reportsPE)
        .innerJoin(reportsRS, eq(reportsRS.id, reportsPE.reportRSId))
        .where(
            institutionId && tenantScope
                ? and(
                      eq(reportsPE.id, id),
                      sql`(${reportsPE.institutionId} = ${institutionId} or ${tenantScope})`,
                  )
                : eq(reportsPE.id, id),
        )
        .limit(1);

    const row = rows[0];
    if (!row) return null;

    // A PE carries household addresses and occupant counts: reading one is a
    // PII access like reading the report itself.
    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'REPORT_PE',
        entityId: id,
    });

    const rawHouseholds = await getDb()
        .select()
        .from(peHouseholdSurveys)
        .where(eq(peHouseholdSurveys.reportPEId, id))
        .orderBy(asc(peHouseholdSurveys.createdAt), asc(peHouseholdSurveys.id));

    const households = mergePeHouseholdsWithDetails(
        rawHouseholds,
        row.pe.formData,
    );

    return { ...row, households };
}

const LOCKED_REPORT_STATUSES = new Set([
    'VERIFIED',
    'FOGGING_REQUIRED',
    'SIKLUS_1_DONE',
    'SIKLUS_2_DONE',
    'CLOSED',
]);

export async function deletePe(
    actor: Actor,
    peId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isValidUuid(peId)) {
        return { ok: false, error: 'ID data PE tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select({
            id: reportsPE.id,
            reportRSId: reportsPE.reportRSId,
            institutionId: reportsPE.institutionId,
            peStatus: reportsPE.status,
            reportStatus: reportsRS.status,
        })
        .from(reportsPE)
        .innerJoin(reportsRS, eq(reportsRS.id, reportsPE.reportRSId))
        .where(eq(reportsPE.id, peId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Data PE tidak ditemukan.' };
    }

    const isPrivileged = actor.role === 'ADMIN' || actor.role === 'DINKES';
    const isAuthorized =
        isPrivileged ||
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.institutionId);

    if (!isAuthorized) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk menghapus data PE faskes lain.',
        };
    }

    if (
        !isPrivileged &&
        (row.peStatus === 'VERIFIED' ||
            LOCKED_REPORT_STATUSES.has(row.reportStatus))
    ) {
        return {
            ok: false,
            error: 'Data PE yang sudah terverifikasi atau sedang dalam tahap fogging/penutupan tidak dapat dihapus.',
        };
    }

    await db.transaction(async (tx) => {
        // Hapus laporan PE (cascade menghapus peHouseholdSurveys, peTasks, attachments terkait)
        await tx.delete(reportsPE).where(eq(reportsPE.id, peId));

        // Kembalikan status reportsRS ke ASSIGNED_ACCEPTED agar laporan siap diselidiki kembali
        await tx
            .update(reportsRS)
            .set({
                status: 'ASSIGNED_ACCEPTED',
                updatedById: actor.userId,
                updatedAt: new Date(),
            })
            .where(eq(reportsRS.id, row.reportRSId));
    });

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'REPORT_PE',
        entityId: peId,
        changes: {
            reportRSId: { from: row.reportRSId, to: null },
        },
    });

    return { ok: true };
}

export async function updatePe(
    actor: Actor,
    peId: string,
    input: Partial<CreatePeInput>,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    if (!isValidUuid(peId)) {
        return { ok: false, error: 'ID data PE tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select({
            id: reportsPE.id,
            reportRSId: reportsPE.reportRSId,
            reportNumber: reportsRS.reportNumber,
            kelurahan: reportsRS.kelurahan,
            institutionId: reportsPE.institutionId,
            formData: reportsPE.formData,
            peStatus: reportsPE.status,
            reportStatus: reportsRS.status,
        })
        .from(reportsPE)
        .innerJoin(reportsRS, eq(reportsRS.id, reportsPE.reportRSId))
        .where(eq(reportsPE.id, peId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Data PE tidak ditemukan.' };
    }

    const isPrivileged = actor.role === 'ADMIN' || actor.role === 'DINKES';
    const isAuthorized =
        isPrivileged ||
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.institutionId);

    if (!isAuthorized) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk mengubah data PE faskes lain.',
        };
    }

    if (
        !isPrivileged &&
        (row.peStatus === 'VERIFIED' ||
            LOCKED_REPORT_STATUSES.has(row.reportStatus))
    ) {
        return {
            ok: false,
            error: 'Data PE yang sudah terverifikasi atau sedang dalam tahap fogging/penutupan tidak dapat diubah.',
        };
    }

    let metricsUpdates: Record<string, unknown> = {};
    let householdContactOverrides: {
        hasOtherDenguePatients?: boolean;
        otherFeverCasesCount?: number;
        householdDetails?: PeHouseholdDetailMeta[];
    } = {};

    if (input.households && input.households.length > 0) {
        const contactSummary = summarizePeHouseholdContacts(input.households);
        const effectiveHasOtherDengue =
            Boolean(input.hasOtherDenguePatients) ||
            contactSummary.otherDengueCount > 0;
        const effectiveOtherFeverCount = Math.max(
            input.otherFeverCasesCount ?? 0,
            contactSummary.feverSuspectsCount,
        );
        householdContactOverrides = {
            hasOtherDenguePatients: effectiveHasOtherDengue,
            otherFeverCasesCount: effectiveOtherFeverCount,
            householdDetails: toHouseholdDetailsPayload(input.households),
        };

        const metrics = calculateEntomologyMetrics(
            buildEntomologySurveyRows(input.households),
            effectiveHasOtherDengue,
            effectiveOtherFeverCount,
        );

        metricsUpdates = {
            housesInspected: metrics.totalHousesChecked,
            housesPositive: metrics.positiveHousesCount,
            containersInspected: metrics.totalContainersChecked,
            containersPositive: metrics.positiveContainersCount,
            abj: String(metrics.abj),
            houseIndex: String(metrics.hi),
            containerIndex: String(metrics.ci),
            breteauIndex: String(metrics.bi),
            transmissionRisk: metrics.transmissionRisk,
            foggingRecommended: metrics.foggingRecommended,
            otherFeverCasesCount: effectiveOtherFeverCount,
            conclusion: input.conclusion || metrics.actionPlan,
            recommendation: input.recommendation || metrics.actionPlan,
        };
    }

    const existingFormData = (row.formData as Record<string, unknown>) ?? {};
    const updatedFormData = {
        ...existingFormData,
        ...(input.rt !== undefined ? { rt: input.rt } : {}),
        ...(input.rw !== undefined ? { rw: input.rw } : {}),
        ...(input.clinicalSymptoms
            ? { clinicalSymptoms: input.clinicalSymptoms }
            : {}),
        ...(input.labRdtNs1 ? { labRdtNs1: input.labRdtNs1 } : {}),
        ...(input.labIgm ? { labIgm: input.labIgm } : {}),
        ...(input.labIgg ? { labIgg: input.labIgg } : {}),
        ...(input.labPlatelet !== undefined
            ? { labPlatelet: input.labPlatelet }
            : {}),
        ...(input.labHematocrit !== undefined
            ? { labHematocrit: input.labHematocrit }
            : {}),
        ...(input.hasOtherDenguePatients !== undefined
            ? { hasOtherDenguePatients: Boolean(input.hasOtherDenguePatients) }
            : {}),
        ...(householdContactOverrides.hasOtherDenguePatients !== undefined
            ? {
                  hasOtherDenguePatients:
                      householdContactOverrides.hasOtherDenguePatients,
              }
            : {}),
        ...(householdContactOverrides.householdDetails
            ? { householdDetails: householdContactOverrides.householdDetails }
            : {}),
        ...(input.respondentAge !== undefined
            ? { respondentAge: input.respondentAge }
            : {}),
        ...(input.respondentAddress !== undefined
            ? { respondentAddress: input.respondentAddress }
            : {}),
        ...(input.respondentJob !== undefined
            ? { respondentJob: input.respondentJob }
            : {}),
        ...(input.patientJob !== undefined
            ? { patientJob: input.patientJob }
            : {}),
        ...(input.mainComplaint !== undefined
            ? { mainComplaint: input.mainComplaint }
            : {}),
        ...(input.symptomOnsetDate !== undefined
            ? { symptomOnsetDate: input.symptomOnsetDate }
            : {}),
        ...(input.firstActionTaken !== undefined
            ? { firstActionTaken: input.firstActionTaken }
            : {}),
        ...(input.dengueAttackOrder !== undefined
            ? { dengueAttackOrder: input.dengueAttackOrder }
            : {}),
        ...(input.comorbidity !== undefined
            ? { comorbidity: input.comorbidity }
            : {}),
        ...(input.treatmentGiven !== undefined
            ? { treatmentGiven: input.treatmentGiven }
            : {}),
        ...(input.currentPatientCondition !== undefined
            ? { currentPatientCondition: input.currentPatientCondition }
            : {}),
        ...(input.additionalNotes !== undefined
            ? { additionalNotes: input.additionalNotes }
            : {}),
        ...(hasAnyLetterheadInput(input)
            ? {
                  letterhead: {
                      ...extractPeLetterhead(existingFormData),
                      ...normalizeLetterheadFromInput(input),
                      ...(input.kopLine1 === '' ? { kopLine1: undefined } : {}),
                      ...(input.kopLine2 === '' ? { kopLine2: undefined } : {}),
                      ...(input.kopLine3 === '' ? { kopLine3: undefined } : {}),
                      ...(input.kopSub === '' ? { kopSub: undefined } : {}),
                  },
              }
            : {}),
    };

    const normRt =
        input.rt !== undefined ? (normalizeRtRw(input.rt) ?? null) : undefined;
    const normRw =
        input.rw !== undefined ? (normalizeRtRw(input.rw) ?? null) : undefined;
    const isResubmittingRejectedPe =
        row.peStatus === 'REJECTED' || row.reportStatus === 'REJECTED';

    await db.transaction(async (tx) => {
        await tx
            .update(reportsPE)
            .set({
                ...(input.peDate ? { peDate: input.peDate } : {}),
                ...(input.officerName
                    ? { officerName: input.officerName }
                    : {}),
                ...(input.officerNip !== undefined
                    ? { officerNip: input.officerNip || null }
                    : {}),
                ...(input.headOfPuskesmasName !== undefined
                    ? { headOfPuskesmasName: input.headOfPuskesmasName || null }
                    : {}),
                ...(input.headOfPuskesmasNip !== undefined
                    ? { headOfPuskesmasNip: input.headOfPuskesmasNip || null }
                    : {}),
                ...(input.respondentName !== undefined
                    ? { respondentName: input.respondentName || null }
                    : {}),
                ...(input.respondentRelation !== undefined
                    ? { respondentRelation: input.respondentRelation || null }
                    : {}),
                ...(input.travelHistory14d !== undefined
                    ? { travelHistory14d: input.travelHistory14d || null }
                    : {}),
                ...(input.otherFeverCasesCount !== undefined
                    ? { otherFeverCasesCount: input.otherFeverCasesCount }
                    : {}),
                ...(normRt !== undefined ? { rt: normRt } : {}),
                ...(normRw !== undefined ? { rw: normRw } : {}),
                ...(input.sourceLocation !== undefined
                    ? {
                          sourceLocation: input.sourceLocation || null,
                          sourceInvestigationDone: Boolean(
                              input.sourceLocation,
                          ),
                      }
                    : {}),
                ...(isResubmittingRejectedPe ? { status: 'SUBMITTED' } : {}),
                ...metricsUpdates,
                formData: updatedFormData,
                updatedById: actor.userId,
                updatedAt: new Date(),
            })
            .where(eq(reportsPE.id, peId));

        if (input.households && input.households.length > 0) {
            const updateBaseMs = Date.now();
            await tx
                .delete(peHouseholdSurveys)
                .where(eq(peHouseholdSurveys.reportPEId, peId));
            const insertedSurveys = await tx
                .insert(peHouseholdSurveys)
                .values(
                    input.households.map((h, idx) => ({
                        reportPEId: peId,
                        address: h.address,
                        houseCount: h.houseCount,
                        population: h.population,
                        larvaCount: isHouseholdPositive(h) ? 1 : 0,
                        larvaType: h.larvaType || null,
                        abateUsed: h.abateUsed ?? false,
                        notes: h.notes?.trim() || null,
                        createdAt: new Date(updateBaseMs + idx * 10),
                        updatedAt: new Date(updateBaseMs + idx * 10),
                    })),
                )
                .returning({ id: peHouseholdSurveys.id });

            await tx
                .update(reportsPE)
                .set({
                    formData: {
                        ...updatedFormData,
                        householdDetails: toHouseholdDetailsPayload(
                            input.households,
                            insertedSurveys.map((s) => s.id),
                        ),
                    },
                })
                .where(eq(reportsPE.id, peId));
        }

        if (
            normRt !== undefined ||
            normRw !== undefined ||
            isResubmittingRejectedPe
        ) {
            await tx
                .update(reportsRS)
                .set({
                    ...(normRt !== undefined ? { rt: normRt } : {}),
                    ...(normRw !== undefined ? { rw: normRw } : {}),
                    ...(isResubmittingRejectedPe
                        ? {
                              status: 'PE_COMPLETED',
                              rejectionReason: null,
                          }
                        : {}),
                    updatedById: actor.userId,
                    updatedAt: new Date(),
                })
                .where(eq(reportsRS.id, row.reportRSId));
        }
    });

    if (isResubmittingRejectedPe) {
        try {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                {
                    title: 'Revisi PE dikirim ulang',
                    message: `Berkas PE ${row.reportNumber} (Kel. ${row.kelurahan ?? '-'}) telah diperbaiki oleh Puskesmas dan menunggu verifikasi ulang Dinkes.`,
                    type: 'PE_COMPLETED',
                    entityType: 'REPORT_RS',
                    entityId: row.reportRSId,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                reportRSId: row.reportRSId,
                eventKind: 'PE_COMPLETED',
                message: `[VEKTORIS] Revisi PE ${row.reportNumber} (Kel. ${row.kelurahan ?? '-'}) telah diperbaiki Puskesmas dan menunggu verifikasi ulang Dinkes.`,
            });
        } catch (err) {
            console.error('[pe] notify dinkes revision error:', err);
        }
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_PE',
        entityId: peId,
        changes: {
            updatedAt: { from: null, to: new Date().toISOString() },
        },
    });

    return { ok: true, id: peId };
}

export async function updatePeDocumentMeta(
    actor: Actor,
    peId: string,
    input: UpdatePeDocumentMetaInput,
): Promise<{ ok: true; reportRSId: string } | { ok: false; error: string }> {
    if (!isValidUuid(peId)) {
        return { ok: false, error: 'ID data PE tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select({
            id: reportsPE.id,
            reportRSId: reportsPE.reportRSId,
            peInstitutionId: reportsPE.institutionId,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            formData: reportsPE.formData,
            officerName: reportsPE.officerName,
            officerNip: reportsPE.officerNip,
            headOfPuskesmasName: reportsPE.headOfPuskesmasName,
            headOfPuskesmasNip: reportsPE.headOfPuskesmasNip,
        })
        .from(reportsPE)
        .innerJoin(reportsRS, eq(reportsRS.id, reportsPE.reportRSId))
        .where(eq(reportsPE.id, peId))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Data PE tidak ditemukan.' };
    }

    if (
        !canEditPeDocumentMeta({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            peInstitutionId: row.peInstitutionId,
            assignedPuskesmasId: row.assignedPuskesmasId,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk mengubah kop surat atau penandatangan PE ini.',
        };
    }

    const letterhead = normalizeLetterheadFromInput(input, true);
    const existingFormData = (row.formData as Record<string, unknown>) ?? {};
    const updatedFormData: Record<string, unknown> = {
        ...existingFormData,
        letterhead,
    };

    const nextOfficerName = input.officerName.trim();
    const nextOfficerNip = input.officerNip?.trim() || null;
    const nextHeadName = input.headOfPuskesmasName?.trim() || null;
    const nextHeadNip = input.headOfPuskesmasNip?.trim() || null;

    await db
        .update(reportsPE)
        .set({
            officerName: nextOfficerName,
            officerNip: nextOfficerNip,
            headOfPuskesmasName: nextHeadName,
            headOfPuskesmasNip: nextHeadNip,
            formData: updatedFormData,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(reportsPE.id, peId));

    if (input.saveAsDefault) {
        const targetInstitutionId =
            row.peInstitutionId || row.assignedPuskesmasId;
        await savePuskesmasPeDefaults(targetInstitutionId, {
            ...normalizeLetterheadFromInput(input, false),
            officerName: nextOfficerName,
            officerNip: nextOfficerNip ?? undefined,
            headOfPuskesmasName: nextHeadName ?? undefined,
            headOfPuskesmasNip: nextHeadNip ?? undefined,
        });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_PE',
        entityId: peId,
        changes: {
            documentMetaUpdated: { from: null, to: true },
            saveAsDefault: { from: null, to: Boolean(input.saveAsDefault) },
            officerNip: { from: row.officerNip, to: nextOfficerNip },
            headOfPuskesmasName: {
                from: row.headOfPuskesmasName,
                to: nextHeadName,
            },
            headOfPuskesmasNip: {
                from: row.headOfPuskesmasNip,
                to: nextHeadNip,
            },
        },
    });

    return { ok: true, reportRSId: row.reportRSId };
}

export async function updatePuskesmasPeDefaults(
    actor: Actor,
    input: SavePuskesmasPeDefaultsInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (actor.role === 'RUMAH_SAKIT') {
        return { ok: false, error: 'Akses ditolak untuk peran Rumah Sakit.' };
    }

    let targetInstitutionId: string | null = null;
    if (actor.role === 'PUSKESMAS') {
        if (!actor.institutionId || !isValidUuid(actor.institutionId)) {
            return {
                ok: false,
                error: 'Akun Puskesmas tidak memiliki institusi.',
            };
        }
        targetInstitutionId = actor.institutionId;
    } else {
        targetInstitutionId =
            input.institutionId && isValidUuid(input.institutionId)
                ? input.institutionId
                : null;
    }

    await savePuskesmasPeDefaults(targetInstitutionId, input);

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'INSTITUTION',
        entityId: targetInstitutionId ?? actor.userId,
        changes: {
            peDocumentDefaultsUpdated: { from: null, to: true },
        },
    });

    return { ok: true };
}

export function toPeLetterEditorValues(
    meta: ResolvedPeDocumentMeta,
    fallbackOfficerName = '',
) {
    return {
        kopMode: meta.kopMode,
        kopBannerDataUrl: meta.kopBannerDataUrl ?? '',
        kopLine1: meta.kopLine1,
        kopLine2: meta.kopLine2,
        kopLine3: meta.kopLine3,
        kopSub: meta.kopSub,
        kopLogoDataUrl: meta.kopLogoDataUrl ?? '',
        kopLogoRightDataUrl: meta.kopLogoRightDataUrl ?? '',
        kopLogoSize: meta.kopLogoSize,
        kopLine12Weight: meta.kopLine12Weight,
        kopAlign: meta.kopAlign,
        kopBorderStyle: meta.kopBorderStyle,
        kopFontScale: meta.kopFontScale,
        docFontFamily: meta.docFontFamily,
        bodyFontSize: meta.bodyFontSize,
        showFooter: meta.showFooter,
        footerText: meta.footerText,
        signatureCity: meta.signatureCity,
        letterDateText: meta.letterDateText,
        headPrefix: meta.headPrefix,
        headTitle: meta.headTitle,
        officerTitle: meta.officerTitle,
        lampiranOfficerTitle: meta.lampiranOfficerTitle,
        officerName:
            meta.officerName === '—' ? fallbackOfficerName : meta.officerName,
        officerNip: meta.officerNip,
        headOfPuskesmasName: meta.headOfPuskesmasName,
        headOfPuskesmasNip: meta.headOfPuskesmasNip,
        headSignatureDataUrl: meta.headSignatureDataUrl ?? '',
        officerSignatureDataUrl: meta.officerSignatureDataUrl ?? '',
        peFormTitle: meta.peFormTitle,
        peFormSubtitle: meta.peFormSubtitle,
        peBlankoSubtitle: meta.peBlankoSubtitle,
        peLampiranTag: meta.peLampiranTag,
        peLampiranTitle: meta.peLampiranTitle,
        peLampiranSubtitle: meta.peLampiranSubtitle,
        peLampiranFootnote: meta.peLampiranFootnote,
        peCustomNotes: meta.peCustomNotes,
        kadinkesNomor: meta.kadinkesNomor,
        kadinkesLampiran: meta.kadinkesLampiran,
        kadinkesSifat: meta.kadinkesSifat,
        kadinkesPerihal: meta.kadinkesPerihal,
        kadinkesKepadaPrefix: meta.kadinkesKepadaPrefix,
        kadinkesKepada: meta.kadinkesKepada,
        kadinkesSalam: meta.kadinkesSalam,
        kadinkesPembuka: meta.kadinkesPembuka,
        kadinkesShowTable: meta.kadinkesShowTable,
        kadinkesShowTindakLanjutBox: meta.kadinkesShowTindakLanjutBox,
        kadinkesTindakLanjutTitle: meta.kadinkesTindakLanjutTitle,
        kadinkesTindakLanjutBody: meta.kadinkesTindakLanjutBody,
        kadinkesIsiTambahan: meta.kadinkesIsiTambahan,
        kadinkesPenutup: meta.kadinkesPenutup,
        kadinkesTembusanTitle: meta.kadinkesTembusanTitle,
        kadinkesTembusan: meta.kadinkesTembusan,
        kadinkesSignerMode: meta.kadinkesSignerMode,
        camatNomor: meta.camatNomor,
        camatSifat: meta.camatSifat,
        camatLampiran: meta.camatLampiran,
        camatPerihal: meta.camatPerihal,
        camatKepadaPrefix: meta.camatKepadaPrefix,
        camatKepada: meta.camatKepada,
        camatSalam: meta.camatSalam,
        camatPembuka: meta.camatPembuka,
        camatShowTable: meta.camatShowTable,
        camatShowDukunganBox: meta.camatShowDukunganBox,
        camatDukunganTitle: meta.camatDukunganTitle,
        camatDukunganBody: meta.camatDukunganBody,
        camatIsiTambahan: meta.camatIsiTambahan,
        camatPenutup: meta.camatPenutup,
        camatTembusanTitle: meta.camatTembusanTitle,
        camatTembusan: meta.camatTembusan,
        camatSignerMode: meta.camatSignerMode,
        srikandiTanggalText: meta.srikandiTanggalText,
        srikandiNomor: meta.srikandiNomor,
        srikandiSifat: meta.srikandiSifat,
        srikandiLampiran: meta.srikandiLampiran,
        srikandiHal: meta.srikandiHal,
        srikandiKepadaPrefix: meta.srikandiKepadaPrefix,
        srikandiTujuan: meta.srikandiTujuan,
        srikandiTujuanKota: meta.srikandiTujuanKota,
        srikandiSalam: meta.srikandiSalam,
        srikandiPembuka: meta.srikandiPembuka,
        srikandiShowCaseDetails: meta.srikandiShowCaseDetails,
        srikandiFoggingDateText: meta.srikandiFoggingDateText,
        srikandiIncludeLampiranJentik: meta.srikandiIncludeLampiranJentik,
        srikandiShowTable: meta.srikandiShowTable,
        srikandiShowTindakLanjutBox: meta.srikandiShowTindakLanjutBox,
        srikandiTindakLanjutTitle: meta.srikandiTindakLanjutTitle,
        srikandiTindakLanjutBody: meta.srikandiTindakLanjutBody,
        srikandiIsiTambahan: meta.srikandiIsiTambahan,
        srikandiPenutup: meta.srikandiPenutup,
        srikandiJabatanPengirim: meta.srikandiJabatanPengirim,
        srikandiTtdPlaceholder: meta.srikandiTtdPlaceholder,
        srikandiNamaPengirim: meta.srikandiNamaPengirim,
        srikandiPangkatPengirim: meta.srikandiPangkatPengirim,
        srikandiNipPengirim: meta.srikandiNipPengirim,
        srikandiTembusanTitle: meta.srikandiTembusanTitle,
        srikandiTembusan: meta.srikandiTembusan,
        srikandiShowElectronicFooter: meta.srikandiShowElectronicFooter,
        srikandiElectronicFooterText: meta.srikandiElectronicFooterText,
    };
}
