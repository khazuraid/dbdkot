import type { ProgramScope, Role } from './roles';

export const ROLE_PROFILES = [
    'SUPER_ADMIN',
    'DINKES',
    'ARBOVIROSIS',
    'ZOONOSIS',
    'PAGHBTB',
    'DINKES_LINSEK',
    'DKPPP',
    'SURVEILANS_PUSKESMAS',
    'SURVEILANS_RS',
] as const;
export type RoleProfile = (typeof ROLE_PROFILES)[number];


export const SELF_REGISTER_ROLE_PROFILES = [
    'SURVEILANS_PUSKESMAS',
    'SURVEILANS_RS',
    'DINKES',
    'ARBOVIROSIS',
    'ZOONOSIS',
    'DINKES_LINSEK',
    'DKPPP',
] as const;
export type SelfRegisterRoleProfile =
    (typeof SELF_REGISTER_ROLE_PROFILES)[number];

export const ROLE_PROFILE_LABEL: Record<RoleProfile, string> = {
    SUPER_ADMIN: 'Super Admin',
    DINKES: 'Dinkes',
    DINKES_LINSEK: 'Dinkes Linsek',
    DKPPP: 'DKPPP (Keswan)',
    SURVEILANS_RS: 'Surveilans RS',
    SURVEILANS_PUSKESMAS: 'Surveilans Puskesmas',
    ARBOVIROSIS: 'Arbovirosis',
    ZOONOSIS: 'Zoonosis',
    PAGHBTB: 'PAGHBTB',
};

export const ROLE_PROFILE_DESC: Record<RoleProfile, string> = {
    SUPER_ADMIN:
        'Akses penuh seluruh modul sistem, manajemen pengguna, matriks role, berkas, dan audit log.',
    DINKES: 'Pengelola operasional Dinas Kesehatan lintas program (Arbovirosis, Zoonosis, PAGHBTB, stok & master) tanpa panel kelola pengguna/audit.',
    DINKES_LINSEK:
        'Monitoring & rekap lintas program tingkat kota (hanya lihat & cetak, tanpa edit/verifikasi).',
    DKPPP: 'Pemantauan hewan penular rabies (HPR) 14 hari & tindak lanjut lintas sektor DKPPP pada kasus GHPR tingkat kota.',
    SURVEILANS_RS:
        'Pelaporan kasus Arbovirosis, Zoonosis, dan PAGHBTB untuk fasilitas Rumah Sakit terkait.',
    SURVEILANS_PUSKESMAS:
        'Penyelidikan Epidemiologi, survei ABJ, fogging, dan surveilans kasus wilayah Puskesmas.',
    ARBOVIROSIS:
        'Petugas Arbovirosis Puskesmas untuk pelaporan kasus DBD, PE, ABJ, fogging, dan pengelolaan RT/RW wilayah kerja.',
    ZOONOSIS:
        'Petugas Zoonosis Puskesmas untuk pelaporan kasus GHPR (Rabies), PAGHBTB, dan pengelolaan stok VAR/SAR/SABU wilayah kerja.',
    PAGHBTB:
        'Petugas Zoonosis (khusus PAGHBTB — hewan berbisa, tumbuhan beracun & stok SABU wilayah kerja).',
};

export const ROLE_PROFILE_BASE_ROLE: Record<RoleProfile, Role> = {
    SUPER_ADMIN: 'ADMIN',
    DINKES: 'DINKES',
    DINKES_LINSEK: 'DINKES',
    DKPPP: 'DINKES',
    SURVEILANS_RS: 'RUMAH_SAKIT',
    SURVEILANS_PUSKESMAS: 'PUSKESMAS',
    ARBOVIROSIS: 'PUSKESMAS',
    ZOONOSIS: 'PUSKESMAS',
    PAGHBTB: 'PUSKESMAS',
};

/** Profil petugas program yang khusus Puskesmas (Arbovirosis / Zoonosis). */
export const PUSKESMAS_PROGRAM_PROFILES = [
    'ARBOVIROSIS',
    'ZOONOSIS',
    'PAGHBTB',
] as const;

export function isPuskesmasProgramProfile(profile: string): boolean {
    return (
        profile === 'ARBOVIROSIS' ||
        profile === 'ZOONOSIS' ||
        profile === 'PAGHBTB'
    );
}

export function roleProfileNeedsInstitution(profile: RoleProfile): boolean {
    return (
        profile === 'SURVEILANS_RS' ||
        profile === 'SURVEILANS_PUSKESMAS' ||
        isPuskesmasProgramProfile(profile)
    );
}

/**
 * Program scope implied purely by the profile list. Arbovirosis-only officers
 * are DBD officers, PAGHBTB-only officers run the venomous-animal desk, and a
 * Zoonosis officer covers the GHPR/Lepto queues.
 */
export function deriveProgramScopeFromProfiles(
    profiles: readonly string[],
): ProgramScope {
    const hasArbo = profiles.includes('ARBOVIROSIS');
    const hasPaghbtb = profiles.includes('PAGHBTB');
    const hasZoo = profiles.includes('ZOONOSIS');
    if (hasArbo && !hasZoo && !hasPaghbtb) return 'ARBOVIROSIS';
    if (hasPaghbtb && !hasZoo && !hasArbo) return 'PAGHBTB';
    if ((hasZoo || hasPaghbtb) && !hasArbo) return 'ZOONOSIS';
    return 'ALL';
}

export const PERMISSION_ACTIONS = [
    'view',
    'create',
    'export',
    'update',
    'delete',
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const PERMISSION_ACTION_LABEL: Record<PermissionAction, string> = {
    view: 'Lihat',
    create: 'Tambah',
    export: 'Cetak',
    update: 'Ubah',
    delete: 'Hapus',
};

export const PERMISSION_MENUS = [
    {
        id: 'dasbor',
        label: 'Dasbor & Peta Komando',
        subtitle: 'Ringkasan kasus, KPI & peta sebaran',
        actions: ['view', 'export'] as const,
    },
    {
        id: 'dbd',
        label: 'Kasus DBD (KDRS)',
        subtitle: 'Daftar, input, koreksi & disposisi wilayah',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'pe',
        label: 'Penyelidikan Epidemiologi (PE)',
        subtitle: 'Formulir PE, verifikasi & surat tugas',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'abj',
        label: 'Surveilans ABJ (SILANTOR)',
        subtitle: 'Survei jentik, peta zonasi & verifikasi',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'fogging_aset',
        label: 'Tindak Lanjut, Fogging & Aset',
        subtitle: 'Siklus fogging 2 tahap & logistik vektor',
        actions: ['view', 'create', 'update', 'delete'] as const,
    },
    {
        id: 'ghpr',
        label: 'Surveilans GHPR (Rabies)',
        subtitle: 'Kasus gigitan HPR, VAR/SAR & observasi 14 hari',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'ghpr_hewan',
        label: 'Pemantauan Hewan GHPR (DKPPP)',
        subtitle:
            'Tindak lanjut observasi HPR 14 hari, spesimen lab & keterangan',
        actions: ['view', 'update'] as const,
    },
    {
        id: 'paghbtb',
        label: 'Surveilans PAGHBTB',
        subtitle: 'Hewan berbisa, tumbuhan beracun & SABU',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'lepto',
        label: 'Surveilans Leptospirosis',
        subtitle: 'Kasus lepto, PE di fasyankes & laporan mingguan',
        actions: ['view', 'create', 'export', 'update', 'delete'] as const,
    },
    {
        id: 'stok',
        label: 'Stok SAR, VAR & SABU',
        subtitle: 'Inventaris & mutasi stok serum/vaksin',
        actions: ['view', 'create', 'update', 'delete'] as const,
    },
    {
        id: 'rekap',
        label: 'Rekap & Analitik',
        subtitle: 'Rekap Kemenkes DBD, GHPR & PAGHBTB',
        actions: ['view', 'export'] as const,
    },
    {
        id: 'pengumuman',
        label: 'Pengumuman Resmi',
        subtitle: 'Edaran & peringatan surveilans',
        actions: ['view', 'create', 'update', 'delete'] as const,
    },
    {
        id: 'pesan',
        label: 'Pesan Lapangan',
        subtitle: 'Komunikasi lintas fasilitas kesehatan',
        actions: ['view', 'create', 'delete'] as const,
    },
    {
        id: 'notif',
        label: 'Notifikasi',
        subtitle: 'Terima notifikasi dalam aplikasi, lonceng & halaman notifikasi',
        actions: ['view'] as const,
    },
    {
        id: 'wa',
        label: 'WhatsApp Petugas',
        subtitle: 'Terima notifikasi WhatsApp otomatis ke nomor petugas',
        actions: ['view'] as const,
    },
    {
        id: 'master',
        label: 'Master Wilayah & Faskes',
        subtitle: 'Institusi, Rabies Center & kelurahan',
        actions: ['view', 'create', 'update', 'delete'] as const,
    },
    {
        id: 'admin',
        label: 'Kelola Pengguna, Hak Akses & Audit',
        subtitle: 'Akun, matriks role, berkas & audit log',
        actions: ['view', 'create', 'update', 'delete'] as const,
    },
] as const;

export const NOTIFICATION_MODULE_CHANNELS = [
    {
        id: 'dbd',
        label: 'DBD (KDRS, PE, ABJ & Fogging)',
        subtitle: 'Kasus DBD baru, disposisi Puskesmas, SLA PE & fogging',
        notifKey: 'notif_dbd:view',
        waKey: 'wa_dbd:view',
    },
    {
        id: 'ghpr',
        label: 'GHPR (Rabies & Pemantauan Hewan)',
        subtitle: 'Kasus gigitan HPR, observasi 14 hari, VAR/SAR & KLB',
        notifKey: 'notif_ghpr:view',
        waKey: 'wa_ghpr:view',
    },
    {
        id: 'paghbtb',
        label: 'PAGHBTB (Hewan Berbisa & Tumbuhan)',
        subtitle: 'Kasus envenomasi, tindak lanjut & stok SABU',
        notifKey: 'notif_paghbtb:view',
        waKey: 'wa_paghbtb:view',
    },
    {
        id: 'lepto',
        label: 'Leptospirosis',
        subtitle: 'Kasus lepto, PE fasyankes, KLB & pengingat mingguan',
        notifKey: 'notif_lepto:view',
        waKey: 'wa_lepto:view',
    },
] as const;

export type NotificationModuleChannelId =
    (typeof NOTIFICATION_MODULE_CHANNELS)[number]['id'];
export type NotificationModulePermissionKey =
    | (typeof NOTIFICATION_MODULE_CHANNELS)[number]['notifKey']
    | (typeof NOTIFICATION_MODULE_CHANNELS)[number]['waKey'];

export const ALL_NOTIFICATION_MODULE_KEYS: readonly NotificationModulePermissionKey[] =
    NOTIFICATION_MODULE_CHANNELS.flatMap((m) => [m.notifKey, m.waKey]);

export type PermissionMenuId = (typeof PERMISSION_MENUS)[number]['id'];
export type PermissionKey =
    | `${PermissionMenuId}:${PermissionAction}`
    | NotificationModulePermissionKey;

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = [
    ...PERMISSION_MENUS.flatMap((menu) =>
        menu.actions.map((action) => `${menu.id}:${action}` as PermissionKey),
    ),
    ...ALL_NOTIFICATION_MODULE_KEYS,
];

const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);
const PERMISSION_MENU_ID_SET = new Set<string>(
    PERMISSION_MENUS.map((m) => m.id),
);

export function isValidRoleProfile(raw: unknown): raw is RoleProfile {
    return (
        typeof raw === 'string' &&
        (ROLE_PROFILES as readonly string[]).includes(raw)
    );
}

export function normalizeRoleProfile(raw?: string | null): RoleProfile | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (trimmed === 'DINKES_ADMIN') return 'SUPER_ADMIN';
    // `PAGHBTB` is its own profile — officers handling venomous animals and
    // poisonous plants are distinct from the GHPR/Zoonosis desk. Rows saved
    // while it was briefly merged already hold `ZOONOSIS`, so nothing is lost.
    return isValidRoleProfile(trimmed) ? trimmed : null;
}

export function sanitizeRoleProfiles(raw: unknown): RoleProfile[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<RoleProfile>();
    for (const item of raw) {
        if (typeof item === 'string') {
            const normalized = normalizeRoleProfile(item);
            if (normalized) seen.add(normalized);
        }
    }
    return ROLE_PROFILES.filter((p) => seen.has(p));
}

export function isValidPermissionKey(raw: string): raw is PermissionKey {
    return VALID_PERMISSION_SET.has(raw);
}

export function sanitizePermissions(raw: unknown): PermissionKey[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<PermissionKey>();
    for (const item of raw) {
        if (typeof item === 'string' && isValidPermissionKey(item)) {
            seen.add(item);
        }
    }
    return Array.from(seen);
}

export const DEFAULT_ROLE_PERMISSIONS: Record<
    RoleProfile,
    readonly PermissionKey[]
> = {
    SUPER_ADMIN: ALL_PERMISSION_KEYS,
    DINKES: ALL_PERMISSION_KEYS.filter((k) => !k.startsWith('admin:')),
    DINKES_LINSEK: [
        'dasbor:view',
        'dasbor:export',
        'dbd:view',
        'dbd:export',
        'ghpr:view',
        'ghpr:export',
        'ghpr_hewan:view',
        'paghbtb:view',
        'paghbtb:export',
        'lepto:view',
        'lepto:export',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        // Channel gates are view-only by design: they control whether the bell
        // and the manual WhatsApp button are available, not what a role may do.
        'notif:view',
        'wa:view',
        'notif_dbd:view',
        'wa_dbd:view',
        'notif_ghpr:view',
        'wa_ghpr:view',
        'notif_paghbtb:view',
        'wa_paghbtb:view',
        'notif_lepto:view',
        'wa_lepto:view',
    ],
    DKPPP: [
        'dasbor:view',
        'ghpr:view',
        'ghpr:export',
        'ghpr_hewan:view',
        'ghpr_hewan:update',
        'pengumuman:view',
        'notif:view',
        'wa:view',
        'notif_ghpr:view',
        'wa_ghpr:view',
    ],
    SURVEILANS_RS: [
        'dasbor:view',
        'dbd:view',
        'dbd:create',
        'dbd:export',
        'dbd:update',
        'dbd:delete',
        'ghpr:view',
        'ghpr:create',
        'ghpr:export',
        'ghpr:update',
        'ghpr:delete',
        'paghbtb:view',
        'paghbtb:create',
        'paghbtb:export',
        'paghbtb:update',
        'paghbtb:delete',
        'lepto:view',
        'lepto:create',
        'lepto:export',
        'lepto:update',
        'lepto:delete',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        'pesan:view',
        'pesan:create',
        'notif:view',
        'wa:view',
        'notif_dbd:view',
        'wa_dbd:view',
        'notif_ghpr:view',
        'wa_ghpr:view',
        'notif_paghbtb:view',
        'wa_paghbtb:view',
        'notif_lepto:view',
        'wa_lepto:view',
    ],
    SURVEILANS_PUSKESMAS: [
        'dasbor:view',
        'dbd:view',
        'dbd:create',
        'dbd:export',
        'dbd:update',
        'dbd:delete',
        'pe:view',
        'pe:create',
        'pe:export',
        'pe:update',
        'pe:delete',
        'abj:view',
        'abj:create',
        'abj:export',
        'abj:update',
        'abj:delete',
        'fogging_aset:view',
        'fogging_aset:create',
        'fogging_aset:update',
        'ghpr:view',
        'ghpr:create',
        'ghpr:export',
        'ghpr:update',
        'ghpr:delete',
        'paghbtb:view',
        'paghbtb:create',
        'paghbtb:export',
        'paghbtb:update',
        'paghbtb:delete',
        'lepto:view',
        'lepto:create',
        'lepto:export',
        'lepto:update',
        'lepto:delete',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        'pesan:view',
        'pesan:create',
        'notif:view',
        'wa:view',
        'notif_dbd:view',
        'wa_dbd:view',
        'notif_ghpr:view',
        'wa_ghpr:view',
        'notif_paghbtb:view',
        'wa_paghbtb:view',
        'notif_lepto:view',
        'wa_lepto:view',
    ],
    ARBOVIROSIS: [
        'dasbor:view',
        'dasbor:export',
        'dbd:view',
        'dbd:create',
        'dbd:export',
        'dbd:update',
        'dbd:delete',
        'pe:view',
        'pe:create',
        'pe:export',
        'pe:update',
        'pe:delete',
        'abj:view',
        'abj:create',
        'abj:export',
        'abj:update',
        'fogging_aset:view',
        'fogging_aset:create',
        'fogging_aset:update',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        'pengumuman:create',
        'pengumuman:update',
        'pengumuman:delete',
        'pesan:view',
        'pesan:create',
        'master:view',
        'master:create',
        'master:update',
        'notif:view',
        'wa:view',
        'notif_dbd:view',
        'wa_dbd:view',
    ],
    ZOONOSIS: [
        'dasbor:view',
        'dasbor:export',
        'ghpr:view',
        'ghpr:create',
        'ghpr:export',
        'ghpr:update',
        'ghpr:delete',
        'ghpr_hewan:view',
        'ghpr_hewan:update',
        'paghbtb:view',
        'paghbtb:create',
        'paghbtb:export',
        'paghbtb:update',
        'paghbtb:delete',
        'lepto:view',
        'lepto:create',
        'lepto:export',
        'lepto:update',
        'lepto:delete',
        'stok:view',
        'stok:create',
        'stok:update',
        'stok:delete',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        'pengumuman:create',
        'pengumuman:update',
        'pengumuman:delete',
        'pesan:view',
        'pesan:create',
        'master:view',
        'master:create',
        'master:update',
        'notif:view',
        'wa:view',
        'notif_ghpr:view',
        'wa_ghpr:view',
        'notif_lepto:view',
        'wa_lepto:view',
    ],
    PAGHBTB: [
        'dasbor:view',
        'dasbor:export',
        'paghbtb:view',
        'paghbtb:create',
        'paghbtb:export',
        'paghbtb:update',
        'paghbtb:delete',
        'stok:view',
        'stok:create',
        'stok:update',
        'stok:delete',
        'rekap:view',
        'rekap:export',
        'pengumuman:view',
        'pengumuman:create',
        'pengumuman:update',
        'pengumuman:delete',
        'pesan:view',
        'pesan:create',
        'notif:view',
        'wa:view',
        'notif_paghbtb:view',
        'wa_paghbtb:view',
    ],
};

/**
 * Legacy `DINKES` accounts created before `role_profile` / `role_profiles` keep
 * full multi-program Dinkes access (without `admin:*`).
 */
const LEGACY_DINKES_PERMISSIONS: readonly PermissionKey[] =
    ALL_PERMISSION_KEYS.filter((k) => !k.startsWith('admin:'));

export function inferRoleProfile(
    role: Role,
    storedProfile?: string | null,
): RoleProfile {
    const normalized = normalizeRoleProfile(storedProfile);
    if (normalized) return normalized;
    if (role === 'ADMIN') return 'SUPER_ADMIN';
    if (role === 'RUMAH_SAKIT') return 'SURVEILANS_RS';
    if (role === 'PUSKESMAS') return 'SURVEILANS_PUSKESMAS';
    return 'DINKES';
}

export function inferRoleProfiles(
    role: Role,
    storedProfiles?: readonly string[] | null,
    storedPrimary?: string | null,
): RoleProfile[] {
    const sanitized = sanitizeRoleProfiles(storedProfiles);
    if (sanitized.length > 0) return sanitized;
    return [inferRoleProfile(role, storedPrimary)];
}

export function deriveBaseRoleFromProfiles(
    profiles: readonly RoleProfile[],
): Role {
    if (profiles.includes('SUPER_ADMIN')) return 'ADMIN';
    if (
        profiles.some(
            (p) => p === 'DINKES' || p === 'DINKES_LINSEK' || p === 'DKPPP',
        )
    ) {
        return 'DINKES';
    }
    // Urutan mengikuti `roleProfilesInstitutionFilter`: profil eksplisit faskes
    // menang lebih dulu, lalu profil program yang selalu milik Puskesmas.
    if (profiles.includes('SURVEILANS_PUSKESMAS')) return 'PUSKESMAS';
    if (profiles.includes('SURVEILANS_RS')) return 'RUMAH_SAKIT';
    if (profiles.some((p) => isPuskesmasProgramProfile(p))) return 'PUSKESMAS';
    return 'PUSKESMAS';
}

export function roleProfilesNeedInstitution(
    profiles: readonly RoleProfile[],
): boolean {
    const base = deriveBaseRoleFromProfiles(profiles);
    return base === 'PUSKESMAS' || base === 'RUMAH_SAKIT';
}

/**
 * Single definition of "this account is a Super Admin".
 *
 * The base role alone is not enough: `ADMIN` is derived from the
 * `SUPER_ADMIN` profile, so any code that tests `role === 'ADMIN'` is really
 * testing for this profile while hiding the fact. Call sites that need to
 * protect or restrict Super Admin accounts must use this predicate.
 */
export function isSuperAdminAccount(input: {
    role?: string | null;
    roleProfile?: string | null;
    roleProfiles?: readonly string[] | null;
}): boolean {
    const profiles = sanitizeRoleProfiles(input.roleProfiles);
    if (profiles.includes('SUPER_ADMIN')) return true;
    if (normalizeRoleProfile(input.roleProfile) === 'SUPER_ADMIN') return true;
    // Legacy rows carry no profiles at all; `ADMIN` then means Super Admin.
    return profiles.length === 0 && input.role === 'ADMIN';
}

export type InstitutionType = 'PUSKESMAS' | 'RUMAH_SAKIT' | 'DINAS_KESEHATAN';
export type InstitutionFilterMode = 'PUSKESMAS' | 'RUMAH_SAKIT' | null;

export function roleProfilesInstitutionFilter(
    profiles: readonly RoleProfile[],
): InstitutionFilterMode {
    if (profiles.length === 0 || profiles.includes('SUPER_ADMIN')) {
        return null;
    }
    if (profiles.includes('SURVEILANS_PUSKESMAS')) return 'PUSKESMAS';
    if (profiles.includes('SURVEILANS_RS')) return 'RUMAH_SAKIT';
    if (
        profiles.includes('DINKES') ||
        profiles.includes('DINKES_LINSEK') ||
        profiles.includes('DKPPP')
    ) {
        return null;
    }
    if (profiles.some((p) => isPuskesmasProgramProfile(p))) {
        return 'PUSKESMAS';
    }
    return null;
}

export function roleProfilesRequireInstitution(
    profiles: readonly RoleProfile[],
): boolean {
    return roleProfilesInstitutionFilter(profiles) !== null;
}

export function isPuskesmasArbovirosisProfile(
    roleProfiles?: readonly string[] | null,
    roleProfile?: string | null,
): boolean {
    const sanitized = sanitizeRoleProfiles(roleProfiles);
    const normalizedPrimary = normalizeRoleProfile(roleProfile);
    const profiles =
        sanitized.length > 0
            ? sanitized
            : normalizedPrimary
              ? [normalizedPrimary]
              : [];
    return (
        profiles.includes('ARBOVIROSIS') &&
        roleProfilesInstitutionFilter(profiles) === 'PUSKESMAS'
    );
}

export function isPuskesmasZoonosisProfile(
    roleProfiles?: readonly string[] | null,
    roleProfile?: string | null,
): boolean {
    const sanitized = sanitizeRoleProfiles(roleProfiles);
    const normalizedPrimary = normalizeRoleProfile(roleProfile);
    const profiles =
        sanitized.length > 0
            ? sanitized
            : normalizedPrimary
              ? [normalizedPrimary]
              : [];
    // PAGHBTB is its own desk — it must not unlock the GHPR/Lepto queues.
    return (
        profiles.includes('ZOONOSIS') &&
        roleProfilesInstitutionFilter(profiles) === 'PUSKESMAS'
    );
}

/** PAGHBTB desk officer (venomous animals, poisonous plants, SABU stock). */
export function isPuskesmasPaghbtbProfile(
    roleProfiles?: readonly string[] | null,
    roleProfile?: string | null,
): boolean {
    const sanitized = sanitizeRoleProfiles(roleProfiles);
    const normalizedPrimary = normalizeRoleProfile(roleProfile);
    const profiles =
        sanitized.length > 0
            ? sanitized
            : normalizedPrimary
              ? [normalizedPrimary]
              : [];
    return (
        profiles.includes('PAGHBTB') &&
        roleProfilesInstitutionFilter(profiles) === 'PUSKESMAS'
    );
}

export function roleProfilesAutoDinkesInstitution(
    profiles: readonly RoleProfile[],
): boolean {
    return (
        !profiles.includes('SUPER_ADMIN') &&
        !profiles.includes('SURVEILANS_PUSKESMAS') &&
        !profiles.includes('SURVEILANS_RS') &&
        (profiles.includes('DINKES') || profiles.includes('DINKES_LINSEK'))
    );
}

export function accountNeedsInstitutionSelection(input: {
    role: Role;
    roleProfiles: readonly RoleProfile[];
    institutionId: string | null | undefined;
}): boolean {
    if (input.institutionId) return false;
    if (input.role === 'ADMIN' || input.roleProfiles.includes('SUPER_ADMIN')) {
        return false;
    }
    if (
        input.roleProfiles.includes('DINKES') ||
        input.roleProfiles.includes('DINKES_LINSEK') ||
        input.roleProfiles.includes('DKPPP')
    ) {
        return false;
    }
    if (input.role === 'PUSKESMAS' || input.role === 'RUMAH_SAKIT') {
        return true;
    }
    return input.roleProfiles.some(
        (p) =>
            p === 'SURVEILANS_PUSKESMAS' ||
            p === 'SURVEILANS_RS' ||
            isPuskesmasProgramProfile(p),
    );
}

export const WHATSAPP_PHONE_REGEX = /^(\+?62|0|8)[0-9]{7,14}$/;

export function isValidIndonesianWhatsAppPhone(
    raw: string | null | undefined,
): boolean {
    if (!raw) return false;
    const cleaned = raw.trim().replace(/[\s-]/g, '');
    if (!cleaned) return false;
    return WHATSAPP_PHONE_REGEX.test(cleaned);
}

export function normalizeWhatsAppPhoneInput(
    raw: string | null | undefined,
): string {
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
}

export function accountNeedsWhatsAppNumber(
    whatsappPhone: string | null | undefined,
): boolean {
    return !isValidIndonesianWhatsAppPhone(whatsappPhone);
}

export function accountNeedsOnboarding(input: {
    role: Role;
    roleProfiles: readonly RoleProfile[];
    institutionId: string | null | undefined;
    whatsappPhone: string | null | undefined;
}): {
    needsInstitution: boolean;
    needsWhatsApp: boolean;
    needsAny: boolean;
} {
    const needsInstitution = accountNeedsInstitutionSelection({
        role: input.role,
        roleProfiles: input.roleProfiles,
        institutionId: input.institutionId,
    });
    const needsWhatsApp = accountNeedsWhatsAppNumber(input.whatsappPhone);
    return {
        needsInstitution,
        needsWhatsApp,
        needsAny: needsInstitution || needsWhatsApp,
    };
}

export function isDkpppOnlyActor(input: {
    roleProfiles?: readonly RoleProfile[];
    permissions?: readonly PermissionKey[];
}): boolean {
    return (
        Boolean(input.roleProfiles?.includes('DKPPP')) &&
        !hasPermission(input.permissions, 'ghpr:update')
    );
}

export function canViewGhprAnimalMonitoring(input: {
    role: Role;
    roleProfiles?: readonly RoleProfile[];
    permissions?: readonly PermissionKey[];
}): boolean {
    if (input.role !== 'ADMIN' && input.role !== 'DINKES') return false;
    return hasPermission(input.permissions, 'ghpr_hewan:view');
}

export function canInputGhprAnimalMonitoring(input: {
    role: Role;
    roleProfiles?: readonly RoleProfile[];
    permissions?: readonly PermissionKey[];
}): boolean {
    if (input.role !== 'ADMIN' && input.role !== 'DINKES') return false;
    return hasPermission(input.permissions, 'ghpr_hewan:update');
}

export function allowedInstitutionTypesForOnboarding(input: {
    role: Role;
    roleProfiles: readonly RoleProfile[];
}): InstitutionType[] {
    const mode = roleProfilesInstitutionFilter(input.roleProfiles);
    if (mode !== null) {
        return [mode];
    }
    if (input.role === 'PUSKESMAS') {
        return ['PUSKESMAS'];
    }
    if (input.role === 'RUMAH_SAKIT') {
        return ['RUMAH_SAKIT'];
    }
    return [];
}

export function resolveOnboardingInstitutionUpdate(input: {
    currentRole: Role;
    currentRoleProfiles: readonly RoleProfile[];
    currentProgramScope: ProgramScope;
    institutionId: string;
    institutionType: InstitutionType;
}): {
    role: Role;
    roleProfile: RoleProfile;
    roleProfiles: RoleProfile[];
    programScope: ProgramScope;
    institutionId: string;
} | null {
    const allowed = allowedInstitutionTypesForOnboarding({
        role: input.currentRole,
        roleProfiles: input.currentRoleProfiles,
    });
    if (!allowed.includes(input.institutionType)) {
        return null;
    }

    if (
        input.currentRole === 'PUSKESMAS' ||
        input.currentRoleProfiles.includes('SURVEILANS_PUSKESMAS') ||
        input.currentRole === 'RUMAH_SAKIT' ||
        input.currentRoleProfiles.includes('SURVEILANS_RS')
    ) {
        const isProgramOfficer = input.currentRoleProfiles.some((p) =>
            isPuskesmasProgramProfile(p),
        );
        return {
            role: input.currentRole,
            roleProfile:
                input.currentRoleProfiles[0] ??
                inferRoleProfile(input.currentRole),
            roleProfiles: [...input.currentRoleProfiles],
            programScope: isProgramOfficer
                ? deriveProgramScopeFromProfiles(input.currentRoleProfiles)
                : input.currentProgramScope,
            institutionId: input.institutionId,
        };
    }

    if (input.institutionType === 'DINAS_KESEHATAN') {
        const nextProfiles: RoleProfile[] =
            input.currentRoleProfiles.length > 0
                ? [...input.currentRoleProfiles]
                : ['DINKES'];
        return {
            role: 'DINKES',
            roleProfile: nextProfiles[0] ?? 'DINKES',
            roleProfiles: nextProfiles,
            programScope: 'ALL',
            institutionId: input.institutionId,
        };
    }

    const nextScope: ProgramScope = deriveProgramScopeFromProfiles(
        input.currentRoleProfiles,
    );
    const nextProfile: RoleProfile =
        input.institutionType === 'PUSKESMAS'
            ? 'SURVEILANS_PUSKESMAS'
            : 'SURVEILANS_RS';

    return {
        role: input.institutionType,
        roleProfile: nextProfile,
        roleProfiles: [nextProfile],
        programScope: nextScope,
        institutionId: input.institutionId,
    };
}

export function hasConflictingFacilityRoles(
    profiles: readonly RoleProfile[],
): boolean {
    const puskesmasSide =
        profiles.includes('SURVEILANS_PUSKESMAS') ||
        profiles.some((p) => isPuskesmasProgramProfile(p));
    return profiles.includes('SURVEILANS_RS') && puskesmasSide;
}

/**
 * Profil program (Arbovirosis / Zoonosis) hanya milik petugas Puskesmas.
 * Menggabungkannya dengan profil tingkat kota akan menurunkan akun ke DINKES
 * dan menghapus scoping faskes — tolak di sumbernya.
 */
export function hasConflictingProgramProfiles(
    profiles: readonly RoleProfile[],
): boolean {
    const citySide = profiles.some(
        (p) =>
            p === 'DINKES' ||
            p === 'DINKES_LINSEK' ||
            p === 'DKPPP' ||
            p === 'SUPER_ADMIN',
    );
    const programSide = profiles.some((p) => isPuskesmasProgramProfile(p));
    return citySide && programSide;
}

/**
 * True when an ADMIN account also carries an operational Dinkes profile, i.e.
 * it should surface the Dinkes workspace. Arbovirosis/Zoonosis are Puskesmas
 * profiles and never make an ADMIN act as Dinkes.
 */
export function hasOperationalDinkesProfile(
    profiles: readonly RoleProfile[],
): boolean {
    return profiles.some(
        (p) => p === 'DINKES' || p === 'DINKES_LINSEK' || p === 'DKPPP',
    );
}

export function resolveUnionTemplatePermissions(
    profiles: readonly RoleProfile[],
    templateByProfile?: Partial<Record<RoleProfile, readonly PermissionKey[]>>,
): PermissionKey[] {
    const merged = new Set<PermissionKey>();
    for (const profile of profiles) {
        const list =
            templateByProfile?.[profile] ?? DEFAULT_ROLE_PERMISSIONS[profile];
        for (const perm of list) {
            merged.add(perm);
        }
    }
    return ALL_PERMISSION_KEYS.filter((k) => merged.has(k));
}

export function formatRoleProfilesLabel(
    profiles: readonly RoleProfile[],
    compact = false,
): string {
    if (profiles.length === 0) return '';
    if (profiles.length === 1) return ROLE_PROFILE_LABEL[profiles[0]];
    if (compact) {
        return `${ROLE_PROFILE_LABEL[profiles[0]]} +${profiles.length - 1}`;
    }
    if (profiles.length === 2) {
        return `${ROLE_PROFILE_LABEL[profiles[0]]} + ${ROLE_PROFILE_LABEL[profiles[1]]}`;
    }
    return `${ROLE_PROFILE_LABEL[profiles[0]]} +${profiles.length - 1} role`;
}

/** True bila semua profil adalah petugas faskes (Puskesmas / RS). */
export function isFacilityOnlyProfiles(profiles: readonly string[]): boolean {
    return (
        profiles.length > 0 &&
        profiles.every(
            (p) =>
                p === 'SURVEILANS_PUSKESMAS' ||
                p === 'SURVEILANS_RS' ||
                isPuskesmasProgramProfile(p),
        )
    );
}

export function resolveEffectivePermissions(opts: {
    role: Role;
    roleProfile?: string | null;
    roleProfiles?: readonly string[] | null;
    programScope?: ProgramScope | null;
    customPermissions?: readonly string[] | null;
    templateByProfile?: Partial<Record<RoleProfile, readonly PermissionKey[]>>;
}): PermissionKey[] {
    if (Array.isArray(opts.customPermissions)) {
        return sanitizePermissions(opts.customPermissions);
    }

    const explicitProfiles = sanitizeRoleProfiles(opts.roleProfiles);
    const normalizedPrimary = normalizeRoleProfile(opts.roleProfile);

    if (
        opts.role === 'DINKES' &&
        explicitProfiles.length === 0 &&
        !normalizedPrimary
    ) {
        return [
            ...(opts.templateByProfile?.DINKES ?? LEGACY_DINKES_PERMISSIONS),
        ];
    }

    const profiles =
        explicitProfiles.length > 0
            ? explicitProfiles
            : [inferRoleProfile(opts.role, opts.roleProfile)];

    const base = resolveUnionTemplatePermissions(
        profiles,
        opts.templateByProfile,
    );

    // Petugas faskes (Puskesmas / RS) boleh dibatasi ke satu program
    // (Arbovirosis = DBD, Zoonosis = GHPR). Batas ini berlaku juga untuk akun
    // dengan profil role eksplisit, selama seluruh profilnya profil faskes.
    const isFacilityOnly =
        (opts.role === 'RUMAH_SAKIT' || opts.role === 'PUSKESMAS') &&
        isFacilityOnlyProfiles(profiles);

    if (isFacilityOnly) {
        if (opts.programScope === 'ARBOVIROSIS') {
            return base.filter(
                (k) =>
                    !k.startsWith('ghpr:') &&
                    !k.startsWith('ghpr_hewan:') &&
                    !k.startsWith('paghbtb:') &&
                    !k.startsWith('lepto:') &&
                    !k.startsWith('notif_ghpr:') &&
                    !k.startsWith('wa_ghpr:') &&
                    !k.startsWith('notif_paghbtb:') &&
                    !k.startsWith('wa_paghbtb:') &&
                    !k.startsWith('notif_lepto:') &&
                    !k.startsWith('wa_lepto:'),
            );
        }
        if (opts.programScope === 'ZOONOSIS') {
            return base.filter(
                (k) =>
                    !k.startsWith('dbd:') &&
                    !k.startsWith('pe:') &&
                    !k.startsWith('abj:') &&
                    !k.startsWith('fogging_aset:') &&
                    !k.startsWith('notif_dbd:') &&
                    !k.startsWith('wa_dbd:') &&
                    !k.startsWith('notif_paghbtb:') &&
                    !k.startsWith('wa_paghbtb:') &&
                    k !== 'dasbor:view' &&
                    k !== 'dasbor:export',
            );
        }
        if (opts.programScope === 'PAGHBTB') {
            // The PAGHBTB desk keeps its own module, stock, recap and a landing
            // dashboard. Rabies (GHPR), leptospirosis, and DBD are other desks.
            return base.filter(
                (k) =>
                    k.startsWith('paghbtb:') ||
                    k.startsWith('stok:') ||
                    k.startsWith('rekap:') ||
                    k.startsWith('dasbor:') ||
                    k.startsWith('pengumuman:') ||
                    k.startsWith('pesan:') ||
                    // Channel gates are not desk-specific: an officer may be
                    // notified and may send WhatsApp from their own module.
                    k === 'notif:view' ||
                    k === 'wa:view' ||
                    k === 'notif_paghbtb:view' ||
                    k === 'wa_paghbtb:view',
            );
        }
    }

    return base;
}

export function deriveProgramScopeFromPermissions(
    role: Role,
    perms: readonly PermissionKey[],
): ProgramScope {
    if (role === 'ADMIN' || role === 'DINKES') return 'ALL';
    const hasDbd = perms.includes('dbd:view');
    const hasGhpr = perms.includes('ghpr:view');
    const hasLepto = perms.includes('lepto:view');
    const hasPaghbtb = perms.includes('paghbtb:view');
    const hasZoonosis = hasGhpr || hasLepto;
    if (hasDbd && (hasZoonosis || hasPaghbtb)) return 'ALL';
    if (hasDbd) return 'ARBOVIROSIS';
    // PAGHBTB without GHPR/Lepto is its own desk, not a Zoonosis subset.
    if (hasPaghbtb && !hasZoonosis) return 'PAGHBTB';
    if (hasZoonosis) return 'ZOONOSIS';
    if (hasPaghbtb) return 'PAGHBTB';
    return 'ALL';
}

export function hasPermission(
    permissions: readonly PermissionKey[] | undefined,
    key: PermissionKey,
): boolean {
    if (!permissions) return false;
    return permissions.includes(key);
}

export function hasAnyWritePermission(
    permissions: readonly PermissionKey[] | undefined,
): boolean {
    if (!permissions) return false;
    return permissions.some(
        (k) =>
            k.endsWith(':create') ||
            k.endsWith(':update') ||
            k.endsWith(':delete'),
    );
}

export function countActiveMenus(
    permissions: readonly PermissionKey[],
): number {
    const activeMenus = new Set<string>();
    for (const p of permissions) {
        const [menu] = p.split(':');
        if (menu && PERMISSION_MENU_ID_SET.has(menu)) activeMenus.add(menu);
    }
    return activeMenus.size;
}

export function defaultHomeForPermissions(
    _role: Role,
    _programScope: ProgramScope,
    permissions?: readonly PermissionKey[],
): string {
    if (!permissions) {
        return '/dasbor';
    }
    if (permissions.includes('dasbor:view')) return '/dasbor';
    if (permissions.includes('dbd:view')) return '/dasbor';
    if (
        !permissions.includes('ghpr:create') &&
        !permissions.includes('rekap:view') &&
        permissions.includes('ghpr_hewan:view')
    ) {
        return '/ghpr/pemantauan';
    }
    if (permissions.includes('ghpr:view')) return '/ghpr';
    if (permissions.includes('lepto:view')) return '/lepto';
    if (permissions.includes('paghbtb:view')) return '/paghbtb';
    if (permissions.includes('pe:view')) return '/pe';
    if (permissions.includes('abj:view')) return '/abj';
    if (permissions.includes('stok:view')) return '/ghpr/stok';
    if (permissions.includes('admin:view')) return '/admin/pengguna';
    return '/pengumuman';
}

const MATRIX_MODULE_WA_KEY: Record<
    'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    PermissionKey
> = {
    DBD: 'wa_dbd:view',
    GHPR: 'wa_ghpr:view',
    PAGHBTB: 'wa_paghbtb:view',
    LEPTO: 'wa_lepto:view',
};

const MATRIX_MODULE_NOTIF_KEY: Record<
    'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    PermissionKey
> = {
    DBD: 'notif_dbd:view',
    GHPR: 'notif_ghpr:view',
    PAGHBTB: 'notif_paghbtb:view',
    LEPTO: 'notif_lepto:view',
};

export function getModuleMatrixTargets(
    program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO',
    templateByProfile?: Partial<Record<RoleProfile, readonly PermissionKey[]>>,
): {
    waRoles: RoleProfile[];
    notifRoles: RoleProfile[];
    activeRoles: RoleProfile[];
    waRoleLabels: string[];
    notifRoleLabels: string[];
    summaryText: string;
} {
    const waKey = MATRIX_MODULE_WA_KEY[program];
    const notifKey = MATRIX_MODULE_NOTIF_KEY[program];
    const waRoles: RoleProfile[] = [];
    const notifRoles: RoleProfile[] = [];

    for (const profile of ROLE_PROFILES) {
        const list =
            templateByProfile?.[profile] ?? DEFAULT_ROLE_PERMISSIONS[profile];
        if (list.includes('wa:view') && list.includes(waKey)) {
            waRoles.push(profile);
        }
        if (list.includes('notif:view') && list.includes(notifKey)) {
            notifRoles.push(profile);
        }
    }

    const waRoleLabels = waRoles.map((p) => ROLE_PROFILE_LABEL[p]);
    const notifRoleLabels = notifRoles.map((p) => ROLE_PROFILE_LABEL[p]);
    const activeRoles = ROLE_PROFILES.filter(
        (p) => waRoles.includes(p) || notifRoles.includes(p),
    );
    const summaryText =
        waRoleLabels.length > 0
            ? `Sasaran WA Modul ${program}: ${waRoleLabels.join(', ')}`
            : `Belum ada role dengan ceklis WhatsApp aktif untuk modul ${program} di Matriks Role & Hak Akses.`;

    return {
        waRoles,
        notifRoles,
        activeRoles,
        waRoleLabels,
        notifRoleLabels,
        summaryText,
    };
}
