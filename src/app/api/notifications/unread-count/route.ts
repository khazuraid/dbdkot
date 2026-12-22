import { NextResponse } from 'next/server';
import { unreadNotifications } from '@/lib/domain/queries';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

export async function GET() {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!actorHasPermission(actor, 'notif:view')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const unread = await unreadNotifications(actor.userId);
    return NextResponse.json(
        { unread },
        { headers: { 'Cache-Control': 'no-store' } },
    );
}
