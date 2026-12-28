ALTER TABLE "jobs"
  ADD COLUMN "languageCode" TEXT,
  ADD COLUMN "isEnglish" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "jobs_isEnglish_idx" ON "jobs"("isEnglish");
