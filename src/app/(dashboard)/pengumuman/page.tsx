import { listAllAnnouncements } from '@/lib/domain/announcements';
import { actorHasPermission, requirePermission } from '@/lib/session';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { AnnouncementManager } from './announcement-manager';

export const instant = false;

export default async function PengumumanPage() {
    const actor = await requirePermission('pengumuman:view');
    const canManage =
        actorHasPermission(actor, 'pengumuman:create') ||
        actorHasPermission(actor, 'pengumuman:update') ||
        actorHasPermission(actor, 'pengumuman:delete');
    const items = await listAllAnnouncements(actor);

    return (
        <PageBody>
            <PageHeader
                title="Pengumuman Surveilans"
                context="Pusat informasi resmi, edaran Dinas Kesehatan, dan peringatan kewaspadaan dini bagi seluruh fasilitas kesehatan."
            />
            <PageContent>
                <AnnouncementManager items={items} canManage={canManage} />
            </PageContent>
        </PageBody>
    );
}
