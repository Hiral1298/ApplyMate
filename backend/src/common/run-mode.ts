import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * How the backend runs (decision D-043).
 * - "server" (default): one long-running process. Refresh runs on start and
 *   every 6 hours in the background; "Score top 20" runs in the AI queue.
 * - "serverless" (Vercel; the default when VERCEL is set): each request is
 *   short. Nothing runs in the background: refresh and scoring are steps
 *   that the Vercel schedule (every 15 min, D-046) and the open job list ask for, one at a time.
 */
export type RunMode = 'server' | 'serverless';

export function runMode(env: NodeJS.ProcessEnv = process.env): RunMode {
  const value = (env.RUN_MODE ?? '').trim().toLowerCase();
  if (value === 'server' || value === 'serverless') return value;
  return env.VERCEL ? 'serverless' : 'server';
}

/**
 * Default folder for uploaded files. Vercel's disk is read-only except the
 * temporary folder, which is lost between requests: there the text is what
 * counts (it is in the database), and Part 6 stops sending files (D-043).
 */
export function defaultStorageDir(projectDir: string, name: 'resumes' | 'recordings', env: NodeJS.ProcessEnv = process.env): string {
  return runMode(env) === 'serverless' ? join(tmpdir(), 'applymate', name) : join(projectDir, 'storage', name);
}

/** How long one request may keep doing steps: Vercel stops a function at 300 s. */
export function stepBudgetMs(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.STEP_BUDGET_MS);
  if (Number.isFinite(value) && value > 0) return value;
  return runMode(env) === 'serverless' ? 200_000 : Number.POSITIVE_INFINITY;
}
