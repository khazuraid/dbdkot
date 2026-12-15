'use server';

import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import {
    acceptGhprReport,
    createGhprReport,
    disposeCrossBorderGhpr,
    reassignGhprReport,
    recordGhprVarDose,
    rejectGhprReport,
    stopRemainingVarHealthyHpr,
    updateGhprObservation,
    updateGhprRabiesCenter,
    verifyGhprReport,
} from '@/lib/domain/ghpr';
import {
    createGhprReportSchema,
    disposeCrossBorderGhprSchema,
    reassignGhprSchema,
    recordGhprDoseSchema,
    rejectGhprSchema,
    stopVarHealthyHprSchema,
    updateGhprObservationSchema,
    updateGhprRabiesCenterSchema,
    verifyGhprSchema,
} from '@/lib/domain/ghpr-contracts';

function revalidateGhpr(id?: string) {
    revalidatePath('/ghpr');
    revalidatePath('/ghpr/rekap');
    revalidatePath('/dasbor');
    if (id) revalidatePath(`/ghpr/${id}`);
}

export async function createGhprReportAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = createGhprReportSchema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Periksa kembali isian formulir.',
            fieldErrors,
        };
    }

    const res = await createGhprReport(actor, parsed.data);
    if (res.ok) revalidateGhpr(res.id);
    return res;
}

export async function acceptGhprAction(id: string) {
    const actor = await requireActor();
    const res = await acceptGhprReport(actor, id);
    if (res.ok) revalidateGhpr(id);
    return res;
}

export async function rejectGhprAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = rejectGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Alasan penolakan tidak valid.',
        };
    }
    const res = await rejectGhprReport(
        actor,
        parsed.data.id,
        parsed.data.reason,
        parsed.data.category,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function reassignGhprAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = reassignGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Pilihan Puskesmas tidak valid.',
        };
    }
    const res = await reassignGhprReport(
        actor,
        parsed.data.id,
        parsed.data.puskesmasId,
        parsed.data.rabiesCenterInstitutionId,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function disposeCrossBorderGhprAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = disposeCrossBorderGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Catatan disposisi tidak valid.',
        };
    }
    const res = await disposeCrossBorderGhpr(
        actor,
        parsed.data.id,
        parsed.data.notes,
        parsed.data.targetCity,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function recordVarDoseAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = recordGhprDoseSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Data dosis VAR tidak valid.',
        };
    }
    const res = await recordGhprVarDose(actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function stopVarHealthyHprAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = stopVarHealthyHprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Keterangan observasi wajib diisi.',
        };
    }
    const res = await stopRemainingVarHealthyHpr(actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function updateObservationAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = updateGhprObservationSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Data observasi tidak valid.',
        };
    }
    const res = await updateGhprObservation(actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.reportId);
    return res;
}

export async function verifyGhprAction(raw: unknown) {
    const actor = await requireActor();
    const parsed = verifyGhprSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false as const,
            error: parsed.error.issues[0]?.message ?? 'Data verifikasi tidak valid.',
        };
    }
    const res = await verifyGhprReport(actor, parsed.data);
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}

export async function updateGhprRabiesCenterAction(raw: unknown) {
    const actor = await requireActor();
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
        actor,
        parsed.data.id,
        parsed.data.rabiesCenterInstitutionId,
    );
    if (res.ok) revalidateGhpr(parsed.data.id);
    return res;
}
