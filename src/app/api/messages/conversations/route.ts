import { type NextRequest, NextResponse } from 'next/server';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { createConversation, listConversations } from '@/lib/domain/actions';
import { consumeRateLimit } from '@/lib/rate-limit';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET(request: NextRequest) {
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
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!actorHasPermission(actor, 'pesan:create')) {
        return NextResponse.json(
            { ok: false, error: 'Tidak memiliki izin membuat percakapan.' },
            { status: 403 },
        );
    }

    await ensureDatabaseSchema();

    // Starting a conversation creates a fan-out target for realtime events, so
    // it needs the same burst guard as sending into one.
    const rate = await consumeRateLimit(
        `chat:new:${actor.userId}`,
        60,
        20,
    );
    if (!rate.allowed) {
        return NextResponse.json(
            {
                ok: false,
                error: 'Terlalu banyak percakapan baru. Coba sebentar lagi.',
            },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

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
        return NextResponse.json(
            { ok: false, error: result.message },
            { status: 400 },
        );
    }

    return NextResponse.json({ ok: true, id: result.id }, { status: 201 });
}
