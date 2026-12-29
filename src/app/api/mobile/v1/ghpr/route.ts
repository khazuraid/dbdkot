import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { createGhprReportSchema } from '@/lib/domain/ghpr-contracts';
import {
    createGhprReport,
    getGhprStats,
    listGhprReports,
} from '@/lib/domain/ghpr';
import type { GhprReportStatus } from '@/lib/domain/ghpr-labels';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];
    if (
        !hasPermission(perms, 'ghpr:view') &&
        !hasPermission(perms, 'ghpr_hewan:view')
    ) {
        return apiError(
            'Anda tidak memiliki izin melihat kasus GHPR.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const tabRaw = sp.get('tab')?.trim();
    const tab =
        tabRaw &&
        [
            'semua',
            'tindakan',
            'lintas_wilayah',
            'pemantauan_belum',
            'pemantauan_selesai',
            'pemantauan_alert',
        ].includes(tabRaw)
            ? (tabRaw as
                  | 'semua'
                  | 'tindakan'
                  | 'lintas_wilayah'
                  | 'pemantauan_belum'
                  | 'pemantauan_selesai'
                  | 'pemantauan_alert')
            : undefined;
    const statusRaw = sp.get('status')?.trim() || undefined;
    const status = (
        tabRaw === 'draf' ? 'DRAFT' : statusRaw
    ) as GhprReportStatus | undefined;
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(
        50,
        Math.max(1, Number(sp.get('perPage') ?? '25') || 25),
    );

    const [list, stats] = await Promise.all([
        listGhprReports(actor, { tab, status, search: q, page, perPage }),
        getGhprStats(actor),
    ]);

    return apiJson({ ...list, stats });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'ghpr:create')) {
        return apiError(
            'Anda tidak memiliki izin membuat laporan GHPR.',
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

        const parsed = createGhprReportSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data GHPR tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const res = await createGhprReport(actor, parsed.data);
        if (!res.ok) {
            return apiError(res.error, 400, 'CREATE_GHPR_FAILED');
        }

        return apiJson(res, 201);
    });
}
