import { NextRequest, NextResponse } from 'next/server';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { requireActor } from '@/lib/session';
import { createConversation, listConversations } from '@/lib/domain/actions';

export async function GET(request: NextRequest) {
    let actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureDatabaseSchema();
    const pageRaw = Number(request.nextUrl.searchParams.get('page') ?? 1);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

    const data = await listConversations(actor, page, 50);
    return NextResponse.json({
        conversations: data.rows.map((r) => ({
            id: r.id,
            title: r.title,
            subtitle: r.subtitle,
            lastMessage: r.lastMessage,
            lastAtIso: r.lastAtIso,
            unread: r.unread,
        })),
        total: data.total,
    });
}

export async function POST(request: NextRequest) {
    let actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureDatabaseSchema();
    const body = (await request.json().catch(() => null)) as {
        peerId?: string;
        body?: string;
    } | null;

    const result = await createConversation(
        actor,
        body?.peerId ?? '',
        body?.body ?? '',
    );
    if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id: result.id }, { status: 201 });
}
