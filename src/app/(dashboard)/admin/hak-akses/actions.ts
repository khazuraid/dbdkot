'use server';

import { revalidatePath } from 'next/cache';
import {
    resetRolePermissions,
    saveRolePermissions,
} from '@/lib/domain/role-permissions';
import { requirePermission } from '@/lib/session';

function revalidateAccessPaths() {
    revalidatePath('/admin/hak-akses');
    revalidatePath('/admin/pengguna');
    revalidatePath('/admin');
    revalidatePath('/dasbor');
    revalidatePath('/', 'layout');
}

export async function saveRolePermissionsAction(
    roleProfile: string,
    permissions: string[],
) {
    const actor = await requirePermission('admin:update');
    const res = await saveRolePermissions(actor, roleProfile, permissions);
    if (res.ok) revalidateAccessPaths();
    return res;
}

export async function resetRolePermissionsAction(roleProfile: string) {
    const actor = await requirePermission('admin:update');
    const res = await resetRolePermissions(actor, roleProfile);
    if (res.ok) revalidateAccessPaths();
    return res;
}
