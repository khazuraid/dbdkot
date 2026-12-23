import { hasPermission, type PermissionKey } from './permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessPaghbtb,
    type ProgramScope,
    type Role,
} from './roles';

export type NavItem = {
    href: string;
    label: string;
};

export type NavGroup = {
    label: string;
    items: NavItem[];
};

/**
 * Navigation per role — deduplicated and consolidated.
 * - `/logistik` merged into `/aset` ("Logistik & Aset Vektor").
 * - `/laporan/perlu-action` merged into `/laporan?stage=action` (and PE Verifikasi for Dinkes).
 * - `/pe` consolidates Riwayat, Tugas PE, Verifikasi PE, Analitik, plus CTA Form PE & Custom Surat.
 * - `/abj` consolidates Monitoring & Peta ABJ, Verifikasi ABJ, plus CTA Input Survei ABJ.
 * - Desktop utilities (`/notifikasi`, `/pengaturan`) live in TopBar / UserMenu (and MobileNav quick links).
 * - Includes the GHPR (Rabies) surveillance module per role.
 */
export const NAV: Record<Role, NavGroup[]> = {
    RUMAH_SAKIT: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/radar-ai', label: 'Radar AI & EWS' },
            ],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Kasus DBD' },
                { href: '/laporan/analitik', label: 'Peta & Tren DBD' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
            ],
        },
        {
            label: 'Surveilans Leptospirosis',
            items: [
                { href: '/lepto', label: 'Kasus Leptospirosis' },
                { href: '/lepto/rekap', label: 'Rekap Leptospirosis' },
            ],
        },
        {
            label: 'Hewan Berbisa (PAGHBTB)',
            items: [
                { href: '/paghbtb', label: 'Kasus PAGHBTB' },
                { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' },
            ],
        },
        {
            label: 'Komunikasi & Panduan',
            items: [
                { href: '/pengumuman', label: 'Pengumuman' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    PUSKESMAS: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/radar-ai', label: 'Radar AI & EWS' },
            ],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Kasus DBD' },
                { href: '/laporan/analitik', label: 'Peta & Klaster DBD' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'Pengendalian Vektor & PE',
            items: [
                { href: '/pe', label: 'PE DBD' },
                { href: '/abj', label: 'Survei Jentik (ABJ)' },
                { href: '/tindak-lanjut', label: 'Fogging & Tindak Lanjut' },
                { href: '/aset', label: 'Logistik & Aset Vektor' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
            ],
        },
        {
            label: 'Surveilans Leptospirosis',
            items: [
                { href: '/lepto', label: 'Kasus Leptospirosis' },
                { href: '/lepto/pe', label: 'PE Leptospirosis' },
                { href: '/lepto/pemantauan', label: 'Pemantauan Mingguan' },
                { href: '/lepto/rekap', label: 'Rekap Leptospirosis' },
            ],
        },
        {
            label: 'Hewan Berbisa (PAGHBTB)',
            items: [
                { href: '/paghbtb', label: 'Kasus PAGHBTB' },
                { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' },
            ],
        },
        {
            label: 'Komunikasi & Panduan',
            items: [
                { href: '/pengumuman', label: 'Pengumuman' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    DINKES: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/radar-ai', label: 'Radar AI & EWS' },
            ],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Kasus DBD' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi Wilayah DBD',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster DBD' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'Pengendalian Vektor & PE',
            items: [
                { href: '/pe', label: 'PE & Verifikasi DBD' },
                { href: '/abj', label: 'Survei Jentik (ABJ)' },
                { href: '/tindak-lanjut', label: 'Fogging & Tindak Lanjut' },
                { href: '/aset', label: 'Logistik & Aset Vektor' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/pemantauan', label: 'Observasi Hewan (14 Hr)' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
                { href: '/ghpr/stok', label: 'Stok SAR, VAR & SABU' },
            ],
        },
        {
            label: 'Surveilans Leptospirosis',
            items: [
                { href: '/lepto', label: 'Kasus Leptospirosis' },
                { href: '/lepto/pe', label: 'PE & Verifikasi Lepto' },
                { href: '/lepto/pemantauan', label: 'Pemantauan Mingguan' },
                { href: '/lepto/rekap', label: 'Rekap Leptospirosis' },
            ],
        },
        {
            label: 'Hewan Berbisa (PAGHBTB)',
            items: [
                { href: '/paghbtb', label: 'Kasus PAGHBTB' },
                { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' },
            ],
        },
        {
            label: 'Master Wilayah & Faskes',
            items: [
                {
                    href: '/admin/institusi',
                    label: 'Institusi & Rabies Center',
                },
                { href: '/admin/kelurahan', label: 'Kelurahan & Zonasi' },
                {
                    href: '/admin/rujukan-luar-wilayah',
                    label: 'Rujukan WA Luar Wilayah',
                },
            ],
        },
        {
            label: 'Komunikasi & Panduan',
            items: [
                { href: '/pengumuman', label: 'Pengumuman' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    ADMIN: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/radar-ai', label: 'Radar AI & EWS' },
            ],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Kasus DBD' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi Wilayah DBD',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster DBD' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'Pengendalian Vektor & PE',
            items: [
                { href: '/pe', label: 'PE & Verifikasi DBD' },
                { href: '/abj', label: 'Survei Jentik (ABJ)' },
                { href: '/tindak-lanjut', label: 'Fogging & Tindak Lanjut' },
                { href: '/aset', label: 'Logistik & Aset Vektor' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/pemantauan', label: 'Observasi Hewan (14 Hr)' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
                { href: '/ghpr/stok', label: 'Stok SAR, VAR & SABU' },
            ],
        },
        {
            label: 'Hewan Berbisa (PAGHBTB)',
            items: [
                { href: '/paghbtb', label: 'Kasus PAGHBTB' },
                { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' },
            ],
        },
        {
            label: 'Surveilans Leptospirosis',
            items: [
                { href: '/lepto', label: 'Kasus Leptospirosis' },
                { href: '/lepto/pe', label: 'PE & Verifikasi Lepto' },
                { href: '/lepto/pemantauan', label: 'Pemantauan Mingguan' },
                { href: '/lepto/rekap', label: 'Rekap Leptospirosis' },
            ],
        },
        {
            label: 'Master Data & Keamanan',
            items: [
                { href: '/admin/pengguna', label: 'Pengguna & Akun' },
                { href: '/admin/hak-akses', label: 'Hak Akses & Role' },
                {
                    href: '/admin/institusi',
                    label: 'Institusi & Rabies Center',
                },
                { href: '/admin/kelurahan', label: 'Kelurahan & Zonasi' },
                {
                    href: '/admin/rujukan-luar-wilayah',
                    label: 'Rujukan WA Luar Wilayah',
                },
                { href: '/admin/audit-log', label: 'Audit Log Keamanan' },
                { href: '/admin/berkas', label: 'Arsip Lampiran' },
            ],
        },
        {
            label: 'Komunikasi & Panduan',
            items: [
                { href: '/pengumuman', label: 'Pengumuman' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
};

export const ROUTE_TITLES: Record<string, string> = {
    dasbor: 'Dasbor',
    'radar-ai': 'Radar AI & EWS',
    laporan: 'Surveilans DBD',
    'perlu-action': 'Perlu Tindakan',
    analitik: 'Peta & Klaster',
    rekap: 'Rekap Surveilans',
    baru: 'Formulir Baru',
    edit: 'Ubah Data',
    ghpr: 'Surveilans GHPR (Rabies)',
    lepto: 'Surveilans Leptospirosis',
    pemantauan: 'Pemantauan',
    paghbtb: 'Hewan Berbisa (PAGHBTB)',
    stok: 'Stok SAR, VAR & SABU',
    pe: 'Penyelidikan Epidemiologi',
    abj: 'Survei Jentik (ABJ)',
    tugas: 'Daftar Tugas',
    verifikasi: 'Verifikasi',
    'tindak-lanjut': 'Fogging & Tindak Lanjut',
    aset: 'Logistik & Aset Vektor',
    notifikasi: 'Notifikasi',
    pengumuman: 'Pengumuman',
    pesan: 'Pesan Lapangan',
    pengaturan: 'Pengaturan',
    panduan: 'Panduan Pemula',
    admin: 'Administrasi',
    pengguna: 'Pengguna & Akun',
    'hak-akses': 'Hak Akses & Role',
    institusi: 'Institusi & Rabies Center',
    kelurahan: 'Kelurahan & Zonasi',
    'koreksi-wilayah': 'Koreksi Wilayah DBD',
    'rujukan-luar-wilayah': 'Rujukan WA Luar Wilayah',
    berkas: 'Arsip Lampiran',
    'audit-log': 'Audit Log Keamanan',
};

const UUID_LIKE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DETAIL_PARENT_LABEL: Record<string, string> = {
    laporan: 'Detail Laporan DBD',
    ghpr: 'Detail Kasus GHPR',
    lepto: 'Detail Kasus Leptospirosis',
    paghbtb: 'Detail Kasus PAGHBTB',
    pe: 'Detail PE',
    abj: 'Detail Survei ABJ',
    pesan: 'Percakapan',
};

export function resolveBreadcrumbs(
    pathname: string,
): Array<{ href: string; label: string }> {
    const segments = pathname.split('/').filter(Boolean);
    return segments.map((seg, idx) => {
        const href = `/${segments.slice(0, idx + 1).join('/')}`;
        const prev = idx > 0 ? segments[idx - 1] : '';
        const label =
            ROUTE_TITLES[seg] ??
            (UUID_LIKE.test(seg)
                ? (DETAIL_PARENT_LABEL[prev] ?? 'Detail')
                : seg);
        return { href, label };
    });
}

export const ROLE_LABEL: Record<Role, string> = {
    ADMIN: 'Administrator',
    DINKES: 'Dinas Kesehatan',
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'Rumah Sakit',
};

const DBD_GROUP_LABELS = new Set([
    'Surveilans DBD',
    'Pengendalian Vektor & PE',
]);

const GHPR_GROUP_LABELS = new Set([
    'Surveilans Rabies (GHPR)',
    'Surveilans Leptospirosis',
]);

const PAGHBTB_GROUP_LABELS = new Set(['Hewan Berbisa (PAGHBTB)']);

function isNavItemPermitted(
    href: string,
    perms: readonly PermissionKey[],
): boolean {
    switch (href) {
        case '/dasbor':
            return (
                hasPermission(perms, 'dasbor:view') ||
                hasPermission(perms, 'dbd:view')
            );
        case '/radar-ai':
            return (
                hasPermission(perms, 'dasbor:view') ||
                hasPermission(perms, 'dbd:view') ||
                hasPermission(perms, 'ghpr:view') ||
                hasPermission(perms, 'ghpr_hewan:view') ||
                hasPermission(perms, 'paghbtb:view') ||
                hasPermission(perms, 'lepto:view')
            );
        case '/laporan':
        case '/laporan/analitik':
            return hasPermission(perms, 'dbd:view');
        case '/laporan/rekap':
            return (
                hasPermission(perms, 'dbd:view') &&
                hasPermission(perms, 'rekap:view')
            );
        case '/laporan/baru':
            return hasPermission(perms, 'dbd:create');
        case '/admin/koreksi-wilayah':
            return hasPermission(perms, 'dbd:update');
        case '/pe':
            return hasPermission(perms, 'pe:view');
        case '/abj':
            return hasPermission(perms, 'abj:view');
        case '/tindak-lanjut':
        case '/aset':
            return hasPermission(perms, 'fogging_aset:view');
        case '/ghpr':
            if (
                !hasPermission(perms, 'ghpr:create') &&
                !hasPermission(perms, 'ghpr:update') &&
                !hasPermission(perms, 'rekap:view') &&
                hasPermission(perms, 'ghpr_hewan:view')
            ) {
                return false;
            }
            return hasPermission(perms, 'ghpr:view');
        case '/ghpr/pemantauan':
            return hasPermission(perms, 'ghpr_hewan:view');
        case '/ghpr/rekap':
            return (
                hasPermission(perms, 'ghpr:view') &&
                hasPermission(perms, 'rekap:view')
            );
        case '/ghpr/stok':
            return hasPermission(perms, 'stok:view');
        case '/paghbtb':
            return hasPermission(perms, 'paghbtb:view');
        case '/paghbtb/rekap':
            return (
                hasPermission(perms, 'paghbtb:view') &&
                hasPermission(perms, 'rekap:view')
            );
        case '/lepto':
        case '/lepto/pe':
        case '/lepto/pemantauan':
            return hasPermission(perms, 'lepto:view');
        case '/lepto/baru':
            return hasPermission(perms, 'lepto:create');
        case '/lepto/rekap':
            return (
                hasPermission(perms, 'lepto:view') &&
                hasPermission(perms, 'rekap:view')
            );
        case '/admin/institusi':
        case '/admin/kelurahan':
            return hasPermission(perms, 'master:view');
        case '/admin/rujukan-luar-wilayah':
            return (
                hasPermission(perms, 'master:view') ||
                hasPermission(perms, 'admin:view')
            );
        case '/admin/pengguna':
        case '/admin/hak-akses':
        case '/admin/audit-log':
        case '/admin/berkas':
            return hasPermission(perms, 'admin:view');
        case '/pengumuman':
            return hasPermission(perms, 'pengumuman:view');
        case '/pesan':
            return hasPermission(perms, 'pesan:view');
        case '/panduan':
            return true;
        default:
            return true;
    }
}

/**
 * Determines whether a sidebar/mobile-nav link is active for `pathname`.
 * Form PE Leptospirosis (`/lepto/[id]/pe`) maps to `/lepto/pe` rather than `/lepto`.
 */
export function isNavActive(
    pathname: string,
    href: string,
    allHrefs: string[],
): boolean {
    if (
        /^\/lepto\/[^/]+\/pe(\/|$)/.test(pathname) &&
        allHrefs.includes('/lepto/pe')
    ) {
        return href === '/lepto/pe';
    }
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !allHrefs.some(
        (other) =>
            other !== href &&
            other.length > href.length &&
            (pathname === other || pathname.startsWith(`${other}/`)),
    );
}

/**
 * Returns role navigation filtered by the user's `programScope` and optional
 * explicit `permissions` matrix.
 * - When `permissions` is provided, every menu item is gated by its checked
 *   permission keys (plus cross-role admin/master items when explicitly granted).
 * - When `permissions` is omitted, legacy `programScope` filtering is preserved.
 */
export function getNavForActor(
    role: Role,
    programScope: ProgramScope = 'ALL',
    permissions?: readonly PermissionKey[],
): NavGroup[] {
    if (permissions) {
        const baseGroups = NAV[role] ?? [];
        const hasAdminPerms = hasPermission(permissions, 'admin:view');
        const hasMasterPerms = hasPermission(permissions, 'master:view');

        const mergedGroups: NavGroup[] = baseGroups.map((g) => ({
            label: g.label,
            items: [...g.items],
        }));

        const existingHrefs = new Set(
            mergedGroups.flatMap((g) => g.items.map((i) => i.href)),
        );

        if (hasMasterPerms || hasAdminPerms) {
            const adminTemplate = NAV.ADMIN.find(
                (g) => g.label === 'Master Data & Keamanan',
            );
            if (adminTemplate) {
                const extraItems = adminTemplate.items.filter(
                    (i) => !existingHrefs.has(i.href),
                );
                if (extraItems.length > 0) {
                    const targetGroup = mergedGroups.find(
                        (g) =>
                            g.label === 'Master Wilayah & Faskes' ||
                            g.label === 'Master Data & Keamanan',
                    );
                    if (targetGroup) {
                        targetGroup.items.push(...extraItems);
                    } else {
                        mergedGroups.push({
                            label: 'Master Data & Keamanan',
                            items: extraItems,
                        });
                    }
                }
            }
        }

        if (
            hasPermission(permissions, 'stok:view') &&
            !existingHrefs.has('/ghpr/stok')
        ) {
            const ghprGroup = mergedGroups.find(
                (g) => g.label === 'Surveilans Rabies (GHPR)',
            );
            if (ghprGroup) {
                ghprGroup.items.push({
                    href: '/ghpr/stok',
                    label: 'Stok SAR, VAR & SABU',
                });
            } else {
                mergedGroups.push({
                    label: 'Stok & Logistik Serum',
                    items: [
                        {
                            href: '/ghpr/stok',
                            label: 'Stok SAR, VAR & SABU',
                        },
                    ],
                });
            }
        }

        if (
            hasPermission(permissions, 'dbd:update') &&
            !existingHrefs.has('/admin/koreksi-wilayah') &&
            (role === 'DINKES' || role === 'ADMIN')
        ) {
            const dbdGroup = mergedGroups.find(
                (g) => g.label === 'Surveilans DBD',
            );
            if (dbdGroup) {
                dbdGroup.items.push({
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi Wilayah DBD',
                });
            }
        }

        return mergedGroups
            .map((group) => ({
                label: group.label,
                items: group.items.filter(
                    (item) =>
                        (item.href !== '/admin/rujukan-luar-wilayah' ||
                            role === 'ADMIN' ||
                            role === 'DINKES') &&
                        isNavItemPermitted(item.href, permissions),
                ),
            }))
            .filter((group) => group.items.length > 0);
    }

    const groups = NAV[role] ?? [];
    const allowDbd = canAccessDbd(role, programScope);
    const allowGhpr = canAccessGhpr(role, programScope);
    const allowPaghbtb = canAccessPaghbtb(role, programScope);

    return groups.filter((group) => {
        if (DBD_GROUP_LABELS.has(group.label)) return allowDbd;
        if (GHPR_GROUP_LABELS.has(group.label)) return allowGhpr;
        if (PAGHBTB_GROUP_LABELS.has(group.label)) return allowPaghbtb;
        return true;
    });
}
