ALTER TABLE "ghpr_reports" ADD COLUMN IF NOT EXISTS "treatment_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paghbtb_reports" ADD COLUMN IF NOT EXISTS "treatment_date" timestamp with time zone;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "short_links" (
    "code" text PRIMARY KEY NOT NULL,
    "target_path" text NOT NULL UNIQUE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "short_links_created_at_idx" ON "short_links" ("created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcements" (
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
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "announcements_active_idx" ON "announcements" ("is_active", "is_pinned", "created_at");
