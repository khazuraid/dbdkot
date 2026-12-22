DO $$ BEGIN
    ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'LEPTO_REPORT';
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoCaseClass" AS ENUM('SUSPEK', 'PROBABLE', 'KONFIRMASI');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoOccupation" AS ENUM('PETANI', 'LABORATORIUM', 'VETERINARIAN', 'PETERNAK', 'PETUGAS_KEBERSIHAN', 'LAINNYA');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoOutcome" AS ENUM('MASIH_DIRAWAT', 'SEMBUH', 'SAKIT_RS', 'SAKIT_KLINIK', 'SAKIT_RUMAH', 'MENINGGAL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoSpecimenType" AS ENUM('SERUM_DARAH', 'URINE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoHygieneFrequency" AS ENUM('YA', 'KADANG_KADANG', 'TIDAK_PERNAH');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."LeptoWeeklyStatus" AS ENUM('DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "leptospirosis_reports" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "report_number" text NOT NULL UNIQUE,
    "medical_record_number" text,
    "patient_name_encrypted" text NOT NULL,
    "patient_nik_encrypted" text,
    "patient_nik_hash" text,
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_reports_institution_idx" ON "leptospirosis_reports" ("institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_reports_assigned_idx" ON "leptospirosis_reports" ("assigned_puskesmas_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_reports_status_idx" ON "leptospirosis_reports" ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_reports_onset_idx" ON "leptospirosis_reports" ("onset_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_reports_nik_hash_idx" ON "leptospirosis_reports" ("patient_nik_hash");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lepto_pe_investigations" (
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_pe_report_idx" ON "lepto_pe_investigations" ("report_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_pe_institution_officer_idx" ON "lepto_pe_investigations" ("officer_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lepto_weekly_monitorings" (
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_weekly_institution_idx" ON "lepto_weekly_monitorings" ("institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lepto_weekly_status_idx" ON "lepto_weekly_monitorings" ("status");--> statement-breakpoint
ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "lepto_report_id" uuid REFERENCES "public"."leptospirosis_reports"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_dispatches_lepto_idx" ON "wa_dispatches" ("lepto_report_id");
