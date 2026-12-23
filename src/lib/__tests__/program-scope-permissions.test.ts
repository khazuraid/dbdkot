import { describe, expect, it } from 'vitest';
import { getNavForActor } from '../nav';
import {
    accountNeedsInstitutionSelection,
    accountNeedsOnboarding,
    accountNeedsWhatsAppNumber,
    allowedInstitutionTypesForOnboarding,
    DEFAULT_ROLE_PERMISSIONS,
    deriveProgramScopeFromPermissions,
    hasPermission,
    isDkpppOnlyActor,
    isFacilityOnlyProfiles,
    isValidIndonesianWhatsAppPhone,
    normalizeWhatsAppPhoneInput,
    resolveEffectivePermissions,
    resolveOnboardingInstitutionUpdate,
    roleProfilesAutoDinkesInstitution,
    roleProfilesInstitutionFilter,
    roleProfilesRequireInstitution,
} from '../permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
    canAccessPaghbtb,
    defaultHomeFor,
} from '../roles';

function facilityPerms(
    profile: 'SURVEILANS_PUSKESMAS' | 'SURVEILANS_RS',
    programScope: 'ALL' | 'ARBOVIROSIS' | 'ZOONOSIS',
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
            const perms = facilityPerms(profile, 'ARBOVIROSIS');
            expect(canAccessDbd(role, 'ARBOVIROSIS', perms)).toBe(true);
            expect(canAccessGhpr(role, 'ARBOVIROSIS', perms)).toBe(false);
            expect(canAccessPaghbtb(role, 'ARBOVIROSIS', perms)).toBe(false);
            expect(canAccessLepto(role, 'ARBOVIROSIS', perms)).toBe(false);
            expect(deriveProgramScopeFromPermissions(role, perms)).toBe(
                'ARBOVIROSIS',
            );
        },
    );

    it('Puskesmas with scope GHPR keeps GHPR/PAGHBTB and drops DBD, PE, ABJ', () => {
        const perms = facilityPerms('SURVEILANS_PUSKESMAS', 'ZOONOSIS');
        expect(canAccessGhpr('PUSKESMAS', 'ZOONOSIS', perms)).toBe(true);
        expect(canAccessDbd('PUSKESMAS', 'ZOONOSIS', perms)).toBe(false);
        // Leptospirosis belongs to the zoonosis scope, so it survives when
        // program scope is ZOONOSIS but is dropped under ARBOVIROSIS.
        expect(canAccessLepto('PUSKESMAS', 'ZOONOSIS', perms)).toBe(true);
        expect(canAccessLepto('PUSKESMAS', 'ZOONOSIS', ['lepto:view'])).toBe(
            true,
        );
        expect(hasPermission(perms, 'pe:update')).toBe(false);
        expect(hasPermission(perms, 'abj:update')).toBe(false);
        expect(hasPermission(perms, 'dasbor:view')).toBe(false);
        expect(deriveProgramScopeFromPermissions('PUSKESMAS', perms)).toBe(
            'ZOONOSIS',
        );
    });

    it('scope ALL leaves the full facility template untouched', () => {
        const all = facilityPerms('SURVEILANS_PUSKESMAS', 'ALL');
        expect(canAccessDbd('PUSKESMAS', 'ALL', all)).toBe(true);
        expect(canAccessGhpr('PUSKESMAS', 'ALL', all)).toBe(true);
        expect(deriveProgramScopeFromPermissions('PUSKESMAS', all)).toBe('ALL');
    });

    it('explicit profiles and legacy (no profiles) resolve to the same permissions', () => {
        for (const scope of ['ARBOVIROSIS', 'ZOONOSIS'] as const) {
            expect(facilityPerms('SURVEILANS_PUSKESMAS', scope, true)).toEqual(
                facilityPerms('SURVEILANS_PUSKESMAS', scope, false),
            );
        }
    });

    it('never narrows Dinkes profiles; program scope still bounds Puskesmas officers', () => {
        const linsek = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfiles: ['DINKES_LINSEK'],
            programScope: 'ARBOVIROSIS',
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

        // Puskesmas officers are faskes-scoped, so program scope applies even
        // when the account carries several facility profiles.
        const mixed = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS', 'ZOONOSIS'],
            programScope: 'ARBOVIROSIS',
        });
        expect(canAccessGhpr('PUSKESMAS', 'ARBOVIROSIS', mixed)).toBe(false);
        expect(canAccessDbd('PUSKESMAS', 'ARBOVIROSIS', mixed)).toBe(true);
    });

    it('custom permissions always win over program scope', () => {
        const perms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'ARBOVIROSIS',
            customPermissions: ['ghpr:view'],
        });
        expect(perms).toEqual(['ghpr:view']);
    });
});

describe('isFacilityOnlyProfiles', () => {
    it('accepts only Puskesmas / RS profiles', () => {
        expect(isFacilityOnlyProfiles(['SURVEILANS_PUSKESMAS'])).toBe(true);
        expect(isFacilityOnlyProfiles(['SURVEILANS_RS'])).toBe(true);
        expect(isFacilityOnlyProfiles(['ARBOVIROSIS'])).toBe(true);
        expect(isFacilityOnlyProfiles(['ZOONOSIS'])).toBe(true);
        expect(isFacilityOnlyProfiles([])).toBe(false);
        expect(isFacilityOnlyProfiles(['DINKES'])).toBe(false);
        expect(
            isFacilityOnlyProfiles(['SURVEILANS_PUSKESMAS', 'ZOONOSIS']),
        ).toBe(true);
        expect(isFacilityOnlyProfiles(['SURVEILANS_PUSKESMAS', 'DINKES'])).toBe(
            false,
        );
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
                currentProgramScope: 'ARBOVIROSIS',
                institutionId: 'pkm-1',
                institutionType: 'RUMAH_SAKIT',
            }),
        ).toBeNull();

        expect(
            resolveOnboardingInstitutionUpdate({
                currentRole: 'PUSKESMAS',
                currentRoleProfiles: ['SURVEILANS_PUSKESMAS'],
                currentProgramScope: 'ARBOVIROSIS',
                institutionId: 'pkm-1',
                institutionType: 'PUSKESMAS',
            }),
        ).toEqual({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            roleProfiles: ['SURVEILANS_PUSKESMAS'],
            programScope: 'ARBOVIROSIS',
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
            programScope: 'ARBOVIROSIS',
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
            programScope: 'ZOONOSIS',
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

    it('validates and normalizes Indonesian WhatsApp phone numbers', () => {
        expect(isValidIndonesianWhatsAppPhone(null)).toBe(false);
        expect(isValidIndonesianWhatsAppPhone(undefined)).toBe(false);
        expect(isValidIndonesianWhatsAppPhone('')).toBe(false);
        expect(isValidIndonesianWhatsAppPhone('   ')).toBe(false);
        expect(isValidIndonesianWhatsAppPhone('12345')).toBe(false);
        expect(isValidIndonesianWhatsAppPhone('08123')).toBe(false);

        expect(isValidIndonesianWhatsAppPhone('081234567890')).toBe(true);
        expect(isValidIndonesianWhatsAppPhone('+62 812-3456-7890')).toBe(true);
        expect(isValidIndonesianWhatsAppPhone('6281234567890')).toBe(true);
        expect(isValidIndonesianWhatsAppPhone('81234567890')).toBe(true);

        expect(normalizeWhatsAppPhoneInput('0812-3456-7890')).toBe(
            '6281234567890',
        );
        expect(normalizeWhatsAppPhoneInput('+62 812 3456 7890')).toBe(
            '6281234567890',
        );
        expect(normalizeWhatsAppPhoneInput('81234567890')).toBe(
            '6281234567890',
        );
        expect(normalizeWhatsAppPhoneInput('6281234567890')).toBe(
            '6281234567890',
        );
        expect(normalizeWhatsAppPhoneInput('')).toBe('');
    });

    it('accountNeedsWhatsAppNumber and accountNeedsOnboarding cover all 4 combinations and require WA for every role', () => {
        expect(accountNeedsWhatsAppNumber(null)).toBe(true);
        expect(accountNeedsWhatsAppNumber('')).toBe(true);
        expect(accountNeedsWhatsAppNumber('abc')).toBe(true);
        expect(accountNeedsWhatsAppNumber('081234567890')).toBe(false);

        // Missing both institution and WA
        expect(
            accountNeedsOnboarding({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                institutionId: null,
                whatsappPhone: null,
            }),
        ).toEqual({
            needsInstitution: true,
            needsWhatsApp: true,
            needsAny: true,
        });

        // Missing WA only (facility has institution)
        expect(
            accountNeedsOnboarding({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                institutionId: 'pkm-1',
                whatsappPhone: '',
            }),
        ).toEqual({
            needsInstitution: false,
            needsWhatsApp: true,
            needsAny: true,
        });

        // Missing WA on DINKES and SUPER_ADMIN (do not need institution, still need WA)
        expect(
            accountNeedsOnboarding({
                role: 'DINKES',
                roleProfiles: ['DINKES'],
                institutionId: null,
                whatsappPhone: null,
            }),
        ).toEqual({
            needsInstitution: false,
            needsWhatsApp: true,
            needsAny: true,
        });
        expect(
            accountNeedsOnboarding({
                role: 'ADMIN',
                roleProfiles: ['SUPER_ADMIN'],
                institutionId: null,
                whatsappPhone: null,
            }),
        ).toEqual({
            needsInstitution: false,
            needsWhatsApp: true,
            needsAny: true,
        });

        // Missing institution only (WA valid)
        expect(
            accountNeedsOnboarding({
                role: 'RUMAH_SAKIT',
                roleProfiles: ['SURVEILANS_RS'],
                institutionId: null,
                whatsappPhone: '081234567890',
            }),
        ).toEqual({
            needsInstitution: true,
            needsWhatsApp: false,
            needsAny: true,
        });

        // Complete account (neither missing)
        expect(
            accountNeedsOnboarding({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                institutionId: 'pkm-1',
                whatsappPhone: '6281234567890',
            }),
        ).toEqual({
            needsInstitution: false,
            needsWhatsApp: false,
            needsAny: false,
        });
    });

    it('treats DKPPP as city-level animal health actor without facility binding and scopes nav to /ghpr', () => {
        expect(roleProfilesInstitutionFilter(['DKPPP'])).toBeNull();
        expect(roleProfilesRequireInstitution(['DKPPP'])).toBe(false);
        expect(roleProfilesAutoDinkesInstitution(['DKPPP'])).toBe(false);
        expect(
            accountNeedsInstitutionSelection({
                role: 'DINKES',
                roleProfiles: ['DKPPP'],
                institutionId: null,
            }),
        ).toBe(false);
        expect(
            accountNeedsOnboarding({
                role: 'DINKES',
                roleProfiles: ['DKPPP'],
                institutionId: null,
                whatsappPhone: null,
            }),
        ).toEqual({
            needsInstitution: false,
            needsWhatsApp: true,
            needsAny: true,
        });

        expect(
            defaultHomeFor('DINKES', 'ALL', DEFAULT_ROLE_PERMISSIONS.DKPPP),
        ).toBe('/dasbor');
        expect(
            defaultHomeFor('DINKES', 'ALL', ['ghpr:view', 'ghpr_hewan:view']),
        ).toBe('/ghpr/pemantauan');
        expect(
            isDkpppOnlyActor({
                roleProfiles: ['DKPPP'],
                permissions: DEFAULT_ROLE_PERMISSIONS.DKPPP,
            }),
        ).toBe(true);
        expect(
            isDkpppOnlyActor({
                roleProfiles: ['DINKES'],
                permissions: DEFAULT_ROLE_PERMISSIONS.DINKES,
            }),
        ).toBe(false);
        expect(
            isDkpppOnlyActor({
                roleProfiles: ['DKPPP', 'ZOONOSIS'],
                permissions: [
                    ...DEFAULT_ROLE_PERMISSIONS.DKPPP,
                    ...DEFAULT_ROLE_PERMISSIONS.ZOONOSIS,
                ],
            }),
        ).toBe(false);

        const navHrefs = getNavForActor(
            'DINKES',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.DKPPP,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(navHrefs).toEqual([
            '/dasbor',
            '/radar-ai',
            '/ghpr/pemantauan',
            '/pengumuman',
            '/panduan',
        ]);
    });
});
