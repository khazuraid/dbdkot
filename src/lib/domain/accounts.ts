import { APIError } from 'better-auth';
import { hashPassword } from 'better-auth/crypto';
import {
    and,
    count,
    eq,
    ilike,
    isNull,
    ne,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { andAll, orAny } from '@/db/sql-helpers';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    abjSurveys,
    accounts,
    assetRequests,
    assets,
    attachments,
    auditLogs,
    comments,
    entityHistory,
    foggingCycles,
    institutions,
    messages,
    peTasks,
    reportsPE,
    reportsRS,
    riskPredictions,
    sessions,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { auth } from '@/lib/auth';
import {
    deriveBaseRoleFromProfiles,
    deriveProgramScopeFromPermissions,
    hasConflictingFacilityRoles,
    hasConflictingProgramProfiles,
    hasOperationalDinkesProfile,
    hasPermission,
    inferRoleProfile,
    inferRoleProfiles,
    isSuperAdminAccount,
    isValidRoleProfile,
    ROLE_PROFILE_BASE_ROLE,
    type RoleProfile,
    resolveEffectivePermissions,
    roleProfilesAutoDinkesInstitution,
    roleProfilesInstitutionFilter,
    roleProfilesRequireInstitution,
    sanitizePermissions,
    sanitizeRoleProfiles,
} from '@/lib/permissions';
import {
    effectiveProgramScope,
    PROGRAM_SCOPES,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { escapeLike, isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import { ensureDinkesInstitution } from './master';
import { getRolePermissionsMap } from './role-permissions';

function canManageAccounts(
    actor: Actor,
    action: 'create' | 'update' | 'delete',
): boolean {
    if (actor.role === 'ADMIN') return true;
    return hasPermission(actor.permissions, `admin:${action}`);
}

/** How many active, approved Super Admin accounts exist right now. */
async function countActiveSuperAdmins(): Promise<number> {
    const [row] = await getDb()
        .select({ total: count() })
        .from(users)
        .where(
            and(
                eq(users.isActive, true),
                eq(users.status, 'APPROVED'),
                orAny(
                    sql`'SUPER_ADMIN' = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[]))`,
                    eq(users.roleProfile, 'SUPER_ADMIN'),
                    // Legacy rows predate role profiles: `ADMIN` with no profiles
                    // at all is a Super Admin, matching `isSuperAdminAccount`.
                    and(
                        eq(users.role, 'ADMIN'),
                        isNull(users.roleProfile),
                        isNull(users.roleProfiles),
                    ),
                ),
            ),
        );
    return Number(row?.total ?? 0);
}

/**
 * Only a Super Admin may grant or revoke the Super Admin profile, and only a
 * Super Admin may remove a Super Admin account.
 *
 * The previous code stopped at `admin:update` / `admin:delete`, so anyone who
 * could edit accounts could promote another account to `SUPER_ADMIN` and then
 * sign in as it — a full privilege escalation that no later check caught. When
 * no Super Admin exists (a fresh or half-migrated install) the operation is
 * still allowed so the system cannot lock itself out, but it is audited.
 */
async function assertMayManageSuperAdmin(
    actor: Actor,
    operation: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (isSuperAdminAccount(actor)) return { ok: true };

    const remaining = await countActiveSuperAdmins();
    if (remaining > 0) {
        return {
            ok: false,
            error: 'Hanya Super Admin yang dapat mengelola akun Super Admin.',
        };
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            superAdminBootstrap: {
                from: null,
                to: operation,
            },
        },
    });
    return { ok: true };
}

// Field contract lives in form-contracts.ts (zod only) so the client can import
// the same rules without dragging the auth instance and DB client into the bundle.
export {
    createAccountSchema,
    needsInstitution,
    updateAccountSchema,
} from './form-contracts';

import {
    type CreateAccountInput,
    needsInstitution,
    type UpdateAccountInput,
} from './form-contracts';

export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type AccountResult =
    { ok: true; id: string } | { ok: false; error: string };

/** Email is the login identity and unique, so a duplicate is a field error. */
function duplicateEmail(error: unknown): boolean {
    if (error instanceof APIError) {
        if (
            error.status === 'UNPROCESSABLE_ENTITY' ||
            error.statusCode === 422
        ) {
            return true;
        }
        const code =
            typeof error.body === 'object' &&
            error.body !== null &&
            'code' in error.body
                ? String((error.body as { code?: unknown }).code)
                : '';
        if (code.includes('USER_ALREADY_EXISTS')) return true;
    }
    return (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
    );
}

/**
 * Minting a user has to go through better-auth, never a hand-written INSERT:
 * the password column holds an scrypt hash in a format better-auth owns.
 * `signUpEmail` is used rather than the admin plugin so this deployment keeps
 * one auth surface; the role is then written with an UPDATE because `role`,
 * `status` and `isActive` are all `input: false`. The account-creation hook
 * leaves every new row PENDING and inactive — which makes `signUpEmail`'s
 * follow-up session creation throw `FORBIDDEN` — so we catch that expected
 * gate and approve the created row as our final step.
 */
export async function createAccount(
    actor: Actor,
    input: CreateAccountInput,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'create')) {
        return { ok: false, error: 'FORBIDDEN' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);

    if (existing) {
        return {
            ok: false,
            error: 'Email ini sudah terdaftar. Gunakan alamat lain.',
        };
    }

    const explicitProfiles = sanitizeRoleProfiles(input.roleProfiles);
    const resolvedProfiles: RoleProfile[] =
        explicitProfiles.length > 0
            ? explicitProfiles
            : [
                  input.roleProfile ??
                      inferRoleProfile(input.role ?? 'PUSKESMAS'),
              ];
    if (resolvedProfiles.includes('SUPER_ADMIN')) {
        const gate = await assertMayManageSuperAdmin(actor, 'create');
        if (!gate.ok) return { ok: false, error: gate.error };
    }
    if (hasConflictingFacilityRoles(resolvedProfiles)) {
        return {
            ok: false,
            error: 'Surveilans RS dan Surveilans Puskesmas tidak dapat digabung dalam satu akun.',
        };
    }
    if (hasConflictingProgramProfiles(resolvedProfiles)) {
        return {
            ok: false,
            error: 'Petugas Arbovirosis / Zoonosis adalah petugas Puskesmas dan tidak dapat digabung dengan peran Dinkes.',
        };
    }
    const resolvedProfile: RoleProfile = resolvedProfiles[0];
    const resolvedRole: Role =
        explicitProfiles.length > 0 || input.roleProfile
            ? deriveBaseRoleFromProfiles(resolvedProfiles)
            : (input.role ?? 'PUSKESMAS');
    const instFilter = roleProfilesInstitutionFilter(resolvedProfiles);
    const requireInst =
        explicitProfiles.length > 0 || input.roleProfile
            ? roleProfilesRequireInstitution(resolvedProfiles)
            : needsInstitution(resolvedRole);
    const autoDinkes = roleProfilesAutoDinkesInstitution(resolvedProfiles);

    let resolvedInstId: string | null = null;
    if (autoDinkes) {
        const dinkesInst = await ensureDinkesInstitution();
        resolvedInstId = dinkesInst.id;
    } else if (instFilter !== null) {
        resolvedInstId = input.institutionId || null;
        if (requireInst && !resolvedInstId) {
            return {
                ok: false,
                error: 'Institusi wajib dipilih untuk peran ini',
            };
        }
        if (resolvedInstId) {
            const [inst] = await db
                .select({ id: institutions.id, type: institutions.type })
                .from(institutions)
                .where(eq(institutions.id, resolvedInstId))
                .limit(1);
            if (!inst || inst.type !== instFilter) {
                return {
                    ok: false,
                    error: 'Institusi tidak sesuai dengan peran yang dipilih.',
                };
            }
        }
    }

    // The sign-up hook deliberately parks every new account at PENDING, so an
    // admin-made account is created first and then approved. If the approve
    // below fails it is rolled back: an account stuck at PENDING with an email
    // that is now taken cannot be recreated, and the operator was told it
    // failed.
    let createdId: string | null = null;

    try {
        if (input.username) {
            const [taken] = await db
                .select({ id: users.id })
                .from(users)
                .where(eq(users.username, input.username))
                .limit(1);
            if (taken) {
                return {
                    ok: false,
                    error: 'Username ini sudah digunakan. Pilih username lain.',
                };
            }
        }

        const created = await auth.api
            .signUpEmail({
                body: {
                    email: input.email,
                    password: input.password,
                    name: input.name,
                },
            })
            .catch((error) => {
                // `databaseHooks.session.create.before` aborts auto sign-in for
                // PENDING accounts with FORBIDDEN; the user row is already saved.
                const isForbidden =
                    error instanceof APIError &&
                    (error.status === 'FORBIDDEN' || error.statusCode === 403);
                if (!isForbidden) {
                    throw error;
                }
                return null;
            });

        if (created?.user?.id) {
            createdId = created.user.id;
        } else {
            const [row] = await db
                .select({ id: users.id })
                .from(users)
                .where(eq(users.email, input.email))
                .limit(1);
            createdId = row?.id ?? null;
        }

        if (!createdId) {
            throw new Error('signUpEmail selesai tetapi user tidak ditemukan.');
        }

        const resolvedCustomPermissions =
            input.customPermissions === undefined ||
            input.customPermissions === null
                ? null
                : sanitizePermissions(input.customPermissions);

        const templateByProfile = await getRolePermissionsMap();
        const effectivePerms = resolveEffectivePermissions({
            role: resolvedRole,
            roleProfile: resolvedProfile,
            roleProfiles: resolvedProfiles,
            programScope: input.programScope ?? 'ALL',
            customPermissions: resolvedCustomPermissions,
            templateByProfile,
        });

        const actAsDinkes =
            resolvedRole === 'ADMIN'
                ? Boolean(
                      input.actAsDinkes ||
                      hasOperationalDinkesProfile(resolvedProfiles),
                  )
                : false;
        const resolvedScope =
            explicitProfiles.length === 0 &&
            !input.roleProfile &&
            !resolvedCustomPermissions &&
            input.programScope
                ? effectiveProgramScope(resolvedRole, input.programScope)
                : deriveProgramScopeFromPermissions(
                      resolvedRole,
                      effectivePerms,
                  );

        await db
            .update(users)
            .set({
                username: input.username ?? null,
                displayUsername: input.username ?? null,
                role: resolvedRole,
                roleProfile: resolvedProfile,
                roleProfiles: resolvedProfiles,
                customPermissions: resolvedCustomPermissions,
                programScope: resolvedScope,
                institutionId: resolvedInstId,
                actAsDinkes,
                status: 'APPROVED',
                isActive: true,
                emailVerified: true,
            })
            .where(eq(users.id, createdId));

        await audit({
            actor,
            action: 'CREATE',
            entityType: 'USER',
            entityId: createdId,
            changes: {
                email: { from: null, to: input.email },
                role: { from: null, to: resolvedRole },
                roleProfile: { from: null, to: resolvedProfile },
                roleProfiles: { from: null, to: resolvedProfiles },
                ...(resolvedCustomPermissions
                    ? {
                          customPermissionsCount: {
                              from: 0,
                              to: resolvedCustomPermissions.length,
                          },
                      }
                    : {}),
                ...(actAsDinkes
                    ? { actAsDinkes: { from: false, to: true } }
                    : {}),
                status: { from: 'PENDING', to: 'APPROVED' },
            },
        });

        return { ok: true, id: createdId };
    } catch (error) {
        if (duplicateEmail(error)) {
            return {
                ok: false,
                error: 'Email ini sudah terdaftar. Gunakan alamat lain.',
            };
        }
        console.error('createAccount failed', error);
        if (createdId) {
            // Compensate: sessions and accounts cascade from the user row.
            await db
                .delete(users)
                .where(eq(users.id, createdId))
                .catch(() => undefined);
        }
        return { ok: false, error: 'Akun gagal dibuat. Coba lagi.' };
    }
}

/**
 * Approve a PENDING (or previously rejected) self-registration. The role and
 * institution are chosen here rather than at sign-up, so the applicant cannot
 * pick a tenant they do not belong to.
 */
export async function approveAccount(
    actor: Actor,
    userId: string,
    role?: Role | null,
    institutionId?: string | null,
    programScope?: ProgramScope | null,
    roleProfile?: RoleProfile | null,
    customPermissions?: readonly string[] | null,
    roleProfiles?: readonly RoleProfile[] | null,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'update')) {
        return { ok: false, error: 'FORBIDDEN' };
    }

    const db = getDb();
    const [before] = await db
        .select({
            status: users.status,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            customPermissions: users.customPermissions,
            programScope: users.programScope,
            institutionId: users.institutionId,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

    if (!before) return { ok: false, error: 'Akun tidak ditemukan.' };

    // Approval is a transition, not an assignment: re-approving a live
    // account would silently rewrite its role and tenant.
    if (before.status !== 'PENDING') {
        return {
            ok: false,
            error: 'Hanya pendaftaran yang menunggu bisa disetujui.',
        };
    }

    const explicitProfiles = sanitizeRoleProfiles(roleProfiles);
    const resolvedProfiles: RoleProfile[] =
        explicitProfiles.length > 0
            ? explicitProfiles
            : roleProfile
              ? [roleProfile]
              : role
                ? [
                      inferRoleProfile(
                          role,
                          role === before.role ? before.roleProfile : null,
                      ),
                  ]
                : inferRoleProfiles(
                      before.role,
                      before.roleProfiles,
                      before.roleProfile,
                  );

    if (hasConflictingFacilityRoles(resolvedProfiles)) {
        return {
            ok: false,
            error: 'Surveilans RS dan Surveilans Puskesmas tidak dapat digabung dalam satu akun.',
        };
    }

    const resolvedProfile: RoleProfile = resolvedProfiles[0];
    const resolvedRole: Role =
        explicitProfiles.length > 0 || roleProfile
            ? deriveBaseRoleFromProfiles(resolvedProfiles)
            : role || before.role;
    const resolvedCustomPermissions =
        customPermissions !== undefined
            ? customPermissions === null
                ? null
                : sanitizePermissions(customPermissions)
            : before.customPermissions;
    const instFilter = roleProfilesInstitutionFilter(resolvedProfiles);
    const requireInst =
        explicitProfiles.length > 0 || roleProfile
            ? roleProfilesRequireInstitution(resolvedProfiles)
            : needsInstitution(resolvedRole);
    const autoDinkes = roleProfilesAutoDinkesInstitution(resolvedProfiles);
    const rawInstitutionId =
        institutionId !== undefined ? institutionId : before.institutionId;

    let resolvedInstitutionId: string | null = null;
    if (autoDinkes) {
        const dinkesInst = await ensureDinkesInstitution();
        resolvedInstitutionId = dinkesInst.id;
    } else if (instFilter !== null) {
        resolvedInstitutionId = rawInstitutionId ?? null;
    }

    const templateByProfile = await getRolePermissionsMap();
    const effectivePerms = resolveEffectivePermissions({
        role: resolvedRole,
        roleProfile: resolvedProfile,
        roleProfiles: resolvedProfiles,
        programScope: programScope ?? before.programScope,
        customPermissions: resolvedCustomPermissions,
        templateByProfile,
    });
    const resolvedScope =
        explicitProfiles.length === 0 &&
        !roleProfile &&
        !resolvedCustomPermissions &&
        programScope
            ? effectiveProgramScope(resolvedRole, programScope)
            : deriveProgramScopeFromPermissions(resolvedRole, effectivePerms);

    if (requireInst && !resolvedInstitutionId) {
        return { ok: false, error: 'Institusi wajib dipilih untuk peran ini' };
    }

    if (instFilter !== null && resolvedInstitutionId) {
        const [inst] = await db
            .select({ id: institutions.id, type: institutions.type })
            .from(institutions)
            .where(eq(institutions.id, resolvedInstitutionId))
            .limit(1);
        if (!inst || inst.type !== instFilter) {
            return {
                ok: false,
                error: 'Institusi tidak sesuai dengan peran yang dipilih.',
            };
        }
    }

    await db
        .update(users)
        .set({
            status: 'APPROVED',
            isActive: true,
            role: resolvedRole,
            roleProfile: resolvedProfile,
            roleProfiles: resolvedProfiles,
            customPermissions: resolvedCustomPermissions,
            programScope: resolvedScope,
            institutionId: resolvedInstitutionId,
        })
        .where(eq(users.id, userId));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: userId,
        changes: {
            status: { from: before.status, to: 'APPROVED' },
            role: { from: before.role, to: resolvedRole },
            roleProfile: { from: before.roleProfile, to: resolvedProfile },
            roleProfiles: { from: before.roleProfiles, to: resolvedProfiles },
            programScope: { from: before.programScope, to: resolvedScope },
        },
    });

    return { ok: true, id: userId };
}

export async function rejectAccount(
    actor: Actor,
    userId: string,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'update')) {
        return { ok: false, error: 'FORBIDDEN' };
    }

    const db = getDb();
    const [before] = await db
        .select({ status: users.status })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

    if (!before) return { ok: false, error: 'Akun tidak ditemukan.' };

    // Only a not-yet-approved account is rejectable; revoking a live one is
    // a disable, which is a different decision and leaves a different trail.
    if (before.status !== 'PENDING') {
        return {
            ok: false,
            error: 'Hanya pendaftaran yang menunggu bisa ditolak.',
        };
    }

    await db
        .update(users)
        .set({ status: 'REJECTED', isActive: false })
        .where(eq(users.id, userId));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: userId,
        changes: { status: { from: 'PENDING', to: 'REJECTED' } },
    });

    return { ok: true, id: userId };
}

/**
 * Disable or re-enable an already approved account. The session hook checks
 * `isActive` on every session creation, so disabling also locks a user out of
 * the next request once the current session expires; deleting sessions here
 * would be faster but would also hide the disable from the audit trail if it
 * failed halfway.
 */
export async function setAccountActive(
    actor: Actor,
    userId: string,
    isActive: boolean,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'update')) {
        return { ok: false, error: 'FORBIDDEN' };
    }
    if (userId === actor.userId) {
        return { ok: false, error: 'Tidak bisa menonaktifkan akun sendiri.' };
    }

    const db = getDb();
    const [before] = await db
        .select({ status: users.status, isActive: users.isActive })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

    if (!before) return { ok: false, error: 'Akun tidak ditemukan.' };

    // Only an approved account can be switched. Turning a rejected or
    // still-pending row back on would hand a login to an account the roster
    // still labels "Ditolak" — approval is the gate, not this switch.
    if (before.status !== 'APPROVED') {
        return {
            ok: false,
            error: 'Hanya akun yang sudah disetujui bisa diaktifkan.',
        };
    }

    await db.update(users).set({ isActive }).where(eq(users.id, userId));

    // Terminate existing sessions immediately when an account is disabled.
    if (!isActive) {
        await db.delete(sessions).where(eq(sessions.userId, userId));
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: userId,
        changes: { isActive: { from: before.isActive, to: isActive } },
    });

    return { ok: true, id: userId };
}

/**
 * Update an account's identity, role/institution binding (when APPROVED and not
 * the caller's own account), and optionally reset its credential password.
 */
export async function updateAccount(
    actor: Actor,
    input: UpdateAccountInput,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'update')) {
        return { ok: false, error: 'FORBIDDEN' };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [before] = await db
        .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            customPermissions: users.customPermissions,
            programScope: users.programScope,
            institutionId: users.institutionId,
            actAsDinkes: users.actAsDinkes,
            status: users.status,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

    if (!before) return { ok: false, error: 'Akun tidak ditemukan.' };

    const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, input.email), ne(users.id, input.userId)))
        .limit(1);

    if (taken) {
        return {
            ok: false,
            error: 'Email ini sudah terdaftar. Gunakan alamat lain.',
        };
    }

    const isSelf = input.userId === actor.userId;
    const beforeProfiles = inferRoleProfiles(
        before.role,
        before.roleProfiles,
        before.roleProfile,
    );
    let nextRole: Role = before.role;
    let nextRoleProfiles: RoleProfile[] = beforeProfiles;
    let nextRoleProfile: RoleProfile = beforeProfiles[0];
    let nextInstitutionId: string | null = before.institutionId;

    if (before.status === 'APPROVED') {
        const inputProfiles = sanitizeRoleProfiles(input.roleProfiles);
        if (isSelf) {
            const requestedProfiles =
                inputProfiles.length > 0
                    ? inputProfiles
                    : input.roleProfile
                      ? [input.roleProfile]
                      : null;
            const requestedRole = requestedProfiles
                ? deriveBaseRoleFromProfiles(requestedProfiles)
                : input.role;
            if (requestedRole && requestedRole !== before.role) {
                return {
                    ok: false,
                    error: 'Tidak bisa mengubah peran akun sendiri.',
                };
            }
            nextRole = before.role;
            nextRoleProfiles = beforeProfiles;
            nextRoleProfile = beforeProfiles[0];
            const selfInstFilter =
                roleProfilesInstitutionFilter(nextRoleProfiles);
            nextInstitutionId =
                selfInstFilter !== null
                    ? (input.institutionId ?? before.institutionId)
                    : null;
        } else {
            if (inputProfiles.length > 0) {
                if (hasConflictingFacilityRoles(inputProfiles)) {
                    return {
                        ok: false,
                        error: 'Surveilans RS dan Surveilans Puskesmas tidak dapat digabung dalam satu akun.',
                    };
                }
                if (hasConflictingProgramProfiles(inputProfiles)) {
                    return {
                        ok: false,
                        error: 'Petugas Arbovirosis / Zoonosis adalah petugas Puskesmas dan tidak dapat digabung dengan peran Dinkes.',
                    };
                }
                nextRoleProfiles = inputProfiles;
                nextRoleProfile = inputProfiles[0];
                nextRole = deriveBaseRoleFromProfiles(inputProfiles);
            } else if (input.roleProfile) {
                nextRoleProfiles = [input.roleProfile];
                nextRoleProfile = input.roleProfile;
                nextRole = ROLE_PROFILE_BASE_ROLE[input.roleProfile];
            } else if (input.role) {
                nextRole = input.role;
                if (input.role !== before.role) {
                    nextRoleProfile = inferRoleProfile(input.role, null);
                    nextRoleProfiles = [nextRoleProfile];
                }
            }
            const nextInstFilter =
                roleProfilesInstitutionFilter(nextRoleProfiles);
            nextInstitutionId =
                nextInstFilter !== null ? (input.institutionId ?? null) : null;
        }

        const effectiveInstFilter =
            roleProfilesInstitutionFilter(nextRoleProfiles);
        const requireInst =
            roleProfilesRequireInstitution(nextRoleProfiles) ||
            needsInstitution(nextRole);
        const autoDinkes = roleProfilesAutoDinkesInstitution(nextRoleProfiles);

        if (autoDinkes) {
            const dinkesInst = await ensureDinkesInstitution();
            nextInstitutionId = dinkesInst.id;
        } else if (effectiveInstFilter === null) {
            nextInstitutionId = null;
        } else if (isSelf) {
            nextInstitutionId = input.institutionId ?? before.institutionId;
        }

        if (requireInst && !nextInstitutionId) {
            return {
                ok: false,
                error: 'Institusi wajib dipilih untuk peran ini',
            };
        }

        if (effectiveInstFilter !== null && nextInstitutionId) {
            const [inst] = await db
                .select({ id: institutions.id, type: institutions.type })
                .from(institutions)
                .where(eq(institutions.id, nextInstitutionId))
                .limit(1);
            if (!inst || inst.type !== effectiveInstFilter) {
                return {
                    ok: false,
                    error: 'Institusi tidak sesuai dengan peran yang dipilih.',
                };
            }
        }
    }

    // Guard both directions: editing a Super Admin, and promoting or demoting
    // any account across the Super Admin line. Placed after the role block so
    // `nextRoleProfiles` reflects what this update will actually write.
    if (isSuperAdminAccount(before) || nextRoleProfiles.includes('SUPER_ADMIN')) {
        const gate = await assertMayManageSuperAdmin(actor, 'update');
        if (!gate.ok) return { ok: false, error: gate.error };
    }

    if (input.username) {
        const [taken] = await db
            .select({ id: users.id })
            .from(users)
            .where(
                and(
                    eq(users.username, input.username),
                    ne(users.id, input.userId),
                ),
            )
            .limit(1);
        if (taken) {
            return {
                ok: false,
                error: 'Username ini sudah digunakan oleh akun lain.',
            };
        }
    }

    const nextActAsDinkes =
        nextRole === 'ADMIN'
            ? Boolean(
                  (input.actAsDinkes ?? before.actAsDinkes) ||
                  hasOperationalDinkesProfile(nextRoleProfiles),
              )
            : false;

    const nextCustomPermissions = isSelf
        ? before.customPermissions
        : input.customPermissions !== undefined
          ? input.customPermissions === null
              ? null
              : sanitizePermissions(input.customPermissions)
          : before.customPermissions;

    const templateByProfile = await getRolePermissionsMap();
    const effectivePerms = resolveEffectivePermissions({
        role: nextRole,
        roleProfile: nextRoleProfile,
        roleProfiles: nextRoleProfiles,
        programScope:
            before.status === 'APPROVED' && !isSelf
                ? (input.programScope ?? before.programScope)
                : before.programScope,
        customPermissions: nextCustomPermissions,
        templateByProfile,
    });

    const nextProgramScope =
        before.status === 'APPROVED' && !isSelf
            ? (!input.roleProfiles || input.roleProfiles.length === 0) &&
              !input.roleProfile &&
              !nextCustomPermissions &&
              input.programScope
                ? effectiveProgramScope(nextRole, input.programScope)
                : deriveProgramScopeFromPermissions(nextRole, effectivePerms)
            : effectiveProgramScope(nextRole, before.programScope);

    try {
        await db
            .update(users)
            .set({
                name: input.name,
                username: input.username ?? null,
                displayUsername: input.username ?? null,
                email: input.email,
                role: nextRole,
                roleProfile: nextRoleProfile,
                roleProfiles: nextRoleProfiles,
                customPermissions: nextCustomPermissions,
                programScope: nextProgramScope,
                institutionId: nextInstitutionId,
                actAsDinkes: nextActAsDinkes,
            })
            .where(eq(users.id, input.userId));

        if (input.password) {
            const hashedPassword = await hashPassword(input.password);
            const updated = await db
                .update(accounts)
                .set({ password: hashedPassword })
                .where(
                    and(
                        eq(accounts.userId, input.userId),
                        eq(accounts.providerId, 'credential'),
                    ),
                )
                .returning({ id: accounts.id });

            if (updated.length === 0) {
                await db.insert(accounts).values({
                    userId: input.userId,
                    accountId: input.userId,
                    providerId: 'credential',
                    password: hashedPassword,
                });
            }
        }

        const customPermsChanged =
            JSON.stringify(nextCustomPermissions ?? null) !==
            JSON.stringify(before.customPermissions ?? null);

        const roleProfilesChanged =
            JSON.stringify(nextRoleProfiles) !==
            JSON.stringify(before.roleProfiles ?? null);

        const privilegeChanged =
            nextRole !== before.role ||
            nextRoleProfile !== before.roleProfile ||
            roleProfilesChanged ||
            customPermsChanged ||
            nextProgramScope !== before.programScope ||
            nextInstitutionId !== before.institutionId;

        if (!isSelf && (input.password || privilegeChanged)) {
            await db.delete(sessions).where(eq(sessions.userId, input.userId));
        }

        const changes: Record<string, { from: unknown; to: unknown }> = {};
        if (input.name !== before.name) {
            changes.name = { from: before.name, to: input.name };
        }
        if (input.email !== before.email) {
            changes.email = { from: before.email, to: input.email };
        }
        if (nextRole !== before.role) {
            changes.role = { from: before.role, to: nextRole };
        }
        if (nextRoleProfile !== before.roleProfile) {
            changes.roleProfile = {
                from: before.roleProfile,
                to: nextRoleProfile,
            };
        }
        if (roleProfilesChanged) {
            changes.roleProfiles = {
                from: before.roleProfiles,
                to: nextRoleProfiles,
            };
        }
        if (customPermsChanged) {
            changes.customPermissions = {
                from: before.customPermissions?.length ?? null,
                to: nextCustomPermissions?.length ?? null,
            };
        }
        if (nextProgramScope !== before.programScope) {
            changes.programScope = {
                from: before.programScope,
                to: nextProgramScope,
            };
        }
        if (nextInstitutionId !== before.institutionId) {
            changes.institutionId = {
                from: before.institutionId,
                to: nextInstitutionId,
            };
        }
        if (nextActAsDinkes !== before.actAsDinkes) {
            changes.actAsDinkes = {
                from: before.actAsDinkes,
                to: nextActAsDinkes,
            };
        }
        if (input.password) {
            changes.passwordReset = { from: false, to: true };
        }

        if (Object.keys(changes).length > 0) {
            await audit({
                actor,
                action: 'UPDATE',
                entityType: 'USER',
                entityId: input.userId,
                changes,
            });
        }

        return { ok: true, id: input.userId };
    } catch (error) {
        if (duplicateEmail(error)) {
            return {
                ok: false,
                error: 'Email ini sudah terdaftar. Gunakan alamat lain.',
            };
        }
        console.error('updateAccount failed', error);
        return { ok: false, error: 'Akun gagal diperbarui. Coba lagi.' };
    }
}

/**
 * Permanently delete an account when it has no immutable clinical or audit
 * history. Nullable assignee/updater references are cleared first.
 */
export async function deleteAccount(
    actor: Actor,
    userId: string,
): Promise<AccountResult> {
    if (!canManageAccounts(actor, 'delete')) {
        return { ok: false, error: 'FORBIDDEN' };
    }
    if (userId === actor.userId) {
        return { ok: false, error: 'Tidak bisa menghapus akun sendiri.' };
    }
    if (!isValidUuid(userId)) {
        return { ok: false, error: 'Akun tidak ditemukan.' };
    }

    const db = getDb();
    const [before] = await db
        .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            status: users.status,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

    if (!before) return { ok: false, error: 'Akun tidak ditemukan.' };

    if (isSuperAdminAccount(before)) {
        const gate = await assertMayManageSuperAdmin(actor, 'delete');
        if (!gate.ok) return { ok: false, error: gate.error };

        // Removing the last Super Admin would leave nobody able to restore
        // access, so the deletion is refused while one remains.
        if ((await countActiveSuperAdmins()) <= 1) {
            return {
                ok: false,
                error: 'Super Admin terakhir tidak dapat dihapus. Angkat Super Admin lain lebih dulu.',
            };
        }
    }

    try {
        await db.transaction(async (tx) => {
            // Reassign NOT NULL historical ownership FKs to the deleting Admin so
            // epidemiological reports, PE, ABJ surveys, assets, tasks, predictions,
            // attachments, and audit history remain intact when the user is removed.
            await Promise.all([
                tx
                    .update(reportsRS)
                    .set({ createdById: actor.userId })
                    .where(eq(reportsRS.createdById, userId)),
                tx
                    .update(reportsPE)
                    .set({ officerId: actor.userId })
                    .where(eq(reportsPE.officerId, userId)),
                tx
                    .update(peTasks)
                    .set({ createdById: actor.userId })
                    .where(eq(peTasks.createdById, userId)),
                tx
                    .update(assets)
                    .set({ createdById: actor.userId })
                    .where(eq(assets.createdById, userId)),
                tx
                    .update(assetRequests)
                    .set({ requestedById: actor.userId })
                    .where(eq(assetRequests.requestedById, userId)),
                tx
                    .update(riskPredictions)
                    .set({ createdById: actor.userId })
                    .where(eq(riskPredictions.createdById, userId)),
                tx
                    .update(abjSurveys)
                    .set({ officerId: actor.userId })
                    .where(eq(abjSurveys.officerId, userId)),
                tx
                    .update(abjSurveys)
                    .set({ createdById: actor.userId })
                    .where(eq(abjSurveys.createdById, userId)),
                tx
                    .update(attachments)
                    .set({ uploadedBy: actor.userId })
                    .where(eq(attachments.uploadedBy, userId)),
                tx
                    .update(auditLogs)
                    .set({ userId: actor.userId })
                    .where(eq(auditLogs.userId, userId)),
            ]);

            // Clear nullable foreign-key references before removing the user row.
            await Promise.all([
                tx
                    .update(reportsRS)
                    .set({ assignedToId: null })
                    .where(eq(reportsRS.assignedToId, userId)),
                tx
                    .update(reportsRS)
                    .set({ updatedById: null })
                    .where(eq(reportsRS.updatedById, userId)),
                tx
                    .update(reportsPE)
                    .set({ createdById: null })
                    .where(eq(reportsPE.createdById, userId)),
                tx
                    .update(reportsPE)
                    .set({ updatedById: null })
                    .where(eq(reportsPE.updatedById, userId)),
                tx
                    .update(peTasks)
                    .set({ assignedUserId: null })
                    .where(eq(peTasks.assignedUserId, userId)),
                tx
                    .update(assetRequests)
                    .set({ approvedById: null })
                    .where(eq(assetRequests.approvedById, userId)),
                tx
                    .update(foggingCycles)
                    .set({ executedById: null })
                    .where(eq(foggingCycles.executedById, userId)),
                tx
                    .update(entityHistory)
                    .set({ performedById: null })
                    .where(eq(entityHistory.performedById, userId)),
                tx
                    .update(abjSurveys)
                    .set({ verifiedById: null })
                    .where(eq(abjSurveys.verifiedById, userId)),
                tx
                    .update(abjSurveys)
                    .set({ updatedById: null })
                    .where(eq(abjSurveys.updatedById, userId)),
            ]);

            // Remove personal messages/comments authored by the removed account.
            await tx.delete(messages).where(eq(messages.senderId, userId));
            await tx.delete(comments).where(eq(comments.userId, userId));

            await tx.delete(users).where(eq(users.id, userId));
        });

        await audit({
            actor,
            action: 'DELETE',
            entityType: 'USER',
            entityId: userId,
            changes: {
                name: { from: before.name, to: null },
                email: { from: before.email, to: null },
                role: { from: before.role, to: null },
            },
        });

        return { ok: true, id: userId };
    } catch (error: unknown) {
        const pgCode =
            typeof error === 'object' && error !== null && 'code' in error
                ? String((error as { code?: unknown }).code)
                : '';
        if (pgCode === '23503') {
            return {
                ok: false,
                error: 'Akun masih tertaut pada data sistem sehingga tidak dapat dihapus permanen. Gunakan fitur Nonaktifkan.',
            };
        }
        console.error('deleteAccount failed', error);
        return { ok: false, error: 'Gagal menghapus akun. Coba lagi.' };
    }
}

/** Admin list, with the approval queue first so pending accounts are not missed. */
/** Institutions offered in a picker; the screen says when this cap bites. */
const INSTITUTION_OPTION_LIMIT = 500;

/** Above this the queue shows its first page and says how many remain. */
const PENDING_LIMIT = 50;

export type AccountListFilter =
    'ALL' | 'ACTIVE' | 'INACTIVE' | 'PENDING' | 'REJECTED';

export async function listManagedAccounts(
    pageOrOpts:
        | number
        | {
              page?: number;
              perPage?: number;
              q?: string;
              filter?: AccountListFilter;
              institutionId?: string;
              missingInstitution?: boolean;
              roleProfile?: RoleProfile;
              programScope?: ProgramScope;
          } = 1,
    perPage = 25,
) {
    await ensureDatabaseSchema();
    const db = getDb();
    const opts =
        typeof pageOrOpts === 'number'
            ? { page: pageOrOpts, perPage }
            : pageOrOpts;
    const size = Math.min(100, Math.max(1, opts.perPage ?? perPage));
    const current = Math.max(1, Math.floor(opts.page ?? 1));
    const offset = (current - 1) * size;

    const conditions: SQL[] = [];
    const search = opts.q?.trim();
    if (search) {
        const pattern = `%${escapeLike(search)}%`;
        const searchCond = or(
            ilike(users.name, pattern),
            ilike(users.email, pattern),
            ilike(users.username, pattern),
        );
        if (searchCond) conditions.push(searchCond);
    }
    if (opts.missingInstitution) {
        conditions.push(
            andAll(
                isNull(users.institutionId),
                ne(users.role, 'ADMIN'),
                sql`NOT ('SUPER_ADMIN' = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[])))`,
                sql`NOT ('DINKES' = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[])))`,
                sql`NOT ('DINKES_LINSEK' = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[])))`,
                orAny(
                    eq(users.role, 'PUSKESMAS'),
                    eq(users.role, 'RUMAH_SAKIT'),
                    sql`${users.roleProfile} IN ('SURVEILANS_PUSKESMAS', 'SURVEILANS_RS', 'ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB')`,
                    sql`COALESCE(${users.roleProfiles}, ARRAY[]::text[]) && ARRAY['SURVEILANS_PUSKESMAS', 'SURVEILANS_RS', 'ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']::text[]`,
                ),
            ),
        );
    } else if (opts.institutionId && isValidUuid(opts.institutionId)) {
        conditions.push(eq(users.institutionId, opts.institutionId));
    }
    if (opts.roleProfile && isValidRoleProfile(opts.roleProfile)) {
        const legacyRole =
            opts.roleProfile === 'SUPER_ADMIN'
                ? 'ADMIN'
                : opts.roleProfile === 'DINKES'
                  ? 'DINKES'
                  : opts.roleProfile === 'SURVEILANS_PUSKESMAS'
                    ? 'PUSKESMAS'
                    : opts.roleProfile === 'SURVEILANS_RS'
                      ? 'RUMAH_SAKIT'
                      : null;
        const roleFilterConds: SQL[] = [
            sql`${opts.roleProfile} = ANY(COALESCE(${users.roleProfiles}, ARRAY[]::text[]))`,
            andAll(
                isNull(users.roleProfiles),
                eq(users.roleProfile, opts.roleProfile),
            ),
        ];
        if (legacyRole) {
            roleFilterConds.push(
                andAll(
                    isNull(users.roleProfiles),
                    isNull(users.roleProfile),
                    eq(users.role, legacyRole),
                ),
            );
        }
        conditions.push(orAny(...roleFilterConds));
    }
    if (opts.programScope && PROGRAM_SCOPES.includes(opts.programScope)) {
        conditions.push(eq(users.programScope, opts.programScope));
    }
    if (opts.filter === 'ACTIVE') {
        conditions.push(
            andAll(eq(users.status, 'APPROVED'), eq(users.isActive, true)),
        );
    } else if (opts.filter === 'INACTIVE') {
        conditions.push(
            andAll(eq(users.status, 'APPROVED'), eq(users.isActive, false)),
        );
    } else if (opts.filter === 'PENDING') {
        conditions.push(eq(users.status, 'PENDING'));
    } else if (opts.filter === 'REJECTED') {
        conditions.push(eq(users.status, 'REJECTED'));
    }
    const where: SQL | undefined =
        conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [totals], [summaryRow], waiting] = await Promise.all([
        db
            .select({
                id: users.id,
                name: users.name,
                username: users.username,
                email: users.email,
                role: users.role,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
                programScope: users.programScope,
                actAsDinkes: users.actAsDinkes,
                status: users.status,
                isActive: users.isActive,
                emailVerified: users.emailVerified,
                institutionId: users.institutionId,
                institutionName: institutions.name,
                createdAt: users.createdAt,
            })
            .from(users)
            .leftJoin(institutions, eq(institutions.id, users.institutionId))
            .where(where)
            .orderBy(
                sql`case ${users.status} when 'PENDING' then 0 else 1 end`,
                users.name,
            )
            .limit(size)
            .offset(offset),
        db.select({ n: count() }).from(users).where(where),
        db
            .select({
                total: count(),
                active: sql<number>`count(*) filter (where ${users.status} = 'APPROVED' and ${users.isActive} = true)`.mapWith(
                    Number,
                ),
                pending:
                    sql<number>`count(*) filter (where ${users.status} = 'PENDING')`.mapWith(
                        Number,
                    ),
                inactive:
                    sql<number>`count(*) filter (where ${users.status} = 'APPROVED' and ${users.isActive} = false)`.mapWith(
                        Number,
                    ),
            })
            .from(users),
        // The approval queue is a list in its own right: a pending account
        // past the current page would otherwise never be reachable, because
        // the roster sorts approved and pending together.
        db
            .select({
                id: users.id,
                name: users.name,
                email: users.email,
                role: users.role,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
                programScope: users.programScope,
                emailVerified: users.emailVerified,
                institutionId: users.institutionId,
                institutionName: institutions.name,
                createdAt: users.createdAt,
            })
            .from(users)
            .leftJoin(institutions, eq(institutions.id, users.institutionId))
            .where(eq(users.status, 'PENDING'))
            .orderBy(users.createdAt)
            .limit(PENDING_LIMIT),
    ]);

    return {
        rows,
        page: current,
        perPage: size,
        total: Number(totals?.n ?? 0),
        pending: Number(summaryRow?.pending ?? 0),
        summary: {
            total: Number(summaryRow?.total ?? 0),
            active: Number(summaryRow?.active ?? 0),
            pending: Number(summaryRow?.pending ?? 0),
            inactive: Number(summaryRow?.inactive ?? 0),
        },
        waiting,
    };
}

/** Options for the institution pickers; small enough to send whole. */
export async function institutionOptions() {
    return (
        getDb()
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
            })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .orderBy(institutions.name)
            // The picker states it when this cap hides an institution; assigning
            // to a hidden one would otherwise be impossible with no explanation.
            .limit(INSTITUTION_OPTION_LIMIT)
    );
}
