ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role_profiles" text[];--> statement-breakpoint
UPDATE "users" SET "role_profile" = 'SUPER_ADMIN' WHERE "role_profile" = 'DINKES_ADMIN';--> statement-breakpoint
UPDATE "role_permissions" SET "role_profile" = 'SUPER_ADMIN' WHERE "role_profile" = 'DINKES_ADMIN' AND NOT EXISTS (SELECT 1 FROM "role_permissions" WHERE "role_profile" = 'SUPER_ADMIN');--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "role_profile" = 'DINKES_ADMIN';--> statement-breakpoint
UPDATE "users" SET "role_profiles" = ARRAY["role_profile"] WHERE "role_profiles" IS NULL AND "role_profile" IS NOT NULL;
