import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    ghprSerumMovements,
    ghprSerumStocks,
    institutions,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { escapeLike, isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    adjustGhprSerumStockSchema,
    createGhprSerumStockSchema,
    getSerumExpiryStatus,
    updateGhprSerumStockSchema,
    type GhprSerumProductType,
} from './ghpr-serum-contracts';

function canManageSerumStock(role: string): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}

export type SerumStockRow = {
    id: string;
    code: string;
    name: string;
    productType: GhprSerumProductType;
    sarSubtype: string | null;
    brand: string | null;
    batchNumber: string;
    expiryDate: Date;
    unit: string;
    currentStock: number;
    minimumStock: number;
    institutionId: string;
    institutionName: string;
    notes: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
};

export type SerumMovementRow = {
    id: string;
    stockId: string;
    stockCode: string;
    stockName: string;
    productType: GhprSerumProductType;
    batchNumber: string;
    unit: string;
    movementType: 'IN' | 'OUT' | 'ADJUSTMENT';
    quantity: number;
    stockBefore: number;
    stockAfter: number;
    reason: string;
    performedByName: string;
    createdAt: Date;
};

export type SerumStockListResult = {
    rows: SerumStockRow[];
    summary: {
        totalSarStock: number;
        totalVarStock: number;
        totalSabuStock: number;
        lowStockCount: number;
        expiringOrExpiredCount: number;
    };
    recentMovements: SerumMovementRow[];
};

function generateStockCode(productType: GhprSerumProductType): string {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `${productType}-${y}${m}-${rand}`;
}

export async function listGhprSerumStocks(
    actor: Actor,
    params?: {
        q?: string;
        productType?: GhprSerumProductType;
        institutionId?: string;
    },
): Promise<SerumStockListResult> {
    if (!canManageSerumStock(actor.role)) {
        throw new Error(
            'Akses ditolak: hanya Admin atau Dinas Kesehatan yang dapat mengelola stok serum rabies.',
        );
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const conditions = [];
    if (params?.productType) {
        conditions.push(eq(ghprSerumStocks.productType, params.productType));
    }
    if (params?.institutionId && isValidUuid(params.institutionId)) {
        conditions.push(eq(ghprSerumStocks.institutionId, params.institutionId));
    }
    if (params?.q?.trim()) {
        const pattern = `%${escapeLike(params.q.trim())}%`;
        conditions.push(
            or(
                ilike(ghprSerumStocks.name, pattern),
                ilike(ghprSerumStocks.code, pattern),
                ilike(ghprSerumStocks.batchNumber, pattern),
                ilike(ghprSerumStocks.brand, pattern),
            ),
        );
    }

    const [stockRows, allActiveRows, movementRows] = await Promise.all([
        db
            .select({
                id: ghprSerumStocks.id,
                code: ghprSerumStocks.code,
                name: ghprSerumStocks.name,
                productType: ghprSerumStocks.productType,
                sarSubtype: ghprSerumStocks.sarSubtype,
                brand: ghprSerumStocks.brand,
                batchNumber: ghprSerumStocks.batchNumber,
                expiryDate: ghprSerumStocks.expiryDate,
                unit: ghprSerumStocks.unit,
                currentStock: ghprSerumStocks.currentStock,
                minimumStock: ghprSerumStocks.minimumStock,
                institutionId: ghprSerumStocks.institutionId,
                institutionName: institutions.name,
                notes: ghprSerumStocks.notes,
                isActive: ghprSerumStocks.isActive,
                createdAt: ghprSerumStocks.createdAt,
                updatedAt: ghprSerumStocks.updatedAt,
            })
            .from(ghprSerumStocks)
            .innerJoin(
                institutions,
                eq(institutions.id, ghprSerumStocks.institutionId),
            )
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(
                asc(ghprSerumStocks.productType),
                asc(ghprSerumStocks.expiryDate),
                asc(ghprSerumStocks.name),
            ),
        db
            .select({
                productType: ghprSerumStocks.productType,
                currentStock: ghprSerumStocks.currentStock,
                minimumStock: ghprSerumStocks.minimumStock,
                expiryDate: ghprSerumStocks.expiryDate,
                isActive: ghprSerumStocks.isActive,
            })
            .from(ghprSerumStocks)
            .where(eq(ghprSerumStocks.isActive, true)),
        db
            .select({
                id: ghprSerumMovements.id,
                stockId: ghprSerumMovements.stockId,
                stockCode: ghprSerumStocks.code,
                stockName: ghprSerumStocks.name,
                productType: ghprSerumStocks.productType,
                batchNumber: ghprSerumStocks.batchNumber,
                unit: ghprSerumStocks.unit,
                movementType: ghprSerumMovements.movementType,
                quantity: ghprSerumMovements.quantity,
                stockBefore: ghprSerumMovements.stockBefore,
                stockAfter: ghprSerumMovements.stockAfter,
                reason: ghprSerumMovements.reason,
                performedByName: users.name,
                createdAt: ghprSerumMovements.createdAt,
            })
            .from(ghprSerumMovements)
            .innerJoin(
                ghprSerumStocks,
                eq(ghprSerumStocks.id, ghprSerumMovements.stockId),
            )
            .innerJoin(users, eq(users.id, ghprSerumMovements.performedById))
            .orderBy(desc(ghprSerumMovements.createdAt))
            .limit(20),
    ]);

    const now = new Date();
    let totalSarStock = 0;
    let totalVarStock = 0;
    let totalSabuStock = 0;
    let lowStockCount = 0;
    let expiringOrExpiredCount = 0;

    for (const s of allActiveRows) {
        if (s.productType === 'SAR') totalSarStock += s.currentStock;
        else if (s.productType === 'SABU') totalSabuStock += s.currentStock;
        else totalVarStock += s.currentStock;
        if (s.currentStock <= s.minimumStock) lowStockCount += 1;
        if (getSerumExpiryStatus(s.expiryDate, now) !== 'OK') {
            expiringOrExpiredCount += 1;
        }
    }

    return {
        rows: stockRows,
        summary: {
            totalSarStock,
            totalVarStock,
            totalSabuStock,
            lowStockCount,
            expiringOrExpiredCount,
        },
        recentMovements: movementRows,
    };
}

export async function createGhprSerumStock(
    actor: Actor,
    raw: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    if (!canManageSerumStock(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Admin atau Dinas Kesehatan yang berwenang.',
        };
    }

    const parsed = createGhprSerumStockSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data tidak valid.',
        };
    }
    const data = parsed.data;

    await ensureDatabaseSchema();
    const db = getDb();

    const [inst] = await db
        .select({ id: institutions.id, isActive: institutions.isActive })
        .from(institutions)
        .where(eq(institutions.id, data.institutionId))
        .limit(1);
    if (!inst || !inst.isActive) {
        return { ok: false, error: 'Institusi penyimpanan tidak ditemukan.' };
    }

    const code = data.code?.toUpperCase() || generateStockCode(data.productType);
    const expiryDate = new Date(`${data.expiryDate.slice(0, 10)}T23:59:59+07:00`);

    try {
        const createdId = await db.transaction(async (tx) => {
            const [created] = await tx
                .insert(ghprSerumStocks)
                .values({
                    code,
                    name: data.name,
                    productType: data.productType,
                    sarSubtype:
                        data.productType === 'SAR'
                            ? (data.sarSubtype ?? 'HETEROLOG_KUDA')
                            : null,
                    brand: data.brand ?? null,
                    batchNumber: data.batchNumber,
                    expiryDate,
                    unit: data.unit,
                    currentStock: data.currentStock,
                    minimumStock: data.minimumStock,
                    institutionId: data.institutionId,
                    notes: data.notes ?? null,
                    isActive: true,
                    createdById: actor.userId,
                    updatedById: actor.userId,
                })
                .returning({ id: ghprSerumStocks.id });

            if (data.currentStock > 0) {
                await tx.insert(ghprSerumMovements).values({
                    stockId: created.id,
                    movementType: 'IN',
                    quantity: data.currentStock,
                    stockBefore: 0,
                    stockAfter: data.currentStock,
                    reason: 'Stok awal tercatat',
                    performedById: actor.userId,
                });
            }

            return created.id;
        });

        await audit({
            actor,
            action: 'CREATE',
            entityType: 'GHPR_SERUM_STOCK',
            entityId: createdId,
            changes: {
                code: { from: null, to: code },
                currentStock: { from: 0, to: data.currentStock },
            },
        });

        return { ok: true, id: createdId };
    } catch (err) {
        const pgCode = (err as { code?: string })?.code;
        if (pgCode === '23505') {
            return {
                ok: false,
                error: `Kode item "${code}" sudah digunakan. Gunakan kode lain.`,
            };
        }
        return {
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : 'Gagal menambahkan item stok.',
        };
    }
}

export async function updateGhprSerumStock(
    actor: Actor,
    raw: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
    if (!canManageSerumStock(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Admin atau Dinas Kesehatan yang berwenang.',
        };
    }

    const parsed = updateGhprSerumStockSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data tidak valid.',
        };
    }
    const data = parsed.data;

    await ensureDatabaseSchema();
    const db = getDb();

    const [[existing], [inst]] = await Promise.all([
        db
            .select()
            .from(ghprSerumStocks)
            .where(eq(ghprSerumStocks.id, data.id))
            .limit(1),
        db
            .select({ id: institutions.id, isActive: institutions.isActive })
            .from(institutions)
            .where(eq(institutions.id, data.institutionId))
            .limit(1),
    ]);

    if (!existing) {
        return { ok: false, error: 'Item stok tidak ditemukan.' };
    }
    if (!inst || !inst.isActive) {
        return { ok: false, error: 'Institusi penyimpanan tidak ditemukan.' };
    }

    const expiryDate = new Date(`${data.expiryDate.slice(0, 10)}T23:59:59+07:00`);

    try {
        await db
            .update(ghprSerumStocks)
            .set({
                code: data.code.toUpperCase(),
                name: data.name,
                productType: data.productType,
                sarSubtype:
                    data.productType === 'SAR'
                        ? (data.sarSubtype ?? 'HETEROLOG_KUDA')
                        : null,
                brand: data.brand ?? null,
                batchNumber: data.batchNumber,
                expiryDate,
                unit: data.unit,
                minimumStock: data.minimumStock,
                institutionId: data.institutionId,
                notes: data.notes ?? null,
                isActive: data.isActive,
                updatedById: actor.userId,
                updatedAt: new Date(),
            })
            .where(eq(ghprSerumStocks.id, data.id));

        await audit({
            actor,
            action: 'UPDATE',
            entityType: 'GHPR_SERUM_STOCK',
            entityId: data.id,
            changes: {
                name: { from: existing.name, to: data.name },
                batchNumber: { from: existing.batchNumber, to: data.batchNumber },
                minimumStock: {
                    from: existing.minimumStock,
                    to: data.minimumStock,
                },
            },
        });

        return { ok: true, id: data.id };
    } catch (err) {
        const pgCode = (err as { code?: string })?.code;
        if (pgCode === '23505') {
            return {
                ok: false,
                error: `Kode item "${data.code}" sudah dipakai item lain.`,
            };
        }
        return {
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : 'Gagal memperbarui item stok.',
        };
    }
}

export async function adjustGhprSerumStock(
    actor: Actor,
    raw: unknown,
): Promise<
    | { ok: true; id: string; stockAfter: number }
    | { ok: false; error: string }
> {
    if (!canManageSerumStock(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Admin atau Dinas Kesehatan yang berwenang.',
        };
    }

    const parsed = adjustGhprSerumStockSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Data mutasi tidak valid.',
        };
    }
    const { id, direction, quantity, reason } = parsed.data;

    await ensureDatabaseSchema();
    const db = getDb();

    const result = await db.transaction(async (tx) => {
        const [existing] = await tx
            .select({
                id: ghprSerumStocks.id,
                currentStock: ghprSerumStocks.currentStock,
                unit: ghprSerumStocks.unit,
            })
            .from(ghprSerumStocks)
            .where(eq(ghprSerumStocks.id, id))
            .limit(1);

        if (!existing) {
            return {
                ok: false as const,
                error: 'Item serum/vaksin tidak ditemukan.',
            };
        }

        if (direction === 'OUT') {
            const [updated] = await tx
                .update(ghprSerumStocks)
                .set({
                    currentStock: sql`${ghprSerumStocks.currentStock} - ${quantity}`,
                    updatedById: actor.userId,
                    updatedAt: new Date(),
                })
                .where(
                    and(
                        eq(ghprSerumStocks.id, id),
                        sql`${ghprSerumStocks.currentStock} >= ${quantity}`,
                    ),
                )
                .returning({ currentStock: ghprSerumStocks.currentStock });

            if (!updated) {
                return {
                    ok: false as const,
                    error: `Stok tidak mencukupi (tersisa ${existing.currentStock} ${existing.unit}).`,
                };
            }

            const stockAfter = updated.currentStock;
            const stockBefore = stockAfter + quantity;

            await tx.insert(ghprSerumMovements).values({
                stockId: id,
                movementType: 'OUT',
                quantity,
                stockBefore,
                stockAfter,
                reason,
                performedById: actor.userId,
            });

            return { ok: true as const, stockBefore, stockAfter };
        }

        const [updated] = await tx
            .update(ghprSerumStocks)
            .set({
                currentStock: sql`${ghprSerumStocks.currentStock} + ${quantity}`,
                updatedById: actor.userId,
                updatedAt: new Date(),
            })
            .where(eq(ghprSerumStocks.id, id))
            .returning({ currentStock: ghprSerumStocks.currentStock });

        const stockAfter = updated.currentStock;
        const stockBefore = stockAfter - quantity;

        await tx.insert(ghprSerumMovements).values({
            stockId: id,
            movementType: 'IN',
            quantity,
            stockBefore,
            stockAfter,
            reason,
            performedById: actor.userId,
        });

        return { ok: true as const, stockBefore, stockAfter };
    });

    if (!result.ok) return result;

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'GHPR_SERUM_STOCK',
        entityId: id,
        changes: {
            currentStock: { from: result.stockBefore, to: result.stockAfter },
            reason: { from: direction, to: reason },
        },
    });

    return { ok: true, id, stockAfter: result.stockAfter };
}

export async function deleteGhprSerumStock(
    actor: Actor,
    id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!canManageSerumStock(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Admin atau Dinas Kesehatan yang berwenang.',
        };
    }
    if (!isValidUuid(id)) {
        return { ok: false, error: 'ID item tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();

    const [deleted] = await db
        .delete(ghprSerumStocks)
        .where(eq(ghprSerumStocks.id, id))
        .returning({
            id: ghprSerumStocks.id,
            code: ghprSerumStocks.code,
            name: ghprSerumStocks.name,
        });

    if (!deleted) {
        return { ok: false, error: 'Item stok tidak ditemukan.' };
    }

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'GHPR_SERUM_STOCK',
        entityId: id,
        changes: {
            code: { from: deleted.code, to: null },
            name: { from: deleted.name, to: null },
        },
    });

    return { ok: true };
}
