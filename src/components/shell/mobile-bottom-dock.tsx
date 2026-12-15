'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    Activity,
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
import {
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from '@/lib/roles';
import { cn } from '@/lib/utils';

type DockItem = {
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    primary?: boolean;
};

const GHPR_DOCK: DockItem[] = [
    { href: '/ghpr', label: 'Kasus GHPR', icon: ShieldAlert },
    {
        href: '/ghpr/baru',
        label: 'Lapor GHPR',
        icon: FilePlus2,
        primary: true,
    },
    { href: '/ghpr/rekap', label: 'Rekap', icon: ScrollText },
    { href: '/pesan', label: 'Pesan', icon: MessageSquare },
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
}: {
    role: Role;
    programScope?: ProgramScope;
}) {
    const pathname = usePathname();
    const effScope = effectiveProgramScope(role, programScope);
    const items =
        effScope === 'GHPR'
            ? GHPR_DOCK
            : (DOCK_BY_ROLE[role] ?? DOCK_BY_ROLE.PUSKESMAS);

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
                    const active =
                        pathname === item.href ||
                        (item.href !== '/dasbor' &&
                            pathname.startsWith(`${item.href}/`));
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
