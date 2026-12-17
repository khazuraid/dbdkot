ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role_profile" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "custom_permissions" text[];--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_permissions" (
    "role_profile" text PRIMARY KEY NOT NULL,
    "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
    "updated_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
