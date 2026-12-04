ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'HOTEL_PENGINAPAN' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'TERMINAL_STASIUN' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'PERUSAHAAN_PT' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'PABRIK_INDUSTRI' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'GUDANG_WORKSHOP' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'RESTORAN_RM' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'DEPOT_AIR' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'KANTIN_TPP' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjBuildingType" ADD VALUE IF NOT EXISTS 'KATERING_TPP' BEFORE 'TTU_LAINNYA';--> statement-breakpoint
ALTER TYPE "public"."AbjSurveyCategory" ADD VALUE IF NOT EXISTS 'PT' BEFORE 'SURVEI_KHUSUS';--> statement-breakpoint
ALTER TYPE "public"."AbjSurveyCategory" ADD VALUE IF NOT EXISTS 'TPP' BEFORE 'SURVEI_KHUSUS';--> statement-breakpoint
ALTER TABLE "abj_surveys" ADD COLUMN IF NOT EXISTS "location_name" text;--> statement-breakpoint
ALTER TABLE "abj_surveys" ADD COLUMN IF NOT EXISTS "location_subtype" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abj_surveys_location_lookup_idx" ON "abj_surveys" USING btree ("kelurahan_id","category","location_name");
