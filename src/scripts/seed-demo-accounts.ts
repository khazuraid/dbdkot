import { APIError } from 'better-auth';
import { and, asc, eq } from 'drizzle-orm';
import type { Role } from '@/lib/roles';

const DEFAULT_PASSWORD = process.env.DEMO_PASSWORD?.trim() || 'Vektoris2026!';

type DemoSpec = {
    email: string;
    username: string;
    name: string;
    role: Role;
    institutionType: 'DINAS_KESEHATAN' | 'PUSKESMAS' | 'RUMAH_SAKIT';
};

const DEMO_ACCOUNTS: DemoSpec[] = [
    {
        email: 'admin@vektoris.local',
        username: 'admin',
        name: 'Administrator VEKTORIS',
        role: 'ADMIN',
        institutionType: 'DINAS_KESEHATAN',
    },
    {
        email: 'dinkes@vektoris.local',
        username: 'dinkes',
        name: 'Analis Surveilans Dinkes',
        role: 'DINKES',
        institutionType: 'DINAS_KESEHATAN',
    },
    {
        email: 'puskesmas@vektoris.local',
        username: 'puskesmas',
        name: 'Petugas Surveilans Puskesmas',
        role: 'PUSKESMAS',
        institutionType: 'PUSKESMAS',
    },
    {
        email: 'rs@vektoris.local',
        username: 'rumahsakit',
        name: 'Operator IGD Rumah Sakit',
        role: 'RUMAH_SAKIT',
        institutionType: 'RUMAH_SAKIT',
    },
];

async function main() {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) {
        throw new Error('DATABASE_URL dan BETTER_AUTH_SECRET wajib diisi.');
    }

    const { getDb } = await import('@/db');
    const { ensureDatabaseSchema } = await import('@/db/ensure-schema');
    const { institutions, kelurahan, users } = await import('@/db/schema');
    const { auth } = await import('@/lib/auth');

    await ensureDatabaseSchema();
    const db = getDb();

    const [existingKel] = await db
        .select({ id: kelurahan.id })
        .from(kelurahan)
        .limit(1);
    if (!existingKel) {
        await db.insert(kelurahan).values([
            {
                name: 'Kebonbaru',
                kecamatan: 'Kejaksan',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
            },
            {
                name: 'Kejaksan',
                kecamatan: 'Kejaksan',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
            },
            {
                name: 'Kesenden',
                kecamatan: 'Kejaksan',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
            },
            {
                name: 'Sukapura',
                kecamatan: 'Kejaksan',
                kota: 'Kota Cirebon',
                provinsi: 'Jawa Barat',
            },
        ]);
        console.log('[OK] 4 kelurahan sampel Kota Cirebon ditambahkan.');
    }

    async function ensureInstitution(
        type: 'DINAS_KESEHATAN' | 'PUSKESMAS' | 'RUMAH_SAKIT',
        defaults: {
            name: string;
            address: string;
            kelurahanList?: string[];
            isRabiesCenter?: boolean;
        },
    ): Promise<{ id: string; name: string }> {
        const [existing] = await db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, type),
                    eq(institutions.isActive, true),
                ),
            )
            .orderBy(asc(institutions.createdAt))
            .limit(1);
        if (existing) {
            if (type === 'PUSKESMAS' && defaults.isRabiesCenter) {
                await db
                    .update(institutions)
                    .set({ isRabiesCenter: true })
                    .where(eq(institutions.id, existing.id));
            }
            return existing;
        }
        const [created] = await db
            .insert(institutions)
            .values({
                name: defaults.name,
                type,
                city: 'Kota Cirebon',
                province: 'Jawa Barat',
                address: defaults.address,
                kelurahanList: defaults.kelurahanList ?? [],
                isRabiesCenter: Boolean(defaults.isRabiesCenter),
                isActive: true,
            })
            .returning({ id: institutions.id, name: institutions.name });
        return created;
    }

    const dinkesInst = await ensureInstitution('DINAS_KESEHATAN', {
        name: 'Dinas Kesehatan Kota Cirebon',
        address: 'Jl. Kesambi No. 131, Kota Cirebon',
    });
    const rsInst = await ensureInstitution('RUMAH_SAKIT', {
        name: 'RSUD Gunung Jati',
        address: 'Jl. Kesambi No. 56, Kota Cirebon',
    });
    const pkmInst = await ensureInstitution('PUSKESMAS', {
        name: 'Puskesmas Jalan Kembang',
        address: 'Jl. Dr. Wahidin Sudirohusodo No. 24, Kota Cirebon',
        kelurahanList: ['Kebonbaru', 'Kejaksan', 'Kesenden', 'Sukapura'],
        isRabiesCenter: true,
    });

    const instByType = {
        DINAS_KESEHATAN: dinkesInst,
        PUSKESMAS: pkmInst,
        RUMAH_SAKIT: rsInst,
    };

    for (const spec of DEMO_ACCOUNTS) {
        const targetInst = instByType[spec.institutionType];
        const [existing] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, spec.email))
            .limit(1);

        if (!existing) {
            await auth.api
                .signUpEmail({
                    body: {
                        name: spec.name,
                        email: spec.email,
                        password: DEFAULT_PASSWORD,
                    },
                })
                .catch((error) => {
                    if (
                        !(error instanceof APIError) ||
                        error.status !== 'FORBIDDEN'
                    ) {
                        throw error;
                    }
                });
        }

        const [row] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, spec.email))
            .limit(1);

        if (!row) {
            throw new Error(
                `Akun ${spec.email} gagal ditemukan setelah signUp.`,
            );
        }

        await db
            .update(users)
            .set({
                name: spec.name,
                username: spec.username,
                displayUsername: spec.username,
                role: spec.role,
                institutionId: targetInst.id,
                isActive: true,
                status: 'APPROVED',
                emailVerified: true,
                updatedAt: new Date(),
            })
            .where(eq(users.id, row.id));

        console.log(
            `[OK] ${spec.role} | ${spec.email} (@${spec.username}) -> ${targetInst.name}`,
        );
    }
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error(
            'Gagal membuat akun demo:',
            err instanceof Error ? err.message : err,
        );
        process.exit(1);
    });
