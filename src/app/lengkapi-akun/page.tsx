import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { FadeIn } from '@/components/shell/fade-in';
import { getDb } from '@/db';
import { institutions, users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    accountNeedsOnboarding,
    allowedInstitutionTypesForOnboarding,
    defaultHomeForPermissions,
    inferRoleProfiles,
    resolveEffectivePermissions,
} from '@/lib/permissions';
import { effectiveProgramScope } from '@/lib/roles';
import { CompleteAccountForm } from './complete-account-form';

export const instant = false;

export const metadata: Metadata = {
    title: 'Lengkapi Data Akun',
};

export default async function LengkapiAkunPage() {
    await connection();

    let session: Awaited<ReturnType<typeof auth.api.getSession>>;
    try {
        session = await auth.api.getSession({ headers: await headers() });
    } catch {
        redirect('/masuk');
    }

    if (!session?.user?.id) {
        redirect('/masuk');
    }

    const db = getDb();
    const [row] = await db
        .select({
            id: users.id,
            name: users.name,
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
            institutionName: institutions.name,
        })
        .from(users)
        .leftJoin(institutions, eq(institutions.id, users.institutionId))
        .where(eq(users.id, session.user.id))
        .limit(1);

    if (!row) {
        redirect('/masuk');
    }
    if (!row.isActive) {
        redirect('/masuk?error=disabled');
    }
    if (row.status !== 'APPROVED') {
        redirect('/masuk?error=pending');
    }

    const roleProfiles = inferRoleProfiles(
        row.role,
        row.roleProfiles,
        row.roleProfile,
    );
    const programScope = effectiveProgramScope(row.role, row.programScope);
    const existingInstitutionId = row.existingInstitutionId ?? null;
    const { needsInstitution, needsWhatsApp, needsAny } =
        accountNeedsOnboarding({
            role: row.role,
            roleProfiles,
            institutionId: existingInstitutionId,
            whatsappPhone: row.whatsappPhone,
        });

    if (!needsAny) {
        const templateByProfile = await getRolePermissionsMap().catch(
            () => undefined,
        );
        const permissions = resolveEffectivePermissions({
            role: row.role,
            roleProfile: row.roleProfile,
            roleProfiles: row.roleProfiles,
            programScope,
            customPermissions: row.customPermissions,
            templateByProfile,
        });
        redirect(
            defaultHomeForPermissions(row.role, programScope, permissions),
        );
    }

    const allowedTypes = needsInstitution
        ? allowedInstitutionTypesForOnboarding({
              role: row.role,
              roleProfiles,
          })
        : [];

    const instList =
        needsInstitution && allowedTypes.length > 0
            ? await db
                  .select({
                      id: institutions.id,
                      name: institutions.name,
                      type: institutions.type,
                      city: institutions.city,
                  })
                  .from(institutions)
                  .where(
                      and(
                          eq(institutions.isActive, true),
                          inArray(institutions.type, allowedTypes),
                      ),
                  )
                  .orderBy(asc(institutions.type), asc(institutions.name))
            : [];

    const title =
        needsInstitution && needsWhatsApp
            ? 'Lengkapi Data Akun'
            : needsInstitution
              ? 'Pilih Instansi Bertugas'
              : 'Lengkapi Nomor WhatsApp';

    const subtitle =
        needsInstitution && needsWhatsApp
            ? 'Lengkapi instansi tempat Anda bertugas serta nomor WhatsApp aktif sebelum mengakses ruang kerja surveilans.'
            : needsInstitution
              ? allowedTypes.length === 1 && allowedTypes[0] === 'PUSKESMAS'
                  ? 'Pilih Puskesmas tempat Anda bertugas agar akun terhubung ke wilayah kerja yang tepat.'
                  : allowedTypes.length === 1 &&
                      allowedTypes[0] === 'RUMAH_SAKIT'
                    ? 'Pilih Rumah Sakit tempat Anda bertugas agar akun terhubung ke fasilitas yang tepat.'
                    : 'Hubungkan akun Anda dengan Puskesmas atau Rumah Sakit agar dapat mengakses ruang kerja surveilans.'
              : 'Masukkan nomor WhatsApp aktif petugas agar notifikasi kasus, tugas PE, dan peringatan SLA dapat terkirim.';

    return (
        <FadeIn className="w-full">
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <header className="border-b border-[var(--rule)] px-6 pt-6 pb-5">
                    <h1 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] text-foreground md:text-[24px]">
                        {title}
                    </h1>
                    <p className="mt-1.5 max-w-[52ch] text-[13.5px] leading-relaxed text-muted-foreground">
                        {subtitle}
                    </p>
                </header>

                <div className="px-6 py-6">
                    <CompleteAccountForm
                        userName={row.name}
                        userEmail={row.email}
                        institutionName={row.institutionName ?? null}
                        roleProfiles={roleProfiles}
                        needsInstitution={needsInstitution}
                        needsWhatsApp={needsWhatsApp}
                        initialWhatsappOptIn={row.whatsappOptIn}
                        allowedTypes={allowedTypes}
                        institutions={instList}
                    />
                </div>
            </div>
        </FadeIn>
    );
}
