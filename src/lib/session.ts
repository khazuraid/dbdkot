import { connection } from 'next/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { auth } from './auth';
import { getRolePermissionsMap } from './domain/role-permissions';
import {
    defaultHomeForPermissions,
    hasAnyWritePermission,
    hasPermission,
    inferRoleProfiles,
    resolveEffectivePermissions,
    type PermissionKey,
    type RoleProfile,
} from './permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessPaghbtb,
    defaultHomeFor,
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from './roles';

export type Actor = {
    userId: string;
    role: Role;
    roleProfile?: RoleProfile;
    roleProfiles?: RoleProfile[];
    permissions?: PermissionKey[];
    isReadOnly?: boolean;
    programScope: ProgramScope;
    institutionId: string | null;
    email: string;
};

export function getActorPermissions(actor: Actor): PermissionKey[] {
    if (actor.permissions) return actor.permissions;
    return resolveEffectivePermissions({
        role: actor.role,
        roleProfile: actor.roleProfile,
        roleProfiles: actor.roleProfiles,
        programScope: actor.programScope,
    });
}

export function actorHasPermission(
    actor: Actor,
    key: PermissionKey,
): boolean {
    return hasPermission(getActorPermissions(actor), key);
}

export function actorIsReadOnly(actor: Actor): boolean {
    if (actor.isReadOnly !== undefined) return actor.isReadOnly;
    return !hasAnyWritePermission(getActorPermissions(actor));
}

/**
 * Resolves the caller from the better-auth session. Roles, role profiles,
 * permissions, and program scopes are read from the database, never from a
 * request header.
 *
 * Deliberately renders per request: patient data must never come from a
 * prerendered or cached shell, so every screen that calls this calls
 * `connection()` and is dynamic by fact rather than by config flag.
 */
export async function requireActor(): Promise<Actor> {
    await connection();

    let session;
    try {
        session = await auth.api.getSession({ headers: await headers() });
    } catch {
        redirect('/masuk');
    }

    if (!session?.user) {
        redirect('/masuk');
    }

    const user = session.user as typeof session.user & {
        role?: Role;
        programScope?: ProgramScope;
        institutionId?: string | null;
        isActive?: boolean;
        status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    };

    if (user.isActive === false) {
        redirect('/masuk?error=disabled');
    }

    if (user.status && user.status !== 'APPROVED') {
        redirect('/masuk?error=pending');
    }

    const role = (user.role ?? 'PUSKESMAS') as Role;
    const programScope = effectiveProgramScope(role, user.programScope);

    const [profileRow, templateByProfile] = await Promise.all([
        getDb()
            .select({
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
            })
            .from(users)
            .where(eq(users.id, user.id))
            .limit(1)
            .catch(() => []),
        getRolePermissionsMap().catch(() => undefined),
    ]);

    const storedProfile = profileRow[0]?.roleProfile ?? null;
    const storedProfiles = profileRow[0]?.roleProfiles ?? null;
    const customPermissions = profileRow[0]?.customPermissions ?? null;
    const roleProfiles = inferRoleProfiles(
        role,
        storedProfiles,
        storedProfile,
    );
    const roleProfile = roleProfiles[0];
    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: storedProfile,
        roleProfiles: storedProfiles,
        programScope,
        customPermissions,
        templateByProfile,
    });

    return {
        userId: user.id,
        role,
        roleProfile,
        roleProfiles,
        permissions,
        isReadOnly: !hasAnyWritePermission(permissions),
        programScope,
        institutionId: user.institutionId ?? null,
        email: user.email,
    };
}

export async function requireRole(...allowed: Role[]): Promise<Actor> {
    const actor = await requireActor();

    const allowedViaAdminPerm =
        allowed.includes('ADMIN') &&
        actorHasPermission(actor, 'admin:view') &&
        Boolean(
            actor.roleProfiles?.includes('SUPER_ADMIN') ||
                actor.roleProfile === 'SUPER_ADMIN',
        );

    if (!allowed.includes(actor.role) && !allowedViaAdminPerm) {
        redirect(
            `${defaultHomeForPermissions(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }

    return actor;
}

export async function requirePermission(
    key: PermissionKey,
    ...allowedRoles: Role[]
): Promise<Actor> {
    const actor = await requireActor();

    if (allowedRoles.length > 0 && !allowedRoles.includes(actor.role)) {
        redirect(
            `${defaultHomeForPermissions(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }

    if (!actorHasPermission(actor, key)) {
        redirect(
            `${defaultHomeForPermissions(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }

    return actor;
}

/**
 * Enforces both role membership (if specified) and program/permission scope
 * (`DBD`, `GHPR`, or `PAGHBTB`).
 */
export async function requireProgram(
    program: 'DBD' | 'GHPR' | 'PAGHBTB',
    ...allowedRoles: Role[]
): Promise<Actor> {
    const actor = await requireActor();

    if (allowedRoles.length > 0 && !allowedRoles.includes(actor.role)) {
        redirect(
            `${defaultHomeFor(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }

    const permitted =
        program === 'DBD'
            ? canAccessDbd(actor.role, actor.programScope, actor.permissions)
            : program === 'GHPR'
              ? canAccessGhpr(actor.role, actor.programScope, actor.permissions)
              : canAccessPaghbtb(
                    actor.role,
                    actor.programScope,
                    actor.permissions,
                );

    if (!permitted) {
        redirect(
            `${defaultHomeFor(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }

    return actor;
}

/**
 * Tenant scoping (C6). DINKES and ADMIN see everything; PUSKESMAS and
 * RUMAH_SAKIT are confined to their own institution.
 */
export function scopeToInstitution(actor: Actor): string | null {
    if (actor.role === 'ADMIN' || actor.role === 'DINKES') {
        return null;
    }

    if (!actor.institutionId) {
        return '00000000-0000-0000-0000-000000000000';
    }

    return actor.institutionId;
}
