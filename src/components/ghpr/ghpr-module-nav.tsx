import Link from 'next/link';
import {
    ClipboardList,
    FileSpreadsheet,
    PawPrint,
    Syringe,
} from 'lucide-react';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';

export type GhprModuleTab = 'kasus' | 'pemantauan' | 'rekap' | 'stok';

export function GhprModuleNav({
    active,
    role,
    canViewKasus = true,
    canViewStock,
    canViewRekap = true,
    canViewPemantauan = true,
}: {
    active: GhprModuleTab;
    role: Role;
    canViewKasus?: boolean;
    canViewStock?: boolean;
    canViewRekap?: boolean;
    canViewPemantauan?: boolean;
}) {
    const showStock = canViewStock ?? (role === 'ADMIN' || role === 'DINKES');
    const items: Array<{
        key: GhprModuleTab;
        href: string;
        label: string;
        icon: typeof ClipboardList;
    }> = [
        ...(canViewKasus
            ? [
                  {
                      key: 'kasus' as const,
                      href: '/ghpr',
                      label: 'Daftar Kasus',
                      icon: ClipboardList,
                  },
              ]
            : []),
        ...(canViewPemantauan
            ? [
                  {
                      key: 'pemantauan' as const,
                      href: '/ghpr/pemantauan',
                      label: 'Pemantauan Hewan',
                      icon: PawPrint,
                  },
              ]
            : []),
        ...(canViewRekap
            ? [
                  {
                      key: 'rekap' as const,
                      href: '/ghpr/rekap',
                      label: 'Rekap & Excel',
                      icon: FileSpreadsheet,
                  },
              ]
            : []),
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

    if (items.length <= 1) {
        return null;
    }

    return (
        <nav
            aria-label="Navigasi modul GHPR"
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
