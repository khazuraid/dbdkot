import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getPortalBranding } from '@/lib/branding';
import {
    CROSS_BORDER_UNLOCK_COOKIE,
    getUnlockedPublicReferralSnapshot,
    recordPublicReferralPdfDownload,
} from '@/lib/domain/cross-border-referral';
import { renderCrossBorderReferralPdfBuffer } from '@/lib/pdf/cross-border-referral-pdf';

const SECURITY_HEADERS = {
    'Cache-Control': 'no-store, private',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
};

export async function GET(
    _req: Request,
    context: { params: Promise<{ token: string }> },
) {
    const { token } = await context.params;
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(CROSS_BORDER_UNLOCK_COOKIE)?.value;

    const unlocked = await getUnlockedPublicReferralSnapshot(token, cookieVal);
    if (!unlocked) {
        return NextResponse.json(
            {
                error: 'Akses PDF ditolak. Silakan buka tautan dan verifikasi kode PIN 6 digit.',
            },
            { status: 401, headers: SECURITY_HEADERS },
        );
    }

    const branding = await getPortalBranding();
    try {
        const buffer = await renderCrossBorderReferralPdfBuffer(
            unlocked.snapshot,
            {
                institutionName: branding.institutionName,
                logoUrl: branding.logoUrl,
            },
        );
        await recordPublicReferralPdfDownload(unlocked.referralId);
        const safeNo = unlocked.snapshot.reportNumber.replace(
            /[^a-zA-Z0-9._-]/g,
            '_',
        );
        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                ...SECURITY_HEADERS,
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="Rujukan-${unlocked.snapshot.program}-${safeNo}.pdf"`,
            },
        });
    } catch (err) {
        console.error('[public-rujukan-pdf] failed:', err);
        return NextResponse.json(
            { error: 'Gagal membuat dokumen PDF rujukan.' },
            { status: 500, headers: SECURITY_HEADERS },
        );
    }
}
