import { describe, expect, it } from 'vitest';
import {
    chatUserChannel,
    publishChatEvent,
    serializeSseEvent,
    subscribeUserChatEvents,
    type ChatRealtimeEvent,
} from '../realtime-chat';

describe('Real-time SSE + Pub/Sub chat bus', () => {
    it('formats user-scoped Redis channels and SSE frames properly', () => {
        expect(chatUserChannel('user-123')).toBe('wali-epi:chat:user:user-123');
        expect(serializeSseEvent('ready', { ok: true })).toBe(
            'event: ready\ndata: {"ok":true}\n\n',
        );
    });

    it('delivers published events only to subscribed recipient channels and cleans up on unsubscribe', async () => {
        const receivedA: ChatRealtimeEvent[] = [];
        const receivedB: ChatRealtimeEvent[] = [];

        const unsubA = subscribeUserChatEvents('u-a', (ev) =>
            receivedA.push(ev),
        );
        const unsubB = subscribeUserChatEvents('u-b', (ev) =>
            receivedB.push(ev),
        );

        const event: ChatRealtimeEvent = {
            type: 'message.new',
            conversationId: 'conv-1',
            message: {
                id: 'msg-1',
                conversationId: 'conv-1',
                senderId: 'u-b',
                senderName: 'Budi',
                content: 'Halo dari Puskesmas',
                createdAtIso: '2026-12-02T06:00:00.000Z',
                isRead: false,
            },
        };

        await publishChatEvent(['u-a'], event);
        expect(receivedA).toHaveLength(1);
        expect(receivedA[0]).toEqual(event);
        expect(receivedB).toHaveLength(0);

        unsubA();
        await publishChatEvent(['u-a', 'u-b'], {
            type: 'typing',
            conversationId: 'conv-1',
            userId: 'u-a',
            userName: 'Ani',
        });

        expect(receivedA).toHaveLength(1);
        expect(receivedB).toHaveLength(1);
        expect(receivedB[0]?.type).toBe('typing');

        unsubB();
    });
});
