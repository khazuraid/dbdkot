-- VEKTORIS Radar AI: Zero-PII alert ledger & signed outbound webhook endpoints
CREATE TABLE IF NOT EXISTS "ai_alerts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "alert_key" text NOT NULL,
    "category" text NOT NULL,
    "program" text NOT NULL,
    "severity" text NOT NULL,
    "entity_type" text,
    "entity_id" uuid,
    "kelurahan" text,
    "institution_id" uuid REFERENCES "public"."institutions"("id") ON DELETE set null,
    "title" text NOT NULL,
    "summary" text NOT NULL,
    "factors_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "status" text DEFAULT 'ACTIVE' NOT NULL,
    "notified_at" timestamp with time zone,
    "acknowledged_by" text,
    "acknowledged_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ai_alerts_alert_key_unique" UNIQUE("alert_key")
);

CREATE INDEX IF NOT EXISTS "ai_alerts_status_severity_idx"
    ON "ai_alerts" ("status", "severity", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "ai_alerts_inst_program_idx"
    ON "ai_alerts" ("institution_id", "program", "status");

CREATE INDEX IF NOT EXISTS "ai_alerts_entity_status_idx"
    ON "ai_alerts" ("entity_type", "entity_id", "status");

CREATE TABLE IF NOT EXISTS "ai_webhook_endpoints" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "name" text NOT NULL,
    "url" text NOT NULL,
    "secret_encrypted" text NOT NULL,
    "events" text[] DEFAULT '{}'::text[] NOT NULL,
    "min_severity" text DEFAULT 'HIGH' NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "consecutive_failures" integer DEFAULT 0 NOT NULL,
    "paused_until" timestamp with time zone,
    "last_delivery_at" timestamp with time zone,
    "last_status_code" integer,
    "recent_deliveries_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
