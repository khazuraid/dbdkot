'use server';

import { revalidatePath } from 'next/cache';
import {
    acceptLeptoReport,
    createLeptoReport,
    deleteLeptoReport,
    disposeCrossBorderLepto,
    reassignLeptoReport,
    rejectLeptoReport,
    saveLeptoPe,
    saveLeptoWeeklyMonitoring,
    submitDraftLeptoReport,
    updateLeptoReport,
    verifyLeptoReport,
    verifyLeptoWeeklyMonitoring,
} from '@/lib/domain/lepto';
import {
    sendLeptoManualNotifySchema,
    createLeptoReportSchema,
    disposeCrossBorderLeptoSchema,
    leptoPeSchema,
    leptoWeeklyMonitoringSchema,
    reassignLeptoSchema,
    rejectLeptoSchema,
    updateLeptoReportSchema,
    verifyLeptoSchema,
} from '@/lib/domain/lepto-contracts';
import {
    type ManualNotifyResult,
    sendLeptoManualNotification,
} from '@/lib/domain/notify';
import type { PermissionKey } from '@/lib/permissions';
import { canAccessLepto } from '@/lib/roles';
import { actorHasPermission, requireActor } from '@/lib/session';

function revalidateLepto(id?: string) {
    revalidatePath('/lepto');
    revalidatePath('/lepto/pe');
    revalidatePath('/lepto/pemantauan');
    revalidatePath('/lepto/rekap');
    revalidatePath('/dasbor');
    if (id) {
        revalidatePath(`/lepto/${id}`);
        revalidatePath(`/lepto/${id}/edit`);
        revalidatePath(`/lepto/${id}/pe`);
        void import('@/lib/domain/ai-radar').then((m) =>
            m.resolveInputErrorAlertsForEntity('LEPTO_REPORT', id),
        );
    }
    void import('@/lib/domain/ai-radar').then((m) =>
        m.requestDebouncedAiSweep(),
    );
}

async function requireLeptoActor(requiredPermission?: PermissionKey) {
    const actor = await requireActor();
    if (!canAccessLepto(actor.role, actor.programScope, actor.permissions)) {
        return {
            ok: false as const,
            error: 'Akses modul Leptospirosis tidak aktif untuk akun ini.',
        };
    }
    if (requiredPermission && !actorHasPermission(actor, requiredPermission)) {
        return {
            ok: false as const,
            error: 'Anda tidak memiliki izin untuk tindakan ini.',
        };
    }
    return { ok: true as const, actor };
}

export async function createLeptoReportAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:create');
    if (!gate.ok) return gate;

    const parsed = createLeptoReportSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Periksa kembali isian formulir.',
            fieldErrors,
        };
    }

    const res = await createLeptoReport(gate.actor, parsed.data);
    if (res.ok) revalidateLepto(res.id);
    return res;
}

export async function updateLeptoReportAction(id: string, raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = updateLeptoReportSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Periksa kembali isian formulir.',
            fieldErrors,
        };
    }
    const res = await updateLeptoReport(gate.actor, id, parsed.data);
    if (res.ok) revalidateLepto(id);
    return res;
}

export async function submitLeptoDraftAction(id: string) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const res = await submitDraftLeptoReport(gate.actor, id);
    if (res.ok) revalidateLepto(id);
    return res;
}

export async function acceptLeptoAction(id: string) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const res = await acceptLeptoReport(gate.actor, id);
    if (res.ok) revalidateLepto(id);
    return res;
}

export async function rejectLeptoAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = rejectLeptoSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Alasan penolakan tidak valid.',
        };
    }
    const res = await rejectLeptoReport(
        gate.actor,
        parsed.data.id,
        parsed.data.reason,
        parsed.data.category,
        parsed.data.revisedDomicile,
    );
    if (res.ok) revalidateLepto(parsed.data.id);
    return res;
}

export async function reassignLeptoAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = reassignLeptoSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Pilihan Puskesmas tidak valid.',
        };
    }
    const res = await reassignLeptoReport(
        gate.actor,
        parsed.data.id,
        parsed.data.puskesmasId,
        parsed.data.revisedDomicile,
    );
    if (res.ok) revalidateLepto(parsed.data.id);
    return res;
}

export async function disposeCrossBorderLeptoAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = disposeCrossBorderLeptoSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Catatan disposisi tidak valid.',
        };
    }
    const res = await disposeCrossBorderLepto(
        gate.actor,
        parsed.data.id,
        parsed.data.notes,
        parsed.data.targetCity,
        parsed.data.revisedDomicile,
    );
    if (res.ok) {
        revalidateLepto(parsed.data.id);
        revalidatePath('/admin/rujukan-luar-wilayah');
        return {
            ok: true as const,
            id: res.id,
            reportNumber: res.reportNumber,
            crossBorderReferral: res.crossBorderReferral
                ? {
                      waStatus: res.crossBorderReferral.waStatus,
                      targetCity: res.crossBorderReferral.targetCity,
                      sentCount: res.crossBorderReferral.sentCount,
                      pdfSentCount: res.crossBorderReferral.pdfSentCount,
                  }
                : null,
        };
    }
    return res;
}

export async function verifyLeptoAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = verifyLeptoSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Keputusan tidak valid.',
        };
    }
    const res = await verifyLeptoReport(gate.actor, parsed.data);
    if (res.ok) revalidateLepto(parsed.data.id);
    return res;
}

export async function deleteLeptoAction(id: string) {
    const gate = await requireLeptoActor('lepto:delete');
    if (!gate.ok) return gate;
    const res = await deleteLeptoReport(gate.actor, id);
    if (res.ok) revalidateLepto();
    return res;
}

export async function saveLeptoPeAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = leptoPeSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Periksa kembali isian PE.',
            fieldErrors,
        };
    }
    const res = await saveLeptoPe(gate.actor, parsed.data);
    if (res.ok) revalidateLepto(parsed.data.reportId);
    return res;
}

export async function saveLeptoWeeklyAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = leptoWeeklyMonitoringSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Periksa kembali laporan mingguan.',
            fieldErrors,
        };
    }
    const res = await saveLeptoWeeklyMonitoring(gate.actor, parsed.data);
    if (res.ok) revalidateLepto();
    return res;
}

export async function verifyLeptoWeeklyAction(raw: unknown) {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = verifyLeptoSchema
        .pick({ id: true, notes: true })
        .extend({
            decision: verifyLeptoSchema.shape.decision,
        })
        .safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Keputusan tidak valid.',
        };
    }
    const res = await verifyLeptoWeeklyMonitoring(gate.actor, {
        id: parsed.data.id,
        decision: parsed.data.decision === 'VERIFY' ? 'VERIFY' : 'REJECT',
        notes: parsed.data.notes,
    });
    if (res.ok) revalidateLepto();
    return res;
}

export async function sendLeptoManualNotificationAction(
    raw: unknown,
): Promise<ManualNotifyResult> {
    const gate = await requireLeptoActor('lepto:update');
    if (!gate.ok) return gate;
    const parsed = sendLeptoManualNotifySchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Periksa kembali tujuan dan isi pesan notifikasi.',
        };
    }
    const res = await sendLeptoManualNotification(gate.actor, parsed.data);
    if (res.ok) {
        revalidatePath(`/lepto/${parsed.data.leptoReportId}`);
        revalidatePath('/notifikasi');
    }
    return res;
}
