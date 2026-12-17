import { eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { users } from '@/db/schema';
import { requirePermission } from '@/lib/session';
import {
    canReadConversation,
    getConversationHeader,
    listConversations,
    listThreadMessages,
    messagePeers,
} from '@/lib/domain/actions';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { ChatWorkspace } from '@/components/messages/chat-workspace';

// Data percakapan real-time: rute ini harus dirender per permintaan.
export const instant = false;

export default async function ThreadPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const actor = await requirePermission('pesan:view');
    await ensureDatabaseSchema();

    if (!(await canReadConversation(actor, id))) notFound();

    const [{ rows: inboxRows }, peers, header, thread, meRows] =
        await Promise.all([
            listConversations(actor, 1, 50),
            messagePeers(actor),
            getConversationHeader(actor, id),
            listThreadMessages(actor, id, 1, 50),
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
                    initialConversations={inboxRows.map((r) => ({
                        id: r.id,
                        title: r.title,
                        subtitle: r.subtitle,
                        lastMessage: r.lastMessage,
                        lastAtIso: r.lastAtIso,
                        unread: r.id === id ? 0 : r.unread,
                    }))}
                    peers={peers}
                    initialActiveId={id}
                    initialActiveHeader={header}
                    initialActiveMessages={thread.rows}
                    initialActiveTotal={thread.total}
                />
            </PageContent>
        </PageBody>
    );
}
