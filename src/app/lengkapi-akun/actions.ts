'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { audit } from '@/lib/audit';
import { auth } from '@/lib/auth';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    accountNeedsOnboarding,
    defaultHomeForPermissions,
    inferRoleProfiles,
    isValidIndonesianWhatsAppPhone,
    normalizeWhatsAppPhoneInput,
    resolveEffectivePermissions,
    resolveOnboardingInstitutionUpdate,
} from '@/lib/permissions';
import { effectiveProgramScope } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';

export type CompleteOnboardingResult =
    | { ok: true; redirectTo: string }
    | {
          ok: false;
          error: string;
          field?: 'institutionId' | 'whatsappPhone';
      };

export async function completeAccountOnboardingAction(input: {
    institutionId?: string;
    whatsappPhone?: string;
    whatsappOptIn?: boolean;
}): Promise<CompleteOnboardingResult> {
    let session: Awaited<ReturnType<typeof auth.api.getSession>>;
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
            whatsappPhone: users.whatsappPhone,
            whatsappOptIn: users.whatsappOptIn,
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
    const { needsInstitution, needsWhatsApp } = accountNeedsOnboarding({
        role: row.role,
        roleProfiles: currentProfiles,
        institutionId: currentInstitutionId,
        whatsappPhone: row.whatsappPhone,
    });

    const templateByProfile = await getRolePermissionsMap().catch(
        () => undefined,
    );

    if (!needsInstitution && !needsWhatsApp) {
        const effectivePerms = resolveEffectivePermissions({
            role: row.role,
            roleProfile: row.roleProfile,
            roleProfiles: row.roleProfiles,
            programScope: effectiveProgramScope(row.role, row.programScope),
            customPermissions: row.customPermissions,
            templateByProfile,
        });
        const redirectTo = defaultHomeForPermissions(
            row.role,
            effectiveProgramScope(row.role, row.programScope),
            effectivePerms,
        );
        return { ok: true, redirectTo };
    }

    let finalRole = row.role;
    let finalRoleProfile = currentProfiles[0] ?? 'SURVEILANS_PUSKESMAS';
    let finalRoleProfiles = [...currentProfiles];
    let finalProgramScope = effectiveProgramScope(row.role, row.programScope);
    let finalInstitutionId = currentInstitutionId;

    const updates: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
    };
    const changes: Record<string, { from: unknown; to: unknown }> = {};

    if (needsInstitution) {
        const rawInstitutionId = input.institutionId?.trim() ?? '';
        if (!isValidUuid(rawInstitutionId)) {
            return {
                ok: false,
                error: 'Pilih instansi yang valid.',
                field: 'institutionId',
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
                field: 'institutionId',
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
                field: 'institutionId',
            };
        }

        finalRole = next.role;
        finalRoleProfile = next.roleProfile;
        finalRoleProfiles = next.roleProfiles;
        finalProgramScope = next.programScope;
        finalInstitutionId = next.institutionId;

        updates.role = next.role;
        updates.roleProfile = next.roleProfile;
        updates.roleProfiles = next.roleProfiles;
        updates.programScope = next.programScope;
        updates.institutionId = next.institutionId;

        changes.institutionId = { from: null, to: next.institutionId };
        changes.role = { from: row.role, to: next.role };
        changes.roleProfiles = {
            from: currentProfiles,
            to: next.roleProfiles,
        };
        changes.programScope = {
            from: row.programScope,
            to: next.programScope,
        };
    }

    if (needsWhatsApp) {
        if (!isValidIndonesianWhatsAppPhone(input.whatsappPhone)) {
            return {
                ok: false,
                error: 'Nomor WhatsApp wajib diisi dengan format Indonesia yang valid (contoh: 081234567890 atau 6281234567890).',
                field: 'whatsappPhone',
            };
        }

        const normalizedPhone = normalizeWhatsAppPhoneInput(
            input.whatsappPhone,
        );
        const nextOptIn = input.whatsappOptIn ?? true;
        updates.whatsappPhone = normalizedPhone;
        updates.whatsappOptIn = nextOptIn;

        changes.whatsappPhone = {
            from: row.whatsappPhone ?? null,
            to: normalizedPhone,
        };
        changes.whatsappOptIn = {
            from: row.whatsappOptIn,
            to: nextOptIn,
        };
    }

    await db.update(users).set(updates).where(eq(users.id, row.id));

    const effectivePerms = resolveEffectivePermissions({
        role: finalRole,
        roleProfile: finalRoleProfile,
        roleProfiles: finalRoleProfiles,
        programScope: finalProgramScope,
        customPermissions: row.customPermissions,
        templateByProfile,
    });
    const redirectTo = defaultHomeForPermissions(
        finalRole,
        finalProgramScope,
        effectivePerms,
    );

    await audit({
        actor: {
            userId: row.id,
            role: finalRole,
            roleProfile: finalRoleProfile,
            roleProfiles: finalRoleProfiles,
            permissions: effectivePerms,
            programScope: finalProgramScope,
            institutionId: finalInstitutionId,
            email: row.email,
        },
        action: 'UPDATE',
        entityType: 'USER',
        entityId: row.id,
        changes,
    });

    revalidatePath('/', 'layout');
    revalidatePath('/pengaturan');
    revalidatePath('/admin/pengguna');

    return { ok: true, redirectTo };
}
