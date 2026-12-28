ALTER TABLE "jobs" ADD COLUMN "embedding" vector(768);
ALTER TABLE "resumes" ADD COLUMN "embedding" vector(768);
CREATE INDEX "jobs_embedding_hnsw_idx" ON "jobs" USING hnsw ("embedding" vector_cosine_ops);
