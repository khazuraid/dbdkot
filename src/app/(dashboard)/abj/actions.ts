'use server';

import { revalidatePath } from 'next/cache';
import {
    createAbjSurvey,
    deleteAbjSurvey,
    submitAbjSurvey,
    updateAbjSurvey,
    verifyAbjSurvey,
    type AbjWriteResult,
} from '@/lib/domain/abj';
import { requirePermission } from '@/lib/session';

function revalidateAbjPaths(id?: string) {
    revalidatePath('/abj');
    revalidatePath('/dasbor');
    revalidatePath('/');
    if (id) {
        revalidatePath(`/abj/${id}`);
        void import('@/lib/domain/ai-radar').then((m) =>
            m.resolveInputErrorAlertsForEntity('ABJ_SURVEY', id),
        );
    }
    void import('@/lib/domain/ai-radar').then((m) =>
        m.requestDebouncedAiSweep(),
    );
}

export async function createAbjSurveyAction(
    input: unknown,
): Promise<AbjWriteResult> {
    const actor = await requirePermission('abj:create');
    const res = await createAbjSurvey(actor, input);
    if (res.ok) revalidateAbjPaths(res.id);
    return res;
}

export async function updateAbjSurveyAction(
    id: string,
    input: unknown,
): Promise<AbjWriteResult> {
    const actor = await requirePermission('abj:update');
    const res = await updateAbjSurvey(actor, id, input);
    if (res.ok) revalidateAbjPaths(id);
    return res;
}

export async function submitAbjSurveyAction(
    id: string,
): Promise<AbjWriteResult> {
    const actor = await requirePermission('abj:update');
    const res = await submitAbjSurvey(actor, id);
    if (res.ok) revalidateAbjPaths(id);
    return res;
}

export async function verifyAbjSurveyAction(
    id: string,
    input: { decision: 'VERIFIED' | 'REJECTED'; notes?: string },
): Promise<AbjWriteResult> {
    const actor = await requirePermission('abj:update');
    const res = await verifyAbjSurvey(actor, id, input);
    if (res.ok) revalidateAbjPaths(id);
    return res;
}

export async function deleteAbjSurveyAction(
    id: string,
): Promise<AbjWriteResult> {
    const actor = await requirePermission('abj:delete');
    const res = await deleteAbjSurvey(actor, id);
    if (res.ok) revalidateAbjPaths(id);
    return res;
}
