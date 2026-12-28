# Embeddings on Cloudflare Workers AI (free)

ApplyMate ranks jobs by comparing the resume with each job as 768 numbers
(embeddings). Locally Ollama makes them with `nomic-embed-text`. On a server
with no Ollama (Vercel), Cloudflare Workers AI can make them for free with
`@cf/baai/bge-base-en-v1.5`, which also gives 768 numbers (decision D-042).

## 1. Create the account and token (you do this yourself)

1. Sign up at https://dash.cloudflare.com (free plan).
2. Copy your **Account ID** (Workers AI page, or the right side of the
   account home).
3. Create an API token: My Profile → API Tokens → Create Token → template
   "Workers AI" (permission *Workers AI: Read*, plus *Edit* if asked).
   Keep it out of git and chat.

## 2. Settings

In `backend/.env` (or `deploy/.env`, or Vercel's environment variables):

```sh
EMBEDDING_PROVIDER=cloudflare
EMBEDDING_MODEL=@cf/baai/bge-base-en-v1.5
EMBEDDING_API_KEY=<the API token>
CLOUDFLARE_ACCOUNT_ID=<the account id>
```

ApplyMate calls
`https://api.cloudflare.com/client/v4/accounts/<account id>/ai/run/@cf/baai/bge-base-en-v1.5`
with `{"text": ["…"]}`.

## 3. Make the new vectors once

Vectors from different models cannot be compared. Each stored vector
remembers which model made it, and ranking uses only vectors from the
current model. To make them all at once (instead of during the first "Score
top 20"):

```sh
cd backend && npm run build && npm run reembed        # add --all for older jobs too
```

It prints `Resumes: 1 of 1 ready` and `Jobs: 202 of 202 (0 failed)`.
Running it again costs nothing: vectors already made are skipped.

## Limits

- Free: 10,000 "neurons" a day, reset at 00:00 UTC. This model costs about
  6,058 neurons per million input tokens, so about 1.6 million tokens a day.
  One job is cut to about 1,800 characters (the model reads at most 512
  tokens), so that is a few thousand jobs a day.
- Past the free amount, calls fail (they are not charged on the free plan).
  The ranking then falls back to job titles.

## Back to local

```sh
EMBEDDING_PROVIDER=ollama
EMBEDDING_MODEL=nomic-embed-text
```

Then `npm run reembed` again.

## Sources

- https://developers.cloudflare.com/workers-ai/models/bge-base-en-v1.5/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/get-started/rest-api/
