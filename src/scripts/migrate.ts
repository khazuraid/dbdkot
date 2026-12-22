import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/**
 * Lightweight SQL migration runner for production containers.
 *
 * Uses `drizzle-orm/postgres-js/migrator` directly instead of `drizzle-kit`,
 * reading the exact same `drizzle/meta/_journal.json` and `drizzle/*.sql`
 * files and tracking history in the same `drizzle.__drizzle_migrations` table.
 * This lets the Docker runner image omit `drizzle-kit` and all devDependencies.
 */
async function main() {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
        console.error('DATABASE_URL belum diisi.');
        process.exit(1);
    }

    const migrationsFolder =
        process.env.DRIZZLE_MIGRATIONS_DIR?.trim() ||
        join(process.cwd(), 'drizzle');

    const sql = postgres(connectionString, {
        max: 1,
        connect_timeout: 15,
        idle_timeout: 5,
        onnotice: () => {
            // Suppress benign IF NOT EXISTS notices during idempotent deploys.
        },
    });

    try {
        await migrate(drizzle(sql), { migrationsFolder });
        console.log('[migrate] Migrasi database selesai.');
    } finally {
        await sql.end({ timeout: 5 });
    }
}

main().catch((error) => {
    console.error(
        '[migrate] Migrasi database gagal:',
        error instanceof Error ? error.message : error,
    );
    if (error instanceof Error && 'cause' in error && error.cause) {
        console.error('[migrate] Cause:', error.cause);
    }
    process.exit(1);
});
