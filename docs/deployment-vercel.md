# Putting ApplyMate on Vercel (free tiers)

This guide sets up ApplyMate as a web app that anyone you allow can use on
a phone or a computer. Every service here has a free tier. Decisions D-037
to D-045.

> **Not yet tried end to end.** Each piece was checked locally (`VERCEL=1`,
> Ollama's OpenAI-compatible `/v1` as the AI). The real Vercel, Neon, Groq,
> OpenRouter and Cloudflare accounts need your own sign-ups and keys. If a
> step here turns out wrong, fix the guide.

```
phone / browser ──https──▶ frontend (Vercel project 1, Next.js)
                              │  /api/* forwarded (app/api/[...path]/route.ts)
                              ▼
                           backend (Vercel project 2, NestJS as one Function)
                              ├──▶ Neon Postgres + pgvector
                              ├──▶ Groq (chat), OpenRouter (backup chat)
                              └──▶ Cloudflare Workers AI (embeddings)
   Vercel Schedule, every 15 min ──▶ backend GET /cron/refresh
```

## What the free tiers mean for ApplyMate

| Limit | What ApplyMate does about it |
|---|---|
| A Function runs at most 300 s (Hobby) | Refresh and "Score top 20" run as short steps (D-043). Each step stops by 200 s. |
| A request body is at most 4.5 MB | The resume is read in the browser and only its text is sent. Video Q&A sends one small frame per request; the recording stays on the device (D-044). |
| Hobby schedules run at most every 15 minutes, up to 15 minutes late | `vercel.json` calls `/cron/refresh` every 15 minutes (D-046). Each call continues the open refresh pass for up to 200 s, or starts one when the last is 6 h old; most calls only check and return. A pass waiting between calls stays open for 45 minutes. While the job list is open, the page runs steps too. |
| Schedules: 5,000 runs a month on Hobby | Every 15 minutes is about 2,980 a month. |
| No lasting disk | Resume and video files are not kept; only their text and results are in the database. |
| Hobby is for personal, non-commercial use | Fine for you and friends. A paid plan is your decision. |

## 1. Accounts you create yourself

Claude never creates accounts or handles keys. You need:

1. **GitHub** (personal): push the code there. Vercel deploys from it.
2. **Vercel** (Hobby), signed in with that GitHub account.
3. **Neon** (Free): the database.
4. **Google Cloud**: the sign-in client (`google-login-setup.md`).
5. **Groq**: chat AI (`groq-setup.md` sections 1–3).
6. **OpenRouter** (optional): backup chat AI (`groq-setup.md` section 5).
7. **Cloudflare**: embeddings (`cloudflare-embeddings.md` section 1).

## 2. Database on Neon

1. Create a project (Postgres 17, a region near India, for example
   Singapore). Note **two** connection strings from **Connect**:
   - **pooled** (host has `-pooler`): the app uses it;
   - **direct** (no `-pooler`): for migrations.
2. Fill the empty database in **one** of two ways, from your Mac, with the
   **direct** string typed in the shell only (not saved in any file):

   - **A. Start fresh** (recommended):

     ```sh
     cd backend
     DATABASE_URL='<direct connection string>' npx prisma migrate deploy
     ```

     The first migration runs `CREATE EXTENSION IF NOT EXISTS vector`
     (pgvector is available on Neon). The output ends with "All migrations
     have been successfully applied."

   - **B. Bring your local data** (jobs, scores, applications): make a
     backup as in `CLAUDE.md`, then restore the whole file with the
     container's Postgres 17 tools. It creates the tables, the extension
     and the migration history, so skip A:

     ```sh
     docker cp backups/<file>.backup applymate-postgres:/tmp/restore.backup
     docker exec applymate-postgres pg_restore --no-owner --no-acl \
       -d '<direct connection string>' /tmp/restore.backup
     docker exec applymate-postgres rm /tmp/restore.backup
     cd backend && DATABASE_URL='<direct connection string>' npx prisma migrate status
     ```

     `migrate status` should say the schema is up to date. The local data
     belongs to the built-in `local` user. Set `LOCAL_OWNER_EMAIL` to your
     Google address (step 3) and you sign in to it, the same as on your Mac.

## 3. Backend project on Vercel

1. **Add New → Project**, pick the repository, **Root Directory:
   `backend`**. `backend/vercel.json` sets the build, the one Function
   (`api/index.mjs`, 300 s) and the refresh schedule (every 15 minutes; Vercel Schedules are in beta). Leave Framework as "Other".
2. **Environment Variables** (Production). Names only here; values come
   from your accounts:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Neon **pooled** string |
   | `AUTH_MODE` | `google` (`off` is refused in production) |
   | `PUBLIC_URL` | the frontend address from step 4, for example `https://applymate-xyz.vercel.app` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google |
   | `SIGNUP_MODE` | `allowlist` (start here) or `open` |
   | `ALLOWED_EMAILS` | your Google address, comma-separated list |
   | `BLOCKED_EMAILS` | optional |
   | `LOCAL_OWNER_EMAIL` | your Google address, if you restored your local data (step 2 B): you then sign in to that data (D-047) |
   | `LLM_PROVIDER` | `openai` |
   | `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
   | `LLM_API_KEY`, `LLM_MODEL`, `VISION_MODEL`, `LLM_REASONING_EFFORT` | as in `groq-setup.md` |
   | `LLM_FALLBACK_API_KEY`, `LLM_FALLBACK_MODEL`, `LLM_FALLBACK_VISION_MODEL` | optional, `groq-setup.md` section 5 |
   | `EMBEDDING_PROVIDER` | `cloudflare` |
   | `EMBEDDING_MODEL` | `@cf/baai/bge-base-en-v1.5` |
   | `EMBEDDING_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` | from Cloudflare |
   | `AI_DAILY_LIMIT` | AI requests per user per India day, for example `200` |
   | `CRON_SECRET` | a random string: `openssl rand -hex 32` |
   | `CORS_ORIGINS` | the frontend address (the browser calls the frontend, so this is only a safety net) |

   `RUN_MODE` is not needed: Vercel sets `VERCEL`, and the backend then
   runs in steps (`serverless`). Vercel sends `CRON_SECRET` to the schedule as
   `Authorization: Bearer …` (set it before deploying: Vercel reads it at
   deploy time); without it `/cron/refresh` answers 404.
3. Deploy. Check the address Vercel gives (use the **production** domain,
   `<project>.vercel.app`; preview addresses are behind Vercel's own login):

   ```sh
   curl https://<backend>.vercel.app/health
   ```

## 4. Frontend project on Vercel

1. **Add New → Project**, same repository, **Root Directory: `frontend`**,
   Framework: Next.js.
2. Environment Variables:

   | Name | Value |
   |---|---|
   | `BACKEND_URL` | `https://<backend>.vercel.app` |
   | `NEXT_PUBLIC_SITE_URL` | the frontend's own address (share previews) |

3. Deploy. Then set `PUBLIC_URL` (and `CORS_ORIGINS`) in the backend
   project to this address and **redeploy the backend**: Vercel reads
   variables at deploy time.

## 5. Google sign-in

In the Google client (`google-login-setup.md`), add the redirect URI
`https://<frontend>/api/auth/google/callback`. For open sign-up, publish
the Google app ("In production"), then set `SIGNUP_MODE=open` and redeploy
the backend.

## 6. First run

1. Open the frontend address, sign in, fill in the profile, upload the
   resume (read in the browser; only the text is sent).
2. Press **Refresh** and keep the page open: it runs one step after another
   and shows "(n of m)". A full pass takes several minutes.
3. **Score top 20**: the page asks for one job per request.
4. Embeddings: jobs get Cloudflare vectors as they are ranked. After moving
   local data, run once from your Mac with the Neon **direct** string and
   the Cloudflare settings in the shell: `cd backend && npm run build &&
   DATABASE_URL='…' EMBEDDING_PROVIDER=cloudflare EMBEDDING_MODEL=… \
   EMBEDDING_API_KEY=… CLOUDFLARE_ACCOUNT_ID=… npm run reembed`.

## 7. Check it works

| Check | Expected |
|---|---|
| Dashboard AI line | "Groq (chat) and Cloudflare (embeddings) are ready" |
| Vercel → backend → **Schedules** | `refresh` listed (every 15 min); run it once by hand, it returns 200 |
| Neon → **Usage** after a few days | compute hours well inside the free limit (each call wakes the database briefly; if it gets close, change `*/15` to `*/30` in `backend/vercel.json`) |
| Refresh | ends with jobs from every source; no source "failed" |
| Video Q&A, a short recording | frames counted in the page, questions answered |
| Neon SQL editor: the duplicate query in `CLAUDE.md` | zero rows |

## Troubleshooting

| You see | Cause |
|---|---|
| 504 or "FUNCTION_INVOCATION_TIMEOUT" | a step ran over 300 s: lower `STEP_BUDGET_MS` (default 200000) on the backend |
| 413 "FUNCTION_PAYLOAD_TOO_LARGE" | a request over 4.5 MB: a very large resume text falls back to file upload, which Vercel refuses; shorten the file |
| Sign-in "took too long or was opened in another browser" | `PUBLIC_URL` is not the address in the browser |
| "AUTH_MODE=off is not allowed when NODE_ENV=production" | set `AUTH_MODE=google` |
| "You have used today's N AI requests" | `AI_DAILY_LIMIT` reached; more after midnight India time |
| Every AI call "rate limited" | Groq's free limit: add the OpenRouter backup |

## Sources

- Vercel Functions limits (300 s on Hobby, 4.5 MB request body):
  https://vercel.com/docs/functions/limitations
- Schedules limits on Hobby (5,000 runs a month):
  https://vercel.com/docs/schedules/limits
- `CRON_SECRET` as a bearer token:
  https://vercel.com/docs/cron-jobs/manage-cron-jobs
- Vercel Schedules (every 15 minutes on Hobby, `requestMethod`, D-046):
  https://vercel.com/docs/schedules/migrate-from-cron-jobs
- pgvector on Neon: https://neon.com/docs/extensions/pgvector
- Pooled and direct connections on Neon:
  https://neon.com/docs/connect/connection-pooling
