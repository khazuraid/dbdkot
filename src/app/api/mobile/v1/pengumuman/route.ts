import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    createAnnouncement,
    listAllAnnouncements,
} from '@/lib/domain/announcements';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'pengumuman:view')) {
        return apiError('Tidak memiliki izin melihat pengumuman.', 403, 'FORBIDDEN');
    }

    const rows = await listAllAnnouncements(actor);
    return apiJson({ rows });
}

export async function POST(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (
        actor.isReadOnly ||
        !hasPermission(actor.permissions, 'pengumuman:create')
    ) {
        return apiError('Tidak memiliki izin membuat pengumuman.', 403, 'FORBIDDEN');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }
        const res = await createAnnouncement(actor, body);
        if (!res.ok) return apiError(res.error, 400, 'CREATE_FAILED');
        return apiJson(res, 201);
    });
}
