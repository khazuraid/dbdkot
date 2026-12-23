'use server';

import { revalidatePath } from 'next/cache';
import type { PermissionKey } from '@/lib/permissions';
import { canInputGhprAnimalMonitoring } from '@/lib/permissions';
import { canAccessGhpr } from '@/lib/roles';
import { actorHasPermission, requireActor } from '@/lib/session';
import {
    acceptGhprReport,
    completeGhprAnimalMonitoring,
    createGhprReport,
    deleteGhprReport,
    disposeCrossBorderGhpr,
    initiateGhprVarSchedule,
    reassignGhprReport,
    recordGhprVarDose,
    rejectGhprReport,
    stopRemainingVarHealthyHpr,
    submitDraftGhprReport,
    updateGhprObservation,
    updateGhprRabiesCenter,
    updateGhprReport,
    verifyGhprReport,
} from '@/lib/domain/ghpr';
import {
    completeGhprAnimalMonitoringSchema,
    createGhprReportSchema,
    disposeCrossBorderGhprSchema,
    initiateGhprVarScheduleSchema,
    reassignGhprSchema,
    recordGhprDoseSchema,
    rejectGhprSchema,
    sendGhprManualNotifySchema,
    stopVarHealthyHprSchema,
    updateGhprObservationSchema,
    updateGhprRabiesCenterSchema,
    updateGhprReportSchema,
    verifyGhprSchema,
} from '@/lib/domain/ghpr-contracts';
import { sendGhprManualNotification } from '@/lib/domain/notify';

function revalidateGhpr(id?: string) {
    revalidatePath('/ghpr');
    revalidatePath('/ghpr/pemantauan');
    revalidatePath('/ghpr/rekap');
    revalidatePath('/ghpr/stok');
    revalidatePath('/dasbor');
    if (id) {
        revalidatePath(`/ghpr/${id}`);
        revalidatePath(`/ghpr/pemantauan/${id}`);
        void import('@/lib/domain/ai-radar').then((m) =>
            m.resolveInputErrorAlertsForEntity('GHPR_REPORT', id),
        );
    }
    void import('@/lib/domain/ai-radar').then((m) =>
        m.requestDebouncedAiSweep(),
    );
}

async function requireGhprActor(requiredPermission?: PermissionKey) {
    const actor = await requireActor();
    if (!canAccessGhpr(actor.role, actor.programScope, actor.permissions)) {
        return {
            ok: false as const,
            error: 'Akses khusus petugas Zoonosis.',
        };
    }
    if (requiredPermission && !actorHasPermission(actor, requiredPermission)) {
        return {
            ok: false as const,
            error: 'Anda tidak memiliki izin untuk melakukan tindakan ini.',
        };
    }
    return { ok: true as const, actor };
}

export async function createGhprReportAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:create');
    if (!gate.ok) return gate;

    const parsed = createGhprReportSchema.safeParse(raw);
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

    const res = await createGhprReport(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(res.id);
    return res;
}

export async function acceptGhprAction(id: string) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const res = await acceptGhprReport(gate.actor, id);
    if (res.ok) revalidateGhpr(id);
    return res;
}

export async function rejectGhprAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = rejectGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Alasan penolakan tidak valid.',
        };
    }
    const res = await rejectGhprReport(
        gate.actor,
        parsed.data.id,
        parsed.data.reason,
        parsed.data.category,
        parsed.data.revisedDomicile,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function reassignGhprAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = reassignGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Pilihan Puskesmas tidak valid.',
        };
    }
    const res = await reassignGhprReport(
        gate.actor,
        parsed.data.id,
        parsed.data.puskesmasId,
        parsed.data.rabiesCenterInstitutionId,
        parsed.data.revisedDomicile,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function disposeCrossBorderGhprAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = disposeCrossBorderGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Catatan disposisi tidak valid.',
        };
    }
    const res = await disposeCrossBorderGhpr(
        gate.actor,
        parsed.data.id,
        parsed.data.notes,
        parsed.data.targetCity,
        parsed.data.revisedDomicile,
    );
    if (res.ok) {
        revalidateGhpr(parsed.data.id);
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

export async function initiateGhprVarScheduleAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = initiateGhprVarScheduleSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Parameter jadwal VAR tidak valid.',
        };
    }
    const res = await initiateGhprVarSchedule(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function recordVarDoseAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = recordGhprDoseSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Data dosis VAR tidak valid.',
        };
    }
    const res = await recordGhprVarDose(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function stopVarHealthyHprAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = stopVarHealthyHprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Keterangan observasi wajib diisi.',
        };
    }
    const res = await stopRemainingVarHealthyHpr(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function updateObservationAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = updateGhprObservationSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Data observasi tidak valid.',
        };
    }
    const res = await updateGhprObservation(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function completeAnimalMonitoringAction(raw: unknown) {
    const actor = await requireActor();
    if (!canAccessGhpr(actor.role, actor.programScope, actor.permissions)) {
        return {
            ok: false as const,
            error: 'Akses khusus surveilans GHPR.',
        };
    }
    if (!canInputGhprAnimalMonitoring(actor)) {
        return {
            ok: false as const,
            error: 'Pemantauan hewan hanya dapat diinput oleh Admin, Dinas Kesehatan, atau petugas DKPPP.',
        };
    }

    const parsed = completeGhprAnimalMonitoringSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Data tindak lanjut pemantauan hewan tidak valid.',
        };
    }
    const res = await completeGhprAnimalMonitoring(actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function verifyGhprAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = verifyGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Data verifikasi tidak valid.',
        };
    }
    const res = await verifyGhprReport(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function updateGhprRabiesCenterAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = updateGhprRabiesCenterSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Pilihan Rabies Center tidak valid.',
        };
    }
    const res = await updateGhprRabiesCenter(
        gate.actor,
        parsed.data.id,
        parsed.data.rabiesCenterInstitutionId,
        parsed.data.notes,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function updateGhprReportAction(id: string, raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const parsed = updateGhprReportSchema.safeParse(raw);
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

    const res = await updateGhprReport(gate.actor, id, parsed.data);
    if (res.ok) revalidateGhpr(id);
    return res;
}

export async function submitDraftGhprAction(id: string) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) return gate;

    const res = await submitDraftGhprReport(gate.actor, id);
    if (res.ok) revalidateGhpr(id);
    return res;
}

export async function deleteGhprReportAction(id: string) {
    const gate = await requireGhprActor('ghpr:delete');
    if (!gate.ok) return gate;

    const res = await deleteGhprReport(gate.actor, id);
    if (res.ok) revalidateGhpr(id);
    return res;
}

export async function sendGhprManualNotifyAction(raw: unknown) {
    const gate = await requireGhprActor('ghpr:update');
    if (!gate.ok) {
        return { ok: false as const, error: gate.error };
    }

    const parsed = sendGhprManualNotifySchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Parameter pengiriman WA/Notifikasi tidak valid.',
        };
    }

    const res = await sendGhprManualNotification(gate.actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.ghprReportId);
    return res;
}
