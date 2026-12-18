import { z } from 'zod';

export const GHPR_SERUM_PRODUCT_TYPES = ['SAR', 'VAR', 'SABU'] as const;
export type GhprSerumProductType = (typeof GHPR_SERUM_PRODUCT_TYPES)[number];

export const GHPR_SERUM_PRODUCT_LABEL: Record<GhprSerumProductType, string> = {
    SAR: 'Serum Anti Rabies (SAR)',
    VAR: 'Vaksin Anti Rabies (VAR)',
    SABU: 'Serum Anti Bisa Ular (SABU)',
};

export const GHPR_SAR_SUBTYPES = ['HETEROLOG_KUDA', 'HOMOLOG_HRIG'] as const;
export type GhprSarSubtype = (typeof GHPR_SAR_SUBTYPES)[number];

export const GHPR_SAR_SUBTYPE_LABEL: Record<GhprSarSubtype, string> = {
    HETEROLOG_KUDA: 'Heterolog (Serum Kuda)',
    HOMOLOG_HRIG: 'Homolog (HRIG)',
};

export const GHPR_SERUM_MOVEMENT_LABEL: Record<
    'IN' | 'OUT' | 'ADJUSTMENT',
    string
> = {
    IN: 'Penambahan (+)',
    OUT: 'Pengurangan (-)',
    ADJUSTMENT: 'Penyesuaian',
};

const trimOptional = (max: number) =>
    z
        .string()
        .trim()
        .max(max, `Maksimal ${max} karakter`)
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined));

export const createGhprSerumStockSchema = z.object({
    code: trimOptional(64),
    name: z
        .string()
        .trim()
        .min(2, 'Nama produk wajib diisi minimal 2 karakter')
        .max(150),
    productType: z.enum(GHPR_SERUM_PRODUCT_TYPES, {
        error: 'Jenis produk wajib dipilih',
    }),
    sarSubtype: z.enum(GHPR_SAR_SUBTYPES).optional().nullable(),
    brand: trimOptional(100),
    batchNumber: z
        .string()
        .trim()
        .min(1, 'Nomor batch wajib diisi')
        .max(80),
    expiryDate: z
        .string()
        .trim()
        .min(1, 'Tanggal kedaluwarsa wajib diisi')
        .refine(
            (v) => !Number.isNaN(new Date(v).getTime()),
            'Format tanggal kedaluwarsa tidak valid',
        ),
    unit: z.string().trim().min(1, 'Satuan wajib diisi').max(40).default('vial'),
    currentStock: z.coerce
        .number({ error: 'Stok awal harus berupa angka' })
        .int('Stok awal harus bilangan bulat')
        .min(0, 'Stok awal tidak boleh negatif')
        .max(1000000),
    minimumStock: z.coerce
        .number({ error: 'Stok minimum harus berupa angka' })
        .int('Stok minimum harus bilangan bulat')
        .min(0, 'Stok minimum tidak boleh negatif')
        .max(100000)
        .default(5),
    institutionId: z.uuid('Pilih fasilitas / gudang penyimpanan'),
    notes: trimOptional(500),
});

export const updateGhprSerumStockSchema = z.object({
    id: z.uuid(),
    code: z.string().trim().min(2, 'Kode wajib diisi').max(64),
    name: z
        .string()
        .trim()
        .min(2, 'Nama produk wajib diisi minimal 2 karakter')
        .max(150),
    productType: z.enum(GHPR_SERUM_PRODUCT_TYPES, {
        error: 'Jenis produk wajib dipilih',
    }),
    sarSubtype: z.enum(GHPR_SAR_SUBTYPES).optional().nullable(),
    brand: trimOptional(100),
    batchNumber: z
        .string()
        .trim()
        .min(1, 'Nomor batch wajib diisi')
        .max(80),
    expiryDate: z
        .string()
        .trim()
        .min(1, 'Tanggal kedaluwarsa wajib diisi')
        .refine(
            (v) => !Number.isNaN(new Date(v).getTime()),
            'Format tanggal kedaluwarsa tidak valid',
        ),
    unit: z.string().trim().min(1, 'Satuan wajib diisi').max(40).default('vial'),
    minimumStock: z.coerce
        .number({ error: 'Stok minimum harus berupa angka' })
        .int('Stok minimum harus bilangan bulat')
        .min(0, 'Stok minimum tidak boleh negatif')
        .max(100000)
        .default(5),
    institutionId: z.uuid('Pilih fasilitas / gudang penyimpanan'),
    notes: trimOptional(500),
    isActive: z.boolean().default(true),
});

export const adjustGhprSerumStockSchema = z.object({
    id: z.uuid(),
    direction: z.enum(['IN', 'OUT']),
    quantity: z.coerce
        .number({ error: 'Jumlah harus berupa angka' })
        .int('Jumlah harus bilangan bulat')
        .min(1, 'Jumlah minimal 1')
        .max(100000, 'Maksimal mutasi 100.000 per transaksi'),
    reason: z
        .string()
        .trim()
        .min(3, 'Keterangan / alasan wajib diisi minimal 3 karakter')
        .max(300),
});

export const transferGhprSerumStockSchema = z.object({
    sourceStockId: z.uuid('Batch stok asal tidak valid'),
    targetInstitutionId: z.uuid('Pilih Rabies Center tujuan'),
    quantity: z.coerce
        .number({ error: 'Jumlah kirim harus berupa angka' })
        .int('Jumlah kirim harus bilangan bulat')
        .min(1, 'Jumlah kirim minimal 1')
        .max(100000, 'Maksimal kirim 100.000 per transaksi'),
    reason: z
        .string()
        .trim()
        .min(3, 'Keterangan distribusi wajib diisi minimal 3 karakter')
        .max(300),
});

export type CreateGhprSerumStockInput = z.input<
    typeof createGhprSerumStockSchema
>;
export type UpdateGhprSerumStockInput = z.input<
    typeof updateGhprSerumStockSchema
>;
export type AdjustGhprSerumStockInput = z.input<
    typeof adjustGhprSerumStockSchema
>;
export type TransferGhprSerumStockInput = z.input<
    typeof transferGhprSerumStockSchema
>;

export type SerumExpiryStatus = 'EXPIRED' | 'EXPIRING_SOON' | 'OK';

export function getSerumExpiryStatus(
    expiryDate: Date | string,
    now: Date = new Date(),
): SerumExpiryStatus {
    const exp = typeof expiryDate === 'string' ? new Date(expiryDate) : expiryDate;
    if (Number.isNaN(exp.getTime())) return 'OK';
    const diffMs = exp.getTime() - now.getTime();
    if (diffMs < 0) return 'EXPIRED';
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
    if (diffMs <= ninetyDaysMs) return 'EXPIRING_SOON';
    return 'OK';
}

export type FefoStockCandidate = {
    id: string;
    institutionId: string;
    institutionName: string;
    institutionType: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINAS_KESEHATAN';
    batchNumber: string;
    expiryDate: Date | string;
    currentStock: number;
    unit: string;
    isActive: boolean;
};

export type FefoAllocationItem = {
    stockId: string;
    institutionId: string;
    institutionName: string;
    batchNumber: string;
    quantity: number;
    unit: string;
};

export function planFefoStockDeduction(input: {
    candidates: readonly FefoStockCandidate[];
    neededQty: number;
    preferredInstitutionIds: readonly string[];
    preferredBatchNumber?: string | null;
    allowDinkesFallback: boolean;
    now?: Date;
}): {
    ok: boolean;
    allocations: FefoAllocationItem[];
    totalAvailable: number;
    shortfallQty: number;
} {
    const now = input.now ?? new Date();
    const neededQty = Math.max(0, Math.floor(input.neededQty));
    const prefBatch = input.preferredBatchNumber?.trim().toLowerCase() ?? '';

    const eligible = input.candidates.filter(
        (c) =>
            c.isActive &&
            c.currentStock > 0 &&
            getSerumExpiryStatus(c.expiryDate, now) !== 'EXPIRED',
    );

    const uniquePrefInstIds: string[] = [];
    const seenInst = new Set<string>();
    for (const instId of input.preferredInstitutionIds) {
        const trimmed = instId?.trim();
        if (trimmed && !seenInst.has(trimmed)) {
            seenInst.add(trimmed);
            uniquePrefInstIds.push(trimmed);
        }
    }

    const sortTier = (items: FefoStockCandidate[]): FefoStockCandidate[] =>
        [...items].sort((a, b) => {
            if (prefBatch) {
                const aMatch = a.batchNumber.trim().toLowerCase() === prefBatch;
                const bMatch = b.batchNumber.trim().toLowerCase() === prefBatch;
                if (aMatch !== bMatch) return aMatch ? -1 : 1;
            }
            const aExp = new Date(a.expiryDate).getTime();
            const bExp = new Date(b.expiryDate).getTime();
            if (aExp !== bExp) return aExp - bExp;
            return a.id.localeCompare(b.id);
        });

    const orderedCandidates: FefoStockCandidate[] = [];
    for (const instId of uniquePrefInstIds) {
        orderedCandidates.push(
            ...sortTier(eligible.filter((c) => c.institutionId === instId)),
        );
    }

    if (input.allowDinkesFallback) {
        const dinkesCandidates = eligible.filter(
            (c) =>
                c.institutionType === 'DINAS_KESEHATAN' &&
                !seenInst.has(c.institutionId),
        );
        orderedCandidates.push(...sortTier(dinkesCandidates));
    }

    const totalAvailable = orderedCandidates.reduce(
        (acc, c) => acc + c.currentStock,
        0,
    );

    if (neededQty === 0) {
        return {
            ok: true,
            allocations: [],
            totalAvailable,
            shortfallQty: 0,
        };
    }

    let remaining = neededQty;
    const allocations: FefoAllocationItem[] = [];
    for (const c of orderedCandidates) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, c.currentStock);
        if (take > 0) {
            allocations.push({
                stockId: c.id,
                institutionId: c.institutionId,
                institutionName: c.institutionName,
                batchNumber: c.batchNumber,
                quantity: take,
                unit: c.unit,
            });
            remaining -= take;
        }
    }

    return {
        ok: remaining === 0,
        allocations,
        totalAvailable,
        shortfallQty: remaining,
    };
}
