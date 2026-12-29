import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import { leptoWeeklyMonitoringSchema } from '@/lib/domain/lepto-contracts';
import {
    listLeptoWeeklyMonitorings,
    saveLeptoWeeklyMonitoring,
} from '@/lib/domain/lepto-weekly';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'lepto:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat laporan mingguan Lepto.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const yearParam = Number(sp.get('year') ?? '');
    const year = Number.isFinite(yearParam) && yearParam > 2000 ? yearParam : undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '30') || 30));

    const res = await listLeptoWeeklyMonitorings(actor, { year, page, perPage });
    return apiJson(res);
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        (!hasPermission(actor.permissions, 'lepto:create') &&
            !hasPermission(actor.permissions, 'lepto:update'))
    ) {
        return apiError(
            'Anda tidak memiliki izin menyimpan laporan mingguan Lepto.',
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

        const parsed = leptoWeeklyMonitoringSchema.safeParse(body);
        if (!parsed.success) {
            return apiError(
                parsed.error.issues[0]?.message ?? 'Data laporan mingguan tidak valid.',
                400,
                'VALIDATION_ERROR',
                { issues: parsed.error.issues },
            );
        }

        const res = await saveLeptoWeeklyMonitoring(actor, parsed.data);
        if (!res.ok) return apiError(res.error, 400, 'SAVE_WEEKLY_FAILED');
        return apiJson(res, 201);
    });
}
