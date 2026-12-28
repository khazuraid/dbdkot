import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { listNotifications } from '@/lib/domain/queries';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'notif:view')) {
        return apiError(
            'Anda tidak memiliki izin melihat notifikasi.',
            403,
            'FORBIDDEN',
        );
    }

    const sp = new URL(request.url).searchParams;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '25') || 25));
    const unreadOnly = sp.get('unreadOnly') === 'true';

    const data = await listNotifications(actor.userId, page, perPage, {
        unreadOnly,
    });

    return apiJson(data);
}
