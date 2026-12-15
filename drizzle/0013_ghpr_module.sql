ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "act_as_dinkes" boolean NOT NULL DEFAULT false;--> statement-breakpoint
ALTER TABLE "institutions" ADD COLUMN IF NOT EXISTS "is_rabies_center" boolean NOT NULL DEFAULT false;--> statement-breakpoint
DO $$ BEGIN
    ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'GHPR_REPORT';
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprAnimalType" AS ENUM('ANJING', 'KUCING', 'MONYET', 'KELELAWAR', 'MUSANG', 'RUBAH', 'LAINNYA');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprAnimalOwnership" AS ENUM('PELIHARAAN', 'LIAR');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprExposureCategory" AS ENUM('KATEGORI_1', 'KATEGORI_2', 'KATEGORI_3');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprVarRegimen" AS ENUM('ZAGREB_211', 'ESSEN_5', 'ESSEN_4', 'INTRADERMAL_222', 'BOOSTER', 'NONE', 'CUSTOM');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprDoseStatus" AS ENUM('SCHEDULED', 'COMPLETED', 'STOPPED_HEALTHY_HPR', 'MISSED', 'NOT_REQUIRED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprObservationResult" AS ENUM('NOT_STARTED', 'OBSERVING', 'HEALTHY_14D', 'RABIES_SYMPTOMS', 'DIED', 'ESCAPED_LOST');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprPatientOutcome" AS ENUM('MONITORING', 'RECOVERED_COMPLETED', 'SUSPECT_LYSSA', 'DIED_RABIES', 'LOST_TO_FOLLOW_UP');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ghpr_reports" (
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_institution_idx" ON "ghpr_reports" ("institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_assigned_idx" ON "ghpr_reports" ("assigned_puskesmas_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_rabies_center_idx" ON "ghpr_reports" ("rabies_center_institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_status_idx" ON "ghpr_reports" ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_nik_hash_idx" ON "ghpr_reports" ("patient_nik_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_reports_incident_at_idx" ON "ghpr_reports" ("incident_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ghpr_var_doses" (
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
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ghpr_var_doses_report_day_key" UNIQUE("ghpr_report_id", "day_label")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_var_doses_report_idx" ON "ghpr_var_doses" ("ghpr_report_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_var_doses_scheduled_idx" ON "ghpr_var_doses" ("scheduled_date", "status");--> statement-breakpoint
ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "ghpr_report_id" uuid REFERENCES "public"."ghpr_reports"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_dispatches_ghpr_idx" ON "wa_dispatches" ("ghpr_report_id");
