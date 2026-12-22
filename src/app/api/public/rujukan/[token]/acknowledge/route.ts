import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
    acknowledgePublicReferral,
    CROSS_BORDER_UNLOCK_COOKIE,
} from '@/lib/domain/cross-border-referral';

const SECURITY_HEADERS = {
    'Cache-Control': 'no-store, private',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
};

export async function POST(
    req: Request,
    context: { params: Promise<{ token: string }> },
) {
    const { token } = await context.params;
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(CROSS_BORDER_UNLOCK_COOKIE)?.value;

    let receiverName = '';
    let receiverInstitution = '';
    let note: string | null = null;
    try {
        const body = (await req.json()) as {
            receiverName?: unknown;
            receiverInstitution?: unknown;
            note?: unknown;
        };
        receiverName =
            typeof body.receiverName === 'string' ? body.receiverName : '';
        receiverInstitution =
            typeof body.receiverInstitution === 'string'
                ? body.receiverInstitution
                : '';
        note = typeof body.note === 'string' ? body.note : null;
    } catch {
        return NextResponse.json(
            { ok: false, error: 'Format permintaan tidak valid.' },
            { status: 400, headers: SECURITY_HEADERS },
        );
    }

    const res = await acknowledgePublicReferral(token, cookieVal, {
        receiverName,
        receiverInstitution,
        note,
    });
    if (!res.ok) {
        return NextResponse.json(
            { ok: false, error: res.error },
            { status: res.status, headers: SECURITY_HEADERS },
        );
    }

    return NextResponse.json(
        { ok: true, acknowledgedAt: res.acknowledgedAt },
        { status: 200, headers: SECURITY_HEADERS },
    );
}
