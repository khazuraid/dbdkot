'use server';

import { revalidatePath } from 'next/cache';
import {
    type CrossBorderReferralProgram,
    deleteCrossBorderWaContact,
    regenerateAndSendCrossBorderReferral,
    revokeCrossBorderReferral,
    saveCrossBorderWaContact,
    toggleCrossBorderWaContact,
} from '@/lib/domain/cross-border-referral';
import { requireActor } from '@/lib/session';

const PATH = '/admin/rujukan-luar-wilayah';

export async function saveCrossBorderContactAction(rawInput: unknown) {
    const actor = await requireActor();
    const res = await saveCrossBorderWaContact(actor, rawInput);
    if (res.ok) revalidatePath(PATH);
    return res;
}

export async function toggleCrossBorderContactAction(
    id: string,
    isActive: boolean,
) {
    const actor = await requireActor();
    const res = await toggleCrossBorderWaContact(actor, id, isActive);
    if (res.ok) revalidatePath(PATH);
    return res;
}

export async function deleteCrossBorderContactAction(id: string) {
    const actor = await requireActor();
    const res = await deleteCrossBorderWaContact(actor, id);
    if (res.ok) revalidatePath(PATH);
    return res;
}

export async function resendCrossBorderReferralAction(input: {
    program: CrossBorderReferralProgram;
    reportId: string;
    extraPhones?: string[];
}) {
    const actor = await requireActor();
    const res = await regenerateAndSendCrossBorderReferral(actor, input);
    if (res.ok) {
        revalidatePath(PATH);
        return {
            ok: true as const,
            summary: {
                ...res.summary,
                expiresAt: res.summary.expiresAt.toISOString(),
            },
        };
    }
    return res;
}

export async function revokeCrossBorderReferralAction(referralId: string) {
    const actor = await requireActor();
    const res = await revokeCrossBorderReferral(actor, referralId);
    if (res.ok) revalidatePath(PATH);
    return res;
}
