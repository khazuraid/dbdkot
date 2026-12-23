'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/db';
import { reportsRS } from '@/db/schema';
import { audit } from '@/lib/audit';
import {
    acknowledgeOrResolveAiAlert,
    getAiRadarSnapshotForActor,
    requestDebouncedAiSweep,
    runAiRadarSweep,
} from '@/lib/domain/ai-radar';
import { enqueueWaSafe } from '@/lib/domain/notify';
import { isSuperAdminAccount } from '@/lib/permissions';
import { actorHasPermission, requireActor } from '@/lib/session';

export async function acknowledgeAiAlertAction(alertIdOrCode: string) {
    const actor = await requireActor();
    const res = await acknowledgeOrResolveAiAlert(
        actor,
        alertIdOrCode,
        'ACKNOWLEDGED',
    );
    if (res.ok) revalidatePath('/radar-ai');
    return res;
}

export async function resolveAiAlertAction(alertIdOrCode: string) {
    const actor = await requireActor();
    const res = await acknowledgeOrResolveAiAlert(
        actor,
        alertIdOrCode,
        'RESOLVED',
    );
    if (res.ok) revalidatePath('/radar-ai');
    return res;
}

export async function sendExecutiveBriefingWaAction() {
    const actor = await requireActor();
    if (!isSuperAdminAccount(actor) && actor.role !== 'DINKES') {
        return {
            ok: false as const,
            error: 'Hanya Dinkes atau Super Admin yang dapat mengirim briefing WA kota.',
        };
    }

    const snapshot = await getAiRadarSnapshotForActor(actor);
    const queued = await enqueueWaSafe({
        recipientPhone: '',
        recipientRole: 'DINKES',
        eventKind: 'MANUAL_ALERT',
        message: snapshot.executiveSummary.waBriefingText,
        bypassCooldown: true,
    });

    if (!queued) {
        return {
            ok: false as const,
            error: 'Gagal mengirim ringkasan ke gateway WhatsApp.',
        };
    }
    return { ok: true as const };
}

export async function applyAutoRoutingReassignAction(input: {
    reportId: string;
    kelurahan: string;
    kecamatan: string | null;
    puskesmasId: string;
}) {
    const actor = await requireActor();
    const allowed =
        isSuperAdminAccount(actor) ||
        (actor.role === 'DINKES' && actorHasPermission(actor, 'dbd:update'));
    if (!allowed) {
        return {
            ok: false as const,
            error: 'Akses disposisi ulang wilayah hanya untuk Dinkes / Super Admin.',
        };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: reportsRS.id,
            kelurahan: reportsRS.kelurahan,
            assignedPuskesmasId: reportsRS.assignedPuskesmasId,
            status: reportsRS.status,
        })
        .from(reportsRS)
        .where(eq(reportsRS.id, input.reportId))
        .limit(1);

    if (!existing) {
        return { ok: false as const, error: 'Laporan tidak ditemukan.' };
    }

    await db
        .update(reportsRS)
        .set({
            kelurahan: input.kelurahan,
            kecamatan: input.kecamatan,
            assignedPuskesmasId: input.puskesmasId,
            assignedAt: new Date(),
            status: 'ASSIGNED',
            updatedById: actor.userId,
            updatedAt: new Date(),
        })
        .where(eq(reportsRS.id, existing.id));

    await audit({
        actor,
        action: 'ASSIGN',
        entityType: 'REPORT_RS',
        entityId: existing.id,
        changes: {
            kelurahan: { from: existing.kelurahan, to: input.kelurahan },
            assignedPuskesmasId: {
                from: existing.assignedPuskesmasId,
                to: input.puskesmasId,
            },
            source: { from: null, to: 'AI_AUTO_ROUTING_1CLICK' },
        },
    });

    void requestDebouncedAiSweep();
    revalidatePath('/radar-ai');
    revalidatePath('/laporan');
    return { ok: true as const };
}

export async function refreshRadarSnapshotAction() {
    const actor = await requireActor();
    if (!isSuperAdminAccount(actor) && actor.role !== 'DINKES') {
        return {
            ok: false as const,
            error: 'Hanya Dinkes / Super Admin yang dapat memicu pemindaian ulang.',
        };
    }
    const res = await runAiRadarSweep();
    revalidatePath('/radar-ai');
    revalidatePath('/dasbor');
    return {
        ok: true as const,
        sweepDurationMs: res.sweepDurationMs,
        alertsUpserted: res.alertsUpserted,
    };
}
