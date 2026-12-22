import { eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import { andAll, orAny } from '@/db/sql-helpers';
import { users } from '@/db/schema';
import { URGENT_ALERT_EVENTS } from '@/lib/openwa-webhook';
import {
    inferRoleProfiles,
    isDkpppOnlyActor,
    type PermissionKey,
    resolveEffectivePermissions,
    type RoleProfile,
    sanitizePermissions,
    sanitizeRoleProfiles,
} from '@/lib/permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
    canAccessPaghbtb,
    type ProgramScope,
    type Role,
} from '@/lib/roles';

/**
 * Single source of truth for "which account rows are program officers".
 *
 * A program officer is an active account attached to a Puskesmas whose program
 * scope (`program_scope` or its role profiles) matches the program. Before this
 * helper every query site re-implemented the same OR-of-three conditions, so a
 * rule change had to be repeated in `assignment.ts`, `actions.ts`, `reports.ts`
 * and `notify.ts` and drifted between them.
 */
export type ProgramOfficerProgram = 'DBD' | 'GHPR' | 'PAGHBTB';

const PROGRAM_SCOPES_BY_PROGRAM: Record<
    ProgramOfficerProgram,
    readonly ProgramScope[]
> = {
    DBD: ['ALL', 'ARBOVIROSIS'],
    GHPR: ['ALL', 'ZOONOSIS'],
    PAGHBTB: ['ALL', 'PAGHBTB'],
};

const PROGRAM_PROFILES_BY_PROGRAM: Record<ProgramOfficerProgram, string[]> = {
    DBD: ['ARBOVIROSIS'],
    GHPR: ['ZOONOSIS'],
    PAGHBTB: ['PAGHBTB'],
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
    // An account is an officer for `program` when its scope matches and it is
    // not provably bound to a different program.
    const excludedProfiles =
        program === 'DBD'
            ? ['ZOONOSIS', 'PAGHBTB']
            : program === 'GHPR'
              ? ['ARBOVIROSIS', 'PAGHBTB']
              : ['ARBOVIROSIS', 'ZOONOSIS'];

    return orAny(
        andAll(
            eq(users.role, 'PUSKESMAS'),
            inArray(users.programScope, [
                ...PROGRAM_SCOPES_BY_PROGRAM[program],
            ]),
            sql`NOT (
                ${profileArrayMatch(excludedProfiles)}
                AND NOT ${profileArrayMatch([
                    ...PROGRAM_PROFILES_BY_PROGRAM[program],
                    ...GENERAL_OR_CITY_PROFILES,
                ])}
            )`,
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

const ZOONOSIS_PROFILES = ['ZOONOSIS', 'DINKES', 'DINKES_LINSEK'] as const;

const PAGHBTB_PROFILES = ['PAGHBTB', 'DINKES', 'DINKES_LINSEK'] as const;

const ARBOVIROSIS_PROFILES = ['ARBOVIROSIS'] as const;

const GENERAL_OR_CITY_PROFILES = [
    'SURVEILANS_PUSKESMAS',
    'SURVEILANS_RS',
    'DINKES',
    'DINKES_LINSEK',
    'SUPER_ADMIN',
] as const;

const DKPPP_GHPR_EVENTS = new Set([
    'GHPR_ASSIGNMENT',
    'GHPR_OBS_14D_REMINDER',
    'GHPR_OBS_14D',
    'GHPR_LYSSA_KLB_ALERT',
]);

function profileArrayMatch(profiles: readonly string[]): SQL {
    const labels = profiles.map((p) => `'${p}'`).join(', ');
    return sql`(
        COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY[${sql.raw(labels)}]::text[]
        OR ${users.roleProfile} = ANY(ARRAY[${sql.raw(labels)}]::text[])
    )`;
}

function notPureZoonosisProfileSql(): SQL {
    return sql`NOT (
        ${profileArrayMatch(['ZOONOSIS', 'PAGHBTB'])}
        AND NOT ${profileArrayMatch(['ARBOVIROSIS', ...GENERAL_OR_CITY_PROFILES])}
    )`;
}

function notPureArbovirosisProfileSql(): SQL {
    return sql`NOT (
        ${profileArrayMatch(['ARBOVIROSIS'])}
        AND NOT ${profileArrayMatch(['ZOONOSIS', 'PAGHBTB', ...GENERAL_OR_CITY_PROFILES])}
    )`;
}

/**
 * True when the account is provably bound to the given program by its profiles.
 * PAGHBTB and Zoonosis are separate desks, so an account carrying only
 * `PAGHBTB` is not a GHPR/Lepto account and vice versa.
 */
function profileBoundToSql(profiles: readonly string[]): SQL {
    return sql`(
        ${profileArrayMatch(profiles)}
        AND NOT ${profileArrayMatch(
            ['ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB', ...GENERAL_OR_CITY_PROFILES].filter(
                (p) => !profiles.includes(p),
            ),
        )}
    )`;
}

function notDkpppOnlySql(): SQL {
    return sql`NOT (
        (
            COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['DKPPP']::text[]
            OR ${users.roleProfile} = 'DKPPP'
        )
        AND NOT (
            COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['DINKES', 'DINKES_LINSEK', 'SUPER_ADMIN']::text[]
            OR ${users.roleProfile} IN ('DINKES', 'DINKES_LINSEK', 'SUPER_ADMIN')
            OR ${users.role} = 'ADMIN'
        )
    )`;
}

export function notificationProgramScopeSql(
    program: NotificationProgram | null | undefined,
): SQL | null {
    if (!program) return null;
    if (program === 'DBD') {
        // Drop pure zoonosis/PAGHBTB accounts (by scope OR profile) and DKPPP-only
        // accounts from DBD blasts.
        return andAll(
            sql`NOT (
                ${users.programScope} IN ('ZOONOSIS', 'PAGHBTB')
                AND NOT ${profileArrayMatch(ARBOVIROSIS_PROFILES)}
            )`,
            notPureZoonosisProfileSql(),
            notDkpppOnlySql(),
        );
    }
    if (program === 'GHPR') {
        // Drop pure arbovirosis and pure PAGHBTB accounts from GHPR blasts
        // (DKPPP stays eligible).
        return andAll(
            sql`NOT (
                ${users.programScope} IN ('ARBOVIROSIS', 'PAGHBTB')
                AND NOT ${profileArrayMatch(ZOONOSIS_PROFILES)}
            )`,
            notPureArbovirosisProfileSql(),
            sql`NOT ${profileBoundToSql(['PAGHBTB'])}`,
        );
    }
    if (program === 'LEPTO') {
        // Leptospirosis is the Zoonosis desk only; PAGHBTB officers no longer
        // receive it.
        return andAll(
            sql`NOT (
                ${users.programScope} IN ('ARBOVIROSIS', 'PAGHBTB')
                AND NOT ${profileArrayMatch(ZOONOSIS_PROFILES)}
            )`,
            notPureArbovirosisProfileSql(),
            sql`NOT ${profileBoundToSql(['PAGHBTB'])}`,
            notDkpppOnlySql(),
        );
    }
    // PAGHBTB desk: drop pure arbovirosis and pure zoonosis accounts.
    return andAll(
        sql`NOT (
            ${users.programScope} IN ('ARBOVIROSIS', 'ZOONOSIS')
            AND NOT ${profileArrayMatch(PAGHBTB_PROFILES)}
        )`,
        notPureArbovirosisProfileSql(),
        sql`NOT ${profileBoundToSql(['ZOONOSIS'])}`,
        notDkpppOnlySql(),
    );
}

export type NotificationRecipientCandidate = {
    role: string;
    roleProfile?: string | null;
    roleProfiles?: readonly string[] | null;
    programScope?: string | null;
    customPermissions?: readonly string[] | null;
};

export type NotificationEligibilityOptions = {
    channel?: 'IN_APP' | 'WA';
    eventKind?: string | null;
    templateByProfile?: Partial<Record<RoleProfile, readonly PermissionKey[]>>;
};

/**
 * Permission- and task-aware final filter for in-app and WhatsApp notification
 * fan-out. Ensures accounts never receive alerts for modules or actions that
 * are not part of their job (e.g., DKPPP outside GHPR animal monitoring,
 * read-only DINKES_LINSEK on routine WA alerts, Arbovirosis-only on Zoonosis,
 * Zoonosis-only on DBD, or accounts whose Role Matrix / custom permissions
 * revoked module access).
 */
const MODULE_NOTIF_PERMISSION: Record<NotificationProgram, PermissionKey> = {
    DBD: 'notif_dbd:view',
    GHPR: 'notif_ghpr:view',
    PAGHBTB: 'notif_paghbtb:view',
    LEPTO: 'notif_lepto:view',
};

const MODULE_WA_PERMISSION: Record<NotificationProgram, PermissionKey> = {
    DBD: 'wa_dbd:view',
    GHPR: 'wa_ghpr:view',
    PAGHBTB: 'wa_paghbtb:view',
    LEPTO: 'wa_lepto:view',
};

/**
 * True when an account has explicitly disabled WhatsApp globally (`wa:view`) or
 * for the given module (`wa_<mod>:view`) in the Role Matrix / custom permissions.
 */
export function isBlockedByWaChannelGate(
    user: NotificationRecipientCandidate,
    program: NotificationProgram | null | undefined,
    templateByProfile?: Partial<Record<RoleProfile, readonly PermissionKey[]>>,
): boolean {
    const role = user.role as Role;
    const customPermissions = Array.isArray(user.customPermissions)
        ? sanitizePermissions(user.customPermissions)
        : null;
    const programScope = (user.programScope ?? 'ALL') as ProgramScope;
    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: user.roleProfile,
        roleProfiles: user.roleProfiles,
        programScope,
        customPermissions,
        templateByProfile,
    });
    if (!permissions.includes('wa:view')) return true;
    if (program && !permissions.includes(MODULE_WA_PERMISSION[program])) {
        return true;
    }
    return false;
}

export function isUserEligibleForProgramNotification(
    user: NotificationRecipientCandidate,
    program: NotificationProgram | null | undefined,
    targetRole?: 'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT',
    opts?: NotificationEligibilityOptions,
): boolean {
    if (!program && !opts?.channel) return true;

    const role = user.role as Role;
    const profiles = inferRoleProfiles(
        role,
        user.roleProfiles,
        user.roleProfile,
    );
    const sanitizedProfiles = sanitizeRoleProfiles(profiles);
    const customPermissions = Array.isArray(user.customPermissions)
        ? sanitizePermissions(user.customPermissions)
        : null;
    const programScope = (user.programScope ?? 'ALL') as ProgramScope;

    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: user.roleProfile,
        roleProfiles: user.roleProfiles,
        programScope,
        customPermissions,
        templateByProfile: opts?.templateByProfile,
    });

    // Enforce channel-level gates from the Role Matrix / custom permissions
    // regardless of program (so revoking `notif:view` / `notif_<mod>:view` stops
    // in-app alerts and revoking `wa:view` / `wa_<mod>:view` stops automatic
    // WhatsApp blasts, including urgent ones).
    if (opts?.channel === 'IN_APP') {
        if (!permissions.includes('notif:view')) {
            return false;
        }
        if (
            program &&
            !permissions.includes(MODULE_NOTIF_PERMISSION[program])
        ) {
            return false;
        }
    }
    if (opts?.channel === 'WA' && opts?.eventKind !== 'TEST') {
        if (!permissions.includes('wa:view')) {
            return false;
        }
        if (program && !permissions.includes(MODULE_WA_PERMISSION[program])) {
            return false;
        }
    }

    if (!program) return true;

    const dkpppOnly = isDkpppOnlyActor({
        roleProfiles: sanitizedProfiles,
        permissions,
    });

    // DKPPP only handles GHPR animal monitoring (never DBD, PAGHBTB, or LEPTO).
    if (dkpppOnly && program !== 'GHPR') {
        return false;
    }
    if (
        dkpppOnly &&
        program === 'GHPR' &&
        opts?.eventKind &&
        !DKPPP_GHPR_EVENTS.has(opts.eventKind)
    ) {
        return false;
    }

    // City-level DINKES fan-out excludes pure facility program profiles
    // mistakenly holding role DINKES.
    if (targetRole === 'DINKES') {
        const hasCityProfile =
            role === 'ADMIN' ||
            sanitizedProfiles.some(
                (p) =>
                    p === 'SUPER_ADMIN' ||
                    p === 'DINKES' ||
                    p === 'DINKES_LINSEK' ||
                    (program === 'GHPR' && p === 'DKPPP'),
            );
        if (!hasCityProfile) {
            return false;
        }
    }

    // On WhatsApp, non-urgent operational alerts only go to accounts that hold
    // write permission for that program (so read-only DINKES_LINSEK / view-only
    // accounts do not receive routine action blasts). Emergency KLB / cluster
    // alerts still reach DINKES_LINSEK leadership.
    const isUrgent = Boolean(
        opts?.eventKind && URGENT_ALERT_EVENTS.has(opts.eventKind),
    );
    if (opts?.channel === 'WA' && !isUrgent && opts?.eventKind !== 'TEST') {
        const hasOperationalResponsibility = (() => {
            switch (program) {
                case 'DBD':
                    return permissions.some(
                        (p) =>
                            p === 'dbd:update' ||
                            p === 'dbd:create' ||
                            p === 'pe:update' ||
                            p === 'fogging_aset:update' ||
                            p === 'abj:update',
                    );
                case 'GHPR':
                    return (
                        permissions.some(
                            (p) => p === 'ghpr:update' || p === 'ghpr:create',
                        ) ||
                        (dkpppOnly && permissions.includes('ghpr_hewan:update'))
                    );
                case 'PAGHBTB':
                    return permissions.some(
                        (p) => p === 'paghbtb:update' || p === 'paghbtb:create',
                    );
                case 'LEPTO':
                    return permissions.some(
                        (p) => p === 'lepto:update' || p === 'lepto:create',
                    );
            }
        })();
        if (!hasOperationalResponsibility) {
            return false;
        }
    }

    switch (program) {
        case 'DBD':
            return canAccessDbd(role, programScope, permissions);
        case 'GHPR':
            return canAccessGhpr(role, programScope, permissions);
        case 'PAGHBTB':
            return canAccessPaghbtb(role, programScope, permissions);
        case 'LEPTO':
            return canAccessLepto(role, programScope, permissions);
    }
}

/**
 * Inside a Puskesmas, prefer dedicated program officers (ARBOVIROSIS for DBD,
 * PAGHBTB for PAGHBTB, ZOONOSIS for GHPR/LEPTO) over general
 * SURVEILANS_PUSKESMAS accounts when at least one dedicated officer is eligible
 * for WhatsApp.
 */
export function prioritizePuskesmasWaRecipients<
    T extends NotificationRecipientCandidate,
>(
    recipients: readonly T[],
    program: NotificationProgram | null | undefined,
): T[] {
    if (!program || recipients.length <= 1) {
        return [...recipients];
    }

    const dedicated = recipients.filter((r) => {
        const profiles = inferRoleProfiles(
            r.role as Role,
            r.roleProfiles,
            r.roleProfile,
        );
        if (program === 'DBD') {
            return (
                profiles.includes('ARBOVIROSIS') ||
                r.programScope === 'ARBOVIROSIS'
            );
        }
        if (program === 'PAGHBTB') {
            return (
                profiles.includes('PAGHBTB') || r.programScope === 'PAGHBTB'
            );
        }
        return profiles.includes('ZOONOSIS') || r.programScope === 'ZOONOSIS';
    });

    return dedicated.length > 0 ? dedicated : [...recipients];
}
