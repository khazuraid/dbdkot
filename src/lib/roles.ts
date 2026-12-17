export const ROLES = ['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'] as const;
export type Role = (typeof ROLES)[number];

export const PROGRAM_SCOPES = ['ALL', 'DBD', 'GHPR'] as const;
export type ProgramScope = (typeof PROGRAM_SCOPES)[number];

export const PROGRAM_SCOPE_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua Program (DBD, GHPR & PAGHBTB)',
    DBD: 'Petugas DBD',
    GHPR: 'Petugas GHPR & PAGHBTB (Zoonosis)',
};

export const PROGRAM_SCOPE_SHORT_LABEL: Record<ProgramScope, string> = {
    ALL: 'Semua',
    DBD: 'DBD',
    GHPR: 'GHPR',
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
): boolean {
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'DBD';
}

export function canAccessGhpr(
    role: Role,
    scope?: ProgramScope | string | null,
): boolean {
    const eff = effectiveProgramScope(role, scope);
    return eff === 'ALL' || eff === 'GHPR';
}

export const canAccessPaghbtb = canAccessGhpr;

export function defaultHomeFor(
    role: Role,
    scope?: ProgramScope | string | null,
): string {
    return effectiveProgramScope(role, scope) === 'GHPR' ? '/ghpr' : '/dasbor';
}
