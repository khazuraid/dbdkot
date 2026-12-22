import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { CommandPalette } from '@/components/shell/command-palette';
import { MobileBottomDock } from '@/components/shell/mobile-bottom-dock';
import { MobileNav } from '@/components/shell/mobile-nav';
import { Sidebar } from '@/components/shell/sidebar';
import { TopBar } from '@/components/shell/top-bar';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions, users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getPortalBranding } from '@/lib/branding';
import { unreadNotifications } from '@/lib/domain/queries';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    accountNeedsInstitutionSelection,
    accountNeedsWhatsAppNumber,
    deriveBaseRoleFromProfiles,
    inferRoleProfiles,
    resolveEffectivePermissions,
} from '@/lib/permissions';
import {
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from '@/lib/roles';

/**
 * Server-side gate. No session, no shell.
 */
export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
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

    const initialRole = (user.role ?? 'PUSKESMAS') as Role;
    if (initialRole === 'ADMIN') {
        await ensureDatabaseSchema();
    }

    const [userProfileRow, branding, unreadCount, roleTemplates] =
        await Promise.all([
            getDb()
                .select({
                    role: users.role,
                    programScope: users.programScope,
                    actAsDinkes: users.actAsDinkes,
                    roleProfile: users.roleProfile,
                    roleProfiles: users.roleProfiles,
                    customPermissions: users.customPermissions,
                    whatsappPhone: users.whatsappPhone,
                    institutionId: users.institutionId,
                    existingInstitutionId: institutions.id,
                    institutionName: institutions.name,
                })
                .from(users)
                .leftJoin(
                    institutions,
                    eq(institutions.id, users.institutionId),
                )
                .where(eq(users.id, user.id))
                .limit(1)
                .catch(() => []),
            getPortalBranding(),
            unreadNotifications(user.id).catch(() => 0),
            getRolePermissionsMap().catch(() => undefined),
        ]);

    const dbUser = userProfileRow[0];
    const storedRole = (dbUser?.role ?? initialRole) as Role;
    const storedRoleProfile = dbUser?.roleProfile ?? null;
    const storedRoleProfiles = dbUser?.roleProfiles ?? null;
    const customPermissions = dbUser?.customPermissions ?? null;
    const roleProfiles = inferRoleProfiles(
        storedRole,
        storedRoleProfiles,
        storedRoleProfile,
    );
    // Profiles are the source of truth for faskes scoping, so the effective role
    // follows them (legacy rows may still carry DINKES for a program officer).
    const role: Role =
        storedRole === 'ADMIN'
            ? 'ADMIN'
            : deriveBaseRoleFromProfiles(roleProfiles);
    const programScope = effectiveProgramScope(
        role,
        dbUser?.programScope ?? user.programScope,
    );
    const validInstitutionId = dbUser
        ? (dbUser.existingInstitutionId ?? null)
        : (user.institutionId ?? null);
    const institution: string | null = dbUser?.institutionName ?? null;
    const actAsDinkes = role === 'ADMIN' && Boolean(dbUser?.actAsDinkes);

    const needsInstitution = accountNeedsInstitutionSelection({
        role,
        roleProfiles,
        institutionId: validInstitutionId,
    });
    const needsWhatsApp =
        Boolean(dbUser) && accountNeedsWhatsAppNumber(dbUser?.whatsappPhone);

    if (needsInstitution || needsWhatsApp) {
        redirect('/lengkapi-akun');
    }

    const roleProfile = roleProfiles[0];
    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: storedRoleProfile,
        roleProfiles: storedRoleProfiles,
        programScope,
        customPermissions,
        templateByProfile: roleTemplates,
    });
    const canViewNotifications = permissions.includes('notif:view');

    const name = user.name ?? 'Pengguna';
    const email = user.email ?? '';
    const shellBranding = {
        title: branding.title,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
    };

    return (
        <div className="flex min-h-dvh flex-col bg-[var(--ground)] md:fixed md:inset-0 md:h-dvh md:max-h-dvh md:flex-row md:gap-3 md:overflow-hidden md:p-3">
            <a href="#main-content" className="skip-link">
                Lewati ke konten utama
            </a>

            <MobileNav
                role={role}
                roleProfile={roleProfile}
                roleProfiles={roleProfiles}
                permissions={permissions}
                programScope={programScope}
                actAsDinkes={actAsDinkes}
                name={name}
                email={email}
                institution={institution}
                branding={shellBranding}
                unreadNotifications={canViewNotifications ? unreadCount : 0}
            />

            <aside className="hidden shrink-0 md:flex md:h-full md:flex-col md:overflow-hidden">
                <Sidebar
                    role={role}
                    roleProfile={roleProfile}
                    roleProfiles={roleProfiles}
                    permissions={permissions}
                    programScope={programScope}
                    actAsDinkes={actAsDinkes}
                    name={name}
                    email={email}
                    institution={institution}
                    branding={shellBranding}
                />
            </aside>

            {/* Desktop Workstation Pane with Pinned Navbar */}
            <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface)] md:h-full md:overflow-hidden md:rounded-[var(--radius-card)] md:border md:border-[var(--border)] md:shadow-[var(--elev-soft)]">
                <TopBar
                    role={role}
                    roleProfile={roleProfile}
                    roleProfiles={roleProfiles}
                    programScope={programScope}
                    actAsDinkes={actAsDinkes}
                    name={name}
                    email={email}
                    institution={institution}
                    brandTitle={branding.title}
                    unreadNotifications={
                        canViewNotifications ? unreadCount : 0
                    }
                    canViewNotifications={canViewNotifications}
                />
                <main
                    id="main-content"
                    tabIndex={-1}
                    className="flex min-w-0 flex-1 flex-col overflow-x-clip pb-[calc(5rem+env(safe-area-inset-bottom,0px))] outline-none md:overflow-x-hidden md:overflow-y-auto md:overscroll-contain md:pb-0"
                >
                    {children}
                </main>
            </div>

            <MobileBottomDock
                role={role}
                programScope={programScope}
                permissions={permissions}
            />
            <CommandPalette
                role={role}
                programScope={programScope}
                permissions={permissions}
                brandTitle={branding.title}
            />
        </div>
    );
}
