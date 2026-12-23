import { describe, expect, it } from 'vitest';
import {
    canAccessAbjModule,
    canCreateAbjSurvey,
    canManageAbjSurveyRow,
    canVerifyAbjSurvey,
} from '../domain/abj-labels';
import {
    ALLOWED_TRANSITIONS,
    canManageFacilityReport,
    canManagePeRow,
    canRoleTransition,
    canRoleWriteAssets,
    needActionStatusesFor,
    type Transition,
} from '../domain/report-labels';
import { getNavForActor, isNavActive, NAV } from '../nav';
import {
    canInputGhprAnimalMonitoring,
    canViewGhprAnimalMonitoring,
    countActiveMenus,
    DEFAULT_ROLE_PERMISSIONS,
    defaultHomeForPermissions,
    deriveBaseRoleFromProfiles,
    deriveProgramScopeFromPermissions,
    formatRoleProfilesLabel,
    hasAnyWritePermission,
    hasConflictingFacilityRoles,
    hasConflictingProgramProfiles,
    hasPermission,
    inferRoleProfile,
    inferRoleProfiles,
    isPuskesmasArbovirosisProfile,
    normalizeRoleProfile,
    PERMISSION_MENUS,
    ROLE_PROFILES,
    resolveEffectivePermissions,
    roleProfilesNeedInstitution,
} from '../permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessLepto,
    canAccessPaghbtb,
    defaultHomeFor,
    effectiveProgramScope,
    needsProgramScope,
} from '../roles';

const ALL_TRANSITIONS: Transition[] = [
    'ACCEPT',
    'START_PE',
    'REJECT',
    'REVERT_TO_ASSIGNED',
    'VERIFY',
    'REJECT_BY_DINKES',
    'MARK_CLOSED',
];

describe('RBAC matrix contracts across ADMIN, DINKES, PUSKESMAS, and RUMAH_SAKIT', () => {
    it('allows ADMIN on every report status transition', () => {
        for (const t of ALL_TRANSITIONS) {
            expect(canRoleTransition('ADMIN', t)).toBe(true);
            expect(ALLOWED_TRANSITIONS[t].roles).toContain('ADMIN');
        }
    });

    it('blocks RUMAH_SAKIT from all operational workflow transitions', () => {
        for (const t of ALL_TRANSITIONS) {
            expect(canRoleTransition('RUMAH_SAKIT', t)).toBe(false);
        }
    });

    it('enforces DINKES and PUSKESMAS transition boundaries', () => {
        expect(canRoleTransition('DINKES', 'VERIFY')).toBe(true);
        expect(canRoleTransition('DINKES', 'REJECT_BY_DINKES')).toBe(true);
        expect(canRoleTransition('DINKES', 'MARK_CLOSED')).toBe(true);
        expect(canRoleTransition('DINKES', 'ACCEPT')).toBe(false);
        expect(canRoleTransition('DINKES', 'START_PE')).toBe(false);

        expect(canRoleTransition('PUSKESMAS', 'ACCEPT')).toBe(true);
        expect(canRoleTransition('PUSKESMAS', 'START_PE')).toBe(true);
        expect(canRoleTransition('PUSKESMAS', 'REJECT')).toBe(true);
        expect(canRoleTransition('PUSKESMAS', 'MARK_CLOSED')).toBe(true);
        expect(canRoleTransition('PUSKESMAS', 'VERIFY')).toBe(false);
        expect(canRoleTransition('PUSKESMAS', 'REJECT_BY_DINKES')).toBe(false);
    });

    it('restricts REVERT_TO_ASSIGNED strictly to ADMIN from accepted/in-progress states', () => {
        expect(canRoleTransition('ADMIN', 'REVERT_TO_ASSIGNED')).toBe(true);
        expect(canRoleTransition('DINKES', 'REVERT_TO_ASSIGNED')).toBe(false);
        expect(canRoleTransition('PUSKESMAS', 'REVERT_TO_ASSIGNED')).toBe(
            false,
        );
        expect(canRoleTransition('RUMAH_SAKIT', 'REVERT_TO_ASSIGNED')).toBe(
            false,
        );
        expect(ALLOWED_TRANSITIONS.REVERT_TO_ASSIGNED.from).toEqual([
            'ASSIGNED_ACCEPTED',
            'PE_IN_PROGRESS',
        ]);
        expect(ALLOWED_TRANSITIONS.REVERT_TO_ASSIGNED.to).toBe('ASSIGNED');
    });

    it('includes CROSS_BORDER_PENDING and PE_COMPLETED in ADMIN need-action statuses', () => {
        const adminStatuses = needActionStatusesFor('ADMIN');
        expect(adminStatuses).toContain('SUBMITTED');
        expect(adminStatuses).toContain('PUSKESMAS_REJECTED');
        expect(adminStatuses).toContain('CROSS_BORDER_PENDING');
        expect(adminStatuses).toContain('PE_COMPLETED');
    });

    it('grants ADMIN, DINKES, and owning PUSKESMAS asset write access while blocking RUMAH_SAKIT', () => {
        expect(canRoleWriteAssets('ADMIN', null, 'inst-other')).toBe(true);
        expect(canRoleWriteAssets('DINKES', 'inst-dk', 'inst-other')).toBe(
            true,
        );
        expect(
            canRoleWriteAssets('PUSKESMAS', 'inst-pkm-1', 'inst-pkm-1'),
        ).toBe(true);
        expect(
            canRoleWriteAssets('PUSKESMAS', 'inst-pkm-1', 'inst-pkm-2'),
        ).toBe(false);
        expect(
            canRoleWriteAssets('RUMAH_SAKIT', 'inst-rs-1', 'inst-rs-1'),
        ).toBe(false);
    });

    it('controls PE row edit/delete visibility per role and verification lock', () => {
        expect(
            canManagePeRow({
                actorRole: 'ADMIN',
                actorInstitutionId: null,
                peInstitutionId: 'pkm-1',
                peStatus: 'VERIFIED',
                reportStatus: 'CLOSED',
            }),
        ).toBe(true);

        expect(
            canManagePeRow({
                actorRole: 'DINKES',
                actorInstitutionId: 'dinkes-1',
                peInstitutionId: 'pkm-1',
                peStatus: 'VERIFIED',
                reportStatus: 'VERIFIED',
            }),
        ).toBe(true);

        expect(
            canManagePeRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                peInstitutionId: 'pkm-1',
                peStatus: 'SUBMITTED',
                reportStatus: 'PE_COMPLETED',
            }),
        ).toBe(true);

        expect(
            canManagePeRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                peInstitutionId: 'pkm-1',
                peStatus: 'VERIFIED',
                reportStatus: 'VERIFIED',
            }),
        ).toBe(false);

        expect(
            canManagePeRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                peInstitutionId: 'pkm-2',
                peStatus: 'SUBMITTED',
                reportStatus: 'PE_COMPLETED',
            }),
        ).toBe(false);

        expect(
            canManagePeRow({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                peInstitutionId: 'rs-1',
                peStatus: 'SUBMITTED',
                reportStatus: 'PE_COMPLETED',
            }),
        ).toBe(false);
    });

    it('exposes deduplicated operational navigation for all roles including GHPR', () => {
        for (const role of [
            'ADMIN',
            'DINKES',
            'PUSKESMAS',
            'RUMAH_SAKIT',
        ] as const) {
            const hrefs = NAV[role].flatMap((g) => g.items.map((i) => i.href));
            expect(new Set(hrefs).size).toBe(hrefs.length);
            expect(hrefs).toContain('/ghpr');
            expect(hrefs).toContain('/ghpr/rekap');
            expect(hrefs).not.toContain('/ghpr/baru');
            if (role === 'ADMIN' || role === 'DINKES') {
                expect(hrefs).toContain('/ghpr/pemantauan');
            } else {
                expect(hrefs).not.toContain('/ghpr/pemantauan');
            }
            expect(hrefs).not.toContain('/logistik');
            expect(hrefs).not.toContain('/laporan/perlu-action');
            expect(hrefs).not.toContain('/laporan/lintas-wilayah');
            expect(hrefs).not.toContain('/pe/tugas');
            expect(hrefs).not.toContain('/pe/verifikasi');
            expect(hrefs).not.toContain('/pe/analitik');
            expect(hrefs).not.toContain('/abj/verifikasi');
        }

        const adminHrefs = NAV.ADMIN.flatMap((g) => g.items.map((i) => i.href));
        for (const requiredHref of [
            '/laporan',
            '/laporan/analitik',
            '/pe',
            '/abj',
            '/aset',
            '/ghpr',
            '/ghpr/pemantauan',
            '/ghpr/rekap',
            '/pesan',
            '/admin/koreksi-wilayah',
        ]) {
            expect(adminHrefs).toContain(requiredHref);
        }
        expect(adminHrefs).not.toContain('/laporan/baru');
        expect(adminHrefs).not.toContain('/admin');

        const rsHrefs = NAV.RUMAH_SAKIT.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(rsHrefs.some((h) => h.startsWith('/admin'))).toBe(false);
        expect(rsHrefs.some((h) => h === '/pe' || h.startsWith('/pe/'))).toBe(
            false,
        );
        expect(rsHrefs.some((h) => h === '/abj' || h.startsWith('/abj/'))).toBe(
            false,
        );
        expect(rsHrefs).toContain('/ghpr');
        expect(rsHrefs).toContain('/ghpr/rekap');
        expect(rsHrefs).not.toContain('/ghpr/pemantauan');
        expect(rsHrefs).not.toContain('/ghpr/baru');
    });

    it('enforces ABJ SILANTOR RBAC isolation and verification locks', () => {
        expect(canAccessAbjModule('ADMIN')).toBe(true);
        expect(canAccessAbjModule('DINKES')).toBe(true);
        expect(canAccessAbjModule('PUSKESMAS')).toBe(true);
        expect(canAccessAbjModule('RUMAH_SAKIT')).toBe(false);

        expect(canCreateAbjSurvey('ADMIN')).toBe(true);
        expect(canCreateAbjSurvey('PUSKESMAS')).toBe(true);
        expect(canCreateAbjSurvey('DINKES')).toBe(false);
        expect(canCreateAbjSurvey('RUMAH_SAKIT')).toBe(false);

        expect(canVerifyAbjSurvey('DINKES')).toBe(true);
        expect(canVerifyAbjSurvey('ADMIN')).toBe(true);
        expect(canVerifyAbjSurvey('PUSKESMAS')).toBe(false);
        expect(canVerifyAbjSurvey('RUMAH_SAKIT')).toBe(false);

        // Puskesmas can edit own DRAFT/REJECTED, locked on SUBMITTED/VERIFIED
        expect(
            canManageAbjSurveyRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                surveyInstitutionId: 'pkm-1',
                status: 'DRAFT',
            }),
        ).toBe(true);
        expect(
            canManageAbjSurveyRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                surveyInstitutionId: 'pkm-1',
                status: 'REJECTED',
            }),
        ).toBe(true);
        expect(
            canManageAbjSurveyRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                surveyInstitutionId: 'pkm-1',
                status: 'VERIFIED',
            }),
        ).toBe(false);
        expect(
            canManageAbjSurveyRow({
                actorRole: 'PUSKESMAS',
                actorInstitutionId: 'pkm-1',
                surveyInstitutionId: 'pkm-2',
                status: 'DRAFT',
            }),
        ).toBe(false);
        expect(
            canManageAbjSurveyRow({
                actorRole: 'DINKES',
                actorInstitutionId: 'dinkes-1',
                surveyInstitutionId: 'pkm-1',
                status: 'VERIFIED',
            }),
        ).toBe(false);
        expect(
            canManageAbjSurveyRow({
                actorRole: 'ADMIN',
                actorInstitutionId: null,
                surveyInstitutionId: 'pkm-1',
                status: 'VERIFIED',
            }),
        ).toBe(true);

        const pkmHrefs = NAV.PUSKESMAS.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(pkmHrefs).toContain('/abj');
        expect(pkmHrefs).toContain('/aset');
        expect(pkmHrefs).not.toContain('/abj/verifikasi');

        const dinkesHrefs = NAV.DINKES.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(dinkesHrefs).toContain('/abj');
        expect(dinkesHrefs).not.toContain('/abj/baru');
        expect(dinkesHrefs).not.toContain('/ghpr/baru');

        const adminAbjHrefs = NAV.ADMIN.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(adminAbjHrefs).toContain('/abj');
        expect(adminAbjHrefs).not.toContain('/abj/verifikasi');
        expect(adminAbjHrefs).toContain('/ghpr/stok');
        expect(dinkesHrefs).toContain('/ghpr/stok');
        expect(pkmHrefs).not.toContain('/ghpr/stok');
        const rsAllHrefs = NAV.RUMAH_SAKIT.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(rsAllHrefs).not.toContain('/ghpr/stok');
    });

    it('restricts facility report edit/delete UI visibility to mutable pre-PE statuses', () => {
        expect(
            canManageFacilityReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                reportStatus: 'DRAFT',
            }),
        ).toBe(true);
        expect(
            canManageFacilityReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                reportStatus: 'SUBMITTED',
            }),
        ).toBe(true);
        expect(
            canManageFacilityReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                reportStatus: 'ACCEPTED_BY_PUSKESMAS',
            }),
        ).toBe(false);
        expect(
            canManageFacilityReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-1',
                reportStatus: 'VERIFIED',
            }),
        ).toBe(false);
        expect(
            canManageFacilityReport({
                actorRole: 'RUMAH_SAKIT',
                actorInstitutionId: 'rs-1',
                reportInstitutionId: 'rs-2',
                reportStatus: 'DRAFT',
            }),
        ).toBe(false);
        expect(
            canManageFacilityReport({
                actorRole: 'DINKES',
                actorInstitutionId: 'dk-1',
                reportInstitutionId: 'rs-1',
                reportStatus: 'CLOSED',
            }),
        ).toBe(true);
    });

    it('enforces programScope isolation for PUSKESMAS/RUMAH_SAKIT while keeping ADMIN/DINKES ALL and keeping /pesan accessible', () => {
        expect(needsProgramScope('PUSKESMAS')).toBe(true);
        expect(needsProgramScope('RUMAH_SAKIT')).toBe(true);
        expect(needsProgramScope('DINKES')).toBe(false);
        expect(needsProgramScope('ADMIN')).toBe(false);

        // DINKES & ADMIN always resolve to ALL regardless of stored value
        expect(effectiveProgramScope('ADMIN', 'ZOONOSIS')).toBe('ALL');
        expect(effectiveProgramScope('DINKES', 'ZOONOSIS')).toBe('ALL');
        expect(effectiveProgramScope('DINKES', 'ARBOVIROSIS')).toBe('ALL');
        expect(effectiveProgramScope('PUSKESMAS', 'ZOONOSIS')).toBe('ZOONOSIS');
        expect(effectiveProgramScope('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe(
            'ARBOVIROSIS',
        );

        // Access checks & default home: all roles land on /dasbor
        expect(canAccessDbd('PUSKESMAS', 'ZOONOSIS')).toBe(false);
        expect(canAccessGhpr('PUSKESMAS', 'ZOONOSIS')).toBe(true);
        expect(defaultHomeFor('PUSKESMAS', 'ZOONOSIS')).toBe('/dasbor');

        expect(canAccessDbd('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe(true);
        expect(canAccessGhpr('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe(false);
        expect(defaultHomeFor('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe('/dasbor');

        expect(canAccessDbd('DINKES', 'ZOONOSIS')).toBe(true);
        expect(canAccessGhpr('DINKES', 'ARBOVIROSIS')).toBe(true);
        expect(defaultHomeFor('DINKES', 'ZOONOSIS')).toBe('/dasbor');

        // Nav isolation for GHPR officer (keeps /dasbor, /pesan & /panduan; hides DBD)
        const pkmGhprHrefs = getNavForActor('PUSKESMAS', 'ZOONOSIS').flatMap(
            (g) => g.items.map((i) => i.href),
        );
        expect(pkmGhprHrefs).toContain('/dasbor');
        expect(pkmGhprHrefs).toContain('/ghpr');
        expect(pkmGhprHrefs).toContain('/ghpr/rekap');
        expect(pkmGhprHrefs).toContain('/pesan');
        expect(pkmGhprHrefs).toContain('/panduan');
        expect(pkmGhprHrefs).not.toContain('/laporan');
        expect(pkmGhprHrefs).not.toContain('/pe');
        expect(pkmGhprHrefs).not.toContain('/abj');

        const rsGhprHrefs = getNavForActor('RUMAH_SAKIT', 'ZOONOSIS').flatMap(
            (g) => g.items.map((i) => i.href),
        );
        expect(rsGhprHrefs).toContain('/dasbor');
        expect(rsGhprHrefs).toContain('/ghpr');
        expect(rsGhprHrefs).toContain('/pesan');
        expect(rsGhprHrefs).not.toContain('/laporan/baru');

        // Nav isolation for DBD officer (hides GHPR)
        const pkmDbdHrefs = getNavForActor('PUSKESMAS', 'ARBOVIROSIS').flatMap(
            (g) => g.items.map((i) => i.href),
        );
        expect(pkmDbdHrefs).toContain('/dasbor');
        expect(pkmDbdHrefs).toContain('/laporan');
        expect(pkmDbdHrefs).toContain('/pe');
        expect(pkmDbdHrefs).toContain('/pesan');
        expect(pkmDbdHrefs).not.toContain('/ghpr');
        expect(pkmDbdHrefs).not.toContain('/ghpr/baru');
        expect(pkmDbdHrefs).not.toContain('/ghpr/rekap');
    });

    it('supports all 9 role profiles (Super Admin + Dinkes split + DKPPP) and multi-role union', () => {
        expect(ROLE_PROFILES).toHaveLength(9);
        expect(PERMISSION_MENUS).toHaveLength(17);

        // Legacy DINKES_ADMIN normalizes cleanly to SUPER_ADMIN
        expect(normalizeRoleProfile('DINKES_ADMIN')).toBe('SUPER_ADMIN');
        expect(inferRoleProfile('ADMIN', 'DINKES_ADMIN')).toBe('SUPER_ADMIN');
        expect(inferRoleProfile('ADMIN', null)).toBe('SUPER_ADMIN');
        expect(inferRoleProfile('DINKES', null)).toBe('DINKES');

        // 1. SUPER_ADMIN has all permissions including admin:*
        const superAdminPerms = resolveEffectivePermissions({
            role: 'ADMIN',
            roleProfile: 'SUPER_ADMIN',
        });
        expect(hasPermission(superAdminPerms, 'admin:view')).toBe(true);
        expect(hasPermission(superAdminPerms, 'admin:update')).toBe(true);
        expect(hasPermission(superAdminPerms, 'dbd:view')).toBe(true);
        expect(hasPermission(superAdminPerms, 'ghpr:view')).toBe(true);
        expect(hasPermission(superAdminPerms, 'paghbtb:view')).toBe(true);

        // 2. DINKES has full operational access across DBD/GHPR/PAGHBTB/Stok/Master, without admin:*
        const dinkesPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'DINKES',
        });
        expect(hasPermission(dinkesPerms, 'admin:view')).toBe(false);
        expect(hasPermission(dinkesPerms, 'admin:update')).toBe(false);
        expect(hasPermission(dinkesPerms, 'dbd:update')).toBe(true);
        expect(hasPermission(dinkesPerms, 'ghpr:update')).toBe(true);
        expect(hasPermission(dinkesPerms, 'paghbtb:update')).toBe(true);
        expect(hasPermission(dinkesPerms, 'stok:update')).toBe(true);
        expect(hasPermission(dinkesPerms, 'master:update')).toBe(true);

        // 3. DINKES_LINSEK is strictly read-only (view + export only, no mutations)
        const linsekPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
        });
        expect(hasAnyWritePermission(linsekPerms)).toBe(false);
        expect(hasPermission(linsekPerms, 'dasbor:view')).toBe(true);
        expect(hasPermission(linsekPerms, 'rekap:export')).toBe(true);
        expect(hasPermission(linsekPerms, 'dbd:update')).toBe(false);
        expect(hasPermission(linsekPerms, 'pe:update')).toBe(false);
        expect(hasPermission(linsekPerms, 'ghpr:update')).toBe(false);
        expect(hasPermission(linsekPerms, 'paghbtb:update')).toBe(false);

        // 4. ARBOVIROSIS is a Puskesmas officer: DBD/PE/ABJ/Fogging (incl. create),
        //    excluding GHPR/PAGHBTB/Stok. `/laporan/baru` lives on the list page CTA.
        const arboPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'ARBOVIROSIS',
            programScope: 'ARBOVIROSIS',
        });
        expect(canAccessDbd('PUSKESMAS', 'ARBOVIROSIS', arboPerms)).toBe(true);
        expect(canAccessGhpr('PUSKESMAS', 'ARBOVIROSIS', arboPerms)).toBe(
            false,
        );
        expect(canAccessPaghbtb('PUSKESMAS', 'ARBOVIROSIS', arboPerms)).toBe(
            false,
        );
        expect(hasPermission(arboPerms, 'dbd:create')).toBe(true);
        expect(hasPermission(arboPerms, 'pe:create')).toBe(true);
        expect(hasPermission(arboPerms, 'abj:create')).toBe(true);
        expect(hasPermission(arboPerms, 'pe:update')).toBe(true);
        expect(hasPermission(arboPerms, 'abj:update')).toBe(true);
        expect(hasPermission(arboPerms, 'stok:view')).toBe(false);
        expect(hasPermission(arboPerms, 'notif:view')).toBe(true);
        expect(hasPermission(arboPerms, 'wa:view')).toBe(true);
        const arboNavHrefs = getNavForActor(
            'PUSKESMAS',
            'ARBOVIROSIS',
            arboPerms,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(arboNavHrefs).toContain('/laporan');
        expect(arboNavHrefs).not.toContain('/laporan/baru');
        expect(arboNavHrefs).not.toContain('/ghpr');

        // 5. ZOONOSIS is a Puskesmas officer: GHPR + PAGHBTB + Stok, excluding DBD
        const zooPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'ZOONOSIS',
            programScope: 'ZOONOSIS',
        });
        expect(canAccessGhpr('PUSKESMAS', 'ZOONOSIS', zooPerms)).toBe(true);
        expect(canAccessDbd('PUSKESMAS', 'ZOONOSIS', zooPerms)).toBe(false);
        expect(canAccessPaghbtb('PUSKESMAS', 'ZOONOSIS', zooPerms)).toBe(true);
        expect(hasPermission(zooPerms, 'stok:view')).toBe(true);
        expect(hasPermission(zooPerms, 'dbd:create')).toBe(false);
        expect(hasPermission(zooPerms, 'notif:view')).toBe(true);
        expect(hasPermission(zooPerms, 'wa:view')).toBe(true);

        // 6. PAGHBTB is its own desk: SABU/venomous-animal work only
        const pagPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'PAGHBTB',
            programScope: 'PAGHBTB',
        });
        expect(canAccessPaghbtb('PUSKESMAS', 'PAGHBTB', pagPerms)).toBe(true);
        expect(canAccessGhpr('PUSKESMAS', 'PAGHBTB', pagPerms)).toBe(false);
        expect(canAccessLepto('PUSKESMAS', 'PAGHBTB', pagPerms)).toBe(false);
        expect(canAccessDbd('PUSKESMAS', 'PAGHBTB', pagPerms)).toBe(false);
        expect(hasPermission(pagPerms, 'stok:view')).toBe(true);
        expect(hasPermission(pagPerms, 'ghpr:view')).toBe(false);
        expect(hasPermission(pagPerms, 'lepto:view')).toBe(false);
        expect(hasPermission(pagPerms, 'notif:view')).toBe(true);
        expect(hasPermission(pagPerms, 'wa:view')).toBe(true);
        const pagLegacyNavHrefs = getNavForActor('PUSKESMAS', 'PAGHBTB').flatMap(
            (g) => g.items.map((i) => i.href),
        );
        expect(pagLegacyNavHrefs).toContain('/paghbtb');
        expect(pagLegacyNavHrefs).not.toContain('/ghpr');
        expect(pagLegacyNavHrefs).not.toContain('/lepto');
        expect(pagLegacyNavHrefs).not.toContain('/laporan');

        // 7. Multi-role union combines permissions across selected profiles
        const arboZooPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['ARBOVIROSIS', 'ZOONOSIS'],
            programScope: 'ALL',
        });
        expect(canAccessDbd('PUSKESMAS', 'ALL', arboZooPerms)).toBe(true);
        expect(canAccessGhpr('PUSKESMAS', 'ALL', arboZooPerms)).toBe(true);
        expect(canAccessPaghbtb('PUSKESMAS', 'ALL', arboZooPerms)).toBe(true);
        expect(hasPermission(arboZooPerms, 'pe:update')).toBe(true);
        expect(hasPermission(arboZooPerms, 'stok:update')).toBe(true);
        expect(hasPermission(arboZooPerms, 'admin:view')).toBe(false);

        const zooPagPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfiles: ['ZOONOSIS', 'PAGHBTB'],
            programScope: 'ZOONOSIS',
        });
        expect(canAccessGhpr('PUSKESMAS', 'ZOONOSIS', zooPagPerms)).toBe(true);
        expect(canAccessPaghbtb('PUSKESMAS', 'ZOONOSIS', zooPagPerms)).toBe(
            true,
        );
        expect(canAccessDbd('PUSKESMAS', 'ZOONOSIS', zooPagPerms)).toBe(false);

        const linsekArboPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfiles: ['DINKES_LINSEK', 'ARBOVIROSIS'],
        });
        expect(hasAnyWritePermission(linsekArboPerms)).toBe(true);
        expect(canAccessGhpr('DINKES', 'ALL', linsekArboPerms)).toBe(true);
        expect(hasPermission(linsekArboPerms, 'ghpr:update')).toBe(false);
        expect(hasPermission(linsekArboPerms, 'pe:update')).toBe(true);

        // Base role derivation, conflict guards & labels for multi-role
        expect(deriveBaseRoleFromProfiles(['SUPER_ADMIN', 'DINKES'])).toBe(
            'ADMIN',
        );
        // Arbovirosis & Zoonosis adalah petugas Puskesmas, bukan program Dinkes.
        expect(deriveBaseRoleFromProfiles(['ARBOVIROSIS', 'ZOONOSIS'])).toBe(
            'PUSKESMAS',
        );
        expect(deriveBaseRoleFromProfiles(['ARBOVIROSIS'])).toBe('PUSKESMAS');
        expect(deriveBaseRoleFromProfiles(['ZOONOSIS'])).toBe('PUSKESMAS');
        expect(deriveBaseRoleFromProfiles(['DINKES', 'ARBOVIROSIS'])).toBe(
            'DINKES',
        );
        expect(deriveBaseRoleFromProfiles(['SURVEILANS_RS'])).toBe(
            'RUMAH_SAKIT',
        );
        expect(roleProfilesNeedInstitution(['SURVEILANS_PUSKESMAS'])).toBe(
            true,
        );
        expect(
            roleProfilesNeedInstitution([
                'SURVEILANS_PUSKESMAS',
                'ARBOVIROSIS',
            ]),
        ).toBe(true);
        expect(roleProfilesNeedInstitution(['ARBOVIROSIS'])).toBe(true);
        expect(isPuskesmasArbovirosisProfile(['ARBOVIROSIS'])).toBe(true);
        expect(isPuskesmasArbovirosisProfile(['DINKES', 'ARBOVIROSIS'])).toBe(
            false,
        );
        expect(isPuskesmasArbovirosisProfile(['DINKES'])).toBe(false);
        expect(isPuskesmasArbovirosisProfile(['ZOONOSIS'])).toBe(false);
        expect(isPuskesmasArbovirosisProfile(['SUPER_ADMIN'])).toBe(false);
        expect(
            hasConflictingFacilityRoles([
                'SURVEILANS_RS',
                'SURVEILANS_PUSKESMAS',
            ]),
        ).toBe(true);
        expect(hasConflictingFacilityRoles(['SURVEILANS_RS', 'ZOONOSIS'])).toBe(
            true,
        );
        expect(hasConflictingProgramProfiles(['DINKES', 'ARBOVIROSIS'])).toBe(
            true,
        );
        expect(hasConflictingProgramProfiles(['ARBOVIROSIS', 'ZOONOSIS'])).toBe(
            false,
        );
        expect(inferRoleProfiles('DINKES', null, 'DINKES_ADMIN')).toEqual([
            'SUPER_ADMIN',
        ]);
        expect(formatRoleProfilesLabel(['ARBOVIROSIS', 'ZOONOSIS'])).toBe(
            'Arbovirosis + Zoonosis',
        );
        expect(
            formatRoleProfilesLabel(
                ['SUPER_ADMIN', 'DINKES', 'ZOONOSIS'],
                true,
            ),
        ).toBe('Super Admin +2');

        // 8. Custom checkbox overrides win over role defaults & multi-role union
        const customOverride = resolveEffectivePermissions({
            role: 'RUMAH_SAKIT',
            roleProfiles: ['SURVEILANS_RS', 'ZOONOSIS'],
            customPermissions: ['dbd:view', 'dbd:create', 'paghbtb:view'],
        });
        expect(canAccessDbd('RUMAH_SAKIT', 'ALL', customOverride)).toBe(true);
        expect(canAccessGhpr('RUMAH_SAKIT', 'ALL', customOverride)).toBe(false);
        expect(canAccessPaghbtb('RUMAH_SAKIT', 'ALL', customOverride)).toBe(
            true,
        );

        const navForPaghbtb = getNavForActor(
            'DINKES',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.PAGHBTB,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(navForPaghbtb).toContain('/paghbtb');
        expect(navForPaghbtb).toContain('/ghpr/stok');
        expect(navForPaghbtb).not.toContain('/ghpr');
        expect(navForPaghbtb).not.toContain('/laporan');

        expect(
            deriveProgramScopeFromPermissions('PUSKESMAS', ['dbd:view']),
        ).toBe('ARBOVIROSIS');
        expect(
            deriveProgramScopeFromPermissions('PUSKESMAS', ['paghbtb:view']),
        ).toBe('PAGHBTB');

        // 9. DKPPP (Keswan): city-wide GHPR view + animal monitoring update only (no clinical ghpr:update, DBD, PAGHBTB, or Admin)
        const dkpppPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'DKPPP',
        });
        expect(hasPermission(dkpppPerms, 'ghpr:view')).toBe(true);
        expect(hasPermission(dkpppPerms, 'ghpr:export')).toBe(true);
        expect(hasPermission(dkpppPerms, 'ghpr_hewan:view')).toBe(true);
        expect(hasPermission(dkpppPerms, 'ghpr_hewan:update')).toBe(true);
        expect(hasPermission(dkpppPerms, 'pengumuman:view')).toBe(true);
        expect(hasPermission(dkpppPerms, 'ghpr:create')).toBe(false);
        expect(hasPermission(dkpppPerms, 'ghpr:update')).toBe(false);
        expect(hasPermission(dkpppPerms, 'ghpr:delete')).toBe(false);
        expect(hasPermission(dkpppPerms, 'dbd:view')).toBe(false);
        expect(hasPermission(dkpppPerms, 'paghbtb:view')).toBe(false);
        expect(hasPermission(dkpppPerms, 'stok:view')).toBe(false);
        expect(hasPermission(dkpppPerms, 'rekap:view')).toBe(false);
        expect(hasPermission(dkpppPerms, 'admin:view')).toBe(false);

        // Animal monitoring access: view for DKPPP, Dinkes, Dinkes Linsek, Zoonosis Dinkes, Admin; input for Admin, Dinkes, Zoonosis Dinkes, DKPPP
        expect(
            canViewGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DKPPP'],
                permissions: dkpppPerms,
            }),
        ).toBe(true);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DKPPP'],
                permissions: dkpppPerms,
            }),
        ).toBe(true);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'ADMIN',
                roleProfiles: ['SUPER_ADMIN'],
                permissions: superAdminPerms,
            }),
        ).toBe(true);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'ADMIN',
                roleProfiles: ['SUPER_ADMIN'],
                permissions: superAdminPerms,
            }),
        ).toBe(true);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DINKES'],
                permissions: dinkesPerms,
            }),
        ).toBe(true);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DINKES'],
                permissions: dinkesPerms,
            }),
        ).toBe(true);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DINKES_LINSEK'],
                permissions: DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK,
            }),
        ).toBe(true);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'DINKES',
                roleProfiles: ['DINKES_LINSEK'],
                permissions: DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK,
            }),
        ).toBe(false);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.SURVEILANS_PUSKESMAS,
            }),
        ).toBe(false);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'PUSKESMAS',
                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.SURVEILANS_PUSKESMAS,
            }),
        ).toBe(false);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'PUSKESMAS',
                roleProfiles: ['ZOONOSIS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.ZOONOSIS,
            }),
        ).toBe(false);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'PUSKESMAS',
                roleProfiles: ['ZOONOSIS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.ZOONOSIS,
            }),
        ).toBe(false);
        expect(
            canViewGhprAnimalMonitoring({
                role: 'RUMAH_SAKIT',
                roleProfiles: ['SURVEILANS_RS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.SURVEILANS_RS,
            }),
        ).toBe(false);
        expect(
            canInputGhprAnimalMonitoring({
                role: 'RUMAH_SAKIT',
                roleProfiles: ['SURVEILANS_RS'],
                permissions: DEFAULT_ROLE_PERMISSIONS.SURVEILANS_RS,
            }),
        ).toBe(false);
    });
});

describe('Leptospirosis RBAC, permissions and navigation gating', () => {
    it('grants ZOONOSIS full Lepto CRUD and exposes all Lepto nav items', () => {
        const perms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'ZOONOSIS',
            roleProfiles: ['ZOONOSIS'],
            programScope: 'ZOONOSIS',
        });
        for (const key of [
            'lepto:view',
            'lepto:create',
            'lepto:update',
            'lepto:delete',
            'lepto:export',
        ] as const) {
            expect(hasPermission(perms, key)).toBe(true);
        }
        expect(canAccessLepto('PUSKESMAS', 'ZOONOSIS', perms)).toBe(true);

        const navHrefs = getNavForActor('PUSKESMAS', 'ZOONOSIS', perms).flatMap(
            (g) => g.items.map((i) => i.href),
        );
        expect(navHrefs).toContain('/lepto');
        expect(navHrefs).not.toContain('/lepto/baru');
        expect(navHrefs).toContain('/lepto/pe');
        expect(navHrefs).toContain('/lepto/pemantauan');
        expect(navHrefs).toContain('/lepto/rekap');
    });

    it('grants SURVEILANS_PUSKESMAS and SURVEILANS_RS full Lepto CRUD by default (GHPR pattern)', () => {
        for (const profile of [
            'SURVEILANS_PUSKESMAS',
            'SURVEILANS_RS',
        ] as const) {
            const perms = DEFAULT_ROLE_PERMISSIONS[profile];
            for (const key of [
                'lepto:view',
                'lepto:create',
                'lepto:update',
                'lepto:delete',
                'lepto:export',
            ] as const) {
                expect(hasPermission(perms, key)).toBe(true);
            }
            const role =
                profile === 'SURVEILANS_RS' ? 'RUMAH_SAKIT' : 'PUSKESMAS';
            expect(canAccessLepto(role, 'ALL', perms)).toBe(true);
        }

        const rsNav = getNavForActor(
            'RUMAH_SAKIT',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.SURVEILANS_RS,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(rsNav).toContain('/lepto');
        expect(rsNav).not.toContain('/lepto/baru');
        expect(rsNav).toContain('/lepto/rekap');
        // RS does not have the weekly monitoring or PE menu entry
        expect(rsNav).not.toContain('/lepto/pe');
        expect(rsNav).not.toContain('/lepto/pemantauan');

        const pkmNav = getNavForActor(
            'PUSKESMAS',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.SURVEILANS_PUSKESMAS,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(pkmNav).toContain('/lepto/pe');
        expect(pkmNav).toContain('/lepto/pemantauan');

        const dinkesNav = getNavForActor(
            'DINKES',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.DINKES,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(dinkesNav).toContain('/lepto/pe');

        const adminNav = getNavForActor(
            'ADMIN',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(adminNav).toContain('/lepto/pe');

        const arboNav = getNavForActor(
            'PUSKESMAS',
            'ARBOVIROSIS',
            DEFAULT_ROLE_PERMISSIONS.ARBOVIROSIS,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(arboNav).not.toContain('/lepto/pe');
    });

    it('DINKES_LINSEK is read-only for Lepto (view + export only) and never sees input menus', () => {
        const perms = DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK;
        expect(hasPermission(perms, 'lepto:view')).toBe(true);
        expect(hasPermission(perms, 'lepto:export')).toBe(true);
        expect(hasPermission(perms, 'lepto:create')).toBe(false);
        expect(hasPermission(perms, 'lepto:update')).toBe(false);
        expect(hasPermission(perms, 'lepto:delete')).toBe(false);
        expect(canAccessLepto('DINKES', 'ALL', perms)).toBe(true);

        const navHrefs = getNavForActor('DINKES', 'ALL', perms).flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(navHrefs).toContain('/lepto');
        expect(navHrefs).toContain('/lepto/pemantauan');
        expect(navHrefs).toContain('/lepto/rekap');
        expect(navHrefs).not.toContain('/lepto/baru');
    });

    it('DINKES default permissions include full Lepto workflow access', () => {
        for (const key of [
            'lepto:view',
            'lepto:create',
            'lepto:update',
            'lepto:delete',
            'lepto:export',
        ] as const) {
            expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.DINKES, key)).toBe(
                true,
            );
        }
    });

    it('custom lepto-only permissions gate nav items independently', () => {
        const viewOnly = getNavForActor('DINKES', 'ALL', [
            'lepto:view',
        ]).flatMap((g) => g.items.map((i) => i.href));
        expect(viewOnly).toContain('/lepto');
        // /lepto/rekap requires lepto:view + rekap:view, /lepto/baru needs lepto:create
        expect(viewOnly).not.toContain('/lepto/rekap');
        expect(viewOnly).not.toContain('/lepto/baru');
        // /lepto/pemantauan requires lepto:view
        expect(viewOnly).toContain('/lepto/pemantauan');

        const withRekap = getNavForActor('DINKES', 'ALL', [
            'lepto:view',
            'rekap:view',
        ]).flatMap((g) => g.items.map((i) => i.href));
        expect(withRekap).toContain('/lepto/rekap');

        const createOnly = getNavForActor('PUSKESMAS', 'ZOONOSIS', [
            'lepto:view',
            'lepto:create',
        ]).flatMap((g) => g.items.map((i) => i.href));
        expect(createOnly).not.toContain('/lepto/baru');
        expect(createOnly).not.toContain('/lepto/rekap');
    });

    it('highlights /lepto/pe (not /lepto) when editing a case PE form', () => {
        const allHrefs = [
            '/lepto',
            '/lepto/pe',
            '/lepto/pemantauan',
            '/lepto/rekap',
        ];
        const pePath = '/lepto/df3cfec4-8afe-43c4-8258-41214bb81562/pe';
        expect(isNavActive(pePath, '/lepto/pe', allHrefs)).toBe(true);
        expect(isNavActive(pePath, '/lepto', allHrefs)).toBe(false);
        expect(
            isNavActive(
                '/lepto/df3cfec4-8afe-43c4-8258-41214bb81562',
                '/lepto',
                allHrefs,
            ),
        ).toBe(true);
        expect(
            isNavActive(
                '/lepto/df3cfec4-8afe-43c4-8258-41214bb81562',
                '/lepto/pe',
                allHrefs,
            ),
        ).toBe(false);
    });

    it('defaultHomeFor falls back to /lepto for lepto-only users', () => {
        expect(defaultHomeFor('DINKES', 'ALL', ['lepto:view'])).toBe('/lepto');
        expect(
            defaultHomeFor('PUSKESMAS', 'ZOONOSIS', [
                'lepto:view',
                'lepto:export',
            ]),
        ).toBe('/lepto');
    });

    it('lepto dashboard access requires lepto:view when permissions are supplied', () => {
        expect(canAccessLepto('ADMIN', 'ALL', ['ghpr:view'])).toBe(false);
        expect(
            canAccessLepto('ADMIN', 'ALL', ['ghpr:view', 'lepto:view']),
        ).toBe(true);
        expect(canAccessLepto('ADMIN', 'ALL')).toBe(true);
        expect(canAccessLepto('PUSKESMAS', 'ZOONOSIS')).toBe(true);
        expect(canAccessLepto('PUSKESMAS', 'ARBOVIROSIS')).toBe(false);
        expect(canAccessLepto('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe(false);
        expect(
            deriveProgramScopeFromPermissions('PUSKESMAS', ['lepto:view']),
        ).toBe('ZOONOSIS');
    });

    it('keeps countActiveMenus accurate with per-module notif/wa keys and fixes defaultHomeForPermissions', () => {
        expect(PERMISSION_MENUS).toHaveLength(17);
        expect(countActiveMenus(DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN)).toBe(17);
        expect(hasAnyWritePermission(DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK)).toBe(
            false,
        );

        const arboPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            programScope: 'ARBOVIROSIS',
        });
        expect(hasPermission(arboPerms, 'notif_dbd:view')).toBe(true);
        expect(hasPermission(arboPerms, 'wa_dbd:view')).toBe(true);
        expect(hasPermission(arboPerms, 'notif_ghpr:view')).toBe(false);
        expect(hasPermission(arboPerms, 'wa_paghbtb:view')).toBe(false);
        expect(hasPermission(arboPerms, 'notif_lepto:view')).toBe(false);

        const zooPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'SURVEILANS_PUSKESMAS',
            programScope: 'ZOONOSIS',
        });
        expect(hasPermission(zooPerms, 'notif_ghpr:view')).toBe(true);
        expect(hasPermission(zooPerms, 'wa_lepto:view')).toBe(true);
        expect(hasPermission(zooPerms, 'notif_dbd:view')).toBe(false);
        expect(hasPermission(zooPerms, 'wa_paghbtb:view')).toBe(false);

        const pagPerms = resolveEffectivePermissions({
            role: 'PUSKESMAS',
            roleProfile: 'PAGHBTB',
            programScope: 'PAGHBTB',
        });
        expect(hasPermission(pagPerms, 'notif_paghbtb:view')).toBe(true);
        expect(hasPermission(pagPerms, 'wa_paghbtb:view')).toBe(true);
        expect(hasPermission(pagPerms, 'notif_ghpr:view')).toBe(false);

        expect(defaultHomeForPermissions('PUSKESMAS', 'PAGHBTB')).toBe(
            '/dasbor',
        );
        expect(
            defaultHomeForPermissions('DINKES', 'ALL', ['lepto:view']),
        ).toBe('/lepto');
        expect(
            defaultHomeForPermissions('DINKES', 'ALL', ['dasbor:view']),
        ).toBe('/dasbor');
    });
});
