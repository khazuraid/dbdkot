import { z } from 'zod';
import type { Role } from '../roles';

export const ANNOUNCEMENT_PRIORITIES = ['INFO', 'PENTING', 'DARURAT'] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

export const ANNOUNCEMENT_TARGET_ROLES = [
    'RUMAH_SAKIT',
    'PUSKESMAS',
    'DINKES',
    'ADMIN',
] as const;
export type AnnouncementTargetRole = (typeof ANNOUNCEMENT_TARGET_ROLES)[number];

export const ANNOUNCEMENT_PRIORITY_LABEL: Record<AnnouncementPriority, string> =
    {
        INFO: 'Informasi',
        PENTING: 'Penting',
        DARURAT: 'Darurat / KLB',
    };

export const ANNOUNCEMENT_PRIORITY_TONE: Record<
    AnnouncementPriority,
    'good' | 'warn' | 'bad' | 'neutral'
> = {
    INFO: 'neutral',
    PENTING: 'warn',
    DARURAT: 'bad',
};

export const ANNOUNCEMENT_ROLE_LABEL: Record<AnnouncementTargetRole, string> = {
    RUMAH_SAKIT: 'Rumah Sakit',
    PUSKESMAS: 'Puskesmas',
    DINKES: 'Dinas Kesehatan',
    ADMIN: 'Administrator',
};

export const announcementInputSchema = z.object({
    title: z
        .string()
        .trim()
        .min(3, 'Judul pengumuman minimal 3 karakter')
        .max(160, 'Judul pengumuman maksimal 160 karakter'),
    content: z
        .string()
        .trim()
        .min(5, 'Isi pengumuman minimal 5 karakter')
        .max(2000, 'Isi pengumuman maksimal 2000 karakter'),
    priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('INFO'),
    targetRoles: z.array(z.enum(ANNOUNCEMENT_TARGET_ROLES)).default([]),
    isPinned: z.boolean().default(false),
    isActive: z.boolean().default(true),
    expiresAt: z
        .string()
        .trim()
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined)),
    notifyInApp: z.boolean().default(false),
});

export type AnnouncementInput = z.infer<typeof announcementInputSchema>;

export type AnnouncementItem = {
    id: string;
    title: string;
    content: string;
    priority: AnnouncementPriority;
    targetRoles: AnnouncementTargetRole[];
    isPinned: boolean;
    isActive: boolean;
    expiresAt: Date | null;
    createdById: string;
    createdByName: string;
    institutionName: string | null;
    createdAt: Date;
    updatedAt: Date;
};

export function canManageAnnouncements(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}
