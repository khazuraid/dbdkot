DO $$ BEGIN
    ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'PAGHBTB_REPORT';
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    ALTER TYPE "public"."GhprSerumProductType" ADD VALUE IF NOT EXISTS 'SABU';
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."PaghbtbReportStatus" AS ENUM('DRAFT', 'SUBMITTED', 'CROSS_BORDER_PENDING', 'ARCHIVED_CROSS_BORDER', 'ASSIGNED', 'ACCEPTED', 'PUSKESMAS_REJECTED', 'IN_FOLLOW_UP', 'FOLLOW_UP_COMPLETED', 'VERIFIED', 'CLOSED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."PaghbtbAgentCategory" AS ENUM('HEWAN_BERBISA', 'TUMBUHAN_JAMUR_BERACUN');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."PaghbtbExposureMechanism" AS ENUM('GIGITAN', 'SENGATAN', 'SEMBURAN_BISA', 'TERTELAN_KONSUMSI', 'KONTAK_KULIT_MUKOSA', 'LAINNYA');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."PaghbtbCarePlan" AS ENUM('RAWAT_JALAN', 'RAWAT_INAP', 'APS', 'RUJUK', 'OBSERVASI_IGD');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."PaghbtbOutcome" AS ENUM('MASIH_DIRAWAT', 'SEMBUH', 'DIRUJUK', 'APS', 'CACAT_DISABILITAS', 'MENINGGAL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "paghbtb_reports" (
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_institution_idx" ON "paghbtb_reports" ("institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_assigned_idx" ON "paghbtb_reports" ("assigned_puskesmas_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_status_idx" ON "paghbtb_reports" ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_incident_at_idx" ON "paghbtb_reports" ("incident_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_agent_idx" ON "paghbtb_reports" ("agent_category");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "paghbtb_reports_nik_hash_idx" ON "paghbtb_reports" ("patient_nik_hash");--> statement-breakpoint
ALTER TABLE "wa_dispatches" ADD COLUMN IF NOT EXISTS "paghbtb_report_id" uuid REFERENCES "public"."paghbtb_reports"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wa_dispatches_paghbtb_idx" ON "wa_dispatches" ("paghbtb_report_id");
