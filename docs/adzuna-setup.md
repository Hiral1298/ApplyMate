# Adzuna India: setup (not active yet)

ApplyMate can read Adzuna's official job search API for India. It is **off**
because `backend/.env` has no Adzuna keys (checked 24 Dec 2026). Nothing is
fetched from Adzuna until you add them.

## 1. Get free API keys

1. Go to https://developer.adzuna.com and create a developer account.
2. Read the API terms and the attribution rules on that site before using
   the data. Note the daily request limit shown on your dashboard.
3. Copy your **Application ID** and **Application Key**.

The free developer plan is enough. Do not choose a paid plan (CLAUDE.md: no
paid services).

## 2. Add the keys

Add two lines to `backend/.env` (never commit or log them):

```
ADZUNA_APP_ID=your-application-id
ADZUNA_APP_KEY=your-application-key
```

## 3. What the source will call

One search per target role, India only, last 7 days:

```
GET https://api.adzuna.com/v1/api/jobs/in/search/1
    ?app_id=$ADZUNA_APP_ID&app_key=$ADZUNA_APP_KEY
    &what=node.js&max_days_old=7&results_per_page=50
    &content-type=application/json
```

Searches: `node.js`, `nestjs`, `typescript backend`, `backend developer`.
Fields to map: `id`, `title`, `company.display_name`, `location.display_name`,
`description` (a snippet only), `redirect_url` (link back to Adzuna),
`created`, `salary_min`, `salary_max`.

## 4. Then ask Claude to

- make ONE test call and save the response to
  `backend/test/fixtures/feeds/adzuna-in.json` (keys removed),
- add `backend/src/sources/feeds/adzuna.source.ts` like the Jobicy source
  (fixture tests, 7-day window, link back to `redirect_url`, keys read from
  the environment only),
- respect the daily limit shown on the dashboard.
