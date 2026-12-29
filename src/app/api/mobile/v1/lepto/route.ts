import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { createLeptoReportSchema } from '@/lib/domain/lepto-contracts';
import {
    createLeptoReport,
    getLeptoStats,
    listLeptoReports,
} from '@/lib/domain/lepto';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'lepto:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat kasus Leptospirosis.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const tabRaw = sp.get('tab')?.trim();
    const tab =
        tabRaw &&
        ['semua', 'tindakan', 'lintas_wilayah', 'klb'].includes(tabRaw)
            ? (tabRaw as 'semua' | 'tindakan' | 'lintas_wilayah' | 'klb')
            : undefined;
    const status = sp.get('status')?.trim() || undefined;
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(
        50,
        Math.max(1, Number(sp.get('perPage') ?? '25') || 25),
    );

    const [list, stats] = await Promise.all([
        listLeptoReports(actor, { tab, status, search: q, page, perPage }),
        getLeptoStats(actor),
    ]);

    return apiJson({ ...list, stats });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'lepto:create')
    ) {
        return apiError(
            'Anda tidak memiliki izin membuat kasus Leptospirosis.',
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

        const parsed = createLeptoReportSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data Leptospirosis tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const res = await createLeptoReport(actor, parsed.data);
        if (!res.ok) return apiError(res.error, 400, 'CREATE_LEPTO_FAILED');
        return apiJson(res, 201);
    });
}
