import { eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import { andAll, orAny } from '@/db/sql-helpers';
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
export function programOfficerProfileSql(program: ProgramOfficerProgram): SQL {
    const profiles = PROGRAM_PROFILES_BY_PROGRAM[program];
    const primaryMatch = or(
        ...profiles.map((profile) => eq(users.roleProfile, profile)),
    );
    const labels = profiles.map((p) => `'${p}'`).join(', ');

    return andAll(
        orAny(
            primaryMatch,
            sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY[${sql.raw(labels)}]::text[]`,
        ),
        // A city-level profile anywhere on the account disqualifies it: the
        // account is not a facility officer regardless of the other profiles.
        ...CITY_LEVEL_PROFILES.map(
            (profile) =>
                sql`NOT (${profile} = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[])))`,
        ),
    );
}

/** Matches Puskesmas officers responsible for `program`. */
export function puskesmasProgramOfficerSql(
    program: ProgramOfficerProgram,
): SQL {
    return orAny(
        andAll(
            eq(users.role, 'PUSKESMAS'),
            inArray(users.programScope, [
                ...PROGRAM_SCOPES_BY_PROGRAM[program],
            ]),
        ),
        programOfficerProfileSql(program),
    );
}

/** Adds the approved-and-active guard every officer lookup needs. */
export function activeApprovedOfficerSql(program?: ProgramOfficerProgram): SQL {
    return andAll(
        ...(program ? [puskesmasProgramOfficerSql(program)] : []),
        eq(users.isActive, true),
        eq(users.status, 'APPROVED'),
    );
}

/**
 * Program filter for notification fan-out.
 *
 * In-app notifications and WhatsApp blasts used to reach every approved account
 * in the target institution, and every Dinkes account, regardless of the
 * program it works on — so an Arbovirosis (DBD) officer received GHPR/PAGHBTB
 * cases and vice versa. Restricting to explicit program profiles would silently
 * drop RS reporters and city-wide accounts that legitimately hold scope ALL, so
 * this instead excludes only the accounts that are *provably* bound to the other
 * program: scope ARBOVIROSIS with no zoonosis profile at all, or scope ZOONOSIS
 * with no arbovirosis profile at all.
 */
export type NotificationProgram = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';

const ZOONOSIS_PROFILES = [
    'ZOONOSIS',
    'PAGHBTB',
    'DINKES',
    'DINKES_LINSEK',
] as const;

const ARBOVIROSIS_PROFILES = [
    'ARBOVIROSIS',
    'SURVEILANS_PUSKESMAS',
    'SURVEILANS_RS',
] as const;

function profileArrayMatch(profiles: readonly string[]): SQL {
    const labels = profiles.map((p) => `'${p}'`).join(', ');
    return sql`(
        COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY[${sql.raw(labels)}]::text[]
        OR ${users.roleProfile} = ANY(ARRAY[${sql.raw(labels)}]::text[])
    )`;
}

export function notificationProgramScopeSql(
    program: NotificationProgram | null | undefined,
): SQL | null {
    if (!program) return null;
    if (program === 'DBD') {
        // Drop pure zoonosis accounts from DBD blasts.
        return sql`NOT (
            ${users.programScope} = 'ZOONOSIS'
            AND NOT ${profileArrayMatch(ARBOVIROSIS_PROFILES)}
        )`;
    }
    // Zoonosis programs (GHPR / PAGHBTB / LEPTO).
    return sql`NOT (
        ${users.programScope} = 'ARBOVIROSIS'
        AND NOT ${profileArrayMatch(ZOONOSIS_PROFILES)}
    )`;
}
