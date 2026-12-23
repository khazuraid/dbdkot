import { NextResponse } from 'next/server';
import { z } from 'zod';
import { answerLocalQa } from '@/lib/ai/local-qa';
import { getAiRadarSnapshotForActor } from '@/lib/domain/ai-radar';
import { isSuperAdminAccount } from '@/lib/permissions';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

const askSchema = z.object({
    question: z.string().trim().min(1).max(300),
});

/**
 * Local Zero-PII Q&A endpoint ("Tanya Data VEKTORIS").
 * Reads tenant-filtered Redis snapshot (< 10 ms, 0 external API).
 */
export async function POST(request: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const startMs = Date.now();
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json(
            { error: 'Body harus berupa JSON valid.' },
            { status: 400 },
        );
    }

    const parsed = askSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Pertanyaan tidak valid (1–300 karakter).' },
            { status: 400 },
        );
    }

    const snapshot = await getAiRadarSnapshotForActor(actor);
    const result = answerLocalQa(parsed.data.question, snapshot, {
        isSuperAdmin: isSuperAdminAccount(actor),
        canEditPrograms: {
            DBD: actorHasPermission(actor, 'dbd:update'),
            GHPR: actorHasPermission(actor, 'ghpr:update'),
            PAGHBTB: actorHasPermission(actor, 'paghbtb:update'),
            LEPTO: actorHasPermission(actor, 'lepto:update'),
        },
    });

    return NextResponse.json(
        {
            ok: true,
            durationMs: Date.now() - startMs,
            ...result,
        },
        { headers: { 'Cache-Control': 'no-store' } },
    );
}
