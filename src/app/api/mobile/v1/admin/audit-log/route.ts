import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { listAuditLogs } from '@/lib/domain/queries';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (!hasPermission(actor.permissions, 'admin:view')) {
        return apiError('Akses audit log ditolak.', 403, 'FORBIDDEN');
    }

    const sp = new URL(request.url).searchParams;
    const q = sp.get('q')?.trim() || undefined;
    const action = sp.get('action')?.trim() || undefined;
    const page = Number(sp.get('page') ?? '1') || 1;
    const perPage = Math.min(50, Math.max(1, Number(sp.get('perPage') ?? '30') || 30));

    const res = await listAuditLogs(page, perPage, { q, action });
    return apiJson(res);
}
