DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ProgramScope' AND e.enumlabel = 'DBD') THEN
    ALTER TYPE "public"."ProgramScope" RENAME VALUE 'DBD' TO 'ARBOVIROSIS';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ProgramScope' AND e.enumlabel = 'GHPR') THEN
    ALTER TYPE "public"."ProgramScope" RENAME VALUE 'GHPR' TO 'ZOONOSIS';
  END IF;
END $$;
