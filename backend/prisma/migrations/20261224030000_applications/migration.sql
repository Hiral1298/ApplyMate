-- Application tracker (one row per tracked job). Only adds; changes nothing existing.
CREATE TYPE "ApplicationStatus" AS ENUM ('saved', 'applied', 'replied', 'interview', 'offer', 'rejected');

CREATE TABLE "applications" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'saved',
    "appliedAt" TIMESTAMPTZ,
    "followUpAt" TIMESTAMPTZ,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "applications_jobId_key" ON "applications"("jobId");
CREATE INDEX "applications_followUpAt_idx" ON "applications"("followUpAt");
CREATE INDEX "applications_appliedAt_idx" ON "applications"("appliedAt");

ALTER TABLE "applications" ADD CONSTRAINT "applications_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
