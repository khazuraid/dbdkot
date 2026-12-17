import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions, users } from '@/db/schema';
import {
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { getPortalBranding } from '@/lib/branding';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { unreadNotifications } from '@/lib/domain/queries';
import {
    inferRoleProfiles,
    resolveEffectivePermissions,
} from '@/lib/permissions';
import { Sidebar } from '@/components/shell/sidebar';
import { MobileNav } from '@/components/shell/mobile-nav';
import { CommandPalette } from '@/components/shell/command-palette';
import { MobileBottomDock } from '@/components/shell/mobile-bottom-dock';
import { TopBar } from '@/components/shell/top-bar';

/**
 * Server-side gate. No session, no shell.
 */
export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    let session;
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

    const role = (user.role ?? 'PUSKESMAS') as Role;
    const programScope = effectiveProgramScope(role, user.programScope);
    if (role === 'ADMIN') {
        await ensureDatabaseSchema();
    }

    const [
        institutionRow,
        userProfileRow,
        branding,
        unreadCount,
        roleTemplates,
    ] = await Promise.all([
        user.institutionId
            ? getDb()
                  .select({ name: institutions.name })
                  .from(institutions)
                  .where(eq(institutions.id, user.institutionId))
                  .limit(1)
            : Promise.resolve([]),
        getDb()
            .select({
                actAsDinkes: users.actAsDinkes,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
            })
            .from(users)
            .where(eq(users.id, user.id))
            .limit(1)
            .catch(() => []),
        getPortalBranding(),
        unreadNotifications(user.id).catch(() => 0),
        getRolePermissionsMap().catch(() => undefined),
    ]);
    const institution: string | null = institutionRow[0]?.name ?? null;
    const actAsDinkes =
        role === 'ADMIN' && Boolean(userProfileRow[0]?.actAsDinkes);
    const storedRoleProfile = userProfileRow[0]?.roleProfile ?? null;
    const storedRoleProfiles = userProfileRow[0]?.roleProfiles ?? null;
    const customPermissions = userProfileRow[0]?.customPermissions ?? null;
    const roleProfiles = inferRoleProfiles(
        role,
        storedRoleProfiles,
        storedRoleProfile,
    );
    const roleProfile = roleProfiles[0];
    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: storedRoleProfile,
        roleProfiles: storedRoleProfiles,
        programScope,
        customPermissions,
        templateByProfile: roleTemplates,
    });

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
                unreadNotifications={unreadCount}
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
                    unreadNotifications={unreadCount}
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
