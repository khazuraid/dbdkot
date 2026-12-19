import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { users } from '@/db/schema';

/**
 * Single source of truth for "which account rows are program officers".
 *
 * A program officer is an active account attached to a Puskesmas whose program
 * scope (`program_scope` or its role profiles) matches the program. Before this
 * helper every query site re-implemented the same OR-of-three conditions, so a
 * rule change had to be repeated in `assignment.ts`, `actions.ts`, `reports.ts`
 * and `notify.ts` and drifted between them.
 */
export type ProgramOfficerProgram = 'DBD' | 'GHPR';

const PROGRAM_SCOPES_BY_PROGRAM: Record<
    ProgramOfficerProgram,
    readonly ['ALL', 'ARBOVIROSIS' | 'ZOONOSIS']
> = {
    DBD: ['ALL', 'ARBOVIROSIS'],
    GHPR: ['ALL', 'ZOONOSIS'],
};

const PROGRAM_PROFILES_BY_PROGRAM: Record<ProgramOfficerProgram, string[]> = {
    DBD: ['ARBOVIROSIS'],
    GHPR: ['ZOONOSIS', 'PAGHBTB'],
};

const CITY_LEVEL_PROFILES = [
    'DINKES',
    'DINKES_LINSEK',
    'DKPPP',
    'SUPER_ADMIN',
] as const;

/**
 * Matches accounts whose role profiles (either the primary `role_profile` or the
 * `role_profiles` array) belong to the given program, excluding city-level
 * profiles that are never program officers.
 */
export function programOfficerProfileSql(
    program: ProgramOfficerProgram,
): SQL {
    const profiles = PROGRAM_PROFILES_BY_PROGRAM[program];
    const primaryMatch = or(
        ...profiles.map((profile) => eq(users.roleProfile, profile)),
    );
    const labels = profiles.map((p) => `'${p}'`).join(', ');

    return and(
        or(
            primaryMatch,
            sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY[${sql.raw(labels)}]::text[]`,
        )!,
        // A city-level profile anywhere on the account disqualifies it: the
        // account is not a facility officer regardless of the other profiles.
        ...CITY_LEVEL_PROFILES.map(
            (profile) =>
                sql`NOT (${profile} = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[])))`,
        ),
    )!;
}

/** Matches Puskesmas officers responsible for `program`. */
export function puskesmasProgramOfficerSql(
    program: ProgramOfficerProgram,
): SQL {
    return or(
        and(
            eq(users.role, 'PUSKESMAS'),
            inArray(users.programScope, [...PROGRAM_SCOPES_BY_PROGRAM[program]]),
        ),
        programOfficerProfileSql(program),
    )!;
}

/** Adds the approved-and-active guard every officer lookup needs. */
export function activeApprovedOfficerSql(program?: ProgramOfficerProgram): SQL {
    return and(
        ...(program ? [puskesmasProgramOfficerSql(program)] : []),
        eq(users.isActive, true),
        eq(users.status, 'APPROVED'),
    )!;
}

