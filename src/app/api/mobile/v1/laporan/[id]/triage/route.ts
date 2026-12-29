import { z } from 'zod';
import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { reassignReport } from '@/lib/domain/actions';
import {
    disposeCrossBorder,
    submitDraftReport,
    transitionReport,
    type Transition,
} from '@/lib/domain/report-detail';
import { revisedDomicileSchema } from '@/lib/domain/revised-domicile-contracts';
import { hasPermission } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

const triageSchema = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('SUBMIT_DRAFT'),
    }),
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
        category: z.enum(['OUT_OF_AREA', 'WRONG_DATA', 'OTHER']).optional(),
        revisedDomicile: revisedDomicileSchema.optional(),
    }),
    z.object({
        action: z.literal('REASSIGN'),
        puskesmasId: z.uuid('Pilih Puskesmas tujuan.'),
        note: z.string().max(1000).optional(),
        revisedDomicile: revisedDomicileSchema.optional(),
    }),
    z.object({
        action: z.literal('DISPOSE_CROSS_BORDER'),
        note: z
            .string()
            .trim()
            .min(5, 'Catatan disposisi wajib diisi minimal 5 karakter.')
            .max(1000),
        targetCity: z.string().trim().max(120).optional(),
        revisedDomicile: revisedDomicileSchema.optional(),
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
        if (input.action === 'SUBMIT_DRAFT') {
            const sub = await submitDraftReport(actor, id);
            if (!sub.ok) return apiError(sub.error, 400, 'SUBMIT_FAILED');
            return apiJson(sub);
        }

        if (input.action === 'REASSIGN') {
            const re = await reassignReport(
                actor,
                id,
                input.puskesmasId,
                input.revisedDomicile,
            );
            if (!re.ok) {
                const status =
                    re.error === 'FORBIDDEN'
                        ? 403
                        : re.error === 'NOT_FOUND'
                          ? 404
                          : 400;
                return apiError(re.message, status, re.error);
            }
            return apiJson({ ok: true });
        }

        const result =
            input.action === 'DISPOSE_CROSS_BORDER'
                ? await disposeCrossBorder(
                      actor,
                      id,
                      input.note,
                      input.targetCity,
                      input.revisedDomicile,
                  )
                : await transitionReport(
                      actor,
                      id,
                      input.action as Transition,
                      input.note,
                      input.action === 'REJECT' && input.revisedDomicile
                          ? { revisedDomicile: input.revisedDomicile }
                          : undefined,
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
