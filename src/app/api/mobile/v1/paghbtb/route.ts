import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { createPaghbtbReportSchema } from '@/lib/domain/paghbtb-contracts';
import {
    createPaghbtbReport,
    getPaghbtbStats,
    listPaghbtbReports,
} from '@/lib/domain/paghbtb';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'paghbtb:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat kasus PAGHBTB.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const tab = sp.get('tab')?.trim() || 'all';
    const status = sp.get('status')?.trim() || undefined;
    const search = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const limit = Math.min(50, Math.max(10, Number(sp.get('perPage') ?? '25') || 25));

    const [list, stats] = await Promise.all([
        listPaghbtbReports(actor, { tab, status, search, page, limit }),
        getPaghbtbStats(actor),
    ]);

    return apiJson({ rows: list.items, total: list.total, page: list.page, stats });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'paghbtb:create')
    ) {
        return apiError(
            'Anda tidak memiliki izin membuat kasus PAGHBTB.',
            403,
            'FORBIDDEN',
        );
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const parsed = createPaghbtbReportSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ??
                    'Data PAGHBTB tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        try {
            const res = await createPaghbtbReport(actor, body);
            return apiJson({ ok: true, id: res.id, reportNumber: res.reportNumber }, 201);
        } catch (err) {
            return apiError(
                err instanceof Error ? err.message : 'Gagal membuat kasus PAGHBTB.',
                400,
                'CREATE_PAGHBTB_FAILED',
            );
        }
    });
}
