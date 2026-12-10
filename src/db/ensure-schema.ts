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
    {
        label: 'abj_enum_building_type',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."AbjBuildingType" AS ENUM('RUMAH', 'SEKOLAH', 'TEMPAT_IBADAH', 'PASAR', 'KANTOR', 'FASYANKES', 'TTU_LAINNYA');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'abj_enum_input_mode',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."AbjInputMode" AS ENUM('REKAP', 'DETAIL');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'abj_enum_survey_category',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."AbjSurveyCategory" AS ENUM('PJB_RUTIN', 'G1R1J', 'TTU', 'SURVEI_KHUSUS');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'abj_enum_survey_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."AbjSurveyStatus" AS ENUM('DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'entity_type_abj_survey',
        sqlText: `ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'ABJ_SURVEY'`,
    },
    {
        label: 'abj_surveys_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "abj_surveys" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "survey_number" text NOT NULL,
            "institution_id" uuid NOT NULL,
            "kelurahan_id" uuid,
            "kelurahan_name" text NOT NULL,
            "kecamatan" text NOT NULL,
            "kota" text,
            "provinsi" text,
            "rw" text,
            "rt" text,
            "survey_date" timestamp with time zone NOT NULL,
            "period_year" integer NOT NULL,
            "period_month" integer NOT NULL,
            "period_week" integer NOT NULL,
            "category" "AbjSurveyCategory" DEFAULT 'PJB_RUTIN' NOT NULL,
            "input_mode" "AbjInputMode" DEFAULT 'REKAP' NOT NULL,
            "officer_name" text NOT NULL,
            "officer_id" uuid NOT NULL,
            "jumantik_count" integer DEFAULT 0 NOT NULL,
            "houses_inspected" integer DEFAULT 0 NOT NULL,
            "houses_positive" integer DEFAULT 0 NOT NULL,
            "houses_free" integer DEFAULT 0 NOT NULL,
            "containers_inspected" integer DEFAULT 0 NOT NULL,
            "containers_positive" integer DEFAULT 0 NOT NULL,
            "containers_inside_inspected" integer DEFAULT 0 NOT NULL,
            "containers_inside_positive" integer DEFAULT 0 NOT NULL,
            "containers_outside_inspected" integer DEFAULT 0 NOT NULL,
            "containers_outside_positive" integer DEFAULT 0 NOT NULL,
            "container_breakdown" jsonb,
            "abj" numeric(5, 2) NOT NULL,
            "house_index" numeric(5, 2) NOT NULL,
            "container_index" numeric(5, 2) NOT NULL,
            "breteau_index" numeric(6, 2) NOT NULL,
            "abj_zone" text NOT NULL,
            "abate_distributed" boolean DEFAULT false NOT NULL,
            "abate_gram" numeric(8, 2) DEFAULT '0' NOT NULL,
            "psn_done" boolean DEFAULT false NOT NULL,
            "notes" text,
            "status" "AbjSurveyStatus" DEFAULT 'DRAFT' NOT NULL,
            "submitted_at" timestamp with time zone,
            "verified_at" timestamp with time zone,
            "verified_by_id" uuid,
            "verification_notes" text,
            "created_by_id" uuid NOT NULL,
            "updated_by_id" uuid,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
            CONSTRAINT "abj_surveys_survey_number_unique" UNIQUE("survey_number")
        )`,
    },
    {
        label: 'abj_survey_premises_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "abj_survey_premises" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "survey_id" uuid NOT NULL,
            "sequence_number" integer NOT NULL,
            "building_type" "AbjBuildingType" DEFAULT 'RUMAH' NOT NULL,
            "owner_or_place_name" text NOT NULL,
            "address_detail" text,
            "rt" text,
            "rw" text,
            "latitude" double precision,
            "longitude" double precision,
            "inside_containers_inspected" integer DEFAULT 0 NOT NULL,
            "inside_containers_positive" integer DEFAULT 0 NOT NULL,
            "outside_containers_inspected" integer DEFAULT 0 NOT NULL,
            "outside_containers_positive" integer DEFAULT 0 NOT NULL,
            "is_positive" boolean DEFAULT false NOT NULL,
            "container_details" jsonb,
            "abate_given" boolean DEFAULT false NOT NULL,
            "notes" text,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'abj_fks',
        sqlText: `DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_survey_premises_survey_id_abj_surveys_id_fk') THEN
                ALTER TABLE "abj_survey_premises" ADD CONSTRAINT "abj_survey_premises_survey_id_abj_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."abj_surveys"("id") ON DELETE cascade ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_institution_id_institutions_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE no action ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_kelurahan_id_kelurahan_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_kelurahan_id_kelurahan_id_fk" FOREIGN KEY ("kelurahan_id") REFERENCES "public"."kelurahan"("id") ON DELETE set null ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_officer_id_users_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_officer_id_users_id_fk" FOREIGN KEY ("officer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_verified_by_id_users_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_verified_by_id_users_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_created_by_id_users_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'abj_surveys_updated_by_id_users_id_fk') THEN
                ALTER TABLE "abj_surveys" ADD CONSTRAINT "abj_surveys_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
            END IF;
        END $$`,
    },
    {
        label: 'abj_survey_premises_survey_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_survey_premises_survey_idx" ON "abj_survey_premises" USING btree ("survey_id")`,
    },
    {
        label: 'abj_surveys_inst_period_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_inst_period_idx" ON "abj_surveys" USING btree ("institution_id","period_year","period_month")`,
    },
    {
        label: 'abj_surveys_kel_id_period_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_kel_id_period_idx" ON "abj_surveys" USING btree ("kelurahan_id","period_year","period_month")`,
    },
    {
        label: 'abj_surveys_kel_name_period_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_kel_name_period_idx" ON "abj_surveys" USING btree ("kelurahan_name","period_year","period_month")`,
    },
    {
        label: 'abj_surveys_status_date_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_status_date_idx" ON "abj_surveys" USING btree ("status","survey_date")`,
    },
    {
        label: 'abj_surveys_category_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_category_idx" ON "abj_surveys" USING btree ("category")`,
    },
    {
        label: 'abj_enum_category_pt',
        sqlText: `ALTER TYPE "public"."AbjSurveyCategory" ADD VALUE IF NOT EXISTS 'PT'`,
    },
    {
        label: 'abj_enum_category_tpp',
        sqlText: `ALTER TYPE "public"."AbjSurveyCategory" ADD VALUE IF NOT EXISTS 'TPP'`,
    },
    {
        label: 'abj_enum_building_hotel',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'HOTEL_PENGINAPAN'`,
    },
    {
        label: 'abj_enum_building_terminal',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'TERMINAL_STASIUN'`,
    },
    {
        label: 'abj_enum_building_pt',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'PERUSAHAAN_PT'`,
    },
    {
        label: 'abj_enum_building_pabrik',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'PABRIK_INDUSTRI'`,
    },
    {
        label: 'abj_enum_building_gudang',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'GUDANG_WORKSHOP'`,
    },
    {
        label: 'abj_enum_building_restoran',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'RESTORAN_RM'`,
    },
    {
        label: 'abj_enum_building_depot',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'DEPOT_AIR'`,
    },
    {
        label: 'abj_enum_building_kantin',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'KANTIN_TPP'`,
    },
    {
        label: 'abj_enum_building_katering',
        sqlText: `ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'KATERING_TPP'`,
    },
    {
        label: 'abj_surveys_location_name_col',
        sqlText: `ALTER TABLE "abj_surveys" ADD COLUMN IF NOT EXISTS "location_name" text`,
    },
    {
        label: 'abj_surveys_location_subtype_col',
        sqlText: `ALTER TABLE "abj_surveys" ADD COLUMN IF NOT EXISTS "location_subtype" text`,
    },
    {
        label: 'abj_surveys_location_lookup_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "abj_surveys_location_lookup_idx" ON "abj_surveys" USING btree ("kelurahan_id","category","location_name")`,
    },
    {
        label: 'reports_rs_nik_hash_open_uniq',
        sqlText: `DO $$ BEGIN
            DROP INDEX IF EXISTS "reports_rs_nik_hash_active_uniq";
            CREATE UNIQUE INDEX IF NOT EXISTS "reports_rs_nik_hash_open_uniq"
                ON "reports_rs" ("patient_nik_hash")
                WHERE "patient_nik_hash" IS NOT NULL
                  AND "status" NOT IN ('CLOSED', 'REJECTED', 'ARCHIVED_CROSS_BORDER');
        EXCEPTION WHEN unique_violation THEN
            NULL;
        END $$`,
    },
    {
        label: 'attachments_file_data_col',
        sqlText: `ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "file_data" bytea`,
    },
    {
        label: 'users_act_as_dinkes',
        sqlText: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "act_as_dinkes" boolean NOT NULL DEFAULT false`,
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
