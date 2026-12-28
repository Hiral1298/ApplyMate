#!/usr/bin/env bash
# ApplyMate: one-command local install (rebuild Part 7, decision D-045).
#
#   ./install-local.sh               install everything, including AI models
#   ./install-local.sh --skip-models install without downloading AI models
#
# Safe to run again: it only adds what is missing. It never deletes data,
# never overwrites backend/.env or frontend/.env.local, never stops or
# removes a container, and never runs git. Guide: docs/local-install.md.
set -euo pipefail

cd "$(dirname "$0")"
ROOT="$(pwd)"
SKIP_MODELS=0
for arg in "$@"; do
  case "$arg" in
    --skip-models) SKIP_MODELS=1 ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

step() { printf '\n==> %s\n' "$1"; }
fail() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }

step "1/7 Checking the tools"
command -v node >/dev/null || fail "Node.js is missing. Install Node.js 22 or newer from https://nodejs.org"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || fail "Node.js $(node -v) is too old. Install Node.js 22 or newer."
command -v npm >/dev/null || fail "npm is missing (it comes with Node.js)."
command -v docker >/dev/null || fail "Docker is missing. Install Docker Desktop and start it."
docker info >/dev/null 2>&1 || fail "Docker is installed but not running. Start Docker Desktop and run this again."
echo "Node $(node -v), npm $(npm -v), $(docker --version)"
# npm ci replaces node_modules; a running dev server then keeps a cached
# "Cannot find module" error (issue I-053). Stop ApplyMate first.
if command -v lsof >/dev/null; then
  for port in 3001 3004; do
    if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
      fail "something is running on port $port (ApplyMate?). Stop the backend and frontend first, then run this again."
    fi
  done
fi

step "2/7 Settings files (existing ones are kept)"
if [ -f backend/.env ]; then
  echo "backend/.env exists: kept as it is"
else
  # Local use: sign-in off, so every request is the built-in local user.
  sed 's/^AUTH_MODE=.*/AUTH_MODE=off/' backend/.env.example > backend/.env
  echo "backend/.env created from backend/.env.example (AUTH_MODE=off)"
fi
if [ -f frontend/.env.local ]; then
  echo "frontend/.env.local exists: kept as it is"
else
  printf 'BACKEND_URL=http://localhost:3004\n' > frontend/.env.local
  echo "frontend/.env.local created (BACKEND_URL=http://localhost:3004)"
fi
mkdir -p storage/resumes storage/recordings backups

step "3/7 Database (Postgres with pgvector in Docker, port 5433)"
docker compose up -d postgres
printf 'Waiting for the database'
for _ in $(seq 1 60); do
  if [ "$(docker inspect -f '{{.State.Health.Status}}' applymate-postgres 2>/dev/null)" = "healthy" ]; then
    printf ' ready\n'; break
  fi
  printf '.'; sleep 2
done
[ "$(docker inspect -f '{{.State.Health.Status}}' applymate-postgres 2>/dev/null)" = "healthy" ] \
  || fail "the database did not become ready. See: docker compose logs postgres"

step "4/7 Backend packages, database tables and build"
(cd backend && npm ci && npx prisma generate && npx prisma migrate deploy && npm run build)

step "5/7 Frontend packages"
(cd frontend && npm ci)

step "6/7 AI models (Ollama)"
if [ "$SKIP_MODELS" -eq 1 ]; then
  echo "Skipped (--skip-models)."
elif ! command -v ollama >/dev/null; then
  echo "Ollama is not installed, so AI scores, drafts and Video Q&A will not work yet."
  echo "Install it from https://ollama.com, then run this script again."
  echo "Or use a free cloud AI instead: docs/groq-setup.md"
else
  if ! ollama list >/dev/null 2>&1; then
    fail "Ollama is installed but not running. Open the Ollama app and run this again (or use --skip-models)."
  fi
  # The same defaults as the backend when a line is missing from backend/.env.
  setting() { local v; v="$(grep -E "^$1=" backend/.env | tail -1 | cut -d= -f2- | tr -d '"' || true)"; echo "${v:-$2}"; }
  models=""
  if [ "$(setting LLM_PROVIDER ollama)" = "ollama" ]; then
    models="$(setting LLM_MODEL qwen3:8b) $(setting VISION_MODEL qwen2.5vl:7b)"
  fi
  if [ "$(setting EMBEDDING_PROVIDER ollama)" = "ollama" ]; then
    models="$models $(setting EMBEDDING_MODEL nomic-embed-text)"
  fi
  [ -n "${models// /}" ] || echo "No Ollama models needed: chat and embeddings use cloud services."
  for model in $models; do
    # Ollama lists a model without a tag as name:latest.
    case "$model" in *:*) wanted="$model" ;; *) wanted="$model:latest" ;; esac
    if ollama list | awk 'NR>1 {print $1}' | grep -qxF "$wanted"; then
      echo "$model: already installed"
    else
      echo "$model: downloading (several GB for chat and vision models)"
      ollama pull "$model"
    fi
  done
fi

step "7/7 Done"
cat <<EOF
Start ApplyMate in two terminals:
(If a page says "Cannot find module", stop the frontend, delete
frontend/.next/dev and start it again.)

  cd "$ROOT/backend"  && npm run start:prod     # API on http://localhost:3004
  cd "$ROOT/frontend" && npm run dev            # app on http://localhost:3001

Then open http://localhost:3001, set your profile, upload your resume and
press Refresh. Optional keys (Groq, Adzuna, Google sign-in) are in docs/.
EOF
