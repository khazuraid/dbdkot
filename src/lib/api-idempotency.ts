import Redis from 'ioredis';
import { NextResponse } from 'next/server';

const IDEMPOTENCY_TTL_SECONDS = 60 * 60 * 24;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

type CachedResponse = {
    status: number;
    body: unknown;
};

const memoryFallback = new Map<
    string,
    { expiresAt: number; value: CachedResponse }
>();

let sharedRedis: Redis | null | undefined;

function getRedisClient(): Redis | null {
    if (sharedRedis !== undefined) return sharedRedis;
    const url = process.env.REDIS_URL;
    if (!url) {
        sharedRedis = null;
        return null;
    }
    try {
        sharedRedis = new Redis(url, {
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
            lazyConnect: true,
        });
        sharedRedis.on('error', () => {
            // Fall back silently to in-memory map on transient Redis errors.
        });
        return sharedRedis;
    } catch {
        sharedRedis = null;
        return null;
    }
}

async function readCached(key: string): Promise<CachedResponse | null> {
    const redis = getRedisClient();
    if (redis) {
        try {
            const raw = await redis.get(key);
            if (raw) return JSON.parse(raw) as CachedResponse;
        } catch {
            // Fallback below
        }
    }
    const local = memoryFallback.get(key);
    if (!local) return null;
    if (local.expiresAt < Date.now()) {
        memoryFallback.delete(key);
        return null;
    }
    return local.value;
}

async function writeCached(key: string, value: CachedResponse): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
        try {
            await redis.set(
                key,
                JSON.stringify(value),
                'EX',
                IDEMPOTENCY_TTL_SECONDS,
            );
            return;
        } catch {
            // Fallback below
        }
    }
    memoryFallback.set(key, {
        expiresAt: Date.now() + IDEMPOTENCY_TTL_SECONDS * 1000,
        value,
    });
    // Bounded memory fallback to avoid unbounded growth in long dev processes.
    if (memoryFallback.size > 500) {
        const oldestKey = memoryFallback.keys().next().value;
        if (oldestKey) memoryFallback.delete(oldestKey);
    }
}

export function clearMemoryIdempotencyCache() {
    memoryFallback.clear();
}

/**
 * Prevents duplicate writes when mobile field clients retry timed-out POSTs
 * over flaky cellular connections. Scoped per actor + method + path.
 */
export async function withIdempotency(
    request: Request,
    actorUserId: string,
    handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
    const rawKey = request.headers.get('x-idempotency-key')?.trim();
    if (!rawKey) {
        return handler();
    }
    if (!IDEMPOTENCY_KEY_RE.test(rawKey)) {
        return NextResponse.json(
            {
                error: 'Header X-Idempotency-Key tidak valid.',
                code: 'INVALID_IDEMPOTENCY_KEY',
            },
            { status: 400, headers: { 'Cache-Control': 'no-store' } },
        );
    }

    const pathname = new URL(request.url).pathname;
    const cacheKey = `mobile:idemp:${actorUserId}:${request.method}:${pathname}:${rawKey}`;

    const cached = await readCached(cacheKey);
    if (cached) {
        return NextResponse.json(cached.body, {
            status: cached.status,
            headers: {
                'Cache-Control': 'no-store',
                'X-Idempotency-Replayed': 'true',
            },
        });
    }

    const response = await handler();
    if (response.status >= 200 && response.status < 300) {
        try {
            const cloned = response.clone();
            const body = await cloned.json();
            await writeCached(cacheKey, { status: response.status, body });
        } catch {
            // Non-JSON 2xx responses are returned as-is without caching.
        }
    }

    return response;
}
