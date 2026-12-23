'use server';

import { revalidatePath } from 'next/cache';
import { sendPaghbtbManualNotification } from '@/lib/domain/notify';
import {
    acceptPaghbtbReport,
    createPaghbtbReport,
    deletePaghbtbReport,
    disposeCrossBorderPaghbtb,
    reassignPaghbtbReport,
    rejectPaghbtbReport,
    submitDraftPaghbtbReport,
    updatePaghbtbClinical,
    updatePaghbtbReport,
    verifyPaghbtbReport,
} from '@/lib/domain/paghbtb';
import { sendPaghbtbManualNotifySchema } from '@/lib/domain/paghbtb-contracts';
import type { PermissionKey } from '@/lib/permissions';
import { canAccessPaghbtb } from '@/lib/roles';
import { actorHasPermission, requireActor } from '@/lib/session';

async function requirePaghbtbActor(requiredPermission?: PermissionKey) {
    const actor = await requireActor();
    if (!canAccessPaghbtb(actor.role, actor.programScope, actor.permissions)) {
        throw new Error(
            'Akses ditolak. Akun Anda tidak memiliki hak akses modul PAGHBTB.',
        );
    }
    if (requiredPermission && !actorHasPermission(actor, requiredPermission)) {
        throw new Error(
            'Anda tidak memiliki izin untuk melakukan tindakan ini pada modul PAGHBTB.',
        );
    }
    return actor;
}

function revalidatePaghbtbPaths(id?: string) {
    revalidatePath('/paghbtb');
    revalidatePath('/paghbtb/rekap');
    if (id) {
        revalidatePath(`/paghbtb/${id}`);
        revalidatePath(`/paghbtb/${id}/edit`);
        void import('@/lib/domain/ai-radar').then((m) =>
            m.resolveInputErrorAlertsForEntity('PAGHBTB_REPORT', id),
        );
    }
    void import('@/lib/domain/ai-radar').then((m) =>
        m.requestDebouncedAiSweep(),
    );
}

export async function createPaghbtbAction(input: unknown) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:create');
        const created = await createPaghbtbReport(actor, input);
        revalidatePaghbtbPaths(created.id);
        return { ok: true as const, data: created };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal menyimpan laporan PAGHBTB',
        };
    }
}

export async function updatePaghbtbAction(id: string, input: unknown) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await updatePaghbtbReport(actor, id, input);
        revalidatePaghbtbPaths(id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal memperbarui laporan PAGHBTB',
        };
    }
}

export async function submitDraftPaghbtbAction(id: string) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await submitDraftPaghbtbReport(actor, id);
        revalidatePaghbtbPaths(id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal mengirim draf PAGHBTB',
        };
    }
}

export async function deletePaghbtbAction(id: string) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:delete');
        const result = await deletePaghbtbReport(actor, id);
        revalidatePaghbtbPaths(id);
        return { ok: true as const, data: result };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal menghapus laporan PAGHBTB',
        };
    }
}

export async function acceptPaghbtbAction(id: string) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await acceptPaghbtbReport(actor, id);
        revalidatePaghbtbPaths(id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error ? e.message : 'Gagal menerima kasus PAGHBTB',
        };
    }
}

export async function rejectPaghbtbAction(input: {
    id: string;
    reason: string;
    category?: 'OUT_OF_AREA' | 'WRONG_DATA' | 'OTHER';
    revisedDomicile?: unknown;
}) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await rejectPaghbtbReport(actor, input);
        revalidatePaghbtbPaths(input.id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal menolak wilayah kasus PAGHBTB',
        };
    }
}

export async function reassignPaghbtbAction(input: {
    id: string;
    puskesmasId: string;
    revisedDomicile?: unknown;
}) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await reassignPaghbtbReport(actor, input);
        revalidatePaghbtbPaths(input.id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal mendisposisi ulang kasus PAGHBTB',
        };
    }
}

export async function disposeCrossBorderPaghbtbAction(input: {
    id: string;
    notes: string;
    targetCity?: string;
    revisedDomicile?: unknown;
}) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await disposeCrossBorderPaghbtb(actor, input);
        revalidatePaghbtbPaths(input.id);
        revalidatePath('/admin/rujukan-luar-wilayah');
        return {
            ok: true as const,
            data: {
                ...updated,
                crossBorderReferral: updated.crossBorderReferral
                    ? {
                          waStatus: updated.crossBorderReferral.waStatus,
                          targetCity: updated.crossBorderReferral.targetCity,
                          sentCount: updated.crossBorderReferral.sentCount,
                          pdfSentCount:
                              updated.crossBorderReferral.pdfSentCount,
                      }
                    : null,
            },
        };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal memproses kasus lintas wilayah',
        };
    }
}

export async function updatePaghbtbClinicalAction(input: unknown) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await updatePaghbtbClinical(actor, input);
        revalidatePaghbtbPaths(updated.id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal memperbarui catatan klinis PAGHBTB',
        };
    }
}

export async function verifyPaghbtbAction(input: {
    id: string;
    decision: 'VERIFY' | 'CLOSE' | 'REJECT';
    notes?: string;
}) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const updated = await verifyPaghbtbReport(actor, input);
        revalidatePaghbtbPaths(input.id);
        return { ok: true as const, data: updated };
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal memverifikasi laporan PAGHBTB',
        };
    }
}

export async function sendPaghbtbManualNotificationAction(input: unknown) {
    try {
        const actor = await requirePaghbtbActor('paghbtb:update');
        const parsed = sendPaghbtbManualNotifySchema.safeParse(input);
        if (!parsed.success) {
            return {
                ok: false as const,
                error:
                    parsed.error.issues[0]?.message ??
                    'Input notifikasi manual tidak valid',
            };
        }
        const res = await sendPaghbtbManualNotification(actor, parsed.data);
        if (res.ok) {
            revalidatePaghbtbPaths(parsed.data.paghbtbReportId);
        }
        return res;
    } catch (e) {
        return {
            ok: false as const,
            error:
                e instanceof Error
                    ? e.message
                    : 'Gagal mengirim notifikasi PAGHBTB',
        };
    }
}
