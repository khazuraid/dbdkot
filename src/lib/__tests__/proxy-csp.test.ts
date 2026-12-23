import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { proxy } from '../../proxy';

describe('proxy CSP headers', () => {
    const originalNodeEnv = process.env.NODE_ENV;

    afterEach(() => {
        (process.env as Record<string, string | undefined>).NODE_ENV =
            originalNodeEnv;
    });

    it('keeps self active without strict-dynamic and emits nonce on HTTPS requests', () => {
        (process.env as Record<string, string | undefined>).NODE_ENV =
            'production';

        const req = new NextRequest('https://vectoriz.web.id/pengumuman', {
            headers: {
                'x-forwarded-proto': 'https',
            },
        });
        const res = proxy(req);
        const csp = res.headers.get('Content-Security-Policy') ?? '';

        const scriptDirective = csp
            .split(';')
            .map((part) => part.trim())
            .find((part) => part.startsWith('script-src '));

        expect(scriptDirective).toBeDefined();
        expect(scriptDirective).toMatch(
            /^script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'wasm-unsafe-eval'$/,
        );
        expect(scriptDirective).not.toContain("'strict-dynamic'");
        expect(scriptDirective).not.toContain("'unsafe-inline'");
        expect(csp).toContain("worker-src 'self' blob:");
        expect(csp).toContain("connect-src 'self' blob:");
        expect(csp).not.toMatch(/connect-src[^;]*https?:/);
        expect(csp).toContain('upgrade-insecure-requests');
        expect(res.headers.get('Strict-Transport-Security')).toContain(
            'max-age=63072000',
        );

        const nonceMatch = scriptDirective?.match(/'nonce-([^']+)'/);
        expect(nonceMatch?.[1]).toBeTruthy();

        const forwardedNonce = res.headers.get('x-middleware-request-x-nonce');
        expect(forwardedNonce).toBe(nonceMatch?.[1]);
    });

    it('omits upgrade-insecure-requests and HSTS on plain HTTP requests', () => {
        (process.env as Record<string, string | undefined>).NODE_ENV =
            'production';

        const req = new NextRequest('http://localhost:3000/pengumuman');
        const res = proxy(req);
        const csp = res.headers.get('Content-Security-Policy') ?? '';

        expect(csp).toContain("script-src 'self' 'nonce-");
        expect(csp).not.toContain("'strict-dynamic'");
        expect(csp).not.toContain('upgrade-insecure-requests');
        expect(res.headers.get('Strict-Transport-Security')).toBeNull();
    });
});
