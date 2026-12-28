-- Per-user profile (decision D-041). New users set it on first sign-in.
ALTER TABLE "users" ADD COLUMN "roles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "users" ADD COLUMN "seniority" TEXT NOT NULL DEFAULT 'mid';
ALTER TABLE "users" ADD COLUMN "work_modes" TEXT[] NOT NULL DEFAULT ARRAY['india']::TEXT[];
ALTER TABLE "users" ADD COLUMN "onboarded_at" TIMESTAMPTZ;

-- The local user keeps the profile ApplyMate was built for (CLAUDE.md): senior,
-- backend with a Node.js focus, India, abroad with a visa, and the UAE.
UPDATE "users" SET "roles" = ARRAY['node-backend']::TEXT[], "seniority" = 'senior',
  "work_modes" = ARRAY['india', 'visa', 'uae']::TEXT[], "onboarded_at" = now()
WHERE "id" = 'local';
