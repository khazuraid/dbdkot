import {
    canManageAnnouncements,
    listAllAnnouncements,
} from '@/lib/domain/announcements';
import { requireActor } from '@/lib/session';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { AnnouncementManager } from './announcement-manager';

export const instant = false;

export default async function PengumumanPage() {
    const actor = await requireActor();
    const canManage = canManageAnnouncements(actor.role);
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
