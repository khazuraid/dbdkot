import {
    canAccessDbd,
    canAccessGhpr,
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
            items: [{ href: '/dasbor', label: 'Dasbor' }],
        },
        {
            label: 'Pelaporan DBD',
            items: [
                { href: '/laporan', label: 'Daftar Kasus DBD' },
                { href: '/laporan/baru', label: 'Lapor DBD Baru' },
                { href: '/laporan/analitik', label: 'Peta & Tren DBD' },
                { href: '/laporan/rekap', label: 'Rekap DBD RS' },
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
            label: 'Surveilans PAGHBTB',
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
            items: [{ href: '/dasbor', label: 'Dasbor' }],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Daftar Kasus DBD' },
                { href: '/laporan/baru', label: 'Lapor DBD Baru' },
                { href: '/laporan/analitik', label: 'Peta & Klaster' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'PE, ABJ & Vektor',
            items: [
                { href: '/pe', label: 'Penyelidikan Epidemiologi' },
                { href: '/abj', label: 'Surveilans ABJ (SILANTOR)' },
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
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
            label: 'Surveilans PAGHBTB',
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
            items: [{ href: '/dasbor', label: 'Dasbor' }],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Semua Kasus DBD' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi & Lintas Wilayah',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster Kota' },
                { href: '/laporan/rekap', label: 'Rekap DBD Kemenkes' },
            ],
        },
        {
            label: 'PE, ABJ & Vektor',
            items: [
                { href: '/pe', label: 'PE & Verifikasi' },
                { href: '/abj', label: 'Surveilans ABJ (SILANTOR)' },
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
                { href: '/aset', label: 'Logistik & Aset Vektor' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
                { href: '/ghpr/stok', label: 'Stok SAR, VAR & SABU' },
            ],
        },
        {
            label: 'Surveilans PAGHBTB',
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
            items: [{ href: '/dasbor', label: 'Dasbor' }],
        },
        {
            label: 'Surveilans DBD',
            items: [
                { href: '/laporan', label: 'Semua Kasus DBD' },
                { href: '/laporan/baru', label: 'Lapor DBD Baru' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi & Lintas Wilayah',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster Kota' },
                { href: '/laporan/rekap', label: 'Rekap DBD' },
            ],
        },
        {
            label: 'PE, ABJ & Vektor',
            items: [
                { href: '/pe', label: 'PE & Verifikasi' },
                { href: '/abj', label: 'Surveilans ABJ (SILANTOR)' },
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
                { href: '/aset', label: 'Logistik & Aset Vektor' },
            ],
        },
        {
            label: 'Surveilans Rabies (GHPR)',
            items: [
                { href: '/ghpr', label: 'Kasus GHPR' },
                { href: '/ghpr/rekap', label: 'Rekap GHPR' },
                { href: '/ghpr/stok', label: 'Stok SAR, VAR & SABU' },
            ],
        },
        {
            label: 'Surveilans PAGHBTB',
            items: [
                { href: '/paghbtb', label: 'Kasus PAGHBTB' },
                { href: '/paghbtb/rekap', label: 'Rekap PAGHBTB' },
            ],
        },
        {
            label: 'Master Data & Keamanan',
            items: [
                { href: '/admin/pengguna', label: 'Pengguna & Hak Akses' },
                {
                    href: '/admin/institusi',
                    label: 'Institusi & Rabies Center',
                },
                { href: '/admin/kelurahan', label: 'Kelurahan & Batas' },
                { href: '/admin/audit-log', label: 'Audit Log Keamanan' },
                { href: '/admin/berkas', label: 'Berkas Unggahan' },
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

export const ROLE_LABEL: Record<Role, string> = {
    ADMIN: 'Administrator',
    DINKES: 'Dinas Kesehatan',
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'Rumah Sakit',
};

const DBD_GROUP_LABELS = new Set([
    'Ringkasan',
    'Pelaporan DBD',
    'Surveilans DBD',
    'PE, ABJ & Vektor',
]);

const GHPR_GROUP_LABELS = new Set([
    'Surveilans Rabies (GHPR)',
    'Surveilans PAGHBTB',
]);

/**
 * Returns role navigation filtered by the user's `programScope`.
 * - `ADMIN` and `DINKES` always have `ALL` access.
 * - `PUSKESMAS` / `RUMAH_SAKIT` with `DBD` only see DBD groups + shared tools.
 * - `PUSKESMAS` / `RUMAH_SAKIT` with `GHPR` only see GHPR + Komunikasi (`/pesan`, `/panduan`).
 */
export function getNavForActor(
    role: Role,
    programScope: ProgramScope = 'ALL',
): NavGroup[] {
    const groups = NAV[role] ?? [];
    const allowDbd = canAccessDbd(role, programScope);
    const allowGhpr = canAccessGhpr(role, programScope);

    return groups.filter((group) => {
        if (DBD_GROUP_LABELS.has(group.label)) return allowDbd;
        if (GHPR_GROUP_LABELS.has(group.label)) return allowGhpr;
        return true;
    });
}
