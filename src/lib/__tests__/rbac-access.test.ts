import { describe, expect, it } from 'vitest';
import {
    ALLOWED_TRANSITIONS,
    canManagePeRow,
    canRoleTransition,
    canRoleWriteAssets,
    needActionStatusesFor,
    type Transition,
} from '../domain/report-labels';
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

    it('exposes full operational navigation for ADMIN and isolates non-admin menus', () => {
        const adminHrefs = NAV.ADMIN.flatMap((g) => g.items.map((i) => i.href));
        for (const requiredHref of [
            '/laporan/baru',
            '/laporan/perlu-action',
            '/laporan/analitik',
            '/pe/analitik',
            '/notifikasi',
            '/pesan',
            '/admin/koreksi-wilayah',
        ]) {
            expect(adminHrefs).toContain(requiredHref);
        }
        // Unified menu: Lintas Wilayah and Koreksi Wilayah are merged into a single nav entry
        expect(
            adminHrefs.filter((h) => h === '/admin/koreksi-wilayah'),
        ).toHaveLength(1);
        expect(adminHrefs).not.toContain('/laporan/lintas-wilayah');

        const rsHrefs = NAV.RUMAH_SAKIT.flatMap((g) =>
            g.items.map((i) => i.href),
        );
        expect(rsHrefs.some((h) => h.startsWith('/admin'))).toBe(false);
        expect(rsHrefs.some((h) => h === '/pe' || h.startsWith('/pe/'))).toBe(
            false,
        );
    });
});
