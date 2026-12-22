import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
    auditLogs,
    entityHistory,
    foggingCycles,
    institutions,
    reportsPE,
    reportsRS,
    users,
    waDispatches,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, encryptPii, hashPii } from '@/lib/crypto';
import { isPuskesmasArbovirosisProfile } from '@/lib/permissions';
import { enqueuePeSla, enqueueSla } from '@/lib/queue';
import { isValidUuid, maskPhone } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { extractWaErrorSummary } from '@/lib/whatsapp';
import {
    type CrossBorderDispatchSummary,
    triggerAutoCrossBorderReferral,
} from './cross-border-referral';
import {
    enqueueWaSafe,
    insertNotifications,
    notifySubmittedReport,
} from './notify';
import {
    ALLOWED_TRANSITIONS,
    FACILITY_MUTABLE_REPORT_STATUSES,
    type Transition,
    validateTransitionNote,
} from './report-labels';
import { type ReportStatus, reportTenantScopeSql } from './reports';
import { buildWaReportMessage } from './wa-templates';

export { ALLOWED_TRANSITIONS, type Transition, validateTransitionNote };

import { findPuskesmasByKelurahan } from './assignment';
import {
    buildDbdHandlingHistory,
    type CaseHandlingHistoryItem,
} from './case-history';
import {
    calculateAgeFromBirthDate,
    normalizeRtRw,
    type UpdateReportInput,
} from './form-contracts';
import {
    isCityCrossBorder,
    resolveActiveHospitalSource,
} from './report-create';
import { resolveRevisedDomicileMutation } from './revised-domicile';
import {
    appendReasonWithRevision,
    type RejectionCategory,
    type RevisedDomicileInput,
} from './revised-domicile-contracts';
import {
    EXCLUDED_DUPLICATE_NIK_STATUSES,
    findActiveReportByNikHash,
    findNikConflict,
    formatDuplicateNikMessage,
    getPatientDbdHistoryByNikHash,
    isNikUniqueViolation,
    lockNikHashInTransaction,
    type PatientDbdEpisodeItem,
} from './report-nik';

export type ReportDetail = {
    id: string;
    reportNumber: string;
    status: ReportStatus;
    caseType: string;
    sourceType: string;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    clusterId: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    institutionId: string;
    institutionName: string | null;
    institutionType?: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    assignedAt: Date | null;
    acceptedAt: Date | null;
    puskesmasReviewedAt: Date | null;
    patient: {
        name: string;
        nik: string;
        birthDate: Date | null;
        address: string;
        phone: string;
        age: number;
        gender: string;
    };
    admissionDate: Date;
    symptomOnsetDate: Date | null;
    diagnosisDate: Date | null;
    dischargeDate: Date | null;
    dischargeStatus: string | null;
    plateletCount: number | null;
    hematocrit: string | null;
    dengueBlot: string | null;
    igm: string | null;
    igg: string | null;
    diagnosis: string | null;
    rejectionReason: string | null;
    createdAt: Date;
    pe: {
        id: string;
        institutionId: string;
        peDate: Date;
        officerName: string;
        officerNip: string | null;
        headOfPuskesmasName: string | null;
        headOfPuskesmasNip: string | null;
        respondentName: string | null;
        respondentRelation: string | null;
        travelHistory14d: string | null;
        otherFeverCasesCount: number;
        housesInspected: number;
        housesPositive: number;
        containersInspected: number;
        containersPositive: number;
        abj: string | null;
        houseIndex: string | null;
        containerIndex: string | null;
        breteauIndex: string | null;
        transmissionRisk: string | null;
        foggingRecommended: boolean;
        conclusion: string | null;
        recommendation: string | null;
        formData: Record<string, unknown> | null;
        status: string;
    } | null;
    clusterSiblings: Array<{
        id: string;
        reportNumber: string;
        kelurahan: string | null;
        status: ReportStatus;
        createdAt: Date;
    }>;
    foggingCycles: Array<{
        id: string;
        cycleNumber: number;
        status: string;
        scheduledDate: Date;
        executedAt: Date | null;
        totalBudget: number;
    }>;
    waDispatches: Array<{
        id: string;
        eventKind: string;
        recipientPhone: string;
        recipientRole: string | null;
        providerMode: string;
        status: string;
        message: string;
        errorSummary: string | null;
        createdAt: Date;
    }>;
    episodeNumber: number | null;
    totalEpisodes: number;
    patientHistory: PatientDbdEpisodeItem[];
    handlingHistory: CaseHandlingHistoryItem[];
};

const decryptOrHide = (payload: string | null) => {
    if (!payload) return '—';
    try {
        return decryptPii(payload);
    } catch {
        return '[TIDAK DAPAT DIDEKRIPSI]';
    }
};

/**
 * One report, scoped to the caller's institution.
 */
export async function getReport(
    actor: Actor,
    id: string,
): Promise<ReportDetail | null> {
    const db = getDb();
    if (!isValidUuid(id)) return null;
    const tenantScope = reportTenantScopeSql(actor);

    const rows = await db
        .select({
            r: reportsRS,
            institutionName: institutions.name,
            institutionType: institutions.type,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(
            tenantScope
                ? and(eq(reportsRS.id, id), tenantScope)
                : eq(reportsRS.id, id),
        )
        .limit(1);

    const row = rows[0];
    if (!row) return null;

    let puskesmasName: string | null = null;
    if (row.r.assignedPuskesmasId) {
        const [p] = await db
            .select({ name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, row.r.assignedPuskesmasId))
            .limit(1);
        puskesmasName = p?.name ?? null;
    }

    const [peRow] = await db
        .select({
            id: reportsPE.id,
            institutionId: reportsPE.institutionId,
            peDate: reportsPE.peDate,
            officerName: reportsPE.officerName,
            officerNip: reportsPE.officerNip,
            headOfPuskesmasName: reportsPE.headOfPuskesmasName,
            headOfPuskesmasNip: reportsPE.headOfPuskesmasNip,
            respondentName: reportsPE.respondentName,
            respondentRelation: reportsPE.respondentRelation,
            travelHistory14d: reportsPE.travelHistory14d,
            otherFeverCasesCount: reportsPE.otherFeverCasesCount,
            housesInspected: reportsPE.housesInspected,
            housesPositive: reportsPE.housesPositive,
            containersInspected: reportsPE.containersInspected,
            containersPositive: reportsPE.containersPositive,
            abj: reportsPE.abj,
            houseIndex: reportsPE.houseIndex,
            containerIndex: reportsPE.containerIndex,
            breteauIndex: reportsPE.breteauIndex,
            transmissionRisk: reportsPE.transmissionRisk,
            foggingRecommended: reportsPE.foggingRecommended,
            conclusion: reportsPE.conclusion,
            recommendation: reportsPE.recommendation,
            formData: reportsPE.formData,
            status: reportsPE.status,
        })
        .from(reportsPE)
        .where(eq(reportsPE.reportRSId, id))
        .limit(1);

    const clusterSiblings = row.r.clusterId
        ? await db
              .select({
                  id: reportsRS.id,
                  reportNumber: reportsRS.reportNumber,
                  kelurahan: reportsRS.kelurahan,
                  status: reportsRS.status,
                  createdAt: reportsRS.createdAt,
              })
              .from(reportsRS)
              .where(
                  and(
                      eq(reportsRS.clusterId, row.r.clusterId),
                      ne(reportsRS.id, id),
                      tenantScope ?? sql`true`,
                  ),
              )
              .orderBy(desc(reportsRS.createdAt))
              .limit(10)
        : [];

    const [cycles, waLogs, historyData, auditRows, entityHistoryRows] =
        await Promise.all([
            db
                .select({
                    id: foggingCycles.id,
                    cycleNumber: foggingCycles.cycleNumber,
                    status: foggingCycles.status,
                    scheduledDate: foggingCycles.scheduledDate,
                    executedAt: foggingCycles.executedAt,
                    totalBudget: foggingCycles.totalBudget,
                })
                .from(foggingCycles)
                .where(eq(foggingCycles.reportRSId, id)),
            db
                .select({
                    id: waDispatches.id,
                    eventKind: waDispatches.eventKind,
                    recipientPhone: waDispatches.recipientPhone,
                    recipientRole: waDispatches.recipientRole,
                    providerMode: waDispatches.providerMode,
                    status: waDispatches.deliveryStatus,
                    message: waDispatches.message,
                    responseMeta: waDispatches.responseMeta,
                    createdAt: waDispatches.createdAt,
                })
                .from(waDispatches)
                .where(eq(waDispatches.reportRSId, id))
                .orderBy(desc(waDispatches.createdAt))
                .limit(20),
            row.r.patientNikHash
                ? getPatientDbdHistoryByNikHash(db, row.r.patientNikHash, {
                      currentReportId: id,
                      viewerActor: actor,
                  })
                : Promise.resolve({
                      episodes: [] as PatientDbdEpisodeItem[],
                      currentEpisodeNumber: null,
                      totalEpisodes: 0,
                  }),
            db
                .select({
                    id: auditLogs.id,
                    action: auditLogs.action,
                    entityType: auditLogs.entityType,
                    actorName: users.name,
                    actorRole: users.role,
                    changes: auditLogs.changes,
                    createdAt: auditLogs.createdAt,
                })
                .from(auditLogs)
                .leftJoin(users, eq(users.id, auditLogs.userId))
                .where(
                    and(
                        ne(auditLogs.action, 'READ_PII'),
                        peRow?.id
                            ? or(
                                  and(
                                      eq(auditLogs.entityType, 'REPORT_RS'),
                                      eq(auditLogs.entityId, id),
                                  ),
                                  and(
                                      eq(auditLogs.entityType, 'REPORT_PE'),
                                      eq(auditLogs.entityId, peRow.id),
                                  ),
                              )
                            : and(
                                  eq(auditLogs.entityType, 'REPORT_RS'),
                                  eq(auditLogs.entityId, id),
                              ),
                    ),
                )
                .orderBy(desc(auditLogs.createdAt))
                .limit(50),
            db
                .select({
                    id: entityHistory.id,
                    eventType: entityHistory.eventType,
                    description: entityHistory.description,
                    actorName: users.name,
                    actorRole: users.role,
                    createdAt: entityHistory.createdAt,
                })
                .from(entityHistory)
                .leftJoin(users, eq(users.id, entityHistory.performedById))
                .where(
                    or(
                        and(
                            eq(entityHistory.entityType, 'REPORT_RS'),
                            eq(entityHistory.entityId, id),
                        ),
                        eq(entityHistory.relatedReportId, id),
                    ),
                )
                .orderBy(desc(entityHistory.createdAt))
                .limit(50),
        ]);

    const sortedFoggingCycles = cycles.sort(
        (a, b) => a.cycleNumber - b.cycleNumber,
    );
    const handlingHistory = buildDbdHandlingHistory({
        auditRows,
        entityHistoryRows,
        fallback: {
            reportNumber: row.r.reportNumber,
            createdAt: row.r.createdAt,
            acceptedAt: row.r.acceptedAt,
            peDate: peRow?.peDate ?? null,
            foggingCycles: sortedFoggingCycles,
        },
    });

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'REPORT_RS',
        entityId: id,
    });

    return {
        id: row.r.id,
        reportNumber: row.r.reportNumber,
        status: row.r.status,
        caseType: row.r.caseType,
        sourceType: row.r.sourceType,
        sourceInstitutionId: row.r.sourceInstitutionId,
        sourceFacilityName: row.r.sourceFacilityName,
        kelurahan: row.r.kelurahan,
        kecamatan: row.r.kecamatan,
        kota: row.r.kota,
        provinsi: row.r.provinsi,
        rt: row.r.rt,
        rw: row.r.rw,
        latitude: row.r.latitude,
        longitude: row.r.longitude,
        clusterId: row.r.clusterId,
        crossBorderTargetCity: row.r.crossBorderTargetCity,
        crossBorderNotes: row.r.crossBorderNotes,
        institutionId: row.r.institutionId,
        institutionName: row.institutionName,
        institutionType: row.institutionType,
        assignedPuskesmasId: row.r.assignedPuskesmasId,
        assignedPuskesmasName: puskesmasName,
        assignedAt: row.r.assignedAt,
        acceptedAt: row.r.acceptedAt,
        puskesmasReviewedAt: row.r.puskesmasReviewedAt,
        patient: {
            name: decryptOrHide(row.r.patientNameEncrypted),
            nik: decryptOrHide(row.r.patientNikEncrypted),
            birthDate: row.r.patientBirthDate,
            address: decryptOrHide(row.r.patientAddressEncrypted),
            phone: decryptOrHide(row.r.phoneNumberEncrypted),
            age: row.r.patientAge,
            gender: row.r.patientGender,
        },
        admissionDate: row.r.admissionDate,
        symptomOnsetDate: row.r.symptomOnsetDate,
        diagnosisDate: row.r.diagnosisDate,
        dischargeDate: row.r.dischargeDate,
        dischargeStatus: row.r.dischargeStatus,
        plateletCount: row.r.plateletCount,
        hematocrit: row.r.hematocrit,
        dengueBlot: row.r.dengueBlot,
        igm: row.r.igm,
        igg: row.r.igg,
        diagnosis: row.r.diagnosis,
        rejectionReason: row.r.rejectionReason,
        createdAt: row.r.createdAt,
        pe: peRow
            ? {
                  ...peRow,
                  formData:
                      (peRow.formData as Record<string, unknown> | null) ??
                      null,
              }
            : null,
        clusterSiblings,
        foggingCycles: sortedFoggingCycles,
        waDispatches: waLogs.map((w) => ({
            id: w.id,
            eventKind: w.eventKind,
            recipientPhone:
                actor.role === 'ADMIN' || actor.role === 'DINKES'
                    ? w.recipientPhone
                    : maskPhone(w.recipientPhone),
            recipientRole: w.recipientRole,
            providerMode: w.providerMode,
            status: w.status,
            message: w.message,
            errorSummary: extractWaErrorSummary(w.responseMeta),
            createdAt: w.createdAt,
        })),
        episodeNumber: historyData.currentEpisodeNumber,
        totalEpisodes: historyData.totalEpisodes,
        patientHistory: historyData.episodes,
        handlingHistory,
    };
}

export type TransitionResult =
    | {
          ok: true;
          status: ReportStatus;
          crossBorderReferral?: CrossBorderDispatchSummary | null;
      }
    | {
          ok: false;
          reason:
              | 'FORBIDDEN'
              | 'NOT_FOUND'
              | 'ILLEGAL_STATE'
              | 'NOTE_REQUIRED'
              | 'INVALID_REVISED_DOMICILE';
          error?: string;
      };

export type TransitionOptions = {
    rejectionCategory?: RejectionCategory;
    revisedDomicile?: RevisedDomicileInput;
};

export async function transitionReport(
    actor: Actor,
    id: string,
    transition: Transition,
    note?: string,
    options?: TransitionOptions,
): Promise<TransitionResult> {
    const rule = ALLOWED_TRANSITIONS[transition];
    const isPuskesmasArbo =
        isPuskesmasArbovirosisProfile(actor.roleProfiles, actor.roleProfile) &&
        Boolean(actor.institutionId);
    const isPuskesmasTransition =
        transition === 'ACCEPT' ||
        transition === 'START_PE' ||
        transition === 'REJECT';

    if (
        !rule.roles.includes(actor.role) &&
        !(isPuskesmasArbo && isPuskesmasTransition)
    ) {
        return { ok: false, reason: 'FORBIDDEN' };
    }

    const noteCheck = validateTransitionNote(transition, note);
    if (!noteCheck.ok) {
        return { ok: false, reason: noteCheck.reason };
    }

    const current = await getReport(actor, id);

    if (!current) {
        return { ok: false, reason: 'NOT_FOUND' };
    }

    if (!rule.from.includes(current.status)) {
        return { ok: false, reason: 'ILLEGAL_STATE' };
    }

    if (transition === 'REVERT_TO_ASSIGNED' && !current.assignedPuskesmasId) {
        return { ok: false, reason: 'ILLEGAL_STATE' };
    }

    const db = getDb();
    const now = new Date();
    let targetStatus: ReportStatus = rule.to;

    if (transition === 'VERIFY' && current.pe?.foggingRecommended) {
        targetStatus = 'FOGGING_REQUIRED';
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (transition === 'REJECT' && options?.revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(
            options.revisedDomicile,
            {
                patientAddress: current.patient.address,
                kelurahan: current.kelurahan,
                kecamatan: current.kecamatan,
                kota: current.kota,
                provinsi: current.provinsi,
                rt: current.rt,
                rw: current.rw,
            },
        );
        if (!res.ok) {
            return {
                ok: false,
                reason: 'INVALID_REVISED_DOMICILE',
                error: res.error,
            };
        }
        revisedResolution = res;
        if (res.scope === 'LUAR_WILAYAH') {
            targetStatus = 'CROSS_BORDER_PENDING';
        }
    }

    const effectiveRejectionReason =
        transition === 'REJECT' && revisedResolution && noteCheck.note
            ? appendReasonWithRevision(
                  noteCheck.note,
                  revisedResolution.summaryNote,
                  1000,
              )
            : noteCheck.note;

    const updated = await db
        .update(reportsRS)
        .set({
            status: targetStatus,
            updatedById: actor.userId,
            updatedAt: now,
            ...(transition === 'ACCEPT'
                ? {
                      puskesmasReviewedAt: now,
                      acceptedAt: now,
                      assignedToId: actor.userId,
                  }
                : {}),
            ...(transition === 'REVERT_TO_ASSIGNED'
                ? {
                      assignedAt: now,
                      acceptedAt: null,
                      puskesmasReviewedAt: null,
                      assignedToId: null,
                      rejectionReason: null,
                      rejectedBy: null,
                  }
                : {}),
            ...(transition === 'REJECT' || transition === 'REJECT_BY_DINKES'
                ? {
                      rejectionReason: effectiveRejectionReason,
                      rejectedBy: actor.userId,
                      puskesmasReviewedAt: now,
                  }
                : {}),
            ...(transition === 'REJECT' && revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(revisedResolution.scope === 'LUAR_WILAYAH'
                          ? {
                                assignedPuskesmasId: null,
                                assignedToId: null,
                            }
                          : {}),
                  }
                : {}),
        })
        .where(
            and(
                eq(reportsRS.id, id),
                eq(reportsRS.status, current.status),
                actor.role === 'PUSKESMAS' ||
                    (isPuskesmasArbo && isPuskesmasTransition)
                    ? eq(
                          reportsRS.assignedPuskesmasId,
                          actor.institutionId ?? '',
                      )
                    : sql`true`,
            ),
        )
        .returning({ status: reportsRS.status });

    if (!updated[0]) {
        return { ok: false, reason: 'ILLEGAL_STATE' };
    }

    if (transition === 'ACCEPT') {
        try {
            await enqueuePeSla(id);
        } catch (err) {
            console.error('[transition] gagal enqueue PE SLA', err);
        }
    }

    if (transition === 'START_PE') {
        // PE has begun: the city team must know the field investigation started
        // (and that the 72h SLA clock is running) before it is submitted.
        try {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                {
                    title: 'Investigasi PE dimulai',
                    message: `Puskesmas mulai investigasi PE untuk ${current.reportNumber} (Kel. ${current.kelurahan ?? '-'}).`,
                    type: 'PE_IN_PROGRESS',
                    entityType: 'REPORT_RS',
                    entityId: id,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                reportRSId: id,
                eventKind: 'PE_STARTED',
                message: buildWaReportMessage({
                    reportId: id,
                    reportNumber: current.reportNumber,
                    patientNik: current.patient.nik,
                    patientName: current.patient.name,
                    patientAddress: current.patient.address,
                    patientPhone: current.patient.phone,
                    caseType: current.caseType,
                    admissionDate: current.admissionDate,
                    kelurahan: current.kelurahan,
                    kecamatan: current.kecamatan,
                    rt: current.rt,
                    rw: current.rw,
                    kota: current.kota,
                    sourceFacilityName:
                        current.sourceFacilityName ?? current.institutionName,
                    eventKind: 'PE_STARTED',
                    statusOrSla:
                        'Investigasi PE sedang berlangsung di Puskesmas (SLA 72 jam berjalan)',
                    pathOverride: '/pe',
                }),
            });
        } catch (err) {
            console.error(
                '[transition] gagal notifikasi Dinkes saat PE mulai:',
                err,
            );
        }
    }

    if (transition === 'REVERT_TO_ASSIGNED') {
        try {
            await enqueueSla(id);
        } catch (err) {
            console.error('[transition] gagal enqueue assignment SLA', err);
        }

        if (current.assignedPuskesmasId) {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: current.assignedPuskesmasId,
                    program: 'DBD',
                },
                {
                    title: 'Status laporan dikembalikan ke Menunggu Respon',
                    message: `Laporan ${current.reportNumber} dikembalikan Admin ke status belum diterima. Mohon konfirmasi ulang penerimaan tugas (via web atau balasan WA TERIMA/TOLAK).${noteCheck.note ? ` Catatan: ${noteCheck.note}` : ''}`,
                    type: 'ASSIGNMENT',
                    entityType: 'REPORT_RS',
                    entityId: id,
                },
            );
        }
    }

    const waCommon = {
        reportId: id,
        reportNumber: current.reportNumber,
        patientNik: current.patient.nik,
        patientName: current.patient.name,
        patientAddress: revisedResolution
            ? revisedResolution.nextDomicile.patientAddress
            : current.patient.address,
        patientPhone: current.patient.phone,
        caseType: current.caseType,
        admissionDate: current.admissionDate,
        kelurahan: revisedResolution
            ? revisedResolution.nextDomicile.kelurahan
            : current.kelurahan,
        kecamatan: revisedResolution
            ? revisedResolution.nextDomicile.kecamatan
            : current.kecamatan,
        rt: revisedResolution ? revisedResolution.nextDomicile.rt : current.rt,
        rw: revisedResolution ? revisedResolution.nextDomicile.rw : current.rw,
        kota: revisedResolution
            ? revisedResolution.nextDomicile.kota
            : current.kota,
        sourceFacilityName:
            current.sourceFacilityName ?? current.institutionName,
    };

    if (transition === 'REJECT') {
        const isCrossBorderRevision =
            revisedResolution?.scope === 'LUAR_WILAYAH';
        const rejectReasonText = effectiveRejectionReason
            ? ` Alasan: ${effectiveRejectionReason}`
            : '';
        if (revisedResolution) {
            await db.insert(entityHistory).values({
                entityType: 'REPORT_RS',
                entityId: id,
                eventType: 'CORRECTION',
                description: `${revisedResolution.summaryNote}${noteCheck.note ? ` · Alasan: ${noteCheck.note}` : ''}`,
                performedById: actor.userId,
                previousValue: current.status,
                newValue: targetStatus,
                category: 'ADMINISTRATION',
            });
        }
        const reporterRole =
            current.institutionType === 'PUSKESMAS'
                ? 'PUSKESMAS'
                : current.institutionType === 'DINAS_KESEHATAN'
                  ? 'DINKES'
                  : 'RUMAH_SAKIT';
        const shouldNotifyReporter =
            reporterRole !== 'DINKES' &&
            current.institutionId !== actor.institutionId;
        await Promise.all([
            ...(shouldNotifyReporter
                ? [
                      insertNotifications(
                          {
                              kind: 'INSTITUTION',
                              institutionId: current.institutionId,
                              program: 'DBD',
                          },
                          {
                              title: isCrossBorderRevision
                                  ? 'Laporan ditolak & dialihkan ke Lintas Wilayah'
                                  : 'Laporan ditolak puskesmas',
                              message: `Laporan ${current.reportNumber} ditolak.${rejectReasonText}`,
                              type: 'REJECTED',
                              entityType: 'REPORT_RS',
                              entityId: id,
                          },
                      ),
                      enqueueWaSafe({
                          recipientPhone: '',
                          recipientRole: reporterRole,
                          institutionId: current.institutionId,
                          reportRSId: id,
                          eventKind: 'REPORT_REJECTED',
                          message: buildWaReportMessage({
                              ...waCommon,
                              eventKind: 'REPORT_REJECTED',
                              statusOrSla: isCrossBorderRevision
                                  ? 'Laporan ditolak Puskesmas (revisi domisili Luar Wilayah) — masuk antrean Lintas Wilayah Dinkes'
                                  : 'Laporan ditolak Puskesmas — mohon periksa kembali data wilayah/laporan',
                              note: effectiveRejectionReason,
                          }),
                      }),
                  ]
                : []),
            insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
                {
                    title: isCrossBorderRevision
                        ? 'Kasus ditolak & dialihkan ke Lintas Wilayah'
                        : 'Kasus ditolak Puskesmas — perlu disposisi ulang',
                    message: `Laporan ${current.reportNumber} dikembalikan oleh Puskesmas.${rejectReasonText}`,
                    type: 'REJECTED',
                    entityType: 'REPORT_RS',
                    entityId: id,
                },
            ),
            enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                reportRSId: id,
                eventKind: 'REPORT_REJECTED',
                message: buildWaReportMessage({
                    ...waCommon,
                    eventKind: 'REPORT_REJECTED',
                    statusOrSla: isCrossBorderRevision
                        ? `Revisi domisili Luar Wilayah (${revisedResolution?.nextDomicile.kota ?? '-'}) — perlu disposisi Dinkes Daerah di Koreksi Wilayah`
                        : 'Laporan ditolak Puskesmas — perlu disposisi ulang di Koreksi Wilayah',
                    note: effectiveRejectionReason,
                    pathOverride: '/admin/koreksi-wilayah',
                }),
            }),
        ]);
    }

    if (transition === 'REJECT_BY_DINKES') {
        const rejectTargetId =
            current.assignedPuskesmasId ?? current.institutionId;
        await insertNotifications(
            { kind: 'INSTITUTION', institutionId: rejectTargetId, program: 'DBD' },
            {
                title: 'Hasil PE ditolak Dinas Kesehatan',
                message: `Hasil PE untuk ${current.reportNumber} ditolak Dinkes.${noteCheck.note ? ` Alasan: ${noteCheck.note}` : ''}`,
                type: 'PE_REJECTED',
                entityType: 'REPORT_RS',
                entityId: id,
            },
        );
        if (current.assignedPuskesmasId) {
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: current.assignedPuskesmasId,
                reportRSId: id,
                eventKind: 'PE_REJECTED',
                message: buildWaReportMessage({
                    ...waCommon,
                    eventKind: 'PE_REJECTED',
                    statusOrSla:
                        'Hasil PE dikembalikan Dinkes — mohon perbaiki/lengkapi PE',
                    note: noteCheck.note,
                }),
            });
        }
    }

    if (transition === 'VERIFY' || transition === 'REJECT_BY_DINKES') {
        await db
            .update(reportsPE)
            .set({
                status: transition === 'VERIFY' ? 'VERIFIED' : 'REJECTED',
                updatedById: actor.userId,
                updatedAt: now,
            })
            .where(eq(reportsPE.reportRSId, id));
    }

    if (
        transition === 'VERIFY' &&
        targetStatus === 'VERIFIED' &&
        current.assignedPuskesmasId
    ) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: current.assignedPuskesmasId,
                program: 'DBD',
            },
            {
                title: 'Hasil PE terverifikasi Dinkes',
                message: `PE ${current.reportNumber} telah diverifikasi Dinkes (tidak memerlukan fogging fokus).`,
                type: 'PE_VERIFIED',
                entityType: 'REPORT_RS',
                entityId: id,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: current.assignedPuskesmasId,
            reportRSId: id,
            eventKind: 'PE_VERIFIED',
            message: buildWaReportMessage({
                ...waCommon,
                eventKind: 'PE_VERIFIED',
                statusOrSla:
                    'Hasil PE terverifikasi Dinkes (negatif penularan / tanpa fogging fokus)',
            }),
        });
    }

    if (
        transition === 'VERIFY' &&
        targetStatus === 'FOGGING_REQUIRED' &&
        current.assignedPuskesmasId
    ) {
        const scheduledDate = new Date(now.getTime() + 24 * 3600 * 1000);
        await db
            .insert(foggingCycles)
            .values({
                reportRSId: id,
                reportPEId: current.pe?.id ?? null,
                institutionId: current.assignedPuskesmasId,
                cycleNumber: 1,
                status: 'SCHEDULED',
                scheduledDate,
            })
            .onConflictDoNothing();

        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: current.assignedPuskesmasId,
                program: 'DBD',
            },
            {
                title: 'Wajib Fogging Fokus — Siklus 1',
                message: `PE ${current.reportNumber} terverifikasi positif penularan. Laksanakan Fogging Siklus 1.`,
                type: 'FOGGING_REQUIRED',
                entityType: 'REPORT_RS',
                entityId: id,
            },
        );

        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: current.assignedPuskesmasId,
            reportRSId: id,
            eventKind: 'FOGGING_REQUIRED',
            message: buildWaReportMessage({
                ...waCommon,
                eventKind: 'FOGGING_REQUIRED',
                statusOrSla:
                    'PE terverifikasi POSITIF PENULARAN — segera laksanakan Fogging Fokus Siklus 1',
                pathOverride: '/tindak-lanjut',
            }),
        });
    }

    await audit({
        actor,
        action:
            transition === 'VERIFY'
                ? 'VERIFY'
                : transition === 'ACCEPT'
                  ? 'ASSIGN'
                  : 'UPDATE',
        entityType: 'REPORT_RS',
        entityId: id,
        changes: {
            status: { from: current.status, to: targetStatus },
            ...(effectiveRejectionReason
                ? { note: { from: null, to: effectiveRejectionReason } }
                : {}),
            ...(transition === 'REJECT' && options?.rejectionCategory
                ? {
                      rejectionCategory: {
                          from: null,
                          to: options.rejectionCategory,
                      },
                  }
                : {}),
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    return { ok: true, status: updated[0].status };
}

const CROSS_BORDER_DISPOSABLE_STATUSES: ReportStatus[] = [
    'CROSS_BORDER_PENDING',
    'PUSKESMAS_REJECTED',
    'SUBMITTED',
    'ASSIGNED',
];

export async function disposeCrossBorder(
    actor: Actor,
    id: string,
    notes: string,
    targetCity?: string,
    revisedDomicile?: RevisedDomicileInput,
): Promise<TransitionResult> {
    if (actor.role !== 'DINKES' && actor.role !== 'ADMIN') {
        return { ok: false, reason: 'FORBIDDEN' };
    }
    if (!isValidUuid(id)) {
        return { ok: false, reason: 'NOT_FOUND' };
    }
    const cleanNotes = notes.trim();
    if (cleanNotes.length < 5) {
        return { ok: false, reason: 'NOTE_REQUIRED' };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            reportNumber: reportsRS.reportNumber,
            status: reportsRS.status,
            provinsi: reportsRS.provinsi,
            kota: reportsRS.kota,
            kecamatan: reportsRS.kecamatan,
            kelurahan: reportsRS.kelurahan,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            crossBorderTargetCity: reportsRS.crossBorderTargetCity,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, reason: 'NOT_FOUND' };
    }
    if (!CROSS_BORDER_DISPOSABLE_STATUSES.includes(existing.status)) {
        return { ok: false, reason: 'ILLEGAL_STATE' };
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptOrHide(existing.patientAddressEncrypted),
            kelurahan: existing.kelurahan,
            kecamatan: existing.kecamatan,
            kota: existing.kota,
            provinsi: existing.provinsi,
            rt: existing.rt,
            rw: existing.rw,
        });
        if (!res.ok) {
            return {
                ok: false,
                reason: 'INVALID_REVISED_DOMICILE',
                error: res.error,
            };
        }
        if (res.scope !== 'LUAR_WILAYAH') {
            return {
                ok: false,
                reason: 'INVALID_REVISED_DOMICILE',
                error: 'Alamat revisian disposisi lintas wilayah harus bertipe Luar Wilayah.',
            };
        }
        revisedResolution = res;
    }

    const cleanTargetCity =
        revisedResolution?.nextDomicile.kota ||
        targetCity?.trim() ||
        existing.crossBorderTargetCity?.trim() ||
        existing.kota?.trim() ||
        null;

    const finalNotes = revisedResolution
        ? appendReasonWithRevision(
              cleanNotes,
              revisedResolution.summaryNote,
              1000,
          )
        : cleanNotes;

    const now = new Date();
    const [updated] = await db
        .update(reportsRS)
        .set({
            status: 'ARCHIVED_CROSS_BORDER',
            assignedPuskesmasId: null,
            assignedToId: null,
            ...(revisedResolution ? revisedResolution.domicileColumns : {}),
            crossBorderTargetCity: cleanTargetCity,
            crossBorderNotes: finalNotes,
            updatedById: actor.userId,
            updatedAt: now,
        })
        .where(
            and(
                eq(reportsRS.id, id),
                inArray(reportsRS.status, CROSS_BORDER_DISPOSABLE_STATUSES),
            ),
        )
        .returning({ status: reportsRS.status });

    if (!updated) {
        return { ok: false, reason: 'ILLEGAL_STATE' };
    }

    if (revisedResolution) {
        await db.insert(entityHistory).values({
            entityType: 'REPORT_RS',
            entityId: id,
            eventType: 'CORRECTION',
            description: `${revisedResolution.summaryNote} · Catatan: ${cleanNotes}`,
            performedById: actor.userId,
            previousValue: existing.status,
            newValue: 'ARCHIVED_CROSS_BORDER',
            category: 'ADMINISTRATION',
        });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_RS',
        entityId: id,
        changes: {
            status: {
                from: existing.status,
                to: 'ARCHIVED_CROSS_BORDER',
            },
            crossBorderTargetCity: {
                from: existing.crossBorderTargetCity,
                to: cleanTargetCity,
            },
            crossBorderNotes: { from: null, to: finalNotes },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    let crossBorderReferral: CrossBorderDispatchSummary | null = null;
    try {
        crossBorderReferral = await triggerAutoCrossBorderReferral(actor, {
            program: 'DBD',
            reportId: id,
            reportNumber: existing.reportNumber,
            targetCity: cleanTargetCity,
            dispositionNotes: finalNotes,
        });
    } catch (err) {
        console.error(
            '[disposeCrossBorder] auto referral dispatch failed:',
            err,
        );
    }

    return { ok: true, status: updated.status, crossBorderReferral };
}

const FACILITY_MUTABLE_STATUSES = FACILITY_MUTABLE_REPORT_STATUSES;

export async function deleteReport(
    actor: Actor,
    id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            status: reportsRS.status,
            institutionId: reportsRS.institutionId,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, id))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan tidak ditemukan.' };
    }

    const isPrivileged = actor.role === 'ADMIN' || actor.role === 'DINKES';
    const isAuthorized =
        isPrivileged ||
        (actor.institutionId && actor.institutionId === row.institutionId);

    if (!isAuthorized) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk menghapus laporan faskes lain.',
        };
    }

    if (!isPrivileged && !FACILITY_MUTABLE_STATUSES.has(row.status)) {
        return {
            ok: false,
            error: 'Laporan yang sudah diproses PE, terverifikasi, atau ditutup tidak dapat dihapus oleh faskes.',
        };
    }

    await db.delete(reportsRS).where(eq(reportsRS.id, id));

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'REPORT_RS',
        entityId: id,
        changes: {
            reportNumber: { from: row.reportNumber, to: null },
            status: { from: row.status, to: null },
        },
    });

    return { ok: true };
}

export const deleteDraftReport = deleteReport;

export async function submitDraftReport(
    actor: Actor,
    id: string,
): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select()
        .from(reportsRS)
        .where(eq(reportsRS.id, id))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan tidak ditemukan.' };
    }

    if (row.status !== 'DRAFT') {
        return {
            ok: false,
            error: 'Laporan ini sudah dikirim sebelumnya.',
        };
    }

    const isOwner =
        actor.role === 'ADMIN' ||
        (actor.institutionId && actor.institutionId === row.institutionId);

    if (!isOwner) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk mengirim draf faskes lain.',
        };
    }

    const isCrossBorder = await isCityCrossBorder(row.kota);
    const [instRow] = await db
        .select({ type: institutions.type })
        .from(institutions)
        .where(eq(institutions.id, row.institutionId))
        .limit(1);
    const isPuskesmasCreator =
        actor.role === 'PUSKESMAS' || instRow?.type === 'PUSKESMAS';
    const matchedPkm =
        !isCrossBorder && isPuskesmasCreator
            ? await findPuskesmasByKelurahan(row.kelurahan)
            : null;
    const isDirectSelfAccept =
        !isCrossBorder &&
        isPuskesmasCreator &&
        (!matchedPkm || matchedPkm.id === row.institutionId);
    const isPuskesmasPoli = row.sourceType === 'PUSKESMAS_POLI';

    const targetStatus = isCrossBorder
        ? ('CROSS_BORDER_PENDING' as const)
        : isDirectSelfAccept
          ? ('ASSIGNED_ACCEPTED' as const)
          : ('SUBMITTED' as const);

    const now = new Date();
    const draftUpdatePayload = {
        status: targetStatus,
        ...(isDirectSelfAccept && !row.assignedPuskesmasId
            ? {
                  assignedPuskesmasId: row.institutionId,
                  assignedToId: actor.userId,
                  assignedAt: now,
                  acceptedAt: now,
              }
            : {}),
        ...(isCrossBorder ? { crossBorderTargetCity: row.kota ?? null } : {}),
        updatedById: actor.userId,
        updatedAt: now,
    };

    try {
        const nikDupError = await db.transaction(async (tx) => {
            if (row.patientNikHash) {
                await lockNikHashInTransaction(tx, row.patientNikHash);
                const conflict = await findNikConflict(
                    tx,
                    row.patientNikHash,
                    row.admissionDate,
                    id,
                );
                if (conflict) {
                    return conflict.message;
                }
            }
            await tx
                .update(reportsRS)
                .set(draftUpdatePayload)
                .where(eq(reportsRS.id, id));
            return null;
        });
        if (nikDupError) {
            return { ok: false, error: nikDupError };
        }
    } catch (error) {
        if (isNikUniqueViolation(error)) {
            const existing = row.patientNikHash
                ? await findActiveReportByNikHash(db, row.patientNikHash, id)
                : null;
            return {
                ok: false,
                error: existing
                    ? formatDuplicateNikMessage(existing)
                    : 'NIK ini sudah terdaftar pada laporan lain dan tidak dapat diinput ganda.',
            };
        }
        throw error;
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_RS',
        entityId: id,
        changes: {
            status: { from: 'DRAFT', to: targetStatus },
        },
    });

    await notifySubmittedReport({
        reportId: id,
        reportNumber: row.reportNumber,
        patientNik: decryptOrHide(row.patientNikEncrypted),
        patientName: decryptOrHide(row.patientNameEncrypted),
        patientAddress: decryptOrHide(row.patientAddressEncrypted),
        patientPhone: decryptOrHide(row.phoneNumberEncrypted),
        caseType: row.caseType,
        admissionDate: row.admissionDate,
        kelurahan: row.kelurahan,
        kecamatan: row.kecamatan,
        rt: row.rt,
        rw: row.rw,
        kota: row.kota,
        isCrossBorder,
        isPuskesmasPoli,
        isDirectlyAccepted: isDirectSelfAccept,
        reporterRole: actor.role,
        sourceFacilityName: row.sourceFacilityName,
        hasCoordinates: row.latitude !== null && row.longitude !== null,
    });

    return { ok: true, status: targetStatus };
}

export async function updateReport(
    actor: Actor,
    id: string,
    input: UpdateReportInput,
    clearedFields: ReadonlySet<string> = new Set(),
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const db = getDb();
    const [row] = await db
        .select()
        .from(reportsRS)
        .where(eq(reportsRS.id, id))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Laporan tidak ditemukan.' };
    }

    const isPrivileged = actor.role === 'ADMIN' || actor.role === 'DINKES';
    const isAuthorized =
        isPrivileged ||
        (actor.institutionId && actor.institutionId === row.institutionId);

    if (!isAuthorized) {
        return {
            ok: false,
            error: 'Anda tidak memiliki hak untuk mengubah laporan faskes lain.',
        };
    }

    if (!isPrivileged && !FACILITY_MUTABLE_STATUSES.has(row.status)) {
        return {
            ok: false,
            error: 'Laporan yang sudah diproses PE, terverifikasi, atau ditutup tidak dapat diubah oleh faskes.',
        };
    }

    const updates: Record<string, unknown> = {
        updatedById: actor.userId,
        updatedAt: new Date(),
    };

    if (input.patientName)
        updates.patientNameEncrypted = encryptPii(input.patientName);
    if (input.patientNik) {
        updates.patientNikEncrypted = encryptPii(input.patientNik);
        updates.patientNikHash = hashPii(input.patientNik);
    } else if (clearedFields.has('patientNik')) {
        updates.patientNikEncrypted = null;
        updates.patientNikHash = null;
    }
    if (input.patientBirthDate) {
        updates.patientBirthDate = input.patientBirthDate;
        updates.patientAge = calculateAgeFromBirthDate(
            input.patientBirthDate,
        ).years;
    } else if (input.patientAge !== undefined) {
        updates.patientAge = input.patientAge;
    }
    if (input.patientAddress)
        updates.patientAddressEncrypted = encryptPii(input.patientAddress);
    if (input.phoneNumber !== undefined || clearedFields.has('phoneNumber')) {
        updates.phoneNumberEncrypted = input.phoneNumber
            ? encryptPii(input.phoneNumber)
            : null;
    }
    if (input.patientGender) updates.patientGender = input.patientGender;
    if (input.caseType) {
        updates.caseType = input.caseType === 'DHF' ? 'DENGUE' : input.caseType;
    }
    if (input.kelurahan) updates.kelurahan = input.kelurahan;
    if (input.kecamatan) updates.kecamatan = input.kecamatan;
    if (input.kota) updates.kota = input.kota;
    if (input.provinsi) updates.provinsi = input.provinsi;
    if (input.rt !== undefined || clearedFields.has('rt'))
        updates.rt = normalizeRtRw(input.rt) ?? null;
    if (input.rw !== undefined || clearedFields.has('rw'))
        updates.rw = normalizeRtRw(input.rw) ?? null;
    if (input.latitude !== undefined || clearedFields.has('latitude'))
        updates.latitude = input.latitude ?? null;
    if (input.longitude !== undefined || clearedFields.has('longitude'))
        updates.longitude = input.longitude ?? null;
    if (input.admissionDate) updates.admissionDate = input.admissionDate;
    if (
        input.symptomOnsetDate !== undefined ||
        clearedFields.has('symptomOnsetDate')
    )
        updates.symptomOnsetDate = input.symptomOnsetDate ?? null;
    if (input.diagnosisDate !== undefined || clearedFields.has('diagnosisDate'))
        updates.diagnosisDate = input.diagnosisDate ?? null;
    if (input.dischargeDate !== undefined || clearedFields.has('dischargeDate'))
        updates.dischargeDate = input.dischargeDate ?? null;
    if (
        input.dischargeStatus !== undefined ||
        clearedFields.has('dischargeStatus')
    ) {
        updates.dischargeStatus = input.dischargeStatus ?? null;
        if (input.dischargeStatus === 'MASIH_DIRAWAT') {
            updates.dischargeDate = null;
        }
    }
    if (input.plateletCount !== undefined || clearedFields.has('plateletCount'))
        updates.plateletCount = input.plateletCount ?? null;
    if (input.hematocrit !== undefined || clearedFields.has('hematocrit')) {
        updates.hematocrit =
            input.hematocrit !== null && input.hematocrit !== undefined
                ? String(input.hematocrit)
                : null;
    }
    if (input.ns1Result !== undefined)
        updates.dengueBlot = input.ns1Result ?? null;
    if (input.igmResult !== undefined) updates.igm = input.igmResult ?? null;
    if (input.iggResult !== undefined) updates.igg = input.iggResult ?? null;
    if (input.diagnosis !== undefined || clearedFields.has('diagnosis'))
        updates.diagnosis = input.diagnosis || null;

    if (actor.role !== 'RUMAH_SAKIT' && input.sourceType) {
        updates.sourceType = input.sourceType;
        if (input.sourceType === 'PUSKESMAS_POLI') {
            const [instRow] = await db
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    type: institutions.type,
                })
                .from(institutions)
                .where(eq(institutions.id, row.institutionId))
                .limit(1);
            if (instRow?.type === 'PUSKESMAS') {
                updates.sourceInstitutionId = instRow.id;
                updates.sourceFacilityName = instRow.name;
            } else {
                updates.sourceInstitutionId = null;
                updates.sourceFacilityName = null;
            }
        } else if (input.sourceType === 'RS') {
            const rsResolved = await resolveActiveHospitalSource({
                sourceInstitutionId: input.sourceInstitutionId,
                sourceFacilityName: input.sourceFacilityName,
            });
            if (
                rsResolved.foundById &&
                (rsResolved.sourceInstitutionId ||
                    rsResolved.sourceFacilityName)
            ) {
                updates.sourceInstitutionId = rsResolved.sourceInstitutionId;
                updates.sourceFacilityName = rsResolved.sourceFacilityName;
            }
        }
    }

    // Handle status toggling: kirim (terkirim) vs draf
    let promotedSubmission: {
        isCrossBorder: boolean;
        isPuskesmasPoli: boolean;
        isDirectlyAccepted: boolean;
        sourceFacilityName: string | null;
        kelurahan: string | null;
        kecamatan: string | null;
        kota: string | null;
        caseType: string;
        hasCoordinates: boolean;
    } | null = null;

    if (input.isDraft === true) {
        updates.status = 'DRAFT';
    } else if (input.isDraft === false && row.status === 'DRAFT') {
        const nextKelurahan = input.kelurahan ?? row.kelurahan;
        const nextKecamatan = input.kecamatan ?? row.kecamatan;
        const nextKota = input.kota ?? row.kota;
        const nextCaseType = input.caseType ?? row.caseType;
        const nextSourceType =
            (updates.sourceType as string | undefined) ?? row.sourceType;
        const nextSourceFacility =
            updates.sourceFacilityName !== undefined
                ? (updates.sourceFacilityName as string | null)
                : row.sourceFacilityName;
        const nextLat =
            updates.latitude !== undefined
                ? (updates.latitude as number | null)
                : row.latitude;
        const nextLng =
            updates.longitude !== undefined
                ? (updates.longitude as number | null)
                : row.longitude;

        const isCrossBorder = await isCityCrossBorder(nextKota);
        const [instRow] = await db
            .select({ type: institutions.type })
            .from(institutions)
            .where(eq(institutions.id, row.institutionId))
            .limit(1);
        const isPuskesmasCreator =
            actor.role === 'PUSKESMAS' || instRow?.type === 'PUSKESMAS';
        const matchedPkm =
            !isCrossBorder && isPuskesmasCreator
                ? await findPuskesmasByKelurahan(nextKelurahan)
                : null;
        const isDirectSelfAccept =
            !isCrossBorder &&
            isPuskesmasCreator &&
            (!matchedPkm || matchedPkm.id === row.institutionId);
        const isPuskesmasPoli = nextSourceType === 'PUSKESMAS_POLI';

        updates.status = isCrossBorder
            ? 'CROSS_BORDER_PENDING'
            : isDirectSelfAccept
              ? 'ASSIGNED_ACCEPTED'
              : 'SUBMITTED';
        if (isCrossBorder) {
            updates.crossBorderTargetCity = nextKota;
        }
        if (isDirectSelfAccept && !row.assignedPuskesmasId) {
            const now = new Date();
            updates.assignedPuskesmasId = row.institutionId;
            updates.assignedToId = actor.userId;
            updates.assignedAt = now;
            updates.acceptedAt = now;
        }
        promotedSubmission = {
            isCrossBorder,
            isPuskesmasPoli,
            isDirectlyAccepted: isDirectSelfAccept,
            sourceFacilityName: nextSourceFacility,
            kelurahan: nextKelurahan,
            kecamatan: nextKecamatan,
            kota: nextKota,
            caseType: nextCaseType,
            hasCoordinates: nextLat !== null && nextLng !== null,
        };
    } else if (
        input.kota &&
        row.status !== 'DRAFT' &&
        (row.status === 'SUBMITTED' ||
            row.status === 'PUSKESMAS_REJECTED' ||
            row.status === 'CROSS_BORDER_PENDING')
    ) {
        const nextIsCrossBorder = await isCityCrossBorder(input.kota);
        if (nextIsCrossBorder) {
            updates.status = 'CROSS_BORDER_PENDING';
            updates.crossBorderTargetCity = input.kota;
            updates.assignedPuskesmasId = null;
        } else if (row.status === 'CROSS_BORDER_PENDING') {
            updates.status = 'SUBMITTED';
            updates.crossBorderTargetCity = null;
        }
    }

    const nextStatus =
        (updates.status as ReportStatus | undefined) ?? row.status;
    const nextNikHash =
        updates.patientNikHash !== undefined
            ? (updates.patientNikHash as string | null)
            : row.patientNikHash;
    const effectiveAdmissionDate = input.admissionDate ?? row.admissionDate;
    const admissionChanged =
        input.admissionDate !== undefined &&
        input.admissionDate.getTime() !== row.admissionDate.getTime();
    const isExcludedStatus = (
        EXCLUDED_DUPLICATE_NIK_STATUSES as readonly string[]
    ).includes(nextStatus);
    const shouldEnforceNik =
        Boolean(nextNikHash) &&
        !isExcludedStatus &&
        (nextNikHash !== row.patientNikHash ||
            nextStatus !== row.status ||
            admissionChanged);

    try {
        const nikDupError = await db.transaction(async (tx) => {
            if (shouldEnforceNik && nextNikHash) {
                await lockNikHashInTransaction(tx, nextNikHash);
                const conflict = await findNikConflict(
                    tx,
                    nextNikHash,
                    effectiveAdmissionDate,
                    id,
                );
                if (conflict) {
                    return conflict.message;
                }
            }
            await tx.update(reportsRS).set(updates).where(eq(reportsRS.id, id));
            return null;
        });
        if (nikDupError) {
            return { ok: false, error: nikDupError };
        }
    } catch (error) {
        if (isNikUniqueViolation(error)) {
            const existing = nextNikHash
                ? await findActiveReportByNikHash(db, nextNikHash, id)
                : null;
            return {
                ok: false,
                error: existing
                    ? formatDuplicateNikMessage(existing)
                    : 'NIK ini sudah terdaftar pada laporan lain dan tidak dapat diinput ganda.',
            };
        }
        throw error;
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'REPORT_RS',
        entityId: id,
        changes: {
            reportNumber: { from: row.reportNumber, to: row.reportNumber },
            updatedFields: { from: null, to: Object.keys(updates) },
        },
    });

    if (promotedSubmission) {
        const nextPatientNik =
            input.patientNik?.trim() ||
            (clearedFields.has('patientNik')
                ? null
                : decryptOrHide(row.patientNikEncrypted));
        const nextPatientName =
            input.patientName?.trim() ||
            decryptOrHide(row.patientNameEncrypted);
        const nextPatientAddress =
            input.patientAddress?.trim() ||
            decryptOrHide(row.patientAddressEncrypted);
        const nextPatientPhone =
            input.phoneNumber !== undefined
                ? input.phoneNumber?.trim() || null
                : clearedFields.has('phoneNumber')
                  ? null
                  : decryptOrHide(row.phoneNumberEncrypted);
        const nextRt =
            updates.rt !== undefined ? (updates.rt as string | null) : row.rt;
        const nextRw =
            updates.rw !== undefined ? (updates.rw as string | null) : row.rw;
        await notifySubmittedReport({
            reportId: id,
            reportNumber: row.reportNumber,
            patientNik: nextPatientNik,
            patientName: nextPatientName,
            patientAddress: nextPatientAddress,
            patientPhone: nextPatientPhone,
            rt: nextRt,
            rw: nextRw,
            admissionDate: effectiveAdmissionDate,
            reporterRole: actor.role,
            ...promotedSubmission,
        });
    }

    return { ok: true };
}

export const updateDraftReport = updateReport;
