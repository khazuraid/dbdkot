'use client';

import {
    Activity,
    Bell,
    Building2,
    ChevronDown,
    LogOut,
    Menu,
    Search,
    Settings,
    Wifi,
    WifiOff,
    X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import {
    getNavForActor,
    resolveBreadcrumbs,
    ROLE_LABEL,
} from '@/lib/nav';
import { NAV_ICON } from '@/lib/nav-icons';
import {
    formatRoleProfilesLabel,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import {
    defaultHomeFor,
    effectiveProgramScope,
    needsProgramScope,
    PROGRAM_SCOPE_SHORT_LABEL,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
    formatUnreadBadge,
    NotificationBellButton,
    useUnreadNotificationCount,
} from './notification-bell';
import { isNavActive, useCollapsedNavGroups } from './sidebar';
import { UserMenu } from './user-menu';

function subscribeOnline(cb: () => void) {
    window.addEventListener('online', cb);
    window.addEventListener('offline', cb);
    return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
    };
}

/**
 * Mobile header + slide-over navigation drawer below `md`.
 */
export function MobileNav({
    role,
    roleProfile,
    roleProfiles,
    permissions,
    programScope = 'ALL',
    actAsDinkes = false,
    name,
    email,
    institution,
    branding,
    unreadNotifications = 0,
}: {
    role: Role;
    roleProfile?: RoleProfile;
    roleProfiles?: RoleProfile[];
    permissions?: PermissionKey[];
    programScope?: ProgramScope;
    actAsDinkes?: boolean;
    name: string;
    email: string;
    institution: string | null;
    branding?: { title: string; tagline: string; logoUrl: string | null };
    unreadNotifications?: number;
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
    const homeHref = defaultHomeFor(role, effScope, permissions);
    const brandTitle = branding?.title || 'VEKTORIS';
    const brandLogo = branding?.logoUrl ?? null;
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const online = useSyncExternalStore(
        subscribeOnline,
        () => navigator.onLine,
        () => true,
    );
    const closeRef = useRef<HTMLButtonElement>(null);
    const canViewNotifications =
        !permissions || permissions.includes('notif:view');
    const liveUnread = useUnreadNotificationCount(
        unreadNotifications,
        canViewNotifications,
    );
    const unreadBadge = formatUnreadBadge(liveUnread);
    const groups = useMemo(
        () => getNavForActor(role, effScope, permissions),
        [role, effScope, permissions],
    );
    const allHrefs = useMemo(
        () => groups.flatMap((g) => g.items.map((i) => i.href)),
        [groups],
    );
    const currentPageLabel = useMemo(() => {
        const crumbs = resolveBreadcrumbs(pathname);
        return crumbs[crumbs.length - 1]?.label ?? 'Dasbor';
    }, [pathname]);
    const { collapsedGroups, toggleGroup } = useCollapsedNavGroups();

    useEffect(() => {
        if (!open) return;
        closeRef.current?.focus();
        function onKey(event: KeyboardEvent) {
            if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open]);

    async function handleSignOut() {
        if (signingOut) return;
        setSigningOut(true);
        try {
            await authClient.signOut();
        } finally {
            setOpen(false);
            window.location.replace('/masuk');
        }
    }

    return (
        <>
            <header className="sticky top-0 z-40 flex h-[calc(var(--topbar-height)+env(safe-area-inset-top,0px))] w-full shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md md:hidden">
                <div className="flex min-w-0 items-center gap-2.5">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setOpen(true)}
                        aria-label="Buka menu navigasi"
                        aria-expanded={open}
                        className="size-10 shrink-0 text-foreground"
                    >
                        <Menu className="size-5" aria-hidden />
                    </Button>
                    <Link
                        href={homeHref}
                        className="flex min-w-0 items-center gap-2"
                    >
                        <span
                            aria-hidden
                            className={cn(
                                'flex shrink-0 items-center justify-center overflow-hidden rounded-[7px]',
                                brandLogo
                                    ? 'h-8 w-auto max-w-[66px] min-w-8 border border-[var(--border)] bg-white p-0.5 shadow-2xs'
                                    : 'size-7 bg-[var(--accent)] text-[var(--accent-ink)]',
                            )}
                        >
                            {brandLogo ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                    src={brandLogo}
                                    alt={brandTitle}
                                    decoding="async"
                                    className="block h-auto max-h-full w-auto max-w-full object-contain"
                                />
                            ) : (
                                <Activity
                                    className="size-3.5"
                                    strokeWidth={2.2}
                                />
                            )}
                        </span>
                        <span className="min-w-0">
                            <span className="block truncate text-[14.5px] leading-tight font-bold tracking-[-0.015em] text-foreground">
                                {brandTitle}
                            </span>
                            <span className="block truncate text-[11px] leading-tight font-medium text-muted-foreground">
                                {currentPageLabel}
                            </span>
                        </span>
                    </Link>
                </div>

                <div className="flex items-center gap-1.5">
                    <span
                        title={online ? 'Koneksi aktif' : 'Mode luring'}
                        className={cn(
                            'inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 text-[11px] font-medium',
                            online
                                ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                : 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
                        )}
                    >
                        {online ? (
                            <Wifi className="size-3" aria-hidden />
                        ) : (
                            <WifiOff className="size-3" aria-hidden />
                        )}
                        <span className="sr-only sm:not-sr-only">
                            {online ? 'Online' : 'Offline'}
                        </span>
                    </span>
                    {canViewNotifications && (
                        <NotificationBellButton
                            initialCount={unreadNotifications}
                        />
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Pencarian cepat (Ctrl+K)"
                        className="size-10 shrink-0 text-foreground"
                        onClick={() =>
                            window.dispatchEvent(
                                new Event('wali-epi:open-command'),
                            )
                        }
                    >
                        <Search className="size-[18px]" strokeWidth={1.75} aria-hidden />
                    </Button>
                </div>
            </header>

            {open &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Navigasi utama"
                        className="fixed inset-0 z-[60] flex md:hidden"
                    >
                        <div
                            className="fixed inset-0 bg-[var(--text)]/25 backdrop-blur-[1px]"
                            aria-hidden
                            onClick={() => setOpen(false)}
                        />
                        <nav className="relative flex h-full w-[min(320px,88vw)] flex-col border-r border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-pop)]">
                            <div className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--rule)] px-4">
                                <div className="flex items-center gap-2.5">
                                    <span
                                        aria-hidden
                                        className={cn(
                                            'flex shrink-0 items-center justify-center overflow-hidden rounded-[7px]',
                                            brandLogo
                                                ? 'h-8 w-auto max-w-[66px] min-w-8 border border-[var(--border)] bg-white p-0.5 shadow-2xs'
                                                : 'size-7 bg-[var(--accent)] text-[var(--accent-ink)]',
                                        )}
                                    >
                                        {brandLogo ? (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                                src={brandLogo}
                                                alt={brandTitle}
                                                decoding="async"
                                                className="block h-auto max-h-full w-auto max-w-full object-contain"
                                            />
                                        ) : (
                                            <Activity
                                                className="size-3.5"
                                                strokeWidth={2.2}
                                            />
                                        )}
                                    </span>
                                    <span className="text-[15px] font-bold tracking-[-0.02em] text-foreground">
                                        {brandTitle}
                                    </span>
                                </div>
                                <Button
                                    ref={closeRef}
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setOpen(false)}
                                    aria-label="Tutup menu"
                                    className="size-9 text-foreground"
                                >
                                    <X className="size-4" aria-hidden />
                                </Button>
                            </div>

                            <div className="flex items-start gap-2.5 border-b border-[var(--rule)] bg-[var(--raised)]/50 px-4 py-3">
                                <Building2
                                    className="mt-0.5 size-4 shrink-0 text-[var(--accent)]"
                                    strokeWidth={1.75}
                                    aria-hidden
                                />
                                <div className="min-w-0">
                                    <p className="truncate text-[12.5px] leading-snug font-semibold text-foreground">
                                        {institution ??
                                            (activeProfiles.includes('DKPPP')
                                                ? 'DKPPP (Kesehatan Hewan)'
                                                : role === 'DINKES'
                                                  ? 'Dinas Kesehatan'
                                                  : role === 'ADMIN'
                                                    ? actAsDinkes
                                                        ? 'Dinas Kesehatan · Pusat Administrator'
                                                        : 'Pusat Administrator'
                                                    : 'Fasilitas Kesehatan')}
                                    </p>
                                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                                        <span className="inline-block size-1.5 rounded-full bg-[var(--accent)]" />
                                        {roleLabel}
                                    </p>
                                </div>
                            </div>

                            <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3.5">
                                {groups.map((group) => {
                                    const isCollapsible =
                                        group.items.length > 1;
                                    const groupHasActive = group.items.some(
                                        (item) =>
                                            isNavActive(
                                                pathname,
                                                item.href,
                                                allHrefs,
                                            ),
                                    );
                                    const isGroupCollapsed =
                                        isCollapsible &&
                                        collapsedGroups.has(group.label);
                                    const listId = `mobile-group-${group.label
                                        .toLowerCase()
                                        .replace(/[^a-z0-9]+/g, '-')
                                        .replace(/^-|-$/g, '')}`;

                                    return (
                                        <div
                                            key={group.label}
                                            className="border-t border-[var(--rule)] pt-2.5 first:border-t-0 first:pt-0"
                                        >
                                            {isCollapsible ? (
                                                <button
                                                    type="button"
                                                    aria-expanded={
                                                        !isGroupCollapsed
                                                    }
                                                    aria-controls={listId}
                                                    onClick={() =>
                                                        toggleGroup(group.label)
                                                    }
                                                    className={cn(
                                                        'group/hdr mb-1 flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--raised)]',
                                                        isGroupCollapsed &&
                                                            groupHasActive
                                                            ? 'text-[var(--accent)]'
                                                            : 'text-foreground',
                                                    )}
                                                >
                                                    <span className="text-[13px] leading-snug font-bold tracking-[-0.01em]">
                                                        {group.label}
                                                    </span>
                                                    <span className="flex shrink-0 items-center gap-1.5">
                                                        {isGroupCollapsed &&
                                                            groupHasActive && (
                                                                <span
                                                                    aria-hidden
                                                                    className="size-1.5 rounded-full bg-[var(--accent)]"
                                                                />
                                                            )}
                                                        {isGroupCollapsed && (
                                                            <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[10.5px] leading-none font-semibold text-muted-foreground tabular-nums">
                                                                {
                                                                    group.items
                                                                        .length
                                                                }
                                                            </span>
                                                        )}
                                                        <span className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors group-hover/hdr:bg-[var(--surface)] group-hover/hdr:text-foreground">
                                                            <ChevronDown
                                                                aria-hidden
                                                                strokeWidth={
                                                                    2.2
                                                                }
                                                                className={cn(
                                                                    'size-4 transition-transform duration-150',
                                                                    isGroupCollapsed &&
                                                                        '-rotate-90',
                                                                )}
                                                            />
                                                        </span>
                                                    </span>
                                                </button>
                                            ) : (
                                                <p className="mb-1 px-2.5 text-[13px] leading-snug font-bold tracking-[-0.01em] text-foreground">
                                                    {group.label}
                                                </p>
                                            )}
                                            {!isGroupCollapsed && (
                                                <ul
                                                    id={listId}
                                                    className="space-y-0.5"
                                                >
                                                    {group.items.map((item) => {
                                                        const active =
                                                            isNavActive(
                                                                pathname,
                                                                item.href,
                                                                allHrefs,
                                                            );
                                                        const Icon =
                                                            NAV_ICON[item.href];
                                                        return (
                                                            <li key={item.href}>
                                                                <Link
                                                                    href={
                                                                        item.href
                                                                    }
                                                                    onClick={() =>
                                                                        setOpen(
                                                                            false,
                                                                        )
                                                                    }
                                                                    aria-current={
                                                                        active
                                                                            ? 'page'
                                                                            : undefined
                                                                    }
                                                                    className={cn(
                                                                        'group relative flex min-h-[42px] items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[14px] leading-snug transition-colors',
                                                                        active
                                                                            ? 'bg-[var(--active)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent)]/15 ring-inset'
                                                                            : 'font-medium text-foreground/80 hover:bg-[var(--raised)] hover:text-foreground',
                                                                    )}
                                                                >
                                                                    {Icon && (
                                                                        <Icon
                                                                            className={cn(
                                                                                'size-4 shrink-0',
                                                                                active
                                                                                    ? 'text-[var(--accent)]'
                                                                                    : 'text-foreground/55 group-hover:text-foreground',
                                                                            )}
                                                                            strokeWidth={
                                                                                active
                                                                                    ? 2
                                                                                    : 1.75
                                                                            }
                                                                            aria-hidden
                                                                        />
                                                                    )}
                                                                    <span>
                                                                        {
                                                                            item.label
                                                                        }
                                                                    </span>
                                                                </Link>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </div>
                                    );
                                })}

                                <div className="border-t border-[var(--rule)] pt-2.5">
                                    <p className="mb-1 px-2.5 text-[13px] leading-snug font-bold tracking-[-0.01em] text-foreground">
                                        Akun &amp; Utilitas
                                    </p>
                                    <ul className="space-y-0.5">
                                        {canViewNotifications && (
                                            <li>
                                                <Link
                                                    href="/notifikasi"
                                                    onClick={() =>
                                                        setOpen(false)
                                                    }
                                                    className={cn(
                                                        'relative flex min-h-[42px] items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[14px] leading-snug transition-colors',
                                                        pathname ===
                                                            '/notifikasi'
                                                            ? 'bg-[var(--active)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent)]/15 ring-inset'
                                                            : 'font-medium text-foreground/80 hover:bg-[var(--raised)] hover:text-foreground',
                                                    )}
                                                >
                                                    <Bell
                                                        className={cn(
                                                            'size-4 shrink-0',
                                                            pathname ===
                                                                '/notifikasi'
                                                                ? 'text-[var(--accent)]'
                                                                : 'text-foreground/55',
                                                        )}
                                                        strokeWidth={1.75}
                                                        aria-hidden
                                                    />
                                                    <span>Notifikasi</span>
                                                    {unreadBadge ? (
                                                        <span
                                                            data-numeric
                                                            className="ml-auto rounded-full bg-[var(--negative)] px-1.5 py-0.5 font-mono text-[10.5px] leading-none font-semibold text-white tabular-nums"
                                                        >
                                                            {unreadBadge}
                                                        </span>
                                                    ) : null}
                                                </Link>
                                            </li>
                                        )}
                                        <li>
                                            <Link
                                                href="/pengaturan"
                                                onClick={() => setOpen(false)}
                                                className={cn(
                                                    'relative flex min-h-[42px] items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[14px] leading-snug transition-colors',
                                                    pathname === '/pengaturan'
                                                        ? 'bg-[var(--active)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent)]/15 ring-inset'
                                                        : 'font-medium text-foreground/80 hover:bg-[var(--raised)] hover:text-foreground',
                                                )}
                                            >
                                                <Settings
                                                    className={cn(
                                                        'size-4 shrink-0',
                                                        pathname ===
                                                            '/pengaturan'
                                                            ? 'text-[var(--accent)]'
                                                            : 'text-foreground/55',
                                                    )}
                                                    strokeWidth={1.75}
                                                    aria-hidden
                                                />
                                                <span>Pengaturan</span>
                                            </Link>
                                        </li>
                                        <li>
                                            <button
                                                type="button"
                                                onClick={handleSignOut}
                                                disabled={signingOut}
                                                className="relative flex min-h-[44px] w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-left text-[14px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                                            >
                                                <LogOut
                                                    className="size-4 shrink-0"
                                                    strokeWidth={1.75}
                                                    aria-hidden
                                                />
                                                <span>
                                                    {signingOut
                                                        ? 'Keluar...'
                                                        : 'Keluar'}
                                                </span>
                                            </button>
                                        </li>
                                    </ul>
                                </div>
                            </div>

                            <div className="border-t border-[var(--rule)] p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                                <UserMenu
                                    name={name}
                                    email={email}
                                    roleLabel={roleLabel}
                                    institution={institution}
                                    onNavigate={() => setOpen(false)}
                                />
                            </div>
                        </nav>
                    </div>,
                    document.body,
                )}
        </>
    );
}
