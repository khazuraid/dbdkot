import { z } from 'zod';
import { getNavForActor } from '@/lib/nav';
import {
    formatRoleProfilesLabel,
    hasPermission,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import { type ProgramScope, type Role } from '@/lib/roles';

export const MOBILE_MIN_APP_VERSION =
    process.env.MOBILE_MIN_APP_VERSION?.trim() || '1.0.0';
export const MOBILE_LATEST_APP_VERSION =
    process.env.MOBILE_LATEST_APP_VERSION?.trim() || '1.0.0';

export const mobileProgramKeySchema = z.enum([
    'DBD',
    'ZOONOSIS',
    'PAGHBTB',
    'DKPPP',
    'ADMIN',
]);
export type MobileProgramKey = z.infer<typeof mobileProgramKeySchema>;

export const mobileProgramCardSchema = z.object({
    key: mobileProgramKeySchema,
    title: z.string(),
    subtitle: z.string(),
    accentHex: z.string(),
    accentDarkHex: z.string(),
    primaryRoute: z.string(),
    pendingCount: z.number().int().nonnegative(),
});
export type MobileProgramCard = z.infer<typeof mobileProgramCardSchema>;

export const mobileMenuItemSchema = z.object({
    id: z.string(),
    label: z.string(),
    group: z.string(),
    route: z.string(),
    icon: z.string(),
    programKey: mobileProgramKeySchema.nullable(),
    badgeCount: z.number().int().nonnegative(),
    phase: z.union([z.literal(1), z.literal(2)]),
});
export type MobileMenuItem = z.infer<typeof mobileMenuItemSchema>;

export const mobileBootstrapSchema = z.object({
    branding: z.object({
        appTitle: z.string(),
        appTagline: z.string(),
        institutionName: z.string(),
        logoUrl: z.string().nullable(),
        hotline: z.string(),
        supportEmail: z.string().nullable(),
    }),
    appVersion: z.object({
        minAppVersion: z.string(),
        latestAppVersion: z.string(),
        downloadUrl: z.string().nullable(),
    }),
    actor: z.object({
        userId: z.string(),
        name: z.string(),
        email: z.string(),
        username: z.string().nullable(),
        role: z.enum(['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT']),
        roleProfiles: z.array(z.string()),
        roleLabel: z.string(),
        programScope: z.enum(['ALL', 'ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']),
        institutionId: z.string().nullable(),
        institutionName: z.string().nullable(),
        isReadOnly: z.boolean(),
        permissions: z.array(z.string()),
    }),
    tabs: z.object({
        showMapTab: z.boolean(),
    }),
    programs: z.array(mobileProgramCardSchema),
    menuGrid: z.array(mobileMenuItemSchema),
    unreadNotifications: z.number().int().nonnegative(),
    serverTime: z.string(),
});
export type MobileBootstrapPayload = z.infer<typeof mobileBootstrapSchema>;

export const mobileDashboardSchema = z.object({
    hero: z.object({
        overdueSlaCount: z.number().int().nonnegative(),
        pendingActionCount: z.number().int().nonnegative(),
        activeCasesCount: z.number().int().nonnegative(),
        tone: z.enum(['critical', 'warning', 'good', 'neutral']),
        title: z.string(),
        subtitle: z.string(),
    }),
    bentoCards: z.array(
        z.object({
            key: mobileProgramKeySchema,
            title: z.string(),
            metricValue: z.string(),
            metricLabel: z.string(),
            secondaryText: z.string(),
            accentHex: z.string(),
            accentDarkHex: z.string(),
            badgeText: z.string().nullable(),
            badgeTone: z.enum(['critical', 'warning', 'good', 'info', 'neutral']),
            route: z.string(),
        }),
    ),
    tasks: z.array(
        z.object({
            id: z.string(),
            programKey: mobileProgramKeySchema,
            title: z.string(),
            subtitle: z.string(),
            status: z.string(),
            statusLabel: z.string(),
            tone: z.enum(['critical', 'warning', 'good', 'info', 'neutral']),
            slaDueAt: z.string().nullable(),
            isOverdue: z.boolean(),
            route: z.string(),
        }),
    ),
    generatedAt: z.string(),
});
export type MobileDashboardPayload = z.infer<typeof mobileDashboardSchema>;

export const mobileMapSchema = z.object({
    points: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            type: z.string(),
            lat: z.number(),
            lng: z.number(),
            n: z.number().int().nonnegative(),
        }),
    ),
    zones: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            kecamatan: z.string(),
            kota: z.string(),
            boundaryGeojson: z.unknown(),
            puskesmasNames: z.array(z.string()),
            reportCount: z.number().int().nonnegative(),
            byCaseType: z.record(z.string(), z.number().int().nonnegative()),
            byProgram: z.object({
                dbd: z.number().int().nonnegative(),
                ghpr: z.number().int().nonnegative(),
                paghbtb: z.number().int().nonnegative(),
                lepto: z.number().int().nonnegative(),
            }),
        }),
    ),
    cases: z.array(
        z.object({
            id: z.string(),
            reportNumber: z.string(),
            lat: z.number(),
            lng: z.number(),
            status: z.string(),
            statusLabel: z.string(),
            caseType: z.string().nullable(),
            admissionDate: z.string().nullable(),
            kelurahan: z.string().nullable(),
            kecamatan: z.string().nullable(),
            clusterId: z.string().nullable(),
            sourceType: z.string().nullable(),
            institutionName: z.string().nullable(),
            institutionType: z.string().nullable(),
            program: z.enum(['DBD', 'GHPR', 'PAGHBTB', 'LEPTO']),
            detailHref: z.string(),
            subtitle: z.string().nullable(),
        }),
    ),
    stats: z.object({
        totalCases: z.number().int().nonnegative(),
        gpsCases: z.number().int().nonnegative(),
        zoneOnlyCases: z.number().int().nonnegative(),
        byProgram: z.object({
            dbd: z.number().int().nonnegative(),
            ghpr: z.number().int().nonnegative(),
            paghbtb: z.number().int().nonnegative(),
            lepto: z.number().int().nonnegative(),
        }),
    }),
    choroplethScale: z.object({
        maxCount: z.number().int().nonnegative(),
        steps: z.array(
            z.object({
                level: z.number().int().min(0).max(6),
                label: z.string(),
                colorLight: z.string(),
                colorDark: z.string(),
                min: z.number().int().nonnegative(),
                max: z.number().int().nonnegative().nullable(),
                rangeLabel: z.string(),
            }),
        ),
    }),
    activePrograms: z.object({
        dbd: z.boolean(),
        ghpr: z.boolean(),
        paghbtb: z.boolean(),
        lepto: z.boolean(),
    }),
    uncoveredCount: z.number().int().nonnegative(),
    generatedAt: z.string(),
});
export type MobileMapPayload = z.infer<typeof mobileMapSchema>;

type NavMeta = {
    id: string;
    shortLabel: string;
    icon: string;
    programKey: MobileProgramKey | null;
    phase: 1 | 2;
};

const ROUTE_MENU_META: Record<string, NavMeta> = {
    '/laporan': {
        id: 'dbd_cases',
        shortLabel: 'Kasus DBD',
        icon: 'fileText',
        programKey: 'DBD',
        phase: 1,
    },
    '/laporan/analitik': {
        id: 'dbd_map',
        shortLabel: 'Peta DBD',
        icon: 'mapPin',
        programKey: 'DBD',
        phase: 1,
    },
    '/pe': {
        id: 'pe_dbd',
        shortLabel: 'PE DBD',
        icon: 'clipboardCheck',
        programKey: 'DBD',
        phase: 1,
    },
    '/abj': {
        id: 'abj_survey',
        shortLabel: 'Survei ABJ',
        icon: 'droplets',
        programKey: 'DBD',
        phase: 1,
    },
    '/tindak-lanjut': {
        id: 'fogging',
        shortLabel: 'Fogging',
        icon: 'flame',
        programKey: 'DBD',
        phase: 1,
    },
    '/aset': {
        id: 'aset_vektor',
        shortLabel: 'Aset Vektor',
        icon: 'package',
        programKey: 'DBD',
        phase: 1,
    },
    '/admin/koreksi-wilayah': {
        id: 'koreksi_wilayah',
        shortLabel: 'Koreksi Wil.',
        icon: 'compass',
        programKey: 'DBD',
        phase: 1,
    },
    '/laporan/rekap': {
        id: 'rekap_dbd',
        shortLabel: 'Rekap DBD',
        icon: 'barChart3',
        programKey: 'DBD',
        phase: 1,
    },
    '/ghpr': {
        id: 'ghpr_cases',
        shortLabel: 'Kasus GHPR',
        icon: 'shieldAlert',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/ghpr/pemantauan': {
        id: 'ghpr_hewan',
        shortLabel: 'Obs HPR 14h',
        icon: 'activity',
        programKey: 'DKPPP',
        phase: 1,
    },
    '/ghpr/rekap': {
        id: 'rekap_ghpr',
        shortLabel: 'Rekap GHPR',
        icon: 'barChart3',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/ghpr/stok': {
        id: 'stok_serum',
        shortLabel: 'Stok Serum',
        icon: 'syringe',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/lepto': {
        id: 'lepto_cases',
        shortLabel: 'Kasus Lepto',
        icon: 'flaskConical',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/lepto/pe': {
        id: 'lepto_pe',
        shortLabel: 'PE Lepto',
        icon: 'clipboardList',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/lepto/pemantauan': {
        id: 'lepto_weekly',
        shortLabel: 'Pantau Lepto',
        icon: 'calendarClock',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/lepto/rekap': {
        id: 'rekap_lepto',
        shortLabel: 'Rekap Lepto',
        icon: 'barChart3',
        programKey: 'ZOONOSIS',
        phase: 1,
    },
    '/paghbtb': {
        id: 'paghbtb_cases',
        shortLabel: 'PAGHBTB',
        icon: 'bug',
        programKey: 'PAGHBTB',
        phase: 1,
    },
    '/paghbtb/rekap': {
        id: 'rekap_paghbtb',
        shortLabel: 'Rekap PAGHB',
        icon: 'barChart3',
        programKey: 'PAGHBTB',
        phase: 1,
    },
    '/pengumuman': {
        id: 'pengumuman',
        shortLabel: 'Pengumuman',
        icon: 'megaphone',
        programKey: null,
        phase: 1,
    },
    '/admin/pengguna': {
        id: 'admin_users',
        shortLabel: 'Pengguna',
        icon: 'users',
        programKey: 'ADMIN',
        phase: 1,
    },
    '/admin/hak-akses': {
        id: 'admin_roles',
        shortLabel: 'Hak Akses',
        icon: 'shieldCheck',
        programKey: 'ADMIN',
        phase: 1,
    },
    '/admin/institusi': {
        id: 'master_institusi',
        shortLabel: 'Institusi',
        icon: 'building2',
        programKey: 'ADMIN',
        phase: 1,
    },
    '/admin/kelurahan': {
        id: 'master_kelurahan',
        shortLabel: 'Kelurahan',
        icon: 'map',
        programKey: 'ADMIN',
        phase: 1,
    },
    '/admin/audit-log': {
        id: 'admin_audit',
        shortLabel: 'Audit Log',
        icon: 'scrollText',
        programKey: 'ADMIN',
        phase: 1,
    },
};

// Explicitly excluded from mobile Quick Grid (handled by bottom tabs or dropped by decision).
const EXCLUDED_MOBILE_ROUTES = new Set([
    '/dasbor',
    '/radar-ai',
    '/pesan', // Dropped on Android per product decision
    '/panduan',
    '/admin/berkas',
    '/admin/rujukan-luar-wilayah',
]);

export function buildMobileBootstrapPayload(params: {
    branding: {
        appTitle: string;
        appTagline: string;
        institutionName: string;
        logoUrl?: string | null;
        hotline: string;
        supportEmail?: string | null;
    };
    userId: string;
    name: string;
    email: string;
    username: string | null;
    role: Role;
    roleProfiles: readonly RoleProfile[];
    programScope: ProgramScope;
    institutionId: string | null;
    institutionName: string | null;
    isReadOnly: boolean;
    permissions: readonly PermissionKey[];
    unreadNotifications: number;
    badgeCounts?: Partial<Record<string, number>>;
    programPendingCounts?: Partial<Record<MobileProgramKey, number>>;
}): MobileBootstrapPayload {
    const {
        role,
        roleProfiles,
        programScope,
        permissions,
        badgeCounts = {},
        programPendingCounts = {},
    } = params;

    const navGroups = getNavForActor(role, programScope, permissions);
    const seen = new Set<string>();
    const menuGrid: MobileMenuItem[] = [];

    for (const group of navGroups) {
        for (const item of group.items) {
            if (EXCLUDED_MOBILE_ROUTES.has(item.href) || seen.has(item.href)) {
                continue;
            }
            const meta = ROUTE_MENU_META[item.href];
            if (!meta) continue;
            seen.add(item.href);
            menuGrid.push({
                id: meta.id,
                label: meta.shortLabel,
                group: group.label,
                route: item.href,
                icon: meta.icon,
                programKey: meta.programKey,
                badgeCount: badgeCounts[item.href] ?? 0,
                phase: meta.phase,
            });
        }
    }

    const canDbd = hasPermission(permissions, 'dbd:view');
    const canGhpr =
        hasPermission(permissions, 'ghpr:view') &&
        !(
            !hasPermission(permissions, 'ghpr:create') &&
            !hasPermission(permissions, 'ghpr:update') &&
            !hasPermission(permissions, 'rekap:view') &&
            hasPermission(permissions, 'ghpr_hewan:view')
        );
    const canLepto = hasPermission(permissions, 'lepto:view');
    const canPaghbtb = hasPermission(permissions, 'paghbtb:view');
    const canDkppp = hasPermission(permissions, 'ghpr_hewan:view');
    const canAdmin = hasPermission(permissions, 'admin:view');

    const programs: MobileProgramCard[] = [];
    if (canDbd) {
        programs.push({
            key: 'DBD',
            title: role === 'RUMAH_SAKIT' ? 'Surveilans RS (DBD)' : 'DBD & Vektor',
            subtitle:
                role === 'RUMAH_SAKIT'
                    ? 'Pelaporan & status kasus'
                    : 'KDRS, PE & Survei ABJ',
            accentHex: role === 'RUMAH_SAKIT' ? '#0284C7' : '#0D9488',
            accentDarkHex: role === 'RUMAH_SAKIT' ? '#38BDF8' : '#14B8A6',
            primaryRoute: '/laporan',
            pendingCount: programPendingCounts.DBD ?? 0,
        });
    }
    if (canGhpr || canLepto) {
        programs.push({
            key: 'ZOONOSIS',
            title: 'Zoonosis',
            subtitle:
                canGhpr && canLepto
                    ? 'GHPR (Rabies) & Leptospirosis'
                    : canGhpr
                      ? 'GHPR (Rabies)'
                      : 'Leptospirosis',
            accentHex: '#4F46E5',
            accentDarkHex: '#818CF8',
            primaryRoute: canGhpr ? '/ghpr' : '/lepto',
            pendingCount: programPendingCounts.ZOONOSIS ?? 0,
        });
    }
    if (canPaghbtb && !canGhpr && !canLepto) {
        programs.push({
            key: 'PAGHBTB',
            title: 'PAGHBTB',
            subtitle: 'Hewan berbisa & stok SABU',
            accentHex: '#E11D48',
            accentDarkHex: '#FB7185',
            primaryRoute: '/paghbtb',
            pendingCount: programPendingCounts.PAGHBTB ?? 0,
        });
    }
    if (canDkppp && !canGhpr) {
        programs.push({
            key: 'DKPPP',
            title: 'Observasi HPR',
            subtitle: 'Pemantauan hewan 14 hari',
            accentHex: '#059669',
            accentDarkHex: '#34D399',
            primaryRoute: '/ghpr/pemantauan',
            pendingCount: programPendingCounts.DKPPP ?? 0,
        });
    }
    if (canAdmin) {
        programs.push({
            key: 'ADMIN',
            title: 'Administrasi',
            subtitle: 'Pengguna, role & audit log',
            accentHex: '#475569',
            accentDarkHex: '#94A3B8',
            primaryRoute: '/admin/pengguna',
            pendingCount: programPendingCounts.ADMIN ?? 0,
        });
    }

    const showMapTab =
        hasPermission(permissions, 'dbd:view') ||
        hasPermission(permissions, 'abj:view') ||
        hasPermission(permissions, 'ghpr:view') ||
        hasPermission(permissions, 'ghpr_hewan:view') ||
        hasPermission(permissions, 'lepto:view') ||
        hasPermission(permissions, 'paghbtb:view');

    return {
        branding: {
            appTitle: params.branding.appTitle,
            appTagline: params.branding.appTagline,
            institutionName: params.branding.institutionName,
            logoUrl: params.branding.logoUrl ?? null,
            hotline: params.branding.hotline,
            supportEmail: params.branding.supportEmail ?? null,
        },
        appVersion: {
            minAppVersion: MOBILE_MIN_APP_VERSION,
            latestAppVersion: MOBILE_LATEST_APP_VERSION,
            downloadUrl: process.env.MOBILE_APK_DOWNLOAD_URL?.trim() || null,
        },
        actor: {
            userId: params.userId,
            name: params.name,
            email: params.email,
            username: params.username,
            role,
            roleProfiles: [...roleProfiles],
            roleLabel: formatRoleProfilesLabel(roleProfiles) || role,
            programScope,
            institutionId: params.institutionId,
            institutionName: params.institutionName,
            isReadOnly: params.isReadOnly,
            permissions: [...permissions],
        },
        tabs: {
            showMapTab,
        },
        programs,
        menuGrid,
        unreadNotifications: params.unreadNotifications,
        serverTime: new Date().toISOString(),
    };
}
