import { describe, expect, it } from 'vitest';
import {
    deriveProgramScopeFromPermissions,
    hasPermission,
    isFacilityOnlyProfiles,
    resolveEffectivePermissions,
} from '../permissions';
import { canAccessDbd, canAccessGhpr, canAccessPaghbtb } from '../roles';

function facilityPerms(
    profile: 'SURVEILANS_PUSKESMAS' | 'SURVEILANS_RS',
    programScope: 'ALL' | 'DBD' | 'GHPR',
    explicit = true,
) {
    const role = profile === 'SURVEILANS_RS' ? 'RUMAH_SAKIT' : 'PUSKESMAS';
    return resolveEffectivePermissions({
        role,
        roleProfile: explicit ? profile : null,
        roleProfiles: explicit ? [profile] : null,
        programScope,
    });
}

describe('program scope on facility officers (Arbovirosis / Zoonosis)', () => {
    it.each(['SURVEILANS_PUSKESMAS', 'SURVEILANS_RS'] as const)(
        '%s with scope DBD keeps DBD and drops GHPR/PAGHBTB, even with explicit profiles',
        (profile) => {
            const role =
                profile === 'SURVEILANS_RS' ? 'RUMAH_SAKIT' : 'PUSKESMAS';
            const perms = facilityPerms(profile, 'DBD');
            expect(canAccessDbd(role, 'DBD', perms)).toBe(true);
            expect(canAccessGhpr(role, 'DBD', perms)).toBe(false);
            expect(canAccessPaghbtb(role, 'DBD', perms)).toBe(false);
            expect(deriveProgramScopeFromPermissions(role, perms)).toBe('DBD');
        },
    );

    it('Puskesmas with scope GHPR keeps GHPR/PAGHBTB and drops DBD, PE, ABJ', () => {
        const perms = facilityPerms('SURVEILANS_PUSKESMAS', 'GHPR');
        expect(canAccessGhpr('PUSKESMAS', 'GHPR', perms)).toBe(true);
        expect(canAccessDbd('PUSKESMAS', 'GHPR', perms)).toBe(false);
        expect(hasPermission(perms, 'pe:update')).toBe(false);
        expect(hasPermission(perms, 'abj:update')).toBe(false);
        expect(hasPermission(perms, 'dasbor:view')).toBe(false);
        expect(deriveProgramScopeFromPermissions('PUSKESMAS', perms)).toBe(
            'GHPR',
        );
    });

    it('scope ALL leaves the full facility template untouched', () => {
        const all = facilityPerms('SURVEILANS_PUSKESMAS', 'ALL');
        expect(canAccessDbd('PUSKESMAS', 'ALL', all)).toBe(true);
        expect(canAccessGhpr('PUSKESMAS', 'ALL', all)).toBe(true);
        expect(deriveProgramScopeFromPermissions('PUSKESMAS', all)).toBe('ALL');
    });

    it('explicit profiles and legacy (no profiles) resolve to the same permissions', () => {
        for (const scope of ['DBD', 'GHPR'] as const) {
            expect(facilityPerms('SURVEILANS_PUSKESMAS', scope, true)).toEqual(
                facilityPerms('SURVEILANS_PUSKESMAS', scope, false),
            );
        }
    });

    it('never narrows Dinkes profiles or mixed facility + Dinkes accounts', () => {
        const linsek = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfiles: ['DINKES_LINSEK'],
            programScope: 'DBD',
        });
        expect(canAccessGhpr('DINKES', 'ALL', linsek)).toBe(
            canAccessGhpr(
                'DINKES',
                'ALL',
                resolveEffectivePermissions({
                    role: 'DINKES',
                    roleProfiles: ['DINKES_LINSEK'],
                    programScope: 'ALL',
                }),
            ),
        );

        const mixed = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS', 'ZOONOSIS'],
            programScope: 'DBD',
        });
        expect(canAccessGhpr('PUSKESMAS', 'DBD', mixed)).toBe(true);
    });

    it('custom permissions always win over program scope', () => {
        const perms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'DBD',
            customPermissions: ['ghpr:view'],
        });
        expect(perms).toEqual(['ghpr:view']);
    });
});

describe('isFacilityOnlyProfiles', () => {
    it('accepts only Puskesmas / RS profiles', () => {
        expect(isFacilityOnlyProfiles(['SURVEILANS_PUSKESMAS'])).toBe(true);
        expect(isFacilityOnlyProfiles(['SURVEILANS_RS'])).toBe(true);
        expect(isFacilityOnlyProfiles([])).toBe(false);
        expect(isFacilityOnlyProfiles(['DINKES'])).toBe(false);
        expect(
            isFacilityOnlyProfiles(['SURVEILANS_PUSKESMAS', 'ZOONOSIS']),
        ).toBe(false);
    });
});
