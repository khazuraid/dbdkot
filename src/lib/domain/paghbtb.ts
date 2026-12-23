import {
    and,
    desc,
    eq,
    gte,
    inArray,
    lte,
    ne,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    auditLogs,
    institutions,
    paghbtbReports,
    users,
    waDispatches,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, encryptPii, hashPii } from '@/lib/crypto';
import type { Role } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { findPuskesmasByKelurahan } from './assignment';
import {
    buildPaghbtbHandlingHistory,
    type CaseHandlingHistoryItem,
} from './case-history';
import { parseWibDateOnly } from './form-contracts';
import {
    type CrossBorderDispatchSummary,
    triggerAutoCrossBorderReferral,
} from './cross-border-referral';
import { ensureDinkesInstitution } from './master';
import { resolveRevisedDomicileMutation } from './revised-domicile';
import { appendReasonWithRevision } from './revised-domicile-contracts';
import {
    enqueueWaSafe,
    insertNotifications,
    type NotifyTarget,
} from './notify';
import { isUserEligibleForProgramNotification } from './program-officers';
import { getRolePermissionsMap } from './role-permissions';
import {
    createPaghbtbReportSchema,
    disposeCrossBorderPaghbtbSchema,
    reassignPaghbtbSchema,
    rejectPaghbtbSchema,
    updatePaghbtbClinicalSchema,
    updatePaghbtbReportSchema,
    verifyPaghbtbSchema,
} from './paghbtb-contracts';
import {
    canEditOrDeletePaghbtbReport,
    canManagePaghbtbReport,
    canVerifyPaghbtbReport,
    evaluatePaghbtbClinicalGuidance,
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_NEED_ACTION_STATUSES,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_STATUS_LABEL,
    type PaghbtbAgentCategory,
    type PaghbtbAntivenomType,
    type PaghbtbCarePlan,
    type PaghbtbEnvenomationGrade,
    type PaghbtbExposureMechanism,
    type PaghbtbOutcome,
    type PaghbtbReportStatus,
} from './paghbtb-labels';
import { isCityCrossBorder } from './report-create';
import { resolveNewCaseWaTargets } from './wa-routing';
import { buildWaPaghbtbMessage, type WaPaghbtbEventKind } from './wa-templates';

function decryptSafe(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
        return decryptPii(value);
    } catch {
        return '[TIDAK DAPAT DIDEKRIPSI]';
    }
}

function isPgUniqueViolation(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const code =
        (err as { code?: string; cause?: { code?: string } }).code ??
        (err as { cause?: { code?: string } }).cause?.code;
    return code === '23505';
}

function computeAgeYears(
    birthDate: Date | null,
    refDate: Date,
    fallbackAge?: number,
): number {
    if (typeof fallbackAge === 'number' && Number.isFinite(fallbackAge)) {
        return Math.max(0, Math.min(130, Math.trunc(fallbackAge)));
    }
    if (!birthDate) return 0;
    let age = refDate.getUTCFullYear() - birthDate.getUTCFullYear();
    const m = refDate.getUTCMonth() - birthDate.getUTCMonth();
    if (m < 0 || (m === 0 && refDate.getUTCDate() < birthDate.getUTCDate())) {
        age--;
    }
    return Math.max(0, Math.min(130, age));
}

function parseOptionalDate(raw?: string | null): Date | null {
    if (!raw?.trim()) return null;
    const d = new Date(raw.trim());
    return Number.isNaN(d.getTime()) ? null : d;
}

export function paghbtbTenantScopeSql(actor: Actor): SQL | undefined {
    if (actor.role === 'ADMIN' || actor.role === 'DINKES') {
        return undefined;
    }
    if (!actor.institutionId) {
        return sql`false`;
    }
    return or(
        eq(paghbtbReports.institutionId, actor.institutionId),
        eq(paghbtbReports.assignedPuskesmasId, actor.institutionId),
    );
}

async function generatePaghbtbReportNumber(): Promise<string> {
    const db = getDb();
    const now = new Date();
    const jakartaDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    })
        .format(now)
        .replace(/-/g, '');
    const prefix = `PAGHBTB-${jakartaDate}-`;
    const [latest] = await db
        .select({ reportNumber: paghbtbReports.reportNumber })
        .from(paghbtbReports)
        .where(sql`${paghbtbReports.reportNumber} like ${`${prefix}%`}`)
        .orderBy(desc(paghbtbReports.reportNumber))
        .limit(1);

    const lastSeq = latest
        ? Number.parseInt(latest.reportNumber.slice(prefix.length), 10) || 0
        : 0;
    const nextSeq = String(lastSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
}

async function resolvePaghbtbSourceAndInstitution(
    actor: Actor,
    input: {
        sourceType?: 'RS' | 'PUSKESMAS_POLI' | 'DINKES';
        sourceInstitutionId?: string;
        sourceFacilityName?: string;
    },
): Promise<{
    institutionId: string;
    sourceType: 'RS' | 'PUSKESMAS_POLI' | 'DINKES';
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
}> {
    if (actor.role === 'RUMAH_SAKIT') {
        if (!actor.institutionId) {
            throw new Error(
                'Akun Rumah Sakit harus terhubung dengan institusi.',
            );
        }
        const [inst] = await getDb()
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, actor.institutionId))
            .limit(1);
        if (!inst) {
            throw new Error('Institusi Rumah Sakit tidak ditemukan.');
        }
        return {
            institutionId: inst.id,
            sourceType: 'RS',
            sourceInstitutionId: inst.id,
            sourceFacilityName: input.sourceFacilityName ?? inst.name,
        };
    }

    if (actor.role === 'PUSKESMAS') {
        if (!actor.institutionId) {
            throw new Error('Akun Puskesmas harus terhubung dengan institusi.');
        }
        const [inst] = await getDb()
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, actor.institutionId))
            .limit(1);
        if (!inst) {
            throw new Error('Institusi Puskesmas tidak ditemukan.');
        }
        if (input.sourceType === 'RS') {
            if (input.sourceInstitutionId) {
                const [rs] = await getDb()
                    .select({ id: institutions.id, name: institutions.name })
                    .from(institutions)
                    .where(
                        and(
                            eq(institutions.id, input.sourceInstitutionId),
                            eq(institutions.type, 'RUMAH_SAKIT'),
                            eq(institutions.isActive, true),
                        ),
                    )
                    .limit(1);
                if (rs) {
                    return {
                        institutionId: inst.id,
                        sourceType: 'RS',
                        sourceInstitutionId: rs.id,
                        sourceFacilityName: input.sourceFacilityName ?? rs.name,
                    };
                }
            }
            return {
                institutionId: inst.id,
                sourceType: 'RS',
                sourceInstitutionId: null,
                sourceFacilityName: input.sourceFacilityName ?? null,
            };
        }
        return {
            institutionId: inst.id,
            sourceType: 'PUSKESMAS_POLI',
            sourceInstitutionId: inst.id,
            sourceFacilityName: input.sourceFacilityName ?? inst.name,
        };
    }

    // DINKES / ADMIN
    if (input.sourceInstitutionId) {
        const [inst] = await getDb()
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
            })
            .from(institutions)
            .where(eq(institutions.id, input.sourceInstitutionId))
            .limit(1);
        if (!inst) {
            throw new Error('Institusi pelapor tidak ditemukan.');
        }
        const derivedSourceType =
            input.sourceType ??
            (inst.type === 'PUSKESMAS' ? 'PUSKESMAS_POLI' : 'RS');
        return {
            institutionId: inst.id,
            sourceType: derivedSourceType,
            sourceInstitutionId: inst.id,
            sourceFacilityName: input.sourceFacilityName ?? inst.name,
        };
    }

    const dinkes = await ensureDinkesInstitution();
    if (input.sourceType === 'RS') {
        return {
            institutionId: dinkes.id,
            sourceType: 'RS',
            sourceInstitutionId: null,
            sourceFacilityName: input.sourceFacilityName ?? null,
        };
    }
    return {
        institutionId: dinkes.id,
        sourceType: input.sourceType ?? 'DINKES',
        sourceInstitutionId: dinkes.id,
        sourceFacilityName: input.sourceFacilityName ?? dinkes.name,
    };
}

async function resolveRoutingForSubmit(params: {
    kota?: string | null;
    kelurahan?: string | null;
}): Promise<{
    status: PaghbtbReportStatus;
    assignedPuskesmasId: string | null;
    assignedAt: Date | null;
}> {
    if (await isCityCrossBorder(params.kota)) {
        return {
            status: 'CROSS_BORDER_PENDING',
            assignedPuskesmasId: null,
            assignedAt: null,
        };
    }
    const pkm = await findPuskesmasByKelurahan(params.kelurahan);
    if (pkm) {
        return {
            status: 'ASSIGNED',
            assignedPuskesmasId: pkm.id,
            assignedAt: new Date(),
        };
    }
    return {
        status: 'SUBMITTED',
        assignedPuskesmasId: null,
        assignedAt: null,
    };
}

function buildAntivenomSummaryText(params: {
    antivenomGiven: boolean;
    antivenomType?: string | null;
    antivenomVialCount?: number | null;
    antivenomTotalVials?: number | null;
}): string {
    if (!params.antivenomGiven) return 'Tidak diberikan';
    const typeLabel = params.antivenomType
        ? (PAGHBTB_ANTIVENOM_LABEL[
              params.antivenomType as PaghbtbAntivenomType
          ] ?? params.antivenomType)
        : 'SABU';
    const vials = params.antivenomTotalVials ?? params.antivenomVialCount;
    return vials ? `Ya (${typeLabel} · ${vials} vial)` : `Ya (${typeLabel})`;
}

async function dispatchPaghbtbEventNotification(params: {
    reportId: string;
    reportNumber: string;
    eventKind: WaPaghbtbEventKind;
    notifyTarget: NotifyTarget;
    waRole: 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT';
    waInstitutionId: string | null;
    inAppTitle: string;
    inAppMessage: string;
    patientName: string | null;
    patientNik: string | null;
    patientAddress: string | null;
    phonePrimary: string | null;
    phoneSecondary: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    treatmentDate?: Date | null;
    incidentAt?: Date | null;
    agentType: string;
    agentDetail: string | null;
    envenomationGrade: string;
    antivenomGiven: boolean;
    antivenomType: string | null;
    antivenomVialCount: number | null;
    antivenomTotalVials: number | null;
    sourceFacilityName: string | null;
    status: PaghbtbReportStatus;
    note?: string | null;
    includeReplyInstructions?: boolean;
}): Promise<void> {
    await insertNotifications(params.notifyTarget, {
        title: params.inAppTitle,
        message: params.inAppMessage,
        type: params.eventKind,
        entityType: 'PAGHBTB_REPORT',
        entityId: params.reportId,
    });

    const agentLabel = getPaghbtbAgentLabel(params.agentType);
    const msg = buildWaPaghbtbMessage({
        eventKind: params.eventKind,
        paghbtbReportId: params.reportId,
        reportNumber: params.reportNumber,
        patientNik: params.patientNik,
        patientName: params.patientName,
        patientAddress: params.patientAddress,
        patientPhonePrimary: params.phonePrimary,
        patientPhoneSecondary: params.phoneSecondary,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        kota: params.kota,
        treatmentDate: params.treatmentDate,
        incidentAt: params.incidentAt,
        agentInfo: params.agentDetail
            ? `${agentLabel} (${params.agentDetail})`
            : agentLabel,
        envenomationLabel:
            PAGHBTB_ENVENOMATION_LABEL[
                params.envenomationGrade as PaghbtbEnvenomationGrade
            ] ?? params.envenomationGrade,
        antivenomSummary: buildAntivenomSummaryText(params),
        sourceFacilityName: params.sourceFacilityName,
        statusOrSla: PAGHBTB_STATUS_LABEL[params.status],
        note: params.note,
        includeReplyInstructions: params.includeReplyInstructions,
    });

    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: params.waRole,
        institutionId: params.waInstitutionId,
        paghbtbReportId: params.reportId,
        eventKind: params.eventKind,
        message: msg,
    });
}

async function dispatchPaghbtbSubmissionSideEffects(params: {
    reportId: string;
    reportNumber: string;
    reporterRole?: Role;
    status: PaghbtbReportStatus;
    assignedPuskesmasId: string | null;
    isSevereAlert: boolean;
    patientName: string | null;
    patientNik: string | null;
    patientAddress: string | null;
    phonePrimary: string | null;
    phoneSecondary: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    treatmentDate?: Date | null;
    incidentAt?: Date | null;
    agentType: string;
    agentDetail: string | null;
    envenomationGrade: string;
    antivenomGiven: boolean;
    antivenomType: string | null;
    antivenomVialCount: number | null;
    antivenomTotalVials: number | null;
    sourceFacilityName: string | null;
}): Promise<void> {
    const effectiveReporterRole: Role = params.reporterRole ?? 'RUMAH_SAKIT';
    const isCrossBorder = params.status === 'CROSS_BORDER_PENDING';
    const waTargets = resolveNewCaseWaTargets(effectiveReporterRole, {
        hasAssignedPuskesmas: Boolean(params.assignedPuskesmasId),
        isCrossBorder,
    });
    let dinkesWaSent = false;

    if (isCrossBorder) {
        await dispatchPaghbtbEventNotification({
            ...params,
            eventKind: 'PAGHBTB_CROSS_BORDER',
            notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
            waRole: 'DINKES',
            waInstitutionId: null,
            inAppTitle: `PAGHBTB Lintas Wilayah · ${params.reportNumber}`,
            inAppMessage: `Kasus PAGHBTB di luar wilayah (${params.kota ?? '-'}) menunggu disposisi Dinkes.`,
        });
        dinkesWaSent = true;
    } else if (params.status === 'ASSIGNED' && params.assignedPuskesmasId) {
        if (waTargets.notifyPuskesmasWa) {
            await dispatchPaghbtbEventNotification({
                ...params,
                eventKind: 'PAGHBTB_ASSIGNED',
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: params.assignedPuskesmasId,
                    program: 'PAGHBTB',
                },
                waRole: 'PUSKESMAS',
                waInstitutionId: params.assignedPuskesmasId,
                inAppTitle: `Penugasan Kasus PAGHBTB · ${params.reportNumber}`,
                inAppMessage: `Kasus PAGHBTB baru (${getPaghbtbAgentLabel(params.agentType)}) di Kel. ${params.kelurahan ?? '-'} menunggu konfirmasi Puskesmas.`,
                includeReplyInstructions: true,
            });
        } else if (effectiveReporterRole !== 'PUSKESMAS') {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: params.assignedPuskesmasId,
                    program: 'PAGHBTB',
                },
                {
                    title: `Penugasan Kasus PAGHBTB · ${params.reportNumber}`,
                    message: `Kasus PAGHBTB baru (${getPaghbtbAgentLabel(params.agentType)}) di Kel. ${params.kelurahan ?? '-'} menunggu konfirmasi Puskesmas.`,
                    type: 'PAGHBTB_ASSIGNED',
                    entityType: 'PAGHBTB_REPORT',
                    entityId: params.reportId,
                },
            );
        }
    } else if (params.status === 'SUBMITTED') {
        await dispatchPaghbtbEventNotification({
            ...params,
            eventKind: 'PAGHBTB_ASSIGNED',
            notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
            waRole: 'DINKES',
            waInstitutionId: null,
            inAppTitle: `Kasus PAGHBTB Baru · ${params.reportNumber}`,
            inAppMessage: `Laporan PAGHBTB baru di Kel. ${params.kelurahan ?? '-'} perlu penetapan Puskesmas oleh Dinkes.`,
        });
        dinkesWaSent = true;
    }

    if (waTargets.notifyDinkesWa && !dinkesWaSent) {
        await dispatchPaghbtbEventNotification({
            ...params,
            eventKind: 'PAGHBTB_ASSIGNED',
            notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
            waRole: 'DINKES',
            waInstitutionId: null,
            inAppTitle: `Kasus PAGHBTB Baru · ${params.reportNumber}`,
            inAppMessage: `Laporan PAGHBTB baru (${getPaghbtbAgentLabel(params.agentType)}) dari ${params.sourceFacilityName ?? 'Faskes'} di Kel. ${params.kelurahan ?? '-'}.`,
            includeReplyInstructions: false,
        });
    }

    if (params.isSevereAlert) {
        await dispatchPaghbtbEventNotification({
            ...params,
            eventKind: 'PAGHBTB_SEVERE_ALERT',
            notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
            waRole: 'DINKES',
            waInstitutionId: null,
            inAppTitle: `ALERT Envenomasi Berat PAGHBTB · ${params.reportNumber}`,
            inAppMessage: `Tercatat kasus envenomasi/keracunan berat (${getPaghbtbAgentLabel(params.agentType)}) di ${params.sourceFacilityName ?? 'Faskes'}.`,
        });
    }
}

export async function createPaghbtbReport(actor: Actor, rawInput: unknown) {
    await ensureDatabaseSchema();
    const parsed = createPaghbtbReportSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ??
                'Input laporan PAGHBTB tidak valid',
        );
    }
    const data = parsed.data;
    const db = getDb();

    const incidentAt = parseOptionalDate(data.incidentAt);
    if (!incidentAt) {
        throw new Error('Tanggal & jam kejadian tidak valid');
    }
    const treatmentDate = parseWibDateOnly(data.treatmentDate);
    const birthDate = parseOptionalDate(data.patientBirthDate);
    const dischargeDate = parseOptionalDate(data.dischargeDate);
    const antivenomAdministeredAt = parseOptionalDate(
        data.antivenomAdministeredAt,
    );
    const computedAge = computeAgeYears(birthDate, incidentAt, data.patientAge);

    const source = await resolvePaghbtbSourceAndInstitution(actor, {
        sourceType: data.sourceType,
        sourceInstitutionId: data.sourceInstitutionId,
        sourceFacilityName: data.sourceFacilityName,
    });

    const guidance = evaluatePaghbtbClinicalGuidance({
        agentCategory: data.agentCategory,
        agentType: data.agentType,
        envenomationGrade: data.envenomationGrade,
        symptomTags: data.symptomTags,
    });
    const isSevereAlert =
        guidance.isSevere || data.patientOutcome === 'MENINGGAL';

    const routing =
        data.submitMode === 'SUBMIT'
            ? await resolveRoutingForSubmit({
                  kota: data.kota,
                  kelurahan: data.kelurahan,
              })
            : {
                  status: 'DRAFT' as PaghbtbReportStatus,
                  assignedPuskesmasId: null,
                  assignedAt: null,
              };

    const patientNikHash = data.patientNik ? hashPii(data.patientNik) : null;
    const totalVials =
        data.antivenomTotalVials ?? data.antivenomVialCount ?? null;

    let created: typeof paghbtbReports.$inferSelect | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
        const reportNumber = await generatePaghbtbReportNumber();
        try {
            const [row] = await db
                .insert(paghbtbReports)
                .values({
                    reportNumber,
                    medicalRecordNumber: data.medicalRecordNumber ?? null,
                    patientNameEncrypted: encryptPii(data.patientName),
                    patientNikEncrypted: data.patientNik
                        ? encryptPii(data.patientNik)
                        : null,
                    patientNikHash,
                    patientBirthPlace: data.patientBirthPlace ?? null,
                    patientBirthDate: birthDate,
                    patientAge: computedAge,
                    patientGender: data.patientGender,
                    phonePrimaryEncrypted: data.phonePrimary
                        ? encryptPii(data.phonePrimary)
                        : null,
                    phoneSecondaryEncrypted: data.phoneSecondary
                        ? encryptPii(data.phoneSecondary)
                        : null,
                    patientAddressEncrypted: encryptPii(
                        data.patientAddress ?? '-',
                    ),
                    patientOccupation: data.patientOccupation ?? null,
                    provinsi: data.provinsi ?? null,
                    kota: data.kota ?? null,
                    kecamatan: data.kecamatan ?? null,
                    kelurahan: data.kelurahan ?? null,
                    rt: data.rt ?? null,
                    rw: data.rw ?? null,
                    latitude: data.latitude ?? null,
                    longitude: data.longitude ?? null,
                    treatmentDate,
                    incidentAt,
                    incidentSameAsDomicile: data.incidentSameAsDomicile,
                    incidentAddressEncrypted:
                        !data.incidentSameAsDomicile && data.incidentAddress
                            ? encryptPii(data.incidentAddress)
                            : null,
                    incidentKelurahan: data.incidentSameAsDomicile
                        ? (data.kelurahan ?? null)
                        : (data.incidentKelurahan ?? null),
                    incidentKecamatan: data.incidentSameAsDomicile
                        ? (data.kecamatan ?? null)
                        : (data.incidentKecamatan ?? null),
                    incidentKota: data.incidentSameAsDomicile
                        ? (data.kota ?? null)
                        : (data.incidentKota ?? null),
                    agentCategory: data.agentCategory,
                    agentType: data.agentType,
                    agentDetail: data.agentDetail ?? null,
                    chronology: data.chronology ?? null,
                    activityAtIncident: data.activityAtIncident ?? null,
                    exposureMechanism: data.exposureMechanism,
                    biteCount: data.biteCount,
                    affectedBodyAreas: data.affectedBodyAreas,
                    affectedBodyDetail: data.affectedBodyDetail ?? null,
                    envenomationGrade: data.envenomationGrade,
                    symptomTags: data.symptomTags,
                    firstAidTags: data.firstAidTags,
                    igdInitialTreatment: data.igdInitialTreatment ?? null,
                    carePlan: data.carePlan,
                    dpjpName: data.dpjpName ?? null,
                    dpjpFollowUpTreatment: data.dpjpFollowUpTreatment ?? null,
                    antivenomGiven: data.antivenomGiven,
                    antivenomType: data.antivenomGiven
                        ? (data.antivenomType ?? 'SABU_POLIVALEN')
                        : null,
                    antivenomVialCount: data.antivenomGiven
                        ? (data.antivenomVialCount ?? null)
                        : null,
                    antivenomAdministeredAt: data.antivenomGiven
                        ? antivenomAdministeredAt
                        : null,
                    antivenomBrand: data.antivenomGiven
                        ? (data.antivenomBrand ?? null)
                        : null,
                    antivenomBatch: data.antivenomGiven
                        ? (data.antivenomBatch ?? null)
                        : null,
                    antivenomRoute: data.antivenomGiven
                        ? (data.antivenomRoute ?? null)
                        : null,
                    antivenomRepeatGiven: data.antivenomGiven
                        ? data.antivenomRepeatGiven
                        : false,
                    antivenomTotalVials: data.antivenomGiven
                        ? totalVials
                        : null,
                    antivenomAdverseReaction: data.antivenomGiven
                        ? data.antivenomAdverseReaction
                        : false,
                    antivenomAdverseNotes: data.antivenomGiven
                        ? (data.antivenomAdverseNotes ?? null)
                        : null,
                    patientOutcome: data.patientOutcome,
                    dischargeDate,
                    outcomeNotes: data.outcomeNotes ?? null,
                    isSevereAlert,
                    sourceType: source.sourceType,
                    sourceInstitutionId: source.sourceInstitutionId,
                    sourceFacilityName: source.sourceFacilityName,
                    institutionId: source.institutionId,
                    assignedPuskesmasId: routing.assignedPuskesmasId,
                    assignedAt: routing.assignedAt,
                    status: routing.status,
                    createdById: actor.userId,
                    updatedById: actor.userId,
                })
                .returning();
            created = row;
            break;
        } catch (err) {
            if (isPgUniqueViolation(err) && attempt < 4) continue;
            throw err;
        }
    }

    if (!created) {
        throw new Error('Gagal membuat nomor laporan PAGHBTB unik');
    }

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: created.id,
        changes: {
            reportNumber: { from: null, to: created.reportNumber },
            status: { from: null, to: created.status },
            agentType: { from: null, to: created.agentType },
        },
    });

    if (data.submitMode === 'SUBMIT') {
        await dispatchPaghbtbSubmissionSideEffects({
            reportId: created.id,
            reportNumber: created.reportNumber,
            reporterRole: actor.role,
            status: created.status,
            assignedPuskesmasId: created.assignedPuskesmasId,
            isSevereAlert: created.isSevereAlert,
            patientName: data.patientName,
            patientNik: data.patientNik ?? null,
            patientAddress: data.patientAddress ?? null,
            phonePrimary: data.phonePrimary ?? null,
            phoneSecondary: data.phoneSecondary ?? null,
            kelurahan: created.kelurahan,
            kecamatan: created.kecamatan,
            kota: created.kota,
            treatmentDate: created.treatmentDate,
            incidentAt: created.incidentAt,
            agentType: created.agentType,
            agentDetail: created.agentDetail,
            envenomationGrade: created.envenomationGrade,
            antivenomGiven: created.antivenomGiven,
            antivenomType: created.antivenomType,
            antivenomVialCount: created.antivenomVialCount,
            antivenomTotalVials: created.antivenomTotalVials,
            sourceFacilityName: created.sourceFacilityName,
        });
    }

    return created;
}

export async function updatePaghbtbReport(
    actor: Actor,
    reportId: string,
    rawInput: unknown,
) {
    await ensureDatabaseSchema();
    if (!isValidUuid(reportId)) {
        throw new Error('ID laporan PAGHBTB tidak valid');
    }
    const parsed = updatePaghbtbReportSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ??
                'Input perubahan PAGHBTB tidak valid',
        );
    }
    const data = parsed.data;
    const db = getDb();

    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);

    if (!existing) {
        throw new Error('Laporan PAGHBTB tidak ditemukan');
    }

    if (
        !canEditOrDeletePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        throw new Error(
            'Anda tidak berwenang mengubah laporan PAGHBTB pada status ini.',
        );
    }

    const incidentAt = parseOptionalDate(data.incidentAt);
    if (!incidentAt) {
        throw new Error('Tanggal & jam kejadian tidak valid');
    }
    const treatmentDate =
        data.treatmentDate !== undefined
            ? parseWibDateOnly(data.treatmentDate)
            : existing.treatmentDate;
    const birthDate = parseOptionalDate(data.patientBirthDate);
    const dischargeDate = parseOptionalDate(data.dischargeDate);
    const antivenomAdministeredAt = parseOptionalDate(
        data.antivenomAdministeredAt,
    );
    const computedAge = computeAgeYears(birthDate, incidentAt, data.patientAge);
    const guidance = evaluatePaghbtbClinicalGuidance({
        agentCategory: data.agentCategory,
        agentType: data.agentType,
        envenomationGrade: data.envenomationGrade,
        symptomTags: data.symptomTags,
    });
    const isSevereAlert =
        guidance.isSevere || data.patientOutcome === 'MENINGGAL';

    let nextStatus = existing.status;
    let nextAssignedPuskesmasId = existing.assignedPuskesmasId;
    let nextAssignedAt = existing.assignedAt;
    const shouldRouteOnSubmit =
        data.submitMode === 'SUBMIT' &&
        (existing.status === 'DRAFT' ||
            existing.status === 'PUSKESMAS_REJECTED' ||
            existing.status === 'REJECTED' ||
            existing.status === 'SUBMITTED' ||
            existing.status === 'CROSS_BORDER_PENDING' ||
            existing.status === 'ASSIGNED');

    if (shouldRouteOnSubmit) {
        const routed = await resolveRoutingForSubmit({
            kota: data.kota,
            kelurahan: data.kelurahan,
        });
        nextStatus = routed.status;
        nextAssignedPuskesmasId = routed.assignedPuskesmasId;
        nextAssignedAt = routed.assignedAt;
    } else if (data.submitMode === 'DRAFT' && existing.status === 'DRAFT') {
        nextStatus = 'DRAFT';
    }

    const totalVials =
        data.antivenomTotalVials ?? data.antivenomVialCount ?? null;

    const [updated] = await db
        .update(paghbtbReports)
        .set({
            medicalRecordNumber: data.medicalRecordNumber ?? null,
            patientNameEncrypted: encryptPii(data.patientName),
            patientNikEncrypted: data.patientNik
                ? encryptPii(data.patientNik)
                : null,
            patientNikHash: data.patientNik ? hashPii(data.patientNik) : null,
            patientBirthPlace: data.patientBirthPlace ?? null,
            patientBirthDate: birthDate,
            patientAge: computedAge,
            patientGender: data.patientGender,
            phonePrimaryEncrypted: data.phonePrimary
                ? encryptPii(data.phonePrimary)
                : null,
            phoneSecondaryEncrypted: data.phoneSecondary
                ? encryptPii(data.phoneSecondary)
                : null,
            patientAddressEncrypted: encryptPii(data.patientAddress ?? '-'),
            patientOccupation: data.patientOccupation ?? null,
            provinsi: data.provinsi ?? null,
            kota: data.kota ?? null,
            kecamatan: data.kecamatan ?? null,
            kelurahan: data.kelurahan ?? null,
            rt: data.rt ?? null,
            rw: data.rw ?? null,
            latitude: data.latitude ?? null,
            longitude: data.longitude ?? null,
            treatmentDate,
            incidentAt,
            incidentSameAsDomicile: data.incidentSameAsDomicile,
            incidentAddressEncrypted:
                !data.incidentSameAsDomicile && data.incidentAddress
                    ? encryptPii(data.incidentAddress)
                    : null,
            incidentKelurahan: data.incidentSameAsDomicile
                ? (data.kelurahan ?? null)
                : (data.incidentKelurahan ?? null),
            incidentKecamatan: data.incidentSameAsDomicile
                ? (data.kecamatan ?? null)
                : (data.incidentKecamatan ?? null),
            incidentKota: data.incidentSameAsDomicile
                ? (data.kota ?? null)
                : (data.incidentKota ?? null),
            agentCategory: data.agentCategory,
            agentType: data.agentType,
            agentDetail: data.agentDetail ?? null,
            chronology: data.chronology ?? null,
            activityAtIncident: data.activityAtIncident ?? null,
            exposureMechanism: data.exposureMechanism,
            biteCount: data.biteCount,
            affectedBodyAreas: data.affectedBodyAreas,
            affectedBodyDetail: data.affectedBodyDetail ?? null,
            envenomationGrade: data.envenomationGrade,
            symptomTags: data.symptomTags,
            firstAidTags: data.firstAidTags,
            igdInitialTreatment: data.igdInitialTreatment ?? null,
            carePlan: data.carePlan,
            dpjpName: data.dpjpName ?? null,
            dpjpFollowUpTreatment: data.dpjpFollowUpTreatment ?? null,
            antivenomGiven: data.antivenomGiven,
            antivenomType: data.antivenomGiven
                ? (data.antivenomType ?? 'SABU_POLIVALEN')
                : null,
            antivenomVialCount: data.antivenomGiven
                ? (data.antivenomVialCount ?? null)
                : null,
            antivenomAdministeredAt: data.antivenomGiven
                ? antivenomAdministeredAt
                : null,
            antivenomBrand: data.antivenomGiven
                ? (data.antivenomBrand ?? null)
                : null,
            antivenomBatch: data.antivenomGiven
                ? (data.antivenomBatch ?? null)
                : null,
            antivenomRoute: data.antivenomGiven
                ? (data.antivenomRoute ?? null)
                : null,
            antivenomRepeatGiven: data.antivenomGiven
                ? data.antivenomRepeatGiven
                : false,
            antivenomTotalVials: data.antivenomGiven ? totalVials : null,
            antivenomAdverseReaction: data.antivenomGiven
                ? data.antivenomAdverseReaction
                : false,
            antivenomAdverseNotes: data.antivenomGiven
                ? (data.antivenomAdverseNotes ?? null)
                : null,
            patientOutcome: data.patientOutcome,
            dischargeDate,
            outcomeNotes: data.outcomeNotes ?? null,
            isSevereAlert,
            ...(actor.role !== 'RUMAH_SAKIT' && data.sourceType
                ? {
                      sourceType: data.sourceType,
                      sourceInstitutionId: data.sourceInstitutionId ?? null,
                  }
                : {}),
            sourceFacilityName:
                data.sourceFacilityName ?? existing.sourceFacilityName,
            assignedPuskesmasId: nextAssignedPuskesmasId,
            assignedAt: nextAssignedAt,
            status: nextStatus,
            rejectionReason:
                nextStatus === 'ASSIGNED' ||
                nextStatus === 'CROSS_BORDER_PENDING' ||
                nextStatus === 'SUBMITTED'
                    ? null
                    : existing.rejectionReason,
            rejectionCategory:
                nextStatus === 'ASSIGNED' ||
                nextStatus === 'CROSS_BORDER_PENDING' ||
                nextStatus === 'SUBMITTED'
                    ? null
                    : existing.rejectionCategory,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: existing.status, to: updated.status },
        },
    });

    if (
        data.submitMode === 'SUBMIT' &&
        (existing.status === 'DRAFT' ||
            existing.status === 'PUSKESMAS_REJECTED' ||
            existing.status === 'REJECTED' ||
            existing.assignedPuskesmasId !== updated.assignedPuskesmasId)
    ) {
        await dispatchPaghbtbSubmissionSideEffects({
            reportId: updated.id,
            reportNumber: updated.reportNumber,
            reporterRole: actor.role,
            status: updated.status,
            assignedPuskesmasId: updated.assignedPuskesmasId,
            isSevereAlert: updated.isSevereAlert,
            patientName: data.patientName,
            patientNik: data.patientNik ?? null,
            patientAddress: data.patientAddress ?? null,
            phonePrimary: data.phonePrimary ?? null,
            phoneSecondary: data.phoneSecondary ?? null,
            kelurahan: updated.kelurahan,
            kecamatan: updated.kecamatan,
            kota: updated.kota,
            treatmentDate: updated.treatmentDate,
            incidentAt: updated.incidentAt,
            agentType: updated.agentType,
            agentDetail: updated.agentDetail,
            envenomationGrade: updated.envenomationGrade,
            antivenomGiven: updated.antivenomGiven,
            antivenomType: updated.antivenomType,
            antivenomVialCount: updated.antivenomVialCount,
            antivenomTotalVials: updated.antivenomTotalVials,
            sourceFacilityName: updated.sourceFacilityName,
        });
    }

    return updated;
}

export async function submitDraftPaghbtbReport(actor: Actor, reportId: string) {
    await ensureDatabaseSchema();
    if (!isValidUuid(reportId)) {
        throw new Error('ID laporan PAGHBTB tidak valid');
    }
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);
    if (!existing) {
        throw new Error('Laporan PAGHBTB tidak ditemukan');
    }
    if (
        !canEditOrDeletePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        throw new Error('Anda tidak berwenang mengirim laporan PAGHBTB ini');
    }
    if (existing.status !== 'DRAFT') {
        throw new Error('Hanya draf laporan yang dapat dikirim');
    }

    const patientName = decryptSafe(existing.patientNameEncrypted) ?? '';
    const patientNik = decryptSafe(existing.patientNikEncrypted) ?? undefined;
    const phonePrimary = decryptSafe(existing.phonePrimaryEncrypted) ?? '';
    const phoneSecondary = decryptSafe(existing.phoneSecondaryEncrypted) ?? '';
    const patientAddress = decryptSafe(existing.patientAddressEncrypted) ?? '';
    const incidentAddress =
        decryptSafe(existing.incidentAddressEncrypted) ?? undefined;

    const validated = createPaghbtbReportSchema.safeParse({
        submitMode: 'SUBMIT',
        medicalRecordNumber: existing.medicalRecordNumber ?? undefined,
        patientName,
        patientNik,
        patientBirthPlace: existing.patientBirthPlace ?? undefined,
        patientBirthDate: existing.patientBirthDate
            ? existing.patientBirthDate.toISOString().slice(0, 10)
            : undefined,
        patientAge: existing.patientAge,
        patientGender: existing.patientGender,
        phonePrimary,
        phoneSecondary,
        patientAddress: patientAddress === '-' ? '' : patientAddress,
        patientOccupation: existing.patientOccupation ?? undefined,
        provinsi: existing.provinsi ?? undefined,
        kota: existing.kota ?? undefined,
        kecamatan: existing.kecamatan ?? undefined,
        kelurahan: existing.kelurahan ?? undefined,
        rt: existing.rt ?? undefined,
        rw: existing.rw ?? undefined,
        treatmentDate: existing.treatmentDate
            ? existing.treatmentDate.toISOString().slice(0, 10)
            : undefined,
        incidentAt: existing.incidentAt.toISOString(),
        incidentSameAsDomicile: existing.incidentSameAsDomicile,
        incidentAddress,
        incidentKelurahan: existing.incidentKelurahan ?? undefined,
        incidentKecamatan: existing.incidentKecamatan ?? undefined,
        incidentKota: existing.incidentKota ?? undefined,
        agentCategory: existing.agentCategory,
        agentType: existing.agentType,
        agentDetail: existing.agentDetail ?? undefined,
        chronology: existing.chronology ?? undefined,
        activityAtIncident: existing.activityAtIncident ?? undefined,
        exposureMechanism: existing.exposureMechanism,
        biteCount: existing.biteCount,
        affectedBodyAreas: existing.affectedBodyAreas,
        affectedBodyDetail: existing.affectedBodyDetail ?? undefined,
        envenomationGrade: existing.envenomationGrade,
        symptomTags: existing.symptomTags,
        firstAidTags: existing.firstAidTags,
        igdInitialTreatment: existing.igdInitialTreatment ?? undefined,
        carePlan: existing.carePlan,
        dpjpName: existing.dpjpName ?? undefined,
        dpjpFollowUpTreatment: existing.dpjpFollowUpTreatment ?? undefined,
        antivenomGiven: existing.antivenomGiven,
        antivenomType: existing.antivenomType ?? undefined,
        patientOutcome: existing.patientOutcome,
    });

    if (!validated.success) {
        throw new Error(
            validated.error.issues[0]?.message ??
                'Draf belum lengkap untuk dikirim. Lengkapi 2 nomor HP & alamat terlebih dahulu.',
        );
    }

    const routed = await resolveRoutingForSubmit({
        kota: existing.kota,
        kelurahan: existing.kelurahan,
    });

    const [updated] = await db
        .update(paghbtbReports)
        .set({
            status: routed.status,
            assignedPuskesmasId: routed.assignedPuskesmasId,
            assignedAt: routed.assignedAt,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: 'DRAFT', to: updated.status },
        },
    });

    await dispatchPaghbtbSubmissionSideEffects({
        reportId: updated.id,
        reportNumber: updated.reportNumber,
        reporterRole: actor.role,
        status: updated.status,
        assignedPuskesmasId: updated.assignedPuskesmasId,
        isSevereAlert: updated.isSevereAlert,
        patientName,
        patientNik: patientNik ?? null,
        patientAddress,
        phonePrimary,
        phoneSecondary,
        kelurahan: updated.kelurahan,
        kecamatan: updated.kecamatan,
        kota: updated.kota,
        treatmentDate: updated.treatmentDate,
        incidentAt: updated.incidentAt,
        agentType: updated.agentType,
        agentDetail: updated.agentDetail,
        envenomationGrade: updated.envenomationGrade,
        antivenomGiven: updated.antivenomGiven,
        antivenomType: updated.antivenomType,
        antivenomVialCount: updated.antivenomVialCount,
        antivenomTotalVials: updated.antivenomTotalVials,
        sourceFacilityName: updated.sourceFacilityName,
    });

    return updated;
}

export async function deletePaghbtbReport(actor: Actor, reportId: string) {
    await ensureDatabaseSchema();
    if (!isValidUuid(reportId)) {
        throw new Error('ID laporan PAGHBTB tidak valid');
    }
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);

    if (!existing) {
        throw new Error('Laporan PAGHBTB tidak ditemukan');
    }
    if (
        !canEditOrDeletePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        throw new Error('Anda tidak berwenang menghapus laporan PAGHBTB ini');
    }

    await db.delete(paghbtbReports).where(eq(paghbtbReports.id, reportId));
    await audit({
        actor,
        action: 'DELETE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            reportNumber: { from: existing.reportNumber, to: null },
            status: { from: existing.status, to: null },
        },
    });
    return { deletedId: reportId, reportNumber: existing.reportNumber };
}

export type PaghbtbListItem = {
    id: string;
    reportNumber: string;
    institutionId: string;
    patientName: string;
    patientNik: string | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    phonePrimary: string | null;
    phoneSecondary: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    treatmentDate: Date | null;
    incidentAt: Date;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    envenomationGrade: PaghbtbEnvenomationGrade;
    carePlan: PaghbtbCarePlan;
    antivenomGiven: boolean;
    antivenomType: PaghbtbAntivenomType | null;
    antivenomTotalVials: number | null;
    patientOutcome: PaghbtbOutcome;
    isSevereAlert: boolean;
    status: PaghbtbReportStatus;
    sourceFacilityName: string | null;
    assignedPuskesmasName: string | null;
    createdAt: Date;
};

export async function listPaghbtbReports(
    actor: Actor,
    query: {
        tab?: string;
        status?: string;
        agentCategory?: string;
        agentType?: string;
        envenomationGrade?: string;
        search?: string;
        page?: number;
        limit?: number;
    } = {},
) {
    await ensureDatabaseSchema();
    const db = getDb();
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(10, query.limit ?? 20));
    const tab = query.tab ?? 'all';
    const search = query.search?.trim().toLowerCase() ?? '';

    const conditions: SQL[] = [];
    const tenantScope = paghbtbTenantScopeSql(actor);
    if (tenantScope) conditions.push(tenantScope);

    if (tab === 'need_action') {
        const list =
            PAGHBTB_NEED_ACTION_STATUSES[actor.role] ??
            PAGHBTB_NEED_ACTION_STATUSES.DINKES;
        conditions.push(inArray(paghbtbReports.status, [...list]));
    } else if (tab === 'draft') {
        conditions.push(eq(paghbtbReports.status, 'DRAFT'));
    } else if (tab === 'severe') {
        conditions.push(eq(paghbtbReports.isSevereAlert, true));
    } else if (tab === 'antivenom') {
        conditions.push(eq(paghbtbReports.antivenomGiven, true));
    } else if (tab === 'cross_border') {
        conditions.push(
            inArray(paghbtbReports.status, [
                'CROSS_BORDER_PENDING',
                'PUSKESMAS_REJECTED',
            ]),
        );
    }

    if (query.status && query.status !== 'ALL') {
        conditions.push(
            eq(paghbtbReports.status, query.status as PaghbtbReportStatus),
        );
    }
    if (query.agentCategory && query.agentCategory !== 'ALL') {
        conditions.push(
            eq(
                paghbtbReports.agentCategory,
                query.agentCategory as PaghbtbAgentCategory,
            ),
        );
    }
    if (query.agentType && query.agentType !== 'ALL') {
        conditions.push(eq(paghbtbReports.agentType, query.agentType));
    }
    if (query.envenomationGrade && query.envenomationGrade !== 'ALL') {
        conditions.push(
            eq(paghbtbReports.envenomationGrade, query.envenomationGrade),
        );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const rows = await db
        .select({
            report: paghbtbReports,
            institutionName: institutions.name,
        })
        .from(paghbtbReports)
        .leftJoin(
            institutions,
            eq(institutions.id, paghbtbReports.institutionId),
        )
        .where(whereClause)
        .orderBy(
            desc(paghbtbReports.incidentAt),
            desc(paghbtbReports.createdAt),
        );

    const pkmIds = Array.from(
        new Set(
            rows
                .map((r) => r.report.assignedPuskesmasId)
                .filter((id): id is string => Boolean(id)),
        ),
    );
    const pkmNames = new Map<string, string>();
    if (pkmIds.length > 0) {
        const pkmRows = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(inArray(institutions.id, pkmIds));
        for (const p of pkmRows) {
            pkmNames.set(p.id, p.name);
        }
    }

    const mapped: PaghbtbListItem[] = rows.map(
        ({ report, institutionName }) => ({
            id: report.id,
            reportNumber: report.reportNumber,
            institutionId: report.institutionId,
            patientName: decryptSafe(report.patientNameEncrypted) ?? '-',
            patientNik: decryptSafe(report.patientNikEncrypted),
            patientAge: report.patientAge,
            patientGender: report.patientGender,
            phonePrimary: decryptSafe(report.phonePrimaryEncrypted),
            phoneSecondary: decryptSafe(report.phoneSecondaryEncrypted),
            kelurahan: report.kelurahan,
            kecamatan: report.kecamatan,
            kota: report.kota,
            treatmentDate: report.treatmentDate,
            incidentAt: report.incidentAt,
            agentCategory: report.agentCategory,
            agentType: report.agentType,
            agentDetail: report.agentDetail,
            envenomationGrade:
                report.envenomationGrade as PaghbtbEnvenomationGrade,
            carePlan: report.carePlan,
            antivenomGiven: report.antivenomGiven,
            antivenomType: report.antivenomType as PaghbtbAntivenomType | null,
            antivenomTotalVials:
                report.antivenomTotalVials ?? report.antivenomVialCount ?? null,
            patientOutcome: report.patientOutcome,
            isSevereAlert: report.isSevereAlert,
            status: report.status,
            sourceFacilityName:
                report.sourceFacilityName ?? institutionName ?? null,
            assignedPuskesmasName: report.assignedPuskesmasId
                ? (pkmNames.get(report.assignedPuskesmasId) ?? null)
                : null,
            createdAt: report.createdAt,
        }),
    );

    const filtered = search
        ? mapped.filter(
              (item) =>
                  item.reportNumber.toLowerCase().includes(search) ||
                  item.patientName.toLowerCase().includes(search) ||
                  (item.patientNik ?? '').toLowerCase().includes(search) ||
                  (item.kelurahan ?? '').toLowerCase().includes(search) ||
                  (item.kecamatan ?? '').toLowerCase().includes(search) ||
                  getPaghbtbAgentLabel(item.agentType)
                      .toLowerCase()
                      .includes(search),
          )
        : mapped;

    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);
    return {
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
    };
}

export async function getPaghbtbStats(actor: Actor) {
    await ensureDatabaseSchema();
    const db = getDb();
    const tenantScope = paghbtbTenantScopeSql(actor);
    const rows = await db
        .select({
            status: paghbtbReports.status,
            isSevereAlert: paghbtbReports.isSevereAlert,
            antivenomGiven: paghbtbReports.antivenomGiven,
            antivenomTotalVials: paghbtbReports.antivenomTotalVials,
            antivenomVialCount: paghbtbReports.antivenomVialCount,
            patientOutcome: paghbtbReports.patientOutcome,
        })
        .from(paghbtbReports)
        .where(tenantScope);

    const needSet = new Set<PaghbtbReportStatus>(
        PAGHBTB_NEED_ACTION_STATUSES[actor.role] ??
            PAGHBTB_NEED_ACTION_STATUSES.DINKES,
    );

    let total = 0;
    let needAction = 0;
    let severeCases = 0;
    let antivenomGiven = 0;
    let totalSabuVials = 0;
    let crossBorderPending = 0;
    let deaths = 0;
    let verifiedOrClosed = 0;

    for (const r of rows) {
        total++;
        if (needSet.has(r.status)) needAction++;
        if (r.isSevereAlert) severeCases++;
        if (r.antivenomGiven) {
            antivenomGiven++;
            totalSabuVials +=
                r.antivenomTotalVials ?? r.antivenomVialCount ?? 0;
        }
        if (r.status === 'CROSS_BORDER_PENDING') crossBorderPending++;
        if (r.patientOutcome === 'MENINGGAL') deaths++;
        if (r.status === 'VERIFIED' || r.status === 'CLOSED') {
            verifiedOrClosed++;
        }
    }

    return {
        total,
        needAction,
        severeCases,
        antivenomGiven,
        totalSabuVials,
        crossBorderPending,
        deaths,
        verifiedOrClosed,
    };
}

export type PaghbtbReportDetail = {
    id: string;
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientBirthPlace: string | null;
    patientBirthDate: Date | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    phonePrimary: string | null;
    phoneSecondary: string | null;
    patientAddress: string;
    patientOccupation: string | null;
    provinsi: string | null;
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    treatmentDate: Date | null;
    incidentAt: Date;
    incidentSameAsDomicile: boolean;
    incidentAddress: string | null;
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    chronology: string | null;
    activityAtIncident: string | null;
    exposureMechanism: PaghbtbExposureMechanism;
    biteCount: number;
    affectedBodyAreas: string[];
    affectedBodyDetail: string | null;
    envenomationGrade: PaghbtbEnvenomationGrade;
    symptomTags: string[];
    firstAidTags: string[];
    igdInitialTreatment: string | null;
    carePlan: PaghbtbCarePlan;
    dpjpName: string | null;
    dpjpFollowUpTreatment: string | null;
    antivenomGiven: boolean;
    antivenomType: PaghbtbAntivenomType | null;
    antivenomVialCount: number | null;
    antivenomAdministeredAt: Date | null;
    antivenomBrand: string | null;
    antivenomBatch: string | null;
    antivenomRoute: 'IV_DRIP' | 'IV_BOLUS' | 'IM' | null;
    antivenomRepeatGiven: boolean;
    antivenomTotalVials: number | null;
    antivenomAdverseReaction: boolean;
    antivenomAdverseNotes: string | null;
    patientOutcome: PaghbtbOutcome;
    dischargeDate: Date | null;
    outcomeNotes: string | null;
    isSevereAlert: boolean;
    sourceType: string;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
    institutionId: string;
    institutionName: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    status: PaghbtbReportStatus;
    assignedAt: Date | null;
    acceptedAt: Date | null;
    puskesmasReviewedAt: Date | null;
    rejectionReason: string | null;
    rejectionCategory: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    guidance: ReturnType<typeof evaluatePaghbtbClinicalGuidance>;
    permissions: {
        canManage: boolean;
        canEditOrDelete: boolean;
        canVerify: boolean;
        canAccept: boolean;
        canReject: boolean;
    };
    waDispatches: Array<{
        id: string;
        recipientPhone: string;
        recipientRole: string | null;
        eventKind: string;
        deliveryStatus: string;
        providerMode: string;
        message: string;
        responseMeta: unknown;
        createdAt: Date;
    }>;
    auditTrail: Array<{
        id: string;
        action: string;
        actorName: string | null;
        actorRole: string | null;
        changes: unknown;
        createdAt: Date;
    }>;
    handlingHistory: CaseHandlingHistoryItem[];
    puskesmasOfficers: Array<{
        id: string;
        name: string;
        role: Role;
        whatsappOptIn: boolean;
    }>;
};

export async function getPaghbtbReportDetail(
    actor: Actor,
    reportId: string,
): Promise<PaghbtbReportDetail | null> {
    await ensureDatabaseSchema();
    if (!isValidUuid(reportId)) return null;
    const db = getDb();
    const tenantScope = paghbtbTenantScopeSql(actor);
    const whereClause = tenantScope
        ? and(eq(paghbtbReports.id, reportId), tenantScope)
        : eq(paghbtbReports.id, reportId);

    const [row] = await db
        .select({
            report: paghbtbReports,
            institutionName: institutions.name,
        })
        .from(paghbtbReports)
        .leftJoin(
            institutions,
            eq(institutions.id, paghbtbReports.institutionId),
        )
        .where(whereClause)
        .limit(1);

    if (!row) return null;
    const r = row.report;

    const [pkmRow, waRows, auditRows, officerRows] = await Promise.all([
        r.assignedPuskesmasId
            ? db
                  .select({ id: institutions.id, name: institutions.name })
                  .from(institutions)
                  .where(eq(institutions.id, r.assignedPuskesmasId))
                  .limit(1)
                  .then((list) => list[0] ?? null)
            : Promise.resolve(null),
        db
            .select({
                id: waDispatches.id,
                recipientPhone: waDispatches.recipientPhone,
                recipientRole: waDispatches.recipientRole,
                eventKind: waDispatches.eventKind,
                deliveryStatus: waDispatches.deliveryStatus,
                providerMode: waDispatches.providerMode,
                message: waDispatches.message,
                responseMeta: waDispatches.responseMeta,
                createdAt: waDispatches.createdAt,
            })
            .from(waDispatches)
            .where(eq(waDispatches.paghbtbReportId, r.id))
            .orderBy(desc(waDispatches.createdAt))
            .limit(40),
        db
            .select({
                id: auditLogs.id,
                action: auditLogs.action,
                actorName: users.name,
                actorRole: users.role,
                changes: auditLogs.changes,
                createdAt: auditLogs.createdAt,
            })
            .from(auditLogs)
            .leftJoin(users, eq(users.id, auditLogs.userId))
            .where(
                and(
                    eq(auditLogs.entityType, 'PAGHBTB_REPORT'),
                    eq(auditLogs.entityId, r.id),
                    ne(auditLogs.action, 'READ_PII'),
                ),
            )
            .orderBy(desc(auditLogs.createdAt))
            .limit(40),
        r.assignedPuskesmasId
            ? getRolePermissionsMap().then((templateByProfile) =>
                  db
                      .select({
                          id: users.id,
                          name: users.name,
                          role: users.role,
                          roleProfile: users.roleProfile,
                          roleProfiles: users.roleProfiles,
                          programScope: users.programScope,
                          customPermissions: users.customPermissions,
                          whatsappOptIn: users.whatsappOptIn,
                      })
                      .from(users)
                      .where(
                          and(
                              eq(users.institutionId, r.assignedPuskesmasId!),
                              eq(users.role, 'PUSKESMAS'),
                              eq(users.isActive, true),
                              eq(users.status, 'APPROVED'),
                          ),
                      )
                      .then((rows) =>
                          rows
                              .filter((o) =>
                                  isUserEligibleForProgramNotification(
                                      o,
                                      'PAGHBTB',
                                      'PUSKESMAS',
                                      {
                                          channel: 'WA',
                                          templateByProfile,
                                      },
                                  ),
                              )
                              .map((o) => ({
                                  id: o.id,
                                  name: o.name,
                                  role: o.role,
                                  whatsappOptIn: o.whatsappOptIn,
                              })),
                      ),
              )
            : Promise.resolve([]),
    ]);

    const canUpdatePerm =
        !actor.permissions || actor.permissions.includes('paghbtb:update');
    const canDeletePerm =
        !actor.permissions || actor.permissions.includes('paghbtb:delete');

    const canManage =
        canUpdatePerm &&
        canManagePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: r.institutionId,
            assignedPuskesmasId: r.assignedPuskesmasId,
        });
    const canEditOrDelete =
        (canUpdatePerm || canDeletePerm) &&
        canEditOrDeletePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: r.institutionId,
            status: r.status,
        });
    const canVerify = canUpdatePerm && canVerifyPaghbtbReport(actor.role);

    const isAssignedPkm =
        actor.role === 'PUSKESMAS' &&
        Boolean(actor.institutionId) &&
        actor.institutionId === r.assignedPuskesmasId;
    const isAdminOrDinkes = actor.role === 'ADMIN' || actor.role === 'DINKES';

    const canAccept =
        (isAssignedPkm || isAdminOrDinkes) && r.status === 'ASSIGNED';
    const canReject =
        (isAssignedPkm || isAdminOrDinkes) &&
        (r.status === 'ASSIGNED' || r.status === 'ACCEPTED');

    const guidance = evaluatePaghbtbClinicalGuidance({
        agentCategory: r.agentCategory,
        agentType: r.agentType,
        envenomationGrade: r.envenomationGrade as PaghbtbEnvenomationGrade,
        symptomTags: r.symptomTags,
    });

    const handlingHistory = buildPaghbtbHandlingHistory({
        auditRows,
        fallback: {
            reportNumber: r.reportNumber,
            createdAt: r.createdAt,
            acceptedAt: r.acceptedAt,
            verifiedAt: r.verifiedAt,
        },
    });

    return {
        id: r.id,
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptSafe(r.patientNameEncrypted) ?? '-',
        patientNik: decryptSafe(r.patientNikEncrypted),
        patientBirthPlace: r.patientBirthPlace,
        patientBirthDate: r.patientBirthDate,
        patientAge: r.patientAge,
        patientGender: r.patientGender,
        phonePrimary: decryptSafe(r.phonePrimaryEncrypted),
        phoneSecondary: decryptSafe(r.phoneSecondaryEncrypted),
        patientAddress: decryptSafe(r.patientAddressEncrypted) ?? '-',
        patientOccupation: r.patientOccupation,
        provinsi: r.provinsi,
        kota: r.kota,
        kecamatan: r.kecamatan,
        kelurahan: r.kelurahan,
        rt: r.rt,
        rw: r.rw,
        latitude: r.latitude,
        longitude: r.longitude,
        treatmentDate: r.treatmentDate,
        incidentAt: r.incidentAt,
        incidentSameAsDomicile: r.incidentSameAsDomicile,
        incidentAddress: decryptSafe(r.incidentAddressEncrypted),
        incidentKelurahan: r.incidentKelurahan,
        incidentKecamatan: r.incidentKecamatan,
        incidentKota: r.incidentKota,
        agentCategory: r.agentCategory,
        agentType: r.agentType,
        agentDetail: r.agentDetail,
        chronology: r.chronology,
        activityAtIncident: r.activityAtIncident,
        exposureMechanism: r.exposureMechanism,
        biteCount: r.biteCount,
        affectedBodyAreas: r.affectedBodyAreas,
        affectedBodyDetail: r.affectedBodyDetail,
        envenomationGrade: r.envenomationGrade as PaghbtbEnvenomationGrade,
        symptomTags: r.symptomTags,
        firstAidTags: r.firstAidTags,
        igdInitialTreatment: r.igdInitialTreatment,
        carePlan: r.carePlan,
        dpjpName: r.dpjpName,
        dpjpFollowUpTreatment: r.dpjpFollowUpTreatment,
        antivenomGiven: r.antivenomGiven,
        antivenomType: r.antivenomType as PaghbtbAntivenomType | null,
        antivenomVialCount: r.antivenomVialCount,
        antivenomAdministeredAt: r.antivenomAdministeredAt,
        antivenomBrand: r.antivenomBrand,
        antivenomBatch: r.antivenomBatch,
        antivenomRoute: r.antivenomRoute as
            'IV_DRIP' | 'IV_BOLUS' | 'IM' | null,
        antivenomRepeatGiven: r.antivenomRepeatGiven,
        antivenomTotalVials: r.antivenomTotalVials,
        antivenomAdverseReaction: r.antivenomAdverseReaction,
        antivenomAdverseNotes: r.antivenomAdverseNotes,
        patientOutcome: r.patientOutcome,
        dischargeDate: r.dischargeDate,
        outcomeNotes: r.outcomeNotes,
        isSevereAlert: r.isSevereAlert,
        sourceType: r.sourceType,
        sourceInstitutionId: r.sourceInstitutionId ?? null,
        sourceFacilityName: r.sourceFacilityName ?? row.institutionName ?? null,
        institutionId: r.institutionId,
        institutionName: row.institutionName ?? null,
        assignedPuskesmasId: r.assignedPuskesmasId,
        assignedPuskesmasName: pkmRow?.name ?? null,
        crossBorderTargetCity: r.crossBorderTargetCity,
        crossBorderNotes: r.crossBorderNotes,
        status: r.status,
        assignedAt: r.assignedAt,
        acceptedAt: r.acceptedAt,
        puskesmasReviewedAt: r.puskesmasReviewedAt,
        rejectionReason: r.rejectionReason,
        rejectionCategory: r.rejectionCategory,
        verifiedAt: r.verifiedAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        guidance,
        permissions: {
            canManage,
            canEditOrDelete,
            canVerify,
            canAccept,
            canReject,
        },
        waDispatches: waRows,
        auditTrail: auditRows,
        handlingHistory,
        puskesmasOfficers: officerRows,
    };
}

export async function acceptPaghbtbReport(actor: Actor, reportId: string) {
    await ensureDatabaseSchema();
    if (!isValidUuid(reportId)) {
        throw new Error('ID laporan PAGHBTB tidak valid');
    }
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');

    const authorized =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.role === 'PUSKESMAS' &&
            Boolean(actor.institutionId) &&
            actor.institutionId === existing.assignedPuskesmasId);
    if (!authorized) {
        throw new Error('Anda tidak berwenang menerima kasus PAGHBTB ini');
    }
    if (existing.status !== 'ASSIGNED') {
        throw new Error(
            'Kasus hanya dapat diterima ketika berstatus Menunggu respon Puskesmas',
        );
    }

    const now = new Date();
    const [updated] = await db
        .update(paghbtbReports)
        .set({
            status: 'ACCEPTED',
            acceptedAt: now,
            puskesmasReviewedAt: now,
            updatedById: actor.userId,
            updatedAt: now,
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: 'ASSIGNED', to: 'ACCEPTED' },
        },
    });

    await dispatchPaghbtbEventNotification({
        reportId: updated.id,
        reportNumber: updated.reportNumber,
        eventKind: 'PAGHBTB_ACCEPTED',
        notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
        waRole: 'DINKES',
        waInstitutionId: null,
        inAppTitle: `PAGHBTB Diterima Puskesmas · ${updated.reportNumber}`,
        inAppMessage: `${actor.email} menerima penugasan kasus PAGHBTB Kel. ${updated.kelurahan ?? '-'}.`,
        patientName: decryptSafe(updated.patientNameEncrypted),
        patientNik: decryptSafe(updated.patientNikEncrypted),
        patientAddress: decryptSafe(updated.patientAddressEncrypted),
        phonePrimary: decryptSafe(updated.phonePrimaryEncrypted),
        phoneSecondary: decryptSafe(updated.phoneSecondaryEncrypted),
        kelurahan: updated.kelurahan,
        kecamatan: updated.kecamatan,
        kota: updated.kota,
        treatmentDate: updated.treatmentDate,
        incidentAt: updated.incidentAt,
        agentType: updated.agentType,
        agentDetail: updated.agentDetail,
        envenomationGrade: updated.envenomationGrade,
        antivenomGiven: updated.antivenomGiven,
        antivenomType: updated.antivenomType,
        antivenomVialCount: updated.antivenomVialCount,
        antivenomTotalVials: updated.antivenomTotalVials,
        sourceFacilityName: updated.sourceFacilityName,
        status: updated.status,
    });

    return updated;
}

export async function rejectPaghbtbReport(actor: Actor, rawInput: unknown) {
    await ensureDatabaseSchema();
    const parsed = rejectPaghbtbSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ?? 'Alasan penolakan tidak valid',
        );
    }
    const { id: reportId, reason, category, revisedDomicile } = parsed.data;
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');

    const authorized =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.role === 'PUSKESMAS' &&
            Boolean(actor.institutionId) &&
            actor.institutionId === existing.assignedPuskesmasId);
    if (!authorized) {
        throw new Error('Anda tidak berwenang menolak wilayah kasus ini');
    }
    if (existing.status !== 'ASSIGNED' && existing.status !== 'ACCEPTED') {
        throw new Error(
            'Penolakan alamat/wilayah hanya dapat dilakukan saat kasus berstatus Menunggu Respon atau Diterima Puskesmas',
        );
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptSafe(existing.patientAddressEncrypted),
            kelurahan: existing.kelurahan,
            kecamatan: existing.kecamatan,
            kota: existing.kota,
            provinsi: existing.provinsi,
            rt: existing.rt,
            rw: existing.rw,
        });
        if (!res.ok) throw new Error(res.error);
        revisedResolution = res;
    }

    const isCrossBorderRevision = revisedResolution?.scope === 'LUAR_WILAYAH';
    const nextStatus: PaghbtbReportStatus = isCrossBorderRevision
        ? 'CROSS_BORDER_PENDING'
        : 'PUSKESMAS_REJECTED';
    const effectiveReason = revisedResolution
        ? appendReasonWithRevision(reason, revisedResolution.summaryNote, 500)
        : reason;

    const now = new Date();
    const [updated] = await db
        .update(paghbtbReports)
        .set({
            status: nextStatus,
            rejectionReason: effectiveReason,
            rejectionCategory: category,
            rejectedBy: actor.userId,
            puskesmasReviewedAt: now,
            updatedById: actor.userId,
            updatedAt: now,
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(existing.incidentSameAsDomicile
                          ? {
                                incidentKelurahan:
                                    revisedResolution.nextDomicile.kelurahan,
                                incidentKecamatan:
                                    revisedResolution.nextDomicile.kecamatan,
                                incidentKota:
                                    revisedResolution.nextDomicile.kota,
                                ...(revisedResolution.domicileColumns
                                    .patientAddressEncrypted
                                    ? {
                                          incidentAddressEncrypted:
                                              revisedResolution.domicileColumns
                                                  .patientAddressEncrypted,
                                      }
                                    : {}),
                            }
                          : {}),
                      ...(isCrossBorderRevision
                          ? { assignedPuskesmasId: null }
                          : {}),
                  }
                : {}),
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: existing.status, to: nextStatus },
            rejectionCategory: {
                from: existing.rejectionCategory,
                to: category,
            },
            rejectionReason: {
                from: existing.rejectionReason,
                to: effectiveReason,
            },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    await dispatchPaghbtbEventNotification({
        reportId: updated.id,
        reportNumber: updated.reportNumber,
        eventKind: 'PAGHBTB_REJECTED',
        notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
        waRole: 'DINKES',
        waInstitutionId: null,
        inAppTitle: isCrossBorderRevision
            ? `PAGHBTB Dialihkan ke Lintas Wilayah · ${updated.reportNumber}`
            : `PAGHBTB Ditolak Puskesmas · ${updated.reportNumber}`,
        inAppMessage: `Puskesmas menolak kasus PAGHBTB (${category}): ${effectiveReason}`,
        patientName: decryptSafe(updated.patientNameEncrypted),
        patientNik: decryptSafe(updated.patientNikEncrypted),
        patientAddress: decryptSafe(updated.patientAddressEncrypted),
        phonePrimary: decryptSafe(updated.phonePrimaryEncrypted),
        phoneSecondary: decryptSafe(updated.phoneSecondaryEncrypted),
        kelurahan: updated.kelurahan,
        kecamatan: updated.kecamatan,
        kota: updated.kota,
        treatmentDate: updated.treatmentDate,
        incidentAt: updated.incidentAt,
        agentType: updated.agentType,
        agentDetail: updated.agentDetail,
        envenomationGrade: updated.envenomationGrade,
        antivenomGiven: updated.antivenomGiven,
        antivenomType: updated.antivenomType,
        antivenomVialCount: updated.antivenomVialCount,
        antivenomTotalVials: updated.antivenomTotalVials,
        sourceFacilityName: updated.sourceFacilityName,
        status: updated.status,
        note: `Alasan Penolakan (${category}): ${effectiveReason}`,
    });

    return updated;
}

export async function reassignPaghbtbReport(actor: Actor, rawInput: unknown) {
    await ensureDatabaseSchema();
    if (actor.role !== 'ADMIN' && actor.role !== 'DINKES') {
        throw new Error(
            'Hanya Dinkes / Admin yang dapat mendisposisi ulang kasus',
        );
    }
    const parsed = reassignPaghbtbSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ?? 'Puskesmas tujuan tidak valid',
        );
    }
    const { id: reportId, puskesmasId, revisedDomicile } = parsed.data;
    const db = getDb();
    const [existing, targetPkm] = await Promise.all([
        db
            .select()
            .from(paghbtbReports)
            .where(eq(paghbtbReports.id, reportId))
            .limit(1)
            .then((r) => r[0] ?? null),
        db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, puskesmasId),
                    eq(institutions.type, 'PUSKESMAS'),
                ),
            )
            .limit(1)
            .then((r) => r[0] ?? null),
    ]);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');
    if (!targetPkm) throw new Error('Puskesmas tujuan tidak ditemukan');

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptSafe(existing.patientAddressEncrypted),
            kelurahan: existing.kelurahan,
            kecamatan: existing.kecamatan,
            kota: existing.kota,
            provinsi: existing.provinsi,
            rt: existing.rt,
            rw: existing.rw,
        });
        if (!res.ok) throw new Error(res.error);
        if (res.scope !== 'DALAM_KOTA') {
            throw new Error(
                'Alamat revisian untuk disposisi Puskesmas harus bertipe Dalam Kota.',
            );
        }
        revisedResolution = res;
    }

    const now = new Date();
    const [updated] = await db
        .update(paghbtbReports)
        .set({
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(existing.incidentSameAsDomicile
                          ? {
                                incidentKelurahan:
                                    revisedResolution.nextDomicile.kelurahan,
                                incidentKecamatan:
                                    revisedResolution.nextDomicile.kecamatan,
                                incidentKota:
                                    revisedResolution.nextDomicile.kota,
                                ...(revisedResolution.domicileColumns
                                    .patientAddressEncrypted
                                    ? {
                                          incidentAddressEncrypted:
                                              revisedResolution.domicileColumns
                                                  .patientAddressEncrypted,
                                      }
                                    : {}),
                            }
                          : {}),
                  }
                : {}),
            assignedPuskesmasId: targetPkm.id,
            assignedAt: now,
            status: 'ASSIGNED',
            rejectionReason: null,
            rejectionCategory: null,
            updatedById: actor.userId,
            updatedAt: now,
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            assignedPuskesmasId: {
                from: existing.assignedPuskesmasId,
                to: targetPkm.id,
            },
            status: { from: existing.status, to: 'ASSIGNED' },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    await dispatchPaghbtbEventNotification({
        reportId: updated.id,
        reportNumber: updated.reportNumber,
        eventKind: 'PAGHBTB_REASSIGNED',
        notifyTarget: {
            kind: 'INSTITUTION',
            institutionId: targetPkm.id,
            program: 'PAGHBTB',
        },
        waRole: 'PUSKESMAS',
        waInstitutionId: targetPkm.id,
        inAppTitle: `Disposisi Ulang PAGHBTB · ${updated.reportNumber}`,
        inAppMessage: `Dinkes menugaskan kasus PAGHBTB ke ${targetPkm.name}.`,
        patientName: decryptSafe(updated.patientNameEncrypted),
        patientNik: decryptSafe(updated.patientNikEncrypted),
        patientAddress: decryptSafe(updated.patientAddressEncrypted),
        phonePrimary: decryptSafe(updated.phonePrimaryEncrypted),
        phoneSecondary: decryptSafe(updated.phoneSecondaryEncrypted),
        kelurahan: updated.kelurahan,
        kecamatan: updated.kecamatan,
        kota: updated.kota,
        treatmentDate: updated.treatmentDate,
        incidentAt: updated.incidentAt,
        agentType: updated.agentType,
        agentDetail: updated.agentDetail,
        envenomationGrade: updated.envenomationGrade,
        antivenomGiven: updated.antivenomGiven,
        antivenomType: updated.antivenomType,
        antivenomVialCount: updated.antivenomVialCount,
        antivenomTotalVials: updated.antivenomTotalVials,
        sourceFacilityName: updated.sourceFacilityName,
        status: updated.status,
        note: `Disposisi ulang ke ${targetPkm.name}`,
        includeReplyInstructions: true,
    });

    return updated;
}

export async function disposeCrossBorderPaghbtb(
    actor: Actor,
    rawInput: unknown,
) {
    await ensureDatabaseSchema();
    if (actor.role !== 'ADMIN' && actor.role !== 'DINKES') {
        throw new Error(
            'Hanya Dinkes / Admin yang dapat memproses lintas wilayah',
        );
    }
    const parsed = disposeCrossBorderPaghbtbSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ?? 'Input disposisi tidak valid',
        );
    }
    const { id: reportId, notes, targetCity, revisedDomicile } = parsed.data;
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptSafe(existing.patientAddressEncrypted),
            kelurahan: existing.kelurahan,
            kecamatan: existing.kecamatan,
            kota: existing.kota,
            provinsi: existing.provinsi,
            rt: existing.rt,
            rw: existing.rw,
        });
        if (!res.ok) throw new Error(res.error);
        if (res.scope !== 'LUAR_WILAYAH') {
            throw new Error(
                'Alamat revisian disposisi lintas wilayah harus bertipe Luar Wilayah.',
            );
        }
        revisedResolution = res;
    }

    const effectiveCity =
        revisedResolution?.nextDomicile.kota ||
        targetCity ||
        existing.kota ||
        existing.crossBorderTargetCity;
    const effectiveNotes = revisedResolution
        ? appendReasonWithRevision(notes, revisedResolution.summaryNote, 500)
        : notes;

    const [updated] = await db
        .update(paghbtbReports)
        .set({
            status: 'ARCHIVED_CROSS_BORDER',
            assignedPuskesmasId: null,
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(existing.incidentSameAsDomicile
                          ? {
                                incidentKelurahan:
                                    revisedResolution.nextDomicile.kelurahan,
                                incidentKecamatan:
                                    revisedResolution.nextDomicile.kecamatan,
                                incidentKota:
                                    revisedResolution.nextDomicile.kota,
                                ...(revisedResolution.domicileColumns
                                    .patientAddressEncrypted
                                    ? {
                                          incidentAddressEncrypted:
                                              revisedResolution.domicileColumns
                                                  .patientAddressEncrypted,
                                      }
                                    : {}),
                            }
                          : {}),
                  }
                : {}),
            crossBorderTargetCity: effectiveCity,
            crossBorderNotes: effectiveNotes,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: existing.status, to: 'ARCHIVED_CROSS_BORDER' },
            crossBorderTargetCity: {
                from: existing.crossBorderTargetCity,
                to: updated.crossBorderTargetCity,
            },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    let crossBorderReferral: CrossBorderDispatchSummary | null = null;
    try {
        crossBorderReferral = await triggerAutoCrossBorderReferral(actor, {
            program: 'PAGHBTB',
            reportId,
            reportNumber: updated.reportNumber,
            targetCity: updated.crossBorderTargetCity,
            dispositionNotes: effectiveNotes,
        });
    } catch (err) {
        console.error(
            '[disposeCrossBorderPaghbtb] auto referral dispatch failed:',
            err,
        );
    }

    return { ...updated, crossBorderReferral };
}

export async function updatePaghbtbClinical(actor: Actor, rawInput: unknown) {
    await ensureDatabaseSchema();
    const parsed = updatePaghbtbClinicalSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ??
                'Input pembaruan klinis tidak valid',
        );
    }
    const data = parsed.data;
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, data.reportId))
        .limit(1);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');

    if (
        !canManagePaghbtbReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: existing.institutionId,
            assignedPuskesmasId: existing.assignedPuskesmasId,
        })
    ) {
        throw new Error(
            'Anda tidak berwenang memperbarui tatalaksana kasus ini',
        );
    }

    const guidance = evaluatePaghbtbClinicalGuidance({
        agentCategory: existing.agentCategory,
        agentType: existing.agentType,
        envenomationGrade: data.envenomationGrade,
        symptomTags: data.symptomTags,
    });
    const isSevereAlert =
        guidance.isSevere || data.patientOutcome === 'MENINGGAL';
    const newlySevereOrDead =
        (!existing.isSevereAlert && isSevereAlert) ||
        (existing.patientOutcome !== 'MENINGGAL' &&
            data.patientOutcome === 'MENINGGAL');

    let nextStatus = existing.status;
    if (existing.status === 'ACCEPTED' || existing.status === 'IN_FOLLOW_UP') {
        nextStatus =
            data.patientOutcome !== 'MASIH_DIRAWAT'
                ? 'FOLLOW_UP_COMPLETED'
                : 'IN_FOLLOW_UP';
    }

    const dischargeDate = parseOptionalDate(data.dischargeDate);
    const antivenomAdministeredAt = parseOptionalDate(
        data.antivenomAdministeredAt,
    );
    const totalVials =
        data.antivenomTotalVials ?? data.antivenomVialCount ?? null;

    const [updated] = await db
        .update(paghbtbReports)
        .set({
            envenomationGrade: data.envenomationGrade,
            symptomTags: data.symptomTags,
            igdInitialTreatment: data.igdInitialTreatment ?? null,
            carePlan: data.carePlan,
            dpjpName: data.dpjpName ?? null,
            dpjpFollowUpTreatment: data.dpjpFollowUpTreatment ?? null,
            antivenomGiven: data.antivenomGiven,
            antivenomType: data.antivenomGiven
                ? (data.antivenomType ?? 'SABU_POLIVALEN')
                : null,
            antivenomVialCount: data.antivenomGiven
                ? (data.antivenomVialCount ?? null)
                : null,
            antivenomAdministeredAt: data.antivenomGiven
                ? antivenomAdministeredAt
                : null,
            antivenomBrand: data.antivenomGiven
                ? (data.antivenomBrand ?? null)
                : null,
            antivenomBatch: data.antivenomGiven
                ? (data.antivenomBatch ?? null)
                : null,
            antivenomRoute: data.antivenomGiven
                ? (data.antivenomRoute ?? null)
                : null,
            antivenomRepeatGiven: data.antivenomGiven
                ? data.antivenomRepeatGiven
                : false,
            antivenomTotalVials: data.antivenomGiven ? totalVials : null,
            antivenomAdverseReaction: data.antivenomGiven
                ? data.antivenomAdverseReaction
                : false,
            antivenomAdverseNotes: data.antivenomGiven
                ? (data.antivenomAdverseNotes ?? null)
                : null,
            patientOutcome: data.patientOutcome,
            dischargeDate,
            outcomeNotes: data.outcomeNotes ?? null,
            isSevereAlert,
            status: nextStatus,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(paghbtbReports.id, existing.id))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: updated.id,
        changes: {
            patientOutcome: {
                from: existing.patientOutcome,
                to: updated.patientOutcome,
            },
            antivenomGiven: {
                from: existing.antivenomGiven,
                to: updated.antivenomGiven,
            },
            status: { from: existing.status, to: updated.status },
        },
    });

    if (newlySevereOrDead) {
        await dispatchPaghbtbEventNotification({
            reportId: updated.id,
            reportNumber: updated.reportNumber,
            eventKind: 'PAGHBTB_SEVERE_ALERT',
            notifyTarget: { kind: 'ROLE', role: 'DINKES', program: 'PAGHBTB' },
            waRole: 'DINKES',
            waInstitutionId: null,
            inAppTitle: `ALERT Klinis PAGHBTB · ${updated.reportNumber}`,
            inAppMessage:
                updated.patientOutcome === 'MENINGGAL'
                    ? `Pasien PAGHBTB (${getPaghbtbAgentLabel(updated.agentType)}) dilaporkan MENINGGAL DUNIA.`
                    : `Derajat envenomasi berat terdeteksi pada kasus PAGHBTB ${updated.reportNumber}.`,
            patientName: decryptSafe(updated.patientNameEncrypted),
            patientNik: decryptSafe(updated.patientNikEncrypted),
            patientAddress: decryptSafe(updated.patientAddressEncrypted),
            phonePrimary: decryptSafe(updated.phonePrimaryEncrypted),
            phoneSecondary: decryptSafe(updated.phoneSecondaryEncrypted),
            kelurahan: updated.kelurahan,
            kecamatan: updated.kecamatan,
            kota: updated.kota,
            treatmentDate: updated.treatmentDate,
            incidentAt: updated.incidentAt,
            agentType: updated.agentType,
            agentDetail: updated.agentDetail,
            envenomationGrade: updated.envenomationGrade,
            antivenomGiven: updated.antivenomGiven,
            antivenomType: updated.antivenomType,
            antivenomVialCount: updated.antivenomVialCount,
            antivenomTotalVials: updated.antivenomTotalVials,
            sourceFacilityName: updated.sourceFacilityName,
            status: updated.status,
            note: `Outcome: ${PAGHBTB_OUTCOME_LABEL[updated.patientOutcome]}`,
        });
    }

    return updated;
}

export async function verifyPaghbtbReport(actor: Actor, rawInput: unknown) {
    await ensureDatabaseSchema();
    if (!canVerifyPaghbtbReport(actor.role)) {
        throw new Error(
            'Hanya Dinkes / Admin yang berwenang memverifikasi kasus PAGHBTB',
        );
    }
    const parsed = verifyPaghbtbSchema.safeParse(rawInput);
    if (!parsed.success) {
        throw new Error(
            parsed.error.issues[0]?.message ??
                'Keputusan verifikasi tidak valid',
        );
    }
    const { id: reportId, decision, notes } = parsed.data;
    const db = getDb();
    const [existing] = await db
        .select()
        .from(paghbtbReports)
        .where(eq(paghbtbReports.id, reportId))
        .limit(1);
    if (!existing) throw new Error('Laporan PAGHBTB tidak ditemukan');

    const nextStatus: PaghbtbReportStatus =
        decision === 'VERIFY'
            ? 'VERIFIED'
            : decision === 'CLOSE'
              ? 'CLOSED'
              : 'REJECTED';

    const now = new Date();
    const [updated] = await db
        .update(paghbtbReports)
        .set({
            status: nextStatus,
            verifiedById:
                decision === 'VERIFY' || decision === 'CLOSE'
                    ? actor.userId
                    : existing.verifiedById,
            verifiedAt:
                decision === 'VERIFY' || decision === 'CLOSE'
                    ? now
                    : existing.verifiedAt,
            rejectionReason: decision === 'REJECT' ? (notes ?? null) : null,
            updatedById: actor.userId,
            updatedAt: now,
        })
        .where(eq(paghbtbReports.id, reportId))
        .returning();

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'PAGHBTB_REPORT',
        entityId: reportId,
        changes: {
            status: { from: existing.status, to: updated.status },
            notes: { from: null, to: notes ?? null },
        },
    });

    if (nextStatus === 'VERIFIED' || nextStatus === 'CLOSED') {
        const eventKind: WaPaghbtbEventKind =
            nextStatus === 'CLOSED' ? 'PAGHBTB_CLOSED' : 'PAGHBTB_VERIFIED';
        const targetInstitutionId =
            updated.assignedPuskesmasId ?? updated.institutionId;
        let waRole: 'PUSKESMAS' | 'RUMAH_SAKIT' | null =
            updated.assignedPuskesmasId ? 'PUSKESMAS' : null;

        if (!waRole && targetInstitutionId) {
            const [inst] = await db
                .select({ type: institutions.type })
                .from(institutions)
                .where(eq(institutions.id, targetInstitutionId))
                .limit(1);
            if (inst?.type !== 'DINAS_KESEHATAN') {
                waRole =
                    inst?.type === 'PUSKESMAS' ? 'PUSKESMAS' : 'RUMAH_SAKIT';
            }
        }

        if (waRole && targetInstitutionId) {
            await dispatchPaghbtbEventNotification({
                reportId: updated.id,
                reportNumber: updated.reportNumber,
                eventKind,
                notifyTarget: {
                    kind: 'INSTITUTION',
                    institutionId: targetInstitutionId,
                    program: 'PAGHBTB',
                },
                waRole,
                waInstitutionId: targetInstitutionId,
                inAppTitle: `${PAGHBTB_STATUS_LABEL[nextStatus]} · ${updated.reportNumber}`,
                inAppMessage:
                    notes ??
                    `Laporan PAGHBTB ${updated.reportNumber} telah berstatus ${PAGHBTB_STATUS_LABEL[nextStatus]}.`,
                patientName: decryptSafe(updated.patientNameEncrypted),
                patientNik: decryptSafe(updated.patientNikEncrypted),
                patientAddress: decryptSafe(updated.patientAddressEncrypted),
                phonePrimary: decryptSafe(updated.phonePrimaryEncrypted),
                phoneSecondary: decryptSafe(updated.phoneSecondaryEncrypted),
                kelurahan: updated.kelurahan,
                kecamatan: updated.kecamatan,
                kota: updated.kota,
                treatmentDate: updated.treatmentDate,
                incidentAt: updated.incidentAt,
                agentType: updated.agentType,
                agentDetail: updated.agentDetail,
                envenomationGrade: updated.envenomationGrade,
                antivenomGiven: updated.antivenomGiven,
                antivenomType: updated.antivenomType,
                antivenomVialCount: updated.antivenomVialCount,
                antivenomTotalVials: updated.antivenomTotalVials,
                sourceFacilityName: updated.sourceFacilityName,
                status: updated.status,
                note: notes ?? null,
            });
        }
    }

    return updated;
}

export async function getPaghbtbRekap(
    actor: Actor,
    filters: {
        dateFrom?: string;
        dateTo?: string;
        agentCategory?: string;
    } = {},
) {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const tenantScope = paghbtbTenantScopeSql(actor);
    if (tenantScope) conditions.push(tenantScope);

    const from = parseOptionalDate(filters.dateFrom);
    if (from) conditions.push(gte(paghbtbReports.incidentAt, from));
    const to = parseOptionalDate(filters.dateTo);
    if (to) {
        to.setHours(23, 59, 59, 999);
        conditions.push(lte(paghbtbReports.incidentAt, to));
    }
    if (filters.agentCategory && filters.agentCategory !== 'ALL') {
        conditions.push(
            eq(
                paghbtbReports.agentCategory,
                filters.agentCategory as PaghbtbAgentCategory,
            ),
        );
    }

    const rows = await db
        .select()
        .from(paghbtbReports)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(paghbtbReports.incidentAt));

    const activeRows = rows.filter(
        (r) => r.status !== 'DRAFT' && r.status !== 'REJECTED',
    );

    const byCategoryMap = new Map<string, number>();
    const byAgentMap = new Map<string, { label: string; count: number }>();
    const byEnvenomationMap = new Map<string, number>();
    const byCarePlanMap = new Map<string, number>();
    const byOutcomeMap = new Map<string, number>();
    const byKecamatanMap = new Map<
        string,
        {
            kecamatan: string;
            total: number;
            severe: number;
            antivenomGiven: number;
            totalVials: number;
            deaths: number;
        }
    >();
    const byMonthMap = new Map<string, number>();

    let antivenomCases = 0;
    let totalVials = 0;
    let adverseReactions = 0;
    let severeCases = 0;
    let deaths = 0;
    let crossBorderCases = 0;

    for (const r of activeRows) {
        const catLabel =
            PAGHBTB_AGENT_CATEGORY_LABEL[r.agentCategory] ?? r.agentCategory;
        byCategoryMap.set(catLabel, (byCategoryMap.get(catLabel) ?? 0) + 1);

        const existingAgent = byAgentMap.get(r.agentType) ?? {
            label: getPaghbtbAgentLabel(r.agentType),
            count: 0,
        };
        existingAgent.count += 1;
        byAgentMap.set(r.agentType, existingAgent);

        const envLabel =
            PAGHBTB_ENVENOMATION_LABEL[
                r.envenomationGrade as PaghbtbEnvenomationGrade
            ] ?? r.envenomationGrade;
        byEnvenomationMap.set(
            envLabel,
            (byEnvenomationMap.get(envLabel) ?? 0) + 1,
        );

        const planLabel = PAGHBTB_CARE_PLAN_LABEL[r.carePlan] ?? r.carePlan;
        byCarePlanMap.set(planLabel, (byCarePlanMap.get(planLabel) ?? 0) + 1);

        const outLabel =
            PAGHBTB_OUTCOME_LABEL[r.patientOutcome] ?? r.patientOutcome;
        byOutcomeMap.set(outLabel, (byOutcomeMap.get(outLabel) ?? 0) + 1);

        const vials = r.antivenomGiven
            ? (r.antivenomTotalVials ?? r.antivenomVialCount ?? 0)
            : 0;
        if (r.antivenomGiven) {
            antivenomCases++;
            totalVials += vials;
            if (r.antivenomAdverseReaction) adverseReactions++;
        }
        if (r.isSevereAlert) severeCases++;
        if (r.patientOutcome === 'MENINGGAL') deaths++;
        if (
            r.status === 'CROSS_BORDER_PENDING' ||
            r.status === 'ARCHIVED_CROSS_BORDER'
        ) {
            crossBorderCases++;
        }

        const kecKey = r.kecamatan?.trim() || 'Tidak Terdata';
        const kecEntry = byKecamatanMap.get(kecKey) ?? {
            kecamatan: kecKey,
            total: 0,
            severe: 0,
            antivenomGiven: 0,
            totalVials: 0,
            deaths: 0,
        };
        kecEntry.total++;
        if (r.isSevereAlert) kecEntry.severe++;
        if (r.antivenomGiven) {
            kecEntry.antivenomGiven++;
            kecEntry.totalVials += vials;
        }
        if (r.patientOutcome === 'MENINGGAL') kecEntry.deaths++;
        byKecamatanMap.set(kecKey, kecEntry);

        const monthKey = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
        }).format(r.incidentAt);
        byMonthMap.set(monthKey, (byMonthMap.get(monthKey) ?? 0) + 1);
    }

    return {
        summary: {
            totalCases: activeRows.length,
            draftCount: rows.filter((r) => r.status === 'DRAFT').length,
            antivenomCases,
            totalVials,
            adverseReactions,
            severeCases,
            deaths,
            crossBorderCases,
        },
        byCategory: Array.from(byCategoryMap.entries()).map(
            ([label, count]) => ({
                label,
                count,
            }),
        ),
        byAgent: Array.from(byAgentMap.entries())
            .map(([key, v]) => ({ key, label: v.label, count: v.count }))
            .sort((a, b) => b.count - a.count),
        byEnvenomation: Array.from(byEnvenomationMap.entries()).map(
            ([label, count]) => ({ label, count }),
        ),
        byCarePlan: Array.from(byCarePlanMap.entries()).map(
            ([label, count]) => ({
                label,
                count,
            }),
        ),
        byOutcome: Array.from(byOutcomeMap.entries()).map(([label, count]) => ({
            label,
            count,
        })),
        byKecamatan: Array.from(byKecamatanMap.values()).sort(
            (a, b) => b.total - a.total,
        ),
        byMonth: Array.from(byMonthMap.entries())
            .map(([month, count]) => ({ month, count }))
            .sort((a, b) => a.month.localeCompare(b.month)),
    };
}

export type PublicPaghbtbSummary = {
    totalThisMonth: number;
    hewanBerbisaCount: number;
    tumbuhanBeracunCount: number;
    antivenomGivenCount: number;
    severeCount: number;
    topKecamatan: { kecamatan: string; count: number }[];
};

/**
 * Zero-PII public PAGHBTB summary for `/`.
 * Returns aggregate counts and top kecamatan only — never patient PII.
 */
export async function getPublicPaghbtbSummary(): Promise<PublicPaghbtbSummary> {
    const db = getDb();
    try {
        const [totals] = await db
            .select({
                totalThisMonth: sql<number>`count(*) filter (where ${paghbtbReports.status} <> 'DRAFT' and (${paghbtbReports.incidentAt} at time zone 'Asia/Jakarta') >= date_trunc('month', now() at time zone 'Asia/Jakarta'))`,
                hewanBerbisaCount: sql<number>`count(*) filter (where ${paghbtbReports.status} <> 'DRAFT' and ${paghbtbReports.agentCategory} = 'HEWAN_BERBISA')`,
                tumbuhanBeracunCount: sql<number>`count(*) filter (where ${paghbtbReports.status} <> 'DRAFT' and ${paghbtbReports.agentCategory} = 'TUMBUHAN_JAMUR_BERACUN')`,
                antivenomGivenCount: sql<number>`count(*) filter (where ${paghbtbReports.status} <> 'DRAFT' and ${paghbtbReports.antivenomGiven} = true)`,
                severeCount: sql<number>`count(*) filter (where ${paghbtbReports.status} <> 'DRAFT' and ${paghbtbReports.isSevereAlert} = true)`,
            })
            .from(paghbtbReports);

        const topKecamatan = await db
            .select({
                kecamatan: paghbtbReports.kecamatan,
                count: sql<number>`count(*)`,
            })
            .from(paghbtbReports)
            .where(
                sql`${paghbtbReports.status} <> 'DRAFT' and ${paghbtbReports.kecamatan} is not null and btrim(${paghbtbReports.kecamatan}) <> ''`,
            )
            .groupBy(paghbtbReports.kecamatan)
            .orderBy(sql`count(*) desc`)
            .limit(5);

        return {
            totalThisMonth: Number(totals?.totalThisMonth ?? 0),
            hewanBerbisaCount: Number(totals?.hewanBerbisaCount ?? 0),
            tumbuhanBeracunCount: Number(totals?.tumbuhanBeracunCount ?? 0),
            antivenomGivenCount: Number(totals?.antivenomGivenCount ?? 0),
            severeCount: Number(totals?.severeCount ?? 0),
            topKecamatan: topKecamatan.map((r) => ({
                kecamatan: r.kecamatan ?? 'Lainnya',
                count: Number(r.count),
            })),
        };
    } catch {
        return {
            totalThisMonth: 0,
            hewanBerbisaCount: 0,
            tumbuhanBeracunCount: 0,
            antivenomGivenCount: 0,
            severeCount: 0,
            topKecamatan: [],
        };
    }
}
