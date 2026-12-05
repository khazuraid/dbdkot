import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
    sql?: ReturnType<typeof postgres>;
    db?: ReturnType<typeof drizzle<typeof schema>>;
};

function resolvePoolMax(): number {
    const raw = process.env.DB_POOL_MAX?.trim();
    if (raw) {
        const parsed = Number.parseInt(raw, 10);
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 50) {
            return parsed;
        }
    }
    return process.env.NODE_ENV === 'production' ? 8 : 1;
}

/**
 * Lazy so that merely importing this module (e.g. while Next collects page data
 * during `next build`, or in a unit test) never opens a connection or requires
 * DATABASE_URL. Missing config surfaces on first real query instead.
 */
export function getDb() {
    if (!globalForDb.db) {
        const connectionString = process.env.DATABASE_URL;

        if (!connectionString) {
            throw new Error('DATABASE_URL is not set');
        }

        globalForDb.sql ??= postgres(connectionString, {
            max: resolvePoolMax(),
            idle_timeout: 20,
            connect_timeout: 10,
            max_lifetime: 60 * 30,
            prepare: false,
        });

        globalForDb.db = drizzle(globalForDb.sql, { schema });
    }

    return globalForDb.db;
}

export async function closeDb(): Promise<void> {
    if (globalForDb.sql) {
        const client = globalForDb.sql;
        globalForDb.sql = undefined;
        globalForDb.db = undefined;
        await client.end({ timeout: 5 });
    }
}

export type DB = ReturnType<typeof getDb>;
