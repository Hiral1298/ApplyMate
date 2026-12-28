-- Users and separate data per user (decision D-038).
-- Everything that exists today belongs to the built-in "local" user, the
-- owner of a single-computer setup (AUTH_MODE=off). No rows are deleted
-- except sign-in sessions, which have no user and only make people sign in again.

CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMPTZ,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

INSERT INTO "users" ("id", "email", "name") VALUES ('local', 'local@applymate.local', 'You');

-- Resumes
ALTER TABLE "resumes" ADD COLUMN "userId" TEXT;
UPDATE "resumes" SET "userId" = 'local';
ALTER TABLE "resumes" ALTER COLUMN "userId" SET NOT NULL;
CREATE INDEX "resumes_userId_active_idx" ON "resumes"("userId", "active");
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Applications: one per user and job (was one per job)
ALTER TABLE "applications" ADD COLUMN "userId" TEXT;
UPDATE "applications" SET "userId" = 'local';
ALTER TABLE "applications" ALTER COLUMN "userId" SET NOT NULL;
DROP INDEX "applications_jobId_key";
CREATE UNIQUE INDEX "applications_userId_jobId_key" ON "applications"("userId", "jobId");
ALTER TABLE "applications" ADD CONSTRAINT "applications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Video Q&A
ALTER TABLE "video_qa" ADD COLUMN "userId" TEXT;
UPDATE "video_qa" SET "userId" = 'local';
ALTER TABLE "video_qa" ALTER COLUMN "userId" SET NOT NULL;
CREATE INDEX "video_qa_userId_idx" ON "video_qa"("userId");
ALTER TABLE "video_qa" ADD CONSTRAINT "video_qa_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Jobs pasted by hand belong to the person who pasted them
ALTER TABLE "jobs" ADD COLUMN "ownerUserId" TEXT;
UPDATE "jobs" SET "ownerUserId" = 'local' WHERE "source" = 'manual';
CREATE INDEX "jobs_ownerUserId_idx" ON "jobs"("ownerUserId");
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sessions now point at a user
DELETE FROM "sessions";
ALTER TABLE "sessions" ADD COLUMN "user_id" TEXT NOT NULL;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
