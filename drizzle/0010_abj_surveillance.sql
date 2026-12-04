DO $$ BEGIN
	CREATE TYPE "public"."AbjBuildingType" AS ENUM('RUMAH', 'SEKOLAH', 'TEMPAT_IBADAH', 'PASAR', 'KANTOR', 'FASYANKES', 'TTU_LAINNYA');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."AbjInputMode" AS ENUM('REKAP', 'DETAIL');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."AbjSurveyCategory" AS ENUM('PJB_RUTIN', 'G1R1J', 'TTU', 'SURVEI_KHUSUS');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."AbjSurveyStatus" AS ENUM('DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED');
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'ABJ_SURVEY';
EXCEPTION
	WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "abj_survey_premises" (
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
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "abj_surveys" (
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
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wa_contact_trust" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"last_inbound_at" timestamp,
	"last_outbound_at" timestamp,
	"last_delivered_at" timestamp,
	"last_read_at" timestamp,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"is_suppressed" boolean DEFAULT false NOT NULL,
	"suppress_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_contact_trust_phone_key" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wa_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" text NOT NULL,
	"session_id" text,
	"event_type" text NOT NULL,
	"external_message_id" text,
	"status_summary" text,
	"payload_meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_webhook_events_idempotency_key" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "external_message_id" text;--> statement-breakpoint
DO $$ BEGIN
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
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_survey_premises_survey_idx" ON "abj_survey_premises" USING btree ("survey_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_inst_period_idx" ON "abj_surveys" USING btree ("institution_id","period_year","period_month");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_kel_id_period_idx" ON "abj_surveys" USING btree ("kelurahan_id","period_year","period_month");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_kel_name_period_idx" ON "abj_surveys" USING btree ("kelurahan_name","period_year","period_month");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_status_date_idx" ON "abj_surveys" USING btree ("status","survey_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_category_idx" ON "abj_surveys" USING btree ("category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_contact_trust_suppressed_idx" ON "wa_contact_trust" USING btree ("is_suppressed");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_webhook_events_received_idx" ON "wa_webhook_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_dispatches_external_msg_idx" ON "wa_dispatches" USING btree ("external_message_id");
