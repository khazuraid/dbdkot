import type { PermissionKey } from './permissions';

export const ROLES = ['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'] as const;
export type Role = (typeof ROLES)[number];

export const PROGRAM_SCOPES = [
    'ALL',
    'ARBOVIROSIS',
    'ZOONOSIS',
    'PAGHBTB',
] as const;
export type ProgramScope = (typeof PROGRAM_SCOPES)[number];

export const PROGRAM_SCOPE_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua Program (Arbovirosis & Zoonosis)',
    ARBOVIROSIS: 'Petugas Arbovirosis',
    ZOONOSIS: 'Petugas Zoonosis',
    PAGHBTB: 'Petugas PAGHBTB',
};

export const PROGRAM_SCOPE_SHORT_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua',
    ARBOVIROSIS: 'Arbovirosis',
    ZOONOSIS: 'Zoonosis',
    PAGHBTB: 'PAGHBTB',
};

/**
 * Zoonosis and PAGHBTB are separate desks: a PAGHBTB officer handles venomous
 * animals and poisonous plants (plus SABU stock) and never the rabies/GHPR or
 * leptospirosis queues. Both are still "zoonosis-side" programs, which is why
 * notification fan-out treats them as one family while access control keeps
 * them apart.
 */
export function isZoonosisFamilyScope(scope: ProgramScope): boolean {
    return scope === 'ZOONOSIS' || scope === 'PAGHBTB';
}

/**
 * Only facility roles (`PUSKESMAS` and `RUMAH_SAKIT`) can be specialized to a
 * single program (`ARBOVIROSIS` or `ZOONOSIS`). `ADMIN` and `DINKES` always have full
 * cross-program visibility (`ALL`).
 */
export function needsProgramScope(role: Role): boolean {
    return role === 'PUSKESMAS' || role === 'RUMAH_SAKIT';
}

export function effectiveProgramScope(
    role: Role,
    scope?: ProgramScope | string | null,
): ProgramScope {
    if (!needsProgramScope(role)) return 'ALL';
    return (PROGRAM_SCOPES as readonly string[]).includes(scope ?? '')
        ? (scope as ProgramScope)
        : 'ALL';
}

export function canAccessDbd(
    role: Role,
    scope?: ProgramScope | string | null,
    permissions?: readonly PermissionKey[],
): boolean {
    if (permissions) {
        return permissions.includes('dbd:view');
    }
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'ARBOVIROSIS';
}

export function canAccessGhpr(
    role: Role,
    scope?: ProgramScope | string | null,
    permissions?: readonly PermissionKey[],
): boolean {
    if (permissions) {
        return permissions.includes('ghpr:view');
    }
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'ZOONOSIS';
}

export function canAccessPaghbtb(
    role: Role,
    scope?: ProgramScope | string | null,
    permissions?: readonly PermissionKey[],
): boolean {
    if (permissions) {
        return permissions.includes('paghbtb:view');
    }
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'ZOONOSIS' || eff === 'PAGHBTB';
}

export function canAccessLepto(
    role: Role,
    scope?: ProgramScope | string | null,
    permissions?: readonly PermissionKey[],
): boolean {
    if (permissions) {
        return permissions.includes('lepto:view');
    }
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'ZOONOSIS';
}

export function defaultHomeFor(
    role: Role,
    scope?: ProgramScope | string | null,
    permissions?: readonly PermissionKey[],
): string {
    if (permissions) {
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
        if (permissions.includes('dasbor:view')) return '/dasbor';
        return '/pengumuman';
    }
    return effectiveProgramScope(role, scope) === 'ZOONOSIS'
        ? '/ghpr'
        : effectiveProgramScope(role, scope) === 'PAGHBTB'
          ? '/paghbtb'
          : '/dasbor';
}
