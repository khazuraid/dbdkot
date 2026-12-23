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
    return (
        trimmed.includes('@127.0.0.1:5432/build') || trimmed.endsWith('/build')
    );
}

const IDEMPOTENT_SCHEMA_GUARDS: ReadonlyArray<{
    label: string;
    sqlText: string;
}> = [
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
        label: 'ai_alerts_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ai_alerts" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "alert_key" text NOT NULL,
            "category" text NOT NULL,
            "program" text NOT NULL,
            "severity" text NOT NULL,
            "entity_type" text,
            "entity_id" uuid,
            "kelurahan" text,
            "institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE set null,
            "title" text NOT NULL,
            "summary" text NOT NULL,
            "factors_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "status" text DEFAULT 'ACTIVE' NOT NULL,
            "notified_at" timestamp with time zone,
            "acknowledged_by" text,
            "acknowledged_at" timestamp with time zone,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
            CONSTRAINT "ai_alerts_alert_key_unique" UNIQUE("alert_key")
        )`,
    },
    {
        label: 'ai_alerts_status_severity_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ai_alerts_status_severity_idx" ON "ai_alerts" ("status", "severity", "created_at" DESC)`,
    },
    {
        label: 'ai_alerts_inst_program_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ai_alerts_inst_program_idx" ON "ai_alerts" ("institution_id", "program", "status")`,
    },
    {
        label: 'ai_alerts_entity_status_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ai_alerts_entity_status_idx" ON "ai_alerts" ("entity_type", "entity_id", "status")`,
    },
    {
        label: 'ai_webhook_endpoints_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ai_webhook_endpoints" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "name" text NOT NULL,
            "url" text NOT NULL,
            "secret_encrypted" text NOT NULL,
            "events" text[] DEFAULT '{}'::text[] NOT NULL,
            "min_severity" text DEFAULT 'HIGH' NOT NULL,
            "is_active" boolean DEFAULT true NOT NULL,
            "consecutive_failures" integer DEFAULT 0 NOT NULL,
            "paused_until" timestamp with time zone,
            "last_delivery_at" timestamp with time zone,
            "last_status_code" integer,
            "recent_deliveries_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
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
    {
        label: 'institutions_is_rabies_center',
        sqlText: `ALTER TABLE "institutions" ADD COLUMN IF NOT EXISTS "is_rabies_center" boolean NOT NULL DEFAULT false`,
    },
    {
        label: 'entity_type_ghpr_report',
        sqlText: `ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'GHPR_REPORT'`,
    },
    {
        label: 'ghpr_enum_report_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_animal_type',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprAnimalType" AS ENUM('ANJING', 'KUCING', 'MONYET', 'KELELAWAR', 'MUSANG', 'RUBAH', 'LAINNYA');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_animal_ownership',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprAnimalOwnership" AS ENUM('PELIHARAAN', 'LIAR');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_exposure_category',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprExposureCategory" AS ENUM('KATEGORI_1', 'KATEGORI_2', 'KATEGORI_3');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_var_regimen',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprVarRegimen" AS ENUM('ZAGREB_211', 'ESSEN_5', 'ESSEN_4', 'INTRADERMAL_222', 'BOOSTER', 'NONE', 'CUSTOM');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_dose_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprDoseStatus" AS ENUM('SCHEDULED', 'COMPLETED', 'STOPPED_HEALTHY_HPR', 'MISSED', 'NOT_REQUIRED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_observation_result',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprObservationResult" AS ENUM('NOT_STARTED', 'OBSERVING', 'HEALTHY_14D', 'RABIES_SYMPTOMS', 'DIED', 'ESCAPED_LOST');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_enum_patient_outcome',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprPatientOutcome" AS ENUM('MONITORING', 'RECOVERED_COMPLETED', 'SUSPECT_LYSSA', 'DIED_RABIES', 'LOST_TO_FOLLOW_UP');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_reports_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ghpr_reports" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "report_number" text NOT NULL UNIQUE,
            "medical_record_number" text,
            "patient_name_encrypted" text NOT NULL,
            "patient_nik_encrypted" text,
            "patient_nik_hash" text,
            "patient_birth_place" text,
            "patient_birth_date" timestamp with time zone,
            "patient_age" integer NOT NULL,
            "patient_gender" "Gender" NOT NULL,
            "patient_occupation" text,
            "phone_primary_encrypted" text,
            "phone_secondary_encrypted" text,
            "patient_address_encrypted" text NOT NULL,
            "incident_address_encrypted" text,
            "incident_same_as_domicile" boolean DEFAULT false NOT NULL,
            "provinsi" text,
            "kota" text,
            "kecamatan" text,
            "kelurahan" text,
            "rt" text,
            "rw" text,
            "latitude" double precision,
            "longitude" double precision,
            "incident_kelurahan" text,
            "incident_kecamatan" text,
            "incident_kota" text,
            "incident_latitude" double precision,
            "incident_longitude" double precision,
            "incident_at" timestamp with time zone NOT NULL,
            "chronology" text,
            "has_provocation" boolean DEFAULT false NOT NULL,
            "animal_type" "GhprAnimalType" NOT NULL,
            "animal_type_other" text,
            "animal_ownership" "GhprAnimalOwnership" NOT NULL,
            "animal_condition_at_incident" text,
            "animal_vaccinated_last_year" text DEFAULT 'TIDAK' NOT NULL,
            "exposure_category" "GhprExposureCategory" NOT NULL,
            "is_high_risk_wound" boolean DEFAULT false NOT NULL,
            "wound_body_areas" text[] DEFAULT '{}'::text[] NOT NULL,
            "wound_area_specific" text,
            "wound_type" text,
            "deferral_animal_healthy_owned" boolean DEFAULT false NOT NULL,
            "deferral_observable_14d" boolean DEFAULT false NOT NULL,
            "prep_status" text DEFAULT 'BELUM_PERNAH' NOT NULL,
            "pep_status" text DEFAULT 'BELUM_PERNAH' NOT NULL,
            "previous_exposure_interval" text,
            "wound_wash_timing" text DEFAULT 'LE_12H' NOT NULL,
            "wound_wash_with_soap_15m" boolean DEFAULT true NOT NULL,
            "wound_antiseptic_given" boolean DEFAULT true NOT NULL,
            "var_given" boolean DEFAULT false NOT NULL,
            "var_action_type" text,
            "var_initial_day" integer,
            "var_regimen" "GhprVarRegimen" DEFAULT 'ZAGREB_211' NOT NULL,
            "var_route" text,
            "sar_given" boolean DEFAULT false NOT NULL,
            "sar_type" text,
            "sar_date" timestamp with time zone,
            "sar_dose" text,
            "sar_skin_test_result" text,
            "observation_start_date" timestamp with time zone,
            "observation_target_end_date" timestamp with time zone,
            "observation_result" "GhprObservationResult" DEFAULT 'NOT_STARTED' NOT NULL,
            "observation_notes" text,
            "disnak_officer_name" text,
            "animal_monitoring_completed_at" timestamp with time zone,
            "animal_monitoring_completed_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "lab_specimen_tested" boolean DEFAULT false NOT NULL,
            "lab_specimen_result" text,
            "patient_outcome" "GhprPatientOutcome" DEFAULT 'MONITORING' NOT NULL,
            "outcome_notes" text,
            "is_klb_alert" boolean DEFAULT false NOT NULL,
            "source_type" text DEFAULT 'RS' NOT NULL,
            "source_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "source_facility_name" text,
            "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
            "assigned_puskesmas_id" uuid REFERENCES "public"."institutions"("id"),
            "assigned_to_id" uuid REFERENCES "public"."users"("id"),
            "rabies_center_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "cross_border_target_city" text,
            "cross_border_notes" text,
            "status" "GhprReportStatus" DEFAULT 'DRAFT' NOT NULL,
            "assigned_at" timestamp with time zone,
            "accepted_at" timestamp with time zone,
            "puskesmas_reviewed_at" timestamp with time zone,
            "rejection_reason" text,
            "rejection_category" text,
            "rejected_by" uuid,
            "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "verified_at" timestamp with time zone,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "updated_by_id" uuid REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'ghpr_reports_institution_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_institution_idx" ON "ghpr_reports" ("institution_id")`,
    },
    {
        label: 'ghpr_reports_assigned_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_assigned_idx" ON "ghpr_reports" ("assigned_puskesmas_id")`,
    },
    {
        label: 'ghpr_reports_rabies_center_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_rabies_center_idx" ON "ghpr_reports" ("rabies_center_institution_id")`,
    },
    {
        label: 'ghpr_reports_status_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_status_idx" ON "ghpr_reports" ("status")`,
    },
    {
        label: 'ghpr_reports_nik_hash_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_nik_hash_idx" ON "ghpr_reports" ("patient_nik_hash")`,
    },
    {
        label: 'ghpr_reports_incident_at_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_reports_incident_at_idx" ON "ghpr_reports" ("incident_at")`,
    },
    {
        label: 'ghpr_reports_animal_monitoring_completed_at_col',
        sqlText: `ALTER TABLE "ghpr_reports" ADD COLUMN IF NOT EXISTS "animal_monitoring_completed_at" timestamp with time zone`,
    },
    {
        label: 'ghpr_reports_animal_monitoring_completed_by_col',
        sqlText: `ALTER TABLE "ghpr_reports" ADD COLUMN IF NOT EXISTS "animal_monitoring_completed_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL`,
    },
    {
        label: 'ghpr_var_doses_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ghpr_var_doses" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "ghpr_report_id" uuid NOT NULL REFERENCES "public"."ghpr_reports"("id") ON DELETE CASCADE,
            "day_label" text NOT NULL,
            "day_number" integer NOT NULL,
            "dose_type" text DEFAULT 'VAR' NOT NULL,
            "dose_count" integer DEFAULT 1 NOT NULL,
            "scheduled_date" timestamp with time zone,
            "administered_at" timestamp with time zone,
            "status" "GhprDoseStatus" DEFAULT 'SCHEDULED' NOT NULL,
            "administered_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "administered_facility_name" text,
            "administered_by_name" text,
            "vaccine_brand" text,
            "batch_number" text,
            "route" text,
            "notes" text,
            "recorded_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "serum_stock_id" uuid,
            "stock_source_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "stock_deducted_qty" integer DEFAULT 0 NOT NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
            CONSTRAINT "ghpr_var_doses_report_day_key" UNIQUE("ghpr_report_id", "day_label")
        )`,
    },
    {
        label: 'ghpr_var_doses_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_var_doses_report_idx" ON "ghpr_var_doses" ("ghpr_report_id")`,
    },
    {
        label: 'ghpr_var_doses_scheduled_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_var_doses_scheduled_idx" ON "ghpr_var_doses" ("scheduled_date", "status")`,
    },
    {
        label: 'wa_dispatches_ghpr_report_id',
        sqlText: `ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "ghpr_report_id" uuid REFERENCES "public"."ghpr_reports"("id") ON DELETE SET NULL`,
    },
    {
        label: 'wa_dispatches_ghpr_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wa_dispatches_ghpr_idx" ON "wa_dispatches" ("ghpr_report_id")`,
    },
    {
        label: 'entity_type_ghpr_serum_stock',
        sqlText: `ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'GHPR_SERUM_STOCK'`,
    },
    {
        label: 'ghpr_serum_enum_product_type',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprSerumProductType" AS ENUM('SAR', 'VAR');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_serum_enum_movement_type',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."GhprSerumMovementType" AS ENUM('IN', 'OUT', 'ADJUSTMENT');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'ghpr_serum_stocks_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ghpr_serum_stocks" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "code" text NOT NULL UNIQUE,
            "name" text NOT NULL,
            "product_type" "GhprSerumProductType" DEFAULT 'SAR' NOT NULL,
            "sar_subtype" text,
            "brand" text,
            "batch_number" text NOT NULL,
            "expiry_date" timestamp with time zone NOT NULL,
            "unit" text DEFAULT 'vial' NOT NULL,
            "current_stock" integer DEFAULT 0 NOT NULL,
            "minimum_stock" integer DEFAULT 5 NOT NULL,
            "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
            "notes" text,
            "is_active" boolean DEFAULT true NOT NULL,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "updated_by_id" uuid REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'ghpr_serum_stocks_inst_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_inst_idx" ON "ghpr_serum_stocks" ("institution_id")`,
    },
    {
        label: 'ghpr_serum_stocks_type_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_type_idx" ON "ghpr_serum_stocks" ("product_type")`,
    },
    {
        label: 'ghpr_serum_stocks_expiry_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_expiry_idx" ON "ghpr_serum_stocks" ("expiry_date")`,
    },
    {
        label: 'ghpr_serum_movements_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "ghpr_serum_movements" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "stock_id" uuid NOT NULL REFERENCES "public"."ghpr_serum_stocks"("id") ON DELETE CASCADE,
            "movement_type" "GhprSerumMovementType" NOT NULL,
            "quantity" integer NOT NULL,
            "stock_before" integer NOT NULL,
            "stock_after" integer NOT NULL,
            "reason" text NOT NULL,
            "ghpr_report_id" uuid REFERENCES "public"."ghpr_reports"("id") ON DELETE SET NULL,
            "ghpr_var_dose_id" uuid REFERENCES "public"."ghpr_var_doses"("id") ON DELETE SET NULL,
            "performed_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'ghpr_serum_movements_stock_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_movements_stock_idx" ON "ghpr_serum_movements" ("stock_id")`,
    },
    {
        label: 'ghpr_serum_movements_created_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_movements_created_idx" ON "ghpr_serum_movements" ("created_at")`,
    },
    {
        label: 'program_scope_enum',
        sqlText: `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ProgramScope') THEN CREATE TYPE "public"."ProgramScope" AS ENUM ('ALL', 'ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB'); END IF; END $$`,
    },
    {
        label: 'program_scope_enum_add_paghbtb',
        sqlText: `ALTER TYPE "public"."ProgramScope" ADD VALUE IF NOT EXISTS 'PAGHBTB'`,
    },
    {
        label: 'program_scope_enum_rename_values',
        sqlText: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ProgramScope' AND e.enumlabel = 'DBD') THEN ALTER TYPE "public"."ProgramScope" RENAME VALUE 'DBD' TO 'ARBOVIROSIS'; END IF; IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ProgramScope' AND e.enumlabel = 'GHPR') THEN ALTER TYPE "public"."ProgramScope" RENAME VALUE 'GHPR' TO 'ZOONOSIS'; END IF; END $$`,
    },
    {
        label: 'users_program_scope_col',
        sqlText: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "program_scope" "public"."ProgramScope" NOT NULL DEFAULT 'ALL'`,
    },
    {
        label: 'wilayah_master_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "wilayah_master" ("code" text PRIMARY KEY NOT NULL, "parent_code" text, "level" text NOT NULL, "name" text NOT NULL, "type" text, "synced_at" timestamp DEFAULT now() NOT NULL)`,
    },
    {
        label: 'wilayah_master_level_parent_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wilayah_master_level_parent_idx" ON "wilayah_master" ("level", "parent_code")`,
    },
    {
        label: 'entity_type_paghbtb_report',
        sqlText: `ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'PAGHBTB_REPORT'`,
    },
    {
        label: 'entity_type_lepto_report',
        sqlText: `ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'LEPTO_REPORT'`,
    },
    {
        label: 'lepto_enum_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_case_class',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoCaseClass" AS ENUM('SUSPEK', 'PROBABLE', 'KONFIRMASI');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_occupation',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoOccupation" AS ENUM('PETANI', 'LABORATORIUM', 'VETERINARIAN', 'PETERNAK', 'PETUGAS_KEBERSIHAN', 'LAINNYA');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_outcome',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoOutcome" AS ENUM('MASIH_DIRAWAT', 'SEMBUH', 'SAKIT_RS', 'SAKIT_KLINIK', 'SAKIT_RUMAH', 'MENINGGAL');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_specimen_type',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoSpecimenType" AS ENUM('SERUM_DARAH', 'URINE');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_hygiene_frequency',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoHygieneFrequency" AS ENUM('YA', 'KADANG_KADANG', 'TIDAK_PERNAH');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'lepto_enum_weekly_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."LeptoWeeklyStatus" AS ENUM('DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'wa_dispatches_lepto_report_id',
        sqlText: `ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "lepto_report_id" uuid`,
    },
    {
        label: 'ghpr_serum_enum_sabu',
        sqlText: `ALTER TYPE "public"."GhprSerumProductType" ADD VALUE IF NOT EXISTS 'SABU'`,
    },
    {
        label: 'paghbtb_enum_status',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."PaghbtbReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'paghbtb_enum_agent_category',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."PaghbtbAgentCategory" AS ENUM('HEWAN_BERBISA', 'TUMBUHAN_JAMUR_BERACUN');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'paghbtb_enum_mechanism',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."PaghbtbExposureMechanism" AS ENUM('GIGITAN', 'SENGATAN', 'SEMBURAN_BISA', 'TERTELAN_KONSUMSI', 'KONTAK_KULIT_MUKOSA', 'LAINNYA');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'paghbtb_enum_care_plan',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."PaghbtbCarePlan" AS ENUM('RAWAT_JALAN', 'RAWAT_INAP', 'APS', 'RUJUK', 'OBSERVASI_IGD');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'paghbtb_enum_outcome',
        sqlText: `DO $$ BEGIN
            CREATE TYPE "public"."PaghbtbOutcome" AS ENUM('MASIH_DIRAWAT', 'SEMBUH', 'DIRUJUK', 'APS', 'CACAT_DISABILITAS', 'MENINGGAL');
        EXCEPTION WHEN duplicate_object THEN null; END $$`,
    },
    {
        label: 'paghbtb_reports_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "paghbtb_reports" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "report_number" text NOT NULL UNIQUE,
            "medical_record_number" text,
            "patient_name_encrypted" text NOT NULL,
            "patient_nik_encrypted" text,
            "patient_nik_hash" text,
            "patient_birth_place" text,
            "patient_birth_date" timestamp with time zone,
            "patient_age" integer NOT NULL,
            "patient_gender" "Gender" NOT NULL,
            "phone_primary_encrypted" text,
            "phone_secondary_encrypted" text,
            "patient_address_encrypted" text NOT NULL,
            "patient_occupation" text,
            "provinsi" text,
            "kota" text,
            "kecamatan" text,
            "kelurahan" text,
            "rt" text,
            "rw" text,
            "incident_at" timestamp with time zone NOT NULL,
            "incident_same_as_domicile" boolean DEFAULT true NOT NULL,
            "incident_address_encrypted" text,
            "incident_kelurahan" text,
            "incident_kecamatan" text,
            "incident_kota" text,
            "agent_category" "PaghbtbAgentCategory" DEFAULT 'HEWAN_BERBISA' NOT NULL,
            "agent_type" text NOT NULL,
            "agent_detail" text,
            "chronology" text,
            "activity_at_incident" text,
            "exposure_mechanism" "PaghbtbExposureMechanism" DEFAULT 'GIGITAN' NOT NULL,
            "bite_count" integer DEFAULT 1 NOT NULL,
            "affected_body_areas" text[] DEFAULT '{}'::text[] NOT NULL,
            "affected_body_detail" text,
            "envenomation_grade" text DEFAULT 'LOKAL' NOT NULL,
            "symptom_tags" text[] DEFAULT '{}'::text[] NOT NULL,
            "first_aid_tags" text[] DEFAULT '{}'::text[] NOT NULL,
            "igd_initial_treatment" text,
            "care_plan" "PaghbtbCarePlan" DEFAULT 'RAWAT_JALAN' NOT NULL,
            "dpjp_name" text,
            "dpjp_follow_up_treatment" text,
            "antivenom_given" boolean DEFAULT false NOT NULL,
            "antivenom_type" text,
            "antivenom_vial_count" integer,
            "antivenom_administered_at" timestamp with time zone,
            "antivenom_brand" text,
            "antivenom_batch" text,
            "antivenom_route" text,
            "antivenom_repeat_given" boolean DEFAULT false NOT NULL,
            "antivenom_total_vials" integer,
            "antivenom_adverse_reaction" boolean DEFAULT false NOT NULL,
            "antivenom_adverse_notes" text,
            "patient_outcome" "PaghbtbOutcome" DEFAULT 'MASIH_DIRAWAT' NOT NULL,
            "discharge_date" timestamp with time zone,
            "outcome_notes" text,
            "is_severe_alert" boolean DEFAULT false NOT NULL,
            "source_type" text DEFAULT 'RS' NOT NULL,
            "source_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "source_facility_name" text,
            "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
            "assigned_puskesmas_id" uuid REFERENCES "public"."institutions"("id"),
            "assigned_to_id" uuid REFERENCES "public"."users"("id"),
            "cross_border_target_city" text,
            "cross_border_notes" text,
            "status" "PaghbtbReportStatus" DEFAULT 'DRAFT' NOT NULL,
            "assigned_at" timestamp with time zone,
            "accepted_at" timestamp with time zone,
            "puskesmas_reviewed_at" timestamp with time zone,
            "rejection_reason" text,
            "rejection_category" text,
            "rejected_by" uuid,
            "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "verified_at" timestamp with time zone,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "updated_by_id" uuid REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'paghbtb_reports_institution_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_institution_idx" ON "paghbtb_reports" ("institution_id")`,
    },
    {
        label: 'paghbtb_reports_assigned_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_assigned_idx" ON "paghbtb_reports" ("assigned_puskesmas_id")`,
    },
    {
        label: 'paghbtb_reports_status_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_status_idx" ON "paghbtb_reports" ("status")`,
    },
    {
        label: 'paghbtb_reports_incident_at_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_incident_at_idx" ON "paghbtb_reports" ("incident_at")`,
    },
    {
        label: 'paghbtb_reports_agent_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_agent_idx" ON "paghbtb_reports" ("agent_category")`,
    },
    {
        label: 'paghbtb_reports_nik_hash_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "paghbtb_reports_nik_hash_idx" ON "paghbtb_reports" ("patient_nik_hash")`,
    },
    {
        label: 'wa_dispatches_paghbtb_report_id',
        sqlText: `ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "paghbtb_report_id" uuid REFERENCES "public"."paghbtb_reports"("id") ON DELETE SET NULL`,
    },
    {
        label: 'wa_dispatches_paghbtb_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "wa_dispatches_paghbtb_idx" ON "wa_dispatches" ("paghbtb_report_id")`,
    },
    {
        label: 'leptospirosis_reports_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "leptospirosis_reports" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "report_number" text NOT NULL UNIQUE,
            "medical_record_number" text,
            "patient_name_encrypted" text NOT NULL,
            "patient_nik_encrypted" text,
            "patient_nik_hash" text,
            "patient_birth_date" timestamp with time zone,
            "patient_age" integer NOT NULL,
            "patient_age_months" integer,
            "patient_gender" "Gender" NOT NULL,
            "parent_or_kk_name" text,
            "phone_encrypted" text,
            "patient_address_encrypted" text NOT NULL,
            "occupation" "LeptoOccupation",
            "occupation_other" text,
            "work_address" text,
            "relative_name" text,
            "relative_address" text,
            "relative_phone_encrypted" text,
            "provinsi" text,
            "kota" text,
            "kecamatan" text,
            "kelurahan" text,
            "rt" text,
            "rw" text,
            "latitude" double precision,
            "longitude" double precision,
            "onset_date" timestamp with time zone NOT NULL,
            "admission_date" timestamp with time zone,
            "ward_name" text,
            "hospital_history" jsonb,
            "outcome" "LeptoOutcome" DEFAULT 'MASIH_DIRAWAT' NOT NULL,
            "outcome_date" timestamp with time zone,
            "medication_date" timestamp with time zone,
            "sym_fever" boolean DEFAULT false NOT NULL,
            "sym_headache" boolean DEFAULT false NOT NULL,
            "sym_myalgia" boolean DEFAULT false NOT NULL,
            "sym_malaise" boolean DEFAULT false NOT NULL,
            "sym_conjunctival_suffusion" boolean DEFAULT false NOT NULL,
            "sym_calf_pain" boolean DEFAULT false NOT NULL,
            "sym_jaundice" boolean DEFAULT false NOT NULL,
            "sym_cough_blood" boolean DEFAULT false NOT NULL,
            "sym_hemorrhage" boolean DEFAULT false NOT NULL,
            "sym_anuria_alogoria" boolean DEFAULT false NOT NULL,
            "sym_arrhythmia" boolean DEFAULT false NOT NULL,
            "sym_renal_failure" boolean DEFAULT false NOT NULL,
            "lab_leukocyte" text,
            "lab_platelet_min" text,
            "lab_bilirubin" text,
            "lab_sgot_sgpt_max" text,
            "lab_chest_xray" text,
            "lab_creatinine" text,
            "case_class" "LeptoCaseClass" DEFAULT 'SUSPEK' NOT NULL,
            "is_klb_alert" boolean DEFAULT false NOT NULL,
            "clinical_notes" text,
            "source_type" text DEFAULT 'RS' NOT NULL,
            "source_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL,
            "source_facility_name" text,
            "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
            "assigned_puskesmas_id" uuid REFERENCES "public"."institutions"("id"),
            "assigned_to_id" uuid REFERENCES "public"."users"("id"),
            "cross_border_target_city" text,
            "cross_border_notes" text,
            "status" "LeptoReportStatus" DEFAULT 'DRAFT' NOT NULL,
            "assigned_at" timestamp with time zone,
            "accepted_at" timestamp with time zone,
            "puskesmas_reviewed_at" timestamp with time zone,
            "rejection_reason" text,
            "rejection_category" text,
            "rejected_by" uuid,
            "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "verified_at" timestamp with time zone,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "updated_by_id" uuid REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'lepto_reports_institution_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_reports_institution_idx" ON "leptospirosis_reports" ("institution_id")`,
    },
    {
        label: 'lepto_reports_assigned_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_reports_assigned_idx" ON "leptospirosis_reports" ("assigned_puskesmas_id")`,
    },
    {
        label: 'lepto_reports_status_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_reports_status_idx" ON "leptospirosis_reports" ("status")`,
    },
    {
        label: 'lepto_reports_onset_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_reports_onset_idx" ON "leptospirosis_reports" ("onset_date")`,
    },
    {
        label: 'lepto_reports_nik_hash_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_reports_nik_hash_idx" ON "leptospirosis_reports" ("patient_nik_hash")`,
    },
    {
        label: 'lepto_reports_patient_birth_date_col',
        sqlText: `ALTER TABLE "leptospirosis_reports" ADD COLUMN IF NOT EXISTS "patient_birth_date" timestamp with time zone`,
    },
    {
        label: 'lepto_pe_investigations_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "lepto_pe_investigations" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "report_id" uuid NOT NULL UNIQUE REFERENCES "public"."leptospirosis_reports"("id") ON DELETE CASCADE,
            "pe_date" timestamp with time zone NOT NULL,
            "investigation_date" timestamp with time zone,
            "investigator_name" text,
            "officer_name" text NOT NULL,
            "officer_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "officer_nip" text,
            "rep_name" text,
            "rep_office_jabatan" text,
            "rep_kab_kota" text,
            "rep_provinsi" text,
            "no_epid" text,
            "pe_kelurahan" text,
            "pe_kecamatan" text,
            "pe_kab_kota" text,
            "pe_provinsi" text,
            "pe_phone_encrypted" text,
            "symptom_values" jsonb,
            "disease_timeline" jsonb,
            "pe_outcome" "LeptoOutcome",
            "pe_outcome_date" timestamp with time zone,
            "pe_medication_date" timestamp with time zone,
            "treated_at" jsonb,
            "neighbors_similar_illness" text,
            "neighbors_illness_when" text,
            "flood_two_weeks" text,
            "flood_duration_text" text,
            "drain_condition" text,
            "rats_at_home" text,
            "livestock_at_home" text,
            "visited_forest_field" text,
            "flood_contact_commute" text,
            "rats_at_work" text,
            "animals_at_work" text,
            "act_clean_drain_apd" text,
            "act_irrigation_apd" text,
            "act_flood_contact_apd" text,
            "act_wash_river" text,
            "act_bathe_river" text,
            "act_mine_fish_river" text,
            "contact_rat_apd" text,
            "contact_livestock_apd" text,
            "hygiene_wash_frequency" "LeptoHygieneFrequency",
            "hygiene_soap_disinfectant" text,
            "has_skin_wound" text,
            "wound_care" text,
            "raw_food_stock" text,
            "raw_food_storage" text,
            "ready_food_storage" text,
            "rat_control_done" text,
            "rat_control_action" text,
            "similar_cases" jsonb,
            "specimens" jsonb,
            "contact_officers" jsonb,
            "investigation_team" jsonb,
            "klb_population_at_risk" integer,
            "klb_rodent_contacts" integer,
            "klb_flood_monitored" integer,
            "klb_flood_fever" integer,
            "klb_flood_blood_routine" integer,
            "klb_flood_leukocytosis" integer,
            "klb_flood_serum_taken" integer,
            "klb_flood_rdt_positive" integer,
            "klb_flood_rdt_negative" integer,
            "form_data" jsonb,
            "conclusion" text,
            "recommendation" text,
            "version" integer DEFAULT 1 NOT NULL,
            "status" "ReportPEStatus" DEFAULT 'DRAFT' NOT NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'lepto_pe_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_pe_report_idx" ON "lepto_pe_investigations" ("report_id")`,
    },
    {
        label: 'lepto_pe_officer_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_pe_institution_officer_idx" ON "lepto_pe_investigations" ("officer_id")`,
    },
    {
        label: 'lepto_weekly_monitorings_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "lepto_weekly_monitorings" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
            "year" integer NOT NULL,
            "week_number" integer NOT NULL,
            "report_date" timestamp with time zone,
            "entries" jsonb,
            "is_nil" boolean DEFAULT false NOT NULL,
            "risk_note" text,
            "status" "LeptoWeeklyStatus" DEFAULT 'DRAFT' NOT NULL,
            "officer_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "officer_name" text,
            "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "verified_at" timestamp with time zone,
            "rejection_reason" text,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
            "updated_by_id" uuid REFERENCES "public"."users"("id"),
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
            CONSTRAINT "lepto_weekly_institution_week_key" UNIQUE("institution_id", "year", "week_number")
        )`,
    },
    {
        label: 'lepto_weekly_institution_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_weekly_institution_idx" ON "lepto_weekly_monitorings" ("institution_id")`,
    },
    {
        label: 'lepto_weekly_status_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "lepto_weekly_status_idx" ON "lepto_weekly_monitorings" ("status")`,
    },
    {
        label: 'ghpr_reports_treatment_date',
        sqlText: `ALTER TABLE "ghpr_reports" ADD COLUMN IF NOT EXISTS "treatment_date" timestamp with time zone`,
    },
    {
        label: 'paghbtb_reports_treatment_date',
        sqlText: `ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "treatment_date" timestamp with time zone`,
    },
    {
        label: 'paghbtb_reports_patient_occupation',
        sqlText: `ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "patient_occupation" text`,
    },
    {
        label: 'paghbtb_reports_activity_at_incident',
        sqlText: `ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "activity_at_incident" text`,
    },
    {
        label: 'paghbtb_reports_latitude',
        sqlText: `ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "latitude" double precision`,
    },
    {
        label: 'paghbtb_reports_longitude',
        sqlText: `ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "longitude" double precision`,
    },
    {
        label: 'short_links_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "short_links" (
            "code" text PRIMARY KEY NOT NULL,
            "target_path" text NOT NULL UNIQUE,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'short_links_created_at_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "short_links_created_at_idx" ON "short_links" ("created_at")`,
    },
    {
        label: 'announcements_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "announcements" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "title" text NOT NULL,
            "content" text NOT NULL,
            "priority" text DEFAULT 'INFO' NOT NULL,
            "target_roles" text[] DEFAULT '{}'::text[] NOT NULL,
            "is_pinned" boolean DEFAULT false NOT NULL,
            "is_active" boolean DEFAULT true NOT NULL,
            "expires_at" timestamp with time zone,
            "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE CASCADE,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'announcements_active_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "announcements_active_idx" ON "announcements" ("is_active", "is_pinned", "created_at")`,
    },
    {
        label: 'users_role_profile',
        sqlText: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role_profile" text`,
    },
    {
        label: 'users_custom_permissions',
        sqlText: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "custom_permissions" text[]`,
    },
    {
        label: 'role_permissions_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "role_permissions" (
            "role_profile" text PRIMARY KEY NOT NULL,
            "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
            "updated_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'users_role_profiles',
        sqlText: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role_profiles" text[]`,
    },
    {
        label: 'migrate_dinkes_admin_users',
        sqlText: `UPDATE "users" SET "role_profile" = 'SUPER_ADMIN' WHERE "role_profile" = 'DINKES_ADMIN'`,
    },
    {
        label: 'migrate_dinkes_admin_role_permissions',
        sqlText: `UPDATE "role_permissions" SET "role_profile" = 'SUPER_ADMIN' WHERE "role_profile" = 'DINKES_ADMIN' AND NOT EXISTS (SELECT 1 FROM "role_permissions" WHERE "role_profile" = 'SUPER_ADMIN')`,
    },
    {
        label: 'cleanup_dinkes_admin_role_permissions',
        sqlText: `DELETE FROM "role_permissions" WHERE "role_profile" = 'DINKES_ADMIN'`,
    },
    {
        label: 'backfill_users_role_profiles',
        sqlText: `UPDATE "users" SET "role_profiles" = ARRAY["role_profile"] WHERE "role_profiles" IS NULL AND "role_profile" IS NOT NULL`,
    },
    {
        label: 'ghpr_var_doses_serum_stock_id_col',
        sqlText: `ALTER TABLE "ghpr_var_doses" ADD COLUMN IF NOT EXISTS "serum_stock_id" uuid REFERENCES "public"."ghpr_serum_stocks"("id") ON DELETE SET NULL`,
    },
    {
        label: 'ghpr_var_doses_stock_source_inst_col',
        sqlText: `ALTER TABLE "ghpr_var_doses" ADD COLUMN IF NOT EXISTS "stock_source_institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE SET NULL`,
    },
    {
        label: 'ghpr_var_doses_stock_deducted_qty_col',
        sqlText: `ALTER TABLE "ghpr_var_doses" ADD COLUMN IF NOT EXISTS "stock_deducted_qty" integer DEFAULT 0 NOT NULL`,
    },
    {
        label: 'ghpr_serum_movements_ghpr_report_id_col',
        sqlText: `ALTER TABLE "ghpr_serum_movements" ADD COLUMN IF NOT EXISTS "ghpr_report_id" uuid REFERENCES "public"."ghpr_reports"("id") ON DELETE SET NULL`,
    },
    {
        label: 'ghpr_serum_movements_ghpr_var_dose_id_col',
        sqlText: `ALTER TABLE "ghpr_serum_movements" ADD COLUMN IF NOT EXISTS "ghpr_var_dose_id" uuid REFERENCES "public"."ghpr_var_doses"("id") ON DELETE SET NULL`,
    },
    {
        label: 'ghpr_serum_movements_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "ghpr_serum_movements_report_idx" ON "ghpr_serum_movements" ("ghpr_report_id")`,
    },
    {
        label: 'attachments_ghpr_report_id_col',
        sqlText: `ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "ghpr_report_id" uuid REFERENCES "public"."ghpr_reports"("id") ON DELETE CASCADE`,
    },
    {
        label: 'attachments_paghbtb_report_id_col',
        sqlText: `ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "paghbtb_report_id" uuid REFERENCES "public"."paghbtb_reports"("id") ON DELETE CASCADE`,
    },
    {
        label: 'attachments_lepto_report_id_col',
        sqlText: `ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "lepto_report_id" uuid REFERENCES "public"."leptospirosis_reports"("id") ON DELETE CASCADE`,
    },
    {
        label: 'attachments_ghpr_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "attachments_ghpr_report_idx" ON "attachments" ("ghpr_report_id")`,
    },
    {
        label: 'attachments_paghbtb_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "attachments_paghbtb_report_idx" ON "attachments" ("paghbtb_report_id")`,
    },
    {
        label: 'attachments_lepto_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "attachments_lepto_report_idx" ON "attachments" ("lepto_report_id")`,
    },
    {
        label: 'cross_border_wa_contacts_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "cross_border_wa_contacts" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "target_city" text NOT NULL,
            "target_city_norm" text NOT NULL,
            "institution_name" text NOT NULL,
            "pic_name" text,
            "whatsapp_phone" text NOT NULL,
            "program_scope" text DEFAULT 'ALL' NOT NULL,
            "is_active" boolean DEFAULT true NOT NULL,
            "notes" text,
            "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "updated_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'cross_border_wa_contacts_city_active_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "cross_border_wa_contacts_city_active_idx" ON "cross_border_wa_contacts" ("target_city_norm", "is_active")`,
    },
    {
        label: 'cross_border_wa_contacts_phone_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "cross_border_wa_contacts_phone_idx" ON "cross_border_wa_contacts" ("whatsapp_phone")`,
    },
    {
        label: 'cross_border_referrals_table',
        sqlText: `CREATE TABLE IF NOT EXISTS "cross_border_referrals" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "program" text NOT NULL,
            "report_id" uuid NOT NULL,
            "report_number" text NOT NULL,
            "target_city" text NOT NULL,
            "disposition_notes" text,
            "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "verified_by_name" text,
            "verified_at" timestamp with time zone,
            "token_hash" text NOT NULL UNIQUE,
            "token_prefix" text NOT NULL,
            "pin_hash" text NOT NULL,
            "failed_pin_attempts" integer DEFAULT 0 NOT NULL,
            "pin_locked_until" timestamp with time zone,
            "expires_at" timestamp with time zone NOT NULL,
            "revoked_at" timestamp with time zone,
            "revoked_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "view_count" integer DEFAULT 0 NOT NULL,
            "download_count" integer DEFAULT 0 NOT NULL,
            "last_accessed_at" timestamp with time zone,
            "acknowledged_at" timestamp with time zone,
            "acknowledged_by_name" text,
            "acknowledged_institution" text,
            "acknowledged_note" text,
            "wa_status" text DEFAULT 'PENDING' NOT NULL,
            "wa_recipients_json" jsonb,
            "wa_last_sent_at" timestamp with time zone,
            "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        )`,
    },
    {
        label: 'cross_border_referrals_program_report_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "cross_border_referrals_program_report_idx" ON "cross_border_referrals" ("program", "report_id")`,
    },
    {
        label: 'cross_border_referrals_expires_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "cross_border_referrals_expires_idx" ON "cross_border_referrals" ("expires_at")`,
    },
    {
        label: 'cross_border_referrals_created_idx',
        sqlText: `CREATE INDEX IF NOT EXISTS "cross_border_referrals_created_idx" ON "cross_border_referrals" ("created_at")`,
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

            if (
                fs.existsSync(
                    path.join(migrationsFolder, 'meta', '_journal.json'),
                )
            ) {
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
