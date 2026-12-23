import { describe, expect, it } from 'vitest';
import {
    buildDbdHandlingHistory,
    buildGhprHandlingHistory,
    buildLeptoHandlingHistory,
    buildPaghbtbHandlingHistory,
    formatDbdAuditEntry,
    formatGhprAuditEntry,
    formatLeptoAuditEntry,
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

    it('merges Lepto entityHistory and auditLogs, deduplicates same-second actor writes, and skips READ_PII', () => {
        const t1 = new Date('2026-12-10T08:00:00Z');
        const t2 = new Date('2026-12-11T09:00:00Z');
        const t3 = new Date('2026-12-12T10:00:00Z');

        const verified = formatLeptoAuditEntry({
            action: 'VERIFY',
            changes: {
                status: { from: 'FOLLOW_UP_COMPLETED', to: 'VERIFIED' },
                notes: { from: null, to: 'Lengkap dan sesuai' },
            },
        });
        expect(verified.badge).toBe('Terverifikasi');
        expect(verified.description).toContain('Lengkap dan sesuai');

        const items = buildLeptoHandlingHistory({
            entityHistoryRows: [
                {
                    id: 'eh-1',
                    eventType: 'CORRECTION',
                    description: 'Revisi domisili luar wilayah ke Kab. Cirebon.',
                    actorName: 'PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    createdAt: t2,
                },
            ],
            auditRows: [
                {
                    id: 'al-read',
                    action: 'READ_PII',
                    actorName: 'Admin',
                    actorRole: 'ADMIN',
                    changes: null,
                    createdAt: t3,
                },
                {
                    id: 'al-dup',
                    action: 'UPDATE',
                    actorName: 'PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    changes: {
                        status: { from: 'ASSIGNED', to: 'PUSKESMAS_REJECTED' },
                    },
                    createdAt: t2,
                },
                {
                    id: 'al-create',
                    action: 'CREATE',
                    actorName: 'RS Gunung Jati',
                    actorRole: 'RUMAH_SAKIT',
                    changes: {
                        reportNumber: { from: null, to: 'LEP-2026-0001' },
                        status: { from: null, to: 'ASSIGNED' },
                    },
                    createdAt: t1,
                },
            ],
        });

        expect(items).toHaveLength(2);
        expect(items[0].id).toBe('eh-eh-1');
        expect(items[0].badge).toBe('Koreksi Wilayah');
        expect(items[1].id).toBe('al-al-create');

        const fallback = buildLeptoHandlingHistory({
            auditRows: [],
            fallback: {
                reportNumber: 'LEP-LEGACY-01',
                createdAt: t1,
                acceptedAt: t2,
                peDate: t3,
            },
        });
        expect(fallback).toHaveLength(3);
        expect(fallback[0].badge).toBe('PE Dicatat');
        expect(fallback[1].badge).toBe('Diterima');
        expect(fallback[2].badge).toBe('Laporan Baru');
    });

    it('formats GHPR audit entries, merges entityHistory and auditLogs, deduplicates same-second actor writes, skips READ_PII, and builds fallback timeline', () => {
        const t1 = new Date('2026-12-10T08:00:00Z');
        const t2 = new Date('2026-12-11T09:00:00Z');
        const t3 = new Date('2026-12-12T10:00:00Z');
        const t4 = new Date('2026-12-13T11:00:00Z');

        const created = formatGhprAuditEntry({
            action: 'CREATE',
            changes: {
                reportNumber: { from: null, to: 'GHPR-2026-0001' },
                status: { from: null, to: 'ASSIGNED' },
            },
        });
        expect(created.badge).toBe('Laporan Baru');
        expect(created.description).toContain('GHPR-2026-0001');

        const verified = formatGhprAuditEntry({
            action: 'VERIFY',
            changes: {
                status: { from: 'FOLLOW_UP_COMPLETED', to: 'VERIFIED' },
                notes: { from: null, to: 'Berkas lengkap' },
            },
        });
        expect(verified.badge).toBe('Terverifikasi');
        expect(verified.tone).toBe('good');
        expect(verified.description).toContain('Berkas lengkap');

        const obs = formatGhprAuditEntry({
            action: 'UPDATE',
            changes: {
                observationResult: { from: 'OBSERVING', to: 'HEALTHY_14D' },
                labSpecimenResult: { from: 'PENDING', to: 'NEGATIVE' },
            },
        });
        expect(obs.badge).toBe('Pemantauan HPR');
        expect(obs.description).toContain('NEGATIVE');

        const rc = formatGhprAuditEntry({
            action: 'UPDATE',
            changes: {
                rabiesCenterInstitutionId: { from: null, to: 'inst-rc-1' },
            },
        });
        expect(rc.badge).toBe('Rujukan RC');

        const merged = buildGhprHandlingHistory({
            entityHistoryRows: [
                {
                    id: 'gh-eh-1',
                    eventType: 'FINDINGS_RECORDED',
                    description: 'Dosis H-0 VAR dicatat di Rabies Center.',
                    actorName: 'PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    createdAt: t2,
                },
            ],
            auditRows: [
                {
                    id: 'gh-al-read',
                    action: 'READ_PII',
                    actorName: 'Admin',
                    actorRole: 'ADMIN',
                    changes: null,
                    createdAt: t3,
                },
                {
                    id: 'gh-al-dup',
                    action: 'UPDATE',
                    actorName: 'PKM Kesambi',
                    actorRole: 'PUSKESMAS',
                    changes: {
                        varGiven: { from: false, to: true },
                    },
                    createdAt: t2,
                },
                {
                    id: 'gh-al-create',
                    action: 'CREATE',
                    actorName: 'RS Gunung Jati',
                    actorRole: 'RUMAH_SAKIT',
                    changes: {
                        reportNumber: { from: null, to: 'GHPR-2026-0001' },
                        status: { from: null, to: 'ASSIGNED' },
                    },
                    createdAt: t1,
                },
            ],
        });

        expect(merged).toHaveLength(2);
        expect(merged[0].id).toBe('eh-gh-eh-1');
        expect(merged[0].badge).toBe('Tindak Lanjut');
        expect(merged[1].id).toBe('al-gh-al-create');

        const fallback = buildGhprHandlingHistory({
            auditRows: [],
            fallback: {
                reportNumber: 'GHPR-LEGACY-01',
                createdAt: t1,
                acceptedAt: t2,
                animalMonitoringCompletedAt: t3,
                verifiedAt: t4,
            },
        });
        expect(fallback).toHaveLength(4);
        expect(fallback[0].badge).toBe('Terverifikasi');
        expect(fallback[1].badge).toBe('Pemantauan HPR');
        expect(fallback[2].badge).toBe('Diterima');
        expect(fallback[3].badge).toBe('Laporan Baru');
    });
});
