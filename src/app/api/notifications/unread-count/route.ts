import { NextResponse } from 'next/server';
import { unreadNotifications } from '@/lib/domain/queries';
import { requireActor, type Actor } from '@/lib/session';

export async function GET() {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const unread = await unreadNotifications(actor.userId);
    return NextResponse.json(
        { unread },
        { headers: { 'Cache-Control': 'no-store' } },
    );
}
