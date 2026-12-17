'use server';

import { revalidatePath } from 'next/cache';
import {
    isValidRoleProfile,
    normalizeRoleProfile,
    sanitizePermissions,
    sanitizeRoleProfiles,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import { requirePermission } from '@/lib/session';
import {
    approveAccount,
    createAccount,
    createAccountSchema,
    deleteAccount,
    rejectAccount,
    setAccountActive,
    updateAccount,
    updateAccountSchema,
} from '@/lib/domain/accounts';
import {
    PROGRAM_SCOPES,
    type ProgramScope,
    type Role,
} from '@/lib/roles';

export type ActionState = { ok: boolean; error?: string; message?: string };

/**
 * Every action re-reads the actor from the session: a server function is a
 * public POST endpoint, so the guard on the page that rendered the form is
 * decoration, not authorisation.
 */
async function actorOrError(requiredPermission: PermissionKey) {
    try {
        return { actor: await requirePermission(requiredPermission) };
    } catch {
        return { error: 'Akses ditolak atau sesi berakhir. Masuk ulang.' };
    }
}

function parseProgramScope(
    value: FormDataEntryValue | null,
): ProgramScope | undefined {
    if (value === null) return undefined;
    const raw = String(value).trim().toUpperCase();
    return (PROGRAM_SCOPES as readonly string[]).includes(raw)
        ? (raw as ProgramScope)
        : undefined;
}

function parseRoleProfile(
    value: FormDataEntryValue | null,
): RoleProfile | undefined {
    if (value === null) return undefined;
    const raw = String(value).trim();
    const normalized = normalizeRoleProfile(raw);
    return normalized ?? (isValidRoleProfile(raw) ? raw : undefined);
}

function parseRoleProfiles(
    value: FormDataEntryValue | null,
): RoleProfile[] | undefined {
    if (value === null) return undefined;
    try {
        const parsed = JSON.parse(String(value));
        if (!Array.isArray(parsed)) return undefined;
        const sanitized = sanitizeRoleProfiles(parsed);
        return sanitized.length > 0 ? sanitized : undefined;
    } catch {
        return undefined;
    }
}

function parseCustomPermissions(
    useCustomVal: FormDataEntryValue | null,
    jsonVal: FormDataEntryValue | null,
): PermissionKey[] | null | undefined {
    if (useCustomVal === null) return undefined;
    const enabled = String(useCustomVal).trim().toLowerCase() === 'true';
    if (!enabled) return null;
    if (jsonVal === null) return [];
    try {
        const parsed = JSON.parse(String(jsonVal));
        return Array.isArray(parsed) ? sanitizePermissions(parsed) : [];
    } catch {
        return [];
    }
}

function revalidateUserPaths() {
    revalidatePath('/admin/pengguna');
    revalidatePath('/admin/hak-akses');
    revalidatePath('/admin');
    revalidatePath('/dasbor');
    revalidatePath('/pengaturan');
    revalidatePath('/', 'layout');
}

export async function approveAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:update');
    if (!actor) return { ok: false, error };

    const userId = String(formData.get('userId') ?? '');
    const roleInput = formData.get('role');
    const role = roleInput ? (String(roleInput) as Role) : undefined;
    const roleProfile = parseRoleProfile(formData.get('roleProfile'));
    const roleProfiles = parseRoleProfiles(formData.get('roleProfiles'));
    const customPermissions = parseCustomPermissions(
        formData.get('useCustomPermissions'),
        formData.get('customPermissions'),
    );
    const institutionIdInput = formData.get('institutionId');
    const institutionId =
        institutionIdInput !== null
            ? String(institutionIdInput) || null
            : undefined;
    const programScope = parseProgramScope(formData.get('programScope'));

    const result = await approveAccount(
        actor,
        userId,
        role,
        institutionId,
        programScope,
        roleProfile,
        customPermissions,
        roleProfiles,
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidateUserPaths();
    return { ok: true, message: 'Akun berhasil disetujui dan diaktifkan.' };
}

export async function rejectAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:update');
    if (!actor) return { ok: false, error };

    const result = await rejectAccount(
        actor,
        String(formData.get('userId') ?? ''),
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidateUserPaths();
    return { ok: true, message: 'Pendaftaran ditolak.' };
}

export async function setAccountActiveAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:update');
    if (!actor) return { ok: false, error };

    const result = await setAccountActive(
        actor,
        String(formData.get('userId') ?? ''),
        formData.get('isActive') === 'true',
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidateUserPaths();
    return { ok: true, message: 'Status akun diperbarui.' };
}

function parseFormBoolean(value: FormDataEntryValue | null): boolean | undefined {
    if (value === null) return undefined;
    const raw = String(value).trim().toLowerCase();
    if (raw === 'true' || raw === 'on' || raw === '1') return true;
    if (raw === 'false' || raw === '0' || raw === '') return false;
    return undefined;
}

export async function createAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:create');
    if (!actor) return { ok: false, error };

    const roleProfile = parseRoleProfile(formData.get('roleProfile'));
    const roleProfiles = parseRoleProfiles(formData.get('roleProfiles'));
    const customPermissions = parseCustomPermissions(
        formData.get('useCustomPermissions'),
        formData.get('customPermissions'),
    );

    const parsed = createAccountSchema.safeParse({
        name: formData.get('name'),
        username: formData.get('username') || undefined,
        email: formData.get('email'),
        password: formData.get('password'),
        role: formData.get('role') || undefined,
        roleProfile,
        roleProfiles,
        programScope: parseProgramScope(formData.get('programScope')),
        customPermissions,
        institutionId: formData.get('institutionId') || undefined,
        actAsDinkes: parseFormBoolean(formData.get('actAsDinkes')),
    });

    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data belum lengkap.',
        };
    }

    const result = await createAccount(actor, parsed.data);
    if (!result.ok) return { ok: false, error: result.error };

    // The account exists from here on, so the caller is sent back to the list
    // rather than the form; there is nothing else to do on this screen.
    revalidateUserPaths();
    return { ok: true, message: 'Akun dibuat dan langsung aktif.' };
}

export async function updateAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:update');
    if (!actor) return { ok: false, error };

    const roleProfile = parseRoleProfile(formData.get('roleProfile'));
    const roleProfiles = parseRoleProfiles(formData.get('roleProfiles'));
    const customPermissions = parseCustomPermissions(
        formData.get('useCustomPermissions'),
        formData.get('customPermissions'),
    );

    const parsed = updateAccountSchema.safeParse({
        userId: formData.get('userId'),
        name: formData.get('name'),
        username: formData.get('username') || undefined,
        email: formData.get('email'),
        password: formData.get('password') || undefined,
        role: formData.get('role') || undefined,
        roleProfile,
        roleProfiles,
        programScope: parseProgramScope(formData.get('programScope')),
        customPermissions,
        institutionId: formData.get('institutionId') || undefined,
        actAsDinkes: parseFormBoolean(formData.get('actAsDinkes')),
    });

    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data belum lengkap.',
        };
    }

    const result = await updateAccount(actor, parsed.data);
    if (!result.ok) return { ok: false, error: result.error };

    revalidateUserPaths();
    return { ok: true, message: 'Perubahan akun disimpan.' };
}

export async function deleteAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError('admin:delete');
    if (!actor) return { ok: false, error };

    const userId = String(formData.get('userId') ?? '');
    const result = await deleteAccount(actor, userId);
    if (!result.ok) return { ok: false, error: result.error };

    revalidateUserPaths();
    return { ok: true, message: 'Pengguna berhasil dihapus permanen.' };
}
