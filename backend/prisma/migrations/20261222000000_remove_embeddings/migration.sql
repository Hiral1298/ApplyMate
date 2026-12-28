DROP INDEX IF EXISTS "jobs_embedding_hnsw_idx";
ALTER TABLE "jobs" DROP COLUMN IF EXISTS "embedding";
ALTER TABLE "jobs" RENAME COLUMN "externalId" TO "external_id";
