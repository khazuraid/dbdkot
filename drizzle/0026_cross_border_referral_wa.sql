CREATE TABLE IF NOT EXISTS "cross_border_wa_contacts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "target_city" text NOT NULL,
    "target_city_norm" text NOT NULL,
    "institution_name" text NOT NULL,
    "pic_name" text,
    "whatsapp_phone" text NOT NULL,
    "program_scope" text DEFAULT 'ALL' NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "notes" text,
    "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "updated_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "cross_border_wa_contacts_city_active_idx"
    ON "cross_border_wa_contacts" ("target_city_norm", "is_active");
CREATE INDEX IF NOT EXISTS "cross_border_wa_contacts_phone_idx"
    ON "cross_border_wa_contacts" ("whatsapp_phone");

CREATE TABLE IF NOT EXISTS "cross_border_referrals" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "program" text NOT NULL,
    "report_id" uuid NOT NULL,
    "report_number" text NOT NULL,
    "target_city" text NOT NULL,
    "disposition_notes" text,
    "verified_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "verified_by_name" text,
    "verified_at" timestamp with time zone,
    "token_hash" text NOT NULL UNIQUE,
    "token_prefix" text NOT NULL,
    "pin_hash" text NOT NULL,
    "failed_pin_attempts" integer DEFAULT 0 NOT NULL,
    "pin_locked_until" timestamp with time zone,
    "expires_at" timestamp with time zone NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "view_count" integer DEFAULT 0 NOT NULL,
    "download_count" integer DEFAULT 0 NOT NULL,
    "last_accessed_at" timestamp with time zone,
    "acknowledged_at" timestamp with time zone,
    "acknowledged_by_name" text,
    "acknowledged_institution" text,
    "acknowledged_note" text,
    "wa_status" text DEFAULT 'PENDING' NOT NULL,
    "wa_recipients_json" jsonb,
    "wa_last_sent_at" timestamp with time zone,
    "created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "cross_border_referrals_program_report_idx"
    ON "cross_border_referrals" ("program", "report_id");
CREATE INDEX IF NOT EXISTS "cross_border_referrals_expires_idx"
    ON "cross_border_referrals" ("expires_at");
CREATE INDEX IF NOT EXISTS "cross_border_referrals_created_idx"
    ON "cross_border_referrals" ("created_at");
