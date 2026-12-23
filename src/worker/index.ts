import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { type Job, Worker } from 'bullmq';
import {
    and,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    ne,
    notInArray,
} from 'drizzle-orm';
import { andAll } from '@/db/sql-helpers';
import ExcelJS from 'exceljs';
import { closeDb, getDb } from '@/db';
import {
    foggingCycles,
    ghprReports,
    ghprVarDoses,
    institutions,
    leptoWeeklyMonitorings,
    reportsRS,
    users,
} from '@/db/schema';
import { decryptPii } from '@/lib/crypto';
import {
    assignReportByKelurahan,
    findOverdueReportIds,
    findUnassignedReportIds,
} from '@/lib/domain/assignment';
import { buildReportExport, type ExportRow } from '@/lib/domain/export';
import { formatGhprExposureLabel } from '@/lib/domain/ghpr-labels';
import { previousWeekWib } from '@/lib/domain/lepto-labels';
import { dispatchWaJobDirect, insertNotifications } from '@/lib/domain/notify';
import { puskesmasProgramOfficerSql } from '@/lib/domain/program-officers';
import {
    buildWaGhprMessage,
    buildWaLeptoMessage,
    buildWaReportMessage,
} from '@/lib/domain/wa-templates';
import type {
    AiWebhookDispatchJob,
    AssignJob,
    ClusterDetectorJob,
    ExportJob,
    FoggingSchedulerJob,
    NotifyJob,
    SlaJob,
    WhatsAppDispatchJob,
} from '@/lib/queue';
import {
    clearWaWorkerHeartbeat,
    enqueueWhatsAppDispatch,
    publishWaWorkerHeartbeat,
} from '@/lib/queue';
import { QUEUE_NAMES, redisConnection } from '@/lib/queue/connection';
import { sanitizeExcelCell } from '@/lib/security';
import { findSpatialClusterMatches } from '@/lib/spatial-cluster';

/**
 * Scheduled reminders used to be pushed straight onto the queue and swallowed
 * with `.catch(() => undefined)`. When Redis or the worker was unavailable the
 * reminder vanished without a row in `wa_dispatches` and without a log line —
 * worst of all for VAR dose reminders, which are time-critical. This keeps the
 * queue as the fast path but falls back to a direct dispatch that always writes
 * its own audit row.
 */
async function sendSlaWaWithFallback(job: WhatsAppDispatchJob): Promise<void> {
    try {
        await enqueueWhatsAppDispatch(job);
    } catch (err) {
        console.error(
            '[worker] gagal enqueue WA terjadwal, kirim langsung:',
            err,
        );
        try {
            await dispatchWaJobDirect(job);
        } catch (directErr) {
            console.error(
                '[worker] gagal kirim WA terjadwal (langsung):',
                directErr,
            );
        }
    }
}

function decryptPiiSafe(encrypted: string | null | undefined): string | null {
    if (!encrypted) return null;
    try {
        const plain = decryptPii(encrypted).trim();
        return plain || null;
    } catch {
        return null;
    }
}

/**
 * Worker process. Started with `npm run worker`, never inside the Next server.
 */

async function handleAssign(job: Job<AssignJob>) {
    if (typeof job.data?.reportId !== 'string' || !job.data.reportId) {
        throw new Error('assign job missing reportId');
    }

    const result = await assignReportByKelurahan(job.data.reportId);

    if (result.assigned) {
        const [rep] = await getDb()
            .select({
                reportNumber: reportsRS.reportNumber,
                patientNikEncrypted: reportsRS.patientNikEncrypted,
                patientNameEncrypted: reportsRS.patientNameEncrypted,
                patientAddressEncrypted: reportsRS.patientAddressEncrypted,
                phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
                caseType: reportsRS.caseType,
                admissionDate: reportsRS.admissionDate,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                sourceFacilityName: reportsRS.sourceFacilityName,
            })
            .from(reportsRS)
            .where(eq(reportsRS.id, job.data.reportId))
            .limit(1);
        const reportLabel = rep?.reportNumber ?? job.data.reportId;
        const kelNote = rep?.kelurahan ? ` (Kel. ${rep.kelurahan})` : '';

        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: result.puskesmasId,
                program: 'DBD',
            },
            {
                title: 'Laporan baru ditugaskan',
                message: `Laporan ${reportLabel}${kelNote} menunggu verifikasi Puskesmas (SLA 24 jam).`,
                type: 'ASSIGNMENT',
                entityType: 'REPORT_RS',
                entityId: job.data.reportId,
            },
        );

        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: result.puskesmasId,
            reportRSId: job.data.reportId,
            eventKind: 'ASSIGNMENT',
            message: buildWaReportMessage({
                eventKind: 'ASSIGNMENT',
                reportId: job.data.reportId,
                reportNumber: reportLabel,
                patientNik: decryptPiiSafe(rep?.patientNikEncrypted),
                patientName: decryptPiiSafe(rep?.patientNameEncrypted),
                patientAddress: decryptPiiSafe(rep?.patientAddressEncrypted),
                patientPhone: decryptPiiSafe(rep?.phoneNumberEncrypted),
                caseType: rep?.caseType,
                admissionDate: rep?.admissionDate,
                kelurahan: rep?.kelurahan,
                kecamatan: rep?.kecamatan,
                kota: rep?.kota,
                rt: rep?.rt,
                rw: rep?.rw,
                sourceFacilityName: rep?.sourceFacilityName,
                statusOrSla:
                    'Ditugaskan ke Puskesmas — mohon verifikasi sebelum batas SLA 24 jam',
            }),
        });
    }

    return result;
}

async function handleSla(job: Job<SlaJob>) {
    const phase = job.data.phase ?? 'ASSIGN_BREACH_24H';

    if (phase === 'LEPTO_WEEKLY_REMINDER') {
        return handleLeptoWeeklyReminder();
    }

    if (phase === 'AI_RADAR_SWEEP') {
        const { runAiRadarSweep } = await import('@/lib/domain/ai-radar');
        const res = await runAiRadarSweep();
        return {
            sweepDurationMs: res.sweepDurationMs,
            alertsUpserted: res.alertsUpserted,
            alertsResolved: res.alertsResolved,
            purgedCount: res.purgedCount,
        };
    }

    if (
        (phase === 'GHPR_SLA_24H' ||
            phase === 'GHPR_VAR_H1' ||
            phase === 'GHPR_VAR_DAY0' ||
            phase === 'GHPR_OBS_14D') &&
        job.data.ghprReportId
    ) {
        const db = getDb();
        const [ghpr] = await db
            .select()
            .from(ghprReports)
            .where(eq(ghprReports.id, job.data.ghprReportId))
            .limit(1);

        if (!ghpr) return { checked: 1, reminded: 0 };

        const targetInstitutionId =
            phase === 'GHPR_VAR_H1' || phase === 'GHPR_VAR_DAY0'
                ? (ghpr.rabiesCenterInstitutionId ?? ghpr.assignedPuskesmasId)
                : ghpr.assignedPuskesmasId;

        const identity = {
            ghprReportId: ghpr.id,
            reportNumber: ghpr.reportNumber,
            patientNik: decryptPiiSafe(ghpr.patientNikEncrypted),
            patientName: decryptPiiSafe(ghpr.patientNameEncrypted),
            patientAddress: decryptPiiSafe(ghpr.patientAddressEncrypted),
            patientPhonePrimary: decryptPiiSafe(ghpr.phonePrimaryEncrypted),
            patientPhoneSecondary: decryptPiiSafe(ghpr.phoneSecondaryEncrypted),
            kelurahan: ghpr.kelurahan,
            kecamatan: ghpr.kecamatan,
            rt: ghpr.rt,
            rw: ghpr.rw,
            kota: ghpr.kota,
            animalInfo: `${ghpr.animalType} (${ghpr.animalOwnership})`,
            exposureCategoryLabel: formatGhprExposureLabel(
                ghpr.exposureCategory,
                ghpr.isHighRiskWound,
            ),
            treatmentDate: ghpr.treatmentDate,
            incidentAt: ghpr.incidentAt,
            sourceFacilityName: ghpr.sourceFacilityName,
        };

        if (phase === 'GHPR_SLA_24H') {
            if (ghpr.status !== 'ASSIGNED' || ghpr.puskesmasReviewedAt) {
                return { checked: 1, reminded: 0 };
            }
            if (ghpr.assignedPuskesmasId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: ghpr.assignedPuskesmasId,
                        program: 'GHPR',
                    },
                    {
                        title: 'GHPR melewati SLA 24 jam',
                        message: `Laporan GHPR ${ghpr.reportNumber} belum ditinjau Puskesmas dalam 24 jam.`,
                        type: 'GHPR_SLA_BREACH',
                        entityType: 'GHPR_REPORT',
                        entityId: ghpr.id,
                    },
                );
                await sendSlaWaWithFallback({
                    recipientPhone: '',
                    recipientRole: 'PUSKESMAS',
                    institutionId: ghpr.assignedPuskesmasId,
                    ghprReportId: ghpr.id,
                    eventKind: 'GHPR_SLA_BREACH',
                    message: buildWaGhprMessage({
                        eventKind: 'GHPR_SLA_BREACH',
                        includeReplyInstructions: false,
                        ...identity,
                        statusOrSla:
                            'Melewati SLA 24 jam — mohon segera terima atau kembalikan dengan catatan',
                    }),
                });
            }
            await insertNotifications(
                { kind: 'ROLE', role: 'DINKES', program: 'GHPR' },
                {
                    title: 'Eskalasi GHPR SLA 24 jam',
                    message: `Kasus GHPR ${ghpr.reportNumber} melewati SLA respon Puskesmas 24 jam.`,
                    type: 'GHPR_SLA_BREACH',
                    entityType: 'GHPR_REPORT',
                    entityId: ghpr.id,
                },
            );
            return { checked: 1, reminded: 1 };
        }

        if (phase === 'GHPR_VAR_H1' || phase === 'GHPR_VAR_DAY0') {
            if (!job.data.doseId || !targetInstitutionId) {
                return { checked: 1, reminded: 0 };
            }
            const [dose] = await db
                .select()
                .from(ghprVarDoses)
                .where(eq(ghprVarDoses.id, job.data.doseId))
                .limit(1);
            if (dose?.status !== 'SCHEDULED') {
                return { checked: 1, reminded: 0 };
            }
            const eventKind =
                phase === 'GHPR_VAR_H1'
                    ? 'GHPR_VAR_REMINDER_H1'
                    : 'GHPR_VAR_DAY0';
            const [targetInst] = await db
                .select({ type: institutions.type })
                .from(institutions)
                .where(eq(institutions.id, targetInstitutionId))
                .limit(1);
            const targetRecipientRole =
                targetInst?.type === 'RUMAH_SAKIT'
                    ? 'RUMAH_SAKIT'
                    : 'PUSKESMAS';
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: targetInstitutionId,
                    program: 'GHPR',
                },
                {
                    title:
                        phase === 'GHPR_VAR_H1'
                            ? `Pengingat H-1 VAR (${dose.dayLabel})`
                            : `Jadwal VAR Hari Ini (${dose.dayLabel})`,
                    message: `Pasien GHPR ${ghpr.reportNumber} terjadwal ${dose.doseType} dosis ${dose.dayLabel}.`,
                    type: eventKind,
                    entityType: 'GHPR_REPORT',
                    entityId: ghpr.id,
                },
            );
            await sendSlaWaWithFallback({
                recipientPhone: '',
                recipientRole: targetRecipientRole,
                institutionId: targetInstitutionId,
                ghprReportId: ghpr.id,
                eventKind,
                message: buildWaGhprMessage({
                    eventKind,
                    ...identity,
                    varSummary: `${dose.doseType} · ${dose.dayLabel} (${dose.doseCount} dosis)`,
                }),
            });
            return { checked: 1, reminded: 1 };
        }

        if (phase === 'GHPR_OBS_14D') {
            if (
                ghpr.observationResult !== 'NOT_STARTED' &&
                ghpr.observationResult !== 'OBSERVING'
            ) {
                return { checked: 1, reminded: 0 };
            }
            if (ghpr.assignedPuskesmasId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: ghpr.assignedPuskesmasId,
                        program: 'GHPR',
                    },
                    {
                        title: 'Evaluasi Observasi HPR H-14',
                        message: `Masa observasi 14 hari HPR untuk kasus ${ghpr.reportNumber} telah tercapai. Perbarui hasil observasi.`,
                        type: 'GHPR_OBS_14D',
                        entityType: 'GHPR_REPORT',
                        entityId: ghpr.id,
                    },
                );
                await sendSlaWaWithFallback({
                    recipientPhone: '',
                    recipientRole: 'PUSKESMAS',
                    institutionId: ghpr.assignedPuskesmasId,
                    ghprReportId: ghpr.id,
                    eventKind: 'GHPR_OBS_14D_REMINDER',
                    message: buildWaGhprMessage({
                        eventKind: 'GHPR_OBS_14D_REMINDER',
                        ...identity,
                    }),
                });
            }
            return { checked: 1, reminded: 1 };
        }
    }

    if (
        (phase === 'PE_BREACH_72H' || phase === 'PE_WARNING_12H') &&
        job.data.reportId
    ) {
        const [row] = await getDb()
            .select({
                reportNumber: reportsRS.reportNumber,
                patientNikEncrypted: reportsRS.patientNikEncrypted,
                patientNameEncrypted: reportsRS.patientNameEncrypted,
                patientAddressEncrypted: reportsRS.patientAddressEncrypted,
                phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
                caseType: reportsRS.caseType,
                admissionDate: reportsRS.admissionDate,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                sourceFacilityName: reportsRS.sourceFacilityName,
                status: reportsRS.status,
                assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            })
            .from(reportsRS)
            .where(eq(reportsRS.id, job.data.reportId))
            .limit(1);

        if (
            !row ||
            (row.status !== 'ASSIGNED_ACCEPTED' &&
                row.status !== 'PE_IN_PROGRESS')
        ) {
            return { checked: 1, reminded: 0 };
        }

        const patientIdentity = {
            patientNik: decryptPiiSafe(row.patientNikEncrypted),
            patientName: decryptPiiSafe(row.patientNameEncrypted),
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            patientPhone: decryptPiiSafe(row.phoneNumberEncrypted),
            caseType: row.caseType,
            admissionDate: row.admissionDate,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            rt: row.rt,
            rw: row.rw,
            sourceFacilityName: row.sourceFacilityName,
        };

        if (phase === 'PE_WARNING_12H') {
            if (row.assignedPuskesmasId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: row.assignedPuskesmasId,
                        program: 'DBD',
                    },
                    {
                        title: 'Peringatan SLA PE 12 jam',
                        message: `Investigasi PE untuk ${row.reportNumber} tersisa 12 jam sebelum batas SLA 72 jam.`,
                        type: 'PE_SLA_WARNING',
                        entityType: 'REPORT_RS',
                        entityId: job.data.reportId,
                    },
                );
                await sendSlaWaWithFallback({
                    recipientPhone: '',
                    recipientRole: 'PUSKESMAS',
                    institutionId: row.assignedPuskesmasId,
                    reportRSId: job.data.reportId,
                    eventKind: 'PE_SLA_WARNING_12H',
                    message: buildWaReportMessage({
                        eventKind: 'PE_SLA_WARNING_12H',
                        reportId: job.data.reportId,
                        reportNumber: row.reportNumber,
                        ...patientIdentity,
                        statusOrSla:
                            'Tersisa 12 jam sebelum batas SLA PE 72 jam — mohon segera lengkapi laporan PE',
                    }),
                });
            }
            return { checked: 1, reminded: 1 };
        }

        if (row.assignedPuskesmasId) {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: row.assignedPuskesmasId,
                    program: 'DBD',
                },
                {
                    title: 'PE melewati SLA 72 jam',
                    message: `Investigasi PE untuk ${row.reportNumber} belum disubmit dalam 72 jam.`,
                    type: 'PE_SLA_BREACH',
                    entityType: 'REPORT_RS',
                    entityId: job.data.reportId,
                },
            );
            await sendSlaWaWithFallback({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: row.assignedPuskesmasId,
                reportRSId: job.data.reportId,
                eventKind: 'PE_SLA_WARNING',
                message: buildWaReportMessage({
                    eventKind: 'PE_SLA_WARNING',
                    reportId: job.data.reportId,
                    reportNumber: row.reportNumber,
                    ...patientIdentity,
                    statusOrSla:
                        'Investigasi PE melewati batas SLA 72 jam — mohon segera lengkapi laporan PE',
                }),
            });
        }
        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: 'Eskalasi PE SLA 72 jam',
                message: `PE kasus ${row.reportNumber} melewati batas 72 jam sejak diterima Puskesmas.`,
                type: 'PE_SLA_BREACH',
                entityType: 'REPORT_RS',
                entityId: job.data.reportId,
            },
        );
        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'DINKES',
            reportRSId: job.data.reportId,
            eventKind: 'PE_SLA_WARNING',
            message: buildWaReportMessage({
                eventKind: 'PE_SLA_WARNING',
                reportId: job.data.reportId,
                reportNumber: row.reportNumber,
                ...patientIdentity,
                statusOrSla:
                    'Eskalasi Dinkes: laporan PE belum disubmit Puskesmas (>72 jam)',
            }),
        });
        return { checked: 1, reminded: 1 };
    }

    const ids = job.data.reportId
        ? [job.data.reportId]
        : await findOverdueReportIds();
    let reminded = 0;

    for (const reportId of ids) {
        const [row] = await getDb()
            .select({
                reportNumber: reportsRS.reportNumber,
                patientNikEncrypted: reportsRS.patientNikEncrypted,
                patientNameEncrypted: reportsRS.patientNameEncrypted,
                patientAddressEncrypted: reportsRS.patientAddressEncrypted,
                phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
                caseType: reportsRS.caseType,
                admissionDate: reportsRS.admissionDate,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                sourceFacilityName: reportsRS.sourceFacilityName,
                status: reportsRS.status,
                reviewedAt: reportsRS.puskesmasReviewedAt,
                assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            })
            .from(reportsRS)
            .where(eq(reportsRS.id, reportId))
            .limit(1);

        if (row?.status !== 'ASSIGNED' || row.reviewedAt) {
            continue;
        }

        const patientIdentity = {
            patientNik: decryptPiiSafe(row.patientNikEncrypted),
            patientName: decryptPiiSafe(row.patientNameEncrypted),
            patientAddress: decryptPiiSafe(row.patientAddressEncrypted),
            patientPhone: decryptPiiSafe(row.phoneNumberEncrypted),
            caseType: row.caseType,
            admissionDate: row.admissionDate,
            kelurahan: row.kelurahan,
            kecamatan: row.kecamatan,
            kota: row.kota,
            rt: row.rt,
            rw: row.rw,
            sourceFacilityName: row.sourceFacilityName,
        };

        if (phase === 'ASSIGN_WARNING_6H') {
            if (row.assignedPuskesmasId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: row.assignedPuskesmasId,
                        program: 'DBD',
                    },
                    {
                        title: 'Peringatan SLA 18 jam',
                        message: `Laporan ${row.reportNumber} tersisa 6 jam sebelum eskalasi SLA 24 jam.`,
                        type: 'SLA_WARNING',
                        entityType: 'REPORT_RS',
                        entityId: reportId,
                    },
                );
                await sendSlaWaWithFallback({
                    recipientPhone: '',
                    recipientRole: 'PUSKESMAS',
                    institutionId: row.assignedPuskesmasId,
                    reportRSId: reportId,
                    eventKind: 'SLA_WARNING_6H',
                    message: buildWaReportMessage({
                        eventKind: 'SLA_WARNING_6H',
                        reportId,
                        reportNumber: row.reportNumber,
                        ...patientIdentity,
                        statusOrSla:
                            'Tersisa 6 jam sebelum batas verifikasi SLA 24 jam',
                    }),
                });
            }
            reminded++;
            continue;
        }

        if (row.assignedPuskesmasId) {
            await insertNotifications(
                {
                    kind: 'INSTITUTION',
                    institutionId: row.assignedPuskesmasId,
                    program: 'DBD',
                },
                {
                    title: 'Laporan melewati SLA 24 jam',
                    message: `Laporan ${row.reportNumber} belum diterima dalam 24 jam.`,
                    type: 'SLA_BREACH',
                    entityType: 'REPORT_RS',
                    entityId: reportId,
                },
            );
            await sendSlaWaWithFallback({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: row.assignedPuskesmasId,
                reportRSId: reportId,
                eventKind: 'SLA_ESCALATION_24H',
                message: buildWaReportMessage({
                    eventKind: 'SLA_ESCALATION_24H',
                    reportId,
                    reportNumber: row.reportNumber,
                    ...patientIdentity,
                    includeReplyInstructions: true,
                    statusOrSla:
                        'Melewati batas SLA 24 jam dan dieskalasikan ke Dinkes',
                }),
            });
        }

        await insertNotifications(
            { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
            {
                title: 'Eskalasi SLA 24 jam',
                message: `Laporan ${row.reportNumber} melewati tenggat penerimaan Puskesmas (24 jam).`,
                type: 'SLA_BREACH',
                entityType: 'REPORT_RS',
                entityId: reportId,
            },
        );
        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'DINKES',
            reportRSId: reportId,
            eventKind: 'SLA_ESCALATION_24H',
            message: buildWaReportMessage({
                eventKind: 'SLA_ESCALATION_24H',
                reportId,
                reportNumber: row.reportNumber,
                ...patientIdentity,
                includeReplyInstructions: false,
                statusOrSla:
                    'Eskalasi SLA 24 jam: laporan belum diterima Puskesmas',
            }),
        });

        reminded++;
    }

    return { checked: ids.length, reminded };
}

/**
 * Lampiran 6 reminder: runs Monday 08:00 WIB (`0 1 * * 1`), so it checks the
 * week that just ended (`previousWeekWib()`) rather than the new week that
 * started 8 hours ago.
 */
async function handleLeptoWeeklyReminder() {
    const db = getDb();
    const { year, weekNumber } = previousWeekWib();

    const pkmRows = await db
        .select({
            id: institutions.id,
            name: institutions.name,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'PUSKESMAS'),
                eq(institutions.isActive, true),
            ),
        );

    if (pkmRows.length === 0) {
        return { checked: 0, reminded: 0 };
    }

    const submitted = await db
        .select({ institutionId: leptoWeeklyMonitorings.institutionId })
        .from(leptoWeeklyMonitorings)
        .where(
            and(
                eq(leptoWeeklyMonitorings.year, year),
                eq(leptoWeeklyMonitorings.weekNumber, weekNumber),
                inArray(leptoWeeklyMonitorings.status, [
                    'SUBMITTED',
                    'VERIFIED',
                ]),
            ),
        );

    const submittedIds = new Set(submitted.map((r) => r.institutionId));
    let reminded = 0;

    for (const pkm of pkmRows) {
        if (submittedIds.has(pkm.id)) continue;

        // Only bother institutions that actually hold a zoonosis officer.
        const [officer] = await db
            .select({ id: users.id })
            .from(users)
            .where(
                and(
                    eq(users.institutionId, pkm.id),
                    puskesmasProgramOfficerSql('GHPR'),
                    eq(users.isActive, true),
                    eq(users.status, 'APPROVED'),
                ),
            )
            .limit(1);
        if (!officer) continue;

        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: pkm.id,
                program: 'LEPTO',
            },
            {
                title: `Laporan Mingguan Leptospirosis M${weekNumber}`,
                message: `Laporan mingguan (Lampiran 6) ${pkm.name} tahun ${year} minggu ${weekNumber} belum dikirim. Isi atau tandai NIHIL.`,
                type: 'LEPTO_WEEKLY_REMINDER',
                entityType: undefined,
                entityId: undefined,
            },
        );

        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: pkm.id,
            eventKind: 'LEPTO_WEEKLY_REMINDER',
            message: buildWaLeptoMessage({
                eventKind: 'LEPTO_WEEKLY_REMINDER',
                leptoReportId: '',
                reportNumber: `MINGGU-${year}-M${weekNumber}`,
                sourceFacilityName: pkm.name,
                statusOrSla: `Laporan mingguan (Lampiran 6) ${pkm.name} tahun ${year} minggu ${weekNumber} belum dikirim`,
                includeReplyInstructions: false,
                pathOverride: '/lepto/pemantauan',
            }),
        });

        reminded++;
    }

    return { checked: pkmRows.length, reminded };
}

async function handleReconcile() {
    const ids = await findUnassignedReportIds();
    const { enqueueAssign } = await import('@/lib/queue');

    let requeued = 0;
    for (const reportId of ids) {
        await enqueueAssign(reportId);
        requeued++;
    }

    return { found: ids.length, requeued };
}

async function handleNotify(job: Job<NotifyJob | AiWebhookDispatchJob>) {
    if ('kind' in job.data && job.data.kind === 'AI_WEBHOOK') {
        const { deliverAiWebhook } = await import('@/lib/domain/ai-webhook');
        const delivery = await deliverAiWebhook({
            endpointId: job.data.endpointId,
            event: job.data.event,
            payload: job.data.payload,
            alertKey: job.data.alertKey,
        });
        if (!delivery.ok && delivery.statusCode !== 400 && delivery.statusCode !== 401 && delivery.statusCode !== 403 && delivery.statusCode !== 404) {
            throw new Error(delivery.error ?? 'AI webhook delivery failed');
        }
        return delivery;
    }

    const data = job.data as NotifyJob;
    if (!data.userId) {
        throw new Error('notify job needs userId');
    }

    const count = await insertNotifications(
        { kind: 'USER', userId: data.userId },
        {
            title: data.title,
            message: data.message,
            type: data.type,
            entityType: data.entityType,
            entityId: data.entityId,
        },
    );

    return { delivered: count };
}

async function handleWhatsAppDispatch(job: Job<WhatsAppDispatchJob>) {
    const res = await dispatchWaJobDirect(job.data);

    // Surface retryable gateway failures (429, 5xx, network/timeout) to BullMQ
    // so the 3x exponential backoff policy executes. Persist already-succeeded
    // phones into job data so retries NEVER double-send even when cooldown is 0
    // or `bypassCooldown: true`.
    if (res.retryableError) {
        if (res.succeededPhones.length > 0) {
            const merged = Array.from(
                new Set([
                    ...(job.data.alreadySentPhones ?? []),
                    ...res.succeededPhones,
                ]),
            );
            await job.updateData({
                ...job.data,
                alreadySentPhones: merged,
            });
        }
        throw new Error(`Retryable WA gateway failure: ${res.retryableError}`);
    }

    return {
        sent: res.sentCount,
        failed: res.failedCount,
        fallback: res.fallbackCount,
        skipped: res.skippedCount,
        results: res.results,
    };
}

async function handleClusterDetector(job: Job<ClusterDetectorJob>) {
    const db = getDb();
    const EXCLUDED_CLUSTER_STATUSES = [
        'DRAFT',
        'REJECTED',
        'PUSKESMAS_REJECTED',
    ] as const;

    const [target] = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            patientNikEncrypted: reportsRS.patientNikEncrypted,
            patientNameEncrypted: reportsRS.patientNameEncrypted,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
            caseType: reportsRS.caseType,
            admissionDate: reportsRS.admissionDate,
            latitude: reportsRS.latitude,
            longitude: reportsRS.longitude,
            clusterId: reportsRS.clusterId,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            sourceFacilityName: reportsRS.sourceFacilityName,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            status: reportsRS.status,
            createdAt: reportsRS.createdAt,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, job.data.reportId))
        .limit(1);

    if (
        !target ||
        target.latitude === null ||
        target.longitude === null ||
        (EXCLUDED_CLUSTER_STATUSES as readonly string[]).includes(target.status)
    ) {
        return { matched: 0 };
    }

    const cutoff = new Date(target.createdAt.getTime() - 14 * 24 * 3600 * 1000);
    const candidates = await db
        .select({
            id: reportsRS.id,
            latitude: reportsRS.latitude,
            longitude: reportsRS.longitude,
            createdAt: reportsRS.createdAt,
            clusterId: reportsRS.clusterId,
        })
        .from(reportsRS)
        .where(
            andAll(
                ne(reportsRS.id, target.id),
                notInArray(reportsRS.status, [...EXCLUDED_CLUSTER_STATUSES]),
                isNotNull(reportsRS.latitude),
                isNotNull(reportsRS.longitude),
                gte(reportsRS.createdAt, cutoff),
            ),
        )
        .orderBy(desc(reportsRS.createdAt))
        .limit(500);

    const matches = findSpatialClusterMatches(
        {
            id: target.id,
            latitude: target.latitude,
            longitude: target.longitude,
            createdAt: target.createdAt,
        },
        // The query filters on `is not null`, but the column type stays
        // nullable, so the invariant is re-checked here instead of asserted.
        candidates.flatMap((c) =>
            c.latitude === null || c.longitude === null
                ? []
                : [
                      {
                          id: c.id,
                          latitude: c.latitude,
                          longitude: c.longitude,
                          createdAt: c.createdAt,
                          clusterId: c.clusterId,
                      },
                  ],
        ),
    );

    if (matches.neighbors.length === 0) {
        return { matched: 0 };
    }

    const clusterId =
        matches.existingClusterId ??
        target.clusterId ??
        `CL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${target.id.slice(0, 6).toUpperCase()}`;

    const idsToLink = [target.id, ...matches.neighbors.map((m) => m.id)];
    await db
        .update(reportsRS)
        .set({ clusterId, updatedAt: new Date() })
        .where(inArray(reportsRS.id, idsToLink));

    const clusterMessage = buildWaReportMessage({
        eventKind: 'CLUSTER_ALERT',
        reportId: target.id,
        reportNumber: target.reportNumber,
        patientNik: decryptPiiSafe(target.patientNikEncrypted),
        patientName: decryptPiiSafe(target.patientNameEncrypted),
        patientAddress: decryptPiiSafe(target.patientAddressEncrypted),
        patientPhone: decryptPiiSafe(target.phoneNumberEncrypted),
        caseType: target.caseType,
        admissionDate: target.admissionDate,
        kelurahan: target.kelurahan,
        kecamatan: target.kecamatan,
        kota: target.kota,
        rt: target.rt,
        rw: target.rw,
        sourceFacilityName: target.sourceFacilityName,
        clusterId,
        clusterNeighborCount: matches.neighbors.length,
        statusOrSla: `Terdeteksi klaster spasial <=100m (${matches.neighbors.length} kasus lain dalam 14 hari)`,
    });

    await insertNotifications(
        { kind: 'ROLE', role: 'DINKES', program: 'DBD' },
        {
            title: 'Klaster spasial <=100m terdeteksi',
            message: `Kasus ${target.reportNumber} (${target.kelurahan ?? '-'}) berada dalam radius <=100m dengan ${matches.neighbors.length} kasus lain (Klaster ${clusterId}).`,
            type: 'CLUSTER_ALERT',
            entityType: 'REPORT_RS',
            entityId: target.id,
        },
    );

    await sendSlaWaWithFallback({
        recipientPhone: '',
        recipientRole: 'DINKES',
        reportRSId: target.id,
        eventKind: 'CLUSTER_ALERT',
        message: clusterMessage,
    });

    if (target.assignedPuskesmasId) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: target.assignedPuskesmasId,
                program: 'DBD',
            },
            {
                title: 'Klaster spasial <=100m terdeteksi',
                message: `Kasus ${target.reportNumber} (${target.kelurahan ?? '-'}) berada dalam radius <=100m dengan ${matches.neighbors.length} kasus lain (Klaster ${clusterId}).`,
                type: 'CLUSTER_ALERT',
                entityType: 'REPORT_RS',
                entityId: target.id,
            },
        );
        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: target.assignedPuskesmasId,
            reportRSId: target.id,
            eventKind: 'CLUSTER_ALERT',
            message: clusterMessage,
        });
    }

    return { matched: matches.neighbors.length, clusterId };
}

async function handleFoggingScheduler(job: Job<FoggingSchedulerJob>) {
    const db = getDb();
    const [report] = await db
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            patientNikEncrypted: reportsRS.patientNikEncrypted,
            patientNameEncrypted: reportsRS.patientNameEncrypted,
            patientAddressEncrypted: reportsRS.patientAddressEncrypted,
            phoneNumberEncrypted: reportsRS.phoneNumberEncrypted,
            caseType: reportsRS.caseType,
            admissionDate: reportsRS.admissionDate,
            kelurahan: reportsRS.kelurahan,
            kecamatan: reportsRS.kecamatan,
            kota: reportsRS.kota,
            rt: reportsRS.rt,
            rw: reportsRS.rw,
            sourceFacilityName: reportsRS.sourceFacilityName,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            status: reportsRS.status,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, job.data.reportRSId))
        .limit(1);

    if (!report || report.status === 'CLOSED') {
        return { skipped: true };
    }

    const [cycle2] = await db
        .select({ status: foggingCycles.status })
        .from(foggingCycles)
        .where(
            and(
                eq(foggingCycles.reportRSId, report.id),
                eq(foggingCycles.cycleNumber, 2),
            ),
        )
        .limit(1);

    if (cycle2?.status === 'DONE') {
        return { skipped: true };
    }

    const isReminder = job.data.phase === 'H_MINUS_1';
    const eventKind = isReminder ? 'FOGGING_H_MINUS_1' : 'FOGGING_DAY_0';
    const title = isReminder
        ? 'Pengingat H-1 Fogging Siklus 2'
        : 'Jatuh Tempo Fogging Siklus 2 (H+7)';
    const message = isReminder
        ? `Besok jadwal Fogging Siklus 2 untuk ${report.reportNumber} (${report.kelurahan ?? '-'}). Siapkan tim & logistik.`
        : `Hari ini jadwal Fogging Siklus 2 untuk ${report.reportNumber} (${report.kelurahan ?? '-'}).`;

    if (report.assignedPuskesmasId) {
        await insertNotifications(
            {
                kind: 'INSTITUTION',
                institutionId: report.assignedPuskesmasId,
                program: 'DBD',
            },
            {
                title,
                message,
                type: 'FOGGING_REMINDER',
                entityType: 'REPORT_RS',
                entityId: report.id,
            },
        );

        await sendSlaWaWithFallback({
            recipientPhone: '',
            recipientRole: 'PUSKESMAS',
            institutionId: report.assignedPuskesmasId,
            reportRSId: report.id,
            eventKind,
            message: buildWaReportMessage({
                eventKind,
                reportId: report.id,
                reportNumber: report.reportNumber,
                patientNik: decryptPiiSafe(report.patientNikEncrypted),
                patientName: decryptPiiSafe(report.patientNameEncrypted),
                patientAddress: decryptPiiSafe(report.patientAddressEncrypted),
                patientPhone: decryptPiiSafe(report.phoneNumberEncrypted),
                caseType: report.caseType,
                admissionDate: report.admissionDate,
                kelurahan: report.kelurahan,
                kecamatan: report.kecamatan,
                kota: report.kota,
                rt: report.rt,
                rw: report.rw,
                sourceFacilityName: report.sourceFacilityName,
                statusOrSla: isReminder
                    ? 'Besok jadwal Fogging Siklus 2 — siapkan tim & logistik'
                    : 'Hari ini jatuh tempo Fogging Siklus 2 (H+7)',
            }),
        });
    }

    return { reminded: true };
}

async function handleExport(job: Job<ExportJob>) {
    const { role, requestedBy, institutionId } = job.data;

    if (!requestedBy || !role) {
        throw new Error('export job missing actor');
    }

    const actor = {
        userId: requestedBy,
        role,
        institutionId,
        email: '',
        programScope: 'ALL' as const,
    };
    const { columns, rows, total } = await buildReportExport(
        actor,
        job.data.kind,
        job.data.filters,
    );

    const file = await writeWorkbook(job.data.kind, columns, rows, total);

    return { rows: rows.length, file };
}

async function writeWorkbook(
    kind: ExportJob['kind'],
    columns: string[],
    rows: ExportRow[],
    total: number,
) {
    const dir = join(process.cwd(), 'uploads', 'exports');
    await mkdir(dir, { recursive: true });

    const name = `${kind}-${Date.now()}.xlsx`;
    const path = join(dir, name);
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        filename: path,
        useStyles: true,
    });

    const sheet = workbook.addWorksheet(kind);
    sheet.columns = columns.map((c) => ({
        header: c,
        key: c,
        width: Math.min(48, Math.max(12, c.length + 6)),
    }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    for (const row of rows) {
        const safeRow: ExportRow = {};
        for (const [k, v] of Object.entries(row)) {
            safeRow[k] = typeof v === 'string' ? sanitizeExcelCell(v) : v;
        }
        sheet.addRow(safeRow).commit();
    }

    if (total > rows.length) {
        const note: ExportRow = Object.fromEntries(
            columns.map((c) => [c, null]),
        );
        note[columns[0]] = `TERPOTONG: ${rows.length} dari ${total} baris`;
        sheet.addRow(note).commit();
    }

    await workbook.commit();

    return `exports/${name}`;
}

function startWorker(
    name: string,
    handler: (job: Job) => Promise<unknown>,
    opts?: {
        concurrency?: number;
        limiter?: { max: number; duration: number };
    },
) {
    const worker = new Worker(name, handler, {
        connection: redisConnection(),
        concurrency:
            opts?.concurrency ?? Number(process.env.WORKER_CONCURRENCY ?? 5),
        lockDuration: 60_000,
        ...(opts?.limiter ? { limiter: opts.limiter } : {}),
    });

    worker.on('stalled', (jobId) => {
        console.error(
            JSON.stringify({
                level: 'error',
                queue: name,
                jobId,
                msg: 'job stalled (lock expired), will be retried',
            }),
        );
    });

    worker.on('failed', (job, error) => {
        console.error(
            JSON.stringify({
                level: 'error',
                queue: name,
                jobId: job?.id,
                attempt: job?.attemptsMade,
                error: error.message,
                at: new Date().toISOString(),
            }),
        );
    });

    worker.on('error', (error) => {
        console.error(
            JSON.stringify({
                level: 'error',
                queue: name,
                error: error.message,
            }),
        );
    });

    return worker;
}

async function scheduleRecurring() {
    const { getQueue } = await import('@/lib/queue');
    const queue = getQueue(QUEUE_NAMES.sla);

    await queue.upsertJobScheduler(
        'sla-sweep',
        { pattern: '0 23 * * *' },
        { name: 'sla-sweep', data: {} },
    );

    await getQueue(QUEUE_NAMES.assign).upsertJobScheduler(
        'assign-reconcile',
        { pattern: '30 23 * * *' },
        { name: 'assign-reconcile', data: {} },
    );

    // Senin 08:00 WIB — Reminder Lampiran 6 bagi Puskesmas yang belum submit.
    await queue.upsertJobScheduler(
        'lepto-weekly-reminder',
        { pattern: '0 1 * * 1' },
        {
            name: 'lepto-weekly-reminder',
            data: { phase: 'LEPTO_WEEKLY_REMINDER' },
        },
    );

    // VEKTORIS Radar AI — Sweep ringan tiap 15 menit (0 PII, cache Redis).
    await queue.upsertJobScheduler(
        'ai-radar-sweep',
        { pattern: '*/15 * * * *' },
        {
            name: 'ai-radar-sweep',
            data: { phase: 'AI_RADAR_SWEEP' },
        },
    );
}

async function cleanupStaleExports(maxAgeMs = 24 * 60 * 60 * 1000) {
    const dir = join(process.cwd(), 'uploads', 'exports');
    let entries: string[];
    try {
        entries = await readdir(dir);
    } catch {
        return;
    }
    const cutoff = Date.now() - maxAgeMs;
    for (const entry of entries) {
        if (!entry.endsWith('.xlsx')) continue;
        const full = join(dir, entry);
        try {
            const info = await stat(full);
            if (info.isFile() && info.mtimeMs < cutoff) {
                await unlink(full);
            }
        } catch {
            // ignore races or vanished files
        }
    }
}

async function main() {
    const workers = [
        startWorker(QUEUE_NAMES.assign, (job) =>
            job.name === 'assign-reconcile'
                ? handleReconcile()
                : handleAssign(job),
        ),
        startWorker(QUEUE_NAMES.sla, handleSla),
        startWorker(QUEUE_NAMES.notify, handleNotify),
        startWorker(QUEUE_NAMES.export, handleExport),
        startWorker(QUEUE_NAMES.whatsappDispatch, handleWhatsAppDispatch, {
            concurrency: 1,
            limiter: { max: 1, duration: 5_000 },
        }),
        startWorker(QUEUE_NAMES.clusterDetector, handleClusterDetector),
        startWorker(QUEUE_NAMES.foggingScheduler, handleFoggingScheduler),
    ];

    await scheduleRecurring();
    await publishWaWorkerHeartbeat();
    const heartbeatTimer = setInterval(
        () => void publishWaWorkerHeartbeat(),
        15_000,
    );
    heartbeatTimer.unref();

    void cleanupStaleExports();
    const exportCleanupTimer = setInterval(
        () => void cleanupStaleExports(),
        6 * 60 * 60 * 1000,
    );
    exportCleanupTimer.unref();

    console.log(
        JSON.stringify({
            level: 'info',
            msg: 'worker started',
            queues: Object.values(QUEUE_NAMES),
            concurrency: process.env.WORKER_CONCURRENCY ?? 5,
        }),
    );

    const shutdown = async (signal: string) => {
        console.log(
            JSON.stringify({
                level: 'info',
                msg: `received ${signal}, draining`,
            }),
        );
        clearInterval(heartbeatTimer);
        clearInterval(exportCleanupTimer);
        await clearWaWorkerHeartbeat();
        await Promise.all(workers.map((w) => w.close()));
        await closeDb();
        process.exit(0);
    };

    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));
}

void main();
