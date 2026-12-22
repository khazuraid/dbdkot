import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../session';

const mocks = vi.hoisted(() => ({
    ensureDatabaseSchema: vi.fn().mockResolvedValue(undefined),
    audit: vi.fn().mockResolvedValue(undefined),
    attachmentFileExists: vi.fn().mockResolvedValue(false),
    getGhprReportDetail: vi.fn(),
    getPaghbtbReportDetail: vi.fn(),
    getLeptoReportDetail: vi.fn(),
    getReport: vi.fn(),
    peDetail: vi.fn(),
    selectQueue: [] as unknown[],
    deletedIds: [] as string[],
}));

function makeDb() {
    const select = () => {
        const next = mocks.selectQueue.shift() ?? [];
        const chain: Record<string, unknown> = {};
        chain.from = () => chain;
        chain.leftJoin = () => chain;
        chain.where = () => chain;
        chain.orderBy = () => chain;
        chain.limit = () => Promise.resolve(next);
        chain.then = (resolve: (v: unknown) => unknown) =>
            Promise.resolve(next).then(resolve);
        return chain;
    };
    const del = () => ({
        where: () => {
            mocks.deletedIds.push('deleted');
            return Promise.resolve(undefined);
        },
    });
    return {
        select,
        delete: del,
    };
}

vi.mock('@/db', () => ({
    getDb: () => makeDb(),
}));
vi.mock('@/db/ensure-schema', () => ({
    ensureDatabaseSchema: mocks.ensureDatabaseSchema,
}));
vi.mock('@/lib/audit', () => ({
    audit: mocks.audit,
}));
vi.mock('@/lib/attachments', async () => {
    const actual =
        await vi.importActual<typeof import('@/lib/attachments')>(
            '@/lib/attachments',
        );
    return {
        ...actual,
        attachmentFileExists: mocks.attachmentFileExists,
    };
});
vi.mock('../domain/ghpr', () => ({
    getGhprReportDetail: mocks.getGhprReportDetail,
}));
vi.mock('../domain/paghbtb', () => ({
    getPaghbtbReportDetail: mocks.getPaghbtbReportDetail,
}));
vi.mock('../domain/lepto', () => ({
    getLeptoReportDetail: mocks.getLeptoReportDetail,
}));
vi.mock('../domain/report-detail', () => ({
    getReport: mocks.getReport,
}));
vi.mock('../domain/pe', () => ({
    peDetail: mocks.peDetail,
}));

import { appendAttachmentTargetToFormData } from '@/components/reports/staged-attachment-picker';
import {
    deleteCaseAttachment,
    listGhprAttachments,
    listLeptoAttachments,
    listPaghbtbAttachments,
} from '../domain/attachments';

const ATT_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const INST_A = '33333333-3333-4333-8333-333333333333';
const INST_B = '44444444-4444-4444-8444-444444444444';
const USER_1 = '55555555-5555-4555-8555-555555555555';
const USER_2 = '66666666-6666-4666-8666-666666666666';

function makeActor(overrides: Partial<Actor>): Actor {
    return {
        userId: USER_1,
        email: 'user@example.test',
        role: 'DINKES',
        institutionId: INST_A,
        programScope: 'ALL',
        permissions: [
            'ghpr:view',
            'ghpr:update',
            'ghpr:delete',
            'paghbtb:view',
            'paghbtb:update',
            'paghbtb:delete',
            'lepto:view',
            'lepto:update',
            'lepto:delete',
        ],
        ...overrides,
    };
}

describe('multi-module attachments (GHPR, PAGHBTB, Leptospirosis)', () => {
    beforeEach(() => {
        mocks.selectQueue.length = 0;
        mocks.deletedIds.length = 0;
        vi.clearAllMocks();
        mocks.attachmentFileExists.mockResolvedValue(false);
    });

    it('returns null when actor lacks module view permission', async () => {
        const noViewActor = makeActor({ permissions: [] });
        await expect(listGhprAttachments(noViewActor, REPORT_ID)).resolves.toBeNull();
        await expect(listPaghbtbAttachments(noViewActor, REPORT_ID)).resolves.toBeNull();
        await expect(listLeptoAttachments(noViewActor, REPORT_ID)).resolves.toBeNull();
    });

    it('returns null when report detail getter denies access', async () => {
        const actor = makeActor({});
        mocks.getGhprReportDetail.mockResolvedValueOnce(null);
        mocks.getPaghbtbReportDetail.mockResolvedValueOnce(null);
        mocks.getLeptoReportDetail.mockResolvedValueOnce(null);

        await expect(listGhprAttachments(actor, REPORT_ID)).resolves.toBeNull();
        await expect(listPaghbtbAttachments(actor, REPORT_ID)).resolves.toBeNull();
        await expect(listLeptoAttachments(actor, REPORT_ID)).resolves.toBeNull();
    });

    it('lists attachments for authorized GHPR, PAGHBTB, and Lepto actors', async () => {
        const actor = makeActor({});
        const createdAt = new Date('2026-12-22T01:00:00Z');
        const row = {
            id: ATT_ID,
            fileName: 'hasil-lab.pdf',
            fileType: 'application/pdf',
            fileSize: 12345,
            filePath: `ghpr_${REPORT_ID}/hasil-lab.pdf`,
            createdAt,
            hasFileData: true,
        };
        mocks.attachmentFileExists.mockResolvedValue(true);

        mocks.getGhprReportDetail.mockResolvedValueOnce({ id: REPORT_ID });
        mocks.selectQueue.push([row]);
        const ghprRows = await listGhprAttachments(actor, REPORT_ID);
        expect(ghprRows).toHaveLength(1);
        expect(ghprRows?.[0].href).toBe(`/api/attachments?id=${ATT_ID}`);

        mocks.getPaghbtbReportDetail.mockResolvedValueOnce({ id: REPORT_ID });
        mocks.selectQueue.push([row]);
        const paghbtbRows = await listPaghbtbAttachments(actor, REPORT_ID);
        expect(paghbtbRows).toHaveLength(1);

        mocks.getLeptoReportDetail.mockResolvedValueOnce({ id: REPORT_ID });
        mocks.selectQueue.push([row]);
        const leptoRows = await listLeptoAttachments(actor, REPORT_ID);
        expect(leptoRows).toHaveLength(1);
    });

    it('blocks DINKES_LINSEK (read-only) from deleting GHPR/PAGHBTB/Lepto attachments', async () => {
        const linsek = makeActor({
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
            permissions: ['ghpr:view', 'paghbtb:view', 'lepto:view'],
        });

        for (const col of [
            { ghprReportId: REPORT_ID, paghbtbReportId: null, leptoReportId: null },
            { ghprReportId: null, paghbtbReportId: REPORT_ID, leptoReportId: null },
            { ghprReportId: null, paghbtbReportId: null, leptoReportId: REPORT_ID },
        ]) {
            mocks.selectQueue.push([
                {
                    id: ATT_ID,
                    fileName: 'doc.pdf',
                    filePath: `x/doc.pdf`,
                    fileType: 'application/pdf',
                    fileSize: 100,
                    reportRSId: null,
                    reportPEId: null,
                    ...col,
                    uploadedBy: USER_2,
                    hasFileData: false,
                },
            ]);
            const res = await deleteCaseAttachment(linsek, ATT_ID);
            expect(res.ok).toBe(false);
            if (!res.ok) expect(res.status).toBe(403);
        }
    });

    it('allows DKPPP with ghpr_hewan:view to list GHPR attachments', async () => {
        const dkppp = makeActor({
            role: 'DINKES',
            roleProfile: 'DKPPP',
            roleProfiles: ['DKPPP'],
            permissions: ['ghpr_hewan:view', 'ghpr_hewan:update'],
        });
        mocks.getGhprReportDetail.mockResolvedValueOnce({ id: REPORT_ID });
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'obs-hewan.jpg',
                fileType: 'image/jpeg',
                fileSize: 1024,
                filePath: `ghpr_${REPORT_ID}/obs-hewan.jpg`,
                createdAt: new Date('2026-12-22T01:00:00Z'),
                hasFileData: true,
            },
        ]);
        const rows = await listGhprAttachments(dkppp, REPORT_ID);
        expect(rows).toHaveLength(1);
        expect(rows?.[0].fileName).toBe('obs-hewan.jpg');
    });

    it('blocks DKPPP from deleting clinical GHPR attachments', async () => {
        const dkppp = makeActor({
            role: 'DINKES',
            roleProfile: 'DKPPP',
            roleProfiles: ['DKPPP'],
            permissions: ['ghpr:view', 'ghpr:export'],
        });
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'luka.jpg',
                filePath: `ghpr_${REPORT_ID}/luka.jpg`,
                fileType: 'image/jpeg',
                fileSize: 100,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: REPORT_ID,
                paghbtbReportId: null,
                leptoReportId: null,
                uploadedBy: USER_2,
                hasFileData: false,
            },
        ]);
        const res = await deleteCaseAttachment(dkppp, ATT_ID);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.status).toBe(403);
    });

    it('blocks RUMAH_SAKIT from deleting attachments owned by another facility', async () => {
        const rsOther = makeActor({
            role: 'RUMAH_SAKIT',
            institutionId: INST_B,
        });

        // GHPR owned by INST_A and uploaded by USER_2
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'luka.jpg',
                filePath: `ghpr_${REPORT_ID}/luka.jpg`,
                fileType: 'image/jpeg',
                fileSize: 100,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: REPORT_ID,
                paghbtbReportId: null,
                leptoReportId: null,
                uploadedBy: USER_2,
                hasFileData: false,
            },
        ]);
        mocks.getGhprReportDetail.mockResolvedValueOnce({
            id: REPORT_ID,
            institutionId: INST_A,
            rabiesCenterInstitutionId: null,
        });
        const r1 = await deleteCaseAttachment(rsOther, ATT_ID);
        expect(r1.ok).toBe(false);
        if (!r1.ok) expect(r1.status).toBe(403);

        // PAGHBTB owned by INST_A
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'gigitan.jpg',
                filePath: `paghbtb_${REPORT_ID}/gigitan.jpg`,
                fileType: 'image/jpeg',
                fileSize: 100,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: null,
                paghbtbReportId: REPORT_ID,
                leptoReportId: null,
                uploadedBy: USER_2,
                hasFileData: false,
            },
        ]);
        mocks.getPaghbtbReportDetail.mockResolvedValueOnce({
            id: REPORT_ID,
            institutionId: INST_A,
        });
        const r2 = await deleteCaseAttachment(rsOther, ATT_ID);
        expect(r2.ok).toBe(false);
        if (!r2.ok) expect(r2.status).toBe(403);

        // Leptospirosis owned by INST_A
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'rdt.pdf',
                filePath: `lepto_${REPORT_ID}/rdt.pdf`,
                fileType: 'application/pdf',
                fileSize: 100,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: null,
                paghbtbReportId: null,
                leptoReportId: REPORT_ID,
                uploadedBy: USER_2,
                hasFileData: false,
            },
        ]);
        mocks.getLeptoReportDetail.mockResolvedValueOnce({
            id: REPORT_ID,
            institutionId: INST_A,
        });
        const r3 = await deleteCaseAttachment(rsOther, ATT_ID);
        expect(r3.ok).toBe(false);
        if (!r3.ok) expect(r3.status).toBe(403);
    });

    it('allows owning RUMAH_SAKIT to clean up missing GHPR/PAGHBTB/Lepto files and audits metadata', async () => {
        const rsOwner = makeActor({
            role: 'RUMAH_SAKIT',
            institutionId: INST_A,
        });

        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'luka.jpg',
                filePath: `ghpr_${REPORT_ID}/luka.jpg`,
                fileType: 'image/jpeg',
                fileSize: 100,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: REPORT_ID,
                paghbtbReportId: null,
                leptoReportId: null,
                uploadedBy: USER_1,
                hasFileData: false,
            },
        ]);
        mocks.getGhprReportDetail.mockResolvedValueOnce({
            id: REPORT_ID,
            institutionId: INST_A,
            rabiesCenterInstitutionId: null,
        });
        const r1 = await deleteCaseAttachment(rsOwner, ATT_ID);
        expect(r1).toEqual({ ok: true });
        expect(mocks.deletedIds).toHaveLength(1);
        expect(mocks.audit).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'DELETE',
                entityType: 'ATTACHMENT',
                entityId: ATT_ID,
            }),
        );
    });

    it('allows ADMIN to delete live files on GHPR/PAGHBTB/Lepto', async () => {
        const admin = makeActor({ role: 'ADMIN', institutionId: null });
        mocks.attachmentFileExists.mockResolvedValue(true);
        mocks.selectQueue.push([
            {
                id: ATT_ID,
                fileName: 'rdt.pdf',
                filePath: `lepto_${REPORT_ID}/rdt.pdf`,
                fileType: 'application/pdf',
                fileSize: 2048,
                reportRSId: null,
                reportPEId: null,
                ghprReportId: null,
                paghbtbReportId: null,
                leptoReportId: REPORT_ID,
                uploadedBy: USER_2,
                hasFileData: true,
            },
        ]);
        const res = await deleteCaseAttachment(admin, ATT_ID);
        expect(res).toEqual({ ok: true });
        expect(mocks.deletedIds).toHaveLength(1);
    });

    it('appends legacy string and multi-module targets to FormData cleanly', () => {
        const legacy = new FormData();
        appendAttachmentTargetToFormData(legacy, REPORT_ID);
        expect(legacy.get('reportRSId')).toBe(REPORT_ID);

        const ghpr = new FormData();
        appendAttachmentTargetToFormData(ghpr, { ghprReportId: REPORT_ID });
        expect(ghpr.get('ghprReportId')).toBe(REPORT_ID);
        expect(ghpr.get('reportRSId')).toBeNull();

        const paghbtb = new FormData();
        appendAttachmentTargetToFormData(paghbtb, {
            paghbtbReportId: REPORT_ID,
        });
        expect(paghbtb.get('paghbtbReportId')).toBe(REPORT_ID);

        const lepto = new FormData();
        appendAttachmentTargetToFormData(lepto, { leptoReportId: REPORT_ID });
        expect(lepto.get('leptoReportId')).toBe(REPORT_ID);
    });
});
