import type { Role } from '@/lib/roles';

export type NavItem = {
    href: string;
    label: string;
};

export type NavGroup = {
    label: string;
    items: NavItem[];
};

/**
 * Navigation per role. Mirrors the legacy 41-page tree but flattened into
 * groups; routes that only existed to duplicate another tree (dinkes/reports/*
 * and dinkes/penyelidikan-epidemiologi/* were near-clones) are folded into one.
 */
export const NAV: Record<Role, NavGroup[]> = {
    RUMAH_SAKIT: [
        {
            label: 'Ringkasan',
            items: [{ href: '/dasbor', label: 'Dasbor' }],
        },
        {
            label: 'Pelaporan Kasus',
            items: [
                { href: '/laporan', label: 'Semua Laporan' },
                { href: '/laporan/baru', label: 'Lapor Kasus Baru' },
                { href: '/laporan/perlu-action', label: 'Perlu Kelengkapan' },
                { href: '/laporan/analitik', label: 'Peta & Tren Kasus' },
                { href: '/laporan/rekap', label: 'Rekap Laporan RS' },
            ],
        },
        {
            label: 'Akun & Komunikasi',
            items: [
                { href: '/notifikasi', label: 'Notifikasi' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/pengaturan', label: 'Pengaturan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    PUSKESMAS: [
        {
            label: 'Surveilans Kasus',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/laporan', label: 'Daftar Laporan' },
                { href: '/laporan/perlu-action', label: 'Perlu Tindakan' },
                { href: '/laporan/baru', label: 'Lapor Kasus Baru' },
                { href: '/laporan/analitik', label: 'Peta & Klaster' },
                { href: '/laporan/rekap', label: 'Rekap Laporan' },
            ],
        },
        {
            label: 'Penyelidikan Lapangan (PE)',
            items: [
                { href: '/pe/tugas', label: 'Tugas PE Aktif' },
                { href: '/pe/baru', label: 'Formulir PE' },
                { href: '/pe', label: 'Riwayat PE' },
                { href: '/pe/surat', label: 'Custom Surat & Kop' },
            ],
        },
        {
            label: 'Surveilans ABJ (SILANTOR)',
            items: [
                { href: '/abj', label: 'Monitoring & Peta ABJ' },
                { href: '/abj/baru', label: 'Input Survei ABJ' },
            ],
        },
        {
            label: 'Pengendalian & Logistik',
            items: [
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
                { href: '/logistik', label: 'Logistik Vektor' },
                { href: '/aset', label: 'Aset & Alat' },
            ],
        },
        {
            label: 'Akun & Komunikasi',
            items: [
                { href: '/notifikasi', label: 'Notifikasi' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/pengaturan', label: 'Pengaturan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    DINKES: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
            ],
        },
        {
            label: 'Pengawasan Surveilans',
            items: [
                { href: '/laporan', label: 'Semua Laporan' },
                { href: '/laporan/perlu-action', label: 'Perlu Verifikasi' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi & Lintas Wilayah',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster Kota' },
                { href: '/laporan/rekap', label: 'Rekap Laporan Kemenkes' },
            ],
        },
        {
            label: 'Penyelidikan & Vektor',
            items: [
                { href: '/pe', label: 'Monitoring PE' },
                { href: '/pe/verifikasi', label: 'Verifikasi PE' },
                { href: '/pe/analitik', label: 'Analitik Entomologi' },
                { href: '/pe/surat', label: 'Custom Surat & Kop' },
                { href: '/abj', label: 'Monitoring & Peta ABJ' },
                { href: '/abj/verifikasi', label: 'Verifikasi ABJ' },
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
                { href: '/logistik', label: 'Logistik Vektor' },
                { href: '/aset', label: 'Aset & Alat' },
            ],
        },
        {
            label: 'Master Wilayah & Faskes',
            items: [
                { href: '/admin/institusi', label: 'Institusi (RS & Puskesmas)' },
                { href: '/admin/kelurahan', label: 'Kelurahan & Zonasi' },
            ],
        },
        {
            label: 'Akun & Komunikasi',
            items: [
                { href: '/notifikasi', label: 'Notifikasi' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/pengaturan', label: 'Pengaturan' },
                { href: '/panduan', label: 'Panduan Pemula' },
            ],
        },
    ],
    ADMIN: [
        {
            label: 'Ringkasan',
            items: [
                { href: '/dasbor', label: 'Dasbor' },
                { href: '/admin', label: 'Pusat Admin' },
            ],
        },
        {
            label: 'Pengawasan Surveilans',
            items: [
                { href: '/laporan', label: 'Semua Laporan' },
                { href: '/laporan/baru', label: 'Lapor Kasus Baru' },
                { href: '/laporan/perlu-action', label: 'Perlu Tindakan' },
                {
                    href: '/admin/koreksi-wilayah',
                    label: 'Koreksi & Lintas Wilayah',
                },
                { href: '/laporan/analitik', label: 'Peta & Klaster Kota' },
                { href: '/laporan/rekap', label: 'Rekap Laporan' },
            ],
        },
        {
            label: 'Penyelidikan & Vektor',
            items: [
                { href: '/pe', label: 'Laporan PE' },
                { href: '/pe/verifikasi', label: 'Verifikasi PE' },
                { href: '/pe/analitik', label: 'Analitik Entomologi' },
                { href: '/pe/surat', label: 'Custom Surat & Kop' },
                { href: '/abj', label: 'Monitoring & Peta ABJ' },
                { href: '/abj/verifikasi', label: 'Verifikasi ABJ' },
                { href: '/abj/baru', label: 'Input Survei ABJ' },
                { href: '/tindak-lanjut', label: 'Tindak Lanjut & Fogging' },
                { href: '/logistik', label: 'Logistik Vektor' },
                { href: '/aset', label: 'Aset & Alat' },
            ],
        },
        {
            label: 'Master Data & Keamanan',
            items: [
                { href: '/admin/pengguna', label: 'Pengguna & Hak Akses' },
                { href: '/admin/institusi', label: 'Institusi Faskes' },
                { href: '/admin/kelurahan', label: 'Kelurahan & Batas' },
                { href: '/admin/audit-log', label: 'Audit Log Keamanan' },
                { href: '/admin/berkas', label: 'Berkas Unggahan' },
            ],
        },
        {
            label: 'Akun & Komunikasi',
            items: [
                { href: '/notifikasi', label: 'Notifikasi' },
                { href: '/pesan', label: 'Pesan' },
                { href: '/pengaturan', label: 'Pengaturan & API Wilayah' },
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
