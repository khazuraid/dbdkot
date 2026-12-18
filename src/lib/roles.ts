import type { PermissionKey } from './permissions';

export const ROLES = ['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'] as const;
export type Role = (typeof ROLES)[number];

export const PROGRAM_SCOPES = ['ALL', 'DBD', 'GHPR'] as const;
export type ProgramScope = (typeof PROGRAM_SCOPES)[number];

export const PROGRAM_SCOPE_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua Program (Arbovirosis, Zoonosis & PAGHBTB)',
    DBD: 'Petugas Arbovirosis',
    GHPR: 'Petugas Zoonosis & PAGHBTB',
};

export const PROGRAM_SCOPE_SHORT_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua',
    DBD: 'Arbovirosis',
    GHPR: 'Zoonosis',
};

/**
 * Only facility roles (`PUSKESMAS` and `RUMAH_SAKIT`) can be specialized to a
 * single program (`DBD` or `GHPR`). `ADMIN` and `DINKES` always have full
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
    return scope === 'DBD' || scope === 'GHPR' ? scope : 'ALL';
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
    return eff === 'ALL' || eff === 'DBD';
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
    return eff === 'ALL' || eff === 'GHPR';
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
    return eff === 'ALL' || eff === 'GHPR';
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
        if (permissions.includes('paghbtb:view')) return '/paghbtb';
        if (permissions.includes('dasbor:view')) return '/dasbor';
        return '/pengumuman';
    }
    return effectiveProgramScope(role, scope) === 'GHPR' ? '/ghpr' : '/dasbor';
}
