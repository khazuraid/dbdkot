import { and, eq, ne, notInArray, sql } from 'drizzle-orm';
import type { DB } from '@/db';
import { institutions, reportsRS } from '@/db/schema';
import {
    EXCLUDED_DUPLICATE_NIK_STATUSES,
    formatDuplicateNikMessage,
    isNikUniqueViolation,
    NIK_UNIQUE_INDEX_NAME,
} from './report-labels';

export {
    EXCLUDED_DUPLICATE_NIK_STATUSES,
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

/** Finds an active (non-rejected, non-archived) report matching `nikHash` without returning any PII. */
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
