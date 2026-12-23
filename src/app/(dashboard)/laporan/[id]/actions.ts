'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePermission } from '@/lib/session';
import {
    deleteDraftReport,
    submitDraftReport,
    transitionReport,
    updateDraftReport,
    type Transition,
} from '@/lib/domain/report-detail';
import { updateReportSchema } from '@/lib/domain/form-contracts';
import {
    REJECTION_CATEGORIES,
    type RejectionCategory,
    type RevisedDomicileInput,
    revisedDomicileSchema,
} from '@/lib/domain/revised-domicile-contracts';

const inputSchema = z.object({
    id: z.uuid(),
    transition: z.enum([
        'ACCEPT',
        'START_PE',
        'REJECT',
        'REVERT_TO_ASSIGNED',
        'VERIFY',
        'REJECT_BY_DINKES',
        'MARK_CLOSED',
    ]),
    note: z.string().trim().max(1000).optional(),
    rejectionCategory: z.enum(REJECTION_CATEGORIES).optional(),
    revisedDomicile: revisedDomicileSchema.optional(),
});

export async function reportAction(
    id: string,
    transition: Transition,
    note?: string,
    options?: {
        rejectionCategory?: RejectionCategory;
        revisedDomicile?: RevisedDomicileInput;
    },
) {
    const parsed = inputSchema.safeParse({
        id,
        transition,
        note,
        rejectionCategory: options?.rejectionCategory,
        revisedDomicile: options?.revisedDomicile,
    });
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Permintaan tidak valid.',
        };
    }

    const actor = await requirePermission('dbd:update');
    const result = await transitionReport(
        actor,
        parsed.data.id,
        parsed.data.transition,
        parsed.data.note,
        {
            rejectionCategory: parsed.data.rejectionCategory,
            revisedDomicile: parsed.data.revisedDomicile,
        },
    );

    if (result.ok) {
        revalidatePath(`/laporan/${parsed.data.id}`);
        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/admin/koreksi-wilayah');
        revalidatePath('/dasbor');
        revalidatePath('/pe');
    }

    return result;
}

export async function deleteDraftReportAction(id: string) {
    const actor = await requirePermission('dbd:delete');
    const result = await deleteDraftReport(actor, id);

    if (result.ok) {
        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/dasbor');
    }

    return result;
}

export async function submitDraftReportAction(id: string) {
    const actor = await requirePermission('dbd:update');
    const result = await submitDraftReport(actor, id);

    if (result.ok) {
        revalidatePath(`/laporan/${id}`);
        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/dasbor');
        void import('@/lib/domain/ai-radar').then((m) =>
            Promise.all([
                m.resolveInputErrorAlertsForEntity('REPORT_RS', id),
                m.requestDebouncedAiSweep(),
            ]),
        );
    }

    return result;
}

export async function updateDraftReportAction(id: string, formData: FormData) {
    const actor = await requirePermission('dbd:update');
    const entries = Object.fromEntries(formData);
    const clearedFields = new Set<string>();
    for (const [k, v] of Object.entries(entries)) {
        if (typeof v === 'string' && v.trim() === '') {
            clearedFields.add(k);
        }
    }
    const parsed = updateReportSchema.safeParse(entries);

    if (!parsed.success) {
        const error = parsed.error.issues[0]?.message ?? 'Data tidak valid';
        return { ok: false as const, error };
    }

    const result = await updateDraftReport(
        actor,
        id,
        parsed.data,
        clearedFields,
    );

    if (result.ok) {
        revalidatePath(`/laporan/${id}`);
        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/dasbor');
        void import('@/lib/domain/ai-radar').then((m) =>
            Promise.all([
                m.resolveInputErrorAlertsForEntity('REPORT_RS', id),
                m.requestDebouncedAiSweep(),
            ]),
        );
    }

    return result;
}
