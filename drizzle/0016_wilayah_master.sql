CREATE TABLE IF NOT EXISTS "wilayah_master" (
    "code" text PRIMARY KEY NOT NULL,
    "parent_code" text,
    "level" text NOT NULL,
    "name" text NOT NULL,
    "type" text,
    "synced_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wilayah_master_level_parent_idx" ON "wilayah_master" USING btree ("level","parent_code");
