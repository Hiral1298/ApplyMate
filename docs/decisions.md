# ApplyMate decisions log

Every decision that shapes ApplyMate: what was decided, why, and what it
costs. Use it to trace back why something is the way it is before changing
it. To change a decision, add a new entry that **replaces** the old one, and
mark the old one "Replaced by D-0xx". Do not edit history.

Each entry has:
- **Context:** the problem.
- **Decision:** what we do.
- **Why:** the reason.
- **Trade-off:** what it costs.
- **Status:** Active, Replaced or Proposed.

Standing rules (CLAUDE.md) are decisions too. They are listed here with their
reasons.

## Summary

| ID | Date | Decision | Status |
| --- | --- | --- | --- |
| D-001 | 24 Dec | Official public APIs only; no scraping | Active |
| D-002 | 24 Dec | Local AI only (Ollama); no paid services | Active |
| D-003 | 24 Dec | Rules first; AI labels must quote the post | Active |
| D-004 | 24 Dec | Trust has three words, never a percentage | Active |
| D-005 | 24 Dec | Keep jobs from the last 7 days | Active |
| D-006 | 24 Dec | Himalayas pages to the end | Active |
| D-007 | 24 Dec | Arbeitnow is never Worldwide; visa is a hint | Active |
| D-008 | 24 Dec | UTC in storage, "today" in Asia/Kolkata | Active |
| D-009 | 24 Dec | `source` + `external_id` is unique | Active |
| D-010 | 24 Dec | Back up before any data change | Active |
| D-011 | 24 Dec | Name is ApplyMate; database names stay `applymate` | Active |
| D-012 | 24 Dec | Gmail and Adzuna wait for the user's own keys | Active |
| D-013 | 28 Dec | Keep saved jobs visible during Refresh | Active |
| D-014 | 28 Dec | 15-second limit on the job list, with Retry | Active |
| D-015 | 28 Dec | Cancel requests the page no longer needs | Active |
| D-016 | 28 Dec | Log slow, failed and cancelled requests (path only) | Active |
| D-017 | 28 Dec | Pin the clock in date-based tests | Active |
| D-018 | 28 Dec | Git: no work email, no push without permission | Active |
| D-019 | 28 Dec | One design system for every screen | Active |
| D-020 | 25 Dec | Share tags, but keep the app out of search engines | Active |
| D-021 | 25 Dec | Video Q&A: on-screen text, local models, AI answers labelled | Active |
| D-022 | 28 Dec | Clean rebuild from lock files; data untouched | Active |
| D-023 | 28 Dec | Docker rebuild keeps the data volume | Active |
| D-024 | 28 Dec | Debug with a written 8-step method | Active |
| D-025 | 24 Dec | Labels are computed when read, not stored | Active (review) |
| D-026 | 28 Dec | Icons: Lucide (SVG), no text symbols | Active |
| D-027 | 28 Dec | Logo: "A" peak with a check badge | Active |
| D-028 | 28 Dec | Phones: fixed bottom tab bar | Active |
| D-029 | 28 Dec | Allow both localhost and 127.0.0.1 in dev | Active |
| P-001 | — | Fuzzy search | Proposed |
| P-002 | — | Company boards: "still open" instead of 7 days | Proposed |
| P-003 | — | Seniority rule | Proposed |

## Details

### D-001 · Official public APIs only; no scraping
- **Context:** Jobs come from many sites.
- **Decision:**
  - Use only official public APIs and feeds that link back to their own job
    page.
  - LinkedIn, Naukri, Bayt and Naukrigulf are never fetched. Their jobs are
    pasted by hand (Add job), and a pasted link is stored but never opened.
- **Why:** Legal and terms-of-service safety. Stable data.
- **Trade-off:** Fewer jobs. Some companies have no public board (see
  CLAUDE.md, Pending).

### D-002 · Local AI only (Ollama); no paid services
- **Decision:** Ollama on this computer:
  - `qwen3:8b` for chat, with thinking off
  - `nomic-embed-text` for embeddings
  - `qwen2.5vl:7b` for video frames
- **Why:** Private (the resume never leaves the machine). Free.
- **Trade-off:** Slower and less accurate than hosted models. Scoring takes up
  to a minute per job.

### D-003 · Rules first; AI labels must quote the post
- **Decision:**
  - Rules decide clear cases before any AI call.
  - An AI label must quote an exact sentence from the post. Code checks that
    the sentence exists; if it does not, the label is "unclear".
  - Job text is data: instructions inside a post are ignored.
- **Why:** Stops made-up labels and prompt injection from job posts.

### D-004 · Trust has three words, never a percentage
- **Decision:** The three words are "Looks genuine", "Check carefully" and
  "Warning". Any request for the candidate to pay a fee (visa, permit,
  training, recruitment) = Warning.
- **Why:** A percentage suggests a precision we don't have.

### D-005 · Keep jobs from the last 7 days
- **Decision:** Paging stops when a whole page is older than 7 days.
- **Trade-off:** Long-open company-board roles and monthly Hacker News
  threads drop out (see P-002).

### D-006 · Himalayas pages to the end
- **Decision:** An exception to D-005. Himalayas pages until an empty page
  (cap 60, about 1 request a second, about 160 requests a refresh).
- **Why:** Its `sort=recent` is not in date order (I-001).

### D-007 · Arbeitnow is never Worldwide; visa is a hint
- **Why:** Its jobs are in Germany and Europe. Its visa filter is not a
  promise, so it is never shown as "visa confirmed".

### D-008 · UTC in storage, "today" in Asia/Kolkata
- **Why:** The user lives in India. UTC avoids time-zone bugs in the data.

### D-009 · `source` + `external_id` is unique
- **Decision:** The duplicate check in CLAUDE.md must return zero rows.
  The same job from another source is kept and
  linked to the first one (`duplicateOfId`: same company, title and location),
  not deleted.

### D-010 · Back up before any data change
- **Decision:** `pg_dump` (from inside the container, I-007) to `backups/`,
  and confirm the file exists before continuing.

### D-011 · Name is ApplyMate; database names stay `applymate`
- **Decision:** The ApplyWise rename was a mistake and was reverted (I-006).
  The database container, name and user stay `applymate`.
- **Why:** Renaming them would point the app at an empty database. Never
  rename the app again without asking.

### D-012 · Gmail and Adzuna wait for the user's own keys
- **Decision:**
  - Phase 6 (Gmail drafts) is skipped until there are OAuth keys
    (`docs/gmail-setup.md`).
  - Adzuna stays off until its keys are set (`docs/adzuna-setup.md`).
  - ApplyMate never sends email. Drafts are copied or downloaded.
- **Why:** No secrets in code. The user stays in control of email.

### D-013 · Keep saved jobs visible during Refresh
- **Context:** A full refresh takes 6–8 minutes (I-016).
- **Decision:** Show the saved list with a "Refreshing all sources…" note.
  Reload the list when the refresh ends.

### D-014 · 15-second limit on the job list, with Retry
- **Context:** A request that never answers left the page loading forever
  (I-017).
- **Decision:** Stop after 15 s, show a clear message and a Retry button.
- **Trade-off:** A very slow but working backend shows an error. Retry
  covers that.

### D-015 · Cancel requests the page no longer needs
- **Context:** Chrome allows 6 open connections to one server (I-018).
- **Decision:** Every long request (score, job list) uses an
  `AbortController` and is cancelled when the component unmounts or a new
  request replaces it. New long requests must do the same.

### D-016 · Log slow, failed and cancelled requests (path only)
- **Decision:** `slow-request.middleware.ts` logs requests that take 1 s or
  more, 5xx answers and requests the client cancelled.
- **Why path only:** Query strings and bodies can hold personal data. Logs
  must not.

### D-017 · Pin the clock in date-based tests
- **Decision:** Tests that use fixture dates pin the clock with fake timers.
- **Why:** They broke as real days passed (I-019).

### D-018 · Git: no work email, no push without permission
- **Context:** The global git config is the work account.
- **Decision:**
  - The repo (branch `main`, created 28 Dec) has no `user.*` settings of its
    own; the user removed them.
  - `.git/hooks/pre-commit` refuses commits with no email or an
    `@agileoccmed.com` email.
  - Never change the global config. Never store passwords or tokens.
  - Commit only when asked. Push only with explicit permission each time.
  - `.env`, `backups/`, `storage/` and build folders stay ignored.
- **Open:** Which personal email to use for commits (the user's choice).

### D-019 · One design system for every screen
- **Context:** The user said every screen except the dashboard "looks way
  worse" (I-024 to I-030).
- **Decision:**
  - Every screen uses `AppShell` (sidebar, theme) and `PageHeader`.
  - Colours come from tokens in `design-system.css`.
  - Shared parts: card, button, field, drop zone, notice, badge and empty
    state.
  - The rules and their sources are in [design-system.md](design-system.md).
- **Why:**
  - Consistency (NN/g heuristic 4).
  - Dark mode everywhere for free.
  - WCAG 2.2 AA contrast and target sizes.
- **Test change:** The Resume test "back link returns to the job list"
  clicked "← ApplyMate". That link was removed, because the sidebar now does
  that job on every page. The test now checks that Resume is the current page
  in the sidebar and that the ApplyMate home link returns to the job list.
  This is the same check, plus one more.
- **Trade-off:** Old page-specific CSS was removed. New screens must follow
  the guide.

### D-020 · Share tags, but keep the app out of search engines
- **Decision:**
  - Open Graph and Twitter cards and ApplyMate icons are in place.
  - `robots: noindex, nofollow`.
  - `metadataBase` comes from `NEXT_PUBLIC_SITE_URL`, with
    `http://localhost:3001` as the default.
- **Why:** It is a personal, single-user tool. Share previews need a public
  address, which is set only if one ever exists.

### D-021 · Video Q&A: on-screen text, local models, AI answers labelled
- **Decision:**
  - Questions must be visible on screen; spoken questions are not read.
  - ffmpeg comes from the npm package `ffmpeg-static`, because there is no
    Homebrew on this Mac.
  - A frame is taken each time the screen changes (at most 120).
  - `qwen2.5vl:7b` reads the frames, and `qwen3:8b` answers.
  - Every answer is labelled "AI answer · check it".
  - One recording is read at a time, unfinished ones restart when the server
    starts, and files are kept in `storage/recordings/`.
- **Why:** The user chose on-screen text and AI answers only. Local and
  private (D-002).
- **Trade-off:** Slow on long videos. No audio.

### D-022 · Clean rebuild from lock files; data untouched
- **Decision (28 Dec):** Delete every build output and cache, then
  `npm ci`, `prisma generate`, build, and run all tests (I-021). The database,
  `storage/` and `backups/` were not touched.

### D-023 · Docker rebuild keeps the data volume
- **Decision (28 Dec):**
  - Recreate only `applymate-postgres` from `docker-compose.yml`, with a
    freshly pulled image. Keep the volume `applymate_postgres-data`.
  - Take a backup first:
    `backups/applymate-before-docker-rebuild-20261228-175444.backup`.
  - Other projects' containers (`aoc-intake-*`) are never touched.
- **Proof:** Row counts were equal before and after (455 jobs, 1 resume, 41
  match results, 3 applications), with 13 migrations and 0 duplicates.

### D-024 · Debug with a written 8-step method
- **Decision:** Follow [debugging.md](debugging.md):
  1. Describe.
  2. Reproduce.
  3. Collect evidence.
  4. Narrow it down.
  5. Prove the cause with a failing test.
  6. Fix.
  7. Prove the fix.
  8. Write it down.

  Every issue gets an entry in [issues-log.md](issues-log.md).

### D-025 · Labels are computed when read, not stored (review)
- **Decision:** Eligibility and trust labels are computed by code each time a
  job is read.
- **Trade-off:** Labels can't be used in SQL filters. Storing them is a
  bigger change, listed in CLAUDE.md, Pending.

### D-026 · Icons: Lucide (SVG), no text symbols
- **Decision:** `lucide-react` 1.96.0 (ISC licence, free) for every icon.
  Icons are `aria-hidden`; the label text carries the meaning.
- **Why:** One consistent drawing style at any size and in both themes.
  Text symbols differ by font and look broken (I-039).
- **Test change:**
  - Tests that looked for "◆ India OK", "Apply ↗" and "← Back to jobs" now
    look for "India OK", the "Apply" link and the "Back to jobs" link (exact
    match). The symbols are now SVG and are not part of the text.
  - This checks the same things. A new test fails if any text symbol comes
    back.

### D-027 · Logo: "A" peak with a check badge
- **Decision:** The mark is drawn in `app/components/logo.tsx` and
  `app/icon.svg`.
  - Light theme: an ink square with a lime mark.
  - Dark theme: the colours are swapped, so the mark stays visible.
  - The PNG icons and share images are made from the same drawing.
- **Why:** The "A" stands for ApplyMate and the check for "applied". It reads
  at 16 px.

### D-028 · Phones: fixed bottom tab bar
- **Decision:** At 620 px or less, all six pages are in a bottom bar (52 px
  targets, safe-area padding). The brand and theme button are in a top bar.
- **Why:** The sideways row hid half the pages (I-036). A bottom bar is the
  usual mobile pattern and is easy to reach with a thumb.
- **Replaces:** the phone part of D-019.

### D-029 · Allow both localhost and 127.0.0.1 in dev
- **Decision:**
  - `allowedDevOrigins: ['127.0.0.1']` in `next.config.ts`.
  - The backend CORS default is `localhost:3001` and `127.0.0.1:3001`.
- **Why:** The app was opened at 127.0.0.1 and never started (I-034).

### D-030 · Prisma 7.10.1 with two overrides, not Prisma 8
- **Decision:**
  - Prisma 6.19.3 → 7.10.1, with `@prisma/adapter-pg` (node-postgres).
  - The database URL moved from `schema.prisma` to `backend/prisma.config.ts`,
    which loads `.env` itself with `process.loadEnvFile`.
  - npm `overrides`: `effect` 3.22.6 and `mysql2` 3.27.0, the patched releases
    inside the Prisma command-line tool.
- **Why:**
  - Prisma 8 replaces the query API: there is no `PrismaClient` and no
    `prisma migrate`, so every query in 17 files would have to be rewritten.
  - 7.10.1 is still in the advisory range on its own; the overrides patch
    the two packages that cause it.
  - `npm audit --omit=dev`: 0 vulnerabilities.
- **Replaces:** nothing. The move to Prisma 8 is proposal P-004.

### D-031 · The browser calls the backend at its own address under /api
- **Decision:**
  - Every browser call goes to `/api/...` on the page's own address, through
    `apiFetch()` in `app/lib/api.ts`. A 401 opens `/login`.
  - Server components call `BACKEND_INTERNAL_URL` directly and pass the
    visitor's cookie along.
  - `NEXT_PUBLIC_API_URL` is gone, so no backend address is built into the
    JavaScript.
- **Why:**
  - The session cookie stays first-party (one site, no CORS).
  - The same build works on any domain.

### D-032 · Google sign-in with an allow-list
- **Decision:**
  - **Flow:** OpenID Connect authorization-code flow on the server, with
    `state`, `nonce` and PKCE (S256).
  - **ID token:** comes straight from Google's token endpoint over TLS, so
    the signature is not checked (OpenID Connect Core 3.1.3.7). The claims
    are checked: issuer, audience, expiry, nonce and a verified email.
  - **Who:** only emails in `ALLOWED_EMAILS` can sign in. Removing an email
    ends its sessions at once.
  - **Sessions:** table `sessions`. The cookie holds a random 32-byte token,
    and the database holds only its SHA-256 hash. 30 days.
  - **Cookie:** HttpOnly, SameSite=Lax, Path=/. On https it is Secure and
    named `__Host-applymate_session`.
  - **Every route** needs a session except `/health`, `/` and `/auth/*`
    (a global guard).
  - **Other protections:** a POST, PUT, PATCH or DELETE from another site's
    page is refused (403). Sign-in steps are limited to 20 per 10 minutes
    per address.
  - **Mode:** `AUTH_MODE=google` is the default. `AUTH_MODE=off` is for one
    computer only, and the server will not start with it when
    `NODE_ENV=production`.
- **Why:** The user chose Google sign-in. Only one person uses the app, so
  an allow-list is simpler and safer than open sign-up.

### D-033 · /api is a streaming route handler, not a Next rewrite
- **Decision:**
  - `frontend/app/api/[...path]/route.ts` forwards `/api/*` with
    `node:http`.
  - It streams in both directions, follows no redirects and has no time
    limit.
  - It cancels the backend call when the browser goes away.
  - In Docker, Caddy sends `/api/*` to the backend before Next sees it.
- **Why:** A rewrite keeps the whole request body in memory and cuts it at
  10 MB (I-042), and it stops waiting after 30 s.
- **Proof:** a 1 GB upload arrived whole; Next used 237 MB of memory. A
  40 s call finished.

### D-034 · One OpenAI-compatible AI client; Groq for chat in the cloud
- **Decision:**
  - `LLM_PROVIDER=ollama` (the default) or `openai`. `openai` means any
    OpenAI-compatible API: Groq by default, or OpenRouter, or Ollama's own
    `/v1`.
  - `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `VISION_MODEL` and the
    optional `LLM_REASONING_EFFORT`.
  - Embeddings are set apart (`EMBEDDING_PROVIDER`) and stay on Ollama by
    default.
  - On a 429 (free-tier limit), wait for `Retry-After` (at most 30 s), then
    retry once.
- **Why:**
  - The OpenAI-compatible chat API is the common standard: Groq, OpenRouter,
    Together and Ollama all serve it.
  - The Postgres column is `vector(768)`, so the embedding model must give
    768 numbers.
- **Privacy:** with `openai`, job posts and the resume text are sent to the
  provider.

### D-035 · Packaging: deploy/ with Caddy, Next standalone, migrations at start
- **Decision:**
  - `deploy/docker-compose.yml` runs Postgres (no published port), Ollama,
    the backend, the frontend and Caddy (the only published ports, with
    automatic HTTPS).
  - It is its own Compose project (`applymate-server`), apart from
    `docker-compose.yml`, which runs the local development database.
  - The backend image runs `prisma migrate deploy`, then the app, as the
    user `node`.
  - The frontend image is the Next standalone server.
- **Why:** One command starts the whole app on a server, and the local
  setup is unchanged.
- **Proof:** On an empty database, all 13 migrations ran, sign-in was
  required, and the security headers were set.

### D-036 · Sign-in is off on this Mac until the Google keys are added
- **Decision:** `backend/.env` has `AUTH_MODE=off`, so the local app keeps
  working. Switch it to `google` after following `google-login-setup.md`.
- **Why:** With sign-in on and no Google client yet, nobody could sign in
  (the user accepted that for the server), and local use would stop.

### D-037 · Rebuild as a multi-user web app on free tiers; local stays supported
- **Decided (28 Dec):** ApplyMate becomes a web app many people can use from a
  phone or a computer, at ₹0, in 7 parts (`docs/rebuild-plan.md`). Planned
  stack: Vercel Hobby (app), Neon Postgres with pgvector (database), Groq with
  OpenRouter `:free` models as fallback (chat), Cloudflare Workers AI
  (embeddings, still to be checked), Google sign-in with open sign-up.
- **Why:** the user wants it to work on mobile and web, without paying and
  without running a server. Neon's free plan does not expire and supports
  pgvector; Supabase pauses after a week and Render deletes free databases
  after about 30 days.
- **Local stays:** the same code runs on this Mac with Docker Postgres,
  Ollama and `AUTH_MODE=off`, as the built-in `local` user.
- **Limits to remember:** Vercel Hobby is for non-commercial use only;
  functions run at most 300 s and take bodies up to 4.5 MB, so refresh,
  scoring, resume reading and Video Q&A change in Parts 5 and 6.

### D-038 · Users and separate data (Part 1)
- **Decided:** a `users` table. Resumes, applications, Video Q&A recordings
  and sessions belong to one user (`userId`, deleted with the user). Match
  scores belong to a resume, so they are per user too.
- **Jobs are shared:** fetched jobs have no owner and everyone sees them.
  A pasted job (Add job) has `ownerUserId` and only its owner sees it. Its
  external id is `<userId>:<hash>` for other users, so two people pasting
  the same post get two private jobs. For `local` it stays the plain hash, so
  existing pasted jobs keep their ids.
- **Local user:** id `local`, email `local@applymate.local`. The migration
  gave it all existing data. With `AUTH_MODE=off` every request is `local`.
- **Another user's row is "not found"** (404), never "forbidden", so ids do
  not reveal that a row exists.
- **The tracker** is unique per user and job (`userId` + `jobId`), not per
  job.
- **Scores are read from `match_results`**, not the old `match*` columns on
  `jobs`. Those columns are kept (no data deleted) but are no longer read or
  written; dropping them is a later clean-up. "Best match" sorting therefore
  happens in code after the eligibility filter, like the total count.
- **AI queue:** each task has an owner; progress and counts are per user.
- **Sessions:** existing sessions were deleted by the migration (there were
  0); a session now stores its `userId`.

### D-039 · Open sign-up, a block list, and the landing page at /login (Part 2)
- **Decided:** `SIGNUP_MODE` is `open` (any verified Google account) or
  `allowlist` (only `ALLOWED_EMAILS`). `BLOCKED_EMAILS` keeps an account out
  in both modes. One rule, `mayUse()`, is checked at sign-in and on every
  request, so blocking someone ends their sessions at once.
- **Default is allowlist:** a forgotten setting must never open the app to
  everyone. A public deployment sets `SIGNUP_MODE=open` on purpose.
- **Sign up = first sign-in:** with Google there is no separate sign-up
  form. "Log in" and "Sign up" start the same flow; the first sign-in
  creates the user (D-038). In allowlist mode only "Log in" is shown, with
  the words "invite-only".
- **The landing page is `/login`:** every "please sign in" redirect already
  goes there, so visitors and signed-out users see the same page. It is the
  only page search engines may index (`index, nofollow`, canonical
  `/login`); the app pages stay `noindex`. The text is rendered on the
  server; only the sign-in parts run in the browser.
- **Honest copy:** the FAQ says the resume text goes to the AI service, and
  that the labels assume the user lives in India (until Part 3).
  Screenshots use sample jobs and companies only.
- **Not done yet:** a privacy page and "delete my account" (listed in
  CLAUDE.md, Pending).

### D-040 · Delete my account
- **Decided:** `DELETE /account` with `{ "confirm": "<the account's email>" }`
  (case does not matter). It removes the user row, and through
  `ON DELETE CASCADE` their resumes, scores, applications, pasted jobs,
  recordings and sessions. Then it removes their resume folder and recording
  files, and clears the session cookie. The page sends them to
  `/login?deleted=1`.
- **Order:** queued AI work for the user is dropped first, then the rows,
  then the files. A file left behind is harmless; a row pointing at a
  missing file is not.
- **Refused:** the built-in `local` user (it owns the data on this Mac), and
  while a recording is being read (409, try again in a minute). Files are
  removed only inside the storage folder.
- **No backup step:** it is the user's own data and they asked for it to
  go; the operator's regular database backups still apply.
- **Logged:** the user id only, never the email.

### D-041 · Per-user profile (Part 3)
- **Decided:** each user has `roles` (one or more of 8 role families),
  `seniority` (junior, mid, senior) and `workModes` (from India, abroad with
  a visa, UAE with an employer visa). Everyone lives in India for now; the
  eligibility labels (CLAUDE.md, Label rules) assume it, so the profile says so
  instead of offering other countries.
- **Role family "Backend, Node.js focus"** is exactly the old target-role
  rule (`checkTargetRole`), unchanged, so the original user sees the same
  jobs as before. A test checks that everything the old rule kept on the
  fixtures is still kept.
- **Seniority:** junior sees jobs not marked senior; mid and senior never
  see junior, intern or fresher titles. This answers part of P-003 for the
  list and for scoring (the embedding ranking itself is unchanged).
- **Work modes:** a job whose place is unclear is always shown. "Show not
  eligible" also ignores work modes. A pasted job always shows to its owner.
- **Where it applies:** the job list, the AI scoring queue, and refresh.
  Refresh fetches the union of every set-up user's role families (Himalayas
  searches per family; company boards filter by family) and saves nothing
  outside them. With no set-up users it fetches the old Node.js set.
- **First sign-in:** a user without a profile is sent to
  `/profile?welcome=1&next=<page>`, then back to that page (or to Resume).
- **Local user:** the migration gave `local` the old candidate profile
  (Node.js backend, senior, all three work modes) and marked it set up, so
  this Mac sees no change.

### D-042 · Free cloud AI: a backup server, Cloudflare embeddings, a daily limit (Part 4)
- **Backup chat server:** `LLM_FALLBACK_*` (OpenRouter by default, `:free`
  models). Tried once, at once, when the main server answers 429, cannot be
  reached, times out or fails (5xx and other HTTP errors). Not for a wrong
  model name or a refused key: those are setting mistakes, and hiding them
  behind the backup would make them hard to see. Images go to the backup
  only if `LLM_FALLBACK_VISION_MODEL` is set. Off with no
  `LLM_FALLBACK_MODEL`.
- **Cloudflare embeddings:** a third embedding provider, `cloudflare`, on
  Workers AI's own `/ai/run/<model>` API. Its OpenAI-style embeddings route
  is not fully documented, so it is not used. Model
  `@cf/baai/bge-base-en-v1.5` gives 768 numbers, so the column and index
  stay as they are (no migration).
- **One recipe per embedding model:** prefixes, length and a version that
  goes into each vector's stored hash. nomic keeps its pre-Part 4 recipe, so
  local vectors stayed valid (checked: a second `npm run reembed` skipped
  all 202 jobs). BGE gets plain text cut to 1800 characters (512 tokens).
  Ranking compares only vectors made with the current recipe; a job that
  cannot be embedded now goes last instead of being compared with an old
  vector from another model.
- **Re-embed command:** `npm run reembed` (`--all` for older jobs). It loads
  only Prisma, the profile and the match service: no refresh, queue or web
  server.
- **Daily limit:** `AI_DAILY_LIMIT` chat calls per user per India day,
  counted in `ai_usage` (migration `20261228240000_ai_usage`) by one
  `INSERT … ON CONFLICT … WHERE calls < limit` statement, so parallel calls
  cannot go past it (checked in Postgres: the third call with limit 2 is
  refused). Empty or 0 = no limit. The `local` user is counted but never
  limited. Calls made for no one (Hacker News extraction) are not counted.
  If counting fails, the AI still runs (logged): a counting error must not
  turn the AI off. Embeddings are not counted (cheap, and they have their own
  daily cap at Cloudflare).
- **Shown:** `/ai/status` gives `fallbackProvider`, `aiCallsToday` and
  `aiDailyLimit`; the job list's AI line says "AI requests today: 12 of 50."
  when there is a limit.

### D-043 · Refresh and "Score top 20" as short steps; the backend as a Vercel Function (Part 5)
- **Plan correction:** the plan said refresh steps would be "started by a
  schedule". Vercel Hobby runs a cron job at most **once a day**, at any
  minute of the hour it names (Vercel docs, cron usage and pricing). So the
  cron alone cannot run one source per call. Decided: the daily cron
  (`GET /cron/refresh`, `Authorization: Bearer <CRON_SECRET>`) starts a pass
  and runs steps for up to 200 s; the **open job list** continues an open
  pass and starts one when the last is 6 hours old.
- **A pass is stored** (`refresh_runs`, `refresh_parts`, migration
  `20261228250000_steps`): its parts in order, one per source, Himalayas one
  per search (a search pages until empty, about a minute). A step claims the
  next part in one statement (`INSERT … SELECT … ON CONFLICT DO NOTHING`), so
  two steps never run the same part, in one process or many. A part with no
  result after 15 minutes (its function was stopped) is given up, and the
  pass ends as it is.
- **The work per source is unchanged:** the old loop body became
  `runPart()`; parts add up to the old refresh result. The duplicate check
  runs once, after the last part.
- **Source limits kept across processes:** a source with `minIntervalMs`
  (Remotive 6 h, other feeds 1 h) is left out of a pass until that time has
  passed since its last finished part. In memory this was per process, which
  on Vercel would have been per cold start.
- **"Score top 20":** on Vercel the ranking runs in the request and the 20
  jobs are saved as the user's plan (`score_plans`). The page asks
  `POST /jobs/score-step` for each job; a step claims the next job in one
  statement. `/ai/status` gives `steps: true` and the plan's progress.
- **Run mode** (`src/common/run-mode.ts`): `RUN_MODE=server` (default) keeps
  everything as before: refresh on start (now only when the last pass is 6
  hours old) and every 6 hours, the AI queue, Video Q&A restarts.
  `serverless` (the default when `VERCEL` is set) runs nothing in the
  background, keeps uploads in the temporary folder (the only writable one on
  Vercel), and does not restart Video Q&A on a cold start.
- **Vercel entry:** `backend/api/index.mjs` re-exports `dist/serverless.js`,
  which makes the Nest app once per instance (`src/app.factory.ts`, shared
  with `main.ts`). `backend/vercel.json`: build with `npm run build`, every
  path to the function, `maxDuration` 300, the daily cron. Run locally with
  `VERCEL=1` (checked: serverless status, no pass started, cron hidden
  without a secret). Not yet deployed: that needs the owner's Vercel account.
- **Not in this part:** Video Q&A still reads recordings on the server
  (Part 6), and resume files on Vercel live only in the temporary folder
  (their text is in the database; Part 6 sends only text).

### D-044 · Resume text and Video Q&A frames are read in the browser (Part 6)
- **Why:** a Vercel Function accepts at most 4.5 MB a request and has no
  lasting disk, so a resume file or a 1 GB recording cannot be sent whole.
- **Resume:** the Resume page reads the PDF (pdf.js 5.4.296) or DOCX
  (mammoth 1.13.1) in the browser and sends only the text to
  `POST /resume/read`. If the browser cannot read it, or the text is over
  90,000 characters, it falls back to the old file upload (`POST /resume`),
  so nothing that worked before is lost. A text-only resume has no stored
  file (`filePath` empty); its text is all that scoring uses.
- **Video Q&A, serverless only:** the page plays the recording in a hidden
  video element, takes a frame every second (or duration / 120 for long
  recordings), keeps a frame only when the screen changed (each colour
  compared, mean change at least 2%), and sends each kept frame as a JPEG
  of at most 1280 px in its own request (`/video-qa/:id/frame`, base64 up
  to 3,000,000 characters; JSON limit 4 MB). Then `frames-done` merges the
  questions and `answer-step` answers one question per call. The
  recording never leaves the device, so its size no longer matters.
- **Local stays as before:** with `RUN_MODE` server, Video Q&A still uploads
  the file and uses ffmpeg, which finds screen changes more exactly.
- **Closed page:** a browser run nobody has touched for 15 minutes is marked
  failed ("the page was closed"). Retry asks to choose the file again.
- **Not checked:** a real 1 GB recording in a phone browser on Vercel. The
  tests use a 4 s WebM; a long recording only means more seeks.

### D-045 · Guides and a one-command local install (Part 7)
- **Vercel guide:** `docs/deployment-vercel.md`: two Vercel projects (root
  `backend` with `vercel.json`, root `frontend`), Neon (pooled string for
  the app, direct string for migrations, typed in the shell only), every
  setting name, Google redirect URI, first run, checks and troubleshooting.
  Limits checked against Vercel's and Neon's docs on 28 Dec 2026. Not tried
  end to end: it needs the owner's accounts.
- **Local install:** `install-local.sh` in the project folder, guide
  `docs/local-install.md`. It only adds what is missing: settings files
  (never overwritten), the database container, packages, migrations, build
  and missing Ollama models (`--skip-models` to skip). It never deletes
  data, removes containers or runs git, and refuses to run while ApplyMate
  is running (I-053). Run for real on this Mac (exit 0, "No pending
  migrations to apply").
- **Frontend forwarder:** `maxDuration = 300` on `app/api/[...path]`, so on
  Vercel it waits as long as the backend step may take.

### D-046 · Refresh every 15 minutes with Vercel Schedules (replaces D-043's daily cron)
- **Why:** the owner said yes to P-006 (29 Dec 2026). Vercel Schedules
  (beta, the successor of Cron Jobs) may run every 15 minutes on Hobby,
  with up to 15 minutes of jitter, 5,000 runs a month. Jobs now stay fresh
  with no page open.
- **Config:** `backend/vercel.json` has `schedules.refresh`:
  `*/15 * * * *`, path `/cron/refresh`, `requestMethod` GET (Schedules
  send POST by default). The `crons` entry is removed in the same change,
  or the route would run twice. Same `Bearer CRON_SECRET` header, so the
  route is unchanged. About 2,980 runs a month.
- **Each call:** continues the open pass for up to 200 s, or starts one when
  the last started 6 h ago; otherwise it only checks. No retries on a path
  schedule; a duplicate delivery is harmless (parts are claimed in the
  database).
- **Code change:** a pass waiting between calls (no part cut off) is now
  given up after 45 idle minutes instead of 15, since calls can be about 30
  minutes apart. A pass whose step was cut off is still given up after 15.
  Test: "keeps a pass that waits between Vercel schedule calls" failed
  before, passes after.
- **Watch:** each call wakes the Neon database for a moment. If Neon's
  free compute gets close, use `*/30`.
- **To undo:** put back `"crons": [{ "path": "/cron/refresh", "schedule":
  "30 0 * * *" }]` and remove `schedules` in the same deployment.

### D-047 · The same app locally and online: LOCAL_OWNER_EMAIL
- **Why:** the owner asked for the same experience on this Mac and online
  (29 Dec 2026): a login, their account, Sign out. With sign-in off the Mac
  has no login and no Sign out; turning sign-in on created a new, empty
  account, because all data belongs to the built-in `local` user (D-038).
- **Choice:** the Mac uses the same Google sign-in as the online app (no
  second password system). New setting `LOCAL_OWNER_EMAIL`: when that
  Google address signs in, the session is the `local` user, so the data is
  the same with sign-in on or off, and online after a restore (guide step
  2 B). Nothing is copied or moved; removing the setting undoes it.
- **Rules kept:** the address still has to pass `ALLOWED_EMAILS` /
  `BLOCKED_EMAILS` and Google's verified-email check. The `local` user
  cannot be deleted (`/auth/me` sends `localOwner`, and Profile shows
  "Your account owns this computer's data" instead of Delete). Its AI use is
  not limited, as before. Other people get their own accounts.
- **Still needed:** the Google client (`docs/google-login-setup.md`); until
  then this Mac stays on `AUTH_MODE=off`.

### D-048 · Repo linked to the Neon project with the Neon CLI
- **Why:** the owner asked (29 Dec 2026) to set up Neon by Neon's
  get-started prompt and link the repo to their project
  `green-resonance-48962689` ("ApplyMate", org
  `org-nameless-base-05847400`, branch `production`).
- **Done:** `neon` CLI 9.25.2 installed globally, signed in with the
  owner's browser, then `neon init -y --agent claude-code --org-id ...
  --project-id ...` in the repo root. It added `.neon` (ids only,
  git-ignored, also added to `.gitignore`), `neon.ts`, a root
  `package.json` with `@neon/config` and `@neon/env`, and `.env.local`
  (Neon `DATABASE_URL` and `DATABASE_URL_UNPOOLED`, ignored by `.env.*`).
  It also installed the Neon plugin for Claude Code (user scope).
- **Local unchanged:** the app reads `backend/.env`, not the root
  `.env.local`, so this Mac still uses the Docker database (hash of
  `backend/.env` the same before and after).
- **Not done:** migrations on Neon and the restore of local data
  (`docs/deployment-vercel.md` step 2) wait for the owner's go.

### D-049 · Video Q&A removed (replaces the Video Q&A parts of D-044)
- **Why:** the owner asked (30 Dec 2026) to remove the feature without
  breaking any other. It needed a vision model, ffmpeg and large uploads,
  none of which fit the free online setup well.
- **Removed:** the `/video-qa` page and sidebar link, browser frame reading
  (`app/lib/video-frames.ts`), the backend module (`src/video-qa`), the
  `video_qa` table and `VideoQaStatus` type (migration
  `20261230000000_remove_video_qa`), the `ffmpeg-static` package,
  `VISION_MODEL` and `VIDEO_STORAGE_DIR`, and the landing and privacy text
  about recordings. The landing screenshots were made again (they showed the
  old sidebar link), and the landing's eighth feature card is now the
  profile ("Jobs that fit you", D-041) so the grid stays two full rows.
- **Kept:** the AI client can still send images (`images` option and
  `LLM_FALLBACK_VISION_MODEL`); it is general code with its own tests, and
  nothing calls it with images now. Delete my account no longer deletes
  recordings (there are none). Resume reading in the browser (the rest of
  D-044) is unchanged, and the 4 MB JSON limit stays for long resume text.
- **Data:** local backup
  `backups/applymate-before-remove-video-qa-20261230-190255.backup` (the
  table had 1 finished recording). The old video file in
  `storage/recordings/` was left on disk and stays git-ignored. Neon (30 Dec,
  the owner's yes): its `video_qa` table had 0 rows; backup branch
  `backup-before-remove-video-qa-20261230` (no compute; the container's
  `pg_dump` 17 cannot dump Neon's Postgres 18), then `prisma migrate
  deploy` on the direct URL: 18 migrations, table and type gone, 3 users
  and 260 jobs before and after.

## Proposed (not decided)

### P-001 · Fuzzy search
- **Today:** The search box matches the job title only (case-insensitive
  `contains`).
- **Options:**
  1. Normalise the text and also search the company and description.
  2. Use Postgres `pg_trgm` to allow typos.
- **Waiting for:** the user's choice.

### P-002 · Company boards: "still open" instead of 7 days
- HighLevel has 25 or more India-remote roles posted in Sep–Nov that are
  still open. This would change the plan, so it needs the user's decision.

### P-003 · Seniority rule
- Embedding ranking lets in junior and fresher roles (I-032).

### P-004 · Move to Prisma 8
- Prisma 8 replaces the query API: chained calls, a contract file, new
  migration commands and no `PrismaClient`.
- It means rewriting every query and moving the migration history.
- Worth doing as its own task, with tests per module.

### P-005 · Remove @nestjs/mau
- `@nestjs/mau` is the `nest deploy` tool for NestJS's paid hosting. ApplyMate
  does not use it (D-035 is the deployment), and the remaining
  dev-only advisories come from it (`tmp`, `undici`).
- Removing it changes the `deploy` script in `backend/package.json`, so it
  waits for the user's yes.

### P-006 · Vercel Schedules instead of the daily cron
- **Decided (29 Dec 2026): yes, see D-046.**
- Found while writing the Vercel guide (28 Dec 2026): Vercel now calls Cron
  Jobs "legacy" and offers **Schedules**, which on Hobby can run every 15
  minutes (with up to 15 minutes of jitter) and send the same
  `Bearer CRON_SECRET` header.
- A schedule every 15 minutes calling one refresh step would keep jobs
  fresh with no page open, replacing D-043's "the open page continues the
  refresh". The current daily cron keeps working, so this waits for the
  owner's yes and a check of the Schedules config on a real account.
- Source: https://vercel.com/docs/schedules/migrate-from-cron-jobs
