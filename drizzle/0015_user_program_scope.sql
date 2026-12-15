DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ProgramScope') THEN
        CREATE TYPE "public"."ProgramScope" AS ENUM ('ALL', 'DBD', 'GHPR');
    END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "program_scope" "public"."ProgramScope" NOT NULL DEFAULT 'ALL';
