# Cloud AI setup (Groq)

ApplyMate's AI can run on the local Ollama (the default) or on any server
that speaks the **OpenAI-compatible API**, the common standard for hosted
models. Groq is the default cloud choice: it has a free tier and is fast.
Decision D-034. The code is in `backend/src/ai/`.

**Privacy:** with Groq, job posts and your resume text are sent to Groq for
scoring and email drafts. With Ollama, nothing leaves your
computer.

## 1. Create a key

1. Sign in at https://console.groq.com/ with your personal account.
2. Open **API Keys** and click **Create API Key**. Copy it once. Keep it
   private: never put it in chat, git or a screenshot.

## 2. Pick the models

Groq adds and retires models often, so check what your key can use. In
Terminal, with the key in a variable (it is not saved anywhere):

```sh
read -s GROQ_KEY   # paste the key, press Enter
curl -s https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_KEY" | grep -o '"id":"[^"]*"'
```

- **Chat** (`LLM_MODEL`): a strong general model from the list. At the time
  of writing, for example, `qwen/qwen3-32b` (set
  `LLM_REASONING_EFFORT=none` to turn its thinking off, like `qwen3:8b`
  locally) or `llama-3.3-70b-versatile`.

## 3. Settings

In `backend/.env`, or `deploy/.env` on a server:

```sh
LLM_PROVIDER=openai
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=...
LLM_MODEL=qwen/qwen3-32b
LLM_REASONING_EFFORT=none
```

Restart the backend. The dashboard's AI status shows "Groq (chat) and
Ollama (embeddings) are ready", or the exact problem: "Groq refused the API
key", "Groq has no model …", or "not reachable".

## 4. Embeddings stay on Ollama

Ranking uses embeddings: 768 numbers per text, stored in Postgres as
`vector(768)`. They stay on Ollama with `nomic-embed-text` (small, runs on
any CPU; the Docker setup includes an Ollama container for it).

- To move embeddings as well: set `EMBEDDING_PROVIDER=openai`,
  `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY` and an `EMBEDDING_MODEL` that
  gives **768** numbers.
- Or use Cloudflare Workers AI (free, no server): `docs/cloudflare-embeddings.md`.
- Any other size is refused. After changing the embedding model, run
  `npm run reembed` in `backend/` once: it makes new vectors for the
  resumes and the last 7 days of jobs (the old ones are never compared with
  the new ones).

## Free tier limits

Groq's free tier limits requests and tokens per minute and per day. When a
limit is hit (HTTP 429), ApplyMate waits for the time Groq gives (up to 30 s)
and tries once more; otherwise the job shows "Groq free-tier limit reached".
"Score top 20" may then need a second run.

## 5. A backup: OpenRouter free models

When Groq answers "limit reached" (429), cannot be reached, times out or
fails, ApplyMate tries the backup once, straight away (no 30 s wait).

1. Create a key at https://openrouter.ai/keys (you do this yourself; free
   models need no card).
2. Pick models whose id ends in `:free` at https://openrouter.ai/models
   (filter "Free"; the list changes). One for text is enough.
3. Settings:

   ```sh
   LLM_FALLBACK_BASE_URL=https://openrouter.ai/api/v1   # the default
   LLM_FALLBACK_API_KEY=<your OpenRouter key>
   LLM_FALLBACK_MODEL=<a :free text model>
   ```

With no `LLM_FALLBACK_MODEL` there is no backup. A wrong model name or a
refused key never goes to the backup: fix the setting instead. The AI
status (`GET /api/ai/status`) shows `fallbackProvider`.

## 6. A daily limit per user

The free tiers are shared by everyone on the server. `AI_DAILY_LIMIT=50`
lets each user make 50 AI chat calls a day (scoring one job, one email
draft, and one pasted job count one each). It resets at midnight India time. Empty or `0` means no limit. The
built-in `local` user is never limited. A user at the limit sees "You have
used today's 50 AI requests. More after midnight, India time." The AI
status shows `aiCallsToday` and `aiDailyLimit`.

Pick the number from the free tier: for example, 1,000 Groq requests a day
shared by 20 users is 50 each.

## Switching back to local

```sh
LLM_PROVIDER=ollama
LLM_MODEL=qwen3:8b
```

## Sources

- https://console.groq.com/docs/models
- https://console.groq.com/docs/vision
- https://docs.ollama.com/api/openai-compatibility
- https://openrouter.ai/blog/tutorials/free-llm-apis-compared/
- https://openrouter.ai/docs/api-reference/overview
