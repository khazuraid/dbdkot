'use client';

import {
    Activity,
    Droplets,
    FilePlus2,
    FileText,
    LayoutDashboard,
    MessageSquare,
    PlusCircle,
    ScrollText,
    Search,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { hasPermission, type PermissionKey } from '@/lib/permissions';
import {
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { cn } from '@/lib/utils';
import { isNavActive } from './sidebar';

type DockItem = {
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    primary?: boolean;
};

const GHPR_DOCK: DockItem[] = [
    { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
    { href: '/ghpr', label: 'GHPR', icon: ShieldAlert },
    {
        href: '/ghpr/baru',
        label: 'Lapor',
        icon: FilePlus2,
        primary: true,
    },
    { href: '/ghpr/rekap', label: 'Rekap', icon: ScrollText },
    { href: '/pesan', label: 'Pesan', icon: MessageSquare },
];

const PAGHBTB_DOCK: DockItem[] = [
    { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
    { href: '/paghbtb', label: 'PAGHBTB', icon: ShieldAlert },
    {
        href: '/paghbtb/baru',
        label: 'Lapor',
        icon: FilePlus2,
        primary: true,
    },
    { href: '/paghbtb/rekap', label: 'Rekap', icon: ScrollText },
    { href: '/pesan', label: 'Pesan', icon: MessageSquare },
];

const LEPTO_DOCK: DockItem[] = [
    { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
    { href: '/lepto', label: 'Lepto', icon: Droplets },
    {
        href: '/lepto/baru',
        label: 'Lapor',
        icon: FilePlus2,
        primary: true,
    },
    { href: '/lepto/pe', label: 'PE Lepto', icon: Search },
    { href: '/lepto/rekap', label: 'Rekap', icon: ScrollText },
];

const DKPPP_DOCK: DockItem[] = [
    { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
    {
        href: '/ghpr/pemantauan',
        label: 'Pantau HPR',
        icon: ShieldAlert,
        primary: true,
    },
    { href: '/pengumuman', label: 'Pengumuman', icon: ScrollText },
    { href: '/pesan', label: 'Pesan', icon: MessageSquare },
];

const LINSEK_DOCK: DockItem[] = [
    { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
    { href: '/laporan', label: 'DBD', icon: FileText },
    { href: '/ghpr', label: 'GHPR', icon: ShieldAlert },
    { href: '/paghbtb', label: 'PAGHBTB', icon: ScrollText },
    { href: '/lepto', label: 'Lepto', icon: Droplets },
];

const DOCK_BY_ROLE: Record<Role, DockItem[]> = {
    RUMAH_SAKIT: [
        { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
        { href: '/laporan', label: 'Laporan', icon: FileText },
        {
            href: '/laporan/baru',
            label: 'Lapor',
            icon: FilePlus2,
            primary: true,
        },
        { href: '/laporan/analitik', label: 'Peta', icon: Activity },
    ],
    PUSKESMAS: [
        { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
        { href: '/laporan', label: 'Kasus', icon: FileText },
        { href: '/pe/baru', label: 'Buat PE', icon: PlusCircle, primary: true },
        { href: '/abj', label: 'ABJ', icon: ShieldCheck },
        { href: '/tindak-lanjut', label: 'Fogging', icon: Activity },
    ],
    DINKES: [
        { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
        { href: '/laporan', label: 'Kasus', icon: FileText },
        {
            href: '/pe?tab=verifikasi',
            label: 'Verifikasi',
            icon: Search,
            primary: true,
        },
        { href: '/abj', label: 'ABJ', icon: ShieldCheck },
        { href: '/tindak-lanjut', label: 'Fogging', icon: Activity },
    ],
    ADMIN: [
        { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
        { href: '/laporan', label: 'Kasus', icon: FileText },
        {
            href: '/admin/pengguna',
            label: 'Pengguna',
            icon: ShieldCheck,
            primary: true,
        },
        { href: '/tindak-lanjut', label: 'Fogging', icon: Activity },
    ],
};

export function MobileBottomDock({
    role,
    programScope = 'ALL',
    permissions,
}: {
    role: Role;
    programScope?: ProgramScope;
    permissions?: PermissionKey[];
}) {
    const pathname = usePathname();
    const effScope = effectiveProgramScope(role, programScope);
    const baseItems = (() => {
        if (permissions) {
            const hasDbd = hasPermission(permissions, 'dbd:view');
            const hasGhpr = hasPermission(permissions, 'ghpr:view');
            const hasPaghbtb = hasPermission(permissions, 'paghbtb:view');
            const hasLepto = hasPermission(permissions, 'lepto:view');
            const hasWrite =
                hasPermission(permissions, 'dbd:create') ||
                hasPermission(permissions, 'dbd:update') ||
                hasPermission(permissions, 'pe:create') ||
                hasPermission(permissions, 'ghpr:create') ||
                hasPermission(permissions, 'paghbtb:create') ||
                hasPermission(permissions, 'lepto:create');
            if (
                !hasDbd &&
                !hasPaghbtb &&
                !hasLepto &&
                !hasPermission(permissions, 'ghpr:create') &&
                !hasPermission(permissions, 'rekap:view') &&
                hasPermission(permissions, 'ghpr_hewan:view')
            ) {
                return DKPPP_DOCK;
            }
            if (!hasDbd && hasGhpr) {
                return GHPR_DOCK.filter(
                    (i) =>
                        i.href !== '/ghpr/baru' ||
                        hasPermission(permissions, 'ghpr:create'),
                );
            }
            if (!hasDbd && !hasGhpr && hasPaghbtb) {
                return PAGHBTB_DOCK.filter(
                    (i) =>
                        i.href !== '/paghbtb/baru' ||
                        hasPermission(permissions, 'paghbtb:create'),
                );
            }
            if (!hasDbd && !hasGhpr && !hasPaghbtb && hasLepto) {
                return LEPTO_DOCK.filter((i) => {
                    if (i.href === '/lepto/baru') {
                        return hasPermission(permissions, 'lepto:create');
                    }
                    if (i.href === '/lepto/pe') {
                        return role !== 'RUMAH_SAKIT';
                    }
                    if (i.href === '/lepto/pemantauan') {
                        return (
                            role !== 'RUMAH_SAKIT' &&
                            (hasPermission(permissions, 'lepto:update') ||
                                hasPermission(permissions, 'lepto:create'))
                        );
                    }
                    return true;
                });
            }
            if (!hasWrite && hasDbd) {
                return LINSEK_DOCK.filter((i) => {
                    if (i.href === '/ghpr') return hasGhpr;
                    if (i.href === '/paghbtb') return hasPaghbtb;
                    if (i.href === '/lepto') return hasLepto;
                    return true;
                });
            }
        }
        return effScope === 'ZOONOSIS'
            ? GHPR_DOCK
            : effScope === 'PAGHBTB'
              ? PAGHBTB_DOCK
              : (DOCK_BY_ROLE[role] ?? DOCK_BY_ROLE.PUSKESMAS);
    })();
    const items = baseItems;

    return (
        <nav
            aria-label="Navigasi cepat bawah"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
        >
            <ul
                className={cn(
                    'mx-auto grid max-w-md items-center gap-1',
                    items.length === 5 ? 'grid-cols-5' : 'grid-cols-4',
                )}
            >
                {items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavActive(
                        pathname,
                        item.href,
                        items.map((i) => i.href),
                    );
                    return (
                        <li key={item.href}>
                            <Link
                                href={item.href}
                                className={cn(
                                    'flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] px-2 py-1 text-[11px] font-medium transition-colors active:scale-[0.98]',
                                    item.primary
                                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                        : active
                                          ? 'bg-[var(--active)] text-[var(--accent)]'
                                          : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Icon className="size-4" aria-hidden />
                                <span className="truncate">{item.label}</span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
