import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { type DB, getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    ghprSerumMovements,
    ghprSerumStocks,
    ghprVarDoses,
    institutions,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import { escapeLike, isValidUuid } from '@/lib/security';
import type { Actor } from '@/lib/session';
import {
    adjustGhprSerumStockSchema,
    createGhprSerumStockSchema,
    type GhprSerumProductType,
    getSerumExpiryStatus,
    planFefoStockDeduction,
    transferGhprSerumStockSchema,
    updateGhprSerumStockSchema,
} from './ghpr-serum-contracts';
import { insertNotifications } from './notify';

export class InsufficientVarStockError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'InsufficientVarStockError';
    }
}

export type DbRunner = Pick<DB, 'select' | 'insert' | 'update' | 'delete'>;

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
    ghprReportId: string | null;
    performedByName: string;
    createdAt: Date;
};

export type VarStockInstitutionSummary = {
    institutionId: string;
    institutionName: string;
    institutionType: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINAS_KESEHATAN';
    isRabiesCenter: boolean;
    availableVarStock: number;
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
        conditions.push(
            eq(ghprSerumStocks.institutionId, params.institutionId),
        );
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
                ghprReportId: ghprSerumMovements.ghprReportId,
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
    if (!inst?.isActive) {
        return { ok: false, error: 'Institusi penyimpanan tidak ditemukan.' };
    }

    const code =
        data.code?.toUpperCase() || generateStockCode(data.productType);
    const expiryDate = new Date(
        `${data.expiryDate.slice(0, 10)}T23:59:59+07:00`,
    );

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
    if (!inst?.isActive) {
        return { ok: false, error: 'Institusi penyimpanan tidak ditemukan.' };
    }

    const expiryDate = new Date(
        `${data.expiryDate.slice(0, 10)}T23:59:59+07:00`,
    );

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
                batchNumber: {
                    from: existing.batchNumber,
                    to: data.batchNumber,
                },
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
    { ok: true; id: string; stockAfter: number } | { ok: false; error: string }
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
            error:
                parsed.error.issues[0]?.message ?? 'Data mutasi tidak valid.',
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

export async function listVarStockSummaryByInstitution(): Promise<
    VarStockInstitutionSummary[]
> {
    await ensureDatabaseSchema();
    const db = getDb();
    const now = new Date();

    const [instRows, varStocks] = await Promise.all([
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                isRabiesCenter: institutions.isRabiesCenter,
            })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .orderBy(asc(institutions.type), asc(institutions.name)),
        db
            .select({
                institutionId: ghprSerumStocks.institutionId,
                currentStock: ghprSerumStocks.currentStock,
                expiryDate: ghprSerumStocks.expiryDate,
            })
            .from(ghprSerumStocks)
            .where(
                and(
                    eq(ghprSerumStocks.productType, 'VAR'),
                    eq(ghprSerumStocks.isActive, true),
                ),
            ),
    ]);

    const stockByInst = new Map<string, number>();
    for (const row of varStocks) {
        if (getSerumExpiryStatus(row.expiryDate, now) === 'EXPIRED') continue;
        stockByInst.set(
            row.institutionId,
            (stockByInst.get(row.institutionId) ?? 0) + row.currentStock,
        );
    }

    return instRows
        .filter(
            (inst) =>
                inst.type === 'DINAS_KESEHATAN' ||
                inst.isRabiesCenter ||
                (stockByInst.get(inst.id) ?? 0) > 0,
        )
        .map((inst) => ({
            institutionId: inst.id,
            institutionName: inst.name,
            institutionType: inst.type,
            isRabiesCenter: inst.isRabiesCenter,
            availableVarStock: stockByInst.get(inst.id) ?? 0,
        }));
}

export async function transferGhprSerumStock(
    actor: Actor,
    raw: unknown,
): Promise<
    | {
          ok: true;
          sourceStockId: string;
          targetStockId: string;
          sourceStockAfter: number;
          targetStockAfter: number;
          message: string;
      }
    | { ok: false; error: string }
> {
    if (!canManageSerumStock(actor.role)) {
        return {
            ok: false,
            error: 'Hanya Admin atau Dinas Kesehatan yang berwenang mendistribusikan stok.',
        };
    }

    const parsed = transferGhprSerumStockSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Data distribusi stok tidak valid.',
        };
    }

    const { sourceStockId, targetInstitutionId, quantity, reason } =
        parsed.data;
    await ensureDatabaseSchema();
    const db = getDb();

    const txResult = await db.transaction(async (tx) => {
        const [[source], [targetInst]] = await Promise.all([
            tx
                .select({
                    stock: ghprSerumStocks,
                    instName: institutions.name,
                })
                .from(ghprSerumStocks)
                .innerJoin(
                    institutions,
                    eq(institutions.id, ghprSerumStocks.institutionId),
                )
                .where(eq(ghprSerumStocks.id, sourceStockId))
                .limit(1),
            tx
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    type: institutions.type,
                    isActive: institutions.isActive,
                    isRabiesCenter: institutions.isRabiesCenter,
                })
                .from(institutions)
                .where(eq(institutions.id, targetInstitutionId))
                .limit(1),
        ]);

        if (!source?.stock.isActive) {
            return {
                ok: false as const,
                error: 'Batch stok asal tidak ditemukan atau sudah tidak aktif.',
            };
        }

        if (!targetInst?.isActive) {
            return {
                ok: false as const,
                error: 'Faskes tujuan tidak ditemukan atau nonaktif.',
            };
        }

        if (targetInst.id === source.stock.institutionId) {
            return {
                ok: false as const,
                error: 'Faskes tujuan harus berbeda dengan gudang asal.',
            };
        }

        if (
            (targetInst.type !== 'PUSKESMAS' &&
                targetInst.type !== 'RUMAH_SAKIT') ||
            !targetInst.isRabiesCenter
        ) {
            return {
                ok: false as const,
                error: 'Distribusi stok hanya dapat dikirim ke Puskesmas Rabies Center atau RS Rabies Center aktif.',
            };
        }

        const [updatedSource] = await tx
            .update(ghprSerumStocks)
            .set({
                currentStock: sql`${ghprSerumStocks.currentStock} - ${quantity}`,
                updatedById: actor.userId,
                updatedAt: new Date(),
            })
            .where(
                and(
                    eq(ghprSerumStocks.id, source.stock.id),
                    sql`${ghprSerumStocks.currentStock} >= ${quantity}`,
                ),
            )
            .returning({ currentStock: ghprSerumStocks.currentStock });

        if (!updatedSource) {
            return {
                ok: false as const,
                error: `Stok asal tidak mencukupi (tersisa ${source.stock.currentStock} ${source.stock.unit}).`,
            };
        }

        const sourceAfter = updatedSource.currentStock;
        const sourceBefore = sourceAfter + quantity;

        await tx.insert(ghprSerumMovements).values({
            stockId: source.stock.id,
            movementType: 'OUT',
            quantity,
            stockBefore: sourceBefore,
            stockAfter: sourceAfter,
            reason: `Distribusi ke ${targetInst.name} — ${reason}`,
            performedById: actor.userId,
        });

        const [existingTarget] = await tx
            .select()
            .from(ghprSerumStocks)
            .where(
                and(
                    eq(ghprSerumStocks.institutionId, targetInst.id),
                    eq(ghprSerumStocks.productType, source.stock.productType),
                    eq(ghprSerumStocks.batchNumber, source.stock.batchNumber),
                    eq(ghprSerumStocks.isActive, true),
                ),
            )
            .limit(1);

        let targetStockId: string;
        let targetBefore = 0;
        let targetAfter = quantity;

        if (existingTarget) {
            const [updatedTarget] = await tx
                .update(ghprSerumStocks)
                .set({
                    currentStock: sql`${ghprSerumStocks.currentStock} + ${quantity}`,
                    expiryDate: source.stock.expiryDate,
                    updatedById: actor.userId,
                    updatedAt: new Date(),
                })
                .where(eq(ghprSerumStocks.id, existingTarget.id))
                .returning({ currentStock: ghprSerumStocks.currentStock });

            targetStockId = existingTarget.id;
            targetAfter = updatedTarget.currentStock;
            targetBefore = targetAfter - quantity;
        } else {
            const [createdTarget] = await tx
                .insert(ghprSerumStocks)
                .values({
                    code: generateStockCode(source.stock.productType),
                    name: source.stock.name,
                    productType: source.stock.productType,
                    sarSubtype: source.stock.sarSubtype,
                    brand: source.stock.brand,
                    batchNumber: source.stock.batchNumber,
                    expiryDate: source.stock.expiryDate,
                    unit: source.stock.unit,
                    currentStock: quantity,
                    minimumStock: Math.min(source.stock.minimumStock, 3),
                    institutionId: targetInst.id,
                    notes: source.stock.notes,
                    isActive: true,
                    createdById: actor.userId,
                    updatedById: actor.userId,
                })
                .returning({ id: ghprSerumStocks.id });

            targetStockId = createdTarget.id;
        }

        await tx.insert(ghprSerumMovements).values({
            stockId: targetStockId,
            movementType: 'IN',
            quantity,
            stockBefore: targetBefore,
            stockAfter: targetAfter,
            reason: `Penerimaan distribusi dari ${source.instName} — ${reason}`,
            performedById: actor.userId,
        });

        return {
            ok: true as const,
            sourceStockId: source.stock.id,
            targetStockId,
            sourceBefore,
            sourceStockAfter: sourceAfter,
            targetStockAfter: targetAfter,
            productType: source.stock.productType,
            batchNumber: source.stock.batchNumber,
            unit: source.stock.unit,
            targetInstId: targetInst.id,
            targetInstName: targetInst.name,
        };
    });

    if (!txResult.ok) return txResult;

    await Promise.all([
        audit({
            actor,
            action: 'UPDATE',
            entityType: 'GHPR_SERUM_STOCK',
            entityId: txResult.sourceStockId,
            changes: {
                currentStock: {
                    from: txResult.sourceBefore,
                    to: txResult.sourceStockAfter,
                },
                distributedTo: {
                    from: null,
                    to: `${txResult.targetInstName} (${quantity} ${txResult.unit})`,
                },
            },
        }),
        insertNotifications(
            { kind: 'INSTITUTION', institutionId: txResult.targetInstId },
            {
                title: `Penerimaan Distribusi Stok ${txResult.productType}`,
                message: `Dinas Kesehatan mengirim ${quantity} ${txResult.unit} ${txResult.productType} (Batch ${txResult.batchNumber}) ke ${txResult.targetInstName}.`,
                type: 'SERUM_STOCK_TRANSFER',
                entityType: 'GHPR_SERUM_STOCK',
                entityId: txResult.targetStockId,
            },
        ),
    ]);

    return {
        ok: true,
        sourceStockId: txResult.sourceStockId,
        targetStockId: txResult.targetStockId,
        sourceStockAfter: txResult.sourceStockAfter,
        targetStockAfter: txResult.targetStockAfter,
        message: `${quantity} ${txResult.unit} ${txResult.productType} berhasil dikirim ke ${txResult.targetInstName}.`,
    };
}

export async function deductVarStockForDoseStrict(
    tx: DbRunner,
    params: {
        actorUserId: string;
        reportId: string;
        reportNumber: string;
        doseId: string;
        dayLabel: string;
        neededQty: number;
        administeredInstitutionId?: string | null;
        administeredFacilityName?: string | null;
        stockSourceInstitutionId?: string | null;
        rabiesCenterInstitutionId?: string | null;
        preferredBatchNumber?: string | null;
    },
): Promise<{ ok: true; deductedQty: number; stockNote: string }> {
    const neededQty = Math.max(0, Math.floor(params.neededQty));
    if (neededQty === 0) {
        return { ok: true, deductedQty: 0, stockNote: '' };
    }

    const rawVarRows = await tx
        .select({
            id: ghprSerumStocks.id,
            institutionId: ghprSerumStocks.institutionId,
            institutionName: institutions.name,
            institutionType: institutions.type,
            batchNumber: ghprSerumStocks.batchNumber,
            expiryDate: ghprSerumStocks.expiryDate,
            currentStock: ghprSerumStocks.currentStock,
            unit: ghprSerumStocks.unit,
            isActive: ghprSerumStocks.isActive,
        })
        .from(ghprSerumStocks)
        .innerJoin(
            institutions,
            eq(institutions.id, ghprSerumStocks.institutionId),
        )
        .where(
            and(
                eq(ghprSerumStocks.productType, 'VAR'),
                eq(ghprSerumStocks.isActive, true),
                eq(institutions.isActive, true),
            ),
        );

    const explicitSourceId = params.stockSourceInstitutionId?.trim() || null;
    const preferredInstitutionIds = explicitSourceId
        ? [explicitSourceId]
        : [
              params.administeredInstitutionId,
              params.rabiesCenterInstitutionId,
          ].filter((v): v is string => Boolean(v?.trim()));

    const plan = planFefoStockDeduction({
        candidates: rawVarRows,
        neededQty,
        preferredInstitutionIds,
        preferredBatchNumber: params.preferredBatchNumber,
        allowDinkesFallback: !explicitSourceId,
    });

    if (!plan.ok) {
        let scopeHint = '';
        if (explicitSourceId) {
            const matchedInst = rawVarRows.find(
                (r) => r.institutionId === explicitSourceId,
            );
            if (matchedInst) {
                scopeHint = ` pada ${matchedInst.institutionName}`;
            } else {
                const [inst] = await tx
                    .select({ name: institutions.name })
                    .from(institutions)
                    .where(eq(institutions.id, explicitSourceId))
                    .limit(1);
                if (inst?.name) scopeHint = ` pada ${inst.name}`;
            }
        }
        throw new InsufficientVarStockError(
            `Stok VAR aktif tidak mencukupi${scopeHint} (butuh ${neededQty} vial, tersedia ${plan.totalAvailable} vial). Harap isi atau distribusikan stok VAR terlebih dahulu di menu Stok VAR, atau pilih asal stok Rabies Center lain yang tersedia.`,
        );
    }

    const facilityContext =
        params.administeredFacilityName?.trim() || 'Faskes Pelaksana';

    for (const alloc of plan.allocations) {
        const [updated] = await tx
            .update(ghprSerumStocks)
            .set({
                currentStock: sql`${ghprSerumStocks.currentStock} - ${alloc.quantity}`,
                updatedById: params.actorUserId,
                updatedAt: new Date(),
            })
            .where(
                and(
                    eq(ghprSerumStocks.id, alloc.stockId),
                    sql`${ghprSerumStocks.currentStock} >= ${alloc.quantity}`,
                ),
            )
            .returning({ currentStock: ghprSerumStocks.currentStock });

        if (!updated) {
            throw new InsufficientVarStockError(
                `Stok VAR batch ${alloc.batchNumber} (${alloc.institutionName}) berubah saat disimpan. Silakan coba lagi.`,
            );
        }

        const stockAfter = updated.currentStock;
        const stockBefore = stockAfter + alloc.quantity;
        const sourceSuffix =
            explicitSourceId &&
            params.administeredInstitutionId &&
            explicitSourceId !== params.administeredInstitutionId
                ? ` · Pelayanan: ${facilityContext} (Asal stok: ${alloc.institutionName})`
                : ` · ${alloc.institutionName}`;

        await tx.insert(ghprSerumMovements).values({
            stockId: alloc.stockId,
            movementType: 'OUT',
            quantity: alloc.quantity,
            stockBefore,
            stockAfter,
            reason: `Pemakaian VAR ${params.dayLabel} (${alloc.quantity} ${alloc.unit}) · Kasus ${params.reportNumber}${sourceSuffix}`,
            ghprReportId: params.reportId,
            ghprVarDoseId: params.doseId,
            performedById: params.actorUserId,
        });
    }

    const primaryAlloc = plan.allocations[0];
    await tx
        .update(ghprVarDoses)
        .set({
            serumStockId: primaryAlloc.stockId,
            stockSourceInstitutionId: primaryAlloc.institutionId,
            stockDeductedQty: neededQty,
        })
        .where(eq(ghprVarDoses.id, params.doseId));

    const sourceSummary = Array.from(
        new Set(plan.allocations.map((a) => a.institutionName)),
    ).join(', ');

    return {
        ok: true,
        deductedQty: neededQty,
        stockNote: `Stok VAR otomatis terpotong ${neededQty} vial (${sourceSummary}).`,
    };
}

export async function refundVarStockForReport(
    tx: DbRunner,
    params: {
        actorUserId: string;
        reportId: string;
        reportNumber: string;
        reason: string;
    },
): Promise<number> {
    const movements = await tx
        .select({
            stockId: ghprSerumMovements.stockId,
            movementType: ghprSerumMovements.movementType,
            quantity: ghprSerumMovements.quantity,
        })
        .from(ghprSerumMovements)
        .where(eq(ghprSerumMovements.ghprReportId, params.reportId));

    const netOutByStock = new Map<string, number>();
    for (const m of movements) {
        const prev = netOutByStock.get(m.stockId) ?? 0;
        if (m.movementType === 'OUT') {
            netOutByStock.set(m.stockId, prev + m.quantity);
        } else if (m.movementType === 'IN') {
            netOutByStock.set(m.stockId, prev - m.quantity);
        }
    }

    let totalRefunded = 0;
    for (const [stockId, netQty] of netOutByStock.entries()) {
        if (netQty <= 0) continue;

        const [updated] = await tx
            .update(ghprSerumStocks)
            .set({
                currentStock: sql`${ghprSerumStocks.currentStock} + ${netQty}`,
                updatedById: params.actorUserId,
                updatedAt: new Date(),
            })
            .where(eq(ghprSerumStocks.id, stockId))
            .returning({ currentStock: ghprSerumStocks.currentStock });

        if (!updated) continue;

        const stockAfter = updated.currentStock;
        const stockBefore = stockAfter - netQty;

        await tx.insert(ghprSerumMovements).values({
            stockId,
            movementType: 'IN',
            quantity: netQty,
            stockBefore,
            stockAfter,
            reason: `${params.reason} · Kasus ${params.reportNumber}`,
            ghprReportId: params.reportId,
            performedById: params.actorUserId,
        });

        totalRefunded += netQty;
    }

    return totalRefunded;
}
