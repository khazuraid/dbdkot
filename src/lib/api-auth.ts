import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions, users } from '@/db/schema';
import { auth } from './auth';
import { getRolePermissionsMap } from './domain/role-permissions';
import {
    accountNeedsInstitutionSelection,
    accountNeedsWhatsAppNumber,
    deriveBaseRoleFromProfiles,
    hasAnyWritePermission,
    inferRoleProfiles,
    resolveEffectivePermissions,
} from './permissions';
import {
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from './roles';
import type { Actor } from './session';

export type ApiActorContext = {
    actor: Actor;
    userName: string;
    username: string | null;
    institutionName: string | null;
    whatsappPhone: string | null;
    needsInstitution: boolean;
    needsWhatsApp: boolean;
};

export type ApiActorResult =
    | { ok: true; context: ApiActorContext }
    | { ok: false; response: NextResponse };

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export function apiJson<T>(data: T, status = 200, extraHeaders?: HeadersInit) {
    return NextResponse.json(data, {
        status,
        headers: {
            ...NO_STORE_HEADERS,
            ...extraHeaders,
        },
    });
}

export function apiError(
    error: string,
    status: number,
    code: string,
    extra?: Record<string, unknown>,
) {
    return apiJson({ error, code, ...extra }, status);
}

/**
 * Resolves the caller from a Better Auth cookie OR Bearer token header for
 * `/api/mobile/v1/*` JSON endpoints. Unlike `requireActor()`, this never
 * invokes Next.js `redirect()` — it returns explicit JSON error responses
 * (401 / 403 / 428) so native Android clients can handle auth flows cleanly.
 */
export async function requireApiActor(
    request: Request,
    opts?: {
        allowMissingInstitution?: boolean;
        allowMissingWhatsApp?: boolean;
    },
): Promise<ApiActorResult> {
    let session: Awaited<ReturnType<typeof auth.api.getSession>>;
    try {
        session = await auth.api.getSession({ headers: request.headers });
    } catch {
        return {
            ok: false,
            response: apiError(
                'Sesi tidak valid atau telah berakhir.',
                401,
                'UNAUTHENTICATED',
            ),
        };
    }

    if (!session?.user) {
        return {
            ok: false,
            response: apiError(
                'Silakan masuk terlebih dahulu.',
                401,
                'UNAUTHENTICATED',
            ),
        };
    }

    const sessionUser = session.user as typeof session.user & {
        username?: string | null;
        role?: Role;
        programScope?: ProgramScope;
        institutionId?: string | null;
        isActive?: boolean;
        status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    };

    if (sessionUser.isActive === false) {
        return {
            ok: false,
            response: apiError(
                'Akun Anda sedang dinonaktifkan. Hubungi Dinas Kesehatan.',
                403,
                'ACCOUNT_DISABLED',
            ),
        };
    }

    if (sessionUser.status && sessionUser.status !== 'APPROVED') {
        return {
            ok: false,
            response: apiError(
                'Akun belum disetujui administrator. Hubungi Dinas Kesehatan.',
                403,
                'ACCOUNT_PENDING',
            ),
        };
    }

    await ensureDatabaseSchema();
    const [profileRows, templateByProfile] = await Promise.all([
        getDb()
            .select({
                name: users.name,
                username: users.username,
                role: users.role,
                programScope: users.programScope,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
                customPermissions: users.customPermissions,
                whatsappPhone: users.whatsappPhone,
                institutionId: users.institutionId,
                existingInstitutionId: institutions.id,
                existingInstitutionName: institutions.name,
                isActive: users.isActive,
                status: users.status,
            })
            .from(users)
            .leftJoin(institutions, eq(institutions.id, users.institutionId))
            .where(eq(users.id, sessionUser.id))
            .limit(1)
            .catch(() => []),
        getRolePermissionsMap().catch(() => undefined),
    ]);

    const dbUser = profileRows[0];
    if (dbUser && dbUser.isActive === false) {
        return {
            ok: false,
            response: apiError(
                'Akun Anda sedang dinonaktifkan. Hubungi Dinas Kesehatan.',
                403,
                'ACCOUNT_DISABLED',
            ),
        };
    }
    if (dbUser && dbUser.status && dbUser.status !== 'APPROVED') {
        return {
            ok: false,
            response: apiError(
                'Akun belum disetujui administrator. Hubungi Dinas Kesehatan.',
                403,
                'ACCOUNT_PENDING',
            ),
        };
    }

    const storedRole = (dbUser?.role ?? sessionUser.role ?? 'PUSKESMAS') as Role;
    const storedProfile = dbUser?.roleProfile ?? null;
    const storedProfiles = dbUser?.roleProfiles ?? null;
    const customPermissions = dbUser?.customPermissions ?? null;
    const roleProfiles = inferRoleProfiles(
        storedRole,
        storedProfiles,
        storedProfile,
    );
    const role: Role =
        storedRole === 'ADMIN'
            ? 'ADMIN'
            : deriveBaseRoleFromProfiles(roleProfiles);
    const programScope = effectiveProgramScope(
        role,
        dbUser?.programScope ?? sessionUser.programScope,
    );
    const effectiveInstitutionId = dbUser
        ? (dbUser.existingInstitutionId ?? null)
        : (sessionUser.institutionId ?? null);

    const needsInstitution = accountNeedsInstitutionSelection({
        role,
        roleProfiles,
        institutionId: effectiveInstitutionId,
    });
    const needsWhatsApp =
        Boolean(dbUser) && accountNeedsWhatsAppNumber(dbUser?.whatsappPhone);

    if (
        (!opts?.allowMissingInstitution && needsInstitution) ||
        (!opts?.allowMissingWhatsApp && needsWhatsApp)
    ) {
        return {
            ok: false,
            response: apiError(
                'Lengkapi data institusi dan nomor WhatsApp terlebih dahulu.',
                428,
                'NEEDS_ONBOARDING',
                { needsInstitution, needsWhatsApp },
            ),
        };
    }

    const permissions = resolveEffectivePermissions({
        role,
        roleProfile: storedProfile,
        roleProfiles: storedProfiles,
        programScope,
        customPermissions,
        templateByProfile,
    });

    return {
        ok: true,
        context: {
            actor: {
                userId: sessionUser.id,
                role,
                roleProfile: roleProfiles[0],
                roleProfiles,
                permissions,
                isReadOnly: !hasAnyWritePermission(permissions),
                programScope,
                institutionId: effectiveInstitutionId,
                email: sessionUser.email,
            },
            userName: dbUser?.name ?? sessionUser.name ?? sessionUser.email,
            username: dbUser?.username ?? sessionUser.username ?? null,
            institutionName: dbUser?.existingInstitutionName ?? null,
            whatsappPhone: dbUser?.whatsappPhone ?? null,
            needsInstitution,
            needsWhatsApp,
        },
    };
}
