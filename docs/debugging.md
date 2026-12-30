# Debugging ApplyMate

A step-by-step way to find and fix a bug, with the commands that work in
this project. Follow the steps in order. Write down what each step shows
before moving on: a guess that is not checked is not a finding.

## The steps

### 1. Describe the problem exactly

Write one sentence: what you did, what you expected, what happened.
Note the page, the filters, the time, and what changed recently (a new
feature, an upload, a restart).

> Example: "On Matches, after uploading a resume and opening a few jobs,
> the list shows *Finding jobs…* and never loads."

### 2. Reproduce it

A bug you cannot make happen on purpose cannot be shown to be fixed.

- Try the same steps in a **fresh browser** (Playwright, below) and in
  **your own Chrome**. If only one fails, the difference between them
  (open tabs, old page code, saved settings) is the lead.
- If it does not happen, change one thing at a time: filters, page
  order, slow AI, a backend restart in the middle.
- **Never reproduce on real data in a way that changes it.** Uploads,
  refreshes and scoring write to the database. Catch those requests in
  the browser (`page.route(...)`) or use the Playwright mock backend.

### 3. Collect evidence from every layer

Work from the outside in: browser → network → backend → database.

| Layer | What to check | Command |
|---|---|---|
| Servers running | ports 3004 (backend) and 3001 (frontend) | `lsof -nP -iTCP:3004 -iTCP:3001 -sTCP:LISTEN` |
| Backend speed | one request, timed | `curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" "localhost:3004/jobs?date=today&limit=50&sort=match"` |
| Backend log | errors, slow and cancelled requests | `grep -E "HTTP\|ERROR\|WARN" <backend log>` |
| Open connections | requests the browser is still waiting on | `lsof -nP -iTCP:3004 -sTCP:ESTABLISHED` |
| Local AI | queue and Ollama state | `curl -s localhost:3004/ai/status` |
| Database (read only) | rows that should exist | `docker exec applymate-postgres psql -U applymate -d applymate -c '<SELECT …>'` |
| Browser | console errors, failed requests | DevTools → Console and Network (or Claude in Chrome `read_console_messages` / `read_network_requests`) |

The backend logs one line for any request that is **slow (over 1 s)**,
**fails with a 5xx error**, or is **cancelled by the browser**, for
example `WARN [HTTP] GET /jobs/abc/score cancelled by client 30000ms`.
It logs the path only, never query strings or bodies
(`backend/src/common/slow-request.middleware.ts`).

### 4. Narrow it down

Split the system in half until the faulty part is left:

- Backend fast with `curl` but the page stuck → the problem is in the
  browser or frontend.
- Fails only after certain steps → find the shortest list of steps that
  still fails.
- Works on a fresh page but not after a while → look for something that
  builds up: open requests, timers, saved state.

### 5. Form a hypothesis and prove it

Say what you think the cause is, then write a test that **fails because
of it**. If the test passes, the hypothesis is wrong, or the test does
not create the condition: check that it does (count the requests, print
the state) before dropping the idea.

### 6. Fix the cause, not the symptom

- Change the smallest thing that removes the cause.
- Never remove a feature, or weaken or skip a test, to make a bug go
  away (CLAUDE.md).
- If the right fix is a big design change, make the smallest safe fix
  and write the bigger change down.

### 7. Prove the fix

1. The new test passes, and **fails again if the fix is removed**: undo
   the fix for one run to check.
2. Run it a few times (`npx playwright test <file> --repeat-each=3`) to
   rule out a flaky pass.
3. Run every test suite (below).
4. Check the real app again, the same way as in step 2.

### 8. Write it down

Add the issue to [issues-log.md](issues-log.md), and any choice you made to
[decisions.md](decisions.md).

Add the cause and the fix to the Status section of `CLAUDE.md`, and add
any new trap to "Known traps" below.

## Commands

```sh
# Backend (from backend/)
npx tsc --noEmit && npm run lint
npx vitest run                                   # unit tests
npx vitest run --config ./vitest.config.e2e.ts   # HTTP tests, fake database

# Frontend (from frontend/)
npx tsc --noEmit && npx eslint .
npx playwright test                    # production build against the mock backend
npx playwright test e2e/home.spec.ts -g "slow refresh"   # one test
NEXT_DIST_DIR=.next-build-check npx next build && rm -rf .next-build-check
```

Playwright runs the real frontend against `frontend/e2e/mock-api.mjs`
(port 3105), so it never touches real data. The mock can be slowed down
or made to fail with `mockState(request, {...})`, for example
`{ jobsDelayMs: 30000 }`, `{ scoreDelayMs: 120000 }`,
`{ refreshDelayMs: 6000 }`, `{ jobsStatus: 500 }`, `{ uploadMode: 'bad' }`.

## Known traps

- **A long word in a flex row or grid cell pushes its box wider** (I-057).
  `overflow-wrap: break-word` is not enough there: the item keeps its
  `min-width: auto`. Use `overflow-wrap: anywhere` and `min-width: 0`, and
  check with `e2e/mobile-layout.spec.ts` (long names), not only with short
  sample data.
- **A layout chosen by the window width breaks next to the sidebar**
  (I-058). Just above 900 px the sidebar takes ~220 px, so the content is
  narrower than at 900 px. Use a container query on the block's own box, and
  test the widths just above each breakpoint, not only round ones.
- **After deleting a page, the build fails in `.next/types`** (I-056).
  `tsconfig.json` includes `.next/types`, an old build's generated types,
  which still name the deleted page. Delete `frontend/.next/types` (not
  `.next/dev` while the dev server runs) and build again.
- **A backend test that loads one module gets 401 on every route** (I-045).
  There is no global auth guard in it, so `@CurrentUser()` has no user. Call
  `actAsUsers(app)` from `test/helpers/test-user.js` before `app.init()`.
- **A page visited earlier can come back with old state** (I-047). With
  `cacheComponents`, Next keeps recent pages alive (React Activity) and
  reruns their effects when they show again. Effects that act on a
  user's state (redirects) must read it fresh, not from `useState`.
- **A Next rewrite keeps the whole request body in memory and cuts it at
  10 MB** (I-042). Large uploads need the streaming route handler
  `app/api/[...path]/route.ts`. The warning "Request body exceeded 10MB" in
  the Next log is the sign.
- **`toBeInViewport()` passes when any part of the element shows.** A
  button 90% off screen still passes (I-043). Check the bounding box when
  the whole element matters.
- **Prisma 7 reads `prisma.config.ts` for every command**, `generate`
  included. It needs `DATABASE_URL` and does not load `.env` by itself
  (I-044).
- **With sign-in on, a 401 is not a bug.** Check `GET /api/auth/me` first.
  Tests that boot the whole app set `AUTH_MODE=off` unless they test
  sign-in.
- **Chrome allows only 6 open connections to one server.** Requests over
  that limit wait in the browser, even if the backend is idle. Any
  request that can stay open for a long time (AI scoring, refresh) must
  be cancelled with an `AbortController` when its page is left.
  (Cause of the *Finding jobs…* bug, 28 Dec 2026.)
- **Next.js keeps the page you just left mounted but hidden.** Effects
  are cleaned up, but `fetch` calls keep running unless aborted. In
  tests, `page.locator(...)` can find two copies: filter with
  `{ visible: true }`.
- **A full refresh takes 6–8 minutes** and starts on every backend
  restart. Nothing may wait for it to finish before showing saved jobs.
- **Tests that use the real clock break as days pass.** Pin the clock
  (`vi.useFakeTimers({ now, toFake: ['Date'] })`) or pass `now` in.
- **CORS:** the backend only accepts the frontend at
  `http://localhost:3001` (`CORS_ORIGINS`). Opening the app at
  `127.0.0.1:3001` or a network address fails every request.
- **zsh:** quote URLs with `?` in shell commands, or zsh tries to expand
  them: `curl "localhost:3001/?sort=match"`.
- **Messages below the fold.** `toBeVisible()` passes for text that is
  off screen. Use `toBeInViewport()` when the user must see it.

- **Tailwind's reset removes list bullets and numbers** (`list-style: none`).
  Content lists need `list-style` set again (issue I-030).
- **An old, more specific CSS rule beats a new class.** `.vqa-actions button`
  (one class and one element) beat `.btn-secondary` (one class) and made the
  text invisible in dark mode (I-029). Remove page-specific colour rules when
  moving a screen to the design system, and check dark mode screenshots.
- **The dark theme is stored as a plain string.** `localStorage`
  `applymate-theme` is `dark`, not `"dark"`. Screenshot scripts must set it
  that way.
- **`toBeInViewport({ ratio: 1 })` can fail on sub-pixel rounding** (0.9993).
  Use 0.95 for "fully visible".

- **A tab left open across a frontend restart or `.next` delete is dead.**
  It shows the server HTML (placeholders such as "Finding jobs…") and never
  loads. Check with
  `lsof -nP -iTCP:3001 -sTCP:ESTABLISHED`: every live dev tab holds a
  connection. Reload the tab before you debug anything else (I-033).
- **"GET /jobs cancelled by client" a few ms after start is normal in dev.**
  React runs each effect twice in development, and the first request is
  cancelled.

- **`localhost` and `127.0.0.1` are different sites.** Next dev blocks
  unknown hosts (`allowedDevOrigins`), and CORS checks the exact origin.
  Reproduce on the **same address** the user has in the address bar, and
  grep the dev log for `Blocked cross-origin` (I-034).

- **Playwright scrolls an element into view before clicking it.** Read
  `scrollY` after `scrollIntoViewIfNeeded()` when you measure scroll
  restoration, or the test makes up a bug (I-036).
- **A parent with `backdrop-filter`, `transform` or `filter` traps
  `position: fixed` children** inside itself (I-036).
- **Every test that uses saved fixtures and a "last N days" rule must pin
  the clock** (I-019, I-038). To check, run the tests with `Date.now()` a
  week ahead.
- **Comparing pictures as greys hides colour changes.** `(R + G + B) / 3`
  is 85 for both pure red and pure blue. Compare each colour channel
  (I-052). Test screen-change code with two colours of the same brightness.
- **A page that asks the server how to work must wait for the answer**
  before acting on a fast click or upload (I-051).
- **`npm ci` under a running Next dev server poisons its cache.** Pages
  answer 500 "Cannot find module" for a file that exists, even after a
  restart. Stop it, delete `frontend/.next/dev`, start again (I-053).
- **Vercel copies only the files its tracer can see.** A package loaded by
  a computed name (pdfjs-dist → `@napi-rs/canvas`) works locally and is
  missing in the Function: list it in `includeFiles` in `backend/vercel.json`
  (I-054). Check with `@vercel/nft` or by hiding the package locally.
- **A proxy must not pass the browser's Accept-Encoding on.** The
  answer comes back compressed, gets compressed again, and the browser
  cannot read it ("Unexpected token … is not valid JSON"). Ask upstream for
  `identity`. On Vercel, Next's own compression must be off
  (`compress: false`): its gzip lost the label at Vercel's edge (I-055).
  Test live with a big public answer, e.g. a 404 for a 4,000-character
  path, and a fresh path each time (no cache).

## Case study: *Finding jobs…* never ends (28 Dec 2026)

1. **Problem:** Discover and Matches showed *Finding jobs…* forever,
   seen after uploading a resume and a restart.
2. **Reproduce:** a fresh browser, your own Chrome, 14 page changes and
   every filter all loaded at once.
3. **Evidence:** the backend answered in 0.01–0.12 s for every filter;
   no errors in the log; the database fine.
4. **Narrow down:** backend fast but page stuck → browser side.
   Something had to be building up.
5. **Hypothesis:** each job page asks the local AI for a score and keeps
   that request open until the score is ready (a minute or more after a
   new resume). Leaving the page did not cancel it. After about 6 job
   visits, all 6 connections were taken and the job list request waited
   behind them. A Playwright test with slow scoring and 7 job visits
   failed (6 open score requests, list never loaded).
6. **Fix:** cancel the score request when the job page is left, and
   cancel the job list request when the filters change. The backend
   keeps scoring and saves the result. Also: the job list gives up after
   15 s with a message and a Retry button.
7. **Proof:** `e2e/connection-limit.spec.ts` failed before the fix and
   passes after (3 repeats); all suites pass.
