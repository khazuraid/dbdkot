import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { rolePermissions } from '@/db/schema';
import { audit } from '@/lib/audit';
import {
    DEFAULT_ROLE_PERMISSIONS,
    hasPermission,
    isValidRoleProfile,
    ROLE_PROFILES,
    sanitizePermissions,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import type { Actor } from '@/lib/session';

export type RolePermissionsMap = Record<RoleProfile, PermissionKey[]>;

function buildDefaultRolePermissionsMap(): RolePermissionsMap {
    return {
        DINKES_ADMIN: [...DEFAULT_ROLE_PERMISSIONS.DINKES_ADMIN],
        DINKES_LINSEK: [...DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK],
        SURVEILANS_RS: [...DEFAULT_ROLE_PERMISSIONS.SURVEILANS_RS],
        SURVEILANS_PUSKESMAS: [
            ...DEFAULT_ROLE_PERMISSIONS.SURVEILANS_PUSKESMAS,
        ],
        ARBOVIROSIS: [...DEFAULT_ROLE_PERMISSIONS.ARBOVIROSIS],
        ZOONOSIS: [...DEFAULT_ROLE_PERMISSIONS.ZOONOSIS],
        PAGHBTB: [...DEFAULT_ROLE_PERMISSIONS.PAGHBTB],
    };
}

export async function getRolePermissionsMap(): Promise<RolePermissionsMap> {
    const map = buildDefaultRolePermissionsMap();
    try {
        await ensureDatabaseSchema();
        const rows = await getDb()
            .select({
                roleProfile: rolePermissions.roleProfile,
                permissions: rolePermissions.permissions,
            })
            .from(rolePermissions);

        for (const row of rows) {
            if (isValidRoleProfile(row.roleProfile)) {
                map[row.roleProfile] = sanitizePermissions(row.permissions);
            }
        }
    } catch {
        // Return default matrix if table isn't ready or during build
    }
    return map;
}

export async function saveRolePermissions(
    actor: Actor,
    roleProfileInput: string,
    rawPermissions: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const canEditAdmin =
        actor.role === 'ADMIN' ||
        hasPermission(actor.permissions, 'admin:update');
    if (!canEditAdmin) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mengubah matriks hak akses role.',
        };
    }

    if (!isValidRoleProfile(roleProfileInput)) {
        return { ok: false, error: 'Role tidak dikenal.' };
    }

    const sanitized = sanitizePermissions(rawPermissions);
    if (
        roleProfileInput === 'DINKES_ADMIN' &&
        (!sanitized.includes('admin:view') ||
            !sanitized.includes('admin:update'))
    ) {
        return {
            ok: false,
            error: 'Dinkes Admin harus tetap memiliki izin Lihat dan Ubah pada menu Kelola Pengguna & Hak Akses.',
        };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [existing] = await db
        .select({ permissions: rolePermissions.permissions })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleProfile, roleProfileInput))
        .limit(1);

    const previous = existing
        ? sanitizePermissions(existing.permissions)
        : [...DEFAULT_ROLE_PERMISSIONS[roleProfileInput]];

    await db
        .insert(rolePermissions)
        .values({
            roleProfile: roleProfileInput,
            permissions: sanitized,
            updatedById: actor.userId,
        })
        .onConflictDoUpdate({
            target: rolePermissions.roleProfile,
            set: {
                permissions: sanitized,
                updatedById: actor.userId,
                updatedAt: new Date(),
            },
        });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            roleProfile: { from: roleProfileInput, to: roleProfileInput },
            permissions: { from: previous, to: sanitized },
        },
    });

    return { ok: true };
}

export async function resetRolePermissions(
    actor: Actor,
    roleProfileInput: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const canEditAdmin =
        actor.role === 'ADMIN' ||
        hasPermission(actor.permissions, 'admin:update');
    if (!canEditAdmin) {
        return {
            ok: false,
            error: 'Anda tidak memiliki izin mereset matriks hak akses role.',
        };
    }

    if (!isValidRoleProfile(roleProfileInput)) {
        return { ok: false, error: 'Role tidak dikenal.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    await db
        .delete(rolePermissions)
        .where(eq(rolePermissions.roleProfile, roleProfileInput));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            resetRolePermissions: {
                from: roleProfileInput,
                to: [...DEFAULT_ROLE_PERMISSIONS[roleProfileInput]],
            },
        },
    });

    return { ok: true };
}

export { ROLE_PROFILES };
