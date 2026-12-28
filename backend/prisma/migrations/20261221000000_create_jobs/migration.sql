CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "JobKind" AS ENUM ('DIRECT', 'POST');

CREATE TABLE "jobs" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "kind" "JobKind" NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "location" TEXT,
    "locationRestrictions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "timezoneRestrictions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "isRemote" BOOLEAN NOT NULL,
    "description" TEXT NOT NULL,
    "applyUrl" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "visaFilterMatched" BOOLEAN NOT NULL,
    "salaryMin" DECIMAL(12,2),
    "salaryMax" DECIMAL(12,2),
    "currency" TEXT,
    "salaryPeriod" TEXT,
    "postedAt" TIMESTAMPTZ,
    "expiresAt" TIMESTAMPTZ,
    "firstSeenAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "embedding" vector(1536),

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "jobs_source_externalId_key" ON "jobs"("source", "externalId");
CREATE INDEX "jobs_postedAt_idx" ON "jobs"("postedAt");
CREATE INDEX "jobs_source_idx" ON "jobs"("source");
CREATE INDEX "jobs_embedding_hnsw_idx" ON "jobs" USING hnsw ("embedding" vector_cosine_ops);
