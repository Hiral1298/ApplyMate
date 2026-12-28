-- Questions and AI answers read from screen recordings. Only adds; changes nothing existing.
CREATE TYPE "VideoQaStatus" AS ENUM ('queued', 'extracting', 'reading', 'answering', 'done', 'failed');

CREATE TABLE "video_qa" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storedPath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "durationSec" DOUBLE PRECISION,
    "status" "VideoQaStatus" NOT NULL DEFAULT 'queued',
    "progressDone" INTEGER NOT NULL DEFAULT 0,
    "progressTotal" INTEGER NOT NULL DEFAULT 0,
    "frameCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "questions" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "video_qa_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "video_qa_createdAt_idx" ON "video_qa"("createdAt");
