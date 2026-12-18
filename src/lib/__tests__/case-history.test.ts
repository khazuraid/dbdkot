import { describe, expect, it } from 'vitest';
import {
    buildDbdHandlingHistory,
    buildPaghbtbHandlingHistory,
    formatDbdAuditEntry,
    formatPaghbtbAuditEntry,
} from '../domain/case-history';

describe('case handling history formatters & builders', () => {
    it('formats DBD audit events (CREATE, transitions, PE, fogging) in clear Indonesian', () => {
        const created = formatDbdAuditEntry({
            action: 'CREATE',
            entityType: 'REPORT_RS',
            changes: {
                reportNumber: { from: null, to: 'DBD-2026-0001' },
                status: { from: null, to: 'ASSIGNED' },
            },
        });
        expect(created.badge).toBe('Laporan Baru');
        expect(created.description).toContain('DBD-2026-0001');
        expect(created.description).toContain('Menunggu respon Puskesmas');

        const verified = formatDbdAuditEntry({
            action: 'VERIFY',
            entityType: 'REPORT_RS',
            changes: {
                status: { from: 'PE_COMPLETED', to: 'VERIFIED' },
                note: { from: null, to: 'Sudah sesuai hasil PE' },
            },
        });
        expect(verified.badge).toBe('Verifikasi');
        expect(verified.tone).toBe('good');
        expect(verified.description).toContain('Sudah sesuai hasil PE');

        const peCreated = formatDbdAuditEntry({
            action: 'CREATE',
            entityType: 'REPORT_PE',
            changes: {
                abj: { from: null, to: 88.5 },
                foggingRecommended: { from: null, to: true },
            },
        });
        expect(peCreated.badge).toBe('PE Dicatat');
        expect(peCreated.description).toContain('ABJ 88.5%');
        expect(peCreated.description).toContain('Rekomendasi fogging');

        const fogging = formatDbdAuditEntry({
            action: 'UPDATE',
            entityType: 'REPORT_RS',
            changes: {
                foggingCycle: { from: null, to: 1 },
                status: { from: 'FOGGING_REQUIRED', to: 'SIKLUS_1_DONE' },
            },
        });
        expect(fogging.badge).toBe('Fogging');
        expect(fogging.description).toContain('ke-1');
    });

    it('filters READ_PII, merges entityHistory and auditLogs newest-first, and builds fallback timeline for legacy DBD cases', () => {
        const t1 = new Date('2026-12-10T08:00:00Z');
        const t2 = new Date('2026-12-11T09:00:00Z');
        const t3 = new Date('2026-12-12T10:00:00Z');

        const merged = buildDbdHandlingHistory({
            auditRows: [
                {
                    id: 'a-read',
                    action: 'READ_PII',
                    entityType: 'REPORT_RS',
                    actorName: 'Admin',
                    actorRole: 'ADMIN',
                    changes: null,
                    createdAt: t3,
                },
                {
                    id: 'a-create',
                    action: 'CREATE',
                    entityType: 'REPORT_RS',
                    actorName: 'RS Gunung Jati',
                    actorRole: 'RUMAH_SAKIT',
                    changes: {
                        reportNumber: { from: null, to: 'DBD-2026-0099' },
                        status: { from: null, to: 'ASSIGNED' },
                    },
                    createdAt: t1,
                },
            ],
            entityHistoryRows: [
                {
                    id: 'e-pe',
                    eventType: 'UPDATE',
                    description: 'PE lapangan dilaksanakan oleh Puskesmas Kesambi.',
                    actorName: 'Petugas PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    createdAt: t2,
                },
            ],
        });

        expect(merged).toHaveLength(2);
        expect(merged[0].id).toBe('eh-e-pe');
        expect(merged[1].id).toBe('al-a-create');

        const fallbackOnly = buildDbdHandlingHistory({
            auditRows: [
                {
                    id: 'only-read',
                    action: 'READ_PII',
                    entityType: 'REPORT_RS',
                    actorName: 'Viewer',
                    actorRole: 'DINKES',
                    changes: null,
                    createdAt: t2,
                },
            ],
            fallback: {
                reportNumber: 'DBD-LEGACY-01',
                createdAt: t1,
                acceptedAt: t2,
                peDate: t3,
            },
        });

        expect(fallbackOnly).toHaveLength(3);
        expect(fallbackOnly[0].badge).toBe('PE Dicatat');
        expect(fallbackOnly[1].badge).toBe('Penugasan');
        expect(fallbackOnly[2].badge).toBe('Laporan Baru');
    });

    it('formats PAGHBTB audit events and excludes READ_PII', () => {
        const sabu = formatPaghbtbAuditEntry({
            action: 'UPDATE',
            changes: {
                antivenomGiven: { from: false, to: true },
                patientOutcome: { from: 'MASIH_DIRAWAT', to: 'SEMBUH' },
            },
        });
        expect(sabu.badge).toBe('Klinis / SABU');
        expect(sabu.description).toContain('Sembuh');

        const items = buildPaghbtbHandlingHistory({
            auditRows: [
                {
                    id: 'p-read',
                    action: 'READ_PII',
                    actorName: 'Viewer',
                    actorRole: 'DINKES',
                    changes: null,
                    createdAt: new Date('2026-12-12T10:00:00Z'),
                },
                {
                    id: 'p-acc',
                    action: 'UPDATE',
                    actorName: 'PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    changes: {
                        status: { from: 'ASSIGNED', to: 'ACCEPTED' },
                    },
                    createdAt: new Date('2026-12-11T08:00:00Z'),
                },
            ],
        });

        expect(items).toHaveLength(1);
        expect(items[0].badge).toBe('Diterima');
        expect(items[0].actorName).toBe('PKM Kesambi');
    });
});
