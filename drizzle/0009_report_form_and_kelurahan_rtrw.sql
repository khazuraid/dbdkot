ALTER TABLE "reports_rs" ALTER COLUMN "patient_nik_encrypted" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "kelurahan" ADD COLUMN IF NOT EXISTS "rt_counts_by_rw" jsonb;--> statement-breakpoint
ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_institution_id" uuid;--> statement-breakpoint
ALTER TABLE "reports_rs" ADD COLUMN IF NOT EXISTS "source_facility_name" text;--> statement-breakpoint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'reports_rs_source_institution_id_institutions_id_fk'
    ) THEN
        ALTER TABLE "reports_rs" ADD CONSTRAINT "reports_rs_source_institution_id_institutions_id_fk" FOREIGN KEY ("source_institution_id") REFERENCES "public"."institutions"("id") ON DELETE set null ON UPDATE no action;
    END IF;
END $$;
