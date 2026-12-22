import { describe, expect, it } from 'vitest';
import {
    isValidHostHeader,
    parseOriginList,
    resolveAuthBaseUrl,
    resolveRequestHostOrigins,
    resolveTrustedOrigins,
} from '../auth-origins';

describe('auth-origins cross-domain resolution', () => {
    it('validates Host headers strictly', () => {
        expect(isValidHostHeader('vectoriz.web.id')).toBe(true);
        expect(isValidHostHeader('sub.vectoriz.web.id:8443')).toBe(true);
        expect(isValidHostHeader('localhost:3000')).toBe(true);
        expect(isValidHostHeader('evil.com/path')).toBe(false);
        expect(isValidHostHeader('https://vectoriz.web.id')).toBe(false);
        expect(isValidHostHeader('user@evil.com')).toBe(false);
        expect(isValidHostHeader('')).toBe(false);
    });

    it('parses comma-separated origins and resolves baseURL safely', () => {
        expect(
            parseOriginList(
                'https://old.example.com/path, https://vectoriz.web.id, javascript:alert(1)',
            ),
        ).toEqual(['https://old.example.com', 'https://vectoriz.web.id']);

        expect(
            resolveAuthBaseUrl({
                BETTER_AUTH_URL:
                    'https://vectoriz.web.id/masuk,https://backup.web.id',
                NEXT_PUBLIC_APP_URL: 'https://fallback.web.id',
            }),
        ).toBe('https://vectoriz.web.id');
    });

    it('allows same-origin custom domain via Host / X-Forwarded-Host even if env points to old domain', () => {
        const req = new Request(
            'http://127.0.0.1:3000/api/auth/sign-in/email',
            {
                headers: {
                    host: '127.0.0.1:3000',
                    'x-forwarded-host': 'vectoriz.web.id',
                    'x-forwarded-proto': 'https',
                    origin: 'https://evil-csrf.example',
                },
            },
        );

        const trusted = resolveTrustedOrigins(req, {
            NODE_ENV: 'production',
            TRUST_PROXY: 'true',
            BETTER_AUTH_URL: 'https://old-domain.example.id',
            NEXT_PUBLIC_APP_URL: 'https://old-domain.example.id',
        });

        expect(trusted).toContain('https://vectoriz.web.id');
        expect(trusted).toContain('https://old-domain.example.id');
        // Never blindly trust the attacker Origin header
        expect(trusted).not.toContain('https://evil-csrf.example');
    });

    it('adds https equivalent for public hosts when proxy sends http internally', () => {
        const req = new Request(
            'http://vectoriz.web.id/api/auth/sign-in/username',
            {
                headers: {
                    host: 'vectoriz.web.id',
                },
            },
        );

        expect(resolveRequestHostOrigins(req, false)).toEqual([
            'http://vectoriz.web.id',
            'https://vectoriz.web.id',
        ]);
    });
});
