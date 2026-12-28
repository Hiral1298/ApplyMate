# Installing ApplyMate on your own computer

One command sets up everything on a Mac or Linux machine. Sign-in stays
off: you are the built-in `local` user. Decision D-045.

## What you need first

- **Node.js 22 or newer** (https://nodejs.org). Check: `node -v`.
- **Docker Desktop**, started (it runs the database).
- **Ollama** (https://ollama.com), started, for the local AI. Without it
  the job list, filters and tracker still work, but AI scores, email
  drafts and Video Q&A do not. Or use a free cloud AI: `groq-setup.md`.
- About 15 GB of free disk for the AI models.

## Install

From the project folder, with ApplyMate **not** running:

```sh
./install-local.sh
```

It does, in order:

1. Checks Node.js, npm and Docker, and stops if ApplyMate is already
   running on ports 3001 or 3004 (installing packages under a running app
   breaks it, issue I-053).
2. Creates `backend/.env` (from `backend/.env.example`, with
   `AUTH_MODE=off`) and `frontend/.env.local`, **only if they are missing**.
3. Starts the database (`docker compose up -d postgres`, port 5433) and
   waits until it is ready.
4. Installs the backend packages, creates or updates the tables
   (`prisma migrate deploy`, which never deletes data) and builds it.
5. Installs the frontend packages.
6. Downloads the AI models that are missing (`qwen3:8b`, `qwen2.5vl:7b`,
   `nomic-embed-text`, or whatever `backend/.env` names). Skip with
   `./install-local.sh --skip-models`.
7. Prints how to start.

Run it again at any time (for example after pulling new code): it keeps
your settings and data and only adds what is missing. It never deletes
data, never removes a container and never runs git.

## Start

Two terminals:

```sh
cd backend  && npm run start:prod     # API on http://localhost:3004
cd frontend && npm run dev            # app on http://localhost:3001
```

Open http://localhost:3001, fill in the profile, upload your resume and
press **Refresh**. The first refresh takes 5–8 minutes.

## If something goes wrong

| You see | Do this |
|---|---|
| "Docker is installed but not running" | open Docker Desktop, wait for it, run again |
| "something is running on port 3001" | stop the frontend and backend, run again |
| "Ollama is installed but not running" | open the Ollama app, or use `--skip-models` |
| A page says "Cannot find module" after an install | stop the frontend, delete `frontend/.next/dev`, start it again |
| "the database did not become ready" | `docker compose logs postgres` |

## Optional extras

- Jobs from Adzuna India: `adzuna-setup.md`
- Google sign-in (several users): `google-login-setup.md`
- Free cloud AI instead of Ollama: `groq-setup.md`, `cloudflare-embeddings.md`
- On a server with HTTPS: `deployment.md`; on Vercel: `deployment-vercel.md`
