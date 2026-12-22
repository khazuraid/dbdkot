import { NextRequest, NextResponse } from 'next/server';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { consumeRateLimit } from '@/lib/rate-limit';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';
import {
    canReadConversation,
    deleteConversation,
    getConversationHeader,
    listThreadMessages,
    publishTypingIndicator,
    sendMessage,
} from '@/lib/domain/actions';

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!actorHasPermission(actor, 'pesan:view')) {
        return NextResponse.json(
            { error: 'Tidak memiliki izin mengakses pesan.' },
            { status: 403 },
        );
    }

    await ensureDatabaseSchema();
    const { id } = await context.params;
    if (!(await canReadConversation(actor, id))) {
        return NextResponse.json(
            { error: 'Percakapan tidak ditemukan.' },
            { status: 404 },
        );
    }

    const pageRaw = Number(request.nextUrl.searchParams.get('page') ?? 1);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

    const [header, thread] = await Promise.all([
        getConversationHeader(actor, id),
        listThreadMessages(actor, id, page, 50),
    ]);

    return NextResponse.json({
        id,
        header,
        messages: thread.rows,
        total: thread.total,
        page: thread.page,
        perPage: thread.perPage,
    });
}

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!actorHasPermission(actor, 'pesan:create')) {
        return NextResponse.json(
            { ok: false, error: 'Tidak memiliki izin mengirim pesan.' },
            { status: 403 },
        );
    }

    await ensureDatabaseSchema();
    const { id } = await context.params;

    // Per-user burst guard. Sending and typing both fan out to realtime
    // listeners for every participant, so an unchecked loop floods other
    // people's streams rather than only the caller's own connection.
    const rate = await consumeRateLimit(
        `chat:send:${actor.userId}`,
        60,
        30,
    );
    if (!rate.allowed) {
        return NextResponse.json(
            { ok: false, error: 'Terlalu banyak pesan. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const body = (await request.json().catch(() => null)) as {
        action?: 'send' | 'typing';
        content?: string;
    } | null;

    if (body?.action === 'typing') {
        const ok = await publishTypingIndicator(actor, id);
        return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
    }

    const result = await sendMessage(actor, id, body?.content ?? '');
    if (!result.ok) {
        return NextResponse.json(
            { ok: false, error: result.message },
            { status: 400 },
        );
    }

    return NextResponse.json(
        {
            ok: true,
            message: {
                id: result.message.id,
                senderId: result.message.senderId,
                senderName: result.message.senderName,
                content: result.message.content,
                createdAtIso: result.message.createdAtIso,
                isRead: result.message.isRead,
                mine: true,
            },
        },
        { status: 201 },
    );
}

export async function DELETE(
    _request: NextRequest,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!actorHasPermission(actor, 'pesan:delete')) {
        return NextResponse.json(
            { ok: false, error: 'Tidak memiliki izin menghapus percakapan.' },
            { status: 403 },
        );
    }

    await ensureDatabaseSchema();
    const { id } = await context.params;
    const result = await deleteConversation(actor, id);
    if (!result.ok) {
        return NextResponse.json(
            { ok: false, error: result.message },
            { status: 404 },
        );
    }
    return NextResponse.json({ ok: true });
}
