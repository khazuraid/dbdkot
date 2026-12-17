import { requirePermission } from '@/lib/session';
import { institutionOptions } from '@/lib/domain/accounts';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { CreateAccountForm } from './create-account-form';

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

export default async function NewAccountPage() {
    await requirePermission('admin:create');
    const [institutions, rolePermissionsMap] = await Promise.all([
        institutionOptions(),
        getRolePermissionsMap(),
    ]);

    return (
        <PageBody>
            <PageHeader
                title="Tambah akun"
                context="Akun dibuat langsung aktif; tidak perlu persetujuan lanjutan."
            />

            <PageContent>
                <CreateAccountForm
                    institutions={institutions}
                    rolePermissionsMap={rolePermissionsMap}
                />
            </PageContent>
        </PageBody>
    );
}
