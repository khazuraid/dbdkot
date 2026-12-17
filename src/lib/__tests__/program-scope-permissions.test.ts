import { describe, expect, it } from 'vitest';
import {
    accountNeedsInstitutionSelection,
    allowedInstitutionTypesForOnboarding,
    deriveProgramScopeFromPermissions,
    hasPermission,
    isFacilityOnlyProfiles,
    resolveEffectivePermissions,
    resolveOnboardingInstitutionUpdate,
    roleProfilesAutoDinkesInstitution,
    roleProfilesInstitutionFilter,
    roleProfilesRequireInstitution,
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

describe('institution selection & onboarding helpers', () => {
    it('roleProfilesInstitutionFilter maps every role strictly to its institution type', () => {
        expect(roleProfilesInstitutionFilter(['SURVEILANS_PUSKESMAS'])).toBe(
            'PUSKESMAS',
        );
        expect(
            roleProfilesInstitutionFilter([
                'SURVEILANS_PUSKESMAS',
                'ARBOVIROSIS',
            ]),
        ).toBe('PUSKESMAS');
        expect(roleProfilesInstitutionFilter(['ARBOVIROSIS'])).toBe(
            'PUSKESMAS',
        );
        expect(roleProfilesInstitutionFilter(['ZOONOSIS'])).toBe('PUSKESMAS');
        expect(roleProfilesInstitutionFilter(['PAGHBTB'])).toBe('PUSKESMAS');
        expect(roleProfilesInstitutionFilter(['SURVEILANS_RS'])).toBe(
            'RUMAH_SAKIT',
        );
        expect(roleProfilesInstitutionFilter(['DINKES'])).toBeNull();
        expect(roleProfilesInstitutionFilter(['DINKES_LINSEK'])).toBeNull();
        expect(roleProfilesInstitutionFilter(['SUPER_ADMIN'])).toBeNull();
        expect(
            roleProfilesInstitutionFilter(['SUPER_ADMIN', 'DINKES']),
        ).toBeNull();
    });

    it('roleProfilesRequireInstitution and roleProfilesAutoDinkesInstitution distinguish picker vs auto-Dinkes', () => {
        expect(roleProfilesRequireInstitution(['SURVEILANS_PUSKESMAS'])).toBe(
            true,
        );
        expect(roleProfilesRequireInstitution(['SURVEILANS_RS'])).toBe(true);
        expect(roleProfilesRequireInstitution(['ARBOVIROSIS'])).toBe(true);
        expect(roleProfilesRequireInstitution(['ZOONOSIS'])).toBe(true);
        expect(roleProfilesRequireInstitution(['PAGHBTB'])).toBe(true);
        expect(roleProfilesRequireInstitution(['DINKES'])).toBe(false);
        expect(roleProfilesRequireInstitution(['DINKES_LINSEK'])).toBe(false);
        expect(roleProfilesRequireInstitution(['SUPER_ADMIN'])).toBe(false);

        expect(roleProfilesAutoDinkesInstitution(['DINKES'])).toBe(true);
        expect(roleProfilesAutoDinkesInstitution(['DINKES_LINSEK'])).toBe(true);
        expect(
            roleProfilesAutoDinkesInstitution(['DINKES', 'ARBOVIROSIS']),
        ).toBe(true);
        expect(roleProfilesAutoDinkesInstitution(['ARBOVIROSIS'])).toBe(false);
        expect(
            roleProfilesAutoDinkesInstitution(['SURVEILANS_PUSKESMAS']),
        ).toBe(false);
        expect(roleProfilesAutoDinkesInstitution(['SUPER_ADMIN'])).toBe(false);
    });

    it('accountNeedsInstitutionSelection requires institution only when missing on facility or program profiles', () => {
        expect(
            accountNeedsInstitutionSelection({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                institutionId: null,
            }),
        ).toBe(true);
        expect(
            accountNeedsInstitutionSelection({
                role: 'RUMAH_SAKIT',
                roleProfiles: ['SURVEILANS_RS'],
                institutionId: '',
            }),
        ).toBe(true);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['ARBOVIROSIS'],
                institutionId: null,
            }),
        ).toBe(true);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['ZOONOSIS'],
                institutionId: null,
            }),
        ).toBe(true);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['PAGHBTB'],
                institutionId: null,
            }),
        ).toBe(true);

        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['ARBOVIROSIS'],
                institutionId: 'inst-1',
            }),
        ).toBe(false);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['DINKES'],
                institutionId: null,
            }),
        ).toBe(false);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['DINKES_LINSEK'],
                institutionId: null,
            }),
        ).toBe(false);
        expect(
            accountNeedsInstitutionSelection({
                role: 'ADMIN',
                roleProfiles: ['SUPER_ADMIN'],
                institutionId: null,
            }),
        ).toBe(false);
    });

    it('allowedInstitutionTypesForOnboarding restricts each role to its matching institution type', () => {
        expect(
            allowedInstitutionTypesForOnboarding({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
            }),
        ).toEqual(['PUSKESMAS']);
        expect(
            allowedInstitutionTypesForOnboarding({
                role: 'RUMAH_SAKIT',
                roleProfiles: ['SURVEILANS_RS'],
            }),
        ).toEqual(['RUMAH_SAKIT']);
        expect(
            allowedInstitutionTypesForOnboarding({
                role: 'DINKES',
                roleProfiles: ['ARBOVIROSIS'],
            }),
        ).toEqual(['PUSKESMAS']);
        expect(
            allowedInstitutionTypesForOnboarding({
                role: 'DINKES',
                roleProfiles: ['ZOONOSIS'],
            }),
        ).toEqual(['PUSKESMAS']);
    });

    it('resolveOnboardingInstitutionUpdate binds Puskesmas/RS and rejects mismatched types', () => {
        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'PUSKESMAS',
                currentRoleProfiles: ['SURVEILANS_PUSKESMAS'],
                currentProgramScope: 'DBD',
                institutionId: 'pkm-1',
                institutionType: 'RUMAH_SAKIT',
            }),
        ).toBeNull();

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'PUSKESMAS',
                currentRoleProfiles: ['SURVEILANS_PUSKESMAS'],
                currentProgramScope: 'DBD',
                institutionId: 'pkm-1',
                institutionType: 'PUSKESMAS',
            }),
        ).toEqual({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'DBD',
            institutionId: 'pkm-1',
        });

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'DINKES',
                currentRoleProfiles: ['ARBOVIROSIS'],
                currentProgramScope: 'ALL',
                institutionId: 'pkm-1',
                institutionType: 'PUSKESMAS',
            }),
        ).toEqual({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'DBD',
            institutionId: 'pkm-1',
        });

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'DINKES',
                currentRoleProfiles: ['ZOONOSIS'],
                currentProgramScope: 'ALL',
                institutionId: 'pkm-2',
                institutionType: 'PUSKESMAS',
            }),
        ).toEqual({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'GHPR',
            institutionId: 'pkm-2',
        });

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'DINKES',
                currentRoleProfiles: ['ARBOVIROSIS'],
                currentProgramScope: 'ALL',
                institutionId: 'rs-1',
                institutionType: 'RUMAH_SAKIT',
            }),
        ).toBeNull();

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'DINKES',
                currentRoleProfiles: ['ARBOVIROSIS'],
                currentProgramScope: 'ALL',
                institutionId: 'dk-1',
                institutionType: 'DINAS_KESEHATAN',
            }),
        ).toBeNull();
    });
});
