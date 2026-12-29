import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { getGhprStats, listGhprReports } from '@/lib/domain/ghpr';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    const perms = actor.permissions ?? [];
    if (
        !hasPermission(perms, 'ghpr_hewan:view') &&
        !hasPermission(perms, 'ghpr:view')
    ) {
        return apiError(
            'Anda tidak memiliki izin melihat pemantauan HPR.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const filter = sp.get('filter') ?? 'belum';
    const tab: 'pemantauan_selesai' | 'semua' | 'pemantauan_belum' =
        filter === 'selesai'
            ? 'pemantauan_selesai'
            : filter === 'semua'
              ? 'semua'
              : 'pemantauan_belum';
    const q = sp.get('q')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '30') || 30));

    const [list, stats] = await Promise.all([
        listGhprReports(actor, {
            tab,
            excludeDrafts: true,
            search: q,
            page,
            perPage,
        }),
        getGhprStats(actor, { excludeDrafts: true }),
    ]);

    return apiJson({ ...list, stats });
}
