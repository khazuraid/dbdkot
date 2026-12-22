import { and, count, desc, eq, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    institutions,
    leptoWeeklyMonitorings,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import { parseWibDateOnly } from './form-contracts';
import type { LeptoWeeklyMonitoringInput } from './lepto-contracts';
import { canVerifyLeptoReport, currentWeekWib } from './lepto-labels';

export type LeptoWeeklyRow = {
    id: string;
    institutionId: string;
    institutionName: string | null;
    year: number;
    weekNumber: number;
    reportDate: Date | null;
    entries: Array<Record<string, unknown>>;
    isNil: boolean;
    riskNote: string | null;
    status: string;
    officerName: string | null;
    verifiedAt: Date | null;
    rejectionReason: string | null;
    createdAt: Date;
};

export type LeptoWeeklyDetail = LeptoWeeklyRow & {
    institutionCity: string | null;
    institutionAddress: string | null;
};

export async function listLeptoWeeklyMonitorings(
    actor: Actor,
    filters: { year?: number; page?: number; perPage?: number } = {},
): Promise<{ rows: LeptoWeeklyRow[]; total: number }> {
    await ensureDatabaseSchema();
    const db = getDb();
    const conditions: SQL[] = [];
    const institutionId = scopeToInstitution(actor);
    if (institutionId) {
        conditions.push(
            eq(leptoWeeklyMonitorings.institutionId, institutionId),
        );
    }
    if (filters.year) {
        conditions.push(eq(leptoWeeklyMonitorings.year, filters.year));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const inst = alias(institutions, 'lepto_weekly_inst');
    const page = Math.max(1, filters.page ?? 1);
    const perPage = Math.min(100, Math.max(1, filters.perPage ?? 25));

    const [rawRows, [totalRow]] = await Promise.all([
        db
            .select({
                w: leptoWeeklyMonitorings,
                instName: inst.name,
            })
            .from(leptoWeeklyMonitorings)
            .leftJoin(inst, eq(inst.id, leptoWeeklyMonitorings.institutionId))
            .where(whereClause)
            .orderBy(
                desc(leptoWeeklyMonitorings.year),
                desc(leptoWeeklyMonitorings.weekNumber),
            )
            .limit(perPage)
            .offset((page - 1) * perPage),
        db
            .select({ total: count() })
            .from(leptoWeeklyMonitorings)
            .where(whereClause),
    ]);

    return {
        rows: rawRows.map(({ w, instName }) => ({
            id: w.id,
            institutionId: w.institutionId,
            institutionName: instName ?? null,
            year: w.year,
            weekNumber: w.weekNumber,
            reportDate: w.reportDate,
            entries: Array.isArray(w.entries)
                ? (w.entries as Array<Record<string, unknown>>)
                : [],
            isNil: w.isNil,
            riskNote: w.riskNote,
            status: w.status,
            officerName: w.officerName,
            verifiedAt: w.verifiedAt,
            rejectionReason: w.rejectionReason,
            createdAt: w.createdAt,
        })),
        total: Number(totalRow?.total ?? 0),
    };
}

export async function getLeptoWeeklyMonitoringById(
    actor: Actor,
    id: string,
): Promise<LeptoWeeklyDetail | null> {
    if (!isValidUuid(id)) return null;
    await ensureDatabaseSchema();
    const db = getDb();
    const [row] = await db
        .select({
            w: leptoWeeklyMonitorings,
            instName: institutions.name,
            instCity: institutions.city,
            instAddress: institutions.address,
        })
        .from(leptoWeeklyMonitorings)
        .leftJoin(
            institutions,
            eq(institutions.id, leptoWeeklyMonitorings.institutionId),
        )
        .where(eq(leptoWeeklyMonitorings.id, id))
        .limit(1);
    if (!row) return null;
    const scopedInstitutionId = scopeToInstitution(actor);
    if (scopedInstitutionId && row.w.institutionId !== scopedInstitutionId) {
        return null;
    }
    return {
        id: row.w.id,
        institutionId: row.w.institutionId,
        institutionName: row.instName ?? null,
        year: row.w.year,
        weekNumber: row.w.weekNumber,
        reportDate: row.w.reportDate,
        entries: Array.isArray(row.w.entries)
            ? (row.w.entries as Array<Record<string, unknown>>)
            : [],
        isNil: row.w.isNil,
        riskNote: row.w.riskNote,
        status: row.w.status,
        officerName: row.w.officerName,
        verifiedAt: row.w.verifiedAt,
        rejectionReason: row.w.rejectionReason,
        createdAt: row.w.createdAt,
        institutionCity: row.instCity ?? null,
        institutionAddress: row.instAddress ?? null,
    };
}

/**
 * Lampiran 6 weekly monitoring — restricted to Puskesmas & Admin.
 * Atomic upsert on `(institution_id, year, week_number)` prevents 23505 races.
 */
export async function saveLeptoWeeklyMonitoring(
    actor: Actor,
    input: LeptoWeeklyMonitoringInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    if (actor.role !== 'PUSKESMAS' && actor.role !== 'ADMIN') {
        return {
            ok: false,
            error: 'Laporan mingguan (Lampiran 6) hanya dapat diisi oleh Puskesmas atau Admin.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const institutionId =
        actor.role === 'ADMIN'
            ? (input.institutionId ?? actor.institutionId)
            : (scopeToInstitution(actor) ?? actor.institutionId);
    if (!institutionId || !isValidUuid(institutionId)) {
        return { ok: false, error: 'Akun belum terhubung ke Puskesmas.' };
    }

    const [instRow] = await db
        .select({ id: institutions.id, type: institutions.type })
        .from(institutions)
        .where(eq(institutions.id, institutionId))
        .limit(1);
    if (!instRow || instRow.type !== 'PUSKESMAS') {
        return {
            ok: false,
            error: 'Institusi tujuan laporan mingguan harus berupa Puskesmas.',
        };
    }

    const fallback = currentWeekWib();
    const year = input.year ?? fallback.year;
    const weekNumber = input.weekNumber ?? fallback.weekNumber;
    const reportDate = parseWibDateOnly(input.reportDate);
    const status =
        input.submitMode === 'DRAFT'
            ? ('DRAFT' as const)
            : ('SUBMITTED' as const);

    const [actorRow] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actor.userId))
        .limit(1);

    const values = {
        institutionId,
        year,
        weekNumber,
        reportDate,
        entries: input.isNil ? [] : input.entries,
        isNil: input.isNil,
        riskNote: input.riskNote ?? null,
        status,
        officerId: actor.userId,
        officerName: actorRow?.name ?? null,
        updatedById: actor.userId,
    };

    const result = await db.transaction(async (tx) => {
        const [existing] = await tx
            .select({
                id: leptoWeeklyMonitorings.id,
                status: leptoWeeklyMonitorings.status,
            })
            .from(leptoWeeklyMonitorings)
            .where(
                and(
                    eq(leptoWeeklyMonitorings.institutionId, institutionId),
                    eq(leptoWeeklyMonitorings.year, year),
                    eq(leptoWeeklyMonitorings.weekNumber, weekNumber),
                ),
            )
            .limit(1);

        if (
            existing &&
            existing.status === 'VERIFIED' &&
            actor.role !== 'ADMIN'
        ) {
            return {
                ok: false as const,
                error: 'Laporan minggu ini sudah terverifikasi.',
            };
        }

        const [saved] = await tx
            .insert(leptoWeeklyMonitorings)
            .values({ ...values, createdById: actor.userId })
            .onConflictDoUpdate({
                target: [
                    leptoWeeklyMonitorings.institutionId,
                    leptoWeeklyMonitorings.year,
                    leptoWeeklyMonitorings.weekNumber,
                ],
                set: {
                    reportDate: values.reportDate,
                    entries: values.entries,
                    isNil: values.isNil,
                    riskNote: values.riskNote,
                    status: values.status,
                    officerId: values.officerId,
                    officerName: values.officerName,
                    updatedById: values.updatedById,
                    updatedAt: new Date(),
                },
            })
            .returning({ id: leptoWeeklyMonitorings.id });

        return { ok: true as const, id: saved.id, existed: Boolean(existing) };
    });

    if (!result.ok) {
        return result;
    }

    await audit({
        actor,
        action: result.existed ? 'UPDATE' : 'CREATE',
        entityType: 'LEPTO_REPORT',
        entityId: result.id,
        changes: {
            weekly: {
                from: null,
                to: `${year}-W${String(weekNumber).padStart(2, '0')}${input.isNil ? ' (NIHIL)' : ''}`,
            },
        },
    });

    return { ok: true, id: result.id };
}

export async function verifyLeptoWeeklyMonitoring(
    actor: Actor,
    input: { id: string; decision: 'VERIFY' | 'REJECT'; notes?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!canVerifyLeptoReport(actor.role)) {
        return { ok: false, error: 'Hanya Dinkes atau Admin yang berwenang.' };
    }
    if (!isValidUuid(input.id)) return { ok: false, error: 'ID tidak valid.' };
    await ensureDatabaseSchema();
    const db = getDb();
    const [row] = await db
        .select()
        .from(leptoWeeklyMonitorings)
        .where(eq(leptoWeeklyMonitorings.id, input.id))
        .limit(1);
    if (!row) return { ok: false, error: 'Laporan mingguan tidak ditemukan.' };
    if (row.status === 'VERIFIED') {
        return { ok: false, error: 'Laporan sudah terverifikasi.' };
    }

    await db
        .update(leptoWeeklyMonitorings)
        .set({
            status: input.decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED',
            verifiedById: input.decision === 'VERIFY' ? actor.userId : null,
            verifiedAt: input.decision === 'VERIFY' ? new Date() : null,
            rejectionReason:
                input.decision === 'REJECT' ? (input.notes ?? null) : null,
            updatedById: actor.userId,
        })
        .where(eq(leptoWeeklyMonitorings.id, input.id));

    await audit({
        actor,
        action: 'VERIFY',
        entityType: 'LEPTO_REPORT',
        entityId: input.id,
        changes: {
            weeklyStatus: {
                from: row.status,
                to: input.decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED',
            },
        },
    });

    return { ok: true };
}
