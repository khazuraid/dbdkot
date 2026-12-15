DO $$ BEGIN
    ALTER TYPE "public"."EntityType" ADD VALUE IF NOT EXISTS 'GHPR_SERUM_STOCK';
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprSerumProductType" AS ENUM('SAR', 'VAR');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
    CREATE TYPE "public"."GhprSerumMovementType" AS ENUM('IN', 'OUT', 'ADJUSTMENT');
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ghpr_serum_stocks" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "code" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "product_type" "GhprSerumProductType" DEFAULT 'SAR' NOT NULL,
    "sar_subtype" text,
    "brand" text,
    "batch_number" text NOT NULL,
    "expiry_date" timestamp with time zone NOT NULL,
    "unit" text DEFAULT 'vial' NOT NULL,
    "current_stock" integer DEFAULT 0 NOT NULL,
    "minimum_stock" integer DEFAULT 5 NOT NULL,
    "institution_id" uuid NOT NULL REFERENCES "public"."institutions"("id"),
    "notes" text,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
    "updated_by_id" uuid REFERENCES "public"."users"("id"),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_inst_idx" ON "ghpr_serum_stocks" ("institution_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_type_idx" ON "ghpr_serum_stocks" ("product_type");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_serum_stocks_expiry_idx" ON "ghpr_serum_stocks" ("expiry_date");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ghpr_serum_movements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "stock_id" uuid NOT NULL REFERENCES "public"."ghpr_serum_stocks"("id") ON DELETE CASCADE,
    "movement_type" "GhprSerumMovementType" NOT NULL,
    "quantity" integer NOT NULL,
    "stock_before" integer NOT NULL,
    "stock_after" integer NOT NULL,
    "reason" text NOT NULL,
    "performed_by_id" uuid NOT NULL REFERENCES "public"."users"("id"),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_serum_movements_stock_idx" ON "ghpr_serum_movements" ("stock_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ghpr_serum_movements_created_idx" ON "ghpr_serum_movements" ("created_at");
