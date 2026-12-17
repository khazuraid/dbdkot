'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { audit } from '@/lib/audit';
import { auth } from '@/lib/auth';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    accountNeedsInstitutionSelection,
    defaultHomeForPermissions,
    inferRoleProfiles,
    resolveEffectivePermissions,
    resolveOnboardingInstitutionUpdate,
} from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export type BindInstitutionResult =
    | { ok: true; redirectTo: string }
    | { ok: false; error: string };

export async function bindOwnInstitutionAction(input: {
    institutionId: string;
}): Promise<BindInstitutionResult> {
    let session;
    try {
        session = await auth.api.getSession({ headers: await headers() });
    } catch {
        return {
            ok: false,
            error: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
        };
    }

    if (!session?.user?.id) {
        return {
            ok: false,
            error: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
        };
    }

    const rawInstitutionId = input.institutionId?.trim() ?? '';
    if (!isValidUuid(rawInstitutionId)) {
        return { ok: false, error: 'Pilih instansi yang valid.' };
    }

    const db = getDb();
    const [row] = await db
        .select({
            id: users.id,
            email: users.email,
            role: users.role,
            roleProfile: users.roleProfile,
            roleProfiles: users.roleProfiles,
            customPermissions: users.customPermissions,
            programScope: users.programScope,
            isActive: users.isActive,
            status: users.status,
            existingInstitutionId: institutions.id,
        })
        .from(users)
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .where(eq(users.id, session.user.id))
        .limit(1);

    if (!row) {
        return { ok: false, error: 'Akun tidak ditemukan.' };
    }
    if (!row.isActive || row.status !== 'APPROVED') {
        return {
            ok: false,
            error: 'Akun belum disetujui atau sedang dinonaktifkan.',
        };
    }

    const currentProfiles = inferRoleProfiles(
        row.role,
        row.roleProfiles,
        row.roleProfile,
    );
    const currentInstitutionId = row.existingInstitutionId ?? null;

    if (
        !accountNeedsInstitutionSelection({
            role: row.role,
            roleProfiles: currentProfiles,
            institutionId: currentInstitutionId,
        })
    ) {
        return {
            ok: false,
            error: 'Akun Anda sudah terhubung ke instansi.',
        };
    }

    const [inst] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.id, rawInstitutionId),
                eq(institutions.isActive, true),
            ),
        )
        .limit(1);

    if (!inst) {
        return {
            ok: false,
            error: 'Instansi tidak ditemukan atau sedang tidak aktif.',
        };
    }

    const next = resolveOnboardingInstitutionUpdate({
        currentRole: row.role,
        currentRoleProfiles: currentProfiles,
        currentProgramScope: row.programScope,
        institutionId: inst.id,
        institutionType: inst.type,
    });

    if (!next) {
        return {
            ok: false,
            error: 'Jenis instansi tidak sesuai dengan peran akun Anda.',
        };
    }

    await db
        .update(users)
        .set({
            role: next.role,
            roleProfile: next.roleProfile,
            roleProfiles: next.roleProfiles,
            programScope: next.programScope,
            institutionId: next.institutionId,
            updatedAt: new Date(),
        })
        .where(eq(users.id, row.id));

    const templateByProfile = await getRolePermissionsMap().catch(
        () => undefined,
    );
    const effectivePerms = resolveEffectivePermissions({
        role: next.role,
        roleProfile: next.roleProfile,
        roleProfiles: next.roleProfiles,
        programScope: next.programScope,
        customPermissions: row.customPermissions,
        templateByProfile,
    });
    const redirectTo = defaultHomeForPermissions(
        next.role,
        next.programScope,
        effectivePerms,
    );

    await audit({
        actor: {
            userId: row.id,
            role: next.role,
            roleProfile: next.roleProfile,
            roleProfiles: next.roleProfiles,
            permissions: effectivePerms,
            programScope: next.programScope,
            institutionId: next.institutionId,
            email: row.email,
        },
        action: 'UPDATE',
        entityType: 'USER',
        entityId: row.id,
        changes: {
            institutionId: { from: null, to: next.institutionId },
            role: { from: row.role, to: next.role },
            roleProfiles: { from: currentProfiles, to: next.roleProfiles },
            programScope: { from: row.programScope, to: next.programScope },
        },
    });

    revalidatePath('/', 'layout');
    revalidatePath('/admin/pengguna');

    return { ok: true, redirectTo };
}
