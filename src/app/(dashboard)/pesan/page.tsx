import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { users } from '@/db/schema';
import { requirePermission } from '@/lib/session';
import { listConversations, messagePeers } from '@/lib/domain/actions';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { ChatWorkspace } from '@/components/messages/chat-workspace';

// Data percakapan real-time: rute ini harus dirender per permintaan.
export const instant = false;

export default async function PesanPage() {
    const actor = await requirePermission('pesan:view');
    await ensureDatabaseSchema();

    const [{ rows }, peers, meRows] = await Promise.all([
        listConversations(actor, 1, 50),
        messagePeers(actor),
        getDb()
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
    ]);

    return (
        <PageBody>
            <PageHeader
                title="Pesan"
                context="Koordinasi real-time lintas fasilitas kesehatan (Puskesmas, Rumah Sakit, dan Dinas Kesehatan)."
            />
            <PageContent className="py-4 pb-6">
                <ChatWorkspace
                    currentUserId={actor.userId}
                    currentUserName={meRows[0]?.name ?? 'Petugas'}
                    initialConversations={rows.map((r) => ({
                        id: r.id,
                        title: r.title,
                        subtitle: r.subtitle,
                        lastMessage: r.lastMessage,
                        lastAtIso: r.lastAtIso,
                        unread: r.unread,
                    }))}
                    peers={peers}
                />
            </PageContent>
        </PageBody>
    );
}
