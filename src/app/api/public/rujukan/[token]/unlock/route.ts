import { NextResponse } from 'next/server';
import {
    CROSS_BORDER_UNLOCK_COOKIE,
    CROSS_BORDER_UNLOCK_MAX_AGE_SECONDS,
    unlockPublicReferralWithPin,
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
    const ip =
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        req.headers.get('x-real-ip')?.trim() ||
        'unknown';

    let pin = '';
    try {
        const body = (await req.json()) as { pin?: unknown };
        pin = typeof body.pin === 'string' ? body.pin.trim() : '';
    } catch {
        return NextResponse.json(
            { ok: false, error: 'Format permintaan tidak valid.' },
            { status: 400, headers: SECURITY_HEADERS },
        );
    }

    if (!/^\d{6}$/.test(pin)) {
        return NextResponse.json(
            { ok: false, error: 'Kode PIN harus berupa 6 digit angka.' },
            { status: 400, headers: SECURITY_HEADERS },
        );
    }

    const res = await unlockPublicReferralWithPin(token, pin, ip);
    if (!res.ok) {
        return NextResponse.json(
            { ok: false, error: res.error },
            { status: res.status, headers: SECURITY_HEADERS },
        );
    }

    const proto =
        req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || '';
    const isHttps = proto === 'https' || req.url.startsWith('https://');

    const response = NextResponse.json(
        {
            ok: true,
            snapshot: res.snapshot,
            acknowledgedAt: res.acknowledgedAt,
            acknowledgedByName: res.acknowledgedByName,
            acknowledgedInstitution: res.acknowledgedInstitution,
        },
        { status: 200, headers: SECURITY_HEADERS },
    );

    response.cookies.set(CROSS_BORDER_UNLOCK_COOKIE, res.cookieValue, {
        httpOnly: true,
        sameSite: 'strict',
        secure: isHttps,
        path: '/',
        maxAge: CROSS_BORDER_UNLOCK_MAX_AGE_SECONDS,
    });

    return response;
}
