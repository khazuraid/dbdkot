import { and, asc, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, type DB } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    entityHistory,
    ghprReports,
    ghprVarDoses,
    institutions,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { decryptPii, encryptPii, hashPii } from '@/lib/crypto';
import {
    enqueueGhprObservationReminder,
    enqueueGhprSla,
    enqueueGhprVarReminder,
} from '@/lib/queue';
import { escapeLike, isValidUuid } from '@/lib/security';
import { scopeToInstitution, type Actor } from '@/lib/session';
import { findPuskesmasByKelurahan } from './assignment';
import { calculateAgeFromBirthDate, normalizeRtRw } from './form-contracts';
import {
    canManageGhprReport,
    canRecordGhprDose,
    canVerifyGhprReport,
    generateVarScheduleSlots,
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_EXPOSURE_LABEL,
    GHPR_NEED_ACTION_STATUSES,
    type GhprAnimalType,
    type GhprDoseDayLabel,
    type GhprDoseStatus,
    type GhprExposureCategory,
    type GhprObservationResult,
    type GhprPatientOutcome,
    type GhprReportStatus,
    type GhprVarRegimen,
} from './ghpr-labels';
import type { CreateGhprReportInput } from './ghpr-contracts';
import { enqueueWaSafe, insertNotifications } from './notify';
import { isCityCrossBorder } from './report-create';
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
        or (${ghprReports.sourceInstitutionId} = ${institutionId} and ${ghprReports.status} <> 'DRAFT'))`;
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
    incidentAt: Date;
    animalType: GhprAnimalType;
    animalOwnership: 'PELIHARAAN' | 'LIAR';
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    varGiven: boolean;
    varRegimen: GhprVarRegimen;
    sarGiven: boolean;
    observationResult: GhprObservationResult;
    patientOutcome: GhprPatientOutcome;
    isKlbAlert: boolean;
    status: GhprReportStatus;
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
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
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
    labSpecimenTested: boolean;
    labSpecimenResult: string | null;
    patientOutcome: GhprPatientOutcome;
    outcomeNotes: string | null;
    isKlbAlert: boolean;
    sourceType: string;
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
};

export type GhprMutationResult =
    | { ok: true; id: string; reportNumber?: string }
    | { ok: false; error: string };

export async function createGhprReport(
    actor: Actor,
    input: CreateGhprReportInput,
): Promise<GhprMutationResult> {
    if (
        !['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES', 'ADMIN'].includes(actor.role)
    ) {
        return { ok: false, error: 'Anda tidak berwenang melaporkan kasus GHPR.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    let institutionId = scopeToInstitution(actor) ?? actor.institutionId;
    if (!institutionId && (actor.role === 'DINKES' || actor.role === 'ADMIN')) {
        const [dinkes] = await db
            .select({ id: institutions.id })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'DINAS_KESEHATAN'),
                    eq(institutions.isActive, true),
                ),
            )
            .orderBy(asc(institutions.name))
            .limit(1);
        institutionId = dinkes?.id ?? null;
    }

    if (!institutionId) {
        return {
            ok: false,
            error: 'Akun Anda belum terhubung ke fasilitas kesehatan.',
        };
    }

    const [actorRow, inst] = await Promise.all([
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

    if (!inst) {
        return { ok: false, error: 'Instansi pelapor tidak ditemukan.' };
    }

    const prefix: 'RS' | 'PKM' | 'DK' =
        actor.role === 'RUMAH_SAKIT'
            ? 'RS'
            : actor.role === 'PUSKESMAS'
              ? 'PKM'
              : 'DK';

    const incidentAt = new Date(input.incidentAt);
    if (Number.isNaN(incidentAt.getTime())) {
        return { ok: false, error: 'Format tanggal & jam kejadian tidak valid.' };
    }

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
                            eq(users.role, 'PUSKESMAS'),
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

    const reportNumber = await nextGhprReportNumber(prefix, db);
    const day0Base = input.varDay0Date ? new Date(input.varDay0Date) : new Date();
    const validDay0 = Number.isNaN(day0Base.getTime()) ? new Date() : day0Base;

    const resolvedIncidentAddress = input.incidentSameAsDomicile
        ? (input.patientAddress ?? '')
        : (input.incidentAddress ?? '');

    const [created] = await db
        .insert(ghprReports)
        .values({
            reportNumber,
            medicalRecordNumber: input.medicalRecordNumber ?? null,
            patientNameEncrypted: encryptPii(input.patientName),
            patientNikEncrypted: input.patientNik
                ? encryptPii(input.patientNik)
                : null,
            patientNikHash: input.patientNik ? hashPii(input.patientNik) : null,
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
            patientAddressEncrypted: encryptPii(input.patientAddress ?? '-'),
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
            incidentAt,
            chronology: input.chronology ?? null,
            hasProvocation: input.hasProvocation,
            animalType: input.animalType,
            animalTypeOther: input.animalTypeOther ?? null,
            animalOwnership: input.animalOwnership,
            animalConditionAtIncident: input.animalConditionAtIncident ?? null,
            animalVaccinatedLastYear: input.animalVaccinatedLastYear,
            exposureCategory: input.exposureCategory,
            isHighRiskWound: input.isHighRiskWound,
            woundBodyAreas: input.woundBodyAreas,
            woundAreaSpecific: input.woundAreaSpecific ?? null,
            woundType: input.woundType ?? null,
            deferralAnimalHealthyOwned: input.deferralAnimalHealthyOwned,
            deferralObservable14d: input.deferralObservable14d,
            prepStatus: input.prepStatus,
            pepStatus: input.pepStatus,
            previousExposureInterval: input.previousExposureInterval ?? null,
            woundWashTiming: input.woundWashTiming,
            woundWashWithSoap15m: input.woundWashWithSoap15m,
            woundAntisepticGiven: input.woundAntisepticGiven,
            varGiven: input.varGiven,
            varActionType: input.varGiven ? (input.varActionType ?? 'VAR') : null,
            varInitialDay: input.varGiven ? (input.varInitialDay ?? 0) : null,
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
            sourceType:
                actor.role === 'RUMAH_SAKIT'
                    ? 'RS'
                    : actor.role === 'PUSKESMAS'
                      ? 'PUSKESMAS_POLI'
                      : 'DINKES',
            sourceInstitutionId: inst.id,
            sourceFacilityName: inst.name,
            institutionId: inst.id,
            assignedPuskesmasId,
            assignedToId,
            rabiesCenterInstitutionId:
                input.rabiesCenterInstitutionId ?? assignedPuskesmasId ?? null,
            crossBorderTargetCity: crossBorder ? (input.kota ?? null) : null,
            status,
            assignedAt: assignedPuskesmasId ? new Date() : null,
            createdById: actor.userId,
            updatedById: actor.userId,
        })
        .returning({ id: ghprReports.id, reportNumber: ghprReports.reportNumber });

    const slots = generateVarScheduleSlots(
        validDay0,
        input.varGiven ? input.varRegimen : 'NONE',
        input.varGiven,
        input.varActionType ?? 'VAR',
    );

    const insertedDoses = await db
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
                    status: isInitialGiven ? ('COMPLETED' as const) : slot.status,
                    administeredInstitutionId: isInitialGiven ? inst.id : null,
                    administeredFacilityName: isInitialGiven ? inst.name : null,
                    administeredByName: isInitialGiven ? actorDisplayName : null,
                    vaccineBrand: isInitialGiven
                        ? (input.varDay0Brand ?? null)
                        : null,
                    batchNumber: isInitialGiven
                        ? (input.varDay0Batch ?? null)
                        : null,
                    route: isInitialGiven ? (input.varRoute ?? 'IM') : null,
                    recordedById: isInitialGiven ? actor.userId : null,
                };
            }),
        )
        .returning({
            id: ghprVarDoses.id,
            dayLabel: ghprVarDoses.dayLabel,
            status: ghprVarDoses.status,
            scheduledDate: ghprVarDoses.scheduledDate,
        });

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: created.id,
        eventType: 'REPORT_CREATED',
        description: isDraft
            ? `Draf laporan GHPR ${created.reportNumber} dibuat oleh ${inst.name}.`
            : `Laporan GHPR ${created.reportNumber} dikirim oleh ${inst.name}.`,
        performedById: actor.userId,
        newValue: status,
        category: 'STATUS',
    });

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
        const waIdentity = {
            ghprReportId: created.id,
            reportNumber: created.reportNumber,
            patientNik: input.patientNik ?? null,
            patientName: input.patientName,
            patientAddress: input.patientAddress ?? null,
            patientPhonePrimary: input.phonePrimary ?? null,
            patientPhoneSecondary: input.phoneSecondary ?? null,
            kelurahan: input.kelurahan ?? null,
            kecamatan: input.kecamatan ?? null,
            rt: input.rt ?? null,
            rw: input.rw ?? null,
            kota: input.kota ?? null,
            animalInfo: `${GHPR_ANIMAL_LABEL[input.animalType]} (${GHPR_ANIMAL_OWNERSHIP_LABEL[input.animalOwnership]})`,
            exposureCategoryLabel: `${GHPR_EXPOSURE_LABEL[input.exposureCategory]}${input.isHighRiskWound ? ' · Risiko Tinggi' : ''}`,
            varSummary: input.varGiven
                ? `Ya (${input.varActionType ?? 'VAR'} · ${input.varRegimen})${input.sarGiven ? ' + SAR' : ''}`
                : 'Belum/Tidak diberikan di faskes awal',
            sourceFacilityName: inst.name,
        };

        if (status === 'CROSS_BORDER_PENDING') {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES' },
                {
                    title: 'Kasus GHPR Lintas Wilayah',
                    message: `Laporan GHPR ${created.reportNumber} berdomisili luar wilayah (${input.kota ?? '-'}) menunggu disposisi.`,
                    type: 'GHPR_CROSS_BORDER',
                    entityType: 'GHPR_REPORT',
                    entityId: created.id,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'DINKES',
                ghprReportId: created.id,
                eventKind: 'GHPR_CROSS_BORDER',
                message: buildWaGhprMessage({
                    eventKind: 'GHPR_CROSS_BORDER',
                    ...waIdentity,
                }),
            });
        } else if (assignedPuskesmasId) {
            await insertNotifications(
                { kind: 'INSTITUTION', institutionId: assignedPuskesmasId },
                {
                    title: 'Kasus GHPR Baru Ditugaskan',
                    message: `Laporan GHPR ${created.reportNumber} (Kel. ${input.kelurahan ?? '-'}) menunggu penerimaan Puskesmas (SLA 24 jam).`,
                    type: 'GHPR_ASSIGNMENT',
                    entityType: 'GHPR_REPORT',
                    entityId: created.id,
                },
            );
            await enqueueWaSafe({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: assignedPuskesmasId,
                ghprReportId: created.id,
                eventKind: 'GHPR_ASSIGNMENT',
                message: buildWaGhprMessage({
                    eventKind: 'GHPR_ASSIGNMENT',
                    ...waIdentity,
                }),
            });

            if (
                input.rabiesCenterInstitutionId &&
                input.rabiesCenterInstitutionId !== assignedPuskesmasId
            ) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: input.rabiesCenterInstitutionId,
                    },
                    {
                        title: 'Rujukan VAR Lanjutan GHPR',
                        message: `Pasien GHPR ${created.reportNumber} dirujuk untuk jadwal VAR lanjutan di Rabies Center Anda.`,
                        type: 'GHPR_ASSIGNMENT',
                        entityType: 'GHPR_REPORT',
                        entityId: created.id,
                    },
                );
            }

            try {
                await enqueueGhprSla(created.id);
                for (const dose of insertedDoses) {
                    if (
                        dose.status === 'SCHEDULED' &&
                        dose.scheduledDate &&
                        dose.dayLabel !== 'H0'
                    ) {
                        await enqueueGhprVarReminder(
                            created.id,
                            dose.id,
                            dose.scheduledDate,
                        );
                    }
                }
                if (observationResult === 'OBSERVING') {
                    await enqueueGhprObservationReminder(
                        created.id,
                        observationTargetEndDate,
                    );
                }
            } catch {
                // Non-blocking when Redis/worker is offline
            }
        } else {
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES' },
                {
                    title: 'Kasus GHPR Belum Terpetakan',
                    message: `Laporan GHPR ${created.reportNumber} (Kel. ${input.kelurahan ?? '-'}) belum memiliki Puskesmas pembina.`,
                    type: 'GHPR_UNMAPPED',
                    entityType: 'GHPR_REPORT',
                    entityId: created.id,
                },
            );
        }
    }

    return {
        ok: true,
        id: created.id,
        reportNumber: created.reportNumber,
    };
}

export type GhprListFilters = {
    tab?: 'semua' | 'tindakan' | 'lintas_wilayah';
    status?: GhprReportStatus;
    exposureCategory?: GhprExposureCategory;
    animalType?: GhprAnimalType;
    search?: string;
    page?: number;
    perPage?: number;
};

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

    if (filters.tab === 'tindakan') {
        const statuses =
            GHPR_NEED_ACTION_STATUSES[actor.role] ?? ['ASSIGNED', 'SUBMITTED'];
        conditions.push(inArray(ghprReports.status, [...statuses]));
    } else if (filters.tab === 'lintas_wilayah') {
        conditions.push(
            inArray(ghprReports.status, [
                'CROSS_BORDER_PENDING',
                'PUSKESMAS_REJECTED',
                'SUBMITTED',
            ]),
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
                incidentAt: ghprReports.incidentAt,
                animalType: ghprReports.animalType,
                animalOwnership: ghprReports.animalOwnership,
                exposureCategory: ghprReports.exposureCategory,
                isHighRiskWound: ghprReports.isHighRiskWound,
                varGiven: ghprReports.varGiven,
                varRegimen: ghprReports.varRegimen,
                sarGiven: ghprReports.sarGiven,
                observationResult: ghprReports.observationResult,
                patientOutcome: ghprReports.patientOutcome,
                isKlbAlert: ghprReports.isKlbAlert,
                status: ghprReports.status,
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

    const doseCountMap = new Map<string, { completed: number; active: number }>();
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
            incidentAt: r.incidentAt,
            animalType: r.animalType,
            animalOwnership: r.animalOwnership,
            exposureCategory: r.exposureCategory,
            isHighRiskWound: r.isHighRiskWound,
            varGiven: r.varGiven,
            varRegimen: r.varRegimen,
            sarGiven: r.sarGiven,
            observationResult: r.observationResult,
            patientOutcome: r.patientOutcome,
            isKlbAlert: r.isKlbAlert,
            status: r.status,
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

export async function getGhprStats(actor: Actor) {
    await ensureDatabaseSchema();
    const db = getDb();
    const scope = ghprTenantScopeSql(actor);
    const actionStatuses =
        GHPR_NEED_ACTION_STATUSES[actor.role] ?? ['ASSIGNED', 'SUBMITTED'];

    const [row] = await db
        .select({
            total: count(),
            needAction: sql<number>`count(*) filter (where ${ghprReports.status} in (${sql.join(
                actionStatuses.map((s) => sql`${s}`),
                sql`, `,
            )}))`.mapWith(Number),
            observing14d:
                sql<number>`count(*) filter (where ${ghprReports.observationResult} = 'OBSERVING')`.mapWith(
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
        .where(scope ?? undefined);

    return {
        total: Number(row?.total ?? 0),
        needAction: Number(row?.needAction ?? 0),
        observing14d: Number(row?.observing14d ?? 0),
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
    const scope = ghprTenantScopeSql(actor);
    const where = scope
        ? and(eq(ghprReports.id, id), scope)
        : eq(ghprReports.id, id);

    const reporterInst = alias(institutions, 'ghpr_det_inst');
    const assignedInst = alias(institutions, 'ghpr_det_pkm');
    const rcInst = alias(institutions, 'ghpr_det_rc');

    const [row] = await db
        .select({
            r: ghprReports,
            instName: reporterInst.name,
            instCity: reporterInst.city,
            instAddress: reporterInst.address,
            instPhone: reporterInst.phoneNumber,
            pkmName: assignedInst.name,
            rcName: rcInst.name,
        })
        .from(ghprReports)
        .leftJoin(reporterInst, eq(reporterInst.id, ghprReports.institutionId))
        .leftJoin(
            assignedInst,
            eq(assignedInst.id, ghprReports.assignedPuskesmasId),
        )
        .leftJoin(rcInst, eq(rcInst.id, ghprReports.rabiesCenterInstitutionId))
        .where(where)
        .limit(1);

    if (!row) return null;

    const [doses, historyRows] = await Promise.all([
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
        incidentKelurahan: r.incidentKelurahan,
        incidentKecamatan: r.incidentKecamatan,
        incidentKota: r.incidentKota,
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
        labSpecimenTested: r.labSpecimenTested,
        labSpecimenResult: r.labSpecimenResult,
        patientOutcome: r.patientOutcome,
        outcomeNotes: r.outcomeNotes,
        isKlbAlert: r.isKlbAlert,
        sourceType: r.sourceType,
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
        })),
        history: historyRows,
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
        return { ok: false, error: 'Anda tidak berwenang menerima penugasan ini.' };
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
    await db
        .update(ghprReports)
        .set({
            status: 'ACCEPTED',
            acceptedAt: now,
            puskesmasReviewedAt: now,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: 'STATUS_CHANGE',
        description: `Kasus GHPR ${row.reportNumber} diterima oleh ${actorDisplayName}.`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ACCEPTED',
        category: 'STATUS',
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function rejectGhprReport(
    actor: Actor,
    reportId: string,
    reason: string,
    category: 'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER' = 'OUT_OF_AREA',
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
        (actor.role === 'PUSKESMAS' &&
            actor.institutionId === row.assignedPuskesmasId);
    if (!allowed) {
        return { ok: false, error: 'Tidak berwenang menolak penugasan ini.' };
    }
    if (row.status !== 'ASSIGNED' && row.status !== 'ACCEPTED') {
        return { ok: false, error: 'Status laporan tidak dapat ditolak lagi.' };
    }

    await db
        .update(ghprReports)
        .set({
            status: 'PUSKESMAS_REJECTED',
            puskesmasReviewedAt: new Date(),
            rejectionReason: reason.trim(),
            rejectionCategory: category,
            rejectedBy: actor.userId,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: 'STATUS_CHANGE',
        description: `Kasus GHPR dikembalikan Puskesmas: ${reason.trim()}`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'PUSKESMAS_REJECTED',
        category: 'STATUS',
    });

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES' },
        {
            title: 'Kasus GHPR Dikembalikan Puskesmas',
            message: `${row.reportNumber} dikembalikan: ${reason.trim()}`,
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
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            note: reason.trim(),
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function reassignGhprReport(
    actor: Actor,
    reportId: string,
    puskesmasId: string,
    rabiesCenterInstitutionId?: string,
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
        return { ok: false, error: 'Laporan atau Puskesmas tujuan tidak ditemukan.' };
    }

    await db
        .update(ghprReports)
        .set({
            assignedPuskesmasId: pkm.id,
            rabiesCenterInstitutionId:
                rabiesCenterInstitutionId ?? row.rabiesCenterInstitutionId ?? pkm.id,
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
        eventType: 'ASSIGNMENT',
        description: `Didisposisikan ulang ke ${pkm.name}.`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ASSIGNED',
        category: 'ADMINISTRATION',
    });

    await insertNotifications(
        { kind: 'INSTITUTION', institutionId: pkm.id },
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
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            sourceFacilityName: row.sourceFacilityName,
        }),
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function updateGhprRabiesCenter(
    actor: Actor,
    reportId: string,
    rabiesCenterInstitutionId?: string | null,
): Promise<GhprMutationResult> {
    if (!canVerifyGhprReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(reportId)) {
        return { ok: false, error: 'ID laporan tidak valid.' };
    }
    const requestedRcId = rabiesCenterInstitutionId?.trim() || null;
    if (requestedRcId && !isValidUuid(requestedRcId)) {
        return { ok: false, error: 'ID Rabies Center tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [row] = await db
        .select()
        .from(ghprReports)
        .where(eq(ghprReports.id, reportId))
        .limit(1);
    if (!row) {
        return { ok: false, error: 'Laporan GHPR tidak ditemukan.' };
    }

    let targetName = 'Puskesmas Domisili';
    let nextRcId: string | null = row.assignedPuskesmasId ?? null;

    if (requestedRcId) {
        const [inst] = await db
            .select({
                id: institutions.id,
                name: institutions.name,
                isActive: institutions.isActive,
            })
            .from(institutions)
            .where(eq(institutions.id, requestedRcId))
            .limit(1);
        if (!inst || !inst.isActive) {
            return {
                ok: false,
                error: 'Fasilitas Rabies Center tujuan tidak ditemukan atau nonaktif.',
            };
        }
        nextRcId = inst.id;
        targetName = inst.name;
    } else if (row.assignedPuskesmasId) {
        const [pkm] = await db
            .select({ name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, row.assignedPuskesmasId))
            .limit(1);
        if (pkm) targetName = `${pkm.name} (Puskesmas Domisili)`;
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
        description: `Rujukan Rabies Center diperbarui ke ${targetName}.`,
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

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
}

export async function disposeCrossBorderGhpr(
    actor: Actor,
    reportId: string,
    notes: string,
    targetCity?: string,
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

    await db
        .update(ghprReports)
        .set({
            status: 'ARCHIVED_CROSS_BORDER',
            crossBorderNotes: notes.trim(),
            crossBorderTargetCity:
                targetCity?.trim() || row.crossBorderTargetCity,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, reportId));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: reportId,
        eventType: 'STATUS_CHANGE',
        description: `Kasus lintas wilayah diteruskan ke Dinkes daerah tujuan: ${notes.trim()}`,
        performedById: actor.userId,
        previousValue: row.status,
        newValue: 'ARCHIVED_CROSS_BORDER',
        category: 'ADMINISTRATION',
    });

    return { ok: true, id: reportId, reportNumber: row.reportNumber };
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
        return { ok: false, error: 'Laporan atau slot dosis VAR tidak ditemukan.' };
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
        return { ok: false, error: 'Anda tidak berwenang mencatat dosis VAR ini.' };
    }

    const adminDate = new Date(input.administeredAt);
    if (Number.isNaN(adminDate.getTime())) {
        return { ok: false, error: 'Tanggal pemberian VAR tidak valid.' };
    }

    let instName = report.sourceFacilityName ?? 'Fasilitas Kesehatan';
    if (actor.institutionId) {
        const [inst] = await db
            .select({ name: institutions.name })
            .from(institutions)
            .where(eq(institutions.id, actor.institutionId))
            .limit(1);
        if (inst?.name) instName = inst.name;
    }

    await db
        .update(ghprVarDoses)
        .set({
            status: 'COMPLETED',
            administeredAt: adminDate,
            administeredInstitutionId: actor.institutionId ?? null,
            administeredFacilityName: instName,
            administeredByName: input.administeredByName.trim(),
            vaccineBrand: input.vaccineBrand?.trim() ?? null,
            batchNumber: input.batchNumber?.trim() ?? null,
            route: input.route,
            notes: input.notes?.trim() ?? null,
            recordedById: actor.userId,
        })
        .where(eq(ghprVarDoses.id, dose.id));

    const remaining = await db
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

    await db
        .update(ghprReports)
        .set({
            varGiven: true,
            status:
                report.status === 'VERIFIED' || report.status === 'CLOSED'
                    ? report.status
                    : nextStatus,
            updatedById: actor.userId,
        })
        .where(eq(ghprReports.id, report.id));

    await db.insert(entityHistory).values({
        entityType: 'GHPR_REPORT',
        entityId: report.id,
        eventType: 'FINDINGS_RECORDED',
        description: `Dosis ${dose.doseType} (${dose.dayLabel}) dicatat diberikan di ${instName} oleh ${input.administeredByName.trim()}.`,
        performedById: actor.userId,
        category: 'INVESTIGATION',
    });

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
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
        return { ok: false, error: 'Tidak berwenang memperbarui observasi ini.' };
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

    await db
        .update(ghprReports)
        .set({
            observationResult: input.observationResult,
            observationNotes: input.observationNotes?.trim() ?? null,
            disnakOfficerName: input.disnakOfficerName?.trim() ?? null,
            labSpecimenTested: input.labSpecimenTested,
            labSpecimenResult: input.labSpecimenTested
                ? (input.labSpecimenResult ?? 'PENDING')
                : null,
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
        description: `Observasi HPR: ${input.observationResult}; Outcome pasien: ${input.patientOutcome}${input.labSpecimenTested ? `; Lab spesimen: ${input.labSpecimenResult ?? 'PENDING'}` : ''}.`,
        performedById: actor.userId,
        category: 'INVESTIGATION',
    });

    if (isLyssaAlert && !report.isKlbAlert) {
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES' },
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
                note:
                    input.outcomeNotes?.trim() ||
                    input.observationNotes?.trim() ||
                    'Segera koordinasikan respons KLB W1/SKDR.',
            }),
        });
    }

    return { ok: true, id: report.id, reportNumber: report.reportNumber };
}

export async function verifyGhprReport(
    actor: Actor,
    input: { id: string; decision: 'VERIFY' | 'CLOSE' | 'REJECT'; notes?: string },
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

    await db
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
        .where(eq(ghprReports.id, report.id));

    await db.insert(entityHistory).values({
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
