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
import { NAV } from '../nav';

const ALL_TRANSITIONS: Transition[] = [
    'ACCEPT',
    'START_PE',
    'REJECT',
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
});
