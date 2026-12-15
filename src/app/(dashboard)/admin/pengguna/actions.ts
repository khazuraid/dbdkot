'use server';

import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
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
async function actorOrError() {
    try {
        return { actor: await requireActor() };
    } catch {
        return { error: 'Sesi berakhir. Masuk ulang.' };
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

export async function approveAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const userId = String(formData.get('userId') ?? '');
    const roleInput = formData.get('role');
    const role = roleInput ? (String(roleInput) as Role) : undefined;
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
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidatePath('/admin/pengguna');
    return { ok: true, message: 'Akun berhasil disetujui dan diaktifkan.' };
}

export async function rejectAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const result = await rejectAccount(
        actor,
        String(formData.get('userId') ?? ''),
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidatePath('/admin/pengguna');
    return { ok: true, message: 'Pendaftaran ditolak.' };
}

export async function setAccountActiveAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const result = await setAccountActive(
        actor,
        String(formData.get('userId') ?? ''),
        formData.get('isActive') === 'true',
    );
    if (!result.ok) return { ok: false, error: result.error };

    revalidatePath('/admin/pengguna');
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
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const parsed = createAccountSchema.safeParse({
        name: formData.get('name'),
        username: formData.get('username') || undefined,
        email: formData.get('email'),
        password: formData.get('password'),
        role: formData.get('role'),
        programScope: parseProgramScope(formData.get('programScope')),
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
    revalidatePath('/admin/pengguna');
    return { ok: true, message: 'Akun dibuat dan langsung aktif.' };
}

export async function updateAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const parsed = updateAccountSchema.safeParse({
        userId: formData.get('userId'),
        name: formData.get('name'),
        username: formData.get('username') || undefined,
        email: formData.get('email'),
        password: formData.get('password') || undefined,
        role: formData.get('role') || undefined,
        programScope: parseProgramScope(formData.get('programScope')),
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

    revalidatePath('/admin/pengguna');
    revalidatePath('/pengaturan');
    revalidatePath('/(dashboard)', 'layout');
    return { ok: true, message: 'Perubahan akun disimpan.' };
}

export async function deleteAccountAction(
    _state: ActionState,
    formData: FormData,
): Promise<ActionState> {
    const { actor, error } = await actorOrError();
    if (!actor) return { ok: false, error };

    const userId = String(formData.get('userId') ?? '');
    const result = await deleteAccount(actor, userId);
    if (!result.ok) return { ok: false, error: result.error };

    revalidatePath('/admin/pengguna');
    return { ok: true, message: 'Pengguna berhasil dihapus permanen.' };
}
