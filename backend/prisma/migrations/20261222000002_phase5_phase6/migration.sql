ALTER TABLE "jobs"
  ADD COLUMN "matchScore" INTEGER,
  ADD COLUMN "matchedSkills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "missingSkills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "matchReason" TEXT,
  ADD COLUMN "matchStatus" TEXT NOT NULL DEFAULT 'unclear',
  ADD COLUMN "eligibilityLabel" TEXT NOT NULL DEFAULT 'unclear',
  ADD COLUMN "trustLabel" TEXT NOT NULL DEFAULT 'Check carefully',
  ADD COLUMN "trustReasons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "resumes" ADD COLUMN "textHash" TEXT;

CREATE TABLE "match_results" (
  "id" TEXT NOT NULL,
  "resumeId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "resumeTextHash" TEXT NOT NULL,
  "jobUpdatedAt" TIMESTAMPTZ NOT NULL,
  "score" INTEGER NOT NULL,
  "matchedSkills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "missingSkills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "durationMs" INTEGER,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "match_results_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "match_results_resumeId_fkey" FOREIGN KEY ("resumeId") REFERENCES "resumes"("id") ON DELETE CASCADE,
  CONSTRAINT "match_results_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "match_results_resumeId_jobId_key" ON "match_results"("resumeId", "jobId");
CREATE INDEX "match_results_score_idx" ON "match_results"("score");
