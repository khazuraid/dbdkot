-- Profil ARBOVIROSIS / ZOONOSIS / PAGHBTB adalah petugas Puskesmas, bukan
-- program Dinkes. Akun lama yang tersimpan dengan base role DINKES hanya
-- karena profil program dikoreksi, lalu role_profile & program_scope diselaraskan.

-- 1. Akun DINKES yang seluruh profilnya profil program Puskesmas -> PUSKESMAS
UPDATE "users"
SET "role" = 'PUSKESMAS'
WHERE "role" = 'DINKES'
  AND COALESCE(array_length("role_profiles", 1), 0) > 0
  AND "role_profiles" <@ ARRAY['ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']::text[];

-- 2. Akun DINKES lama (kolom array kosong) dengan role_profile program -> PUSKESMAS
UPDATE "users"
SET "role" = 'PUSKESMAS',
    "role_profiles" = ARRAY["role_profile"]
WHERE "role" = 'DINKES'
  AND COALESCE(array_length("role_profiles", 1), 0) = 0
  AND "role_profile" IN ('ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB');

-- 3. Akun DINKES yang memuat profil faskes: ikuti profil faskesnya, buang
--    profil program Puskesmas (tidak sah di akun RS/kota).
UPDATE "users"
SET "role_profiles" = ARRAY(
        SELECT p FROM unnest("role_profiles") AS p
        WHERE p NOT IN ('ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB')
    ),
    "role" = (CASE
        WHEN 'SURVEILANS_PUSKESMAS' = ANY("role_profiles") THEN 'PUSKESMAS'
        WHEN 'SURVEILANS_RS' = ANY("role_profiles") THEN 'RUMAH_SAKIT'
        ELSE 'DINKES'
    END)::"public"."UserRole"
WHERE "role" = 'DINKES'
  AND "role_profiles" && ARRAY['SURVEILANS_PUSKESMAS', 'SURVEILANS_RS']::text[]
  AND "role_profiles" && ARRAY['ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']::text[];

-- 4. Akun DINKES/ADMIN murni kota yang memuat profil program: buang profil
--    program (profil Dinkes sudah mencakup seluruh program).
UPDATE "users"
SET "role_profiles" = ARRAY(
        SELECT p FROM unnest("role_profiles") AS p
        WHERE p NOT IN ('ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB')
    )
WHERE "role" IN ('DINKES', 'ADMIN')
  AND COALESCE(array_length("role_profiles", 1), 0) > 0
  AND "role_profiles" && ARRAY['ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']::text[];

-- 5. role_profile harus menunjuk salah satu profil yang tersisa (atau terisi
--    bila sebelumnya kosong).
UPDATE "users"
SET "role_profile" = "role_profiles"[1]
WHERE COALESCE(array_length("role_profiles", 1), 0) > 0
  AND (
      "role_profile" IS NULL
      OR NOT ("role_profile" = ANY("role_profiles"))
  );

-- 6. Selaraskan program_scope akun Puskesmas dengan profil programnya.
UPDATE "users"
SET "program_scope" = 'ARBOVIROSIS'
WHERE "role" = 'PUSKESMAS'
  AND COALESCE(array_length("role_profiles", 1), 0) > 0
  AND "role_profiles" <@ ARRAY['ARBOVIROSIS']::text[];

UPDATE "users"
SET "program_scope" = 'ZOONOSIS'
WHERE "role" = 'PUSKESMAS'
  AND COALESCE(array_length("role_profiles", 1), 0) > 0
  AND "role_profiles" <@ ARRAY['ZOONOSIS', 'PAGHBTB']::text[];

-- 7. Petugas program yang terlanjur terikat ke instansi Dinas Kesehatan dilepas
--    agar onboarding meminta Puskesmas tempat bertugas; tanpa ini akun akan
--    ter-scope ke instansi kota padahal role-nya PUSKESMAS.
UPDATE "users" u
SET "institution_id" = NULL
FROM "institutions" i
WHERE u."institution_id" = i."id"
  AND i."type" = 'DINAS_KESEHATAN'
  AND u."role" = 'PUSKESMAS'
  AND COALESCE(array_length(u."role_profiles", 1), 0) > 0
  AND u."role_profiles" <@ ARRAY['ARBOVIROSIS', 'ZOONOSIS', 'PAGHBTB']::text[];
