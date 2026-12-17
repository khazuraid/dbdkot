import { describe, expect, it } from 'vitest';
import {
    ALLOWED_TRANSITIONS,
    canManageFacilityReport,
    canManagePeRow,
    canRoleTransition,
    canRoleWriteAssets,
    needActionStatusesFor,
    type Transition,
} from '../domain/report-labels';
import {
    canAccessAbjModule,
    canCreateAbjSurvey,
    canManageAbjSurveyRow,
    canVerifyAbjSurvey,
} from '../domain/abj-labels';
import { getNavForActor, NAV } from '../nav';
import {
    canAccessDbd,
    canAccessGhpr,
    canAccessPaghbtb,
    defaultHomeFor,
    effectiveProgramScope,
    needsProgramScope,
} from '../roles';
import {
    DEFAULT_ROLE_PERMISSIONS,
    deriveProgramScopeFromPermissions,
    hasAnyWritePermission,
    hasPermission,
    inferRoleProfile,
    PERMISSION_MENUS,
    resolveEffectivePermissions,
    ROLE_PROFILES,
} from '../permissions';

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
        for (const role of ['ADMIN', 'DINKES', 'PUSKESMAS', 'RUMAH_SAKIT'] as const) {
            const hrefs = NAV[role].flatMap((g) => g.items.map((i) => i.href));
            expect(new Set(hrefs).size).toBe(hrefs.length);
            expect(hrefs).toContain('/ghpr');
            expect(hrefs).toContain('/ghpr/rekap');
            expect(hrefs).not.toContain('/ghpr/baru');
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
            '/laporan/baru',
            '/laporan/analitik',
            '/pe',
            '/abj',
            '/aset',
            '/ghpr',
            '/ghpr/rekap',
            '/pesan',
            '/admin/koreksi-wilayah',
        ]) {
            expect(adminHrefs).toContain(requiredHref);
        }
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

        const pkmHrefs = NAV.PUSKESMAS.flatMap((g) => g.items.map((i) => i.href));
        expect(pkmHrefs).toContain('/abj');
        expect(pkmHrefs).toContain('/aset');
        expect(pkmHrefs).not.toContain('/abj/verifikasi');

        const dinkesHrefs = NAV.DINKES.flatMap((g) => g.items.map((i) => i.href));
        expect(dinkesHrefs).toContain('/abj');
        expect(dinkesHrefs).not.toContain('/abj/baru');
        expect(dinkesHrefs).not.toContain('/ghpr/baru');

        const adminAbjHrefs = NAV.ADMIN.flatMap((g) => g.items.map((i) => i.href));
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
        expect(effectiveProgramScope('ADMIN', 'GHPR')).toBe('ALL');
        expect(effectiveProgramScope('DINKES', 'GHPR')).toBe('ALL');
        expect(effectiveProgramScope('DINKES', 'DBD')).toBe('ALL');
        expect(effectiveProgramScope('PUSKESMAS', 'GHPR')).toBe('GHPR');
        expect(effectiveProgramScope('RUMAH_SAKIT', 'DBD')).toBe('DBD');

        // Access checks & default home
        expect(canAccessDbd('PUSKESMAS', 'GHPR')).toBe(false);
        expect(canAccessGhpr('PUSKESMAS', 'GHPR')).toBe(true);
        expect(defaultHomeFor('PUSKESMAS', 'GHPR')).toBe('/ghpr');

        expect(canAccessDbd('RUMAH_SAKIT', 'DBD')).toBe(true);
        expect(canAccessGhpr('RUMAH_SAKIT', 'DBD')).toBe(false);
        expect(defaultHomeFor('RUMAH_SAKIT', 'DBD')).toBe('/dasbor');

        expect(canAccessDbd('DINKES', 'GHPR')).toBe(true);
        expect(canAccessGhpr('DINKES', 'DBD')).toBe(true);
        expect(defaultHomeFor('DINKES', 'GHPR')).toBe('/dasbor');

        // Nav isolation for GHPR officer (keeps /pesan & /panduan, hides /dasbor & DBD)
        const pkmGhprHrefs = getNavForActor('PUSKESMAS', 'GHPR').flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(pkmGhprHrefs).toContain('/ghpr');
        expect(pkmGhprHrefs).toContain('/ghpr/rekap');
        expect(pkmGhprHrefs).toContain('/pesan');
        expect(pkmGhprHrefs).toContain('/panduan');
        expect(pkmGhprHrefs).not.toContain('/dasbor');
        expect(pkmGhprHrefs).not.toContain('/laporan');
        expect(pkmGhprHrefs).not.toContain('/pe');
        expect(pkmGhprHrefs).not.toContain('/abj');

        const rsGhprHrefs = getNavForActor('RUMAH_SAKIT', 'GHPR').flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(rsGhprHrefs).toContain('/ghpr');
        expect(rsGhprHrefs).toContain('/pesan');
        expect(rsGhprHrefs).not.toContain('/dasbor');
        expect(rsGhprHrefs).not.toContain('/laporan/baru');

        // Nav isolation for DBD officer (hides GHPR)
        const pkmDbdHrefs = getNavForActor('PUSKESMAS', 'DBD').flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(pkmDbdHrefs).toContain('/dasbor');
        expect(pkmDbdHrefs).toContain('/laporan');
        expect(pkmDbdHrefs).toContain('/pe');
        expect(pkmDbdHrefs).toContain('/pesan');
        expect(pkmDbdHrefs).not.toContain('/ghpr');
        expect(pkmDbdHrefs).not.toContain('/ghpr/baru');
        expect(pkmDbdHrefs).not.toContain('/ghpr/rekap');
    });

    it('supports all 7 role profiles with checkbox permission matrix & custom overrides', () => {
        expect(ROLE_PROFILES).toHaveLength(7);
        expect(PERMISSION_MENUS).toHaveLength(13);

        // 1. DINKES_ADMIN has all permissions including admin:*
        const adminPerms = resolveEffectivePermissions({
            role: 'ADMIN',
            roleProfile: 'DINKES_ADMIN',
        });
        expect(hasPermission(adminPerms, 'admin:view')).toBe(true);
        expect(hasPermission(adminPerms, 'admin:update')).toBe(true);
        expect(hasPermission(adminPerms, 'dbd:view')).toBe(true);
        expect(hasPermission(adminPerms, 'ghpr:view')).toBe(true);
        expect(hasPermission(adminPerms, 'paghbtb:view')).toBe(true);

        // 2. DINKES_LINSEK is strictly read-only (view + export only, no mutations)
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

        // 3. ARBOVIROSIS covers DBD/PE/ABJ/Fogging and excludes GHPR/PAGHBTB/Stok
        const arboPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'ARBOVIROSIS',
        });
        expect(canAccessDbd('DINKES', 'ALL', arboPerms)).toBe(true);
        expect(canAccessGhpr('DINKES', 'ALL', arboPerms)).toBe(false);
        expect(canAccessPaghbtb('DINKES', 'ALL', arboPerms)).toBe(false);
        expect(hasPermission(arboPerms, 'pe:update')).toBe(true);
        expect(hasPermission(arboPerms, 'abj:update')).toBe(true);
        expect(hasPermission(arboPerms, 'stok:view')).toBe(false);

        // 4. ZOONOSIS covers GHPR + Stok and excludes DBD & PAGHBTB
        const zooPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'ZOONOSIS',
        });
        expect(canAccessGhpr('DINKES', 'ALL', zooPerms)).toBe(true);
        expect(canAccessDbd('DINKES', 'ALL', zooPerms)).toBe(false);
        expect(canAccessPaghbtb('DINKES', 'ALL', zooPerms)).toBe(false);
        expect(hasPermission(zooPerms, 'stok:view')).toBe(true);

        // 5. PAGHBTB covers PAGHBTB + Stok and is decoupled from GHPR & DBD
        const pagPerms = resolveEffectivePermissions({
            role: 'DINKES',
            roleProfile: 'PAGHBTB',
        });
        expect(canAccessPaghbtb('DINKES', 'ALL', pagPerms)).toBe(true);
        expect(canAccessGhpr('DINKES', 'ALL', pagPerms)).toBe(false);
        expect(canAccessDbd('DINKES', 'ALL', pagPerms)).toBe(false);
        expect(hasPermission(pagPerms, 'stok:view')).toBe(true);

        // 6. Custom checkbox overrides win over role defaults
        const customOverride = resolveEffectivePermissions({
            role: 'RUMAH_SAKIT',
            roleProfile: 'SURVEILANS_RS',
            customPermissions: ['dbd:view', 'dbd:create', 'paghbtb:view'],
        });
        expect(canAccessDbd('RUMAH_SAKIT', 'ALL', customOverride)).toBe(true);
        expect(canAccessGhpr('RUMAH_SAKIT', 'ALL', customOverride)).toBe(false);
        expect(canAccessPaghbtb('RUMAH_SAKIT', 'ALL', customOverride)).toBe(true);

        const navForPaghbtb = getNavForActor(
            'DINKES',
            'ALL',
            DEFAULT_ROLE_PERMISSIONS.PAGHBTB,
        ).flatMap((g) => g.items.map((i) => i.href));
        expect(navForPaghbtb).toContain('/paghbtb');
        expect(navForPaghbtb).toContain('/ghpr/stok');
        expect(navForPaghbtb).not.toContain('/ghpr');
        expect(navForPaghbtb).not.toContain('/laporan');

        expect(deriveProgramScopeFromPermissions('PUSKESMAS', ['dbd:view'])).toBe('DBD');
        expect(deriveProgramScopeFromPermissions('PUSKESMAS', ['paghbtb:view'])).toBe('GHPR');
        expect(inferRoleProfile('ADMIN', null)).toBe('DINKES_ADMIN');
    });
});
