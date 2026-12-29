import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import {
    getRolePermissionsMap,
    resetRolePermissions,
    saveRolePermissions,
} from '@/lib/domain/role-permissions';
import {
    hasPermission,
    PERMISSION_MENUS,
    ROLE_PROFILES,
    ROLE_PROFILE_DESC,
    ROLE_PROFILE_LABEL,
} from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'admin:view')) {
        return apiError('Akses matriks hak akses ditolak.', 403, 'FORBIDDEN');
    }

    const map = await getRolePermissionsMap();
    return apiJson({
        roleProfiles: ROLE_PROFILES.map((k) => ({
            key: k,
            label: ROLE_PROFILE_LABEL[k],
            description: ROLE_PROFILE_DESC[k],
        })),
        permissionMenus: PERMISSION_MENUS,
        matrix: map,
    });
}

export async function PUT(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:update')) {
        return apiError('Tidak memiliki izin mengubah hak akses.', 403, 'FORBIDDEN');
    }

    let body: { roleProfile?: string; permissions?: string[] };
    try {
        body = (await request.json()) as {
            roleProfile?: string;
            permissions?: string[];
        };
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const res = await saveRolePermissions(
        actor,
        body.roleProfile ?? '',
        body.permissions ?? [],
    );
    return res.ok ? apiJson(res) : apiError(res.error, 400, 'SAVE_FAILED');
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:update')) {
        return apiError('Tidak memiliki izin mereset hak akses.', 403, 'FORBIDDEN');
    }

    let body: { roleProfile?: string };
    try {
        body = (await request.json()) as { roleProfile?: string };
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const res = await resetRolePermissions(actor, body.roleProfile ?? '');
    return res.ok ? apiJson(res) : apiError(res.error, 400, 'RESET_FAILED');
}
