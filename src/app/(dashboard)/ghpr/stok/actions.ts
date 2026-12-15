'use server';

import { revalidatePath } from 'next/cache';
import {
    adjustGhprSerumStock,
    createGhprSerumStock,
    deleteGhprSerumStock,
    updateGhprSerumStock,
} from '@/lib/domain/ghpr-serum';
import { requireProgram } from '@/lib/session';

function revalidateSerum() {
    revalidatePath('/ghpr/stok');
}

export async function createSerumStockAction(raw: unknown) {
    const actor = await requireProgram('GHPR', 'ADMIN', 'DINKES');
    const res = await createGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function updateSerumStockAction(raw: unknown) {
    const actor = await requireProgram('GHPR', 'ADMIN', 'DINKES');
    const res = await updateGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function adjustSerumStockAction(raw: unknown) {
    const actor = await requireProgram('GHPR', 'ADMIN', 'DINKES');
    const res = await adjustGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function deleteSerumStockAction(id: string) {
    const actor = await requireProgram('GHPR', 'ADMIN', 'DINKES');
    const res = await deleteGhprSerumStock(actor, id);
    if (res.ok) revalidateSerum();
    return res;
}
