import {
    and,
    asc,
    count,
    desc,
    eq,
    ilike,
    inArray,
    ne,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { getDb } from '@/db';
import {
    assetRequests,
    assets,
    assetTransactions,
    institutions,
    kelurahan,
    systemSettings,
    users,
} from '@/db/schema';
import { audit } from '@/lib/audit';
import type { BoundaryGeoJson } from '@/lib/geo/boundary-schema';
import {
    hasPermission,
    roleProfilesInstitutionFilter,
} from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import { escapeLike, isValidUuid } from '@/lib/security';
import { type Actor, scopeToInstitution } from '@/lib/session';
import type {
    AssetInput,
    InstitutionInput,
    KelurahanInput,
    PuskesmasKelurahanRtRwInput,
} from './form-contracts';
import { canRoleWriteAssets } from './report-labels';

/**
 * Reads and writes for the screens an administrator keeps by hand: institutions
 * (with the kelurahan coverage that decides report assignment), kelurahan, and
 * assets. The flows they feed — report assignment, PE, approval — keep their
 * own modules; this one never writes a report.
 *
 * Every write is audited with the before/after of the fields that changed, so
 * "who edited the puskesmas coverage" is answerable from audit_logs alone.
 */

export type WriteResult<
    E extends string = 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT',
> = { ok: true; id: string } | { ok: false; error: E; message: string };

export type ListQuery = { q?: string; page?: number; perPage?: number };

function pageOf(q: ListQuery, defaultSize = 25) {
    const size = Math.min(100, Math.max(1, q.perPage ?? defaultSize));
    const page = Math.max(1, Math.floor(q.page ?? 1));
    return { size, page, offset: (page - 1) * size };
}

/**
 * An administratively-kept table belongs to ADMIN and DINKES.
 *
 * `requireRole` on the page that rendered the form is decoration — a server
 * action is a public POST endpoint — so the check has to live here, on the
 * write itself. DINKES is included because it is the tier that maintains the
 * facility list operationally; the account roster stays ADMIN-only in its own
 * module.
 */
const REGISTRY_EDITORS: Role[] = ['ADMIN', 'DINKES'];

function isAdmin(actor: Actor) {
    if (actor.permissions) {
        return (
            hasPermission(actor.permissions, 'master:create') ||
            hasPermission(actor.permissions, 'master:update') ||
            hasPermission(actor.permissions, 'master:delete')
        );
    }
    return REGISTRY_EDITORS.includes(actor.role);
}

function duplicate(error: unknown) {
    return (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
    );
}

/** `undefined` in the input means "leave as is" on update, NULL on create. */
function changedFields<T extends Record<string, unknown>>(
    before: T,
    after: Partial<T>,
) {
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(after) as (keyof T)[]) {
        const next = after[key];
        if (next === undefined) continue;
        if (JSON.stringify(before[key]) !== JSON.stringify(next)) {
            changes[String(key)] = { from: before[key], to: next };
        }
    }
    return changes;
}

/* ── institusi ─────────────────────────────────────────────────────────── */

export type InstitutionTypeFilter =
    'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINAS_KESEHATAN';

export async function listInstitutionsPaged(
    q: ListQuery & { type?: InstitutionTypeFilter } = {},
) {
    const db = getDb();
    const { size, page, offset } = pageOf(q);
    const search = q.q?.trim();
    const conditions: SQL[] = [];
    if (search) {
        const pattern = `%${escapeLike(search)}%`;
        const searchCond = or(
            ilike(institutions.name, pattern),
            ilike(institutions.city, pattern),
        );
        if (searchCond) conditions.push(searchCond);
    }
    if (q.type) {
        conditions.push(eq(institutions.type, q.type));
    }
    const where: SQL | undefined =
        conditions.length > 0 ? and(...conditions) : undefined;

    const [rawRows, [totals], [summaryRow], [noActiveUserRow]] =
        await Promise.all([
            db
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    type: institutions.type,
                    city: institutions.city,
                    province: institutions.province,
                    // Selected because the edit dialog seeds from these: a form
                    // field with no stored value in the row it seeds from saves
                    // blank, which is how an edit used to erase them.
                    address: institutions.address,
                    phoneNumber: institutions.phoneNumber,
                    latitude: institutions.latitude,
                    longitude: institutions.longitude,
                    kelurahanList: institutions.kelurahanList,
                    isRabiesCenter: institutions.isRabiesCenter,
                    isActive: institutions.isActive,
                })
                .from(institutions)
                .where(where)
                .orderBy(institutions.name)
                .limit(size)
                .offset(offset),
            db.select({ n: count() }).from(institutions).where(where),
            db
                .select({
                    total: count(),
                    puskesmas:
                        sql<number>`count(*) filter (where ${institutions.type} = 'PUSKESMAS')`.mapWith(
                            Number,
                        ),
                    rumahSakit:
                        sql<number>`count(*) filter (where ${institutions.type} = 'RUMAH_SAKIT')`.mapWith(
                            Number,
                        ),
                    uncoveredPuskesmas:
                        sql<number>`count(*) filter (where ${institutions.type} = 'PUSKESMAS' and ${institutions.isActive} = true and coalesce(array_length(${institutions.kelurahanList}, 1), 0) = 0)`.mapWith(
                            Number,
                        ),
                })
                .from(institutions),
            db
                .select({
                    n: sql<number>`count(*)`.mapWith(Number),
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                        sql`not exists (
                            select 1 from users u
                            where u.institution_id = ${institutions.id}
                              and u.is_active = true
                              and u.status = 'APPROVED'
                        )`,
                    ),
                ),
        ]);

    // Aggregate account counts in a dedicated GROUP BY query rather than a
    // correlated subquery: Drizzle omits the table prefix on single-table
    // columns, which previously bound `id` to `users.id` and returned 0.
    const instIds = rawRows.map((r) => r.id);
    const userCountRows =
        instIds.length > 0
            ? await db
                  .select({
                      institutionId: users.institutionId,
                      n: count(),
                  })
                  .from(users)
                  .where(inArray(users.institutionId, instIds))
                  .groupBy(users.institutionId)
            : [];
    const userCountByInst = new Map<string, number>();
    for (const u of userCountRows) {
        if (u.institutionId) {
            userCountByInst.set(u.institutionId, Number(u.n));
        }
    }

    const rows = rawRows.map((r) => ({
        ...r,
        userCount: userCountByInst.get(r.id) ?? 0,
    }));

    return {
        rows,
        page,
        perPage: size,
        total: Number(totals?.n ?? 0),
        summary: {
            total: Number(summaryRow?.total ?? 0),
            puskesmas: Number(summaryRow?.puskesmas ?? 0),
            rumahSakit: Number(summaryRow?.rumahSakit ?? 0),
            uncoveredPuskesmas: Number(summaryRow?.uncoveredPuskesmas ?? 0),
            puskesmasWithoutActiveUsers: Number(noActiveUserRow?.n ?? 0),
        },
    };
}

/** Every institution, for a picker. Small enough by design (tens, not thousands). */
export async function institutionChoices() {
    return getDb()
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
            isRabiesCenter: institutions.isRabiesCenter,
        })
        .from(institutions)
        .where(eq(institutions.isActive, true))
        .orderBy(institutions.name);
}

export async function listActiveRabiesCenters() {
    const db = getDb();
    const rows = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
            city: institutions.city,
            isRabiesCenter: institutions.isRabiesCenter,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.isActive, true),
                inArray(institutions.type, ['PUSKESMAS', 'RUMAH_SAKIT']),
            ),
        )
        .orderBy(institutions.name);

    return rows;
}

export async function getInstitutionRowById(id: string) {
    if (!isValidUuid(id)) return null;
    const db = getDb();
    const [row] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            type: institutions.type,
            city: institutions.city,
            province: institutions.province,
            address: institutions.address,
            phoneNumber: institutions.phoneNumber,
            latitude: institutions.latitude,
            longitude: institutions.longitude,
            kelurahanList: institutions.kelurahanList,
            isRabiesCenter: institutions.isRabiesCenter,
            isActive: institutions.isActive,
        })
        .from(institutions)
        .where(eq(institutions.id, id))
        .limit(1);

    if (!row) return null;

    const [userCountRow] = await db
        .select({ n: count() })
        .from(users)
        .where(eq(users.institutionId, id));

    return {
        ...row,
        userCount: Number(userCountRow?.n ?? 0),
    };
}

function institutionValues(input: InstitutionInput) {
    return {
        name: input.name.trim(),
        type: input.type,
        address: input.address ?? null,
        city: input.city?.trim() || 'Kota Cirebon',
        province: input.province?.trim() || 'Jawa Barat',
        subDistrict: input.subDistrict ?? null,
        phoneNumber: null,
        phone: null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        kelurahanList:
            input.type === 'PUSKESMAS' ? (input.kelurahanList ?? []) : [],
        isRabiesCenter: Boolean(input.isRabiesCenter),
        isActive: input.isActive ?? true,
    };
}

/**
 * For an UPDATE: only the columns the parsed input actually carries. An absent
 * key means the form did not render that field, not that the operator cleared
 * it, so it must not be written — `undefined` on a value the create path maps
 * to `null` is the difference between "untouched" and "wiped".
 */
function presentValues(input: InstitutionInput) {
    const full = institutionValues(input);
    // Filter on the VALUE, not on key presence: the contract keeps a blanked
    // field as `undefined`, and that is exactly the "operator cleared it"
    // case that must write NULL.
    return Object.fromEntries(
        Object.entries(full).filter(([, value]) => value !== undefined),
    ) as Partial<typeof full>;
}

export async function createInstitution(
    actor: Actor,
    input: InstitutionInput,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const cleanName = input.name.trim();

    try {
        // 1. Cegah duplikasi nama institusi
        const [existingByName] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    ilike(institutions.name, escapeLike(cleanName)),
                    eq(institutions.isActive, true),
                ),
            )
            .limit(1);

        if (existingByName) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: `Institusi dengan nama "${cleanName}" sudah terdaftar.`,
            };
        }

        // 2. Cegah duplikasi wilayah kerja kelurahan
        if (
            input.type === 'PUSKESMAS' &&
            input.kelurahanList &&
            input.kelurahanList.length > 0
        ) {
            const puskesmasRows = await db
                .select({
                    id: institutions.id,
                    name: institutions.name,
                    kelurahanList: institutions.kelurahanList,
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                );

            const conflicts: string[] = [];
            for (const reqKel of input.kelurahanList) {
                const normReq = reqKel.trim().toLowerCase();
                if (!normReq) continue;
                for (const p of puskesmasRows) {
                    const isClaimed = (p.kelurahanList ?? []).some(
                        (k) => k.trim().toLowerCase() === normReq,
                    );
                    if (isClaimed) {
                        conflicts.push(`"${reqKel}" (milik ${p.name})`);
                        break;
                    }
                }
            }

            if (conflicts.length > 0) {
                return {
                    ok: false,
                    error: 'CONFLICT',
                    message: `Wilayah kerja gagal ditambahkan: kelurahan ${conflicts.join(', ')} sudah terdaftar di puskesmas lain.`,
                };
            }
        }

        const [row] = await db
            .insert(institutions)
            .values(institutionValues(input))
            .returning({ id: institutions.id });

        await audit({
            actor,
            action: 'CREATE',
            entityType: 'INSTITUTION',
            entityId: row.id,
            changes: { name: { from: null, to: input.name } },
        });

        return { ok: true, id: row.id };
    } catch (error) {
        console.error('createInstitution failed', error);
        return {
            ok: false,
            error: 'CONFLICT',
            message: 'Institusi gagal dibuat.',
        };
    }
}

export async function updateInstitution(
    actor: Actor,
    id: string,
    input: InstitutionInput,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const [before] = await db
        .select()
        .from(institutions)
        .where(eq(institutions.id, id))
        .limit(1);

    if (!before) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Institusi tidak ditemukan.',
        };
    }

    // 1. Cek duplikasi nama jika nama diubah
    if (input.name) {
        const cleanName = input.name.trim();
        const [existingByName] = await db
            .select({ id: institutions.id })
            .from(institutions)
            .where(
                and(
                    ilike(institutions.name, escapeLike(cleanName)),
                    ne(institutions.id, id),
                    eq(institutions.isActive, true),
                ),
            )
            .limit(1);

        if (existingByName) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: `Institusi dengan nama "${cleanName}" sudah terdaftar.`,
            };
        }
    }

    // 2. Cegah duplikasi wilayah kerja kelurahan dengan puskesmas lain
    if (
        input.type === 'PUSKESMAS' &&
        input.kelurahanList &&
        input.kelurahanList.length > 0
    ) {
        const puskesmasRows = await db
            .select({
                id: institutions.id,
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    ne(institutions.id, id),
                    eq(institutions.isActive, true),
                ),
            );

        const conflicts: string[] = [];
        for (const reqKel of input.kelurahanList) {
            const normReq = reqKel.trim().toLowerCase();
            if (!normReq) continue;
            for (const p of puskesmasRows) {
                const isClaimed = (p.kelurahanList ?? []).some(
                    (k) => k.trim().toLowerCase() === normReq,
                );
                if (isClaimed) {
                    conflicts.push(`"${reqKel}" (milik ${p.name})`);
                    break;
                }
            }
        }

        if (conflicts.length > 0) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: `Wilayah kerja gagal diperbarui: kelurahan ${conflicts.join(', ')} sudah terdaftar di puskesmas lain.`,
            };
        }
    }

    // Only the columns this submit actually carries are written. `toValues` on
    // the edit dialog sends the fields the dialog shows, and a full
    // `set(institutionValues(input))` turned every absent optional into NULL —
    // editing a name silently wiped the stored address, phone and coordinates,
    // and the audit row recorded that wipe. Blanking a field on purpose still
    // works: the form sends '' for it, which lands as NULL. `name`, `type` and
    // `kelurahanList` are always sent, so they are always written.
    const values = presentValues(input);
    const changes = changedFields(before, values);

    if (Object.keys(changes).length === 0) return { ok: true, id };

    await db.update(institutions).set(values).where(eq(institutions.id, id));
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'INSTITUTION',
        entityId: id,
        changes,
    });

    return { ok: true, id };
}

/**
 * Deleting is refused while anything still points at the row: users carry an
 * institution and assets are owned by one, and the FK is `set null` — which
 * would quietly orphan an account instead of telling the operator. Deactivate
 * (`isActive = false`) is the intended retire path and stays available.
 */
export async function deleteInstitution(
    actor: Actor,
    id: string,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const [usage] = await db
        .select({
            users: sql<number>`(select count(*) from ${users} where ${users.institutionId} = ${id})`.mapWith(
                Number,
            ),
            assets: sql<number>`(select count(*) from ${assets} where ${assets.institutionId} = ${id})`.mapWith(
                Number,
            ),
            reports:
                sql<number>`(select count(*) from reports_rs where institution_id = ${id} or assigned_puskesmas_id = ${id})`.mapWith(
                    Number,
                ),
        })
        .from(institutions)
        .where(eq(institutions.id, id))
        .limit(1);

    if (!usage) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Institusi tidak ditemukan.',
        };
    }

    const inUse = usage.users + usage.assets + usage.reports;
    if (inUse > 0) {
        return {
            ok: false,
            error: 'CONFLICT',
            message: `Masih dipakai ${usage.users} akun, ${usage.assets} aset, ${usage.reports} laporan. Nonaktifkan saja, atau pindahkan dulu.`,
        };
    }

    const [row] = await db
        .select({ name: institutions.name })
        .from(institutions)
        .where(eq(institutions.id, id));
    await db.delete(institutions).where(eq(institutions.id, id));
    await audit({
        actor,
        action: 'DELETE',
        entityType: 'INSTITUTION',
        entityId: id,
        changes: { name: { from: row?.name ?? null, to: null } },
    });

    return { ok: true, id };
}

/* ── kelurahan ─────────────────────────────────────────────────────────── */

export type KelurahanOptionWithRtRw = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
    rtCountsByRw: number[] | null;
};

export async function listKelurahanOptions(): Promise<
    KelurahanOptionWithRtRw[]
> {
    const rows = await getDb()
        .select({
            id: kelurahan.id,
            name: kelurahan.name,
            kecamatan: kelurahan.kecamatan,
            kota: kelurahan.kota,
            provinsi: kelurahan.provinsi,
            rtCountsByRw: kelurahan.rtCountsByRw,
        })
        .from(kelurahan)
        .orderBy(kelurahan.name, kelurahan.kecamatan);

    return rows.map((r) => ({
        ...r,
        rtCountsByRw: Array.isArray(r.rtCountsByRw)
            ? r.rtCountsByRw.filter((n) => Number.isInteger(n) && n >= 1)
            : null,
    }));
}

export type HospitalOption = {
    id: string;
    name: string;
    city: string | null;
};

export async function listHospitalOptions(): Promise<HospitalOption[]> {
    return getDb()
        .select({
            id: institutions.id,
            name: institutions.name,
            city: institutions.city,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'RUMAH_SAKIT'),
                eq(institutions.isActive, true),
            ),
        )
        .orderBy(institutions.name);
}

export type PuskesmasKelurahanRtRwItem = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    rtCountsByRw: number[];
    isConfigured: boolean;
};

export type PuskesmasRtRwStatus = {
    institutionName: string | null;
    hasCoverage: boolean;
    isComplete: boolean;
    unmatchedNames: string[];
    kelurahanItems: PuskesmasKelurahanRtRwItem[];
};

function isValidRtCounts(arr: unknown): arr is number[] {
    return (
        Array.isArray(arr) &&
        arr.length >= 1 &&
        arr.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 1)
    );
}

export async function getPuskesmasRtRwStatus(
    institutionId: string | null | undefined,
): Promise<PuskesmasRtRwStatus> {
    if (!institutionId) {
        return {
            institutionName: null,
            hasCoverage: false,
            isComplete: false,
            unmatchedNames: [],
            kelurahanItems: [],
        };
    }

    const db = getDb();
    const [[inst], allKel] = await Promise.all([
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(eq(institutions.id, institutionId))
            .limit(1),
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                rtCountsByRw: kelurahan.rtCountsByRw,
            })
            .from(kelurahan)
            .orderBy(kelurahan.name),
    ]);

    if (inst?.type !== 'PUSKESMAS') {
        return {
            institutionName: inst?.name ?? null,
            hasCoverage: false,
            isComplete: false,
            unmatchedNames: [],
            kelurahanItems: [],
        };
    }

    const coverageNames = (inst.kelurahanList ?? [])
        .map((n) => n.trim())
        .filter(Boolean);
    if (coverageNames.length === 0) {
        return {
            institutionName: inst.name,
            hasCoverage: false,
            isComplete: false,
            unmatchedNames: [],
            kelurahanItems: [],
        };
    }

    const kelByNormName = new Map(
        allKel.map((k) => [k.name.trim().toLowerCase(), k]),
    );
    const unmatchedNames: string[] = [];
    const kelurahanItems: PuskesmasKelurahanRtRwItem[] = [];

    for (const rawName of coverageNames) {
        const match = kelByNormName.get(rawName.toLowerCase());
        if (!match) {
            unmatchedNames.push(rawName);
            continue;
        }
        const rawCounts = match.rtCountsByRw;
        const valid = isValidRtCounts(rawCounts);
        kelurahanItems.push({
            id: match.id,
            name: match.name,
            kecamatan: match.kecamatan,
            kota: match.kota,
            rtCountsByRw: valid ? rawCounts : [],
            isConfigured: valid,
        });
    }

    const isComplete =
        kelurahanItems.length > 0 &&
        unmatchedNames.length === 0 &&
        kelurahanItems.every((item) => item.isConfigured);

    return {
        institutionName: inst.name,
        hasCoverage: kelurahanItems.length > 0,
        isComplete,
        unmatchedNames,
        kelurahanItems,
    };
}

export async function savePuskesmasRtRwConfig(
    actor: Actor,
    input: PuskesmasKelurahanRtRwInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
    const isPuskesmasScoped =
        actor.role === 'PUSKESMAS' ||
        (roleProfilesInstitutionFilter(actor.roleProfiles ?? []) ===
            'PUSKESMAS' &&
            Boolean(actor.institutionId));
    const isPrivileged = actor.role === 'ADMIN' || actor.role === 'DINKES';
    if (!isPuskesmasScoped && !isPrivileged) {
        return {
            ok: false,
            error: 'Hanya akun Puskesmas, Dinkes, atau Admin yang dapat mengatur data RT/RW.',
        };
    }

    const db = getDb();
    let allowedKelurahanIds: Set<string> | null = null;

    if (isPuskesmasScoped) {
        const instId = scopeToInstitution(actor) ?? actor.institutionId;
        const status = await getPuskesmasRtRwStatus(instId);
        if (!status.hasCoverage) {
            return {
                ok: false,
                error: 'Wilayah kerja kelurahan Puskesmas Anda belum diatur oleh Admin/Dinkes.',
            };
        }
        allowedKelurahanIds = new Set(status.kelurahanItems.map((k) => k.id));
        for (const item of input.items) {
            if (!allowedKelurahanIds.has(item.kelurahanId)) {
                return {
                    ok: false,
                    error: 'Terdapat kelurahan di luar wilayah kerja Puskesmas Anda.',
                };
            }
        }
    }

    await db.transaction(async (tx) => {
        for (const item of input.items) {
            await tx
                .update(kelurahan)
                .set({
                    rtCountsByRw: item.rtCountsByRw,
                    updatedAt: new Date(),
                })
                .where(eq(kelurahan.id, item.kelurahanId));
        }
    });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'INSTITUTION',
        entityId: actor.institutionId ?? actor.userId,
        changes: {
            rtCountsByRw: {
                from: null,
                to: input.items,
            },
        },
    });

    return { ok: true };
}

export async function listKelurahanOptionsWithCoverage(
    currentInstitutionId?: string | null,
) {
    const db = getDb();
    const [kelList, puskesmasRows] = await Promise.all([
        db
            .select({
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                provinsi: kelurahan.provinsi,
            })
            .from(kelurahan)
            .orderBy(kelurahan.name, kelurahan.kecamatan),
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            ),
    ]);

    const kelurahanCoverage = new Map<string, string>();
    for (const p of puskesmasRows) {
        if (currentInstitutionId && p.id === currentInstitutionId) continue;
        for (const k of p.kelurahanList ?? []) {
            const norm = k.trim().toLowerCase();
            if (norm && !kelurahanCoverage.has(norm)) {
                kelurahanCoverage.set(norm, p.name);
            }
        }
    }

    return kelList.map((k) => {
        const owner = kelurahanCoverage.get(k.name.trim().toLowerCase());
        const isClaimed = Boolean(owner);
        return {
            name: k.name,
            kecamatan: k.kecamatan,
            kota: k.kota,
            provinsi: k.provinsi,
            isClaimed,
            coveredBy: owner ?? null,
        };
    });
}

export async function listKelurahanPaged(q: ListQuery = {}) {
    const db = getDb();
    const { size, page, offset } = pageOf(q, 50);
    const search = q.q?.trim();
    const searchPattern = search ? `%${escapeLike(search)}%` : null;
    const where: SQL | undefined = searchPattern
        ? or(
              ilike(kelurahan.name, searchPattern),
              ilike(kelurahan.kecamatan, searchPattern),
              ilike(kelurahan.kota, searchPattern),
          )
        : undefined;

    const [rawRows, [totals], [summaryRow], puskesmasRows, allKelurahanRows] =
        await Promise.all([
            db
                .select({
                    id: kelurahan.id,
                    name: kelurahan.name,
                    kecamatan: kelurahan.kecamatan,
                    kota: kelurahan.kota,
                    provinsi: kelurahan.provinsi,
                    boundaryGeojson: kelurahan.boundaryGeojson,
                })
                .from(kelurahan)
                .where(where)
                .orderBy(kelurahan.kota, kelurahan.kecamatan, kelurahan.name)
                .limit(size)
                .offset(offset),
            db.select({ n: count() }).from(kelurahan).where(where),
            db
                .select({
                    total: count(),
                    kecamatan:
                        sql<number>`count(distinct lower(btrim(${kelurahan.kecamatan})))`.mapWith(
                            Number,
                        ),
                    kota: sql<number>`count(distinct lower(btrim(${kelurahan.kota})))`.mapWith(
                        Number,
                    ),
                    withBoundary:
                        sql<number>`count(*) filter (where ${kelurahan.boundaryGeojson} is not null)`.mapWith(
                            Number,
                        ),
                })
                .from(kelurahan),
            db
                .select({
                    name: institutions.name,
                    kelurahanList: institutions.kelurahanList,
                })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                ),
            db.select({ name: kelurahan.name }).from(kelurahan),
        ]);

    const coverageMap = new Map<string, string[]>();
    for (const p of puskesmasRows) {
        for (const k of p.kelurahanList ?? []) {
            const norm = k.trim().toLowerCase();
            if (!norm) continue;
            const list = coverageMap.get(norm) ?? [];
            list.push(p.name);
            coverageMap.set(norm, list);
        }
    }

    const uncoveredTotal = allKelurahanRows.filter(
        (k) => !coverageMap.has(k.name.trim().toLowerCase()),
    ).length;

    const rows = rawRows.map((k) => ({
        ...k,
        puskesmasNames: coverageMap.get(k.name.trim().toLowerCase()) ?? [],
    }));

    return {
        rows,
        page,
        perPage: size,
        total: Number(totals?.n ?? 0),
        summary: {
            total: Number(summaryRow?.total ?? 0),
            kecamatan: Number(summaryRow?.kecamatan ?? 0),
            kota: Number(summaryRow?.kota ?? 0),
            uncovered: uncoveredTotal,
            withBoundary: Number(summaryRow?.withBoundary ?? 0),
        },
    };
}

export async function getKelurahanRowById(id: string) {
    if (!isValidUuid(id)) return null;
    const db = getDb();
    const [row] = await db
        .select({
            id: kelurahan.id,
            name: kelurahan.name,
            kecamatan: kelurahan.kecamatan,
            kota: kelurahan.kota,
            provinsi: kelurahan.provinsi,
            boundaryGeojson: kelurahan.boundaryGeojson,
        })
        .from(kelurahan)
        .where(eq(kelurahan.id, id))
        .limit(1);

    if (!row) return null;

    const puskesmasRows = await db
        .select({
            name: institutions.name,
            kelurahanList: institutions.kelurahanList,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'PUSKESMAS'),
                eq(institutions.isActive, true),
            ),
        );

    const normName = row.name.trim().toLowerCase();
    const puskesmasNames = puskesmasRows
        .filter((p) =>
            (p.kelurahanList ?? []).some(
                (k) => k.trim().toLowerCase() === normName,
            ),
        )
        .map((p) => p.name);

    return {
        ...row,
        puskesmasNames,
    };
}

export type KelurahanZoneOption = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
    boundaryGeojson: BoundaryGeoJson | null;
    puskesmasNames: string[];
};

export async function listKelurahanZoneOptions(): Promise<
    KelurahanZoneOption[]
> {
    const db = getDb();
    const [rows, puskesmasRows] = await Promise.all([
        db
            .select({
                id: kelurahan.id,
                name: kelurahan.name,
                kecamatan: kelurahan.kecamatan,
                kota: kelurahan.kota,
                provinsi: kelurahan.provinsi,
                boundaryGeojson: kelurahan.boundaryGeojson,
            })
            .from(kelurahan)
            .orderBy(kelurahan.kota, kelurahan.kecamatan, kelurahan.name),
        db
            .select({
                name: institutions.name,
                kelurahanList: institutions.kelurahanList,
            })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            ),
    ]);

    const coverageMap = new Map<string, string[]>();
    for (const p of puskesmasRows) {
        for (const k of p.kelurahanList ?? []) {
            const norm = k.trim().toLowerCase();
            if (!norm) continue;
            const list = coverageMap.get(norm) ?? [];
            list.push(p.name);
            coverageMap.set(norm, list);
        }
    }

    return rows.map((k) => ({
        ...k,
        puskesmasNames: coverageMap.get(k.name.trim().toLowerCase()) ?? [],
    }));
}

export async function createKelurahan(
    actor: Actor,
    input: KelurahanInput,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    try {
        const [row] = await getDb()
            .insert(kelurahan)
            .values(input)
            .returning({ id: kelurahan.id });
        await audit({
            actor,
            action: 'CREATE',
            entityType: 'KELURAHAN',
            entityId: row.id,
            changes: { name: { from: null, to: input.name } },
        });
        return { ok: true, id: row.id };
    } catch (error) {
        console.error('createKelurahan failed', error);
        return {
            ok: false,
            error: 'CONFLICT',
            message: 'Kelurahan gagal dibuat.',
        };
    }
}

export async function updateKelurahan(
    actor: Actor,
    id: string,
    input: KelurahanInput,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const [before] = await db
        .select()
        .from(kelurahan)
        .where(eq(kelurahan.id, id))
        .limit(1);

    if (!before) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Kelurahan tidak ditemukan.',
        };
    }

    const { boundaryGeojson, ...textFields } = input;
    const changes = changedFields(before, textFields);
    const boundaryChanged =
        boundaryGeojson !== undefined &&
        JSON.stringify(before.boundaryGeojson ?? null) !==
            JSON.stringify(boundaryGeojson ?? null);

    if (boundaryChanged) {
        changes.boundaryGeojson = {
            from: before.boundaryGeojson?.type ?? null,
            to: boundaryGeojson?.type ?? null,
        };
    }

    if (Object.keys(changes).length === 0) return { ok: true, id };

    const updateSet: Partial<typeof kelurahan.$inferInsert> = { ...textFields };
    if (boundaryGeojson !== undefined) {
        updateSet.boundaryGeojson = boundaryGeojson;
    }

    await db.update(kelurahan).set(updateSet).where(eq(kelurahan.id, id));
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'KELURAHAN',
        entityId: id,
        changes,
    });
    return { ok: true, id };
}

export async function updateKelurahanBoundary(
    actor: Actor,
    id: string,
    boundaryGeojson: BoundaryGeoJson | null,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const [before] = await db
        .select({
            id: kelurahan.id,
            boundaryGeojson: kelurahan.boundaryGeojson,
        })
        .from(kelurahan)
        .where(eq(kelurahan.id, id))
        .limit(1);

    if (!before) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Kelurahan tidak ditemukan.',
        };
    }

    await db
        .update(kelurahan)
        .set({ boundaryGeojson })
        .where(eq(kelurahan.id, id));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'KELURAHAN',
        entityId: id,
        changes: {
            boundaryGeojson: {
                from: before.boundaryGeojson?.type ?? null,
                to: boundaryGeojson?.type ?? null,
            },
        },
    });
    return { ok: true, id };
}

/**
 * A kelurahan is referenced by name from institutions.kelurahan_list and from
 * reports already filed; removing the reference row does not rewrite either,
 * which would silently change where future reports are assigned. So the delete
 * is refused while a puskesmas covers this name.
 */
export async function deleteKelurahan(
    actor: Actor,
    id: string,
): Promise<WriteResult> {
    if (!isAdmin(actor)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Hanya admin atau dinkes.',
        };
    }

    const db = getDb();
    const [row] = await db
        .select({ name: kelurahan.name })
        .from(kelurahan)
        .where(eq(kelurahan.id, id))
        .limit(1);

    if (!row) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Kelurahan tidak ditemukan.',
        };
    }

    const [covering] = await db
        .select({ n: count() })
        .from(institutions)
        .where(
            sql`exists (select 1 from unnest(${institutions.kelurahanList}) as k where lower(k) = lower(${row.name}))`,
        );

    if (Number(covering?.n ?? 0) > 0) {
        return {
            ok: false,
            error: 'CONFLICT',
            message: `Kelurahan ini masih jadi wilayah ${covering?.n} puskesmas. Hapus dari daftar wilayah dulu.`,
        };
    }

    await db.delete(kelurahan).where(eq(kelurahan.id, id));
    await audit({
        actor,
        action: 'DELETE',
        entityType: 'KELURAHAN',
        entityId: id,
        changes: { name: { from: row.name, to: null } },
    });
    return { ok: true, id };
}

/* ── aset ──────────────────────────────────────────────────────────────── */

export async function listAssetsPaged(actor: Actor, q: ListQuery = {}) {
    const db = getDb();
    const { size, page, offset } = pageOf(q);
    const scoped = scopeToInstitution(actor);
    const search = q.q?.trim();

    const conditions: SQL[] = [];
    if (scoped) conditions.push(eq(assets.institutionId, scoped));
    if (search) {
        const pattern = `%${escapeLike(search)}%`;
        const match = or(
            ilike(assets.name, pattern),
            ilike(assets.code, pattern),
        );
        if (match) conditions.push(match);
    }
    const where = conditions.length ? and(...conditions) : undefined;

    const [rows, [totals]] = await Promise.all([
        db
            .select({
                id: assets.id,
                code: assets.code,
                name: assets.name,
                category: assets.category,
                unit: assets.unit,
                currentStock: assets.currentStock,
                minimumStock: assets.minimumStock,
                isActive: assets.isActive,
                institutionId: assets.institutionId,
                institutionName: institutions.name,
            })
            .from(assets)
            .leftJoin(institutions, eq(institutions.id, assets.institutionId))
            .where(where)
            .orderBy(assets.name)
            .limit(size)
            .offset(offset),
        db.select({ n: count() }).from(assets).where(where),
    ]);

    return { rows, page, perPage: size, total: Number(totals?.n ?? 0) };
}

export async function getAssetRowById(actor: Actor, id: string) {
    if (!isValidUuid(id)) return null;
    const db = getDb();
    const scoped = scopeToInstitution(actor);
    const conditions: SQL[] = [eq(assets.id, id)];
    if (scoped) conditions.push(eq(assets.institutionId, scoped));

    const [row] = await db
        .select({
            id: assets.id,
            code: assets.code,
            name: assets.name,
            category: assets.category,
            unit: assets.unit,
            currentStock: assets.currentStock,
            minimumStock: assets.minimumStock,
            isActive: assets.isActive,
            institutionId: assets.institutionId,
            institutionName: institutions.name,
        })
        .from(assets)
        .leftJoin(institutions, eq(institutions.id, assets.institutionId))
        .where(and(...conditions))
        .limit(1);

    return row ?? null;
}

function assetValues(input: AssetInput) {
    return {
        name: input.name,
        code: input.code,
        category: input.category,
        unit: input.unit,
        currentStock: input.currentStock,
        minimumStock: input.minimumStock,
        institutionId: input.institutionId,
        isActive: input.isActive ?? true,
    };
}

/** Stocks a storekeeper owns; Admin & Dinkes may manage assets for any institution. */
export function mayWriteAssets(actor: Actor, institutionId: string) {
    return canRoleWriteAssets(
        actor.role,
        scopeToInstitution(actor),
        institutionId,
    );
}

export async function createAsset(
    actor: Actor,
    input: AssetInput,
): Promise<WriteResult> {
    if (!mayWriteAssets(actor, input.institutionId)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Tidak berhak atas institusi ini.',
        };
    }

    try {
        const [row] = await getDb()
            .insert(assets)
            .values({ ...assetValues(input), createdById: actor.userId })
            .returning({ id: assets.id });
        await audit({
            actor,
            action: 'CREATE',
            entityType: 'ASSET',
            entityId: row.id,
            changes: { code: { from: null, to: input.code } },
        });
        return { ok: true, id: row.id };
    } catch (error) {
        if (duplicate(error)) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: 'Kode aset sudah dipakai.',
            };
        }
        console.error('createAsset failed', error);
        return { ok: false, error: 'CONFLICT', message: 'Aset gagal dibuat.' };
    }
}

export async function updateAsset(
    actor: Actor,
    id: string,
    input: AssetInput,
): Promise<WriteResult> {
    if (!mayWriteAssets(actor, input.institutionId)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Tidak berhak atas institusi ini.',
        };
    }

    const db = getDb();
    const [before] = await db
        .select()
        .from(assets)
        .where(eq(assets.id, id))
        .limit(1);

    if (!before) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Aset tidak ditemukan.',
        };
    }

    // The check above guards the NEW institution; this one guards the row's
    // current owner. Without it a puskesmas could POST any asset id with its
    // own institution and pull another tenant's stock into its own ledger.
    if (!mayWriteAssets(actor, before.institutionId)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Tidak berhak atas institusi ini.',
        };
    }

    const values = assetValues(input);
    const changes = changedFields(before, values);
    if (Object.keys(changes).length === 0) return { ok: true, id };

    try {
        await db.update(assets).set(values).where(eq(assets.id, id));
    } catch (error) {
        if (duplicate(error)) {
            return {
                ok: false,
                error: 'CONFLICT',
                message: 'Kode aset sudah dipakai.',
            };
        }
        throw error;
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ASSET',
        entityId: id,
        changes,
    });
    return { ok: true, id };
}

export async function deleteAsset(
    actor: Actor,
    id: string,
): Promise<WriteResult> {
    const db = getDb();
    const [before] = await db
        .select({
            name: assets.name,
            code: assets.code,
            isActive: assets.isActive,
            institutionId: assets.institutionId,
        })
        .from(assets)
        .where(eq(assets.id, id))
        .limit(1);

    if (!before) {
        return {
            ok: false,
            error: 'NOT_FOUND',
            message: 'Aset tidak ditemukan.',
        };
    }
    if (!mayWriteAssets(actor, before.institutionId)) {
        return {
            ok: false,
            error: 'FORBIDDEN',
            message: 'Tidak berhak atas aset ini.',
        };
    }

    await db.transaction(async (tx) => {
        await tx
            .delete(assetTransactions)
            .where(eq(assetTransactions.assetId, id));
        await tx.delete(assetRequests).where(eq(assetRequests.assetId, id));
        await tx.delete(assets).where(eq(assets.id, id));
    });

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'ASSET',
        entityId: id,
        changes: {
            name: { from: before.name, to: null },
            code: { from: before.code, to: null },
        },
    });
    return { ok: true, id };
}

export type DinkesInstitutionInfo = {
    id: string;
    name: string;
    type: 'DINAS_KESEHATAN';
    city: string | null;
};

/**
 * Ensures at least one `DINAS_KESEHATAN` institution record exists so `DINKES`
 * and `ADMIN` accounts without an explicit `institutionId` can still create
 * surveillance reports without hitting "belum terhubung ke fasilitas kesehatan".
 */
export async function ensureDinkesInstitution(): Promise<DinkesInstitutionInfo> {
    const db = getDb();
    const [existing] = await db
        .select({
            id: institutions.id,
            name: institutions.name,
            city: institutions.city,
        })
        .from(institutions)
        .where(eq(institutions.type, 'DINAS_KESEHATAN'))
        .orderBy(desc(institutions.isActive), asc(institutions.name))
        .limit(1);

    if (existing) {
        return {
            id: existing.id,
            name: existing.name,
            type: 'DINAS_KESEHATAN',
            city: existing.city,
        };
    }

    const [instSetting] = await db
        .select({ value: systemSettings.value })
        .from(systemSettings)
        .where(eq(systemSettings.key, 'INSTITUTION_NAME'))
        .limit(1)
        .catch(() => []);
    const configuredName = instSetting?.value?.trim() ?? '';
    const defaultName =
        configuredName && configuredName.toLowerCase() !== 'dinas kesehatan'
            ? configuredName
            : 'Dinas Kesehatan Kota Cirebon';

    const [created] = await db
        .insert(institutions)
        .values({
            name: defaultName,
            type: 'DINAS_KESEHATAN',
            province: 'Jawa Barat',
            city: 'Kota Cirebon',
            isActive: true,
        })
        .returning({
            id: institutions.id,
            name: institutions.name,
            city: institutions.city,
        });

    return {
        id: created.id,
        name: created.name,
        type: 'DINAS_KESEHATAN',
        city: created.city,
    };
}

export async function listActivePuskesmasOptions(): Promise<
    Array<{ id: string; name: string }>
> {
    return getDb()
        .select({ id: institutions.id, name: institutions.name })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'PUSKESMAS'),
                eq(institutions.isActive, true),
            ),
        )
        .orderBy(asc(institutions.name));
}

export async function listActivePuskesmasWithCoverageOptions(): Promise<
    Array<{
        id: string;
        name: string;
        city: string | null;
        kelurahanList: string[] | null;
    }>
> {
    return getDb()
        .select({
            id: institutions.id,
            name: institutions.name,
            city: institutions.city,
            kelurahanList: institutions.kelurahanList,
        })
        .from(institutions)
        .where(
            and(
                eq(institutions.type, 'PUSKESMAS'),
                eq(institutions.isActive, true),
            ),
        )
        .orderBy(asc(institutions.name));
}
