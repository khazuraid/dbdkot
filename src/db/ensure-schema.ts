import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { getDb } from './index';

const globalForSchemaGuard = globalThis as unknown as {
    __waliEpiEnsureSchemaPromise?: Promise<void>;
};

function isBuildPlaceholderUrl(url: string | undefined): boolean {
    if (!url) return true;
    const trimmed = url.trim();
    if (!trimmed) return true;
    return trimmed.includes('@127.0.0.1:5432/build') || trimmed.endsWith('/build');
}

async function applyIdempotentColumnGuards(): Promise<void> {
    const db = getDb();
    await db.execute(
        sql.raw(`
            ALTER TABLE "reports_rs" ALTER COLUMN "patient_nik_encrypted" DROP NOT NULL;
            ALTER TABLE "kelurahan" ADD COLUMN IF NOT EXISTS "rt_counts_by_rw" jsonb;
            ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_institution_id" uuid;
            ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_facility_name" text;
            DO $$ BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint WHERE conname = 'reports_rs_source_institution_id_institutions_id_fk'
                ) THEN
                    ALTER TABLE "reports_rs"
                        ADD CONSTRAINT "reports_rs_source_institution_id_institutions_id_fk"
                        FOREIGN KEY ("source_institution_id")
                        REFERENCES "public"."institutions"("id")
                        ON DELETE set null
                        ON UPDATE no action;
                END IF;
            END $$;
        `),
    );
}

/**
 * Ensures pending Drizzle migrations and critical idempotent columns are applied
 * once at Node.js server boot. Safe to call during startup: skips build-time
 * placeholders and logs errors without crashing the process.
 */
export function ensureDatabaseSchema(): Promise<void> {
    if (globalForSchemaGuard.__waliEpiEnsureSchemaPromise) {
        return globalForSchemaGuard.__waliEpiEnsureSchemaPromise;
    }

    globalForSchemaGuard.__waliEpiEnsureSchemaPromise = (async () => {
        const dbUrl = process.env.DATABASE_URL;
        if (isBuildPlaceholderUrl(dbUrl)) {
            return;
        }

        try {
            const db = getDb();
            const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

            if (fs.existsSync(path.join(migrationsFolder, 'meta', '_journal.json'))) {
                try {
                    await migrate(db, { migrationsFolder });
                } catch (migrateErr) {
                    console.error(
                        JSON.stringify({
                            level: 'warn',
                            event: 'ensure_schema_migrate_warning',
                            message:
                                migrateErr instanceof Error
                                    ? migrateErr.message
                                    : String(migrateErr),
                        }),
                    );
                }
            }

            await applyIdempotentColumnGuards();
            console.info(
                JSON.stringify({
                    level: 'info',
                    event: 'ensure_schema_ready',
                }),
            );
        } catch (err) {
            console.error(
                JSON.stringify({
                    level: 'error',
                    event: 'ensure_schema_failed',
                    message: err instanceof Error ? err.message : String(err),
                }),
            );
        }
    })();

    return globalForSchemaGuard.__waliEpiEnsureSchemaPromise;
}
