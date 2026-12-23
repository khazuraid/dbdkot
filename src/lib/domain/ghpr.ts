import {
    and,
    asc,
    count,
    desc,
    eq,
    inArray,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type DB, getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    auditLogs,
    entityHistory,
    ghprReports,
    ghprVarDoses,
    institutions,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, encryptPii, hashPii } from '@/lib/crypto';
import {
    canInputGhprAnimalMonitoring,
    isDkpppOnlyActor,
    isPuskesmasZoonosisProfile,
} from '@/lib/permissions';
import {
    enqueueGhprObservationReminder,
    enqueueGhprSla,
    enqueueGhprVarReminder,
} from '@/lib/queue';
import type { Role } from '@/lib/roles';
import { escapeLike, isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import {
    type CrossBorderDispatchSummary,
    triggerAutoCrossBorderReferral,
} from './cross-border-referral';
import { findPuskesmasByKelurahan } from './assignment';
import {
    buildGhprHandlingHistory,
    type CaseHandlingHistoryItem,
} from './case-history';
import {
    calculateAgeFromBirthDate,
    normalizeRtRw,
    parseWibDateOnly,
} from './form-contracts';
import { resolveRevisedDomicileMutation } from './revised-domicile';
import {
    appendReasonWithRevision,
    type RevisedDomicileInput,
} from './revised-domicile-contracts';
import type {
    CompleteGhprAnimalMonitoringInput,
    CreateGhprReportInput,
} from './ghpr-contracts';
import {
    canEditOrDeleteGhprReport,
    canManageGhprReport,
    canRecordGhprDose,
    canReferGhprRabiesCenter,
    canVerifyGhprReport,
    formatGhprExposureLabel,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_COMPLETED_OBSERVATION_RESULTS,
    GHPR_NEED_ACTION_STATUSES,
    GHPR_OBSERVATION_LABEL,
    type GhprAnimalType,
    type GhprDoseDayLabel,
    type GhprDoseStatus,
    type GhprExposureCategory,
    type GhprObservationResult,
    type GhprPatientOutcome,
    type GhprReportStatus,
    type GhprVarRegimen,
    generateVarScheduleSlots,
    isGhprAnimalMonitoringCompleted,
} from './ghpr-labels';
import {
    deductVarStockForDoseStrict,
    InsufficientVarStockError,
    refundVarStockForReport,
} from './ghpr-serum';
import { ensureDinkesInstitution } from './master';
import { enqueueWaSafe, insertNotifications } from './notify';
import { isCityCrossBorder } from './report-create';
import { resolveNewCaseWaTargets } from './wa-routing';
import { buildWaGhprMessage } from './wa-templates';

function decryptPiiSafe(ciphertext: string | null | undefined): string {
    if (!ciphertext) return '';
    try {
        return decryptPii(ciphertext);
    } catch {
        return '';
    }
}

export function ghprTenantScopeSql(actor: Actor): SQL | null {
    const institutionId = scopeToInstitution(actor);
    if (!institutionId) return null;
    return sql`(${ghprReports.institutionId} = ${institutionId}
        or ${ghprReports.assignedPuskesmasId} = ${institutionId}
        or ${ghprReports.rabiesCenterInstitutionId} = ${institutionId}
        or (${ghprReports.sourceInstitutionId} = ${institutionId} and ${ghprReports.status} <> 'DRAFT')
        or exists (
            select 1 from ghpr_var_doses d
            where d.ghpr_report_id = ${ghprReports.id}
              and d.administered_institution_id = ${institutionId}
        ))`;
}

async function nextGhprReportNumber(
    prefix: 'RS' | 'PKM' | 'DK' = 'RS',
    runner: Pick<DB, 'select'> = getDb(),
): Promise<string> {
    const stamp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    })
        .format(new Date())
        .replace(/-/g, '');
    const fullPrefix = `GHPR-${prefix}-${stamp}-`;
    const [row] = await runner
        .select({
            last: sql<string | null>`max(${ghprReports.reportNumber})`,
        })
        .from(ghprReports)
        .where(sql`${ghprReports.reportNumber} like ${`${fullPrefix}%`}`);

    const tail = row?.last?.split('-').pop();
    const lastSeq = tail && /^\d+$/.test(tail) ? Number(tail) : 0;
    return `${fullPrefix}${String(lastSeq + 1).padStart(4, '0')}`;
}

/**
 * postgres.js surfaces SQLSTATE 23505 either directly or on `cause`.
 *
 * `report_number` is UNIQUE while the value is derived from
 * `max(report_number) + 1`, so two facilities submitting inside the same
 * millisecond compute the same candidate; the loser retries with the next one.
 */
function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const err = error as { code?: unknown; cause?: { code?: unknown } };
    return err.code === '23505' || err.cause?.code === '23505';
}

const GHPR_NUMBER_ATTEMPTS = 5;

export type GhprListRow = {
    id: string;
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
    crossBorderTargetCity: string | null;
    treatmentDate: Date | null;
    incidentAt: Date;
    animalType: GhprAnimalType;
    animalOwnership: 'PELIHARAAN' | 'LIAR';
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    varGiven: boolean;
    varRegimen: GhprVarRegimen;
    sarGiven: boolean;
    observationResult: GhprObservationResult;
    observationTargetEndDate: Date | null;
    observationNotes: string | null;
    disnakOfficerName: string | null;
    labSpecimenTested: boolean;
    labSpecimenResult: string | null;
    animalMonitoringCompletedAt: Date | null;
    patientOutcome: GhprPatientOutcome;
    isKlbAlert: boolean;
    status: GhprReportStatus;
    institutionId: string;
    sourceFacilityName: string | null;
    assignedPuskesmasName: string | null;
    rabiesCenterName: string | null;
    dosesCompleted: number;
    dosesTotalActive: number;
    createdAt: Date;
};

export type GhprDoseRow = {
    id: string;
    ghprReportId: string;
    dayLabel: GhprDoseDayLabel;
    dayNumber: number;
    doseType: string;
    doseCount: number;
    scheduledDate: Date | null;
    administeredAt: Date | null;
    status: GhprDoseStatus;
    administeredInstitutionId: string | null;
    administeredFacilityName: string | null;
    administeredByName: string | null;
    vaccineBrand: string | null;
    batchNumber: string | null;
    route: string | null;
    notes: string | null;
    stockSourceInstitutionId: string | null;
    stockDeductedQty: number;
};

export type GhprReportDetail = {
    id: string;
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientBirthPlace: string | null;
    patientBirthDate: Date | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    patientOccupation: string | null;
    phonePrimary: string;
    phoneSecondary: string;
    patientAddress: string;
    incidentAddress: string | null;
    incidentSameAsDomicile: boolean;
    provinsi: string | null;
    kota: string | null;
    kecamatan: string | null;
    kelurahan: string | null;
    rt: string | null;
    rw: string | null;
    latitude: number | null;
    longitude: number | null;
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
    treatmentDate: Date | null;
    incidentAt: Date;
    chronology: string | null;
    hasProvocation: boolean;
    animalType: GhprAnimalType;
    animalTypeOther: string | null;
    animalOwnership: 'PELIHARAAN' | 'LIAR';
    animalConditionAtIncident: string | null;
    animalVaccinatedLastYear: string;
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    woundBodyAreas: string[];
    woundAreaSpecific: string | null;
    woundType: string | null;
    deferralAnimalHealthyOwned: boolean;
    deferralObservable14d: boolean;
    prepStatus: string;
    pepStatus: string;
    previousExposureInterval: string | null;
    woundWashTiming: string;
    woundWashWithSoap15m: boolean;
    woundAntisepticGiven: boolean;
    varGiven: boolean;
    varActionType: string | null;
    varInitialDay: number | null;
    varRegimen: GhprVarRegimen;
    varRoute: string | null;
    sarGiven: boolean;
    sarType: string | null;
    sarDate: Date | null;
    sarDose: string | null;
    sarSkinTestResult: string | null;
    observationStartDate: Date | null;
    observationTargetEndDate: Date | null;
    observationResult: GhprObservationResult;
    observationNotes: string | null;
    disnakOfficerName: string | null;
    animalMonitoringCompletedAt: Date | null;
    animalMonitoringCompletedById: string | null;
    animalMonitoringCompletedByName: string | null;
    labSpecimenTested: boolean;
    labSpecimenResult: string | null;
    patientOutcome: GhprPatientOutcome;
    outcomeNotes: string | null;
    isKlbAlert: boolean;
    sourceType: string;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
    institutionId: string;
    institutionName: string | null;
    institutionCity: string | null;
    institutionAddress: string | null;
    institutionPhone: string | null;
    assignedPuskesmasId: string | null;
    assignedPuskesmasName: string | null;
    rabiesCenterInstitutionId: string | null;
    rabiesCenterName: string | null;
    crossBorderTargetCity: string | null;
    crossBorderNotes: string | null;
    status: GhprReportStatus;
    assignedAt: Date | null;
    acceptedAt: Date | null;
    puskesmasReviewedAt: Date | null;
    rejectionReason: string | null;
    rejectionCategory: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    doses: GhprDoseRow[];
    history: Array<{
        id: string;
        eventType: string;
        description: string;
        performedByName: string | null;
        createdAt: Date;
    }>;
    handlingHistory: CaseHandlingHistoryItem[];
};

export type GhprMutationResult =
    | {
          ok: true;
          id: string;
          reportNumber?: string;
          stockNote?: string;
          crossBorderReferral?: CrossBorderDispatchSummary | null;
      }
    | { ok: false; error: string };

type ResolvedGhprSource =
    | {
          ok: true;
          sourceType: 'RS' | 'PUSKESMAS_POLI' | 'DINKES';
          sourceInstitutionId: string | null;
          sourceFacilityName: string;
      }
    | { ok: false; error: string };

async function resolveGhprSource(
    actor: Actor,
    actorInst: { id: string; name: string },
    input: CreateGhprReportInput,
): Promise<ResolvedGhprSource> {
    const db = getDb();
    const lookupInst = async (
        id: string,
        expectedType: 'RUMAH_SAKIT' | 'PUSKESMAS',
    ) => {
        if (!isValidUuid(id)) return null;
        const [found] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, id),
                    eq(institutions.type, expectedType),
                    eq(institutions.isActive, true),
                ),
            )
            .limit(1);
        return found ?? null;
    };

    if (actor.role === 'RUMAH_SAKIT') {
        return {
            ok: true,
            sourceType: 'RS',
            sourceInstitutionId: actorInst.id,
            sourceFacilityName: actorInst.name,
        };
    }

    if (actor.role === 'PUSKESMAS') {
        if (input.sourceType === 'RS') {
            if (input.sourceInstitutionId) {
                const found = await lookupInst(
                    input.sourceInstitutionId,
                    'RUMAH_SAKIT',
                );
                if (!found) {
                    return {
                        ok: false,
                        error: 'Rumah sakit penemu yang dipilih tidak ditemukan.',
                    };
                }
                return {
                    ok: true,
                    sourceType: 'RS',
                    sourceInstitutionId: found.id,
                    sourceFacilityName: found.name,
                };
            }
            const manual = input.sourceFacilityName?.trim();
            if (manual) {
                return {
                    ok: true,
                    sourceType: 'RS',
                    sourceInstitutionId: null,
                    sourceFacilityName: manual,
                };
            }
            if (input.submitMode !== 'DRAFT') {
                return {
                    ok: false,
                    error: 'Pilih Rumah Sakit penemu atau ketik nama faskes sumber.',
                };
            }
            return {
                ok: true,
                sourceType: 'RS',
                sourceInstitutionId: null,
                sourceFacilityName: actorInst.name,
            };
        }
        return {
            ok: true,
            sourceType: 'PUSKESMAS_POLI',
            sourceInstitutionId: actorInst.id,
            sourceFacilityName: actorInst.name,
        };
    }

    // DINKES / ADMIN
    if (input.sourceType === 'PUSKESMAS_POLI') {
        if (input.sourceInstitutionId) {
            const found = await lookupInst(
                input.sourceInstitutionId,
                'PUSKESMAS',
            );
            if (!found) {
                return {
                    ok: false,
                    error: 'Puskesmas penemu yang dipilih tidak ditemukan.',
                };
            }
            return {
                ok: true,
                sourceType: 'PUSKESMAS_POLI',
                sourceInstitutionId: found.id,
                sourceFacilityName: found.name,
            };
        }
        const manual = input.sourceFacilityName?.trim();
        return {
            ok: true,
            sourceType: 'PUSKESMAS_POLI',
            sourceInstitutionId: manual ? null : actorInst.id,
            sourceFacilityName: manual || actorInst.name,
        };
    }

    if (input.sourceType === 'RS') {
        if (input.sourceInstitutionId) {
            const found = await lookupInst(
                input.sourceInstitutionId,
                'RUMAH_SAKIT',
            );
            if (!found) {
                return {
                    ok: false,
                    error: 'Rumah sakit penemu yang dipilih tidak ditemukan.',
                };
            }
            return {
                ok: true,
                sourceType: 'RS',
                sourceInstitutionId: found.id,
                sourceFacilityName: found.name,
            };
        }
        const manual = input.sourceFacilityName?.trim();
        if (manual) {
            return {
                ok: true,
                sourceType: 'RS',
                sourceInstitutionId: null,
                sourceFacilityName: manual,
            };
        }
        if (input.submitMode !== 'DRAFT') {
            return {
                ok: false,
                error: 'Pilih Rumah Sakit penemu atau ketik nama Rumah Sakit sumber.',
            };
        }
    }

    return {
        ok: true,
        sourceType: 'DINKES',
        sourceInstitutionId: actorInst.id,
        sourceFacilityName: input.sourceFacilityName?.trim() || actorInst.name,
    };
}

async function dispatchGhprSubmissionSideEffects(params: {
    reportId: string;
    reportNumber: string;
    reporterRole?: Role;
    status: GhprReportStatus;
    assignedPuskesmasId: string | null;
    rabiesCenterInstitutionId: string | null;
    patientNik: string | null;
    patientName: string;
    patientAddress: string | null;
    phonePrimary: string | null;
    phoneSecondary: string | null;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    animalType: GhprAnimalType;
    animalOwnership: 'PELIHARAAN' | 'LIAR';
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    treatmentDate?: Date | null;
    incidentAt?: Date | null;
    varGiven: boolean;
    varActionType: string | null;
    varRegimen: GhprVarRegimen;
    sarGiven: boolean;
    sourceFacilityName: string;
    observationResult: GhprObservationResult;
    observationTargetEndDate: Date;
    doses: Array<{
        id: string;
        dayLabel: string;
        status: string;
        scheduledDate: Date | null;
    }>;
}) {
    const db = getDb();
    const effectiveReporterRole: Role = params.reporterRole ?? 'RUMAH_SAKIT';
    const waIdentity = {
        ghprReportId: params.reportId,
        reportNumber: params.reportNumber,
        patientNik: params.patientNik,
        patientName: params.patientName,
        patientAddress: params.patientAddress,
        patientPhonePrimary: params.phonePrimary,
        patientPhoneSecondary: params.phoneSecondary,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        kota: params.kota,
        animalInfo: `${GHPR_ANIMAL_LABEL[params.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[params.animalOwnership]})`,
        exposureCategoryLabel: formatGhprExposureLabel(
            params.exposureCategory,
            params.isHighRiskWound,
        ),
        treatmentDate: params.treatmentDate,
        incidentAt: params.incidentAt,
        varSummary: params.varGiven
            ? `Ya (${params.varActionType ?? 'VAR'} · ${params.varRegimen})${params.sarGiven ? ' + SAR' : ''}`
            : 'Belum/Tidak diberikan di faskes awal',
        sourceFacilityName: params.sourceFacilityName,
    };

    const isCrossBorder = params.status === 'CROSS_BORDER_PENDING';
    const waTargets = resolveNewCaseWaTargets(effectiveReporterRole, {
        hasAssignedPuskesmas: Boolean(params.assignedPuskesmasId),
        isCrossBorder,
    });

    if (isCrossBorder) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
            {
                title: 'Kasus GHPR Lintas Wilayah',
                message: `Laporan GHPR ${params.reportNumber} berdomisili luar wilayah (${params.kota ?? '-'}) menunggu disposisi.`,
                type: 'GHPR_CROSS_BORDER',
                entityType: 'GHPR_REPORT',
                entityId: params.reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            ghprReportId: params.reportId,
            eventKind: 'GHPR_CROSS_BORDER',
            message: buildWaGhprMessage({
                eventKind: 'GHPR_CROSS_BORDER',
                ...waIdentity,
            }),
        });
        return;
    }

    if (params.assignedPuskesmasId) {
        if (effectiveReporterRole !== 'PUSKESMAS') {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: params.assignedPuskesmasId,
                    program: 'GHPR',
                },
                {
                    title: 'Kasus GHPR Baru Ditugaskan',
                    message: `Laporan GHPR ${params.reportNumber} (Kel. ${params.kelurahan ?? '-'}) menunggu penerimaan Puskesmas (SLA 24 jam).`,
                    type: 'GHPR_ASSIGNMENT',
                    entityType: 'GHPR_REPORT',
                    entityId: params.reportId,
                },
            );
        }
        if (waTargets.notifyPuskesmasWa) {
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: params.assignedPuskesmasId,
                ghprReportId: params.reportId,
                eventKind: 'GHPR_ASSIGNMENT',
                message: buildWaGhprMessage({
                    eventKind: 'GHPR_ASSIGNMENT',
                    ...waIdentity,
                }),
            });
        }

        if (waTargets.notifyDinkesWa) {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
                {
                    title: 'Laporan Kasus GHPR Baru',
                    message: `Laporan GHPR ${params.reportNumber} dari ${params.sourceFacilityName} (Kel. ${params.kelurahan ?? '-'}).`,
                    type: 'GHPR_ASSIGNMENT',
                    entityType: 'GHPR_REPORT',
                    entityId: params.reportId,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                ghprReportId: params.reportId,
                eventKind: 'GHPR_ASSIGNMENT',
                message: buildWaGhprMessage({
                    eventKind: 'GHPR_ASSIGNMENT',
                    includeReplyInstructions: false,
                    statusOrSla: `Kasus GHPR baru dicatat oleh ${params.sourceFacilityName}`,
                    ...waIdentity,
                }),
            });
        }

        if (
            params.rabiesCenterInstitutionId &&
            params.rabiesCenterInstitutionId !== params.assignedPuskesmasId
        ) {
            const [rcInst] = await db
                .select({ type: institutions.type })
                .from(institutions)
                .where(eq(institutions.id, params.rabiesCenterInstitutionId))
                .limit(1);
            const rcRole =
                rcInst?.type === 'RUMAH_SAKIT' ? 'RUMAH_SAKIT' : 'PUSKESMAS';

            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: params.rabiesCenterInstitutionId,
                    program: 'GHPR',
                },
                {
                    title: 'Rujukan VAR Lanjutan GHPR',
                    message: `Pasien GHPR ${params.reportNumber} dirujuk untuk jadwal VAR lanjutan di Rabies Center Anda.`,
                    type: 'GHPR_RC_REFERRAL',
                    entityType: 'GHPR_REPORT',
                    entityId: params.reportId,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: rcRole,
                institutionId: params.rabiesCenterInstitutionId,
                ghprReportId: params.reportId,
                eventKind: 'GHPR_RC_REFERRAL',
                message: buildWaGhprMessage({
                    eventKind: 'GHPR_RC_REFERRAL',
                    includeReplyInstructions: false,
                    statusOrSla: 'Rujukan jadwal VAR lanjutan di Rabies Center',
                    ...waIdentity,
                }),
            });
        }

        try {
            await enqueueGhprSla(params.reportId);
            for (const dose of params.doses) {
                if (
                    dose.status === 'SCHEDULED' &&
                    dose.scheduledDate &&
                    dose.dayLabel !== 'H0'
                ) {
                    await enqueueGhprVarReminder(
                        params.reportId,
                        dose.id,
                        dose.scheduledDate,
                    );
                }
            }
            if (params.observationResult === 'OBSERVING') {
                await enqueueGhprObservationReminder(
                    params.reportId,
                    params.observationTargetEndDate,
                );
            }
        } catch {
            // Non-blocking when Redis/worker is offline
        }
        return;
    }

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
        {
            title: 'Kasus GHPR Belum Terpetakan',
            message: `Laporan GHPR ${params.reportNumber} (Kel. ${params.kelurahan ?? '-'}) belum memiliki Puskesmas pembina.`,
            type: 'GHPR_UNMAPPED',
            entityType: 'GHPR_REPORT',
            entityId: params.reportId,
        },
    );
    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'DINKES',
        ghprReportId: params.reportId,
        eventKind: 'GHPR_UNMAPPED',
        message: buildWaGhprMessage({
            eventKind: 'GHPR_UNMAPPED',
            includeReplyInstructions: false,
            statusOrSla: 'Menunggu pemetaan Puskesmas wilayah oleh Dinkes',
            ...waIdentity,
        }),
    });
}

export async function createGhprReport(
    actor: Actor,
    input: CreateGhprReportInput,
): Promise<GhprMutationResult> {
    if (!['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES', 'ADMIN'].includes(actor.role)) {
        return {
            ok: false,
            error: 'Anda tidak berwenang melaporkan kasus GHPR.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const isCityActor = actor.role === 'DINKES' || actor.role === 'ADMIN';
    let institutionId = scopeToInstitution(actor) ?? actor.institutionId;
    if (!institutionId && isCityActor) {
        const dinkesInst = await ensureDinkesInstitution();
        institutionId = dinkesInst.id;
    }

    if (!institutionId) {
        return {
            ok: false,
            error: 'Akun Anda belum terhubung ke fasilitas kesehatan.',
        };
    }

    const [actorRow, fetchedInst] = await Promise.all([
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1)
            .then((r) => r[0] ?? null),
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
            })
            .from(institutions)
            .where(eq(institutions.id, institutionId))
            .limit(1)
            .then((r) => r[0] ?? null),
    ]);
    const actorDisplayName = actorRow?.name ?? actor.email;

    let inst = fetchedInst;
    if (!inst && isCityActor) {
        const fallbackInst = await ensureDinkesInstitution();
        inst = {
            id: fallbackInst.id,
            name: fallbackInst.name,
            type: fallbackInst.type,
        };
        institutionId = fallbackInst.id;
    }

    if (!inst) {
        return { ok: false, error: 'Instansi pelapor tidak ditemukan.' };
    }

    const resolvedSource = await resolveGhprSource(actor, inst, input);
    if (!resolvedSource.ok) {
        return { ok: false, error: resolvedSource.error };
    }

    const prefix: 'RS' | 'PKM' | 'DK' =
        actor.role === 'RUMAH_SAKIT'
            ? 'RS'
            : actor.role === 'PUSKESMAS'
              ? 'PKM'
              : 'DK';

    const incidentAt = new Date(input.incidentAt);
    if (Number.isNaN(incidentAt.getTime())) {
        return {
            ok: false,
            error: 'Format tanggal & jam kejadian tidak valid.',
        };
    }
    const treatmentDate = parseWibDateOnly(input.treatmentDate);

    const birthDate = input.patientBirthDate
        ? new Date(input.patientBirthDate)
        : null;
    const validBirthDate =
        birthDate && !Number.isNaN(birthDate.getTime()) ? birthDate : null;
    const computedAge =
        input.patientAge !== undefined
            ? input.patientAge
            : validBirthDate
              ? calculateAgeFromBirthDate(validBirthDate, incidentAt).years
              : 0;

    const isDraft = input.submitMode === 'DRAFT';
    const crossBorder = !isDraft && (await isCityCrossBorder(input.kota));

    let assignedPuskesmasId: string | null = null;
    let assignedToId: string | null = null;
    let status: GhprReportStatus = isDraft ? 'DRAFT' : 'SUBMITTED';

    if (!isDraft) {
        if (crossBorder) {
            status = 'CROSS_BORDER_PENDING';
        } else if (input.kelurahan) {
            const pkm = await findPuskesmasByKelurahan(input.kelurahan);
            if (pkm) {
                assignedPuskesmasId = pkm.id;
                status = 'ASSIGNED';
                const [officer] = await db
                    .select({ id: users.id })
                    .from(users)
                    .where(
                        and(
                            eq(users.institutionId, pkm.id),
                            eq(users.isActive, true),
                            eq(users.status, 'APPROVED'),
                            or(
                                eq(users.role, 'PUSKESMAS'),
                                eq(users.roleProfile, 'ZOONOSIS'),
                                eq(users.roleProfile, 'PAGHBTB'),
                                sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['ZOONOSIS', 'PAGHBTB']::text[]`,
                            ),
                        ),
                    )
                    .orderBy(asc(users.id))
                    .limit(1);
                assignedToId = officer?.id ?? null;
            }
        }
    }

    const observationTargetEndDate = new Date(
        incidentAt.getTime() + 14 * 24 * 3600 * 1000,
    );
    const observationResult: GhprObservationResult =
        input.deferralObservable14d ||
        input.animalConditionAtIncident === 'HIDUP_SEHAT'
            ? 'OBSERVING'
            : 'NOT_STARTED';

    const day0Base = input.varDay0Date
        ? new Date(input.varDay0Date)
        : new Date();
    const validDay0 = Number.isNaN(day0Base.getTime()) ? new Date() : day0Base;

    const resolvedIncidentAddress = input.incidentSameAsDomicile
        ? (input.patientAddress ?? '')
        : (input.incidentAddress ?? '');

    let txOutcome: {
        created: { id: string; reportNumber: string };
        insertedDoses: Array<{
            id: string;
            dayLabel: string;
            status: GhprDoseStatus;
            scheduledDate: Date | null;
        }>;
        stockNote: string;
    };

    let lastError: unknown = null;
    txOutcome = null as unknown as typeof txOutcome;

    for (let attempt = 0; attempt < GHPR_NUMBER_ATTEMPTS; attempt++) {
        try {
            txOutcome = await db.transaction(async (tx) => {
            // Generated inside the transaction so the number matches the row it
            // is stored with, and so a collision can be retried atomically.
            const reportNumber = await nextGhprReportNumber(prefix, tx);
            const [created] = await tx
                .insert(ghprReports)
                .values({
                    reportNumber,
                    medicalRecordNumber: input.medicalRecordNumber ?? null,
                    patientNameEncrypted: encryptPii(input.patientName),
                    patientNikEncrypted: input.patientNik
                        ? encryptPii(input.patientNik)
                        : null,
                    patientNikHash: input.patientNik
                        ? hashPii(input.patientNik)
                        : null,
                    patientBirthPlace: input.patientBirthPlace ?? null,
                    patientBirthDate: validBirthDate,
                    patientAge: computedAge,
                    patientGender: input.patientGender,
                    patientOccupation: input.patientOccupation ?? null,
                    phonePrimaryEncrypted: input.phonePrimary
                        ? encryptPii(input.phonePrimary)
                        : null,
                    phoneSecondaryEncrypted: input.phoneSecondary
                        ? encryptPii(input.phoneSecondary)
                        : null,
                    patientAddressEncrypted: encryptPii(
                        input.patientAddress ?? '-',
                    ),
                    incidentAddressEncrypted: resolvedIncidentAddress
                        ? encryptPii(resolvedIncidentAddress)
                        : null,
                    incidentSameAsDomicile: input.incidentSameAsDomicile,
                    provinsi: input.provinsi ?? null,
                    kota: input.kota ?? null,
                    kecamatan: input.kecamatan ?? null,
                    kelurahan: input.kelurahan ?? null,
                    rt: normalizeRtRw(input.rt) ?? null,
                    rw: normalizeRtRw(input.rw) ?? null,
                    latitude: input.latitude ?? null,
                    longitude: input.longitude ?? null,
                    incidentKelurahan: input.incidentSameAsDomicile
                        ? (input.kelurahan ?? null)
                        : (input.incidentKelurahan ?? null),
                    incidentKecamatan: input.incidentSameAsDomicile
                        ? (input.kecamatan ?? null)
                        : (input.incidentKecamatan ?? null),
                    incidentKota: input.incidentSameAsDomicile
                        ? (input.kota ?? null)
                        : (input.incidentKota ?? null),
                    treatmentDate,
                    incidentAt,
                    chronology: input.chronology ?? null,
                    hasProvocation: input.hasProvocation,
                    animalType: input.animalType,
                    animalTypeOther: input.animalTypeOther ?? null,
                    animalOwnership: input.animalOwnership,
                    animalConditionAtIncident:
                        input.animalConditionAtIncident ?? null,
                    animalVaccinatedLastYear: input.animalVaccinatedLastYear,
                    exposureCategory: input.exposureCategory,
                    isHighRiskWound: input.isHighRiskWound,
                    woundBodyAreas: input.woundBodyAreas,
                    woundAreaSpecific: input.woundAreaSpecific ?? null,
                    woundType: input.woundType ?? null,
                    deferralAnimalHealthyOwned:
                        input.deferralAnimalHealthyOwned,
                    deferralObservable14d: input.deferralObservable14d,
                    prepStatus: input.prepStatus,
                    pepStatus: input.pepStatus,
                    previousExposureInterval:
                        input.previousExposureInterval ?? null,
                    woundWashTiming: input.woundWashTiming,
                    woundWashWithSoap15m: input.woundWashWithSoap15m,
                    woundAntisepticGiven: input.woundAntisepticGiven,
                    varGiven: input.varGiven,
                    varActionType: input.varGiven
                        ? (input.varActionType ?? 'VAR')
                        : null,
                    varInitialDay: input.varGiven
                        ? (input.varInitialDay ?? 0)
                        : null,
                    varRegimen: input.varGiven ? input.varRegimen : 'NONE',
                    varRoute: input.varGiven ? (input.varRoute ?? 'IM') : null,
                    sarGiven: input.sarGiven,
                    sarType: input.sarGiven ? (input.sarType ?? null) : null,
                    sarDate:
                        input.sarGiven && input.sarDate
                            ? new Date(input.sarDate)
                            : input.sarGiven
                              ? validDay0
                              : null,
                    sarDose: input.sarGiven ? (input.sarDose ?? null) : null,
                    sarSkinTestResult: input.sarGiven
                        ? (input.sarSkinTestResult ?? null)
                        : null,
                    observationStartDate: incidentAt,
                    observationTargetEndDate,
                    observationResult,
                    sourceType: resolvedSource.sourceType,
                    sourceInstitutionId: resolvedSource.sourceInstitutionId,
                    sourceFacilityName: resolvedSource.sourceFacilityName,
                    institutionId: inst.id,
                    assignedPuskesmasId,
                    assignedToId,
                    rabiesCenterInstitutionId:
                        input.rabiesCenterInstitutionId ??
                        assignedPuskesmasId ??
                        null,
                    crossBorderTargetCity: crossBorder
                        ? (input.kota ?? null)
                        : null,
                    status,
                    assignedAt: assignedPuskesmasId ? new Date() : null,
                    createdById: actor.userId,
                    updatedById: actor.userId,
                })
                .returning({
                    id: ghprReports.id,
                    reportNumber: ghprReports.reportNumber,
                });

            const slots = generateVarScheduleSlots(
                validDay0,
                input.varGiven ? input.varRegimen : 'NONE',
                input.varGiven,
                input.varActionType ?? 'VAR',
            );

            const insertedDoses = await tx
                .insert(ghprVarDoses)
                .values(
                    slots.map((slot) => {
                        const isInitialGiven =
                            input.varGiven &&
                            slot.status === 'SCHEDULED' &&
                            slot.dayNumber === (input.varInitialDay ?? 0);
                        return {
                            ghprReportId: created.id,
                            dayLabel: slot.dayLabel,
                            dayNumber: slot.dayNumber,
                            doseType: slot.doseType,
                            doseCount: slot.doseCount,
                            scheduledDate: slot.scheduledDate,
                            administeredAt: isInitialGiven ? validDay0 : null,
                            status: isInitialGiven
                                ? ('COMPLETED' as const)
                                : slot.status,
                            administeredInstitutionId: isInitialGiven
                                ? inst.id
                                : null,
                            administeredFacilityName: isInitialGiven
                                ? inst.name
                                : null,
                            administeredByName: isInitialGiven
                                ? actorDisplayName
                                : null,
                            vaccineBrand: isInitialGiven
                                ? (input.varDay0Brand ?? null)
                                : null,
                            batchNumber: isInitialGiven
                                ? (input.varDay0Batch ?? null)
                                : null,
                            route: isInitialGiven
                                ? (input.varRoute ?? 'IM')
                                : null,
                            recordedById: isInitialGiven ? actor.userId : null,
                            stockSourceInstitutionId: isInitialGiven
                                ? (input.varStockSourceInstitutionId ?? null)
                                : null,
                        };
                    }),
                )
                .returning({
                    id: ghprVarDoses.id,
                    dayLabel: ghprVarDoses.dayLabel,
                    doseCount: ghprVarDoses.doseCount,
                    status: ghprVarDoses.status,
                    scheduledDate: ghprVarDoses.scheduledDate,
                    administeredInstitutionId:
                        ghprVarDoses.administeredInstitutionId,
                    administeredFacilityName:
                        ghprVarDoses.administeredFacilityName,
                    stockSourceInstitutionId:
                        ghprVarDoses.stockSourceInstitutionId,
                    batchNumber: ghprVarDoses.batchNumber,
                });

            let stockNote = '';
            if (!isDraft) {
                for (const d of insertedDoses) {
                    if (
                        d.status === 'COMPLETED' &&
                        d.administeredInstitutionId
                    ) {
                        const ded = await deductVarStockForDoseStrict(tx, {
                            actorUserId: actor.userId,
                            reportId: created.id,
                            reportNumber: created.reportNumber,
                            doseId: d.id,
                            dayLabel: d.dayLabel,
                            neededQty: d.doseCount,
                            administeredInstitutionId:
                                d.administeredInstitutionId,
                            administeredFacilityName:
                                d.administeredFacilityName,
                            stockSourceInstitutionId:
                                d.stockSourceInstitutionId,
                            rabiesCenterInstitutionId:
                                input.rabiesCenterInstitutionId ??
                                assignedPuskesmasId ??
                                null,
                            preferredBatchNumber: d.batchNumber,
                        });
                        if (ded.stockNote) stockNote = ded.stockNote;
                    }
                }
            }

            await tx.insert(entityHistory).values({
                entityType: 'GHPR_REPORT',
                entityId: created.id,
                eventType: 'REPORT_CREATED',
                description: isDraft
                    ? `Draf laporan GHPR ${created.reportNumber} dibuat oleh ${resolvedSource.sourceFacilityName}.`
                    : `Laporan GHPR ${created.reportNumber} dikirim oleh ${resolvedSource.sourceFacilityName}.`,
                performedById: actor.userId,
                newValue: status,
                category: 'STATUS',
            });

            return {
                created,
                insertedDoses: insertedDoses.map((d) => ({
                    id: d.id,
                    dayLabel: d.dayLabel,
                    status: d.status,
                    scheduledDate: d.scheduledDate,
                })),
                stockNote,
            };
            });
            break;
        } catch (err) {
            if (err instanceof InsufficientVarStockError) {
                return { ok: false, error: err.message };
            }
            if (
                !isUniqueViolation(err) ||
                attempt === GHPR_NUMBER_ATTEMPTS - 1
            ) {
                throw err;
            }
            lastError = err;
        }
    }

    if (!txOutcome) {
        throw lastError ?? new Error('Laporan GHPR gagal disimpan.');
    }

    const { created, insertedDoses, stockNote } = txOutcome;

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'GHPR_REPORT',
        entityId: created.id,
        changes: {
            reportNumber: { from: null, to: created.reportNumber },
            status: { from: null, to: status },
            exposureCategory: { from: null, to: input.exposureCategory },
        },
    });

    if (!isDraft) {
        await dispatchGhprSubmissionSideEffects({
            reportId: created.id,
            reportNumber: created.reportNumber,
            reporterRole: actor.role,
            status,
            assignedPuskesmasId,
            rabiesCenterInstitutionId:
                input.rabiesCenterInstitutionId ?? assignedPuskesmasId ?? null,
            patientNik: input.patientNik ?? null,
            patientName: input.patientName,
            patientAddress: input.patientAddress ?? null,
            phonePrimary: input.phonePrimary ?? null,
            phoneSecondary: input.phoneSecondary ?? null,
            kelurahan: input.kelurahan ?? null,
            kecamatan: input.kecamatan ?? null,
            kota: input.kota ?? null,
            animalType: input.animalType,
            animalOwnership: input.animalOwnership,
            exposureCategory: input.exposureCategory,
            isHighRiskWound: input.isHighRiskWound,
            treatmentDate,
            incidentAt,
            varGiven: input.varGiven,
            varActionType: input.varActionType ?? null,
            varRegimen: input.varGiven ? input.varRegimen : 'NONE',
            sarGiven: input.sarGiven,
            sourceFacilityName: resolvedSource.sourceFacilityName,
            observationResult,
            observationTargetEndDate,
            doses: insertedDoses,
        });
    }

    return {
        ok: true,
        id: created.id,
        reportNumber: created.reportNumber,
        stockNote: stockNote || undefined,
    };
}

export async function updateGhprReport(
    actor: Actor,
    id: string,
    input: CreateGhprReportInput,
): Promise<GhprMutationResult> {
    if (!isValidUuid(id))
        return { ok: false, error: 'ID laporan tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [existing] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, id))
        .limit(1);
    if (!existing) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    if (
        !canEditOrDeleteGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: existing.institutionId,
            status: existing.status,
        })
    ) {
        return {
            ok: false,
            error: 'Laporan ini tidak dapat diubah pada tahap saat ini.',
        };
    }

    const [instRow, actorRow] = await Promise.all([
        db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, existing.institutionId))
            .limit(1)
            .then((r) => r[0] ?? null),
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1)
            .then((r) => r[0] ?? null),
    ]);
    const inst = instRow ?? {
        id: existing.institutionId,
        name: existing.sourceFacilityName ?? 'Fasilitas Kesehatan',
    };
    const actorDisplayName = actorRow?.name ?? actor.email;

    const resolvedSource = await resolveGhprSource(actor, inst, input);
    if (!resolvedSource.ok) {
        return { ok: false, error: resolvedSource.error };
    }

    const incidentAt = new Date(input.incidentAt);
    if (Number.isNaN(incidentAt.getTime())) {
        return {
            ok: false,
            error: 'Format tanggal & jam kejadian tidak valid.',
        };
    }
    const treatmentDate =
        input.treatmentDate !== undefined
            ? parseWibDateOnly(input.treatmentDate)
            : existing.treatmentDate;
    const birthDate = input.patientBirthDate
        ? new Date(input.patientBirthDate)
        : null;
    const validBirthDate =
        birthDate && !Number.isNaN(birthDate.getTime()) ? birthDate : null;
    const computedAge =
        input.patientAge !== undefined
            ? input.patientAge
            : validBirthDate
              ? calculateAgeFromBirthDate(validBirthDate, incidentAt).years
              : existing.patientAge;

    const promotingFromDraft =
        existing.status === 'DRAFT' && input.submitMode === 'SUBMIT';
    const isNowSubmitted = existing.status !== 'DRAFT' || promotingFromDraft;

    let assignedPuskesmasId = existing.assignedPuskesmasId;
    let assignedToId = existing.assignedToId;
    let assignedAt = existing.assignedAt;
    let nextStatus: GhprReportStatus = existing.status;
    let crossBorder = Boolean(existing.crossBorderTargetCity);

    const domicileChanged =
        (input.kelurahan ?? null) !== existing.kelurahan ||
        (input.kota ?? null) !== existing.kota;

    if (
        isNowSubmitted &&
        (promotingFromDraft ||
            (domicileChanged &&
                [
                    'SUBMITTED',
                    'ASSIGNED',
                    'CROSS_BORDER_PENDING',
                    'PUSKESMAS_REJECTED',
                ].includes(existing.status)))
    ) {
        crossBorder = await isCityCrossBorder(input.kota);
        if (crossBorder) {
            nextStatus = 'CROSS_BORDER_PENDING';
            assignedPuskesmasId = null;
            assignedToId = null;
            assignedAt = null;
        } else if (input.kelurahan) {
            const pkm = await findPuskesmasByKelurahan(input.kelurahan);
            if (pkm) {
                assignedPuskesmasId = pkm.id;
                nextStatus = 'ASSIGNED';
                assignedAt = new Date();
                const [officer] = await db
                    .select({ id: users.id })
                    .from(users)
                    .where(
                        and(
                            eq(users.institutionId, pkm.id),
                            eq(users.isActive, true),
                            eq(users.status, 'APPROVED'),
                            or(
                                eq(users.role, 'PUSKESMAS'),
                                eq(users.roleProfile, 'ZOONOSIS'),
                                eq(users.roleProfile, 'PAGHBTB'),
                                sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['ZOONOSIS', 'PAGHBTB']::text[]`,
                            ),
                        ),
                    )
                    .orderBy(asc(users.id))
                    .limit(1);
                assignedToId = officer?.id ?? null;
            } else {
                nextStatus = 'SUBMITTED';
                assignedPuskesmasId = null;
                assignedToId = null;
                assignedAt = null;
            }
        }
    }

    const day0Base = input.varDay0Date
        ? new Date(input.varDay0Date)
        : new Date();
    const validDay0 = Number.isNaN(day0Base.getTime()) ? new Date() : day0Base;
    const resolvedIncidentAddress = input.incidentSameAsDomicile
        ? (input.patientAddress ?? '')
        : (input.incidentAddress ?? '');
    const nextRcId =
        input.rabiesCenterInstitutionId !== undefined
            ? input.rabiesCenterInstitutionId
            : (existing.rabiesCenterInstitutionId ??
              assignedPuskesmasId ??
              null);

    let updateOutcome: {
        syncedDoses: Array<{
            id: string;
            dayLabel: string;
            status: string;
            scheduledDate: Date | null;
        }>;
        stockNote: string;
    };

    try {
        updateOutcome = await db.transaction(async (tx) => {
            await tx
                .update(ghprReports)
                .set({
                    medicalRecordNumber: input.medicalRecordNumber ?? null,
                    patientNameEncrypted: encryptPii(input.patientName),
                    patientNikEncrypted: input.patientNik
                        ? encryptPii(input.patientNik)
                        : null,
                    patientNikHash: input.patientNik
                        ? hashPii(input.patientNik)
                        : null,
                    patientBirthPlace: input.patientBirthPlace ?? null,
                    patientBirthDate: validBirthDate,
                    patientAge: computedAge,
                    patientGender: input.patientGender,
                    patientOccupation: input.patientOccupation ?? null,
                    phonePrimaryEncrypted: input.phonePrimary
                        ? encryptPii(input.phonePrimary)
                        : null,
                    phoneSecondaryEncrypted: input.phoneSecondary
                        ? encryptPii(input.phoneSecondary)
                        : null,
                    patientAddressEncrypted: encryptPii(
                        input.patientAddress ?? '-',
                    ),
                    incidentAddressEncrypted: resolvedIncidentAddress
                        ? encryptPii(resolvedIncidentAddress)
                        : null,
                    incidentSameAsDomicile: input.incidentSameAsDomicile,
                    provinsi: input.provinsi ?? null,
                    kota: input.kota ?? null,
                    kecamatan: input.kecamatan ?? null,
                    kelurahan: input.kelurahan ?? null,
                    latitude: input.latitude ?? null,
                    longitude: input.longitude ?? null,
                    incidentKelurahan: input.incidentSameAsDomicile
                        ? (input.kelurahan ?? null)
                        : (input.incidentKelurahan ?? null),
                    incidentKecamatan: input.incidentSameAsDomicile
                        ? (input.kecamatan ?? null)
                        : (input.incidentKecamatan ?? null),
                    incidentKota: input.incidentSameAsDomicile
                        ? (input.kota ?? null)
                        : (input.incidentKota ?? null),
                    treatmentDate,
                    incidentAt,
                    chronology: input.chronology ?? null,
                    hasProvocation: input.hasProvocation,
                    animalType: input.animalType,
                    animalTypeOther: input.animalTypeOther ?? null,
                    animalOwnership: input.animalOwnership,
                    animalConditionAtIncident:
                        input.animalConditionAtIncident ?? null,
                    animalVaccinatedLastYear: input.animalVaccinatedLastYear,
                    exposureCategory: input.exposureCategory,
                    isHighRiskWound: input.isHighRiskWound,
                    woundBodyAreas: input.woundBodyAreas,
                    woundAreaSpecific: input.woundAreaSpecific ?? null,
                    woundType: input.woundType ?? null,
                    deferralAnimalHealthyOwned:
                        input.deferralAnimalHealthyOwned,
                    deferralObservable14d: input.deferralObservable14d,
                    prepStatus: input.prepStatus,
                    pepStatus: input.pepStatus,
                    previousExposureInterval:
                        input.previousExposureInterval ?? null,
                    woundWashTiming: input.woundWashTiming,
                    woundWashWithSoap15m: input.woundWashWithSoap15m,
                    woundAntisepticGiven: input.woundAntisepticGiven,
                    varGiven: input.varGiven,
                    varActionType: input.varGiven
                        ? (input.varActionType ?? 'VAR')
                        : null,
                    varInitialDay: input.varGiven
                        ? (input.varInitialDay ?? 0)
                        : null,
                    varRegimen: input.varGiven ? input.varRegimen : 'NONE',
                    varRoute: input.varGiven ? (input.varRoute ?? 'IM') : null,
                    sarGiven: input.sarGiven,
                    sarType: input.sarGiven ? (input.sarType ?? null) : null,
                    sarDate:
                        input.sarGiven && input.sarDate
                            ? new Date(input.sarDate)
                            : input.sarGiven
                              ? validDay0
                              : null,
                    sarDose: input.sarGiven ? (input.sarDose ?? null) : null,
                    sarSkinTestResult: input.sarGiven
                        ? (input.sarSkinTestResult ?? null)
                        : null,
                    sourceType: resolvedSource.sourceType,
                    sourceInstitutionId: resolvedSource.sourceInstitutionId,
                    sourceFacilityName: resolvedSource.sourceFacilityName,
                    assignedPuskesmasId,
                    assignedToId,
                    assignedAt,
                    rabiesCenterInstitutionId: nextRcId,
                    crossBorderTargetCity: crossBorder
                        ? (input.kota ?? null)
                        : null,
                    status: nextStatus,
                    updatedById: actor.userId,
                })
                .where(eq(ghprReports.id, existing.id));

            // Sync dose slots only if no follow-up dose (dayNumber > 0) is completed yet
            const existingDoses = await tx
                .select()
                .from(ghprVarDoses)
                .where(eq(ghprVarDoses.ghprReportId, existing.id));
            const hasCompletedFollowUp = existingDoses.some(
                (d) => d.dayNumber > 0 && d.status === 'COMPLETED',
            );
            let syncedDoses: Array<{
                id: string;
                dayLabel: string;
                status: string;
                scheduledDate: Date | null;
            }> = existingDoses;
            let stockNote = '';

            if (!hasCompletedFollowUp) {
                const slots = generateVarScheduleSlots(
                    validDay0,
                    input.varGiven ? input.varRegimen : 'NONE',
                    input.varGiven,
                    input.varActionType ?? 'VAR',
                );
                const prevDeducted = existingDoses.find(
                    (d) => d.status === 'COMPLETED' && d.stockDeductedQty > 0,
                );
                const newInitialSlot =
                    nextStatus !== 'DRAFT' && input.varGiven
                        ? slots.find(
                              (slot) =>
                                  slot.status === 'SCHEDULED' &&
                                  slot.dayNumber === (input.varInitialDay ?? 0),
                          )
                        : undefined;
                const requestedSourceId =
                    input.varStockSourceInstitutionId !== undefined
                        ? (input.varStockSourceInstitutionId ?? null)
                        : (prevDeducted?.stockSourceInstitutionId ?? null);

                const keepExistingDeduction = Boolean(
                    prevDeducted &&
                    newInitialSlot &&
                    prevDeducted.dayLabel === newInitialSlot.dayLabel &&
                    prevDeducted.doseCount === newInitialSlot.doseCount &&
                    prevDeducted.administeredInstitutionId === inst.id &&
                    (prevDeducted.batchNumber ?? null) ===
                        (input.varDay0Batch ?? null) &&
                    (!input.varStockSourceInstitutionId ||
                        input.varStockSourceInstitutionId ===
                            prevDeducted.stockSourceInstitutionId),
                );

                if (
                    !keepExistingDeduction &&
                    existingDoses.some((d) => d.stockDeductedQty > 0)
                ) {
                    await refundVarStockForReport(tx, {
                        actorUserId: actor.userId,
                        reportId: existing.id,
                        reportNumber: existing.reportNumber,
                        reason: 'Penyesuaian ulang dosis/regimen laporan GHPR',
                    });
                }

                await tx
                    .delete(ghprVarDoses)
                    .where(eq(ghprVarDoses.ghprReportId, existing.id));

                const inserted = await tx
                    .insert(ghprVarDoses)
                    .values(
                        slots.map((slot) => {
                            const isInitialGiven =
                                input.varGiven &&
                                slot.status === 'SCHEDULED' &&
                                slot.dayNumber === (input.varInitialDay ?? 0);
                            const preserveMeta =
                                isInitialGiven &&
                                keepExistingDeduction &&
                                prevDeducted;
                            return {
                                ghprReportId: existing.id,
                                dayLabel: slot.dayLabel,
                                dayNumber: slot.dayNumber,
                                doseType: slot.doseType,
                                doseCount: slot.doseCount,
                                scheduledDate: slot.scheduledDate,
                                administeredAt: isInitialGiven
                                    ? validDay0
                                    : null,
                                status: isInitialGiven
                                    ? ('COMPLETED' as const)
                                    : slot.status,
                                administeredInstitutionId: isInitialGiven
                                    ? inst.id
                                    : null,
                                administeredFacilityName: isInitialGiven
                                    ? resolvedSource.sourceFacilityName
                                    : null,
                                administeredByName: isInitialGiven
                                    ? actorDisplayName
                                    : null,
                                vaccineBrand: isInitialGiven
                                    ? (input.varDay0Brand ?? null)
                                    : null,
                                batchNumber: isInitialGiven
                                    ? (input.varDay0Batch ?? null)
                                    : null,
                                route: isInitialGiven
                                    ? (input.varRoute ?? 'IM')
                                    : null,
                                recordedById: isInitialGiven
                                    ? actor.userId
                                    : null,
                                serumStockId: preserveMeta
                                    ? prevDeducted.serumStockId
                                    : null,
                                stockSourceInstitutionId: isInitialGiven
                                    ? requestedSourceId
                                    : null,
                                stockDeductedQty: preserveMeta
                                    ? prevDeducted.stockDeductedQty
                                    : 0,
                            };
                        }),
                    )
                    .returning({
                        id: ghprVarDoses.id,
                        dayLabel: ghprVarDoses.dayLabel,
                        doseCount: ghprVarDoses.doseCount,
                        status: ghprVarDoses.status,
                        scheduledDate: ghprVarDoses.scheduledDate,
                        administeredInstitutionId:
                            ghprVarDoses.administeredInstitutionId,
                        administeredFacilityName:
                            ghprVarDoses.administeredFacilityName,
                        stockSourceInstitutionId:
                            ghprVarDoses.stockSourceInstitutionId,
                        stockDeductedQty: ghprVarDoses.stockDeductedQty,
                        batchNumber: ghprVarDoses.batchNumber,
                    });

                if (nextStatus !== 'DRAFT' && !keepExistingDeduction) {
                    for (const d of inserted) {
                        if (
                            d.status === 'COMPLETED' &&
                            d.stockDeductedQty === 0 &&
                            d.administeredInstitutionId
                        ) {
                            const ded = await deductVarStockForDoseStrict(tx, {
                                actorUserId: actor.userId,
                                reportId: existing.id,
                                reportNumber: existing.reportNumber,
                                doseId: d.id,
                                dayLabel: d.dayLabel,
                                neededQty: d.doseCount,
                                administeredInstitutionId:
                                    d.administeredInstitutionId,
                                administeredFacilityName:
                                    d.administeredFacilityName,
                                stockSourceInstitutionId:
                                    d.stockSourceInstitutionId,
                                rabiesCenterInstitutionId: nextRcId,
                                preferredBatchNumber: d.batchNumber,
                            });
                            if (ded.stockNote) stockNote = ded.stockNote;
                        }
                    }
                }

                syncedDoses = inserted.map((d) => ({
                    id: d.id,
                    dayLabel: d.dayLabel,
                    status: d.status,
                    scheduledDate: d.scheduledDate,
                }));
            }

            await tx.insert(entityHistory).values({
                entityType: 'GHPR_REPORT',
                entityId: existing.id,
                eventType: 'REPORT_UPDATED',
                description: promotingFromDraft
                    ? `Draf GHPR ${existing.reportNumber} diperbarui dan dikirim ke surveilans.`
                    : `Data laporan GHPR ${existing.reportNumber} diperbarui oleh ${actorDisplayName}.`,
                performedById: actor.userId,
                previousValue: existing.status,
                newValue: nextStatus,
                category: 'ADMINISTRATION',
            });

            return { syncedDoses, stockNote };
        });
    } catch (err) {
        if (err instanceof InsufficientVarStockError) {
            return { ok: false, error: err.message };
        }
        throw err;
    }

    const { syncedDoses, stockNote } = updateOutcome;

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: existing.id,
        changes: {
            reportNumber: {
                from: existing.reportNumber,
                to: existing.reportNumber,
            },
            status: { from: existing.status, to: nextStatus },
        },
    });

    if (promotingFromDraft) {
        await dispatchGhprSubmissionSideEffects({
            reportId: existing.id,
            reportNumber: existing.reportNumber,
            reporterRole: actor.role,
            status: nextStatus,
            assignedPuskesmasId,
            rabiesCenterInstitutionId: nextRcId,
            patientNik: input.patientNik ?? null,
            patientName: input.patientName,
            patientAddress: input.patientAddress ?? null,
            phonePrimary: input.phonePrimary ?? null,
            phoneSecondary: input.phoneSecondary ?? null,
            kelurahan: input.kelurahan ?? null,
            kecamatan: input.kecamatan ?? null,
            kota: input.kota ?? null,
            animalType: input.animalType,
            animalOwnership: input.animalOwnership,
            exposureCategory: input.exposureCategory,
            isHighRiskWound: input.isHighRiskWound,
            treatmentDate,
            incidentAt,
            varGiven: input.varGiven,
            varActionType: input.varActionType ?? null,
            varRegimen: input.varGiven ? input.varRegimen : 'NONE',
            sarGiven: input.sarGiven,
            sourceFacilityName: resolvedSource.sourceFacilityName,
            observationResult: existing.observationResult,
            observationTargetEndDate:
                existing.observationTargetEndDate ??
                new Date(incidentAt.getTime() + 14 * 24 * 3600 * 1000),
            doses: syncedDoses,
        });
    }

    return {
        ok: true,
        id: existing.id,
        reportNumber: existing.reportNumber,
        stockNote: stockNote || undefined,
    };
}

export async function submitDraftGhprReport(
    actor: Actor,
    id: string,
): Promise<GhprMutationResult> {
    if (!isValidUuid(id))
        return { ok: false, error: 'ID laporan tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, id))
        .limit(1);
    if (!report) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    if (
        !canEditOrDeleteGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            status: report.status,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengirim laporan GHPR ini.',
        };
    }

    if (report.status !== 'DRAFT') {
        return {
            ok: false,
            error: 'Hanya laporan berstatus Draf yang dapat dikirim ulang.',
        };
    }

    const patientName = decryptPiiSafe(report.patientNameEncrypted);
    const patientAddress = decryptPiiSafe(report.patientAddressEncrypted);
    const phonePrimary = decryptPiiSafe(report.phonePrimaryEncrypted);
    if (!phonePrimary || !patientAddress || !report.kelurahan) {
        return {
            ok: false,
            error: 'Lengkapi No. HP Utama, Alamat Domisili, dan Kelurahan melalui halaman Edit sebelum mengirim laporan.',
        };
    }

    const crossBorder = await isCityCrossBorder(report.kota);
    let assignedPuskesmasId: string | null = null;
    let assignedToId: string | null = null;
    let status: GhprReportStatus = 'SUBMITTED';

    if (crossBorder) {
        status = 'CROSS_BORDER_PENDING';
    } else if (report.kelurahan) {
        const pkm = await findPuskesmasByKelurahan(report.kelurahan);
        if (pkm) {
            assignedPuskesmasId = pkm.id;
            status = 'ASSIGNED';
            const [officer] = await db
                .select({ id: users.id })
                .from(users)
                .where(
                    and(
                        eq(users.institutionId, pkm.id),
                        eq(users.isActive, true),
                        eq(users.status, 'APPROVED'),
                        eq(users.role, 'PUSKESMAS'),
                    ),
                )
                .orderBy(asc(users.id))
                .limit(1);
            assignedToId = officer?.id ?? null;
        }
    }

    const nextRcId =
        report.rabiesCenterInstitutionId ?? assignedPuskesmasId ?? null;

    let submitOutcome: {
        doses: Array<{
            id: string;
            dayLabel: string;
            status: GhprDoseStatus;
            scheduledDate: Date | null;
        }>;
        stockNote: string;
    };

    try {
        submitOutcome = await db.transaction(async (tx) => {
            await tx
                .update(ghprReports)
                .set({
                    status,
                    assignedPuskesmasId,
                    assignedToId,
                    assignedAt: assignedPuskesmasId ? new Date() : null,
                    rabiesCenterInstitutionId: nextRcId,
                    crossBorderTargetCity: crossBorder
                        ? (report.kota ?? null)
                        : null,
                    updatedById: actor.userId,
                })
                .where(eq(ghprReports.id, report.id));

            const doses = await tx
                .select({
                    id: ghprVarDoses.id,
                    dayLabel: ghprVarDoses.dayLabel,
                    doseCount: ghprVarDoses.doseCount,
                    status: ghprVarDoses.status,
                    scheduledDate: ghprVarDoses.scheduledDate,
                    administeredInstitutionId:
                        ghprVarDoses.administeredInstitutionId,
                    administeredFacilityName:
                        ghprVarDoses.administeredFacilityName,
                    stockSourceInstitutionId:
                        ghprVarDoses.stockSourceInstitutionId,
                    stockDeductedQty: ghprVarDoses.stockDeductedQty,
                    batchNumber: ghprVarDoses.batchNumber,
                })
                .from(ghprVarDoses)
                .where(eq(ghprVarDoses.ghprReportId, report.id));

            let stockNote = '';
            for (const d of doses) {
                if (
                    d.status === 'COMPLETED' &&
                    d.stockDeductedQty === 0 &&
                    d.administeredInstitutionId
                ) {
                    const ded = await deductVarStockForDoseStrict(tx, {
                        actorUserId: actor.userId,
                        reportId: report.id,
                        reportNumber: report.reportNumber,
                        doseId: d.id,
                        dayLabel: d.dayLabel,
                        neededQty: d.doseCount,
                        administeredInstitutionId: d.administeredInstitutionId,
                        administeredFacilityName: d.administeredFacilityName,
                        stockSourceInstitutionId: d.stockSourceInstitutionId,
                        rabiesCenterInstitutionId: nextRcId,
                        preferredBatchNumber: d.batchNumber,
                    });
                    if (ded.stockNote) stockNote = ded.stockNote;
                }
            }

            await tx.insert(entityHistory).values({
                entityType: 'GHPR_REPORT',
                entityId: report.id,
                eventType: 'STATUS_CHANGE',
                description: `Draf laporan GHPR ${report.reportNumber} resmi dikirim ke surveilans.`,
                performedById: actor.userId,
                previousValue: 'DRAFT',
                newValue: status,
                category: 'STATUS',
            });

            return {
                doses: doses.map((d) => ({
                    id: d.id,
                    dayLabel: d.dayLabel,
                    status: d.status,
                    scheduledDate: d.scheduledDate,
                })),
                stockNote,
            };
        });
    } catch (err) {
        if (err instanceof InsufficientVarStockError) {
            return { ok: false, error: err.message };
        }
        throw err;
    }

    const { doses, stockNote: submitStockNote } = submitOutcome;

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        changes: {
            status: { from: 'DRAFT', to: status },
        },
    });

    await dispatchGhprSubmissionSideEffects({
        reportId: report.id,
        reportNumber: report.reportNumber,
        reporterRole: actor.role,
        status,
        assignedPuskesmasId,
        rabiesCenterInstitutionId: nextRcId,
        patientNik: decryptPiiSafe(report.patientNikEncrypted) || null,
        patientName,
        patientAddress,
        phonePrimary,
        phoneSecondary: decryptPiiSafe(report.phoneSecondaryEncrypted) || null,
        kelurahan: report.kelurahan,
        kecamatan: report.kecamatan,
        kota: report.kota,
        animalType: report.animalType,
        animalOwnership: report.animalOwnership,
        exposureCategory: report.exposureCategory,
        isHighRiskWound: report.isHighRiskWound,
        treatmentDate: report.treatmentDate,
        incidentAt: report.incidentAt,
        varGiven: report.varGiven,
        varActionType: report.varActionType,
        varRegimen: report.varRegimen,
        sarGiven: report.sarGiven,
        sourceFacilityName: report.sourceFacilityName ?? 'Fasilitas Kesehatan',
        observationResult: report.observationResult,
        observationTargetEndDate:
            report.observationTargetEndDate ??
            new Date(report.incidentAt.getTime() + 14 * 24 * 3600 * 1000),
        doses,
    });

    return {
        ok: true,
        id: report.id,
        reportNumber: report.reportNumber,
        stockNote: submitStockNote || undefined,
    };
}

export async function deleteGhprReport(
    actor: Actor,
    id: string,
): Promise<GhprMutationResult> {
    if (!isValidUuid(id))
        return { ok: false, error: 'ID laporan tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select({
            id: ghprReports.id,
            reportNumber: ghprReports.reportNumber,
            institutionId: ghprReports.institutionId,
            status: ghprReports.status,
        })
        .from(ghprReports)
        .where(eq(ghprReports.id, id))
        .limit(1);

    if (!report) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    if (
        !canEditOrDeleteGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            status: report.status,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang menghapus laporan GHPR pada tahap ini.',
        };
    }

    await db.transaction(async (tx) => {
        await refundVarStockForReport(tx, {
            actorUserId: actor.userId,
            reportId: report.id,
            reportNumber: report.reportNumber,
            reason: 'Pengembalian otomatis — laporan GHPR dihapus',
        });
        await tx.delete(ghprReports).where(eq(ghprReports.id, report.id));
    });

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        changes: {
            reportNumber: { from: report.reportNumber, to: null },
            status: { from: report.status, to: null },
        },
    });

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export type GhprWilayahFilter = 'dalam' | 'luar' | 'semua';

export type GhprListFilters = {
    tab?:
        | 'semua'
        | 'tindakan'
        | 'lintas_wilayah'
        | 'pemantauan_belum'
        | 'pemantauan_selesai'
        | 'pemantauan_alert';
    wilayah?: GhprWilayahFilter;
    excludeDrafts?: boolean;
    observationResult?: GhprObservationResult;
    status?: GhprReportStatus;
    exposureCategory?: GhprExposureCategory;
    animalType?: GhprAnimalType;
    search?: string;
    page?: number;
    perPage?: number;
};

export function ghprWilayahScopeSql(wilayah?: GhprWilayahFilter): SQL | null {
    if (wilayah === 'dalam') {
        return sql`(${ghprReports.assignedPuskesmasId} is not null and (${ghprReports.crossBorderTargetCity} is null or btrim(${ghprReports.crossBorderTargetCity}) = ''))`;
    }
    if (wilayah === 'luar') {
        return sql`(${ghprReports.assignedPuskesmasId} is null or (${ghprReports.crossBorderTargetCity} is not null and btrim(${ghprReports.crossBorderTargetCity}) <> ''))`;
    }
    return null;
}

export async function listGhprReports(
    actor: Actor,
    filters: GhprListFilters = {},
): Promise<{
    rows: GhprListRow[];
    total: number;
    page: number;
    perPage: number;
}> {
    await ensureDatabaseSchema();
    const db = getDb();
    const page = Math.max(1, filters.page ?? 1);
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));

    const conditions: SQL[] = [];
    const scope = ghprTenantScopeSql(actor);
    if (scope) conditions.push(scope);

    if (filters.excludeDrafts || isDkpppOnlyActor(actor)) {
        conditions.push(sql`${ghprReports.status} <> 'DRAFT'`);
    }

    const wilayahSql = ghprWilayahScopeSql(filters.wilayah);
    if (wilayahSql) conditions.push(wilayahSql);

    if (filters.tab === 'tindakan') {
        const statuses = GHPR_NEED_ACTION_STATUSES[actor.role] ?? [
            'ASSIGNED',
            'SUBMITTED',
        ];
        conditions.push(inArray(ghprReports.status, [...statuses]));
    } else if (filters.tab === 'lintas_wilayah') {
        conditions.push(
            inArray(ghprReports.status, [
                'CROSS_BORDER_PENDING',
                'PUSKESMAS_REJECTED',
                'SUBMITTED',
            ]),
        );
    } else if (filters.tab === 'pemantauan_belum') {
        conditions.push(
            inArray(ghprReports.observationResult, [
                'NOT_STARTED',
                'OBSERVING',
            ]),
        );
    } else if (filters.tab === 'pemantauan_selesai') {
        conditions.push(
            inArray(ghprReports.observationResult, [
                ...GHPR_COMPLETED_OBSERVATION_RESULTS,
            ]),
        );
    } else if (filters.tab === 'pemantauan_alert') {
        conditions.push(
            sql`(${ghprReports.observationResult} in ('RABIES_SYMPTOMS', 'DIED') or ${ghprReports.labSpecimenResult} = 'POSITIVE')`,
        );
    }

    if (filters.observationResult) {
        conditions.push(
            eq(ghprReports.observationResult, filters.observationResult),
        );
    }
    if (filters.status) {
        conditions.push(eq(ghprReports.status, filters.status));
    }
    if (filters.exposureCategory) {
        conditions.push(
            eq(ghprReports.exposureCategory, filters.exposureCategory),
        );
    }
    if (filters.animalType) {
        conditions.push(eq(ghprReports.animalType, filters.animalType));
    }
    if (filters.search?.trim()) {
        const q = `%${escapeLike(filters.search.trim())}%`;
        conditions.push(
            sql`(${ghprReports.reportNumber} ilike ${q}
                or ${ghprReports.medicalRecordNumber} ilike ${q}
                or ${ghprReports.kelurahan} ilike ${q}
                or ${ghprReports.kecamatan} ilike ${q})`,
        );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const assignedInst = alias(institutions, 'ghpr_assigned_inst');
    const rcInst = alias(institutions, 'ghpr_rc_inst');

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                id: ghprReports.id,
                reportNumber: ghprReports.reportNumber,
                medicalRecordNumber: ghprReports.medicalRecordNumber,
                patientNameEncrypted: ghprReports.patientNameEncrypted,
                patientAge: ghprReports.patientAge,
                patientGender: ghprReports.patientGender,
                kelurahan: ghprReports.kelurahan,
                kecamatan: ghprReports.kecamatan,
                kota: ghprReports.kota,
                incidentKelurahan: ghprReports.incidentKelurahan,
                incidentKecamatan: ghprReports.incidentKecamatan,
                incidentKota: ghprReports.incidentKota,
                crossBorderTargetCity: ghprReports.crossBorderTargetCity,
                treatmentDate: ghprReports.treatmentDate,
                incidentAt: ghprReports.incidentAt,
                animalType: ghprReports.animalType,
                animalOwnership: ghprReports.animalOwnership,
                exposureCategory: ghprReports.exposureCategory,
                isHighRiskWound: ghprReports.isHighRiskWound,
                varGiven: ghprReports.varGiven,
                varRegimen: ghprReports.varRegimen,
                sarGiven: ghprReports.sarGiven,
                observationResult: ghprReports.observationResult,
                observationTargetEndDate: ghprReports.observationTargetEndDate,
                observationNotes: ghprReports.observationNotes,
                disnakOfficerName: ghprReports.disnakOfficerName,
                labSpecimenTested: ghprReports.labSpecimenTested,
                labSpecimenResult: ghprReports.labSpecimenResult,
                animalMonitoringCompletedAt:
                    ghprReports.animalMonitoringCompletedAt,
                patientOutcome: ghprReports.patientOutcome,
                isKlbAlert: ghprReports.isKlbAlert,
                status: ghprReports.status,
                institutionId: ghprReports.institutionId,
                sourceFacilityName: ghprReports.sourceFacilityName,
                assignedPuskesmasName: assignedInst.name,
                rabiesCenterName: rcInst.name,
                createdAt: ghprReports.createdAt,
            })
            .from(ghprReports)
            .leftJoin(
                assignedInst,
                eq(assignedInst.id, ghprReports.assignedPuskesmasId),
            )
            .leftJoin(
                rcInst,
                eq(rcInst.id, ghprReports.rabiesCenterInstitutionId),
            )
            .where(whereClause)
            .orderBy(desc(ghprReports.createdAt))
            .limit(perPage)
            .offset((page - 1) * perPage),
        db.select({ n: count() }).from(ghprReports).where(whereClause),
    ]);

    const ids = rawRows.map((r) => r.id);
    const doseRows =
        ids.length > 0
            ? await db
                  .select({
                      ghprReportId: ghprVarDoses.ghprReportId,
                      status: ghprVarDoses.status,
                  })
                  .from(ghprVarDoses)
                  .where(inArray(ghprVarDoses.ghprReportId, ids))
            : [];

    const doseCountMap = new Map<
        string,
        { completed: number; active: number }
    >();
    for (const d of doseRows) {
        const entry = doseCountMap.get(d.ghprReportId) ?? {
            completed: 0,
            active: 0,
        };
        if (d.status !== 'NOT_REQUIRED') {
            entry.active += 1;
        }
        if (d.status === 'COMPLETED') {
            entry.completed += 1;
        }
        doseCountMap.set(d.ghprReportId, entry);
    }

    const rows: GhprListRow[] = rawRows.map((r) => {
        const dc = doseCountMap.get(r.id) ?? { completed: 0, active: 0 };
        return {
            id: r.id,
            reportNumber: r.reportNumber,
            medicalRecordNumber: r.medicalRecordNumber,
            patientName: decryptPiiSafe(r.patientNameEncrypted) || '-',
            patientAge: r.patientAge,
            patientGender: r.patientGender,
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            kota: r.kota,
            incidentKelurahan: r.incidentKelurahan,
            incidentKecamatan: r.incidentKecamatan,
            incidentKota: r.incidentKota,
            crossBorderTargetCity: r.crossBorderTargetCity,
            treatmentDate: r.treatmentDate,
            incidentAt: r.incidentAt,
            animalType: r.animalType,
            animalOwnership: r.animalOwnership,
            exposureCategory: r.exposureCategory,
            isHighRiskWound: r.isHighRiskWound,
            varGiven: r.varGiven,
            varRegimen: r.varRegimen,
            sarGiven: r.sarGiven,
            observationResult: r.observationResult,
            observationTargetEndDate: r.observationTargetEndDate,
            observationNotes: r.observationNotes,
            disnakOfficerName: r.disnakOfficerName,
            labSpecimenTested: r.labSpecimenTested,
            labSpecimenResult: r.labSpecimenResult,
            animalMonitoringCompletedAt: r.animalMonitoringCompletedAt,
            patientOutcome: r.patientOutcome,
            isKlbAlert: r.isKlbAlert,
            status: r.status,
            institutionId: r.institutionId,
            sourceFacilityName: r.sourceFacilityName,
            assignedPuskesmasName: r.assignedPuskesmasName,
            rabiesCenterName: r.rabiesCenterName,
            dosesCompleted: dc.completed,
            dosesTotalActive: dc.active,
            createdAt: r.createdAt,
        };
    });

    return {
        rows,
        total: Number(totalRow?.n ?? 0),
        page,
        perPage,
    };
}

export async function getGhprStats(
    actor: Actor,
    opts?: { wilayah?: GhprWilayahFilter; excludeDrafts?: boolean },
) {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const scope = ghprTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    if (opts?.excludeDrafts || isDkpppOnlyActor(actor)) {
        conditions.push(sql`${ghprReports.status} <> 'DRAFT'`);
    }
    const wilayahSql = ghprWilayahScopeSql(opts?.wilayah);
    if (wilayahSql) conditions.push(wilayahSql);
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const actionStatuses = GHPR_NEED_ACTION_STATUSES[actor.role] ?? [
        'ASSIGNED',
        'SUBMITTED',
    ];

    const [row] = await db
        .select({
            total: count(),
            needAction:
                sql<number>`count(*) filter (where ${ghprReports.status} in (${sql.join(
                    actionStatuses.map((s) => sql`${s}`),
                    sql`, `,
                )}))`.mapWith(Number),
            observing14d:
                sql<number>`count(*) filter (where ${ghprReports.observationResult} = 'OBSERVING')`.mapWith(
                    Number,
                ),
            animalPending:
                sql<number>`count(*) filter (where ${ghprReports.observationResult} in ('NOT_STARTED', 'OBSERVING'))`.mapWith(
                    Number,
                ),
            animalCompleted:
                sql<number>`count(*) filter (where ${ghprReports.observationResult} in ('HEALTHY_14D', 'RABIES_SYMPTOMS', 'DIED', 'ESCAPED_LOST'))`.mapWith(
                    Number,
                ),
            animalAlert:
                sql<number>`count(*) filter (where ${ghprReports.observationResult} in ('RABIES_SYMPTOMS', 'DIED') or ${ghprReports.labSpecimenResult} = 'POSITIVE')`.mapWith(
                    Number,
                ),
            highRiskOrKat3:
                sql<number>`count(*) filter (where ${ghprReports.exposureCategory} = 'KATEGORI_3' or ${ghprReports.isHighRiskWound} = true)`.mapWith(
                    Number,
                ),
            klbAlertCount:
                sql<number>`count(*) filter (where ${ghprReports.isKlbAlert} = true)`.mapWith(
                    Number,
                ),
            crossBorderOrRejected:
                sql<number>`count(*) filter (where ${ghprReports.status} in ('CROSS_BORDER_PENDING', 'PUSKESMAS_REJECTED', 'SUBMITTED'))`.mapWith(
                    Number,
                ),
        })
        .from(ghprReports)
        .where(whereClause);

    return {
        total: Number(row?.total ?? 0),
        needAction: Number(row?.needAction ?? 0),
        observing14d: Number(row?.observing14d ?? 0),
        animalPending: Number(row?.animalPending ?? 0),
        animalCompleted: Number(row?.animalCompleted ?? 0),
        animalAlert: Number(row?.animalAlert ?? 0),
        highRiskOrKat3: Number(row?.highRiskOrKat3 ?? 0),
        klbAlertCount: Number(row?.klbAlertCount ?? 0),
        crossBorderOrRejected: Number(row?.crossBorderOrRejected ?? 0),
    };
}

export async function getGhprReportDetail(
    actor: Actor,
    id: string,
): Promise<GhprReportDetail | null> {
    if (!isValidUuid(id)) return null;
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [eq(ghprReports.id, id)];
    const scope = ghprTenantScopeSql(actor);
    if (scope) conditions.push(scope);
    if (isDkpppOnlyActor(actor)) {
        conditions.push(sql`${ghprReports.status} <> 'DRAFT'`);
    }
    const where = and(...conditions);

    const reporterInst = alias(institutions, 'ghpr_det_inst');
    const assignedInst = alias(institutions, 'ghpr_det_pkm');
    const rcInst = alias(institutions, 'ghpr_det_rc');
    const animalMonitorUser = alias(users, 'ghpr_det_animal_monitor_user');

    const [row] = await db
        .select({
            r: ghprReports,
            instName: reporterInst.name,
            instCity: reporterInst.city,
            instAddress: reporterInst.address,
            instPhone: reporterInst.phoneNumber,
            pkmName: assignedInst.name,
            rcName: rcInst.name,
            animalMonitorName: animalMonitorUser.name,
        })
        .from(ghprReports)
        .leftJoin(reporterInst, eq(reporterInst.id, ghprReports.institutionId))
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, ghprReports.assignedPuskesmasId),
        )
        .leftJoin(rcInst, eq(rcInst.id, ghprReports.rabiesCenterInstitutionId))
        .leftJoin(
            animalMonitorUser,
            eq(animalMonitorUser.id, ghprReports.animalMonitoringCompletedById),
        )
        .where(where)
        .limit(1);

    if (!row) return null;

    const [doses, historyRows, auditRows] = await Promise.all([
        db
            .select()
            .from(ghprVarDoses)
            .where(eq(ghprVarDoses.ghprReportId, id))
            .orderBy(asc(ghprVarDoses.dayNumber)),
        db
            .select({
                id: entityHistory.id,
                eventType: entityHistory.eventType,
                description: entityHistory.description,
                performedByName: users.name,
                actorRole: users.role,
                createdAt: entityHistory.createdAt,
            })
            .from(entityHistory)
            .leftJoin(users, eq(users.id, entityHistory.performedById))
            .where(
                and(
                    eq(entityHistory.entityType, 'GHPR_REPORT'),
                    eq(entityHistory.entityId, id),
                ),
            )
            .orderBy(desc(entityHistory.createdAt))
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
                    eq(auditLogs.entityType, 'GHPR_REPORT'),
                    eq(auditLogs.entityId, id),
                ),
            )
            .orderBy(desc(auditLogs.createdAt))
            .limit(60),
    ]);

    const r = row.r;
    return {
        id: r.id,
        reportNumber: r.reportNumber,
        medicalRecordNumber: r.medicalRecordNumber,
        patientName: decryptPiiSafe(r.patientNameEncrypted) || '-',
        patientNik: r.patientNikEncrypted
            ? decryptPiiSafe(r.patientNikEncrypted) || null
            : null,
        patientBirthPlace: r.patientBirthPlace,
        patientBirthDate: r.patientBirthDate,
        patientAge: r.patientAge,
        patientGender: r.patientGender,
        patientOccupation: r.patientOccupation,
        phonePrimary: decryptPiiSafe(r.phonePrimaryEncrypted),
        phoneSecondary: decryptPiiSafe(r.phoneSecondaryEncrypted),
        patientAddress: decryptPiiSafe(r.patientAddressEncrypted) || '-',
        incidentAddress: r.incidentAddressEncrypted
            ? decryptPiiSafe(r.incidentAddressEncrypted) || null
            : null,
        incidentSameAsDomicile: r.incidentSameAsDomicile,
        provinsi: r.provinsi,
        kota: r.kota,
        kecamatan: r.kecamatan,
        kelurahan: r.kelurahan,
        rt: r.rt,
        rw: r.rw,
        latitude: r.latitude,
        longitude: r.longitude,
        incidentKelurahan: r.incidentKelurahan,
        incidentKecamatan: r.incidentKecamatan,
        incidentKota: r.incidentKota,
        treatmentDate: r.treatmentDate,
        incidentAt: r.incidentAt,
        chronology: r.chronology,
        hasProvocation: r.hasProvocation,
        animalType: r.animalType,
        animalTypeOther: r.animalTypeOther,
        animalOwnership: r.animalOwnership,
        animalConditionAtIncident: r.animalConditionAtIncident,
        animalVaccinatedLastYear: r.animalVaccinatedLastYear,
        exposureCategory: r.exposureCategory,
        isHighRiskWound: r.isHighRiskWound,
        woundBodyAreas: r.woundBodyAreas,
        woundAreaSpecific: r.woundAreaSpecific,
        woundType: r.woundType,
        deferralAnimalHealthyOwned: r.deferralAnimalHealthyOwned,
        deferralObservable14d: r.deferralObservable14d,
        prepStatus: r.prepStatus,
        pepStatus: r.pepStatus,
        previousExposureInterval: r.previousExposureInterval,
        woundWashTiming: r.woundWashTiming,
        woundWashWithSoap15m: r.woundWashWithSoap15m,
        woundAntisepticGiven: r.woundAntisepticGiven,
        varGiven: r.varGiven,
        varActionType: r.varActionType,
        varInitialDay: r.varInitialDay,
        varRegimen: r.varRegimen,
        varRoute: r.varRoute,
        sarGiven: r.sarGiven,
        sarType: r.sarType,
        sarDate: r.sarDate,
        sarDose: r.sarDose,
        sarSkinTestResult: r.sarSkinTestResult,
        observationStartDate: r.observationStartDate,
        observationTargetEndDate: r.observationTargetEndDate,
        observationResult: r.observationResult,
        observationNotes: r.observationNotes,
        disnakOfficerName: r.disnakOfficerName,
        animalMonitoringCompletedAt: r.animalMonitoringCompletedAt,
        animalMonitoringCompletedById: r.animalMonitoringCompletedById,
        animalMonitoringCompletedByName: row.animalMonitorName ?? null,
        labSpecimenTested: r.labSpecimenTested,
        labSpecimenResult: r.labSpecimenResult,
        patientOutcome: r.patientOutcome,
        outcomeNotes: r.outcomeNotes,
        isKlbAlert: r.isKlbAlert,
        sourceType: r.sourceType,
        sourceInstitutionId: r.sourceInstitutionId,
        sourceFacilityName: r.sourceFacilityName,
        institutionId: r.institutionId,
        institutionName: row.instName,
        institutionCity: row.instCity,
        institutionAddress: row.instAddress,
        institutionPhone: row.instPhone,
        assignedPuskesmasId: r.assignedPuskesmasId,
        assignedPuskesmasName: row.pkmName,
        rabiesCenterInstitutionId: r.rabiesCenterInstitutionId,
        rabiesCenterName: row.rcName,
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
        doses: doses.map((d) => ({
            id: d.id,
            ghprReportId: d.ghprReportId,
            dayLabel: d.dayLabel as GhprDoseDayLabel,
            dayNumber: d.dayNumber,
            doseType: d.doseType,
            doseCount: d.doseCount,
            scheduledDate: d.scheduledDate,
            administeredAt: d.administeredAt,
            status: d.status,
            administeredInstitutionId: d.administeredInstitutionId,
            administeredFacilityName: d.administeredFacilityName,
            administeredByName: d.administeredByName,
            vaccineBrand: d.vaccineBrand,
            batchNumber: d.batchNumber,
            route: d.route,
            notes: d.notes,
            stockSourceInstitutionId: d.stockSourceInstitutionId ?? null,
            stockDeductedQty: d.stockDeductedQty,
        })),
        history: historyRows.map((h) => ({
            id: h.id,
            eventType: h.eventType,
            description: h.description,
            performedByName: h.performedByName,
            createdAt: h.createdAt,
        })),
        handlingHistory: buildGhprHandlingHistory({
            auditRows,
            entityHistoryRows: historyRows.map((h) => ({
                id: h.id,
                eventType: h.eventType,
                description: h.description,
                actorName: h.performedByName,
                actorRole: h.actorRole,
                createdAt: h.createdAt,
            })),
            fallback: {
                reportNumber: r.reportNumber,
                createdAt: r.createdAt,
                acceptedAt: r.acceptedAt,
                animalMonitoringCompletedAt: r.animalMonitoringCompletedAt,
                verifiedAt: r.verifiedAt,
            },
        }),
    };
}

export async function acceptGhprReport(
    actor: Actor,
    reportId: string,
): Promise<GhprMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [row] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, reportId))
        .limit(1);
    if (!row) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    const allowed =
        actor.role === 'ADMIN' ||
        actor.role === 'DINKES' ||
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.assignedPuskesmasId);
    if (!allowed) {
        return {
            ok: false,
            error: 'Anda tidak berwenang menerima penugasan ini.',
        };
    }
    if (row.status !== 'ASSIGNED') {
        return {
            ok: false,
            error: 'Laporan tidak berada pada status Menunggu Respon Puskesmas.',
        };
    }

    const now = new Date();
    const [actorRow] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actor.userId))
        .limit(1);
    const actorDisplayName = actorRow?.name ?? actor.email;
    const accepted = await db.transaction(async (tx) => {
        const updated = await tx
            .update(ghprReports)
            .set({
                status: 'ACCEPTED',
                acceptedAt: now,
                puskesmasReviewedAt: now,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(ghprReports.id, reportId),
                    eq(ghprReports.status, 'ASSIGNED'),
                ),
            )
            .returning({ id: ghprReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'GHPR_REPORT',
            entityId: reportId,
            eventType: 'STATUS_CHANGE',
            description: `Kasus GHPR ${row.reportNumber} diterima oleh ${actorDisplayName}.`,
            performedById: actor.userId,
            previousValue: row.status,
            newValue: 'ACCEPTED',
            category: 'STATUS',
        });

        return true;
    });

    if (!accepted) {
        return {
            ok: false,
            error: 'Kasus ini baru saja ditindaklanjuti petugas lain. Muat ulang halaman.',
        };
    }

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function rejectGhprReport(
    actor: Actor,
    reportId: string,
    reason: string,
    category: 'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER' = 'OUT_OF_AREA',
    revisedDomicile?: RevisedDomicileInput,
): Promise<GhprMutationResult> {
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [row] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, reportId))
        .limit(1);
    if (!row) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    const allowed =
        actor.role === 'ADMIN' ||
        ((actor.role === 'PUSKESMAS' ||
            isPuskesmasZoonosisProfile(
                actor.roleProfiles,
                actor.roleProfile,
            )) &&
            actor.institutionId === row.assignedPuskesmasId);
    if (!allowed) {
        return { ok: false, error: 'Tidak berwenang menolak penugasan ini.' };
    }
    if (row.status !== 'ASSIGNED' && row.status !== 'ACCEPTED') {
        return { ok: false, error: 'Status laporan tidak dapat ditolak lagi.' };
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        revisedResolution = res;
    }

    const isCrossBorderRevision = revisedResolution?.scope === 'LUAR_WILAYAH';
    const nextStatus: GhprReportStatus = isCrossBorderRevision
        ? 'CROSS_BORDER_PENDING'
        : 'PUSKESMAS_REJECTED';
    const effectiveReason = revisedResolution
        ? appendReasonWithRevision(
              reason.trim(),
              revisedResolution.summaryNote,
              500,
          )
        : reason.trim();
    const clearRc =
        isCrossBorderRevision &&
        row.rabiesCenterInstitutionId &&
        row.rabiesCenterInstitutionId === row.assignedPuskesmasId;

    await db
        .update(ghprReports)
        .set({
            status: nextStatus,
            puskesmasReviewedAt: new Date(),
            rejectionReason: effectiveReason,
            rejectionCategory: category,
            rejectedBy: actor.userId,
            updatedById: actor.userId,
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(row.incidentSameAsDomicile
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
                          ? {
                                assignedPuskesmasId: null,
                                assignedToId: null,
                                rabiesCenterInstitutionId: clearRc
                                    ? null
                                    : row.rabiesCenterInstitutionId,
                            }
                          : {}),
                  }
                : {}),
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: revisedResolution ? 'CORRECTION' : 'STATUS_CHANGE',
        description: revisedResolution
            ? `${revisedResolution.summaryNote} · Alasan: ${reason.trim()}`
            : `Kasus GHPR dikembalikan Puskesmas: ${reason.trim()}`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: nextStatus,
        category: 'STATUS',
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        changes: {
            status: { from: row.status, to: nextStatus },
            rejectionCategory: { from: row.rejectionCategory, to: category },
            rejectionReason: { from: row.rejectionReason, to: effectiveReason },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
        {
            title: isCrossBorderRevision
                ? 'Kasus GHPR Dialihkan ke Lintas Wilayah'
                : 'Kasus GHPR Dikembalikan Puskesmas',
            message: `${row.reportNumber} dikembalikan: ${effectiveReason}`,
            type: 'GHPR_REJECTED',
            entityType: 'GHPR_REPORT',
            entityId: reportId,
        },
    );

    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'DINKES',
        ghprReportId: reportId,
        eventKind: 'GHPR_REJECTED',
        message: buildWaGhprMessage({
            eventKind: 'GHPR_REJECTED',
            ghprReportId: reportId,
            reportNumber: row.reportNumber,
            patientName: decryptPiiSafe(row.patientNameEncrypted),
            kelurahan: revisedResolution
                ? revisedResolution.nextDomicile.kelurahan
                : row.kelurahan,
            kecamatan: revisedResolution
                ? revisedResolution.nextDomicile.kecamatan
                : row.kecamatan,
            kota: revisedResolution
                ? revisedResolution.nextDomicile.kota
                : row.kota,
            treatmentDate: row.treatmentDate,
            incidentAt: row.incidentAt,
            note: effectiveReason,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function reassignGhprReport(
    actor: Actor,
    reportId: string,
    puskesmasId: string,
    rabiesCenterInstitutionId?: string,
    revisedDomicile?: RevisedDomicileInput,
): Promise<GhprMutationResult> {
    if (!canVerifyGhprReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId) || !isValidUuid(puskesmasId)) {
        return { ok: false, error: 'ID tidak valid.' };
    }
    await ensureDatabaseSchema();
    const db = getDb();

    const [[row], [pkm]] = await Promise.all([
        db
            .select()
            .from(ghprReports)
            .where(eq(ghprReports.id, reportId))
            .limit(1),
        db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, puskesmasId),
                    eq(institutions.type, 'PUSKESMAS'),
                ),
            )
            .limit(1),
    ]);

    if (!row || !pkm) {
        return {
            ok: false,
            error: 'Laporan atau Puskesmas tujuan tidak ditemukan.',
        };
    }

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.scope !== 'DALAM_KOTA') {
            return {
                ok: false,
                error: 'Alamat revisian untuk disposisi Puskesmas harus bertipe Dalam Kota.',
            };
        }
        revisedResolution = res;
    }

    const hasExplicitDistinctRc =
        Boolean(row.rabiesCenterInstitutionId) &&
        row.rabiesCenterInstitutionId !== row.assignedPuskesmasId;
    const nextRcId =
        rabiesCenterInstitutionId ??
        (hasExplicitDistinctRc ? row.rabiesCenterInstitutionId : pkm.id);

    await db
        .update(ghprReports)
        .set({
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(row.incidentSameAsDomicile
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
            assignedPuskesmasId: pkm.id,
            rabiesCenterInstitutionId: nextRcId,
            status: 'ASSIGNED',
            assignedAt: new Date(),
            puskesmasReviewedAt: null,
            rejectionReason: null,
            rejectionCategory: null,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: revisedResolution ? 'CORRECTION' : 'ASSIGNMENT',
        description: revisedResolution
            ? `${revisedResolution.summaryNote} · Didisposisikan ulang ke ${pkm.name}.`
            : `Didisposisikan ulang ke ${pkm.name}.`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ASSIGNED',
        category: 'ADMINISTRATION',
    });

    await insertNotifications(
        { kind: 'INSTITUTION', institutionId: pkm.id, program: 'GHPR' },
        {
            title: 'Disposisi Kasus GHPR',
            message: `Kasus GHPR ${row.reportNumber} ditugaskan ke ${pkm.name}.`,
            type: 'GHPR_ASSIGNMENT',
            entityType: 'GHPR_REPORT',
            entityId: reportId,
        },
    );

    await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'PUSKESMAS',
        institutionId: pkm.id,
        ghprReportId: reportId,
        eventKind: 'GHPR_ASSIGNMENT',
        message: buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: reportId,
            reportNumber: row.reportNumber,
            patientName: decryptPiiSafe(row.patientNameEncrypted),
            patientAddress: revisedResolution
                ? revisedResolution.nextDomicile.patientAddress
                : decryptPiiSafe(row.patientAddressEncrypted),
            kelurahan: revisedResolution
                ? revisedResolution.nextDomicile.kelurahan
                : row.kelurahan,
            kecamatan: revisedResolution
                ? revisedResolution.nextDomicile.kecamatan
                : row.kecamatan,
            kota: revisedResolution
                ? revisedResolution.nextDomicile.kota
                : row.kota,
            treatmentDate: row.treatmentDate,
            incidentAt: row.incidentAt,
            sourceFacilityName: row.sourceFacilityName,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function updateGhprRabiesCenter(
    actor: Actor,
    reportId: string,
    rabiesCenterInstitutionId?: string | null,
    notes?: string,
): Promise<GhprMutationResult> {
    if (!isValidUuid(reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const requestedRcId = rabiesCenterInstitutionId?.trim() || null;
    if (requestedRcId && !isValidUuid(requestedRcId)) {
        return { ok: false, error: 'ID Rabies Center tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [[row], [actorRow]] = await Promise.all([
        db
            .select()
            .from(ghprReports)
            .where(eq(ghprReports.id, reportId))
            .limit(1),
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
    ]);
    if (!row) {
        return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };
    }

    if (
        !canReferGhprRabiesCenter({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: row.institutionId,
            assignedPuskesmasId: row.assignedPuskesmasId,
            rabiesCenterInstitutionId: row.rabiesCenterInstitutionId,
            status: row.status,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mengalihkan rujukan Rabies Center untuk kasus ini.',
        };
    }

    const actorDisplayName = actorRow?.name ?? actor.email;
    const trimmedNotes = notes?.trim() || '';

    let targetName = 'Puskesmas Domisili';
    let targetInstType: string | null = null;
    let nextRcId: string | null = row.assignedPuskesmasId ?? null;

    if (requestedRcId) {
        const [inst] = await db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                isActive: institutions.isActive,
            })
            .from(institutions)
            .where(eq(institutions.id, requestedRcId))
            .limit(1);
        if (!inst?.isActive) {
            return {
                ok: false,
                error: 'Fasilitas Rabies Center tujuan tidak ditemukan atau nonaktif.',
            };
        }
        nextRcId = inst.id;
        targetName = inst.name;
        targetInstType = inst.type;
    } else if (row.assignedPuskesmasId) {
        const [pkm] = await db
            .select({ name: institutions.name, type: institutions.type })
            .from(institutions)
            .where(eq(institutions.id, row.assignedPuskesmasId))
            .limit(1);
        if (pkm) {
            targetName = `${pkm.name} (Puskesmas Domisili)`;
            targetInstType = pkm.type;
        }
    }

    await db
        .update(ghprReports)
        .set({
            rabiesCenterInstitutionId: nextRcId,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: 'ASSIGNMENT',
        description: `Rujukan Rabies Center / VAR lanjutan dialihkan ke ${targetName} oleh ${actorDisplayName}${trimmedNotes ? ` (${trimmedNotes})` : ''}.`,
        performedById: actor.userId,
        previousValue: row.rabiesCenterInstitutionId ?? '-',
        newValue: nextRcId ?? '-',
        category: 'ADMINISTRATION',
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        changes: {
            rabiesCenterInstitutionId: {
                from: row.rabiesCenterInstitutionId,
                to: nextRcId,
            },
        },
    });

    if (
        nextRcId &&
        nextRcId !== row.rabiesCenterInstitutionId &&
        nextRcId !== actor.institutionId
    ) {
        const rcRole =
            targetInstType === 'RUMAH_SAKIT' ? 'RUMAH_SAKIT' : 'PUSKESMAS';
        await insertNotifications(
            { kind: 'INSTITUTION', institutionId: nextRcId, program: 'GHPR' },
            {
                title: 'Rujukan VAR Lanjutan GHPR',
                message: `Pasien GHPR ${row.reportNumber} dirujuk untuk jadwal VAR lanjutan di faskes Anda${trimmedNotes ? ` (${trimmedNotes})` : ''}.`,
                type: 'GHPR_RC_REFERRAL',
                entityType: 'GHPR_REPORT',
                entityId: reportId,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: rcRole,
            institutionId: nextRcId,
            ghprReportId: reportId,
            eventKind: 'GHPR_RC_REFERRAL',
            message: buildWaGhprMessage({
                eventKind: 'GHPR_RC_REFERRAL',
                ghprReportId: reportId,
                reportNumber: row.reportNumber,
                patientName: decryptPiiSafe(row.patientNameEncrypted),
                patientNik: decryptPiiSafe(row.patientNikEncrypted),
                patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
                patientPhonePrimary: decryptPiiSafe(row.phonePrimaryEncrypted),
                patientPhoneSecondary: decryptPiiSafe(
                    row.phoneSecondaryEncrypted,
                ),
                kelurahan: row.kelurahan,
                kecamatan: row.kecamatan,
                kota: row.kota,
                animalInfo: `${GHPR_ANIMAL_LABEL[row.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[row.animalOwnership]})`,
                exposureCategoryLabel: formatGhprExposureLabel(
                    row.exposureCategory,
                    row.isHighRiskWound,
                ),
                treatmentDate: row.treatmentDate,
                incidentAt: row.incidentAt,
                sourceFacilityName: row.sourceFacilityName,
                statusOrSla: 'Rujukan VAR lanjutan dialihkan ke faskes Anda',
                note: trimmedNotes || undefined,
                includeReplyInstructions: false,
            }),
        });
    }

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function disposeCrossBorderGhpr(
    actor: Actor,
    reportId: string,
    notes: string,
    targetCity?: string,
    revisedDomicile?: RevisedDomicileInput,
): Promise<GhprMutationResult> {
    if (!canVerifyGhprReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [row] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, reportId))
        .limit(1);
    if (!row) return { ok: false, error: 'Laporan tidak ditemukan.' };

    let revisedResolution: Extract<
        Awaited<ReturnType<typeof resolveRevisedDomicileMutation>>,
        { ok: true }
    > | null = null;
    if (revisedDomicile) {
        const res = await resolveRevisedDomicileMutation(revisedDomicile, {
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            provinsi: row.provinsi,
            rt: row.rt,
            rw: row.rw,
        });
        if (!res.ok) return { ok: false, error: res.error };
        if (res.scope !== 'LUAR_WILAYAH') {
            return {
                ok: false,
                error: 'Alamat revisian disposisi lintas wilayah harus bertipe Luar Wilayah.',
            };
        }
        revisedResolution = res;
    }

    const clearRc =
        row.rabiesCenterInstitutionId &&
        row.rabiesCenterInstitutionId === row.assignedPuskesmasId;
    const effectiveCity =
        revisedResolution?.nextDomicile.kota ||
        targetCity?.trim() ||
        row.crossBorderTargetCity;
    const effectiveNotes = revisedResolution
        ? appendReasonWithRevision(
              notes.trim(),
              revisedResolution.summaryNote,
              500,
          )
        : notes.trim();

    await db
        .update(ghprReports)
        .set({
            status: 'ARCHIVED_CROSS_BORDER',
            assignedPuskesmasId: null,
            assignedToId: null,
            rabiesCenterInstitutionId: clearRc
                ? null
                : row.rabiesCenterInstitutionId,
            ...(revisedResolution
                ? {
                      ...revisedResolution.domicileColumns,
                      ...(row.incidentSameAsDomicile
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
            crossBorderNotes: effectiveNotes,
            crossBorderTargetCity: effectiveCity,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: revisedResolution ? 'CORRECTION' : 'STATUS_CHANGE',
        description: revisedResolution
            ? `${revisedResolution.summaryNote} · Diteruskan ke Dinkes daerah tujuan: ${notes.trim()}`
            : `Kasus lintas wilayah diteruskan ke Dinkes daerah tujuan: ${notes.trim()}`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ARCHIVED_CROSS_BORDER',
        category: 'ADMINISTRATION',
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        changes: {
            status: { from: row.status, to: 'ARCHIVED_CROSS_BORDER' },
            crossBorderTargetCity: {
                from: row.crossBorderTargetCity,
                to: effectiveCity,
            },
            ...(revisedResolution ? revisedResolution.auditChanges : {}),
        },
    });

    let crossBorderReferral: CrossBorderDispatchSummary | null = null;
    try {
        crossBorderReferral = await triggerAutoCrossBorderReferral(actor, {
            program: 'GHPR',
            reportId,
            reportNumber: row.reportNumber,
            targetCity: effectiveCity,
            dispositionNotes: effectiveNotes,
        });
    } catch (err) {
        console.error(
            '[disposeCrossBorderGhpr] auto referral dispatch failed:',
            err,
        );
    }

    return {
        ok: true,
        id: reportId,
        reportNumber: row.reportNumber,
        crossBorderReferral,
    };
}

export async function initiateGhprVarSchedule(
    actor: Actor,
    input: {
        reportId: string;
        varActionType: 'VAR' | 'BOOSTER';
        varRegimen: GhprVarRegimen;
        day0Date: string;
        route: 'IM' | 'ID';
    },
): Promise<GhprMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    if (input.varRegimen === 'NONE') {
        return { ok: false, error: 'Pilih regimen VAR yang valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [[report], existingDoses, [actorRow]] = await Promise.all([
        db
            .select()
            .from(ghprReports)
            .where(eq(ghprReports.id, input.reportId))
            .limit(1),
        db
            .select({
                id: ghprVarDoses.id,
                status: ghprVarDoses.status,
            })
            .from(ghprVarDoses)
            .where(eq(ghprVarDoses.ghprReportId, input.reportId)),
        db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
    ]);

    if (!report) {
        return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };
    }

    if (
        !canRecordGhprDose({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            assignedPuskesmasId: report.assignedPuskesmasId,
            rabiesCenterInstitutionId: report.rabiesCenterInstitutionId,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang memulai jadwal VAR untuk kasus ini.',
        };
    }

    if (
        report.status === 'DRAFT' ||
        report.status === 'CLOSED' ||
        report.status === 'ARCHIVED_CROSS_BORDER'
    ) {
        return {
            ok: false,
            error: 'Jadwal VAR tidak dapat dimulai pada status laporan saat ini.',
        };
    }

    if (
        existingDoses.some(
            (d) => d.status === 'SCHEDULED' || d.status === 'COMPLETED',
        )
    ) {
        return {
            ok: false,
            error: 'Jadwal VAR sudah aktif untuk kasus ini.',
        };
    }

    const day0Date = new Date(input.day0Date);
    if (Number.isNaN(day0Date.getTime())) {
        return { ok: false, error: 'Tanggal mulai H-0 tidak valid.' };
    }

    const slots = generateVarScheduleSlots(
        day0Date,
        input.varRegimen,
        true,
        input.varActionType,
    );

    await db
        .delete(ghprVarDoses)
        .where(eq(ghprVarDoses.ghprReportId, report.id));

    const insertedDoses = await db
        .insert(ghprVarDoses)
        .values(
            slots.map((slot) => ({
                ghprReportId: report.id,
                dayLabel: slot.dayLabel,
                dayNumber: slot.dayNumber,
                doseType: slot.doseType,
                doseCount: slot.doseCount,
                scheduledDate: slot.scheduledDate,
                status: slot.status,
                route: slot.status === 'SCHEDULED' ? input.route : null,
            })),
        )
        .returning({
            id: ghprVarDoses.id,
            dayLabel: ghprVarDoses.dayLabel,
            status: ghprVarDoses.status,
            scheduledDate: ghprVarDoses.scheduledDate,
        });

    const nextStatus: GhprReportStatus =
        report.status === 'VERIFIED' ? 'VERIFIED' : 'IN_FOLLOW_UP';

    await db
        .update(ghprReports)
        .set({
            varGiven: true,
            varActionType: input.varActionType,
            varInitialDay: 0,
            varRegimen: input.varRegimen,
            varRoute: input.route,
            status: nextStatus,
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(ghprReports.id, report.id));

    const actorDisplayName = actorRow?.name ?? actor.email;
    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        eventType: 'FINDINGS_RECORDED',
        description: `Jadwal VAR (${input.varActionType} · ${input.varRegimen}) dimulai oleh ${actorDisplayName} dengan tanggal H-0 ${input.day0Date}.`,
        performedById: actor.userId,
        previousValue: report.status,
        newValue: nextStatus,
        category: 'INVESTIGATION',
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        changes: {
            varGiven: { from: report.varGiven, to: true },
            varRegimen: { from: report.varRegimen, to: input.varRegimen },
            status: { from: report.status, to: nextStatus },
        },
    });

    try {
        for (const dose of insertedDoses) {
            if (
                dose.status === 'SCHEDULED' &&
                dose.scheduledDate &&
                dose.dayLabel !== 'H0'
            ) {
                await enqueueGhprVarReminder(
                    report.id,
                    dose.id,
                    dose.scheduledDate,
                );
            }
        }
    } catch {
        // Non-blocking when Redis/worker is offline
    }

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export async function recordGhprVarDose(
    actor: Actor,
    input: {
        reportId: string;
        doseId: string;
        administeredAt: string;
        administeredByName: string;
        vaccineBrand?: string;
        batchNumber?: string;
        route: 'IM' | 'ID';
        notes?: string;
        facilityMode?: 'SELF' | 'REGISTERED' | 'EXTERNAL';
        administeredInstitutionId?: string;
        administeredFacilityName?: string;
        stockSourceInstitutionId?: string;
    },
): Promise<GhprMutationResult> {
    if (!isValidUuid(input.reportId) || !isValidUuid(input.doseId)) {
        return { ok: false, error: 'ID tidak valid.' };
    }
    await ensureDatabaseSchema();
    const db = getDb();

    const [[report], [dose]] = await Promise.all([
        db
            .select()
            .from(ghprReports)
            .where(eq(ghprReports.id, input.reportId))
            .limit(1),
        db
            .select()
            .from(ghprVarDoses)
            .where(
                and(
                    eq(ghprVarDoses.id, input.doseId),
                    eq(ghprVarDoses.ghprReportId, input.reportId),
                ),
            )
            .limit(1),
    ]);

    if (!report || !dose) {
        return {
            ok: false,
            error: 'Laporan atau slot dosis VAR tidak ditemukan.',
        };
    }

    if (
        !canRecordGhprDose({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            assignedPuskesmasId: report.assignedPuskesmasId,
            rabiesCenterInstitutionId: report.rabiesCenterInstitutionId,
        })
    ) {
        return {
            ok: false,
            error: 'Anda tidak berwenang mencatat dosis VAR ini.',
        };
    }

    const adminDate = new Date(input.administeredAt);
    if (Number.isNaN(adminDate.getTime())) {
        return { ok: false, error: 'Tanggal pemberian VAR tidak valid.' };
    }

    let actorInstName = report.sourceFacilityName ?? 'Fasilitas Kesehatan';
    if (actor.institutionId) {
        const [inst] = await db
            .select({ name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, actor.institutionId))
            .limit(1);
        if (inst?.name) actorInstName = inst.name;
    }

    const mode = input.facilityMode ?? 'SELF';
    let resolvedInstitutionId: string | null = actor.institutionId ?? null;
    let resolvedFacilityName = actorInstName;

    if (mode === 'REGISTERED') {
        const targetInstId = input.administeredInstitutionId?.trim();
        if (!targetInstId || !isValidUuid(targetInstId)) {
            return {
                ok: false,
                error: 'Pilih faskes pemberi VAR yang valid dari daftar.',
            };
        }
        const [targetInst] = await db
            .select({
                id: institutions.id,
                name: institutions.name,
                isActive: institutions.isActive,
            })
            .from(institutions)
            .where(eq(institutions.id, targetInstId))
            .limit(1);
        if (!targetInst?.isActive) {
            return {
                ok: false,
                error: 'Faskes pemberi VAR tidak ditemukan atau nonaktif.',
            };
        }
        resolvedInstitutionId = targetInst.id;
        resolvedFacilityName = targetInst.name;
    } else if (mode === 'EXTERNAL') {
        const manualFacility = input.administeredFacilityName?.trim();
        if (!manualFacility) {
            return {
                ok: false,
                error: 'Ketik nama faskes luar pemberi VAR.',
            };
        }
        resolvedInstitutionId = null;
        resolvedFacilityName = manualFacility;
    }

    let stockNote = '';
    try {
        await db.transaction(async (tx) => {
            await tx
                .update(ghprVarDoses)
                .set({
                    status: 'COMPLETED',
                    administeredAt: adminDate,
                    administeredInstitutionId: resolvedInstitutionId,
                    administeredFacilityName: resolvedFacilityName,
                    administeredByName: input.administeredByName.trim(),
                    vaccineBrand: input.vaccineBrand?.trim() ?? null,
                    batchNumber: input.batchNumber?.trim() ?? null,
                    route: input.route,
                    notes: input.notes?.trim() ?? null,
                    recordedById: actor.userId,
                    ...(dose.stockDeductedQty === 0
                        ? {
                              stockSourceInstitutionId:
                                  mode !== 'EXTERNAL'
                                      ? (input.stockSourceInstitutionId ?? null)
                                      : null,
                          }
                        : {}),
                })
                .where(eq(ghprVarDoses.id, dose.id));

            if (
                dose.stockDeductedQty === 0 &&
                mode !== 'EXTERNAL' &&
                resolvedInstitutionId !== null
            ) {
                const ded = await deductVarStockForDoseStrict(tx, {
                    actorUserId: actor.userId,
                    reportId: report.id,
                    reportNumber: report.reportNumber,
                    doseId: dose.id,
                    dayLabel: dose.dayLabel,
                    neededQty: dose.doseCount,
                    administeredInstitutionId: resolvedInstitutionId,
                    administeredFacilityName: resolvedFacilityName,
                    stockSourceInstitutionId:
                        input.stockSourceInstitutionId ?? null,
                    rabiesCenterInstitutionId: report.rabiesCenterInstitutionId,
                    preferredBatchNumber: input.batchNumber?.trim() ?? null,
                });
                if (ded.stockNote) stockNote = ded.stockNote;
            }

            const remaining = await tx
                .select({ id: ghprVarDoses.id })
                .from(ghprVarDoses)
                .where(
                    and(
                        eq(ghprVarDoses.ghprReportId, report.id),
                        eq(ghprVarDoses.status, 'SCHEDULED'),
                    ),
                );

            const nextStatus: GhprReportStatus =
                remaining.length === 0 ? 'FOLLOW_UP_COMPLETED' : 'IN_FOLLOW_UP';

            await tx
                .update(ghprReports)
                .set({
                    varGiven: true,
                    status:
                        report.status === 'VERIFIED' ||
                        report.status === 'CLOSED'
                            ? report.status
                            : nextStatus,
                    updatedById: actor.userId,
                })
                .where(eq(ghprReports.id, report.id));

            const recordedContext =
                mode === 'EXTERNAL'
                    ? ` (faskes luar, dicatat oleh ${actorInstName})`
                    : mode === 'REGISTERED' &&
                        resolvedInstitutionId !== actor.institutionId
                      ? ` (dicatat oleh ${actorInstName})`
                      : '';

            await tx.insert(entityHistory).values({
                entityType: 'GHPR_REPORT',
                entityId: report.id,
                eventType: 'FINDINGS_RECORDED',
                description: `Dosis ${dose.doseType} (${dose.dayLabel}) dicatat diberikan di ${resolvedFacilityName} oleh ${input.administeredByName.trim()}${recordedContext}.`,
                performedById: actor.userId,
                category: 'INVESTIGATION',
            });
        });
    } catch (err) {
        if (err instanceof InsufficientVarStockError) {
            return { ok: false, error: err.message };
        }
        throw err;
    }

    return {
        ok: true,
        id: report.id,
        reportNumber: report.reportNumber,
        stockNote: stockNote || undefined,
    };
}

export async function stopRemainingVarHealthyHpr(
    actor: Actor,
    input: { reportId: string; disnakOfficerName?: string; notes: string },
): Promise<GhprMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID tidak valid.' };
    }
    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, input.reportId))
        .limit(1);
    if (!report) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    if (
        !canManageGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            assignedPuskesmasId: report.assignedPuskesmasId,
            rabiesCenterInstitutionId: report.rabiesCenterInstitutionId,
        })
    ) {
        return { ok: false, error: 'Tidak berwenang memperbarui kasus ini.' };
    }

    await db
        .update(ghprVarDoses)
        .set({
            status: 'STOPPED_HEALTHY_HPR',
            notes: `Dihentikan: HPR sehat hingga hari ke-14 (${input.notes.trim()})`,
            recordedById: actor.userId,
        })
        .where(
            and(
                eq(ghprVarDoses.ghprReportId, report.id),
                eq(ghprVarDoses.status, 'SCHEDULED'),
            ),
        );

    await db
        .update(ghprReports)
        .set({
            observationResult: 'HEALTHY_14D',
            observationNotes: input.notes.trim(),
            disnakOfficerName:
                input.disnakOfficerName?.trim() ?? report.disnakOfficerName,
            patientOutcome: 'RECOVERED_COMPLETED',
            status:
                report.status === 'VERIFIED' || report.status === 'CLOSED'
                    ? report.status
                    : 'FOLLOW_UP_COMPLETED',
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, report.id));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        eventType: 'STATUS_CHANGE',
        description: `Sisa dosis VAR dihentikan sesuai pedoman Kemenkes karena HPR sehat selama 14 hari observasi: ${input.notes.trim()}`,
        performedById: actor.userId,
        previousValue: report.status,
        newValue: 'FOLLOW_UP_COMPLETED',
        category: 'INVESTIGATION',
    });

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export async function updateGhprObservation(
    actor: Actor,
    input: {
        reportId: string;
        observationResult: GhprObservationResult;
        observationNotes?: string;
        disnakOfficerName?: string;
        labSpecimenTested: boolean;
        labSpecimenResult?: 'PENDING' | 'POSITIVE' | 'NEGATIVE';
        patientOutcome: GhprPatientOutcome;
        outcomeNotes?: string;
    },
): Promise<GhprMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID tidak valid.' };
    }
    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, input.reportId))
        .limit(1);
    if (!report) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };

    if (
        !canManageGhprReport({
            actorRole: actor.role,
            actorInstitutionId: actor.institutionId,
            reportInstitutionId: report.institutionId,
            assignedPuskesmasId: report.assignedPuskesmasId,
            rabiesCenterInstitutionId: report.rabiesCenterInstitutionId,
        })
    ) {
        return {
            ok: false,
            error: 'Tidak berwenang memperbarui observasi ini.',
        };
    }

    const isLyssaAlert =
        input.patientOutcome === 'SUSPECT_LYSSA' ||
        input.patientOutcome === 'DIED_RABIES' ||
        input.labSpecimenResult === 'POSITIVE';

    const shouldComplete =
        input.patientOutcome === 'RECOVERED_COMPLETED' ||
        input.patientOutcome === 'DIED_RABIES' ||
        input.patientOutcome === 'LOST_TO_FOLLOW_UP';

    const nextStatus: GhprReportStatus =
        report.status === 'VERIFIED' || report.status === 'CLOSED'
            ? report.status
            : shouldComplete
              ? 'FOLLOW_UP_COMPLETED'
              : 'IN_FOLLOW_UP';

    const canUpdateAnimal = canInputGhprAnimalMonitoring(actor);

    await db
        .update(ghprReports)
        .set({
            ...(canUpdateAnimal
                ? {
                      observationResult: input.observationResult,
                      observationNotes: input.observationNotes?.trim() ?? null,
                      disnakOfficerName:
                          input.disnakOfficerName?.trim() ?? null,
                      labSpecimenTested: input.labSpecimenTested,
                      labSpecimenResult: input.labSpecimenTested
                          ? (input.labSpecimenResult ?? 'PENDING')
                          : null,
                  }
                : {}),
            patientOutcome: input.patientOutcome,
            outcomeNotes: input.outcomeNotes?.trim() ?? null,
            isKlbAlert: report.isKlbAlert || isLyssaAlert,
            status: nextStatus,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, report.id));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        eventType: 'FINDINGS_RECORDED',
        description: canUpdateAnimal
            ? `Observasi HPR: ${input.observationResult}; Outcome pasien: ${input.patientOutcome}${input.labSpecimenTested ? `; Lab spesimen: ${input.labSpecimenResult ?? 'PENDING'}` : ''}.`
            : `Outcome pasien diperbarui: ${input.patientOutcome}${input.outcomeNotes?.trim() ? ` (${input.outcomeNotes.trim()})` : ''}.`,
        performedById: actor.userId,
        category: 'INVESTIGATION',
    });

    if (isLyssaAlert && !report.isKlbAlert) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
            {
                title: 'ALERT KLB 24 Jam: Suspek Lyssa / Rabies',
                message: `Kasus GHPR ${report.reportNumber} (${report.kelurahan ?? '-'}) mencatat ${input.patientOutcome} / lab ${input.labSpecimenResult ?? '-'}.`,
                type: 'GHPR_LYSSA_KLB_ALERT',
                entityType: 'GHPR_REPORT',
                entityId: report.id,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            ghprReportId: report.id,
            eventKind: 'GHPR_LYSSA_KLB_ALERT',
            bypassCooldown: true,
            message: buildWaGhprMessage({
                eventKind: 'GHPR_LYSSA_KLB_ALERT',
                ghprReportId: report.id,
                reportNumber: report.reportNumber,
                patientName: decryptPiiSafe(report.patientNameEncrypted),
                patientNik: decryptPiiSafe(report.patientNikEncrypted),
                patientAddress: decryptPiiSafe(report.patientAddressEncrypted),
                kelurahan: report.kelurahan,
                kecamatan: report.kecamatan,
                kota: report.kota,
                treatmentDate: report.treatmentDate,
                incidentAt: report.incidentAt,
                note:
                    input.outcomeNotes?.trim() ||
                    input.observationNotes?.trim() ||
                    'Segera koordinasikan respons KLB W1/SKDR.',
            }),
        });
    }

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export async function completeGhprAnimalMonitoring(
    actor: Actor,
    input: CompleteGhprAnimalMonitoringInput,
): Promise<GhprMutationResult> {
    if (!isValidUuid(input.reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }

    if (!canInputGhprAnimalMonitoring(actor)) {
        return {
            ok: false,
            error: 'Pemantauan hewan hanya dapat diinput oleh Admin, Dinas Kesehatan, atau petugas DKPPP.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, input.reportId))
        .limit(1);
    if (!report) return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };
    if (report.status === 'DRAFT') {
        return {
            ok: false,
            error: 'Laporan masih berstatus Draf dan belum dapat ditindaklanjuti.',
        };
    }

    let resolvedOfficerName = input.disnakOfficerName?.trim() || '';
    if (!resolvedOfficerName) {
        const [u] = await db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1);
        resolvedOfficerName = u?.name?.trim() || actor.email;
    }

    const completed = isGhprAnimalMonitoringCompleted(input.observationResult);
    const completedAt = completed ? new Date() : null;
    const completedById = completed ? actor.userId : null;
    const isSpecimenPositive =
        input.labSpecimenTested && input.labSpecimenResult === 'POSITIVE';
    const isRabiesAlert =
        isSpecimenPositive || input.observationResult === 'RABIES_SYMPTOMS';
    const cleanNotes = input.observationNotes.trim();
    const nextLabResult = input.labSpecimenTested
        ? (input.labSpecimenResult ?? 'PENDING')
        : null;
    const nextTargetEndDate =
        report.observationTargetEndDate ??
        new Date(report.incidentAt.getTime() + 14 * 24 * 60 * 60 * 1000);

    await db
        .update(ghprReports)
        .set({
            observationResult: input.observationResult,
            observationNotes: cleanNotes,
            observationTargetEndDate: nextTargetEndDate,
            disnakOfficerName: resolvedOfficerName,
            labSpecimenTested: input.labSpecimenTested,
            labSpecimenResult: nextLabResult,
            animalMonitoringCompletedAt: completedAt,
            animalMonitoringCompletedById: completedById,
            isKlbAlert: report.isKlbAlert || isRabiesAlert,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, report.id));

    const resultLabel = GHPR_OBSERVATION_LABEL[input.observationResult];
    const labSummary = input.labSpecimenTested
        ? `; Lab spesimen: ${nextLabResult}`
        : '';

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        eventType: 'FINDINGS_RECORDED',
        description: `Tindak lanjut pemantauan hewan (${resolvedOfficerName}): ${resultLabel}${labSummary}. Keterangan: ${cleanNotes}`,
        performedById: actor.userId,
        category: 'INVESTIGATION',
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        changes: {
            observationResult: {
                from: report.observationResult,
                to: input.observationResult,
            },
            observationNotes: {
                from: report.observationNotes,
                to: cleanNotes,
            },
            disnakOfficerName: {
                from: report.disnakOfficerName,
                to: resolvedOfficerName,
            },
            animalMonitoringCompletedAt: {
                from: report.animalMonitoringCompletedAt?.toISOString() ?? null,
                to: completedAt?.toISOString() ?? null,
            },
        },
    });

    if (isRabiesAlert && !report.isKlbAlert) {
        const alertTitle = isSpecimenPositive
            ? 'ALERT KLB 24 Jam: Spesimen HPR Positif Rabies'
            : 'ALERT KLB 24 Jam: HPR Menunjukkan Gejala Rabies';
        const alertMessage = isSpecimenPositive
            ? `Kasus GHPR ${report.reportNumber} (${report.kelurahan ?? '-'}) mencatat spesimen HPR positif rabies oleh ${resolvedOfficerName}.`
            : `Kasus GHPR ${report.reportNumber} (${report.kelurahan ?? '-'}) mencatat HPR menunjukkan gejala rabies oleh ${resolvedOfficerName}.`;
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
            {
                title: alertTitle,
                message: alertMessage,
                type: 'GHPR_LYSSA_KLB_ALERT',
                entityType: 'GHPR_REPORT',
                entityId: report.id,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'DINKES',
            ghprReportId: report.id,
            eventKind: 'GHPR_LYSSA_KLB_ALERT',
            bypassCooldown: true,
            message: buildWaGhprMessage({
                eventKind: 'GHPR_LYSSA_KLB_ALERT',
                ghprReportId: report.id,
                reportNumber: report.reportNumber,
                patientName: decryptPiiSafe(report.patientNameEncrypted),
                patientNik: decryptPiiSafe(report.patientNikEncrypted),
                patientAddress: decryptPiiSafe(report.patientAddressEncrypted),
                kelurahan: report.kelurahan,
                kecamatan: report.kecamatan,
                kota: report.kota,
                treatmentDate: report.treatmentDate,
                incidentAt: report.incidentAt,
                note: cleanNotes || 'Segera koordinasikan respons KLB W1/SKDR.',
            }),
        });
    } else if (completed) {
        const notifPayload = {
            title: 'Pemantauan Hewan GHPR Selesai (DKPPP)',
            message: `Kasus ${report.reportNumber} (${report.kelurahan ?? '-'}): ${resultLabel} oleh ${resolvedOfficerName}.`,
            type: 'GHPR_ANIMAL_MONITORING_COMPLETED',
            entityType: 'GHPR_REPORT',
            entityId: report.id,
        };
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
            notifPayload,
        );
        if (report.assignedPuskesmasId) {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: report.assignedPuskesmasId,
                    program: 'GHPR',
                },
                notifPayload,
            );
        }
    }

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export async function verifyGhprReport(
    actor: Actor,
    input: {
        id: string;
        decision: 'VERIFY' | 'CLOSE' | 'REJECT';
        notes?: string;
    },
): Promise<GhprMutationResult> {
    if (!canVerifyGhprReport(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Dinas Kesehatan atau Admin yang berwenang memverifikasi.',
        };
    }
    if (!isValidUuid(input.id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();

    const [report] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, input.id))
        .limit(1);
    if (!report) return { ok: false, error: 'Laporan tidak ditemukan.' };

    const nextStatus: GhprReportStatus =
        input.decision === 'VERIFY'
            ? 'VERIFIED'
            : input.decision === 'CLOSE'
              ? 'CLOSED'
              : 'IN_FOLLOW_UP';

    const verified = await db.transaction(async (tx) => {
        const updated = await tx
            .update(ghprReports)
            .set({
                status: nextStatus,
                verifiedById:
                    input.decision === 'VERIFY' || input.decision === 'CLOSE'
                        ? actor.userId
                        : report.verifiedById,
                verifiedAt:
                    input.decision === 'VERIFY' || input.decision === 'CLOSE'
                        ? new Date()
                        : report.verifiedAt,
                updatedById: actor.userId,
            })
            .where(
                and(
                    eq(ghprReports.id, report.id),
                    eq(ghprReports.status, report.status),
                ),
            )
            .returning({ id: ghprReports.id });

        if (updated.length === 0) return false;

        await tx.insert(entityHistory).values({
            entityType: 'GHPR_REPORT',
            entityId: report.id,
        eventType: 'VERIFICATION',
        description:
            input.decision === 'VERIFY'
                ? `Terverifikasi oleh Dinkes.${input.notes ? ` Catatan: ${input.notes}` : ''}`
                : input.decision === 'CLOSE'
                  ? `Kasus GHPR dinyatakan tuntas & ditutup.${input.notes ? ` Catatan: ${input.notes}` : ''}`
                  : `Dikembalikan ke Puskesmas untuk dilengkapi: ${input.notes ?? '-'}`,
            performedById: actor.userId,
            previousValue: report.status,
            newValue: nextStatus,
            category: 'VERIFICATION',
        });

        return true;
    });

    if (!verified) {
        return {
            ok: false,
            error: 'Kasus ini baru saja ditindaklanjuti petugas lain. Muat ulang halaman.',
        };
    }

    // Verification used to be silent: Dinkes accepted, closed, or bounced a case
    // and neither the Puskesmas nor the reporting facility learned about it, so
    // bounced cases simply stalled. Notify both sides (in-app + WA).
    const verifyNotes = input.notes?.trim();
    const outcomeLabel =
        input.decision === 'VERIFY'
            ? 'Terverifikasi Dinkes'
            : input.decision === 'CLOSE'
              ? 'Tuntas & ditutup'
              : 'Dikembalikan untuk dilengkapi';
    const waEventKind: 'GHPR_VERIFIED' | 'GHPR_REJECTED' =
        input.decision === 'REJECT' ? 'GHPR_REJECTED' : 'GHPR_VERIFIED';

    const waIdentity = {
        ghprReportId: report.id,
        reportNumber: report.reportNumber,
        patientNik: decryptPiiSafe(report.patientNikEncrypted),
        patientName: decryptPiiSafe(report.patientNameEncrypted),
        patientAddress: decryptPiiSafe(report.patientAddressEncrypted),
        patientPhonePrimary: decryptPiiSafe(report.phonePrimaryEncrypted),
        patientPhoneSecondary: decryptPiiSafe(report.phoneSecondaryEncrypted),
        kelurahan: report.kelurahan,
        kecamatan: report.kecamatan,
        kota: report.kota,
        treatmentDate: report.treatmentDate,
        incidentAt: report.incidentAt,
        sourceFacilityName: report.sourceFacilityName,
    };

    if (report.assignedPuskesmasId) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: report.assignedPuskesmasId,
                program: 'GHPR',
            },
            {
                title: `Verifikasi GHPR · ${report.reportNumber}`,
                message: `Kasus GHPR ${report.reportNumber} (${report.kelurahan ?? '-'}): ${outcomeLabel}${verifyNotes ? ` — ${verifyNotes}` : ''}.`,
                type: waEventKind,
                entityType: 'GHPR_REPORT',
                entityId: report.id,
            },
        );
        await enqueueWaSafe({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: report.assignedPuskesmasId,
            ghprReportId: report.id,
            eventKind: waEventKind,
            message: buildWaGhprMessage({
                eventKind: waEventKind,
                includeReplyInstructions: false,
                statusOrSla: `Hasil verifikasi Dinkes: ${outcomeLabel}`,
                note: verifyNotes || null,
                ...waIdentity,
            }),
        });
    }

    if (
        report.institutionId &&
        report.institutionId !== report.assignedPuskesmasId
    ) {
        const [reporterInst] = await db
            .select({ type: institutions.type })
            .from(institutions)
            .where(eq(institutions.id, report.institutionId))
            .limit(1);
        if (reporterInst?.type !== 'DINAS_KESEHATAN') {
            const reporterRole =
                reporterInst?.type === 'RUMAH_SAKIT'
                    ? 'RUMAH_SAKIT'
                    : 'PUSKESMAS';

            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: report.institutionId,
                    program: 'GHPR',
                },
                {
                    title: `Verifikasi GHPR · ${report.reportNumber}`,
                    message: `Laporan GHPR ${report.reportNumber} (${report.kelurahan ?? '-'}): ${outcomeLabel}${verifyNotes ? ` — ${verifyNotes}` : ''}.`,
                    type: waEventKind,
                    entityType: 'GHPR_REPORT',
                    entityId: report.id,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: reporterRole,
                institutionId: report.institutionId,
                ghprReportId: report.id,
                eventKind: waEventKind,
                message: buildWaGhprMessage({
                    eventKind: waEventKind,
                    includeReplyInstructions: false,
                    statusOrSla: `Hasil verifikasi Dinkes: ${outcomeLabel}`,
                    note: verifyNotes || null,
                    ...waIdentity,
                }),
            });
        }
    }

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export type PublicGhprRabiesCenter = {
    id: string;
    name: string;
    type: string;
    address: string | null;
    district: string | null;
    phoneNumber: string | null;
};

export type PublicGhprSummary = {
    totalThisMonth: number;
    varGivenCount: number;
    sarGivenCount: number;
    kat3Count: number;
    observingOrCompleted: number;
    topKecamatan: { kecamatan: string; count: number }[];
    rabiesCenters: PublicGhprRabiesCenter[];
};

/**
 * Zero-PII public GHPR (Rabies) summary & active Rabies Center directory for `/`.
 * Returns aggregate counts and facility names only — never patient PII.
 */
export async function getPublicGhprSummary(): Promise<PublicGhprSummary> {
    const db = getDb();
    try {
        const [totals] = await db
            .select({
                totalThisMonth: sql<number>`count(*) filter (where ${ghprReports.status} <> 'DRAFT' and (${ghprReports.incidentAt} at time zone 'Asia/Jakarta') >= date_trunc('month', now() at time zone 'Asia/Jakarta'))`,
                varGivenCount: sql<number>`count(*) filter (where ${ghprReports.status} <> 'DRAFT' and ${ghprReports.varGiven} = true)`,
                sarGivenCount: sql<number>`count(*) filter (where ${ghprReports.status} <> 'DRAFT' and ${ghprReports.sarGiven} = true)`,
                kat3Count: sql<number>`count(*) filter (where ${ghprReports.status} <> 'DRAFT' and ${ghprReports.exposureCategory} = 'KATEGORI_3')`,
                observingOrCompleted: sql<number>`count(*) filter (where ${ghprReports.status} <> 'DRAFT' and (${ghprReports.observationResult} in ('OBSERVING', 'HEALTHY_14D') or ${ghprReports.status} in ('FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED')))`,
            })
            .from(ghprReports);

        const topKecamatan = await db
            .select({
                kecamatan: ghprReports.kecamatan,
                count: sql<number>`count(*)`,
            })
            .from(ghprReports)
            .where(
                sql`${ghprReports.status} <> 'DRAFT' and ${ghprReports.kecamatan} is not null and btrim(${ghprReports.kecamatan}) <> ''`,
            )
            .groupBy(ghprReports.kecamatan)
            .orderBy(sql`count(*) desc`)
            .limit(5);

        const rabiesCenters = await db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                address: institutions.address,
                district: institutions.district,
                phoneNumber: institutions.phoneNumber,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.isActive, true),
                    eq(institutions.isRabiesCenter, true),
                ),
            )
            .orderBy(asc(institutions.name))
            .limit(12);

        return {
            totalThisMonth: Number(totals?.totalThisMonth ?? 0),
            varGivenCount: Number(totals?.varGivenCount ?? 0),
            sarGivenCount: Number(totals?.sarGivenCount ?? 0),
            kat3Count: Number(totals?.kat3Count ?? 0),
            observingOrCompleted: Number(totals?.observingOrCompleted ?? 0),
            topKecamatan: topKecamatan.map((r) => ({
                kecamatan: r.kecamatan ?? 'Lainnya',
                count: Number(r.count),
            })),
            rabiesCenters,
        };
    } catch {
        return {
            totalThisMonth: 0,
            varGivenCount: 0,
            sarGivenCount: 0,
            kat3Count: 0,
            observingOrCompleted: 0,
            topKecamatan: [],
            rabiesCenters: [],
        };
    }
}
