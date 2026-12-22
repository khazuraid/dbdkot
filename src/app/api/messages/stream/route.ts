import { NextRequest, NextResponse } from 'next/server';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';
import {
    serializeSseEvent,
    subscribeUserChatEvents,
} from '@/lib/realtime-chat';

/**
 * Authenticated Server-Sent Events (SSE) stream for real-time messaging.
 * Strictly scoped to `actor.userId` so a user can only ever receive events
 * addressed to their own session.
 */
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

    const encoder = new TextEncoder();
    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            const safeEnqueue = (chunk: string) => {
                try {
                    controller.enqueue(encoder.encode(chunk));
                } catch {
                    // Stream already closed
                }
            };

            safeEnqueue(
                serializeSseEvent('ready', {
                    ok: true,
                    userId: actor.userId,
                    connectedAt: new Date().toISOString(),
                }),
            );

            const unsubscribe = subscribeUserChatEvents(
                actor.userId,
                (event) => {
                    safeEnqueue(serializeSseEvent('chat', event));
                },
            );

            const keepAlive = setInterval(() => {
                safeEnqueue(': keepalive\n\n');
            }, 25_000);

            cleanup = () => {
                clearInterval(keepAlive);
                unsubscribe();
                try {
                    controller.close();
                } catch {
                    // Already closed
                }
            };

            request.signal.addEventListener(
                'abort',
                () => {
                    cleanup?.();
                    cleanup = null;
                },
                { once: true },
            );
        },
        cancel() {
            cleanup?.();
            cleanup = null;
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
}
