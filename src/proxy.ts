import { NextRequest, NextResponse } from 'next/server';

/**
 * Next.js 16 proxy generating a per-request CSP nonce.
 * Removes `'unsafe-inline'` from `script-src` via per-request `x-nonce`, while
 * keeping `'self'` active for same-origin Next.js chunks and edge scripts
 * (like `/cdn-cgi/...`) without `'strict-dynamic'` disabling `'self'`.
 */
export function proxy(request: NextRequest) {
    const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
    const isDev = process.env.NODE_ENV === 'development';
    const forwardedProto = request.headers
        .get('x-forwarded-proto')
        ?.split(',')[0]
        ?.trim()
        .toLowerCase();
    const isHttps =
        forwardedProto === 'https' ||
        (!forwardedProto && request.nextUrl.protocol === 'https:');

    const cspHeader = [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''}`,
        // Tailwind, React, and Leaflet rely on inline style attributes.
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        // Allow https: for admin-configured white-label portal logos/favicons.
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://fonts.gstatic.com",
        "worker-src 'self' blob:",
        "connect-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'self'",
        ...(!isDev && isHttps ? ['upgrade-insecure-requests'] : []),
    ].join('; ');

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('Content-Security-Policy', cspHeader);

    const response = NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    });
    response.headers.set('Content-Security-Policy', cspHeader);
    if (!isDev && isHttps) {
        response.headers.set(
            'Strict-Transport-Security',
            'max-age=63072000; includeSubDomains; preload',
        );
    }

    return response;
}

export const config = {
    matcher: [
        {
            source: '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf)$).*)',
            missing: [
                { type: 'header', key: 'next-router-prefetch' },
                { type: 'header', key: 'purpose', value: 'prefetch' },
            ],
        },
    ],
};
