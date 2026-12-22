const VALID_HOST_HEADER_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

export function isValidHostHeader(host: string): boolean {
    if (!host || host.length > 253) return false;
    return VALID_HOST_HEADER_RE.test(host);
}

export function parseOriginList(raw?: string | null): string[] {
    if (!raw) return [];
    const seen = new Set<string>();
    const out: string[] = [];

    for (const token of raw.split(/[\s,]+/)) {
        const trimmed = token.trim();
        if (!trimmed) continue;
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                continue;
            }
            if (!seen.has(parsed.origin)) {
                seen.add(parsed.origin);
                out.push(parsed.origin);
            }
        } catch {
            // Skip malformed origin entries
        }
    }

    return out;
}

export function resolveAuthBaseUrl(
    env: Record<string, string | undefined> = process.env,
): string | undefined {
    const primary = parseOriginList(env.BETTER_AUTH_URL);
    if (primary.length > 0) return primary[0];
    const fallback = parseOriginList(env.NEXT_PUBLIC_APP_URL);
    return fallback[0];
}

function firstHeaderToken(value: string | null): string {
    if (!value) return '';
    return value.split(',')[0]?.trim() ?? '';
}

function isLocalHost(host: string): boolean {
    const lower = host.toLowerCase();
    return (
        lower === 'localhost' ||
        lower.startsWith('localhost:') ||
        lower === '127.0.0.1' ||
        lower.startsWith('127.0.0.1:')
    );
}

export function resolveRequestHostOrigins(
    request: Request | undefined,
    trustProxy: boolean,
): string[] {
    if (!request) return [];

    let urlObj: URL | null = null;
    try {
        urlObj = new URL(request.url);
    } catch {
        urlObj = null;
    }

    const forwardedHost = trustProxy
        ? firstHeaderToken(request.headers.get('x-forwarded-host'))
        : '';
    const headerHost = firstHeaderToken(request.headers.get('host'));
    const rawHost = forwardedHost || headerHost || urlObj?.host || '';

    if (!isValidHostHeader(rawHost)) {
        return [];
    }

    const forwardedProto = trustProxy
        ? firstHeaderToken(
              request.headers.get('x-forwarded-proto'),
          ).toLowerCase()
        : '';
    const urlProto = urlObj?.protocol.replace(':', '').toLowerCase() ?? '';
    const proto =
        forwardedProto === 'https' || forwardedProto === 'http'
            ? forwardedProto
            : urlProto === 'https' || urlProto === 'http'
              ? urlProto
              : 'https';

    const origins = [`${proto}://${rawHost}`];
    if (proto === 'http' && !isLocalHost(rawHost)) {
        origins.push(`https://${rawHost}`);
    }

    return origins;
}

export function resolveTrustedOrigins(
    request?: Request,
    env: Record<string, string | undefined> = process.env,
): string[] {
    const seen = new Set<string>();
    const addAll = (items: string[]) => {
        for (const item of items) {
            if (item && !seen.has(item)) {
                seen.add(item);
            }
        }
    };

    addAll(parseOriginList(env.BETTER_AUTH_URL));
    addAll(parseOriginList(env.NEXT_PUBLIC_APP_URL));
    addAll(parseOriginList(env.BETTER_AUTH_TRUSTED_ORIGINS));

    if (env.NODE_ENV !== 'production') {
        addAll(['http://localhost:3000', 'http://127.0.0.1:3000']);
    }

    addAll(resolveRequestHostOrigins(request, env.TRUST_PROXY === 'true'));

    return Array.from(seen);
}
