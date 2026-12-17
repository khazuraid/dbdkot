'use server';

import { revalidatePath } from 'next/cache';
import {
    adjustGhprSerumStock,
    createGhprSerumStock,
    deleteGhprSerumStock,
    updateGhprSerumStock,
} from '@/lib/domain/ghpr-serum';
import { requirePermission } from '@/lib/session';

function revalidateSerum() {
    revalidatePath('/ghpr/stok');
}

export async function createSerumStockAction(raw: unknown) {
    const actor = await requirePermission('stok:create');
    const res = await createGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function updateSerumStockAction(raw: unknown) {
    const actor = await requirePermission('stok:update');
    const res = await updateGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function adjustSerumStockAction(raw: unknown) {
    const actor = await requirePermission('stok:update');
    const res = await adjustGhprSerumStock(actor, raw);
    if (res.ok) revalidateSerum();
    return res;
}

export async function deleteSerumStockAction(id: string) {
    const actor = await requirePermission('stok:delete');
    const res = await deleteGhprSerumStock(actor, id);
    if (res.ok) revalidateSerum();
    return res;
}
