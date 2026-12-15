import { connection } from 'next/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from './auth';
import {
    canAccessDbd,
    canAccessGhpr,
    defaultHomeFor,
    effectiveProgramScope,
    type ProgramScope,
    type Role,
} from './roles';

export type Actor = {
    userId: string;
    role: Role;
    programScope: ProgramScope;
    institutionId: string | null;
    email: string;
};

/**
 * Resolves the caller from the better-auth session. Roles and program scopes are
 * read from the database, never from a request header.
 *
 * Deliberately renders per request: patient data must never come from a
 * prerendered or cached shell, so every screen that calls this calls
 * `connection()` and is dynamic by fact rather than by config flag.
 */
export async function requireActor(): Promise<Actor> {
    await connection();

    let session;
    try {
        session = await auth.api.getSession({ headers: await headers() });
    } catch {
        redirect('/masuk');
    }

    if (!session?.user) {
        redirect('/masuk');
    }

    const user = session.user as typeof session.user & {
        role?: Role;
        programScope?: ProgramScope;
        institutionId?: string | null;
        isActive?: boolean;
        status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    };

    if (user.isActive === false) {
        redirect('/masuk?error=disabled');
    }

    if (user.status && user.status !== 'APPROVED') {
        redirect('/masuk?error=pending');
    }

    const role = (user.role ?? 'PUSKESMAS') as Role;

    return {
        userId: user.id,
        role,
        programScope: effectiveProgramScope(role, user.programScope),
        institutionId: user.institutionId ?? null,
        email: user.email,
    };
}

export async function requireRole(...allowed: Role[]): Promise<Actor> {
    const actor = await requireActor();

    if (!allowed.includes(actor.role)) {
        redirect(
            `${defaultHomeFor(actor.role, actor.programScope)}?error=unauthorized`,
        );
    }

    return actor;
}

/**
 * Enforces both role membership (if specified) and program scope (`DBD` vs `GHPR`).
 */
export async function requireProgram(
    program: 'DBD' | 'GHPR',
    ...allowedRoles: Role[]
): Promise<Actor> {
    const actor = await requireActor();

    if (allowedRoles.length > 0 && !allowedRoles.includes(actor.role)) {
        redirect(
            `${defaultHomeFor(actor.role, actor.programScope)}?error=unauthorized`,
        );
    }

    const permitted =
        program === 'DBD'
            ? canAccessDbd(actor.role, actor.programScope)
            : canAccessGhpr(actor.role, actor.programScope);

    if (!permitted) {
        redirect(
            `${defaultHomeFor(actor.role, actor.programScope)}?error=unauthorized`,
        );
    }

    return actor;
}

/**
 * Tenant scoping (C6). DINKES and ADMIN see everything; PUSKESMAS and
 * RUMAH_SAKIT are confined to their own institution.
 */
export function scopeToInstitution(actor: Actor): string | null {
    if (actor.role === 'ADMIN' || actor.role === 'DINKES') {
        return null;
    }

    if (!actor.institutionId) {
        return '00000000-0000-0000-0000-000000000000';
    }

    return actor.institutionId;
}
