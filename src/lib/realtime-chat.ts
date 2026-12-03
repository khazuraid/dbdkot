import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

export type RealtimeChatMessage = {
    id: string;
    conversationId: string;
    senderId: string;
    senderName: string;
    content: string;
    createdAtIso: string;
    isRead: boolean;
};

export type ChatRealtimeEvent =
    | {
          type: 'message.new';
          conversationId: string;
          message: RealtimeChatMessage;
      }
    | {
          type: 'thread.read';
          conversationId: string;
          readerId: string;
          readAtIso: string;
      }
    | {
          type: 'typing';
          conversationId: string;
          userId: string;
          userName: string;
      }
    | {
          type: 'thread.updated';
          conversationId: string;
      };

const CHANNEL_PREFIX = 'wali-epi:chat:user:';

export function chatUserChannel(userId: string): string {
    return `${CHANNEL_PREFIX}${userId}`;
}

export function serializeSseEvent(eventName: string, data: unknown): string {
    return `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
}

type GlobalBus = {
    __waliEpiChatEmitter?: EventEmitter;
    __waliEpiChatPub?: Redis | null;
    __waliEpiChatSub?: Redis | null;
    __waliEpiChatChannelCounts?: Map<string, number>;
    __waliEpiChatRedisBound?: boolean;
};

const g = globalThis as unknown as GlobalBus;

function getLocalEmitter(): EventEmitter {
    if (!g.__waliEpiChatEmitter) {
        const ee = new EventEmitter();
        ee.setMaxListeners(500);
        g.__waliEpiChatEmitter = ee;
    }
    return g.__waliEpiChatEmitter;
}

function getChannelCounts(): Map<string, number> {
    if (!g.__waliEpiChatChannelCounts) {
        g.__waliEpiChatChannelCounts = new Map();
    }
    return g.__waliEpiChatChannelCounts;
}

function createRedisClient(): Redis | null {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return null;
    try {
        const client = new Redis(url, {
            maxRetriesPerRequest: 2,
            enableOfflineQueue: false,
            lazyConnect: false,
            retryStrategy: (times) => Math.min(times * 500, 5_000),
        });
        client.on('error', () => {
            // Keep error handler attached so ioredis never emits unhandled error
        });
        return client;
    } catch {
        return null;
    }
}

function getPublisher(): Redis | null {
    if (g.__waliEpiChatPub !== undefined) {
        return g.__waliEpiChatPub;
    }
    g.__waliEpiChatPub = createRedisClient();
    return g.__waliEpiChatPub;
}

function getSubscriber(): Redis | null {
    if (g.__waliEpiChatSub !== undefined) {
        return g.__waliEpiChatSub;
    }
    const sub = createRedisClient();
    g.__waliEpiChatSub = sub;
    if (sub && !g.__waliEpiChatRedisBound) {
        g.__waliEpiChatRedisBound = true;
        sub.on('message', (channel: string, raw: string) => {
            try {
                const parsed = JSON.parse(raw) as ChatRealtimeEvent;
                getLocalEmitter().emit(channel, parsed);
            } catch {
                // Ignore malformed payloads
            }
        });
    }
    return sub;
}

/**
 * Publishes a real-time chat event to one or more recipient user IDs.
 * Uses Redis Pub/Sub when REDIS_URL is configured (multi-worker safe),
 * falling back transparently to local EventEmitter when Redis is offline/unset.
 */
export async function publishChatEvent(
    userIds: readonly string[],
    event: ChatRealtimeEvent,
): Promise<void> {
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    if (unique.length === 0) return;

    const payload = JSON.stringify(event);
    const pub = getPublisher();
    const emitter = getLocalEmitter();

    for (const userId of unique) {
        const channel = chatUserChannel(userId);
        if (pub && pub.status === 'ready') {
            try {
                await pub.publish(channel, payload);
                continue;
            } catch {
                // Fall back to local emitter below
            }
        }
        emitter.emit(channel, event);
    }
}

/**
 * Subscribes a live SSE stream to a single authenticated user's chat channel.
 * Returns an idempotent unsubscribe cleanup function.
 */
export function subscribeUserChatEvents(
    userId: string,
    onEvent: (event: ChatRealtimeEvent) => void,
): () => void {
    const channel = chatUserChannel(userId);
    const emitter = getLocalEmitter();
    const counts = getChannelCounts();

    emitter.on(channel, onEvent);
    const nextCount = (counts.get(channel) ?? 0) + 1;
    counts.set(channel, nextCount);

    const sub = getSubscriber();
    if (sub && nextCount === 1) {
        void sub.subscribe(channel).catch(() => {
            // Local EventEmitter remains active as fallback
        });
    }

    let cleaned = false;
    return () => {
        if (cleaned) return;
        cleaned = true;
        emitter.off(channel, onEvent);
        const remaining = Math.max(0, (counts.get(channel) ?? 1) - 1);
        if (remaining === 0) {
            counts.delete(channel);
            const activeSub = g.__waliEpiChatSub;
            if (activeSub) {
                void activeSub.unsubscribe(channel).catch(() => {});
            }
        } else {
            counts.set(channel, remaining);
        }
    };
}
