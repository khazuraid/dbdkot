import { apiError, apiJson, requireApiActor } from '@/lib/api-auth';
import { withIdempotency } from '@/lib/api-idempotency';
import {
    approveAccount,
    deleteAccount,
    rejectAccount,
    setAccountActive,
    updateAccount,
} from '@/lib/domain/accounts';
import { updateAccountSchema } from '@/lib/domain/form-contracts';
import { hasPermission, type RoleProfile } from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:update')) {
        return apiError('Tidak memiliki izin aksi akun.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Akun tidak ditemukan.', 404, 'NOT_FOUND');
    }

    return withIdempotency(request, actor.userId, async () => {
        let body: Record<string, unknown>;
        try {
            body = (await request.json()) as Record<string, unknown>;
        } catch {
            return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
        }

        const action = String(body.action ?? '');
        if (action === 'APPROVE') {
            const roleProfiles = Array.isArray(body.roleProfiles)
                ? (body.roleProfiles as RoleProfile[])
                : undefined;
            const res = await approveAccount(
                actor,
                id,
                undefined,
                (body.institutionId as string | null | undefined) ?? null,
                undefined,
                roleProfiles?.[0] ?? null,
                undefined,
                roleProfiles,
            );
            return res.ok ? apiJson(res) : apiError(`Gagal: ${res.error}`, 400, res.error);
        }
        if (action === 'REJECT') {
            const res = await rejectAccount(actor, id);
            return res.ok ? apiJson(res) : apiError(`Gagal: ${res.error}`, 400, res.error);
        }
        if (action === 'SET_ACTIVE') {
            const res = await setAccountActive(actor, id, Boolean(body.isActive));
            return res.ok ? apiJson(res) : apiError(`Gagal: ${res.error}`, 400, res.error);
        }
        return apiError(`Aksi tidak dikenal: ${action}`, 400, 'UNKNOWN_ACTION');
    });
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:update')) {
        return apiError('Tidak memiliki izin mengubah akun.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Akun tidak ditemukan.', 404, 'NOT_FOUND');
    }

    let body: Record<string, unknown>;
    try {
        body = (await request.json()) as Record<string, unknown>;
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const parsed = updateAccountSchema.safeParse({ ...body, userId: id });
    if (!parsed.success) {
        return apiError(
            parsed.error.issues[0]?.message ?? 'Data akun tidak valid.',
            400,
            'VALIDATION_ERROR',
        );
    }

    const res = await updateAccount(actor, parsed.data);
    return res.ok ? apiJson(res) : apiError(`Gagal: ${res.error}`, 400, res.error);
}

export async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor } = authResult.context;
    if (actor.isReadOnly || !hasPermission(actor.permissions, 'admin:delete')) {
        return apiError('Tidak memiliki izin menghapus akun.', 403, 'FORBIDDEN');
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return apiError('Akun tidak ditemukan.', 404, 'NOT_FOUND');
    }

    const res = await deleteAccount(actor, id);
    return res.ok ? apiJson({ ok: true }) : apiError(`Gagal: ${res.error}`, 400, res.error);
}
