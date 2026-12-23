'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/session';
import {
    deletePe,
    updatePe,
    updatePeDocumentMeta,
    updatePuskesmasPeDefaults,
    createPeSchema,
    updatePeDocumentMetaSchema,
    savePuskesmasPeDefaultsSchema,
} from '@/lib/domain/pe';
import type { PeFormState } from './baru/actions';

export async function deletePeAction(
    peId: string,
): Promise<{ ok: boolean; error?: string }> {
    const actor = await requirePermission('pe:delete');
    const result = await deletePe(actor, peId);

    if (result.ok) {
        revalidatePath('/pe');
        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/dasbor');
        return { ok: true };
    }

    return { ok: false, error: result.error };
}

export async function updatePeAction(
    peId: string,
    formData: FormData,
): Promise<PeFormState> {
    let households: unknown = [];
    let clinicalSymptoms: unknown = [];
    try {
        households = JSON.parse(String(formData.get('households') ?? '[]'));
    } catch {
        return { fieldErrors: { households: 'Data rumah tidak valid.' } };
    }
    try {
        clinicalSymptoms = JSON.parse(
            String(formData.get('clinicalSymptoms') ?? '[]'),
        );
    } catch {
        clinicalSymptoms = [];
    }

    const raw = Object.fromEntries(formData);
    const parsed = createPeSchema.partial().safeParse({
        ...raw,
        households,
        clinicalSymptoms,
        hasOtherDenguePatients:
            formData.get('hasOtherDenguePatients') === 'true',
    });

    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors };
    }

    const actor = await requirePermission('pe:update');
    const result = await updatePe(actor, peId, parsed.data);

    if (!result.ok) return { error: result.error };

    revalidatePath('/pe');
    revalidatePath(`/pe/${peId}`);
    revalidatePath(`/pe/${peId}/edit`);
    revalidatePath(`/pe/${peId}/surat`);
    revalidatePath('/laporan');
    revalidatePath('/laporan/rekap');
    if (parsed.data.reportRSId) {
        revalidatePath(`/laporan/${parsed.data.reportRSId}`);
    }
    revalidatePath('/dasbor');
    void import('@/lib/domain/ai-radar').then((m) =>
        Promise.all([
            m.resolveInputErrorAlertsForEntity('REPORT_PE', peId),
            m.requestDebouncedAiSweep(),
        ]),
    );

    return { ok: true };
}

export async function updatePeDocumentMetaAction(
    peId: string,
    rawInput: unknown,
): Promise<{ ok: boolean; error?: string }> {
    const actor = await requirePermission(
        'pe:update',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const parsed = updatePeDocumentMetaSchema.safeParse(rawInput);

    if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return {
            ok: false,
            error:
                firstIssue?.message ??
                'Data kop surat / penandatangan tidak valid.',
        };
    }

    const result = await updatePeDocumentMeta(actor, peId, parsed.data);
    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    revalidatePath('/pe');
    revalidatePath(`/pe/${peId}`);
    revalidatePath(`/pe/${peId}/surat`);
    if (parsed.data.saveAsDefault) {
        revalidatePath('/pe/surat');
    }
    revalidatePath('/laporan');
    revalidatePath(`/laporan/${result.reportRSId}`);
    revalidatePath('/dasbor');
    void import('@/lib/domain/ai-radar').then((m) =>
        Promise.all([
            m.resolveInputErrorAlertsForEntity('REPORT_PE', peId),
            m.requestDebouncedAiSweep(),
        ]),
    );

    return { ok: true };
}

export async function savePuskesmasPeDefaultsAction(
    rawInput: unknown,
): Promise<{ ok: boolean; error?: string }> {
    const actor = await requirePermission(
        'pe:update',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    const parsed = savePuskesmasPeDefaultsSchema.safeParse(rawInput);

    if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return {
            ok: false,
            error:
                firstIssue?.message ??
                'Data default kop surat / TTD tidak valid.',
        };
    }

    const result = await updatePuskesmasPeDefaults(actor, parsed.data);
    if (!result.ok) {
        return { ok: false, error: result.error };
    }

    revalidatePath('/pe');
    revalidatePath('/pe/baru');
    revalidatePath('/pe/surat');
    revalidatePath('/laporan');

    return { ok: true };
}
