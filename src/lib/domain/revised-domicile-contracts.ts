import { z } from 'zod';
import { normalizeRtRw } from './form-contracts';

export const REJECTION_CATEGORIES = [
    'OUT_OF_AREA',
    'WRONG_DATA',
    'OTHER',
] as const;

export type RejectionCategory = (typeof REJECTION_CATEGORIES)[number];

export const REJECTION_CATEGORY_LABEL: Record<RejectionCategory, string> = {
    OUT_OF_AREA: 'Alamat tidak sesuai / bukan wilayah kerja',
    WRONG_DATA: 'Data alamat tidak jelas / keliru',
    OTHER: 'Alasan lainnya',
};

export const REVISED_DOMICILE_SCOPES = ['DALAM_KOTA', 'LUAR_WILAYAH'] as const;

export type RevisedDomicileScope = (typeof REVISED_DOMICILE_SCOPES)[number];

export const REVISED_DOMICILE_SCOPE_LABEL: Record<
    RevisedDomicileScope,
    string
> = {
    DALAM_KOTA: 'Dalam Kota / Dalam Wilayah',
    LUAR_WILAYAH: 'Luar Wilayah (Luar Kota/Kabupaten)',
};

export const revisedDomicileSchema = z.object({
    scope: z.enum(REVISED_DOMICILE_SCOPES),
    puskesmasId: z.uuid().optional(),
    provinsi: z.string().trim().min(2, 'Provinsi wajib diisi').max(100),
    kota: z.string().trim().min(2, 'Kota/Kabupaten wajib diisi').max(100),
    kecamatan: z.string().trim().min(2, 'Kecamatan wajib diisi').max(100),
    kelurahan: z.string().trim().min(2, 'Kelurahan/Desa wajib diisi').max(120),
    rt: z
        .string()
        .trim()
        .max(32)
        .optional()
        .transform((v) => normalizeRtRw(v)),
    rw: z
        .string()
        .trim()
        .max(32)
        .optional()
        .transform((v) => normalizeRtRw(v)),
    patientAddress: z
        .string()
        .trim()
        .max(400, 'Alamat maksimal 400 karakter')
        .optional()
        .transform((v) => (v && v.length > 0 ? v : undefined))
        .refine(
            (v) => v === undefined || v.length >= 5,
            'Alamat jalan minimal 5 karakter jika diisi',
        ),
});

export type RevisedDomicileInput = z.infer<typeof revisedDomicileSchema>;

export type CurrentDomicileSnapshot = {
    patientAddress?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    provinsi?: string | null;
    rt?: string | null;
    rw?: string | null;
};

export type PuskesmasWithCoverageOption = {
    id: string;
    name: string;
    city?: string | null;
    kelurahanList?: string[] | null;
};

function cleanDisplayPart(val?: string | null): string | null {
    const trimmed = (val ?? '').trim();
    if (!trimmed || trimmed === '-' || trimmed === '—') return null;
    return trimmed;
}

export function formatDomicileSummary(d: CurrentDomicileSnapshot): string {
    const parts: string[] = [];
    const kel = cleanDisplayPart(d.kelurahan);
    const kec = cleanDisplayPart(d.kecamatan);
    const kota = cleanDisplayPart(d.kota);
    const prov = cleanDisplayPart(d.provinsi);
    const rt = cleanDisplayPart(d.rt);
    const rw = cleanDisplayPart(d.rw);

    if (kel) parts.push(`Kel. ${kel}`);
    if (kec) parts.push(`Kec. ${kec}`);
    if (kota) parts.push(kota);
    if (prov) parts.push(prov);

    let result = parts.join(', ');
    if (rt || rw) {
        const rtRw = `RT ${rt ?? '-'}/RW ${rw ?? '-'}`;
        result = result ? `${result} (${rtRw})` : rtRw;
    }
    return result || '—';
}

export function formatRevisedDomicileChangeNote(
    before: CurrentDomicileSnapshot,
    after: RevisedDomicileInput,
): string {
    const scopeLabel =
        after.scope === 'LUAR_WILAYAH' ? 'Luar Wilayah' : 'Dalam Kota';
    const beforeShort = formatDomicileSummary(before);
    const afterShort = formatDomicileSummary({
        kelurahan: after.kelurahan,
        kecamatan: after.kecamatan,
        kota: after.kota,
        provinsi: after.provinsi,
        rt: after.rt ?? null,
        rw: after.rw ?? null,
    });
    return `[Revisi Alamat — ${scopeLabel}] ${beforeShort} -> ${afterShort}`;
}

export function findMatchingPuskesmasIdByKelurahan(
    kelurahanName: string | null | undefined,
    puskesmasOptions: PuskesmasWithCoverageOption[],
): string {
    const needle = (kelurahanName ?? '').trim().toLowerCase();
    if (!needle) return '';
    const match = puskesmasOptions.find((p) =>
        (p.kelurahanList ?? []).some(
            (k) => k.trim().toLowerCase() === needle,
        ),
    );
    return match?.id ?? '';
}

export function appendReasonWithRevision(
    baseReason: string,
    summaryNote: string,
    maxLength = 1000,
): string {
    const cleanBase = baseReason.trim();
    const cleanSummary = summaryNote.trim();
    if (!cleanSummary) return cleanBase.slice(0, maxLength);
    if (!cleanBase) return cleanSummary.slice(0, maxLength);
    const combined = `${cleanBase}\n${cleanSummary}`;
    if (combined.length <= maxLength) return combined;
    const room = Math.max(0, maxLength - cleanSummary.length - 4);
    return `${cleanBase.slice(0, room)}...\n${cleanSummary}`.slice(0, maxLength);
}
