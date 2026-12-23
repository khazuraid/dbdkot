'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import {
    defaultHomeFor,
    effectiveProgramScope,
    needsProgramScope,
    PROGRAM_SCOPE_SHORT_LABEL,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { resolveBreadcrumbs, ROLE_LABEL } from '@/lib/nav';
import {
    formatRoleProfilesLabel,
    type RoleProfile,
} from '@/lib/permissions';
import { NotificationBellButton } from './notification-bell';
import { UserMenu } from './user-menu';

export function TopBar({
    role,
    roleProfile,
    roleProfiles,
    programScope = 'ALL',
    actAsDinkes = false,
    name,
    email,
    institution,
    brandTitle,
    unreadNotifications = 0,
    canViewNotifications = true,
}: {
    role: Role;
    roleProfile?: RoleProfile;
    roleProfiles?: RoleProfile[];
    programScope?: ProgramScope;
    actAsDinkes?: boolean;
    name: string;
    email: string;
    institution: string | null;
    brandTitle?: string;
    unreadNotifications?: number;
    canViewNotifications?: boolean;
}) {
    const effScope = effectiveProgramScope(role, programScope);
    const activeProfiles =
        roleProfiles && roleProfiles.length > 0
            ? roleProfiles
            : roleProfile
              ? [roleProfile]
              : [];
    const baseRoleLabel =
        activeProfiles.length > 0
            ? formatRoleProfilesLabel(activeProfiles, true)
            : role === 'ADMIN' && actAsDinkes
              ? 'Administrator · Dinkes'
              : (ROLE_LABEL[role] ?? role);
    const roleLabel =
        activeProfiles.length === 0 &&
        needsProgramScope(role) &&
        effScope !== 'ALL'
            ? `${baseRoleLabel} · Petugas ${PROGRAM_SCOPE_SHORT_LABEL[effScope]}`
            : baseRoleLabel;
    const homeHref = defaultHomeFor(role, effScope);
    const pathname = usePathname();

    const breadcrumbItems = resolveBreadcrumbs(pathname);

    function openCommandPalette() {
        window.dispatchEvent(new CustomEvent('wali-epi:open-command'));
    }

    return (
        <header className="z-40 hidden h-14 w-full shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)]/95 px-6 backdrop-blur-sm md:flex">
            {/* Breadcrumb path */}
            <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-2 text-[13px]"
            >
                <Link
                    href={homeHref}
                    className="font-semibold text-foreground/80 transition-colors duration-150 hover:text-foreground"
                >
                    {brandTitle || 'VEKTORIS'}
                </Link>
                {breadcrumbItems.map((item, index) => (
                    <span key={item.href} className="flex items-center gap-2">
                        <span className="text-muted-foreground/50" aria-hidden>
                            /
                        </span>
                        {index === breadcrumbItems.length - 1 ? (
                            <span className="font-semibold text-foreground">
                                {item.label}
                            </span>
                        ) : (
                            <Link
                                href={item.href}
                                className="font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
                            >
                                {item.label}
                            </Link>
                        )}
                    </span>
                ))}
            </nav>

            {/* Quick Actions & Utilities */}
            <div className="flex items-center gap-3">
                {/* Search Bar Button */}
                <button
                    type="button"
                    onClick={openCommandPalette}
                    className="flex h-8 cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] px-3 text-[13px] font-medium text-foreground/80 transition-colors duration-150 hover:border-muted-foreground/50 hover:text-foreground"
                    aria-label="Pencarian cepat (Tekan Cmd+K)"
                >
                    <Search className="size-4" strokeWidth={1.75} aria-hidden />
                    <span>Cari menu atau kasus…</span>
                    <kbd className="hidden rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground sm:inline-block">
                        ⌘K
                    </kbd>
                </button>

                {/* Notification Bell */}
                {canViewNotifications && (
                    <NotificationBellButton
                        initialCount={unreadNotifications}
                    />
                )}

                <div className="h-4 w-px bg-[var(--border)]" aria-hidden />

                {/* User Menu */}
                <div className="w-44">
                    <UserMenu
                        name={name}
                        email={email}
                        roleLabel={roleLabel}
                        institution={institution}
                    />
                </div>
            </div>
        </header>
    );
}
