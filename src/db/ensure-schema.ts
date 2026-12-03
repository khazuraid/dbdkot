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

const IDEMPOTENT_SCHEMA_GUARDS: ReadonlyArray<{ label: string; sqlText: string }> = [
    {
        label: 'reports_pe_rt',
        sqlText: `ALTER TABLE "reports_pe" ADD COLUMN IF NOT EXISTS "rt" text`,
    },
    {
        label: 'reports_pe_rw',
        sqlText: `ALTER TABLE "reports_pe" ADD COLUMN IF NOT EXISTS "rw" text`,
    },
    {
        label: 'reports_rs_rt',
        sqlText: `ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "rt" text`,
    },
    {
        label: 'reports_rs_rw',
        sqlText: `ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "rw" text`,
    },
    {
        label: 'reports_rs_patient_nik_nullable',
        sqlText: `ALTER TABLE "reports_rs" ALTER COLUMN "patient_nik_encrypted" DROP NOT NULL`,
    },
    {
        label: 'kelurahan_rt_counts_by_rw',
        sqlText: `ALTER TABLE "kelurahan" ADD COLUMN IF NOT EXISTS "rt_counts_by_rw" jsonb`,
    },
    {
        label: 'reports_rs_source_institution_id',
        sqlText: `ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_institution_id" uuid`,
    },
    {
        label: 'reports_rs_source_facility_name',
        sqlText: `ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_facility_name" text`,
    },
    {
        label: 'reports_rs_source_institution_fk',
        sqlText: `DO $$ BEGIN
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
        END $$`,
    },
    {
        label: 'wa_dispatches_external_message_id',
        sqlText: `ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "external_message_id" text`,
    },
    {
        label: 'wa_dispatches_external_msg_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wa_dispatches_external_msg_idx" ON "wa_dispatches" ("external_message_id")`,
    },
    {
        label: 'wa_webhook_events_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "wa_webhook_events" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "idempotency_key" text NOT NULL,
            "session_id" text,
            "event_type" text NOT NULL,
            "external_message_id" text,
            "status_summary" text,
            "payload_meta" jsonb,
            "created_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "wa_webhook_events_idempotency_key" UNIQUE("idempotency_key")
        )`,
    },
    {
        label: 'wa_webhook_events_received_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wa_webhook_events_received_idx" ON "wa_webhook_events" ("created_at")`,
    },
    {
        label: 'wa_contact_trust_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "wa_contact_trust" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "phone" text NOT NULL,
            "last_inbound_at" timestamp,
            "last_outbound_at" timestamp,
            "last_delivered_at" timestamp,
            "last_read_at" timestamp,
            "consecutive_failures" integer DEFAULT 0 NOT NULL,
            "is_suppressed" boolean DEFAULT false NOT NULL,
            "suppress_reason" text,
            "created_at" timestamp DEFAULT now() NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "wa_contact_trust_phone_key" UNIQUE("phone")
        )`,
    },
    {
        label: 'wa_contact_trust_suppressed_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wa_contact_trust_suppressed_idx" ON "wa_contact_trust" ("is_suppressed")`,
    },
];

async function applyIdempotentColumnGuards(): Promise<boolean> {
    const db = getDb();
    let allOk = true;
    for (const guard of IDEMPOTENT_SCHEMA_GUARDS) {
        try {
            await db.execute(sql.raw(guard.sqlText));
        } catch (err) {
            allOk = false;
            console.error(
                JSON.stringify({
                    level: 'warn',
                    event: 'ensure_schema_guard_warning',
                    guard: guard.label,
                    message: err instanceof Error ? err.message : String(err),
                }),
            );
        }
    }
    return allOk;
}

/**
 * Ensures pending Drizzle migrations and critical idempotent columns are applied
 * once at Node.js server boot. Safe to call during startup or on-demand: skips
 * build-time placeholders and resets the cached promise on failure so the next
 * request can retry once PostgreSQL is ready.
 */
export function ensureDatabaseSchema(): Promise<void> {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
        return Promise.resolve();
    }
    if (globalForSchemaGuard.__waliEpiEnsureSchemaPromise) {
        return globalForSchemaGuard.__waliEpiEnsureSchemaPromise;
    }

    const run = (async () => {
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

            const guardsOk = await applyIdempotentColumnGuards();
            if (!guardsOk) {
                globalForSchemaGuard.__waliEpiEnsureSchemaPromise = undefined;
                return;
            }
            console.info(
                JSON.stringify({
                    level: 'info',
                    event: 'ensure_schema_ready',
                }),
            );
        } catch (err) {
            globalForSchemaGuard.__waliEpiEnsureSchemaPromise = undefined;
            console.error(
                JSON.stringify({
                    level: 'error',
                    event: 'ensure_schema_failed',
                    message: err instanceof Error ? err.message : String(err),
                }),
            );
        }
    })();

    globalForSchemaGuard.__waliEpiEnsureSchemaPromise = run;
    return run;
}
