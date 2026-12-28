ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "duplicateOfId" TEXT;
CREATE INDEX IF NOT EXISTS "jobs_duplicateOfId_idx" ON "jobs"("duplicateOfId");
