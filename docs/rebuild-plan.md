# Rebuild plan: many users, phone and web, ₹0

Goal (28 Dec 2026): anyone opens one web address on a phone or computer,
signs up with Google, and uses ApplyMate. It costs ₹0 on free plans:

- Vercel Hobby for the app
- Neon for Postgres with pgvector
- Groq for chat, with OpenRouter free models as a backup
- Cloudflare Workers AI for embeddings
- Google sign-in

The same code still runs on one computer: Docker plus Ollama, with sign-in
off (the "local" setup). Nothing is removed. Decision D-037.

Free plans have limits and can change. All users share the free AI
requests, so each user gets a daily AI limit (Part 4).

## Parts

| # | Part | What changes | Done when |
|---|---|---|---|
| 1 | **Users and separate data** | A `users` table. Resumes, match scores, applications, Video Q&A and pasted jobs belong to one user. Job posts from sources stay shared. Local setup: one built-in user, so sign-in can stay off. | Two users never see each other's data (tests), and the current data belongs to the local user |
| 2 | **Open sign-up and landing page** | Sign up with Google, open to anyone or limited to an allow-list (`SIGNUP_MODE`). A public landing page with Log in / Sign up at the top, features, screenshots, FAQ. | A new visitor can sign up on phone and web |
| 3 | **Profile instead of my built-in settings** | Each user sets target roles and location on a first-run "Set up your profile" screen. The role filter and eligibility labels use them. | Two users with different roles see different matches |
| 4 | **Free cloud AI** | Groq with OpenRouter as a backup when the limit is hit. Cloudflare embeddings (768 numbers), with a script to re-rank every job once. A daily AI limit per user. | Scores, drafts and Video Q&A work with no Ollama |
| 5 | **Fit Vercel's limits** | The backend runs as a Vercel Function. Refresh becomes short steps (one source per call) started by a schedule. Scoring is started by requests instead of a background loop. | Refresh and scoring work inside 5 minutes a call |
| 6 | **Work in the browser** | The resume (PDF/DOCX) is read in the browser, and only the text is sent (Vercel allows 4.5 MB a request). Video Q&A takes frames in the browser and sends small images. | A 1 GB recording works on Vercel |
| 7 | **Guides** | `docs/deployment-vercel.md` (the accounts to create and the keys to add) and a one-command local install. | Someone new can set up either one from the guide |

Each part ends with all tests passing and an entry in `issues-log.md` and
`decisions.md`. The database is backed up before every migration.

## Progress

- **Part 1 — done (28 Dec).** Migration `20261228220000_users`, decision
  D-038, issue I-045. Backup before it:
  `backups/applymate-before-multi-user-20261228-214329.backup`.
- **Part 2 — done (28 Dec).** `SIGNUP_MODE` (open or allowlist, default
  allowlist), `BLOCKED_EMAILS`, the landing page at `/login` with Log in /
  Sign up at the top, features, steps, screenshots and FAQ. Decision D-039.
  No migration.
- **Part 3 — done (28 Dec).** Profile page (roles, experience, where you
  can work) used by the job list, scoring and refresh; first sign-in goes to
  it. Delete my account. Migration `20261228230000_profile`, decisions D-040
  and D-041, issues I-046 and I-047. Backup before it:
  `backups/applymate-before-profile-20261228-222131.backup`.
- **Part 4 — done in code (28 Dec).** Backup chat server (OpenRouter),
  Cloudflare embeddings with `npm run reembed`, a daily AI limit per user.
  Migration `20261228240000_ai_usage`, decision D-042, issue I-048. Backup:
  `backups/applymate-before-ai-usage-20261228-224535.backup`. Checked live
  with a real backup server (Ollama `/v1`); Groq, OpenRouter and Cloudflare
  themselves need the owner's keys (guides: `docs/groq-setup.md` sections
  5–6, `docs/cloudflare-embeddings.md`).
- **Part 5 — done in code (28 Dec).** Refresh and "Score top 20" as stored
  steps; the backend as a Vercel Function (`backend/vercel.json`,
  `api/index.mjs`). Plan correction: Vercel Hobby cron runs once a day, so
  the open job list continues the refresh (D-043). Migration
  `20261228250000_steps`, issues I-049 and I-050. Backup:
  `backups/applymate-before-steps-20261228-225722.backup`. Run locally with
  `VERCEL=1`; a real deployment needs the owner's Vercel account.
- **Part 6 — done in code (28 Dec).** The resume is read in the browser
  and only its text is sent (file upload stays as the fallback). On
  serverless, Video Q&A takes frames in the browser and sends one small
  image per request; the recording stays on the device. Decision D-044,
  issues I-051 and I-052. No migration. Not yet tried with a real 1 GB
  recording on Vercel.
- **Part 7 — done (28 Dec).** `docs/deployment-vercel.md` (the accounts,
  every setting, checks), `install-local.sh` with `docs/local-install.md`
  (run for real on this Mac). Decision D-045, proposal P-006 (Vercel
  Schedules), issue I-053. The Vercel guide waits for a real deployment.
- **29 Dec:** refresh every 15 minutes with Vercel Schedules instead of
  the daily cron (D-046, P-006 accepted).

## What only the owner can do

- Create the free accounts and keys: Vercel, Neon, Groq, OpenRouter,
  Cloudflare and the Google client.
- Push the code to the personal GitHub. Vercel deploys from there.
