-- Refresh and "Score top 20" as short steps (D-043).
CREATE TABLE "refresh_runs" (
    "id" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "parts" TEXT[],
    "roles" TEXT[],
    "trigger" TEXT NOT NULL,

    CONSTRAINT "refresh_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "refresh_parts" (
    "run_id" TEXT NOT NULL,
    "part" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "result" JSONB,

    CONSTRAINT "refresh_parts_pkey" PRIMARY KEY ("run_id","part")
);

CREATE TABLE "score_plans" (
    "user_id" TEXT NOT NULL,
    "job_ids" TEXT[],
    "titles" TEXT[],
    "next_index" INTEGER NOT NULL DEFAULT 0,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "method" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "score_plans_pkey" PRIMARY KEY ("user_id")
);

CREATE INDEX "refresh_runs_started_at_idx" ON "refresh_runs"("started_at");

ALTER TABLE "refresh_parts" ADD CONSTRAINT "refresh_parts_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "refresh_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "score_plans" ADD CONSTRAINT "score_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
