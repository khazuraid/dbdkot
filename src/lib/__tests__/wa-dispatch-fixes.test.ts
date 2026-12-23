import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../session';

const {
    mockDispatchWhatsApp,
    mockGetDb,
    mockEnsureDatabaseSchema,
    mockGetRolePermissionsMap,
} = vi.hoisted(() => ({
    mockDispatchWhatsApp: vi.fn(),
    mockGetDb: vi.fn(),
    mockEnsureDatabaseSchema: vi.fn(async () => {}),
    mockGetRolePermissionsMap: vi.fn(),
}));

vi.mock('@/db', () => ({
    getDb: mockGetDb,
}));

vi.mock('@/db/ensure-schema', () => ({
    ensureDatabaseSchema: mockEnsureDatabaseSchema,
}));

vi.mock('@/lib/whatsapp', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/whatsapp')>();
    return {
        ...actual,
        dispatchWhatsApp: mockDispatchWhatsApp,
    };
});

vi.mock('@/lib/domain/role-permissions', async () => {
    const { DEFAULT_ROLE_PERMISSIONS } = await import('@/lib/permissions');
    mockGetRolePermissionsMap.mockImplementation(async () => ({
        SUPER_ADMIN: [...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN],
        DINKES: [...DEFAULT_ROLE_PERMISSIONS.DINKES],
        DINKES_LINSEK: [...DEFAULT_ROLE_PERMISSIONS.DINKES_LINSEK],
        DKPPP: [...DEFAULT_ROLE_PERMISSIONS.DKPPP],
        SURVEILANS_RS: [...DEFAULT_ROLE_PERMISSIONS.SURVEILANS_RS],
        SURVEILANS_PUSKESMAS: [
            ...DEFAULT_ROLE_PERMISSIONS.SURVEILANS_PUSKESMAS,
        ],
        ARBOVIROSIS: [...DEFAULT_ROLE_PERMISSIONS.ARBOVIROSIS],
        ZOONOSIS: [...DEFAULT_ROLE_PERMISSIONS.ZOONOSIS],
        PAGHBTB: [...DEFAULT_ROLE_PERMISSIONS.PAGHBTB],
    }));
    return {
        getRolePermissionsMap: mockGetRolePermissionsMap,
    };
});

import {
    dispatchWaJobDirect,
    resolveWaRecipients,
    retryWaDispatch,
    sendManualNotification,
} from '../domain/notify';

describe('WA dispatch idempotency & write-permission guards', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('skips phones in alreadySentPhones and returns succeededPhones', async () => {
        mockGetDb.mockReturnValue({
            select: () => ({
                from: () => ({
                    where: () => ({
                        limit: async () => [
                            {
                                phone: '6281111111111',
                                role: 'DINKES',
                                roleProfile: 'DINKES',
                                roleProfiles: ['DINKES'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                            {
                                phone: '6282222222222',
                                role: 'DINKES',
                                roleProfile: 'DINKES',
                                roleProfiles: ['DINKES'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                        ],
                    }),
                }),
            }),
        });

        mockDispatchWhatsApp.mockImplementation(
            async (input: { recipientPhone: string }) => ({
                ok: true,
                deliveryStatus: 'SENT',
                providerMode: 'LOG',
                recipientPhone: input.recipientPhone,
            }),
        );

        const res = await dispatchWaJobDirect({
            recipientPhone: '',
            recipientRole: 'DINKES',
            eventKind: 'TEST',
            message: 'Pesan uji',
            alreadySentPhones: ['6281111111111'],
        });

        expect(mockDispatchWhatsApp).toHaveBeenCalledTimes(1);
        expect(mockDispatchWhatsApp).toHaveBeenCalledWith(
            expect.objectContaining({
                recipientPhone: '6282222222222',
            }),
        );
        expect(res.sentCount).toBe(1);
        expect(res.skippedCount).toBe(1);
        expect(res.succeededPhones).toContain('6281111111111');
        expect(res.succeededPhones).toContain('6282222222222');
    });

    it('rejects read-only DINKES_LINSEK actors in sendManualNotification and retryWaDispatch', async () => {
        const readOnlyActor: Actor = {
            userId: 'user-linsek-1',
            role: 'DINKES',
            roleProfile: 'DINKES_LINSEK',
            roleProfiles: ['DINKES_LINSEK'],
            isReadOnly: true,
            programScope: 'ALL',
            institutionId: null,
            email: 'linsek@example.go.id',
        };

        const manualRes = await sendManualNotification(readOnlyActor, {
            reportId: '00000000-0000-4000-8000-000000000001',
            context: 'REPORT',
            target: 'DINKES',
            message: 'Pesan uji',
            sendInApp: true,
            sendWhatsApp: true,
        });
        expect(manualRes.ok).toBe(false);

        const retryRes = await retryWaDispatch(
            readOnlyActor,
            '00000000-0000-4000-8000-000000000002',
        );
        expect(retryRes.ok).toBe(false);
        expect(mockDispatchWhatsApp).not.toHaveBeenCalled();
    });

    it('routes PUSKESMAS DBD WA strictly to dedicated ARBOVIROSIS officer and excludes DINKES_LINSEK/DKPPP on routine DINKES alerts', async () => {
        mockGetDb.mockReturnValue({
            select: () => ({
                from: () => ({
                    where: () => ({
                        limit: async () => [
                            {
                                phone: '6281111111111',
                                role: 'PUSKESMAS',
                                roleProfile: 'ARBOVIROSIS',
                                roleProfiles: ['ARBOVIROSIS'],
                                programScope: 'ARBOVIROSIS',
                                customPermissions: null,
                            },
                            {
                                phone: '6282222222222',
                                role: 'PUSKESMAS',
                                roleProfile: 'ZOONOSIS',
                                roleProfiles: ['ZOONOSIS'],
                                programScope: 'ZOONOSIS',
                                customPermissions: null,
                            },
                            {
                                phone: '6283333333333',
                                role: 'PUSKESMAS',
                                roleProfile: 'SURVEILANS_PUSKESMAS',
                                roleProfiles: ['SURVEILANS_PUSKESMAS'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                        ],
                    }),
                }),
            }),
        });

        expect(
            await resolveWaRecipients({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: '00000000-0000-4000-8000-000000000010',
                program: 'DBD',
                eventKind: 'ASSIGNMENT',
            }),
        ).toEqual(['6281111111111']);

        mockGetDb.mockReturnValue({
            select: () => ({
                from: () => ({
                    where: () => ({
                        limit: async () => [
                            {
                                phone: '6284444444444',
                                role: 'DINKES',
                                roleProfile: 'DINKES',
                                roleProfiles: ['DINKES'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                            {
                                phone: '6285555555555',
                                role: 'DINKES',
                                roleProfile: 'DINKES_LINSEK',
                                roleProfiles: ['DINKES_LINSEK'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                            {
                                phone: '6286666666666',
                                role: 'DINKES',
                                roleProfile: 'DKPPP',
                                roleProfiles: ['DKPPP'],
                                programScope: 'ALL',
                                customPermissions: null,
                            },
                        ],
                    }),
                }),
            }),
        });

        expect(
            await resolveWaRecipients({
                recipientPhone: '',
                recipientRole: 'DINKES',
                institutionId: null,
                program: 'DBD',
                eventKind: 'ASSIGNMENT',
            }),
        ).toEqual(['6284444444444', '6285555555555']);

        mockGetRolePermissionsMap.mockResolvedValueOnce({
            DINKES: ['dasbor:view', 'dbd:view', 'dbd:update', 'wa:view', 'wa_dbd:view'],
            DINKES_LINSEK: ['dasbor:view', 'dbd:view', 'wa:view'],
            DKPPP: ['dasbor:view', 'ghpr:view', 'wa:view', 'wa_ghpr:view'],
        });

        expect(
            await resolveWaRecipients({
                recipientPhone: '',
                recipientRole: 'DINKES',
                institutionId: null,
                program: 'DBD',
                eventKind: 'ASSIGNMENT',
            }),
        ).toEqual(['6284444444444']);
    });
});
