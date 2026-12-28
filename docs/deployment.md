# Running ApplyMate on a server

One command starts everything: Caddy (HTTPS) → frontend and `/api` →
backend → Postgres, plus Ollama for embeddings. The files are in `deploy/`.
Decision D-035.

```
browser ──https──▶ Caddy ──/api/*──▶ backend:3004 ──▶ postgres
                     └────other────▶ frontend:3000 ─(server pages)─▶ backend
                                     backend ──▶ ollama (embeddings), Groq (chat)
```

## What you need

- A Linux server with Docker and Docker Compose, and at least 2 GB of memory
  (Ollama with `nomic-embed-text`). Hosting usually costs money: choosing a
  paid server is your decision.
- A domain name whose DNS `A` record points to the server, with ports 80
  and 443 open. Caddy gets a free Let's Encrypt certificate by itself.
- The Google client (`google-login-setup.md`) with the redirect URI
  `https://YOUR-DOMAIN/api/auth/google/callback`.
- A Groq key and models (`groq-setup.md`).

## First start

```sh
git clone <your personal repository> applymate && cd applymate/deploy
cp .env.example .env
nano .env        # fill in every value; POSTGRES_PASSWORD from: openssl rand -base64 32
docker compose up -d --build
docker compose exec ollama ollama pull nomic-embed-text
docker compose ps        # backend and postgres "healthy"
```

- The backend applies database migrations each time it starts
  (`prisma migrate deploy`, which never deletes data).
- Then open `https://YOUR-DOMAIN`, sign in, and upload your resume.

## Moving your data from this Mac

1. Back up here, as in CLAUDE.md, into `backups/`.
2. Copy the `.backup` file to the server.
3. Restore it into the new database, before you add any data there:

   ```sh
   docker compose cp applymate-XXXX.backup postgres:/tmp/in.backup
   docker compose exec postgres pg_restore -U applymate -d applymate --clean --if-exists /tmp/in.backup
   ```

4. Upload the resume again on the Resume page: files are not inside the
   database backup.

## Backups on the server

```sh
docker compose exec postgres pg_dump -Fc -U applymate -d applymate -f /tmp/db.backup
docker compose cp postgres:/tmp/db.backup ./applymate-$(date +%Y%m%d).backup
```

Resumes and recordings are in the `app-data` volume.

## Updating

```sh
git pull && cd deploy && docker compose up -d --build
```

## Checks

- `curl -s https://YOUR-DOMAIN/api/health`: `{"status":"ok","database":"connected"}`
- `curl -s -o /dev/null -w '%{http_code}' https://YOUR-DOMAIN/api/jobs`: `401`

## What runs where

| Piece | Image | Notes |
|---|---|---|
| Caddy | `caddy:2` | Only published ports (80, 443). Adds HSTS, nosniff, frame and referrer headers |
| frontend | `frontend/Dockerfile` | Next standalone server, user `node` |
| backend | `backend/Dockerfile` | Migrations then the app, user `node`; refuses `AUTH_MODE=off` |
| postgres | `pgvector/pgvector:pg17` | No published port; password from `.env` |
| ollama | `ollama/ollama` | Embeddings; chat too if `LLM_PROVIDER=ollama` |

Tested on 28 Dec 2026 on this Mac with plain HTTP on port 8080, without the
Ollama container. On an empty database all 13 migrations ran, every page
sent a signed-out visitor to Sign in, `/api/jobs` answered 401, and the
security headers were set. Large uploads through Caddy were not tested
(Caddy streams request bodies by default).

## Without Docker

`npm run build` and `npm run start:prod` in `backend/`, and `next build` and
`next start` in `frontend/`, with `BACKEND_URL` pointing to the backend.
Put a reverse proxy with HTTPS in front.

## Sources

- https://docs.docker.com/guides/nextjs/containerize/
- https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
