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
import { ROLE_LABEL } from '@/lib/nav';
import {
    formatRoleProfilesLabel,
    type RoleProfile,
} from '@/lib/permissions';
import { NotificationBellButton } from './notification-bell';
import { UserMenu } from './user-menu';

const ROUTE_TITLES: Record<string, string> = {
    dasbor: 'Dasbor',
    laporan: 'Kasus DBD',
    'perlu-action': 'Perlu Tindakan',
    analitik: 'Analitik Epidemiologi',
    rekap: 'Rekap Surveilans',
    baru: 'Formulir Baru',
    edit: 'Ubah Data',
    ghpr: 'Surveilans GHPR (Rabies)',
    pemantauan: 'Pemantauan Hewan',
    paghbtb: 'Surveilans PAGHBTB',
    stok: 'Stok SAR & VAR',
    pe: 'Penyelidikan Epidemiologi',
    abj: 'Surveilans ABJ',
    tugas: 'Daftar Tugas',
    verifikasi: 'Verifikasi',
    'tindak-lanjut': 'Tindak Lanjut & Fogging',
    aset: 'Logistik & Aset',
    notifikasi: 'Notifikasi',
    pengumuman: 'Pengumuman',
    pesan: 'Pesan Lapangan',
    pengaturan: 'Pengaturan',
    panduan: 'Panduan Pemula',
    admin: 'Administrasi',
    pengguna: 'Kelola Pengguna',
    'hak-akses': 'Role & Hak Akses',
    institusi: 'Fasilitas Kesehatan',
    kelurahan: 'Master Kelurahan',
    'koreksi-wilayah': 'Koreksi Wilayah',
    berkas: 'Manajemen Berkas',
    'audit-log': 'Audit Log',
};

const UUID_LIKE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DETAIL_PARENT_LABEL: Record<string, string> = {
    laporan: 'Detail Laporan',
    ghpr: 'Detail Kasus GHPR',
    paghbtb: 'Detail Kasus PAGHBTB',
    pe: 'Detail PE',
    abj: 'Detail Survei ABJ',
    pesan: 'Percakapan',
};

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

    const segments = pathname.split('/').filter(Boolean);
    const breadcrumbItems = segments.map((seg, idx) => {
        const href = `/${segments.slice(0, idx + 1).join('/')}`;
        const prev = idx > 0 ? segments[idx - 1] : '';
        const label =
            ROUTE_TITLES[seg] ??
            (UUID_LIKE.test(seg)
                ? (DETAIL_PARENT_LABEL[prev] ?? 'Detail')
                : seg);
        return { href, label };
    });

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
                    className="font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
                >
                    {brandTitle || 'VEKTORIS'}
                </Link>
                {breadcrumbItems.map((item, index) => (
                    <span key={item.href} className="flex items-center gap-2">
                        <span className="text-muted-foreground/40" aria-hidden>
                            /
                        </span>
                        {index === breadcrumbItems.length - 1 ? (
                            <span className="font-medium text-foreground">
                                {item.label}
                            </span>
                        ) : (
                            <Link
                                href={item.href}
                                className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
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
                    className="flex h-8 items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] px-3 text-[13px] text-muted-foreground transition-colors duration-150 hover:border-muted-foreground/40 hover:text-foreground"
                    aria-label="Pencarian cepat (Tekan Cmd+K)"
                >
                    <Search className="size-4" strokeWidth={1.5} aria-hidden />
                    <span>Cari</span>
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
