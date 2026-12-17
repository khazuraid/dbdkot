'use server';

import { revalidatePath } from 'next/cache';
import {
    createAnnouncement,
    deleteAnnouncement,
    toggleAnnouncementActive,
    updateAnnouncement,
} from '@/lib/domain/announcements';
import { requireRole } from '@/lib/session';

function revalidateAnnouncementPaths() {
    revalidatePath('/dasbor');
    revalidatePath('/pengumuman');
    revalidatePath('/ghpr');
}

export async function createAnnouncementAction(input: unknown) {
    const actor = await requireRole('ADMIN', 'DINKES');
    const res = await createAnnouncement(actor, input);
    if (res.ok) revalidateAnnouncementPaths();
    return res;
}

export async function updateAnnouncementAction(id: string, input: unknown) {
    const actor = await requireRole('ADMIN', 'DINKES');
    const res = await updateAnnouncement(actor, id, input);
    if (res.ok) revalidateAnnouncementPaths();
    return res;
}

export async function toggleAnnouncementActiveAction(
    id: string,
    isActive: boolean,
) {
    const actor = await requireRole('ADMIN', 'DINKES');
    const res = await toggleAnnouncementActive(actor, id, isActive);
    if (res.ok) revalidateAnnouncementPaths();
    return res;
}

export async function deleteAnnouncementAction(id: string) {
    const actor = await requireRole('ADMIN', 'DINKES');
    const res = await deleteAnnouncement(actor, id);
    if (res.ok) revalidateAnnouncementPaths();
    return res;
}
