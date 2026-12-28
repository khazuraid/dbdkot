import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    disposeCrossBorder,
    transitionReport,
    type Transition,
} from '@/lib/domain/report-detail';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

const triageSchema = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('ACCEPT'),
        note: z.string().max(1000).optional(),
    }),
    z.object({
        action: z.literal('START_PE'),
        note: z.string().max(1000).optional(),
    }),
    z.object({
        action: z.literal('REJECT'),
        note: z
            .string()
            .trim()
            .min(5, 'Catatan alasan penolakan wajib diisi minimal 5 karakter.')
            .max(1000),
    }),
    z.object({
        action: z.literal('DISPOSE_CROSS_BORDER'),
        note: z
            .string()
            .trim()
            .min(5, 'Catatan disposisi wajib diisi minimal 5 karakter.')
            .max(1000),
        targetCity: z.string().trim().max(120).optional(),
    }),
]);

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'dbd:update')) {
        return apiError(
            'Anda tidak memiliki izin mengubah status laporan.',
            403,
            'FORBIDDEN',
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Laporan tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const parsed = triageSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Aksi triase tidak valid.',
                400,
                'VALIDATION_ERROR',
            );
        }

        const input = parsed.data;
        const result =
            input.action === 'DISPOSE_CROSS_BORDER'
                ? await disposeCrossBorder(
                      actor,
                      id,
                      input.note,
                      input.targetCity,
                  )
                : await transitionReport(
                      actor,
                      id,
                      input.action as Transition,
                      input.note,
                  );

        if (!result.ok) {
            const statusMap: Record<string, number> = {
                FORBIDDEN: 403,
                NOT_FOUND: 404,
                ILLEGAL_STATE: 409,
                NOTE_REQUIRED: 400,
                INVALID_REVISED_DOMICILE: 400,
            };
            return apiError(
                result.error ?? `Aksi gagal: ${result.reason}`,
                statusMap[result.reason] ?? 400,
                result.reason,
            );
        }

        return apiJson(result);
    });
}
