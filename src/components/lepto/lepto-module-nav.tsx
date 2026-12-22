import {
    CalendarCheck,
    ClipboardList,
    FileSpreadsheet,
    Search,
} from 'lucide-react';
import Link from 'next/link';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

export type LeptoModuleTab = 'kasus' | 'pe' | 'pemantauan' | 'rekap';

export function LeptoModuleNav({
    active,
    role,
}: {
    active: LeptoModuleTab;
    role?: Role;
}) {
    const isRs = role === 'RUMAH_SAKIT';
    const items: Array<{
        key: LeptoModuleTab;
        href: string;
        label: string;
        icon: typeof ClipboardList;
    }> = [
        {
            key: 'kasus',
            href: '/lepto',
            label: 'Daftar Kasus',
            icon: ClipboardList,
        },
        ...(isRs
            ? []
            : [
                  {
                      key: 'pe' as const,
                      href: '/lepto/pe',
                      label: 'PE Leptospirosis',
                      icon: Search,
                  },
                  {
                      key: 'pemantauan' as const,
                      href: '/lepto/pemantauan',
                      label: 'Laporan Mingguan',
                      icon: CalendarCheck,
                  },
              ]),
        {
            key: 'rekap',
            href: '/lepto/rekap',
            label: 'Rekap & Excel',
            icon: FileSpreadsheet,
        },
    ];

    return (
        <nav
            aria-label="Navigasi modul Leptospirosis"
            className="-mb-px flex flex-wrap items-center gap-1 border-b border-[var(--rule)] pt-1"
        >
            {items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.key;
                return (
                    <Link
                        key={item.key}
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                            'inline-flex items-center gap-1.5 border-b-2 px-2.5 py-1.5 text-[12.5px] font-medium transition-colors',
                            isActive
                                ? 'border-[var(--accent)] text-[var(--accent)]'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Icon className="size-3.5" aria-hidden />
                        {item.label}
                    </Link>
                );
            })}
        </nav>
    );
}
