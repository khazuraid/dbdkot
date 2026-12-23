'use client';

import {
    Activity,
    Building2,
    ChevronDown,
    PanelLeftClose,
    PanelLeftOpen,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useSyncExternalStore } from 'react';
import { getNavForActor, isNavActive, ROLE_LABEL } from '@/lib/nav';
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

type ShellBranding = {
    title: string;
    tagline: string;
    logoUrl: string | null;
};

type Props = {
    role: Role;
    roleProfile?: RoleProfile;
    roleProfiles?: RoleProfile[];
    permissions?: PermissionKey[];
    programScope?: ProgramScope;
    actAsDinkes?: boolean;
    name: string;
    email: string;
    institution: string | null;
    branding?: ShellBranding;
};

export { isNavActive };

const COLLAPSE_KEY = 'wali-epi:sidebar-collapsed';
const COLLAPSE_EVENT = 'wali-epi:sidebar-collapsed-change';
const NAV_GROUPS_KEY = 'wali-epi:nav-collapsed-groups';
const NAV_GROUPS_EVENT = 'wali-epi:nav-groups-change';

function readCollapsed() {
    try {
        return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
        return false;
    }
}

function subscribeCollapse(onChange: () => void) {
    window.addEventListener(COLLAPSE_EVENT, onChange);
    return () => window.removeEventListener(COLLAPSE_EVENT, onChange);
}

function readCollapsedGroupsRaw(): string {
    try {
        return localStorage.getItem(NAV_GROUPS_KEY) ?? '[]';
    } catch {
        return '[]';
    }
}

function subscribeCollapsedGroups(onChange: () => void) {
    window.addEventListener(NAV_GROUPS_EVENT, onChange);
    return () => window.removeEventListener(NAV_GROUPS_EVENT, onChange);
}

export function useCollapsedNavGroups() {
    const raw = useSyncExternalStore(
        subscribeCollapsedGroups,
        readCollapsedGroupsRaw,
        () => '[]',
    );
    const collapsedGroups = useMemo(() => {
        try {
            const parsed = JSON.parse(raw);
            return new Set<string>(
                Array.isArray(parsed)
                    ? parsed.filter((x): x is string => typeof x === 'string')
                    : [],
            );
        } catch {
            return new Set<string>();
        }
    }, [raw]);

    function toggleGroup(label: string) {
        const next = new Set(collapsedGroups);
        if (next.has(label)) {
            next.delete(label);
        } else {
            next.add(label);
        }
        try {
            localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify([...next]));
            window.dispatchEvent(new Event(NAV_GROUPS_EVENT));
        } catch {
            // Private window / blocked storage: keep default state.
        }
    }

    return { collapsedGroups, toggleGroup };
}

function groupListId(prefix: string, label: string) {
    return `${prefix}-${label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;
}

/**
 * Desktop navigation rail. Uses a quiet clinical surface and a single crisp
 * pine-teal active indicator so operators can scan routes without chrome noise.
 * Search (⌘K) and UserMenu live once in TopBar.
 */
export function Sidebar({
    role,
    roleProfile,
    roleProfiles,
    permissions,
    programScope = 'ALL',
    actAsDinkes = false,
    institution,
    branding,
}: Props) {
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
    const brandTagline =
        branding?.tagline || 'Vektor dan Zoonosis Reporting Information System';
    const brandLogo = branding?.logoUrl ?? null;
    const pathname = usePathname();
    const groups = useMemo(
        () => getNavForActor(role, effScope, permissions),
        [role, effScope, permissions],
    );
    const allHrefs = useMemo(
        () => groups.flatMap((g) => g.items.map((i) => i.href)),
        [groups],
    );
    const collapsed = useSyncExternalStore(
        subscribeCollapse,
        readCollapsed,
        () => false,
    );
    const { collapsedGroups, toggleGroup } = useCollapsedNavGroups();

    function toggleCollapse() {
        const next = !collapsed;
        try {
            localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
            window.dispatchEvent(new Event(COLLAPSE_EVENT));
        } catch {
            // Private window / blocked storage: keep default state.
        }
    }

    return (
        <nav
            aria-label="Navigasi utama"
            className={cn(
                'surface flex h-full shrink-0 flex-col transition-[width] duration-150 ease-out',
                collapsed
                    ? 'w-[var(--sidebar-collapsed)]'
                    : 'w-[var(--sidebar-width)]',
            )}
        >
            <div
                className={cn(
                    'flex h-[var(--topbar-height)] shrink-0 items-center border-b border-[var(--rule)] px-3',
                    collapsed ? 'justify-center' : 'justify-between gap-2',
                )}
            >
                {!collapsed && (
                    <Link
                        href={homeHref}
                        className="flex min-w-0 items-center gap-3 rounded-[var(--radius-control)] py-1 pr-1"
                    >
                        <span
                            aria-hidden
                            className={cn(
                                'flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)]',
                                brandLogo
                                    ? 'h-9 w-auto max-w-[74px] min-w-9 border border-[var(--border)] bg-white p-1 shadow-2xs'
                                    : 'size-8 bg-[var(--accent)] text-[var(--accent-ink)]',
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
                                    className="size-4"
                                    strokeWidth={1.5}
                                />
                            )}
                        </span>
                        <span className="min-w-0">
                            <span className="block truncate text-[15px] leading-tight font-bold tracking-[-0.02em] text-foreground">
                                {brandTitle}
                            </span>
                            <span
                                className="block truncate text-[11px] leading-snug font-medium text-muted-foreground"
                                title={brandTagline}
                            >
                                {brandTagline}
                            </span>
                        </span>
                    </Link>
                )}

                <button
                    type="button"
                    onClick={toggleCollapse}
                    aria-expanded={!collapsed}
                    aria-label={
                        collapsed ? 'Perluas bilah sisi' : 'Ciutkan bilah sisi'
                    }
                    title={
                        collapsed ? 'Perluas bilah sisi' : 'Ciutkan bilah sisi'
                    }
                    className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground"
                >
                    {collapsed ? (
                        <PanelLeftOpen
                            className="size-4"
                            strokeWidth={1.5}
                            aria-hidden
                        />
                    ) : (
                        <PanelLeftClose
                            className="size-4"
                            strokeWidth={1.5}
                            aria-hidden
                        />
                    )}
                </button>
            </div>

            {!collapsed && (
                <div className="border-b border-[var(--rule)] bg-[var(--raised)]/50 px-4 py-3">
                    <div className="flex items-start gap-2.5">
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
                            <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground">
                                <span
                                    aria-hidden
                                    className="size-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                                />
                                <span className="truncate">{roleLabel}</span>
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3.5">
                {groups.map((group) => {
                    const isCollapsible = group.items.length > 1;
                    const groupHasActive = group.items.some((item) =>
                        isNavActive(pathname, item.href, allHrefs),
                    );
                    const isGroupCollapsed =
                        !collapsed &&
                        isCollapsible &&
                        collapsedGroups.has(group.label);
                    const listId = groupListId('sidebar-group', group.label);

                    return (
                        <div
                            key={group.label}
                            className={cn(
                                'mt-2.5 first:mt-0',
                                !collapsed &&
                                    'border-t border-[var(--rule)] pt-2.5 first:border-t-0 first:pt-0',
                            )}
                        >
                            {!collapsed &&
                                (isCollapsible ? (
                                    <button
                                        type="button"
                                        aria-expanded={!isGroupCollapsed}
                                        aria-controls={listId}
                                        onClick={() => toggleGroup(group.label)}
                                        className={cn(
                                            'group/hdr mb-1 flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left transition-colors duration-150 hover:bg-[var(--raised)]',
                                            isGroupCollapsed && groupHasActive
                                                ? 'text-[var(--accent)]'
                                                : 'text-foreground',
                                        )}
                                    >
                                        <span className="text-[12.5px] leading-snug font-bold tracking-[-0.01em]">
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
                                                    {group.items.length}
                                                </span>
                                            )}
                                            <span className="grid size-5 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors group-hover/hdr:bg-[var(--surface)] group-hover/hdr:text-foreground">
                                                <ChevronDown
                                                    aria-hidden
                                                    strokeWidth={2.2}
                                                    className={cn(
                                                        'size-3.5 transition-transform duration-150',
                                                        isGroupCollapsed &&
                                                            '-rotate-90',
                                                    )}
                                                />
                                            </span>
                                        </span>
                                    </button>
                                ) : (
                                    <p className="mb-1 px-2.5 text-[12.5px] leading-snug font-bold tracking-[-0.01em] text-foreground">
                                        {group.label}
                                    </p>
                                ))}
                            {(collapsed || !isGroupCollapsed) && (
                                <ul id={listId} className="space-y-0.5">
                                    {group.items.map((item) => {
                                        const active = isNavActive(
                                            pathname,
                                            item.href,
                                            allHrefs,
                                        );
                                        const Icon = NAV_ICON[item.href];
                                        return (
                                            <li key={item.href}>
                                                <Link
                                                    href={item.href}
                                                    title={item.label}
                                                    aria-label={
                                                        collapsed
                                                            ? item.label
                                                            : undefined
                                                    }
                                                    aria-current={
                                                        active
                                                            ? 'page'
                                                            : undefined
                                                    }
                                                    className={cn(
                                                        'group relative flex min-h-9 items-center gap-2.5 rounded-[var(--radius-control)] py-1.5 text-[13px] leading-snug transition-colors duration-150',
                                                        collapsed
                                                            ? 'justify-center px-0'
                                                            : 'px-3',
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
                                                    {!collapsed && (
                                                        <span>
                                                            {item.label}
                                                        </span>
                                                    )}
                                                </Link>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    );
                })}
            </div>
        </nav>
    );
}
