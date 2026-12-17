import { describe, expect, it } from 'vitest';
import {
    announcementInputSchema,
    canManageAnnouncements,
} from '../domain/announcement-contracts';
import { formatUnreadBadge } from '../notification-badge';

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

describe('notification bell badge formatting', () => {
    it('hides badge at zero or negative and caps above 99', () => {
        expect(formatUnreadBadge(0)).toBeNull();
        expect(formatUnreadBadge(-3)).toBeNull();
        expect(formatUnreadBadge(1)).toBe('1');
        expect(formatUnreadBadge(99)).toBe('99');
        expect(formatUnreadBadge(100)).toBe('99+');
    });
});
