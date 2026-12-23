import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { auth } from './auth';
import { getRolePermissionsMap } from './domain/role-permissions';
import {
    accountNeedsInstitutionSelection,
    accountNeedsWhatsAppNumber,
    defaultHomeForPermissions,
    deriveBaseRoleFromProfiles,
    hasAnyWritePermission,
    hasPermission,
    inferRoleProfiles,
    type PermissionKey,
    type RoleProfile,
    resolveEffectivePermissions,
} from './permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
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

export function actorHasPermission(actor: Actor, key: PermissionKey): boolean {
    return hasPermission(getActorPermissions(actor), key);
}

export function actorIsReadOnly(actor: Actor): boolean {
    if (actor.isReadOnly !== undefined) return actor.isReadOnly;
    return !hasAnyWritePermission(getActorPermissions(actor));
}

/**
 * Manual WA sending (`Kirim WA & Notif` / `Kirim Ulang WA`) is decoupled from
 * incoming WA notification reception (`wa:view` / `wa_<mod>:view`) so turning
 * off incoming WA alerts for a role never hides or blocks manual WA sending.
 */
export function canSendManualWa(
    actor: Actor,
    moduleUpdatePermission: PermissionKey,
): boolean {
    if (actorIsReadOnly(actor)) return false;
    if (actor.role === 'ADMIN') return true;
    return actorHasPermission(actor, moduleUpdatePermission);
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
export async function requireActor(opts?: {
    allowMissingInstitution?: boolean;
    allowMissingWhatsApp?: boolean;
}): Promise<Actor> {
    await connection();

    let session: Awaited<ReturnType<typeof auth.api.getSession>>;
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

    const [profileRow, templateByProfile] = await Promise.all([
        getDb()
            .select({
                role: users.role,
                programScope: users.programScope,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
                whatsappPhone: users.whatsappPhone,
                institutionId: users.institutionId,
                existingInstitutionId: institutions.id,
            })
            .from(users)
            .leftJoin(institutions, eq(institutions.id, users.institutionId))
            .where(eq(users.id, user.id))
            .limit(1)
            .catch(() => []),
        getRolePermissionsMap().catch(() => undefined),
    ]);

    const dbUser = profileRow[0];
    const storedRole = (dbUser?.role ?? user.role ?? 'PUSKESMAS') as Role;
    const storedProfile = dbUser?.roleProfile ?? null;
    const storedProfiles = dbUser?.roleProfiles ?? null;
    const customPermissions = dbUser?.customPermissions ?? null;
    const roleProfiles = inferRoleProfiles(
        storedRole,
        storedProfiles,
        storedProfile,
    );
    // The stored base role can lag behind the profiles (legacy rows created while
    // Arbovirosis/Zoonosis still mapped to DINKES). Profiles are the source of
    // truth for faskes scoping, so the effective role follows them.
    const role: Role =
        storedRole === 'ADMIN'
            ? 'ADMIN'
            : deriveBaseRoleFromProfiles(roleProfiles);
    const programScope = effectiveProgramScope(
        role,
        dbUser?.programScope ?? user.programScope,
    );
    const effectiveInstitutionId = dbUser
        ? (dbUser.existingInstitutionId ?? null)
        : (user.institutionId ?? null);
    const roleProfile = roleProfiles[0];

    const needsInstitution =
        !opts?.allowMissingInstitution &&
        accountNeedsInstitutionSelection({
            role,
            roleProfiles,
            institutionId: effectiveInstitutionId,
        });
    const needsWhatsApp =
        !opts?.allowMissingWhatsApp &&
        Boolean(dbUser) &&
        accountNeedsWhatsAppNumber(dbUser?.whatsappPhone);

    if (needsInstitution || needsWhatsApp) {
        redirect('/lengkapi-akun');
    }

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
        institutionId: effectiveInstitutionId,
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
    program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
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
              : program === 'LEPTO'
                ? canAccessLepto(
                      actor.role,
                      actor.programScope,
                      actor.permissions,
                  )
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
