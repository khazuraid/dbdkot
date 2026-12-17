import { describe, expect, it } from 'vitest';
import {
    announcementInputSchema,
    canManageAnnouncements,
} from '../domain/announcement-contracts';

describe('announcements contracts & RBAC', () => {
    it('allows only ADMIN and DINKES to manage announcements', () => {
        expect(canManageAnnouncements('ADMIN')).toBe(true);
        expect(canManageAnnouncements('DINKES')).toBe(true);
        expect(canManageAnnouncements('PUSKESMAS')).toBe(false);
        expect(canManageAnnouncements('RUMAH_SAKIT')).toBe(false);
    });

    it('validates announcement payload cleanly', () => {
        const valid = announcementInputSchema.safeParse({
            title: 'Kewaspadaan Dini KLB DBD',
            content: 'Mohon seluruh Puskesmas mempercepat PE dalam 24 jam.',
            priority: 'PENTING',
            targetRoles: ['PUSKESMAS', 'RUMAH_SAKIT'],
            isPinned: true,
            isActive: true,
            expiresAt: '2026-12-31',
            notifyInApp: true,
        });
        expect(valid.success).toBe(true);

        const invalidShortTitle = announcementInputSchema.safeParse({
            title: 'Hi',
            content: 'Konten pengumuman valid.',
        });
        expect(invalidShortTitle.success).toBe(false);

        const invalidShortContent = announcementInputSchema.safeParse({
            title: 'Judul Valid',
            content: 'Abc',
        });
        expect(invalidShortContent.success).toBe(false);
    });
});
