import Link from 'next/link';
import { ArrowLeft, Users } from 'lucide-react';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { users } from '@/db/schema';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import {
    inferRoleProfiles,
    ROLE_PROFILES,
    type RoleProfile,
} from '@/lib/permissions';
import { actorHasPermission, requirePermission } from '@/lib/session';
import { RoleMatrixEditor } from './role-matrix-editor';

export const instant = false;

export default async function HakAksesPage() {
    const actor = await requirePermission('admin:view');
    await ensureDatabaseSchema();

    const [matrix, accountRows] = await Promise.all([
        getRolePermissionsMap(),
        getDb()
            .select({
                role: users.role,
                roleProfile: users.roleProfile,
                roleProfiles: users.roleProfiles,
            })
            .from(users),
    ]);

    const counts: Record<RoleProfile, number> = {
        SUPER_ADMIN: 0,
        DINKES: 0,
        DINKES_LINSEK: 0,
        DKPPP: 0,
        SURVEILANS_RS: 0,
        SURVEILANS_PUSKESMAS: 0,
        ARBOVIROSIS: 0,
        ZOONOSIS: 0,
        PAGHBTB: 0,
    };

    for (const row of accountRows) {
        const profiles = inferRoleProfiles(
            row.role,
            row.roleProfiles,
            row.roleProfile,
        );
        for (const prof of profiles) {
            if ((ROLE_PROFILES as readonly string[]).includes(prof)) {
                counts[prof] += 1;
            }
        }
    }

    const canEdit = actorHasPermission(actor, 'admin:update');

    return (
        <PageBody>
            <PageHeader
                title="Matriks Role & Hak Akses"
                context="Atur akses Lihat, Tambah, Cetak, Ubah, dan Hapus untuk ke-9 profil role sistem."
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href="/admin">
                                <ArrowLeft className="size-3.5" aria-hidden />
                                Pusat Admin
                            </Link>
                        </Button>
                        <Button asChild size="sm">
                            <Link href="/admin/pengguna">
                                <Users className="size-3.5" aria-hidden />
                                Kelola Pengguna
                            </Link>
                        </Button>
                    </div>
                }
            />

            <PageContent>
                <RoleMatrixEditor
                    initialMatrix={matrix}
                    userCounts={counts}
                    canEdit={canEdit}
                />
            </PageContent>
        </PageBody>
    );
}
