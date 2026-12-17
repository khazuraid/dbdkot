import { and, asc, eq, ne, notInArray, sql } from 'drizzle-orm';
import type { DB } from '@/db';
import { institutions, reportsRS } from '@/db/schema';
import type { Actor } from '@/lib/session';
import {
    computeEpisodeRankings,
    EPISODE_EXCLUDED_STATUSES,
    EXCLUDED_DUPLICATE_NIK_STATUSES,
    formatDuplicateEpisodeWindowMessage,
    formatDuplicateNikMessage,
    isNikUniqueViolation,
    NIK_UNIQUE_INDEX_NAME,
    REINFECTION_MIN_GAP_DAYS,
    type ReportStatus,
} from './report-labels';

export {
    EXCLUDED_DUPLICATE_NIK_STATUSES,
    formatDuplicateEpisodeWindowMessage,
    formatDuplicateNikMessage,
    isNikUniqueViolation,
    NIK_UNIQUE_INDEX_NAME,
};

export type DuplicateNikMatch = {
    id: string;
    reportNumber: string;
    status: string;
    facilityName: string | null;
};

export type NikConflictMatch =
    | {
          kind: 'ACTIVE_REPORT';
          id: string;
          reportNumber: string;
          status: string;
          facilityName: string | null;
          admissionDate: Date | null;
          message: string;
      }
    | {
          kind: 'SAME_EPISODE_WINDOW';
          id: string;
          reportNumber: string;
          status: string;
          facilityName: string | null;
          admissionDate: Date;
          gapDays: number;
          message: string;
      };

export type PatientDbdEpisodeItem = {
    id: string;
    reportNumber: string;
    episodeNumber: number;
    caseType: string;
    status: ReportStatus;
    admissionDate: Date;
    kelurahan: string | null;
    facilityName: string | null;
    daysSincePrevious: number | null;
    isCurrent: boolean;
    canOpenDetail: boolean;
};

type QueryRunner = Pick<DB, 'select' | 'execute'>;

/**
 * Acquires a transaction-scoped PostgreSQL advisory lock keyed by `patientNikHash`
 * so concurrent RS and Puskesmas submissions for the same NIK serialize cleanly.
 */
export async function lockNikHashInTransaction(
    tx: Pick<DB, 'execute'>,
    nikHash: string,
): Promise<void> {
    await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`report_nik:${nikHash}`}))`,
    );
}

/** Finds an active (non-rejected, non-archived, non-closed) report matching `nikHash` without returning any PII. */
export async function findActiveReportByNikHash(
    runner: QueryRunner,
    nikHash: string,
    excludeReportId?: string,
): Promise<DuplicateNikMatch | null> {
    const conditions = [
        eq(reportsRS.patientNikHash, nikHash),
        notInArray(reportsRS.status, [...EXCLUDED_DUPLICATE_NIK_STATUSES]),
        ...(excludeReportId ? [ne(reportsRS.id, excludeReportId)] : []),
    ];

    const [row] = await runner
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            status: reportsRS.status,
            sourceFacilityName: reportsRS.sourceFacilityName,
            institutionName: institutions.name,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(and(...conditions))
        .limit(1);

    if (!row) return null;
    return {
        id: row.id,
        reportNumber: row.reportNumber,
        status: row.status,
        facilityName:
            row.sourceFacilityName?.trim() || row.institutionName?.trim() || null,
    };
}

/**
 * Checks whether submitting a report for `nikHash` conflicts with:
 * 1. An active (non-CLOSED / non-REJECTED / non-ARCHIVED_CROSS_BORDER) report, or
 * 2. Another valid report whose `admissionDate` is within `< 14 days` (same acute episode).
 */
export async function findNikConflict(
    runner: QueryRunner,
    nikHash: string,
    admissionDate: Date | null,
    excludeReportId?: string,
): Promise<NikConflictMatch | null> {
    const active = await findActiveReportByNikHash(
        runner,
        nikHash,
        excludeReportId,
    );
    if (active) {
        return {
            kind: 'ACTIVE_REPORT',
            ...active,
            admissionDate: null,
            message: formatDuplicateNikMessage(active),
        };
    }

    if (!admissionDate || Number.isNaN(admissionDate.getTime())) {
        return null;
    }

    const conditions = [
        eq(reportsRS.patientNikHash, nikHash),
        notInArray(reportsRS.status, [...EPISODE_EXCLUDED_STATUSES]),
        ...(excludeReportId ? [ne(reportsRS.id, excludeReportId)] : []),
    ];

    const candidates = await runner
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            status: reportsRS.status,
            admissionDate: reportsRS.admissionDate,
            sourceFacilityName: reportsRS.sourceFacilityName,
            institutionName: institutions.name,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(and(...conditions));

    for (const row of candidates) {
        const gapDays = Math.floor(
            Math.abs(admissionDate.getTime() - row.admissionDate.getTime()) /
                86_400_000,
        );
        if (gapDays < REINFECTION_MIN_GAP_DAYS) {
            const facilityName =
                row.sourceFacilityName?.trim() ||
                row.institutionName?.trim() ||
                null;
            return {
                kind: 'SAME_EPISODE_WINDOW',
                id: row.id,
                reportNumber: row.reportNumber,
                status: row.status,
                facilityName,
                admissionDate: row.admissionDate,
                gapDays,
                message: formatDuplicateEpisodeWindowMessage(
                    {
                        reportNumber: row.reportNumber,
                        admissionDate: row.admissionDate,
                        facilityName,
                    },
                    gapDays,
                ),
            };
        }
    }

    return null;
}

function canActorViewReportRow(
    viewerActor: Actor | undefined,
    row: {
        institutionId: string;
        assignedPuskesmasId: string | null;
        sourceInstitutionId: string | null;
        status: string;
    },
): boolean {
    if (!viewerActor) return false;
    if (viewerActor.role === 'ADMIN' || viewerActor.role === 'DINKES') {
        return true;
    }
    const instId = viewerActor.institutionId;
    if (!instId) return false;
    return (
        row.institutionId === instId ||
        row.assignedPuskesmasId === instId ||
        (row.sourceInstitutionId === instId && row.status !== 'DRAFT')
    );
}

/**
 * Loads non-PII chronological DBD episode history for a patient identified by `nikHash`.
 * Cross-facility rows expose clinical metadata (`episodeNumber`, `admissionDate`, `caseType`,
 * `status`) without granting link access or disclosing external facility PII.
 */
export async function getPatientDbdHistoryByNikHash(
    runner: QueryRunner,
    nikHash: string,
    opts?: { currentReportId?: string; viewerActor?: Actor },
): Promise<{
    episodes: PatientDbdEpisodeItem[];
    currentEpisodeNumber: number | null;
    totalEpisodes: number;
}> {
    const rawRows = await runner
        .select({
            id: reportsRS.id,
            reportNumber: reportsRS.reportNumber,
            caseType: reportsRS.caseType,
            status: reportsRS.status,
            admissionDate: reportsRS.admissionDate,
            createdAt: reportsRS.createdAt,
            kelurahan: reportsRS.kelurahan,
            institutionId: reportsRS.institutionId,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            sourceInstitutionId: reportsRS.sourceInstitutionId,
            sourceFacilityName: reportsRS.sourceFacilityName,
            institutionName: institutions.name,
        })
        .from(reportsRS)
        .leftJoin(institutions, eq(institutions.id, reportsRS.institutionId))
        .where(
            and(
                eq(reportsRS.patientNikHash, nikHash),
                notInArray(reportsRS.status, [...EPISODE_EXCLUDED_STATUSES]),
            ),
        )
        .orderBy(
            asc(reportsRS.admissionDate),
            asc(reportsRS.createdAt),
            asc(reportsRS.id),
        );

    const ranked = computeEpisodeRankings(rawRows);
    let currentEpisodeNumber: number | null = null;

    const episodes: PatientDbdEpisodeItem[] = ranked.map((r) => {
        const isCurrent = Boolean(
            opts?.currentReportId && r.id === opts.currentReportId,
        );
        if (isCurrent) {
            currentEpisodeNumber = r.episodeNumber;
        }
        const canOpenDetail = canActorViewReportRow(opts?.viewerActor, r);
        return {
            id: r.id,
            reportNumber: r.reportNumber,
            episodeNumber: r.episodeNumber,
            caseType: r.caseType,
            status: r.status as ReportStatus,
            admissionDate: r.admissionDate,
            kelurahan: canOpenDetail ? r.kelurahan : null,
            facilityName: canOpenDetail
                ? r.sourceFacilityName?.trim() ||
                  r.institutionName?.trim() ||
                  null
                : null,
            daysSincePrevious: r.daysSincePrevious,
            isCurrent,
            canOpenDetail,
        };
    });

    return {
        episodes,
        currentEpisodeNumber,
        totalEpisodes: ranked.length,
    };
}
