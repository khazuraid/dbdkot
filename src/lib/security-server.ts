import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { decryptPii, encryptPii } from './crypto';
import { MASKED_SECRET } from './security';

const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'metadata.google.internal',
    'metadata.goog',
    'instance-data',
]);

function ipv4ToInt(ip: string): number | null {
    const parts = ip.split('.');
    if (parts.length !== 4) return null;
    let out = 0;
    for (const p of parts) {
        if (!/^\d+$/.test(p)) return null;
        const n = Number(p);
        if (n < 0 || n > 255) return null;
        out = (out << 8) | n;
    }
    return out >>> 0;
}

function inCidr4(ipInt: number, base: string, prefix: number): boolean {
    const baseInt = ipv4ToInt(base);
    if (baseInt === null) return false;
    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
}

/** Returns true if an IPv4 or IPv6 address is loopback, private, link-local, metadata, or reserved. */
export function isPrivateIp(address: string): boolean {
    const clean = address
        .trim()
        .toLowerCase()
        .replace(/^\[|\]$/g, '');
    const version = isIP(clean);
    if (version === 4) {
        const n = ipv4ToInt(clean);
        if (n === null) return true;
        return (
            inCidr4(n, '0.0.0.0', 8) ||
            inCidr4(n, '10.0.0.0', 8) ||
            inCidr4(n, '100.64.0.0', 10) ||
            inCidr4(n, '127.0.0.0', 8) ||
            inCidr4(n, '169.254.0.0', 16) ||
            inCidr4(n, '172.16.0.0', 12) ||
            inCidr4(n, '192.0.0.0', 24) ||
            inCidr4(n, '192.0.2.0', 24) ||
            inCidr4(n, '192.168.0.0', 16) ||
            inCidr4(n, '198.18.0.0', 15) ||
            inCidr4(n, '198.51.100.0', 24) ||
            inCidr4(n, '203.0.113.0', 24) ||
            inCidr4(n, '224.0.0.0', 4) ||
            inCidr4(n, '240.0.0.0', 4)
        );
    }
    if (version === 6) {
        if (clean === '::' || clean === '::1') return true;
        // IPv4-mapped IPv6 (`::ffff:127.0.0.1` or `::ffff:7f00:1`)
        const mapped = clean.match(/^::ffff:([0-9.]+)$/);
        if (mapped) return isPrivateIp(mapped[1]);
        const mappedHex = clean.match(
            /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/,
        );
        if (mappedHex) {
            const hi = parseInt(mappedHex[1], 16);
            const lo = parseInt(mappedHex[2], 16);
            return isPrivateIp(
                `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`,
            );
        }
        // fc00::/7 (ULA), fe80::/10 (link-local), fec0::/10, ff00::/8 (multicast), 100::/64
        const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
        if (
            (firstHextet & 0xfe00) === 0xfc00 ||
            (firstHextet & 0xffc0) === 0xfe80 ||
            (firstHextet & 0xffc0) === 0xfec0 ||
            (firstHextet & 0xff00) === 0xff00
        ) {
            return true;
        }
        return false;
    }
    return true;
}

export type ExternalUrlOptions = {
    allowHttp?: boolean;
    skipDnsLookup?: boolean;
    /** Exact origins (scheme + host + port) explicitly trusted for internal sidecars like OpenWA. */
    allowedInternalOrigins?: ReadonlySet<string>;
};

/**
 * Parses `WHATSAPP_ALLOWED_INTERNAL_ORIGINS` (comma-separated) plus the origin of
 * `WHATSAPP_API_URL` when configured via server env, returning normalized origins.
 */
export function getTrustedWhatsAppOrigins(): ReadonlySet<string> {
    const origins = new Set<string>();
    const rawList = process.env.WHATSAPP_ALLOWED_INTERNAL_ORIGINS ?? '';
    for (const entry of rawList.split(',')) {
        const trimmed = entry.trim();
        if (!trimmed) continue;
        try {
            const u = new URL(trimmed);
            if (
                (u.protocol === 'http:' || u.protocol === 'https:') &&
                !u.username &&
                !u.password
            ) {
                origins.add(u.origin);
            }
        } catch {
            // Ignore malformed entries
        }
    }
    const envUrl = process.env.WHATSAPP_API_URL?.trim();
    if (envUrl) {
        try {
            const u = new URL(envUrl);
            if (
                (u.protocol === 'http:' || u.protocol === 'https:') &&
                !u.username &&
                !u.password
            ) {
                origins.add(u.origin);
            }
        } catch {
            // Ignore malformed env URL
        }
    }
    return origins;
}

/**
 * Validates that an outbound URL targets a public HTTPS host and does not
 * resolve to loopback, RFC1918, link-local, or cloud metadata addresses (SSRF guard).
 */
export async function assertSafeExternalUrl(
    raw: string,
    opts: ExternalUrlOptions = {},
): Promise<URL> {
    let parsed: URL;
    try {
        parsed = new URL(raw.trim());
    } catch {
        throw new Error('URL tidak valid.');
    }

    if (parsed.username || parsed.password) {
        throw new Error('URL tidak boleh mengandung kredensial.');
    }

    if (opts.allowedInternalOrigins?.has(parsed.origin)) {
        return parsed;
    }

    const allowedProtocols = opts.allowHttp ? ['https:', 'http:'] : ['https:'];
    if (!allowedProtocols.includes(parsed.protocol)) {
        throw new Error('URL eksternal wajib menggunakan protokol HTTPS.');
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
        !hostname ||
        BLOCKED_HOSTNAMES.has(hostname) ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal')
    ) {
        throw new Error('Host internal atau lokal tidak diizinkan.');
    }

    if (isIP(hostname) !== 0) {
        if (isPrivateIp(hostname)) {
            throw new Error('Alamat IP privat atau internal tidak diizinkan.');
        }
        return parsed;
    }

    if (!opts.skipDnsLookup) {
        let records: Array<{ address: string }>;
        try {
            records = await lookup(hostname, { all: true });
        } catch {
            throw new Error('Host tujuan tidak dapat di-resolve.');
        }
        if (records.length === 0) {
            throw new Error('Host tujuan tidak memiliki alamat IP.');
        }
        for (const rec of records) {
            if (isPrivateIp(rec.address)) {
                throw new Error(
                    'Host tujuan mengarah ke alamat IP privat atau internal.',
                );
            }
        }
    }

    return parsed;
}

/** Outbound fetch with SSRF validation and redirects disabled (`redirect: 'error'`). */
export async function safeFetch(
    rawUrl: string,
    init?: RequestInit & {
        next?: { revalidate?: number | false; tags?: string[] };
    },
    opts?: ExternalUrlOptions,
): Promise<Response> {
    const safeUrl = await assertSafeExternalUrl(rawUrl, opts);
    return fetch(safeUrl.toString(), {
        ...init,
        redirect: 'error',
    });
}

/**
 * Parses `SMTP_ALLOWED_INTERNAL_HOSTS` (comma-separated hostnames) plus
 * `process.env.SMTP_HOST` when configured by the deployment env.
 */
export function getTrustedSmtpHosts(): ReadonlySet<string> {
    const hosts = new Set<string>();
    const rawList = process.env.SMTP_ALLOWED_INTERNAL_HOSTS ?? '';
    for (const entry of rawList.split(',')) {
        const clean = entry
            .trim()
            .toLowerCase()
            .replace(/^\[|\]$/g, '');
        if (clean) hosts.add(clean);
    }
    const envHost = process.env.SMTP_HOST?.trim()
        .toLowerCase()
        .replace(/^\[|\]$/g, '');
    if (envHost) {
        hosts.add(envHost);
    }
    return hosts;
}

/**
 * Validates that an SMTP relay host is a public hostname/IP (not loopback,
 * RFC1918, link-local, or cloud metadata) unless explicitly trusted by env.
 */
export async function assertSafeSmtpHost(
    rawHost: string,
    opts?: {
        skipDnsLookup?: boolean;
        allowedInternalHosts?: ReadonlySet<string>;
    },
): Promise<string> {
    const trimmed = rawHost.trim();
    if (
        !trimmed ||
        /[\r\n\0\s]/.test(trimmed) ||
        trimmed.includes('://') ||
        trimmed.includes('/') ||
        trimmed.includes('@')
    ) {
        throw new Error('Host server SMTP tidak valid.');
    }

    // Reject IPv4/hostname with embedded `:port` (bare IPv6 contains multiple colons).
    const isBracketedV6 = trimmed.startsWith('[') && trimmed.endsWith(']');
    if (!isBracketedV6 && isIP(trimmed) !== 6 && trimmed.includes(':')) {
        throw new Error(
            'Host SMTP tidak boleh menyertakan port; gunakan kolom Port.',
        );
    }

    const hostname = trimmed.toLowerCase().replace(/^\[|\]$/g, '');
    if (!hostname) {
        throw new Error('Host server SMTP tidak valid.');
    }

    if (opts?.allowedInternalHosts?.has(hostname)) {
        return hostname;
    }

    if (
        BLOCKED_HOSTNAMES.has(hostname) ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal')
    ) {
        throw new Error('Host SMTP internal atau lokal tidak diizinkan.');
    }

    if (isIP(hostname) !== 0) {
        if (isPrivateIp(hostname)) {
            throw new Error(
                'Alamat IP privat atau internal SMTP tidak diizinkan.',
            );
        }
        return hostname;
    }

    if (!opts?.skipDnsLookup) {
        let records: Array<{ address: string }>;
        try {
            records = await lookup(hostname, { all: true });
        } catch {
            throw new Error('Host server SMTP tidak dapat di-resolve.');
        }
        if (records.length === 0) {
            throw new Error('Host server SMTP tidak memiliki alamat IP.');
        }
        for (const rec of records) {
            if (isPrivateIp(rec.address)) {
                throw new Error(
                    'Host SMTP mengarah ke alamat IP privat atau internal.',
                );
            }
        }
    }

    return hostname;
}

/** Strips CR/LF characters from email header fields to prevent header injection (CWE-93). */
export function sanitizeEmailHeaderValue(value: string): string {
    return value.replace(/[\r\n\0]+/g, ' ').trim();
}

/** Encrypts a secret setting value at rest using AES-256-GCM (`v1.*`). */
export function encryptSettingValue(plaintext: string): string {
    const trimmed = plaintext.trim();
    if (!trimmed || trimmed === MASKED_SECRET) return '';
    if (trimmed.startsWith('v1.')) return trimmed;
    return encryptPii(trimmed);
}

/** Decrypts a secret setting value, supporting legacy plaintext rows seamlessly. */
export function decryptSettingValue(stored: string | null | undefined): string {
    if (!stored) return '';
    const trimmed = stored.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('v1.')) {
        try {
            return decryptPii(trimmed);
        } catch {
            return '';
        }
    }
    return trimmed;
}
