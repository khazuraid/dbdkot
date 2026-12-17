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

export type CreateGhprSerumStockInput = z.input<
    typeof createGhprSerumStockSchema
>;
export type UpdateGhprSerumStockInput = z.input<
    typeof updateGhprSerumStockSchema
>;
export type AdjustGhprSerumStockInput = z.input<
    typeof adjustGhprSerumStockSchema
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
