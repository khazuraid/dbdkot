import { and, asc, eq, sql } from 'drizzle-orm';
import { type DB, getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions, kelurahan, reportsRS } from '@/db/schema';
import { audit } from '@/lib/audit';
import { encryptPii, hashPii } from '@/lib/crypto';
import { roleProfilesInstitutionFilter } from '@/lib/permissions';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { findPuskesmasByKelurahan } from './assignment';
import { ensureDinkesInstitution, getPuskesmasRtRwStatus } from './master';
import { notifySubmittedReport } from './notify';
import {
    findActiveReportByNikHash,
    findNikConflict,
    formatDuplicateNikMessage,
    getPatientDbdHistoryByNikHash,
    isNikUniqueViolation,
    lockNikHashInTransaction,
} from './report-nik';

// Re-exported so server callers keep importing from the domain module while
// client forms import the same schema without the DB client (form-contracts.ts).
export {
    type CreateReportInput,
    calculateAgeFromBirthDate,
    createReportSchema,
    normalizeRtRw,
} from './form-contracts';

import {
    type CreateReportInput,
    calculateAgeFromBirthDate,
    normalizeRtRw,
} from './form-contracts';

export type CreateReportResult =
    | {
          ok: true;
          id: string;
          reportNumber: string;
          crossBorder?: boolean;
          isDraft?: boolean;
          episodeNumber?: number | null;
      }
    | { ok: false; error: string; duplicateNik?: boolean };

/**
 * Sequence from the highest existing number of the day, not from count(*):
 * a deleted report or a rejected insert leaves a gap, and count(*) would hand
 * the same number out twice until the unique index rejects it.
 */
async function nextReportNumber(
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
    const [row] = await runner
        .select({
            last: sql<string | null>`max(${reportsRS.reportNumber})`,
        })
        .from(reportsRS)
        .where(sql`${reportsRS.reportNumber} like ${`${prefix}-${stamp}-%`}`);

    const tail = row?.last?.split('-').pop();
    const lastSeq = tail && /^\d+$/.test(tail) ? Number(tail) : 0;

    return `${prefix}-${stamp}-${String(lastSeq + 1).padStart(4, '0')}`;
}

export async function isCityCrossBorder(
    kota: string | null | undefined,
): Promise<boolean> {
    const cleanKota = (kota ?? '').trim();
    if (!cleanKota) return false;
    await ensureDatabaseSchema();
    const db = getDb();
    const [[{ cnt: localKelurahanMatches }], [{ totalKelurahan }]] =
        await Promise.all([
            db
                .select({ cnt: sql<number>`count(*)::int` })
                .from(kelurahan)
                .where(
                    sql`lower(btrim(${kelurahan.kota})) = lower(btrim(${cleanKota}))`,
                ),
            db
                .select({ totalKelurahan: sql<number>`count(*)::int` })
                .from(kelurahan),
        ]);

    return totalKelurahan > 0 && localKelurahanMatches === 0;
}

/**
 * Creates a report and triggers automatic Puskesmas / Cross-border routing.
 */
export async function createReport(
    actor: Actor,
    input: CreateReportInput,
): Promise<CreateReportResult> {
    const allowedRoles: Actor['role'][] = [
        'RUMAH_SAKIT',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    ];
    if (!allowedRoles.includes(actor.role)) {
        return {
            ok: false,
            error: 'Anda tidak berwenang melaporkan kasus.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const isDinkesActor = actor.role === 'DINKES' || actor.role === 'ADMIN';
    let institutionId = scopeToInstitution(actor) ?? actor.institutionId;

    if (!institutionId && isDinkesActor) {
        const dinkesInst = await ensureDinkesInstitution();
        institutionId = dinkesInst.id;
    }

    if (!institutionId) {
        return {
            ok: false,
            error: 'Akun Anda belum terhubung ke instansi kesehatan.',
        };
    }

    let [institution] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
            city: institutions.city,
        })
        .from(institutions)
        .where(eq(institutions.id, institutionId))
        .limit(1);

    if (!institution && isDinkesActor) {
        const fallbackInst = await ensureDinkesInstitution();
        institution = fallbackInst;
        institutionId = fallbackInst.id;
    }

    if (
        !institution ||
        (!isDinkesActor &&
            institution.type !== 'RUMAH_SAKIT' &&
            institution.type !== 'PUSKESMAS')
    ) {
        return {
            ok: false,
            error: 'Instansi pelapor tidak valid.',
        };
    }

    const isPuskesmasActor =
        actor.role === 'PUSKESMAS' ||
        (institution.type === 'PUSKESMAS' &&
            roleProfilesInstitutionFilter(actor.roleProfiles ?? []) ===
                'PUSKESMAS');

    // Puskesmas accounts must configure RT/RW counts for their coverage first.
    if (isPuskesmasActor) {
        const rtRwStatus = await getPuskesmasRtRwStatus(institutionId);
        if (!rtRwStatus.isComplete) {
            return {
                ok: false,
                error: 'Lengkapi data jumlah RW dan RT wilayah kerja Puskesmas Anda di menu Pengaturan sebelum membuat laporan kasus baru.',
            };
        }
    }

    // Determine reporting source without allowing RUMAH_SAKIT to spoof PUSKESMAS_POLI.
    let sourceType: 'RS' | 'PUSKESMAS_POLI' | 'DINKES';
    let sourceInstitutionId: string | null = null;
    let sourceFacilityName: string | null = null;

    if (actor.role === 'RUMAH_SAKIT') {
        sourceType = 'RS';
        sourceInstitutionId = institution.id;
        sourceFacilityName = institution.name;
    } else if (isPuskesmasActor) {
        sourceType = input.sourceType === 'RS' ? 'RS' : 'PUSKESMAS_POLI';
        if (sourceType === 'RS') {
            const rsResolved = await resolveActiveHospitalSource({
                sourceInstitutionId: input.sourceInstitutionId,
                sourceFacilityName: input.sourceFacilityName,
            });
            if (input.sourceInstitutionId && !rsResolved.foundById) {
                return {
                    ok: false,
                    error: 'Rumah sakit sumber yang dipilih tidak ditemukan.',
                };
            }
            if (
                !rsResolved.sourceInstitutionId &&
                !rsResolved.sourceFacilityName &&
                !input.isDraft
            ) {
                return {
                    ok: false,
                    error: 'Pilih Rumah Sakit dari daftar atau ketik nama Rumah Sakit sumber pelaporan.',
                };
            }
            sourceInstitutionId = rsResolved.sourceInstitutionId;
            sourceFacilityName = rsResolved.sourceFacilityName;
        } else {
            sourceInstitutionId = institution.id;
            sourceFacilityName = institution.name;
        }
    } else {
        // DINKES or ADMIN
        sourceType =
            input.sourceType === 'PUSKESMAS_POLI'
                ? 'PUSKESMAS_POLI'
                : input.sourceType === 'RS'
                  ? 'RS'
                  : 'DINKES';
        if (sourceType === 'RS') {
            const rsResolved = await resolveActiveHospitalSource({
                sourceInstitutionId: input.sourceInstitutionId,
                sourceFacilityName: input.sourceFacilityName,
            });
            if (rsResolved.foundById) {
                sourceInstitutionId = rsResolved.sourceInstitutionId;
                sourceFacilityName = rsResolved.sourceFacilityName;
            }
        } else if (
            sourceType === 'PUSKESMAS_POLI' &&
            input.sourceInstitutionId
        ) {
            const [pkm] = await db
                .select({ id: institutions.id, name: institutions.name })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.id, input.sourceInstitutionId),
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                )
                .limit(1);
            if (pkm) {
                sourceInstitutionId = pkm.id;
                sourceFacilityName = pkm.name;
            } else {
                sourceInstitutionId = null;
                sourceFacilityName = input.sourceFacilityName?.trim() || null;
            }
        } else if (sourceType === 'PUSKESMAS_POLI') {
            sourceInstitutionId = null;
            sourceFacilityName = input.sourceFacilityName?.trim() || null;
        }
    }

    const isCrossBorder = await isCityCrossBorder(input.kota);

    // If a Puskesmas creates the report, only auto-accept to itself when the
    // patient's kelurahan actually belongs to that Puskesmas (or is unclaimed);
    // if the kelurahan belongs to a neighboring Puskesmas in the same city,
    // leave status as SUBMITTED so notifySubmittedReport routes it there.
    const matchedPuskesmas =
        !isCrossBorder && isPuskesmasActor
            ? await findPuskesmasByKelurahan(input.kelurahan)
            : null;
    const isDirectSelfAccept =
        !isCrossBorder &&
        isPuskesmasActor &&
        (!matchedPuskesmas || matchedPuskesmas.id === institutionId);

    const reportPrefix: 'PKM' | 'RS' | 'DK' =
        sourceType === 'PUSKESMAS_POLI'
            ? 'PKM'
            : sourceType === 'DINKES'
              ? 'DK'
              : 'RS';

    const initialStatus = input.isDraft
        ? ('DRAFT' as const)
        : isCrossBorder
          ? ('CROSS_BORDER_PENDING' as const)
          : isDirectSelfAccept
            ? ('ASSIGNED_ACCEPTED' as const)
            : ('SUBMITTED' as const);

    const computedAge = calculateAgeFromBirthDate(input.patientBirthDate).years;
    const now = new Date();

    const normalizedCaseType =
        input.caseType === 'DHF' ? 'DENGUE' : input.caseType;

    const baseValues = {
        patientNameEncrypted: encryptPii(input.patientName),
        patientNikEncrypted: input.patientNik
            ? encryptPii(input.patientNik)
            : null,
        patientNikHash: input.patientNik ? hashPii(input.patientNik) : null,
        patientBirthDate: input.patientBirthDate,
        patientAddressEncrypted: encryptPii(input.patientAddress),
        patientAge: computedAge,
        patientGender: input.patientGender,
        caseType: normalizedCaseType,
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        kota: input.kota,
        provinsi: input.provinsi,
        rt: normalizeRtRw(input.rt) ?? null,
        rw: normalizeRtRw(input.rw) ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        sourceType,
        sourceInstitutionId,
        sourceFacilityName,
        phoneNumberEncrypted: input.phoneNumber
            ? encryptPii(input.phoneNumber)
            : null,
        admissionDate: input.admissionDate,
        symptomOnsetDate: input.symptomOnsetDate ?? null,
        diagnosisDate: input.diagnosisDate ?? null,
        dischargeDate:
            input.dischargeStatus === 'MASIH_DIRAWAT'
                ? null
                : (input.dischargeDate ?? null),
        dischargeStatus: input.dischargeStatus ?? null,
        plateletCount: input.plateletCount ?? null,
        hematocrit:
            input.hematocrit !== undefined ? String(input.hematocrit) : null,
        dengueBlot: input.ns1Result ?? null,
        igm: input.igmResult ?? null,
        igg: input.iggResult ?? null,
        diagnosis: input.diagnosis || null,
        institutionId,
        assignedPuskesmasId:
            !input.isDraft && isDirectSelfAccept ? institutionId : null,
        assignedToId:
            !input.isDraft && isDirectSelfAccept ? actor.userId : null,
        assignedAt: !input.isDraft && isDirectSelfAccept ? now : null,
        acceptedAt: !input.isDraft && isDirectSelfAccept ? now : null,
        crossBorderTargetCity: isCrossBorder ? input.kota : null,
        createdById: actor.userId,
        status: initialStatus,
    };

    const txResult = await db.transaction(
        async (
            tx,
        ): Promise<
            | {
                  ok: true;
                  id: string;
                  reportNumber: string;
                  episodeNumber: number | null;
              }
            | { ok: false; error: string; duplicateNik?: boolean }
        > => {
            if (baseValues.patientNikHash) {
                await lockNikHashInTransaction(tx, baseValues.patientNikHash);
                const conflict = await findNikConflict(
                    tx,
                    baseValues.patientNikHash,
                    baseValues.admissionDate,
                );
                if (conflict) {
                    return {
                        ok: false,
                        duplicateNik: true,
                        error: conflict.message,
                    };
                }
            }

            let candidateNumber = await nextReportNumber(reportPrefix, tx);
            let createdRow: { id: string } | undefined;

            for (let attempt = 0; attempt < 5; attempt++) {
                try {
                    const [row] = await tx.transaction(async (sp) =>
                        sp
                            .insert(reportsRS)
                            .values({
                                ...baseValues,
                                reportNumber: candidateNumber,
                            })
                            .returning({ id: reportsRS.id }),
                    );
                    createdRow = row;
                    break;
                } catch (error) {
                    if (isNikUniqueViolation(error)) {
                        const existing = baseValues.patientNikHash
                            ? await findActiveReportByNikHash(
                                  tx,
                                  baseValues.patientNikHash,
                              )
                            : null;
                        return {
                            ok: false,
                            duplicateNik: true,
                            error: existing
                                ? formatDuplicateNikMessage(existing)
                                : 'NIK ini sudah terdaftar pada laporan lain dan tidak dapat diinput ganda.',
                        };
                    }
                    if (!isUniqueViolation(error) || attempt === 4) {
                        throw error;
                    }
                    candidateNumber = await nextReportNumber(reportPrefix, tx);
                }
            }

            if (!createdRow) {
                return { ok: false, error: 'Laporan gagal disimpan.' };
            }

            let episodeNumber: number | null = null;
            if (baseValues.patientNikHash && !input.isDraft) {
                const history = await getPatientDbdHistoryByNikHash(
                    tx,
                    baseValues.patientNikHash,
                    { currentReportId: createdRow.id },
                );
                episodeNumber = history.currentEpisodeNumber;
            }

            return {
                ok: true,
                id: createdRow.id,
                reportNumber: candidateNumber,
                episodeNumber,
            };
        },
    );

    if (!txResult.ok) {
        return txResult;
    }

    const { id: insertedId, reportNumber, episodeNumber } = txResult;

    await audit({
        actor,
        action: 'CREATE',
        entityType: 'REPORT_RS',
        entityId: insertedId,
        changes: {
            reportNumber: { from: null, to: reportNumber },
            status: { from: null, to: initialStatus },
            sourceType: { from: null, to: sourceType },
        },
    });

    if (!input.isDraft) {
        await notifySubmittedReport({
            reportId: insertedId,
            reportNumber,
            patientNik: input.patientNik ?? null,
            patientName: input.patientName,
            patientAddress: input.patientAddress,
            patientPhone: input.phoneNumber ?? null,
            caseType: normalizedCaseType,
            admissionDate: input.admissionDate,
            kelurahan: input.kelurahan,
            kecamatan: input.kecamatan,
            rt: baseValues.rt,
            rw: baseValues.rw,
            kota: input.kota,
            isCrossBorder,
            isPuskesmasPoli: sourceType === 'PUSKESMAS_POLI',
            isDirectlyAccepted: isDirectSelfAccept,
            reporterRole: actor.role,
            sourceFacilityName,
            hasCoordinates:
                input.latitude !== undefined && input.longitude !== undefined,
        });
    }

    return {
        ok: true,
        id: insertedId,
        reportNumber,
        crossBorder: isCrossBorder,
        isDraft: Boolean(input.isDraft),
        episodeNumber,
    };
}

/** Resolves an active Rumah Sakit institution by ID or case-insensitive name. */
export async function resolveActiveHospitalSource(params: {
    sourceInstitutionId?: string | null;
    sourceFacilityName?: string | null;
}): Promise<{
    foundById: boolean;
    sourceInstitutionId: string | null;
    sourceFacilityName: string | null;
}> {
    const db = getDb();
    if (params.sourceInstitutionId) {
        const [rs] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.id, params.sourceInstitutionId),
                    eq(institutions.type, 'RUMAH_SAKIT'),
                    eq(institutions.isActive, true),
                ),
            )
            .limit(1);
        if (!rs) {
            return {
                foundById: false,
                sourceInstitutionId: null,
                sourceFacilityName: null,
            };
        }
        return {
            foundById: true,
            sourceInstitutionId: rs.id,
            sourceFacilityName: rs.name,
        };
    }

    const cleanName = params.sourceFacilityName?.trim();
    if (cleanName) {
        const [matchedRs] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'RUMAH_SAKIT'),
                    eq(institutions.isActive, true),
                    sql`lower(btrim(${institutions.name})) = lower(btrim(${cleanName}))`,
                ),
            )
            .limit(1);
        if (matchedRs) {
            return {
                foundById: true,
                sourceInstitutionId: matchedRs.id,
                sourceFacilityName: matchedRs.name,
            };
        }
        return {
            foundById: true,
            sourceInstitutionId: null,
            sourceFacilityName: cleanName,
        };
    }

    return {
        foundById: true,
        sourceInstitutionId: null,
        sourceFacilityName: null,
    };
}

/** Puskesmas that will receive a report for this kelurahan, for the preview hint. */
export async function resolvePuskesmas(kelurahanName: string) {
    const [row] = await getDb()
        .select({ id: institutions.id, name: institutions.name })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'PUSKESMAS'),
                eq(institutions.isActive, true),
                sql`exists (select 1 from unnest(${institutions.kelurahanList}) k where lower(btrim(k)) = lower(btrim(${kelurahanName})))`,
            ),
        )
        .orderBy(asc(institutions.id))
        .limit(1);

    return row ?? null;
}

/** postgres.js surfaces SQLSTATE 23505 directly or on `cause`. */
function isUniqueViolation(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const err = error as { code?: unknown; cause?: { code?: unknown } };
    return err.code === '23505' || err.cause?.code === '23505';
}
