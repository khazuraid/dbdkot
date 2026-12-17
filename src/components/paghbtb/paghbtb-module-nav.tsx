import Link from 'next/link';
import { ClipboardList, FileSpreadsheet, Syringe } from 'lucide-react';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

export type PaghbtbModuleTab = 'kasus' | 'rekap' | 'stok';

export function PaghbtbModuleNav({
    active,
    role,
    canViewStock,
}: {
    active: PaghbtbModuleTab;
    role: Role;
    canViewStock?: boolean;
}) {
    const showStock = canViewStock ?? (role === 'ADMIN' || role === 'DINKES');
    const items: Array<{
        key: PaghbtbModuleTab;
        href: string;
        label: string;
        icon: typeof ClipboardList;
    }> = [
        {
            key: 'kasus',
            href: '/paghbtb',
            label: 'Daftar Kasus',
            icon: ClipboardList,
        },
        {
            key: 'rekap',
            href: '/paghbtb/rekap',
            label: 'Rekap & Excel',
            icon: FileSpreadsheet,
        },
        ...(showStock
            ? [
                  {
                      key: 'stok' as const,
                      href: '/ghpr/stok',
                      label: 'Stok SAR, VAR & SABU',
                      icon: Syringe,
                  },
              ]
            : []),
    ];

    return (
        <nav
            aria-label="Navigasi modul PAGHBTB"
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
                            'inline-flex h-9 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium transition-colors',
                            isActive
                                ? 'border-[var(--accent)] text-[var(--accent)]'
                                : 'border-transparent text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Icon className="size-3.5" aria-hidden />
                        <span>{item.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}
